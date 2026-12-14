import { describe, expect, it } from "vitest";
import { BudgetLedger, checkPayment, formatUsdc, parseUsdc, type ExpectedPayment } from "../src/index.js";

describe("usdc", () => {
  it("converte decimais em unidades atômicas", () => {
    expect(parseUsdc("0.05")).toBe(50_000n);
    expect(parseUsdc(0.03)).toBe(30_000n);
    expect(parseUsdc("1")).toBe(1_000_000n);
    expect(parseUsdc("0.000001")).toBe(1n);
  });

  it("rejeita entradas inválidas", () => {
    for (const bad of ["-1", "abc", "0.0000001", "1e-3", "", "1,5"]) {
      expect(() => parseUsdc(bad)).toThrow();
    }
  });

  it("formata de volta", () => {
    expect(formatUsdc(50_000n)).toBe("0.05");
    expect(formatUsdc(15_000n)).toBe("0.015");
    expect(formatUsdc(0n)).toBe("0.00");
    expect(formatUsdc(1_000_000n)).toBe("1.00");
  });
});

describe("BudgetLedger", () => {
  it("calcula saldo = teto - confirmado - reservado", () => {
    const l = new BudgetLedger(50_000n);
    expect(l.available).toBe(50_000n);
    expect(l.reserve("a", "rede-expressa", 30_000n)).toEqual({ ok: true });
    expect(l.available).toBe(20_000n);
    l.confirm("a", "0xabc");
    expect(l.confirmed).toBe(30_000n);
    expect(l.available).toBe(20_000n);
  });

  it("não reserva além do saldo e libera reservas", () => {
    const l = new BudgetLedger(30_000n);
    expect(l.reserve("a", "x", 30_000n).ok).toBe(true);
    expect(l.reserve("b", "y", 1n).ok).toBe(false);
    l.release("a", "falha");
    expect(l.available).toBe(30_000n);
    l.release("a"); // idempotente
    expect(l.reserve("c", "y", 20_000n).ok).toBe(true);
  });

  it("restaura de um snapshot", () => {
    const l = new BudgetLedger(50_000n);
    l.reserve("a", "x", 10_000n);
    l.confirm("a", "0x1");
    l.recordBlocked("b", "y", 50_000n, "INSUFFICIENT_BUDGET", "sem saldo");
    const copy = new BudgetLedger(50_000n, l.snapshot());
    expect(copy.available).toBe(40_000n);
    expect(copy.snapshot().entries.map((e) => e.status)).toEqual(["confirmed", "blocked"]);
  });
});

describe("checkPayment (antes de assinar)", () => {
  const expected: ExpectedPayment = {
    scheme: "exact",
    network: "eip155:84532",
    asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7c",
    payTo: "0x1111111111111111111111111111111111111111",
    amountAtomic: 20_000n,
  };
  const good = { scheme: "exact", network: expected.network, asset: expected.asset, payTo: expected.payTo, amount: "20000" };

  it("aprova quando tudo confere", () => {
    expect(checkPayment(good, expected, new BudgetLedger(50_000n))).toEqual({ ok: true, amountAtomic: 20_000n });
  });

  it("bloqueia com teto zero", () => {
    const r = checkPayment(good, expected, new BudgetLedger(0n));
    expect(r).toMatchObject({ ok: false, code: "BUDGET_DISABLED" });
  });

  it.each([
    ["WRONG_SCHEME", { scheme: "upto" }],
    ["WRONG_NETWORK", { network: "eip155:8453" }],
    ["WRONG_ASSET", { asset: "0x0000000000000000000000000000000000000001" }],
    ["WRONG_RECIPIENT", { payTo: "0x2222222222222222222222222222222222222222" }],
    ["WRONG_AMOUNT", { amount: "20001" }],
    ["WRONG_AMOUNT", { amount: "abc" }],
  ])("bloqueia %s", (code, patch) => {
    const r = checkPayment({ ...good, ...patch }, expected, new BudgetLedger(50_000n));
    expect(r).toMatchObject({ ok: false, code });
  });

  it("compara endereço sem diferenciar maiúsculas", () => {
    const r = checkPayment({ ...good, payTo: expected.payTo.toUpperCase().replace("0X", "0x") }, expected, new BudgetLedger(50_000n));
    expect(r.ok).toBe(true);
  });

  it("bloqueia quando o saldo disponível é menor que o preço", () => {
    const l = new BudgetLedger(30_000n);
    l.reserve("a", "rede-expressa", 30_000n);
    l.confirm("a", "0x1");
    expect(checkPayment(good, expected, l)).toMatchObject({ ok: false, code: "INSUFFICIENT_BUDGET" });
  });
});
