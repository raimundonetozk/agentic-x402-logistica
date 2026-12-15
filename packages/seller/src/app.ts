import { Hono, type MiddlewareHandler } from "hono";
import { HTTPFacilitatorClient, x402ResourceServer, type FacilitatorClient, type RoutesConfig } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { paymentMiddleware } from "@x402/hono";
import type { ZodType } from "zod";
import {
  CITIES,
  EXPRESS_CITIES,
  EconomyRequestSchema,
  ExpressRequestSchema,
  FACILITATOR_TESTNET_URL,
  NETWORK,
  PAID_OFFERS,
  PunctualityQuerySchema,
  USDC_BASE_SEPOLIA,
  punctuality,
  quoteEconomy,
  quoteExpress,
  routeKey,
  type CityCode,
} from "@x402-logistica/shared";

export interface SellerConfig {
  /** Endereço que RECEBE os pagamentos (carteira do vendedor, na Base Sepolia). */
  payTo: `0x${string}`;
  facilitatorUrl?: string;
  /** Permite injetar um facilitador falso nos testes. */
  facilitator?: FacilitatorClient;
  /**
   * Registro das recusas de pagamento (padrão: uma linha JSON no console, que vai para o CloudWatch).
   * Só carrega motivos públicos — nunca a assinatura nem o corpo do pagamento.
   */
  log?: (evento: Record<string, unknown>) => void;
}

export function sellerConfigFromEnv(env: Record<string, string | undefined> = process.env): SellerConfig {
  const payTo = env.PAY_TO ?? "";
  if (!/^0x[0-9a-fA-F]{40}$/.test(payTo)) {
    throw new Error("PAY_TO ausente ou inválido: informe o endereço 0x... que recebe os pagamentos.");
  }
  return { payTo: payTo as `0x${string}`, facilitatorUrl: env.FACILITATOR_URL || FACILITATOR_TESTNET_URL };
}

/** Rejeita pedidos inválidos com HTTP 400 ANTES do pagamento (ninguém paga por um pedido malformado). */
function validate(schema: ZodType, source: "body" | "query"): MiddlewareHandler {
  return async (c, next) => {
    let input: unknown;
    if (source === "body") {
      try {
        input = await c.req.json();
      } catch {
        return c.json({ erro: "Corpo JSON inválido." }, 400);
      }
    } else {
      input = c.req.query();
    }
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      return c.json({ erro: "Parâmetros inválidos.", detalhes: parsed.error.flatten() }, 400);
    }
    await next();
  };
}

export function createSellerApp(config: SellerConfig): Hono {
  const app = new Hono();

  /* ------------------------- rotas GRATUITAS ------------------------- */
  app.get("/health", (c) => c.json({ ok: true }));

  // Preço, cobertura e atualização de cada oferta — publicados sem custo.
  app.get("/ofertas", (c) =>
    c.json({
      versao: 1,
      rede: NETWORK,
      ativo: { simbolo: "USDC (teste)", endereco: USDC_BASE_SEPOLIA },
      recebedor: config.payTo,
      ofertas: PAID_OFFERS.map((o) => ({
        id: o.id,
        metodo: o.method,
        caminho: o.path,
        precoUsdc: o.priceUsdc,
        titulo: o.titulo,
        descricao: o.descricao,
        cobertura: o.cobertura,
        limiteMinimo: o.limiteMinimo,
        atualizacao: o.atualizacao,
      })),
      cidades: (Object.keys(CITIES) as CityCode[]).map((codigo) => ({
        codigo,
        nome: CITIES[codigo].nome,
        redeExpressa: EXPRESS_CITIES.includes(codigo),
      })),
    }),
  );

  /* ----------------------- validação pré-pagamento ---------------------- */
  app.post("/rede-economica/cotacoes", validate(EconomyRequestSchema, "body"));
  app.post("/rede-expressa/cotacoes", validate(ExpressRequestSchema, "body"));
  app.get("/historico/pontualidade", validate(PunctualityQuerySchema, "query"));

  /* ----------------------- proteção x402 (v2) ------------------------- */
  const facilitator = config.facilitator ?? new HTTPFacilitatorClient({ url: config.facilitatorUrl ?? FACILITATOR_TESTNET_URL });
  const resourceServer = new x402ResourceServer(facilitator).register(NETWORK, new ExactEvmScheme());

  // Sem isto, uma recusa de pagamento devolve 402 sem deixar rastro. Aqui registramos o MOTIVO.
  const log = config.log ?? ((evento) => console.warn(JSON.stringify(evento)));
  const resumo = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);
  resourceServer
    .onAfterVerify(async ({ result, requirements }) => {
      if (!result.isValid) {
        log({
          evento: "x402_verificacao_recusada",
          motivo: result.invalidReason,
          mensagem: result.invalidMessage,
          pagador: result.payer,
          valor: requirements.amount,
        });
      }
    })
    .onVerifyFailure(async ({ error }) => {
      log({ evento: "x402_verificacao_falhou", erro: resumo(error) });
    })
    .onAfterSettle(async ({ result }) => {
      if (!result.success) {
        log({ evento: "x402_liquidacao_recusada", motivo: result.errorReason, mensagem: result.errorMessage, pagador: result.payer });
      }
    })
    .onSettleFailure(async ({ error }) => {
      log({ evento: "x402_liquidacao_falhou", erro: resumo(error) });
    });

  const routes: RoutesConfig = Object.fromEntries(
    PAID_OFFERS.map((o) => [
      routeKey(o),
      {
        accepts: [{ scheme: "exact", price: `$${o.priceUsdc}`, network: NETWORK, payTo: config.payTo }],
        description: o.titulo,
        mimeType: "application/json",
      },
    ]),
  );
  app.use(paymentMiddleware(routes, resourceServer));

  /* ------------------------- rotas PAGAS ------------------------------ */
  app.post("/rede-economica/cotacoes", async (c) => {
    const req = EconomyRequestSchema.parse(await c.req.json());
    return c.json({ rede: "economica", moeda: "BRL", cotacoes: quoteEconomy(req) });
  });

  app.post("/rede-expressa/cotacoes", async (c) => {
    const req = ExpressRequestSchema.parse(await c.req.json());
    return c.json({ rede: "expressa", moeda: "BRL", cotacoes: quoteExpress(req) });
  });

  app.get("/historico/pontualidade", (c) => {
    const query = PunctualityQuerySchema.parse(c.req.query());
    return c.json({ origem: query.origem, destino: query.destino, historico: punctuality(query) });
  });

  return app;
}
