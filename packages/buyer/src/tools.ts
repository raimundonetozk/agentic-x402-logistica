import type { Tool } from "@aws-sdk/client-bedrock-runtime";
import { ZodError } from "zod";
import {
  CITY_CODES,
  ECONOMY_MIN_DAYS,
  EXPRESS_CITIES,
  EXPRESS_MIN_HOURS,
  EconomyRequestSchema,
  ExpressRequestSchema,
  PunctualityQuerySchema,
  formatUsdc,
  getOffer,
  type BudgetLedger,
} from "@x402-logistica/shared";
import type { Payer } from "./payer.js";
import type { AgentDecision, TaskEvent } from "./types.js";

const city = (desc: string) => ({ type: "string", enum: [...CITY_CODES], description: desc });
const shipmentProps = {
  origem: city("Código da cidade de origem."),
  destino: city("Código da cidade de destino."),
  pesoKg: { type: "number", description: "Peso total em kg." },
  volumeM3: { type: "number", description: "Volume total em m³." },
  prontoEm: { type: "string", description: "Quando a carga fica pronta para coleta, ISO 8601 com offset (ex.: 2026-12-10T14:00:00-03:00)." },
  prazo: {
    type: "string",
    description:
      "Prazo final de entrega pedido pelo cliente, ISO 8601 com offset. Informe sempre: o sistema usa para recusar, sem cobrar, consultas que os dados gratuitos já mostram inúteis.",
  },
};

/** Ferramentas expostas ao modelo. NENHUMA aceita teto/orçamento como argumento. */
export const TOOLS: Tool[] = [
  {
    toolSpec: {
      name: "consultar_ofertas_gratis",
      description: "GRÁTIS. Lista as ofertas pagas do vendedor com preço, cobertura, limites mínimos e frequência de atualização. Use sempre primeiro.",
      inputSchema: { json: { type: "object", properties: {}, additionalProperties: false } },
    },
  },
  {
    toolSpec: {
      name: "cotar_rede_economica",
      description: "PAGA (0,01 USDC de teste). Cotações da rede econômica: preço em R$ e prazo em dias de 3 transportadoras.",
      inputSchema: { json: { type: "object", properties: shipmentProps, required: ["origem", "destino", "pesoKg", "volumeM3", "prontoEm"] } },
    },
  },
  {
    toolSpec: {
      name: "cotar_rede_expressa",
      description: "PAGA (0,03 USDC de teste). Cotações da rede expressa: preço em R$, janela de coleta e data/hora prevista de entrega.",
      inputSchema: { json: { type: "object", properties: shipmentProps, required: ["origem", "destino", "pesoKg", "volumeM3", "prontoEm"] } },
    },
  },
  {
    toolSpec: {
      name: "consultar_pontualidade",
      description: "PAGA (0,02 USDC de teste). Percentual de entregas no prazo por transportadora na rota, com período e amostra.",
      inputSchema: {
        json: {
          type: "object",
          properties: { origem: shipmentProps.origem, destino: shipmentProps.destino },
          required: ["origem", "destino"],
        },
      },
    },
  },
  {
    toolSpec: {
      name: "registrar_decisao",
      description:
        "GRÁTIS. Encerra a tarefa registrando a decisão final. Omita transportadora/precoBRL/entregaPrevista se nenhuma opção atende ao pedido.",
      inputSchema: {
        json: {
          type: "object",
          properties: {
            transportadora: { type: "string" },
            precoBRL: { type: "number" },
            entregaPrevista: { type: "string", description: "ISO 8601 com offset." },
            justificativa: { type: "string", description: "Explique em 2-4 frases: o que decidiu, quais dados pagos mudaram a decisão e o que não comprou e por quê." },
          },
          required: ["justificativa"],
        },
      },
    },
  },
];

export interface ToolDeps {
  payer: Payer;
  ledger: BudgetLedger;
  sellerUrl: string;
  fetchImpl: typeof fetch;
  onEvent: (event: Omit<TaskEvent, "at">) => Promise<void> | void;
}

export interface ToolOutcome {
  result: unknown;
  decision?: AgentDecision;
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * Trava determinística (sem custo): se os limites PUBLICADOS gratuitamente já mostram que a consulta não
 * pode ajudar, a compra nem é tentada. Devolve o motivo, ou null se a compra faz sentido.
 */
export function freeDataVerdict(
  offerId: "rede-economica" | "rede-expressa",
  req: { origem: string; destino: string; prontoEm: string },
  prazoIso: unknown,
): string | null {
  if (offerId === "rede-expressa") {
    const covered = (EXPRESS_CITIES as readonly string[]).includes(req.origem) && (EXPRESS_CITIES as readonly string[]).includes(req.destino);
    if (!covered) return "A rede expressa não cobre esta rota (dado publicado nas ofertas gratuitas).";
  }
  if (typeof prazoIso !== "string") return null;
  const prazo = new Date(prazoIso).getTime();
  const pronto = new Date(req.prontoEm).getTime();
  if (Number.isNaN(prazo) || Number.isNaN(pronto)) return null;
  const horas = (prazo - pronto) / HOUR_MS;
  if (offerId === "rede-economica" && horas < ECONOMY_MIN_DAYS * 24) {
    return `O prazo disponível (${horas.toFixed(0)} h) é menor que o mínimo publicado da rede econômica (${ECONOMY_MIN_DAYS} dias).`;
  }
  if (offerId === "rede-expressa" && horas < EXPRESS_MIN_HOURS) {
    return `O prazo disponível (${horas.toFixed(0)} h) é menor que o mínimo publicado da rede expressa (${EXPRESS_MIN_HOURS} h).`;
  }
  return null;
}

const jsonInit = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export async function executeTool(name: string, input: unknown, deps: ToolDeps): Promise<ToolOutcome> {
  const { payer, ledger, sellerUrl, onEvent } = deps;
  const saldo = () => formatUsdc(ledger.available);

  const paid = async (offerId: "rede-economica" | "rede-expressa" | "pontualidade", url: string, init?: RequestInit) => {
    const offer = getOffer(offerId);
    await onEvent({ type: "tool", message: `Consultando "${offer.titulo}" (${offer.priceUsdc} USDC)…` });
    const r = await payer.call(offer, url, init);
    if (r.status === "purchased") {
      await onEvent({
        type: "purchase",
        message: `Compra confirmada: ${offer.id} por ${offer.priceUsdc} USDC${r.txHash ? ` (tx ${r.txHash})` : ""}.`,
        data: { offerId, txHash: r.txHash },
      });
      return { status: "comprado", custoUsdc: offer.priceUsdc, saldoRestanteUsdc: saldo(), transacao: r.txHash ?? null, dados: r.data };
    }
    if (r.status === "blocked") {
      await onEvent({ type: "blocked", message: `Compra BLOQUEADA antes da assinatura (${offer.id}): ${r.reason}`, data: { offerId, code: r.code } });
      return {
        status: "bloqueado",
        codigo: r.code,
        motivo: r.reason,
        saldoRestanteUsdc: saldo(),
        orientacao: "Não tente de novo. Decida com os dados que já tem e informe a limitação.",
      };
    }
    await onEvent({ type: "error", message: `Falha na consulta ${offer.id}: ${r.reason}` });
    return { status: "erro", motivo: r.reason, saldoRestanteUsdc: saldo() };
  };

  // Compra evitada: nada é reservado, assinado nem cobrado.
  const skipped = async (offerId: "rede-economica" | "rede-expressa", motivo: string) => {
    await onEvent({ type: "info", message: `Compra evitada (${offerId}): ${motivo} Gasto: 0.` });
    return {
      status: "desnecessario",
      motivo,
      custoUsdc: "0",
      saldoRestanteUsdc: saldo(),
      orientacao: "Os dados gratuitos já respondem. Não compre esta oferta: decida com o que já tem (registrar_decisao).",
    };
  };

  try {
    switch (name) {
      case "consultar_ofertas_gratis": {
        await onEvent({ type: "tool", message: "Lendo as ofertas gratuitas do vendedor (custo 0)." });
        const res = await deps.fetchImpl(`${sellerUrl}/ofertas`);
        return { result: await res.json() };
      }
      case "cotar_rede_economica": {
        const req = EconomyRequestSchema.parse(input);
        const motivo = freeDataVerdict("rede-economica", req, (input as Record<string, unknown>).prazo);
        if (motivo) return { result: await skipped("rede-economica", motivo) };
        return { result: await paid("rede-economica", `${sellerUrl}${getOffer("rede-economica").path}`, jsonInit(req)) };
      }
      case "cotar_rede_expressa": {
        const req = ExpressRequestSchema.parse(input);
        const motivo = freeDataVerdict("rede-expressa", req, (input as Record<string, unknown>).prazo);
        if (motivo) return { result: await skipped("rede-expressa", motivo) };
        return { result: await paid("rede-expressa", `${sellerUrl}${getOffer("rede-expressa").path}`, jsonInit(req)) };
      }
      case "consultar_pontualidade": {
        const q = PunctualityQuerySchema.parse(input);
        const url = `${sellerUrl}${getOffer("pontualidade").path}?${new URLSearchParams({ origem: q.origem, destino: q.destino })}`;
        return { result: await paid("pontualidade", url) };
      }
      case "registrar_decisao": {
        const raw = (input ?? {}) as Record<string, unknown>;
        const decision: AgentDecision = {
          transportadora: typeof raw.transportadora === "string" ? raw.transportadora : null,
          precoBRL: typeof raw.precoBRL === "number" ? raw.precoBRL : null,
          entregaPrevista: typeof raw.entregaPrevista === "string" ? raw.entregaPrevista : null,
          justificativa: typeof raw.justificativa === "string" ? raw.justificativa : "",
        };
        return { result: { status: "registrado" }, decision };
      }
      default:
        return { result: { erro: `Ferramenta desconhecida: ${name}` } };
    }
  } catch (err) {
    if (err instanceof ZodError) {
      return { result: { erro: "Parâmetros inválidos.", detalhes: err.flatten() } };
    }
    return { result: { erro: err instanceof Error ? err.message : String(err) } };
  }
}
