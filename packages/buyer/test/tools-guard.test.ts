import { describe, expect, it, vi } from "vitest";
import { BudgetLedger } from "@x402-logistica/shared";
import type { Payer } from "../src/payer.js";
import { executeTool, freeDataVerdict, type ToolDeps } from "../src/tools.js";

const base = { origem: "CGR", destino: "REC", pesoKg: 10, volumeM3: 0.05, prontoEm: "2026-12-14T09:00:00-03:00" };

function deps() {
  const call = vi.fn();
  const onEvent = vi.fn();
  const d: ToolDeps = {
    payer: { call } as unknown as Payer,
    ledger: new BudgetLedger(50_000n),
    sellerUrl: "http://seller.test",
    fetchImpl: vi.fn() as unknown as typeof fetch,
    onEvent,
  };
  return { d, call, onEvent };
}

describe("trava de dados gratuitos (nenhuma compra tentada)", () => {
  it("rede econômica com prazo < 2 dias: recusa sem chamar o pagador nem reservar saldo", async () => {
    const { d, call, onEvent } = deps();
    const out = await executeTool("cotar_rede_economica", { ...base, prazo: "2026-12-15T18:00:00-03:00" }, d);
    expect(call).not.toHaveBeenCalled();
    expect(d.ledger.available).toBe(50_000n);
    expect(out.result).toMatchObject({ status: "desnecessario", custoUsdc: "0" });
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "info" }));
  });

  it("rede expressa em rota não coberta (Cuiabá): recusa, mesmo sem prazo informado", async () => {
    const { d, call } = deps();
    const out = await executeTool("cotar_rede_expressa", { ...base, destino: "CGB" }, d);
    expect(call).not.toHaveBeenCalled();
    expect(out.result).toMatchObject({ status: "desnecessario" });
  });

  it("rede expressa com prazo < 4 horas: recusa", () => {
    expect(freeDataVerdict("rede-expressa", base, "2026-12-14T11:00:00-03:00")).toMatch(/mínimo publicado da rede expressa/);
  });

  it("quando a compra faz sentido, a trava não interfere", async () => {
    expect(freeDataVerdict("rede-economica", base, "2026-12-17T18:00:00-03:00")).toBeNull();
    expect(freeDataVerdict("rede-expressa", base, "2026-12-14T20:00:00-03:00")).toBeNull();
    expect(freeDataVerdict("rede-economica", base, undefined)).toBeNull();
    const { d, call } = deps();
    call.mockResolvedValue({ status: "purchased", data: { ok: true }, txHash: "0xabc", amountAtomic: "10000" });
    const out = await executeTool("cotar_rede_economica", { ...base, prazo: "2026-12-17T18:00:00-03:00" }, d);
    expect(call).toHaveBeenCalledTimes(1);
    expect(out.result).toMatchObject({ status: "comprado" });
  });
});
