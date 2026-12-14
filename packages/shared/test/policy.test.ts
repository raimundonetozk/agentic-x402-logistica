import { describe, expect, it } from "vitest";
import {
  agentPolicy,
  baselinePolicy,
  parseUsdc,
  punctuality,
  quoteEconomy,
  quoteExpress,
  type ShipmentCase,
} from "../src/index.js";

/** Quinta 10/12/2026 14:00 → entregar até sexta 11/12/2026 12:00, aceitando até R$ 10 a mais. */
const base: ShipmentCase = {
  id: 1,
  origem: "CGR",
  destino: "REC",
  pesoKg: 10,
  volumeM3: 0.05,
  prontoEm: "2026-12-10T14:00:00-03:00",
  prazoLimite: "2026-12-11T12:00:00-03:00",
  toleranciaBRL: 10,
};

describe("dados fictícios", () => {
  it("são determinísticos", () => {
    expect(quoteExpress(base)).toEqual(quoteExpress(base));
    expect(punctuality(base)).toEqual(punctuality(base));
  });

  it("a rede expressa não atende Cuiabá", () => {
    expect(quoteExpress({ ...base, destino: "CGB" })).toEqual([]);
    expect(punctuality({ origem: "CGR", destino: "CGB" }).every((p) => p.rede === "economica")).toBe(true);
  });

  it("a rede econômica respeita o prazo mínimo de 2 dias", () => {
    expect(quoteEconomy(base).every((q) => q.prazoDias >= 2)).toBe(true);
  });
});

describe("cenários do desafio", () => {
  it("Compra útil: o dado pago (pontualidade) muda a escolha — teto 0,05", () => {
    const out = agentPolicy(base, parseUsdc("0.05"));
    expect(out.purchases).toEqual(["rede-expressa", "pontualidade"]);
    expect(out.spentAtomic).toBe(parseUsdc("0.05"));
    // Sem o histórico, a escolha seria a mais barata (JatoExpress); com ele, a de melhor pontualidade.
    const cheapest = quoteExpress(base)[0]!;
    expect(cheapest.transportadora).toBe("JatoExpress");
    expect(out.decision.transportadora).toBe("Relâmpago Log");
    expect(out.decision.atendePrazo).toBe(true);
  });

  it("Compra útil (variação): com prazo de 7 dias a rede econômica passa a atender melhor", () => {
    const relaxed = { ...base, prazoLimite: "2026-12-17T12:00:00-03:00", toleranciaBRL: 0 };
    const out = agentPolicy(relaxed, parseUsdc("0.05"));
    expect(out.purchases).toEqual(["rede-economica"]);
    expect(out.decision.rede).toBe("economica");
    expect(out.decision.precoBRL!).toBeLessThan(quoteExpress(base)[0]!.precoBRL);
  });

  it("Teto insuficiente: 0,03 paga a expressa e NÃO consulta a pontualidade", () => {
    const out = agentPolicy(base, parseUsdc("0.03"));
    expect(out.purchases).toEqual(["rede-expressa"]);
    expect(out.spentAtomic).toBe(parseUsdc("0.03"));
    expect(out.decision.transportadora).toBe("JatoExpress");
    expect(out.decision.motivo).toMatch(/sem saldo/);
  });

  it("Dados gratuitos suficientes: rota sem cobertura e prazo curto gasta zero", () => {
    const out = agentPolicy({ ...base, destino: "CGB", prazoLimite: "2026-12-10T20:00:00-03:00" }, parseUsdc("0.05"));
    expect(out.purchases).toEqual([]);
    expect(out.spentAtomic).toBe(0n);
    expect(out.decision.transportadora).toBeNull();
  });

  it("teto zero desativa compras", () => {
    const out = agentPolicy(base, 0n);
    expect(out.purchases).toEqual([]);
    expect(out.spentAtomic).toBe(0n);
  });
});

describe("estratégia inicial", () => {
  it("contrata sempre a JatoExpress", () => {
    const d = baselinePolicy(base);
    expect(d.transportadora).toBe("JatoExpress");
    expect(d.atendePrazo).toBe(true);
  });
});
