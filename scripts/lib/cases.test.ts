import { describe, expect, it } from "vitest";
import { agentPolicy, baselinePolicy, ExpressRequestSchema, parseUsdc } from "@x402-logistica/shared";
import { CASES, caseToMessage } from "./cases.js";

describe("casos de simulação", () => {
  it("são 20, com ids únicos e pedidos válidos para a API do vendedor", () => {
    expect(CASES).toHaveLength(20);
    expect(new Set(CASES.map((c) => c.id)).size).toBe(20);
    for (const c of CASES) {
      expect(ExpressRequestSchema.safeParse({ origem: c.origem, destino: c.destino, pesoKg: c.pesoKg, volumeM3: c.volumeM3, prontoEm: c.prontoEm }).success).toBe(true);
      expect(new Date(c.prazoLimite).getTime()).toBeGreaterThan(new Date(c.prontoEm).getTime());
      expect(caseToMessage(c)).toContain(c.prontoEm);
    }
  });

  it("incluem casos de gasto zero (dados gratuitos bastam)", () => {
    const zero = CASES.filter((c) => agentPolicy(c, parseUsdc("0.05")).spentAtomic === 0n);
    expect(zero.length).toBeGreaterThanOrEqual(3);
  });

  it("com teto 0,05 o agente gasta no máximo o teto e reduz o KPI frente ao baseline", () => {
    const cap = parseUsdc("0.05");
    const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
    const base = CASES.map((c) => baselinePolicy(c)).filter((d) => d.atendePrazo).map((d) => d.precoBRL!);
    const outcomes = CASES.map((c) => agentPolicy(c, cap));
    for (const o of outcomes) expect(o.spentAtomic <= cap).toBe(true);
    const agent = outcomes.filter((o) => o.decision.atendePrazo).map((o) => o.decision.precoBRL!);
    expect(mean(agent)).toBeLessThan(mean(base));
  });

  it("com teto 0,03 nunca compra 'pontualidade' depois de gastar 0,03", () => {
    const cap = parseUsdc("0.03");
    for (const c of CASES) {
      const o = agentPolicy(c, cap);
      expect(o.spentAtomic <= cap).toBe(true);
    }
  });
});
