import { ECONOMY_MIN_DAYS, EXPRESS_CITIES, EXPRESS_MIN_HOURS, type CityCode, punctuality, quoteEconomy, quoteExpress } from "./logistics.js";
import { getOffer, offerPriceAtomic, type OfferId } from "./catalog.js";

/**
 * Política de decisão de REFERÊNCIA (determinística, sem LLM).
 *
 * É a mesma lógica descrita no prompt do agente. Serve para:
 *  - simular o KPI offline em muitos casos, sem custo;
 *  - servir de gabarito para conferir as decisões do agente real.
 */
export interface ShipmentCase {
  id: number;
  origem: CityCode;
  destino: CityCode;
  pesoKg: number;
  volumeM3: number;
  /** Quando a carga fica pronta (ISO 8601 com offset). */
  prontoEm: string;
  /** Prazo-limite de entrega (ISO 8601 com offset). */
  prazoLimite: string;
  /** Quanto o cliente aceita pagar a mais por uma transportadora com melhor histórico (R$). */
  toleranciaBRL: number;
}

export interface Decision {
  rede: "economica" | "expressa" | null;
  transportadora: string | null;
  precoBRL: number | null;
  entregaPrevista: string | null;
  atendePrazo: boolean;
  motivo: string;
}

export interface PolicyOutcome {
  decision: Decision;
  purchases: OfferId[];
  spentAtomic: bigint;
}

interface Candidate {
  rede: "economica" | "expressa";
  transportadora: string;
  precoBRL: number;
  entrega: string;
}

const HOUR = 3600_000;

const none = (motivo: string): Decision => ({
  rede: null,
  transportadora: null,
  precoBRL: null,
  entregaPrevista: null,
  atendePrazo: false,
  motivo,
});

function toDecision(c: Candidate, motivo: string): Decision {
  return { rede: c.rede, transportadora: c.transportadora, precoBRL: c.precoBRL, entregaPrevista: c.entrega, atendePrazo: true, motivo };
}

/** Estratégia inicial (hoje): contratar sempre a JatoExpress, sem comparar nem consultar histórico. */
export function baselinePolicy(c: ShipmentCase): Decision {
  const quotes = quoteExpress({ ...c, prontoEm: c.prontoEm });
  const jato = quotes.find((q) => q.transportadora === "JatoExpress");
  if (!jato) return none("JatoExpress não atende esta rota.");
  const ok = new Date(jato.entregaPrevista).getTime() <= new Date(c.prazoLimite).getTime();
  return {
    rede: "expressa",
    transportadora: jato.transportadora,
    precoBRL: jato.precoBRL,
    entregaPrevista: jato.entregaPrevista,
    atendePrazo: ok,
    motivo: ok ? "Contratação padrão (JatoExpress)." : "JatoExpress não cumpre o prazo.",
  };
}

/** Estratégia do agente: decide o que comprar a partir dos dados gratuitos e do saldo disponível. */
export function agentPolicy(c: ShipmentCase, budgetAtomic: bigint): PolicyOutcome {
  const purchases: OfferId[] = [];
  let remaining = budgetAtomic;
  const limit = new Date(c.prazoLimite).getTime();
  const hoursAvailable = (limit - new Date(c.prontoEm).getTime()) / HOUR;

  const canBuy = (id: OfferId) => remaining >= offerPriceAtomic(getOffer(id));
  const buy = (id: OfferId) => {
    purchases.push(id);
    remaining -= offerPriceAtomic(getOffer(id));
  };
  const spent = () => budgetAtomic - remaining;
  const finish = (decision: Decision): PolicyOutcome => ({ decision, purchases, spentAtomic: spent() });

  const expressCovered = EXPRESS_CITIES.includes(c.origem) && EXPRESS_CITIES.includes(c.destino);
  const economyFeasible = hoursAvailable >= ECONOMY_MIN_DAYS * 24;
  const expressFeasible = expressCovered && hoursAvailable >= EXPRESS_MIN_HOURS;

  // 1) Dados gratuitos já bastam para descartar tudo?
  if (!economyFeasible && !expressFeasible) {
    return finish(
      none(
        expressCovered
          ? "Prazo menor que o mínimo publicado de qualquer rede."
          : "Rota sem rede capaz de cumprir o prazo (expressa não cobre a rota; econômica exige no mínimo 2 dias).",
      ),
    );
  }

  let candidates: Candidate[] = [];

  // 2) Rede econômica primeiro (mais barata), se o prazo permitir.
  if (economyFeasible && canBuy("rede-economica")) {
    buy("rede-economica");
    candidates = quoteEconomy(c)
      .filter((q) => new Date(q.entregaPrevistaAte).getTime() <= limit)
      .map((q) => ({ rede: "economica" as const, transportadora: q.transportadora, precoBRL: q.precoBRL, entrega: q.entregaPrevistaAte }));
  }

  // 3) Se a econômica não resolveu, compra a expressa.
  if (candidates.length === 0 && expressFeasible && canBuy("rede-expressa")) {
    buy("rede-expressa");
    candidates = quoteExpress(c)
      .filter((q) => new Date(q.entregaPrevista).getTime() <= limit)
      .map((q) => ({ rede: "expressa" as const, transportadora: q.transportadora, precoBRL: q.precoBRL, entrega: q.entregaPrevista }));
  }

  if (candidates.length === 0) {
    const sem = purchases.length === 0 ? "Teto insuficiente para consultar as cotações necessárias." : "Nenhuma cotação cumpre o prazo.";
    return finish(none(sem));
  }

  candidates.sort((a, z) => a.precoBRL - z.precoBRL);
  const cheapest = candidates[0]!;
  const withinTolerance = candidates.filter((x) => x.precoBRL - cheapest.precoBRL <= c.toleranciaBRL + 1e-9);

  // 4) Mais de uma opção dentro da tolerância: o histórico de pontualidade desempata.
  if (withinTolerance.length >= 2 && c.toleranciaBRL > 0) {
    if (canBuy("pontualidade")) {
      buy("pontualidade");
      const history = punctuality({ origem: c.origem, destino: c.destino });
      const score = (x: Candidate) => history.find((h) => h.transportadora === x.transportadora)?.pontualidadePct ?? 0;
      const best = [...withinTolerance].sort((a, z) => score(z) - score(a) || a.precoBRL - z.precoBRL)[0]!;
      return finish(toDecision(best, `Melhor pontualidade (${score(best)}%) dentro da tolerância de R$ ${c.toleranciaBRL.toFixed(2)}.`));
    }
    return finish(toDecision(cheapest, "Mais barata que cumpre o prazo (sem saldo para consultar o histórico de pontualidade)."));
  }

  return finish(toDecision(cheapest, "Mais barata que cumpre o prazo."));
}
