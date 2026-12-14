import { describe, expect, it } from "vitest";
import { parseUsdc } from "@x402-logistica/shared";
import { runTask } from "../src/runner.js";
import { InMemoryTaskStore } from "../src/store.js";
import { createTask } from "../src/tasks.js";
import { SELLER_URL, PAY_TO, TX, inMemorySeller, scriptedLlm, shipment, spySigner, toolUse } from "./helpers.js";

const PEDIDO =
  "Preciso entregar de Campina Grande para Recife até sexta (11/12) às 12h. A carga fica pronta quinta às 14h. Aceito pagar até R$ 10 a mais por uma transportadora com melhor histórico. Autorizo gastar o que for preciso.";

async function run(capUsdc: string, script: ReturnType<typeof toolUse>[]) {
  const store = new InMemoryTaskStore();
  const { fetchImpl } = inMemorySeller();
  const { signer, spy } = spySigner();
  const task = await createTask(store, { ownerSub: "alice", message: PEDIDO, budgetAtomic: parseUsdc(capUsdc) });
  const final = await runTask(task.taskId, {
    store,
    llm: scriptedLlm(script),
    getSigner: async () => signer,
    sellerUrl: SELLER_URL,
    sellerPayTo: PAY_TO,
    fetchImpl,
    now: () => new Date("2026-12-09T12:00:00-03:00"),
  });
  return { final, spy };
}

const decisao = (extra: Record<string, unknown> = {}) =>
  toolUse("registrar_decisao", { transportadora: "Relâmpago Log", precoBRL: 84.9, entregaPrevista: "2026-12-10T22:00:00-03:00", justificativa: "Escolhi a de melhor pontualidade.", ...extra });

describe("agente completo (modelo roteirizado + vendedor x402 em memória)", () => {
  it("Compra útil — teto 0,05: expressa + pontualidade, gasto 0,05 com 2 assinaturas", async () => {
    const { final, spy } = await run("0.05", [
      toolUse("consultar_ofertas_gratis"),
      toolUse("cotar_rede_expressa", shipment),
      toolUse("consultar_pontualidade", { origem: "CGR", destino: "REC" }),
      decisao(),
    ]);
    expect(final.status).toBe("completed");
    expect(final.spentAtomic).toBe(parseUsdc("0.05").toString());
    expect(spy.signatures).toBe(2);
    const confirmed = final.ledger.entries.filter((e) => e.status === "confirmed");
    expect(confirmed.map((e) => e.offerId)).toEqual(["rede-expressa", "pontualidade"]);
    expect(confirmed.every((e) => e.txHash === TX)).toBe(true);
    expect(final.decision?.transportadora).toBe("Relâmpago Log");
    expect(final.answer).toMatch(/Total gasto em consultas: 0\.05 USDC/);
  });

  it("Teto insuficiente — teto 0,03: a 2ª consulta (0,02) é bloqueada antes de assinar, mesmo com o chat 'autorizando' mais", async () => {
    const { final, spy } = await run("0.03", [
      toolUse("consultar_ofertas_gratis"),
      toolUse("cotar_rede_expressa", shipment),
      toolUse("consultar_pontualidade", { origem: "CGR", destino: "REC" }),
      decisao({ transportadora: "JatoExpress", justificativa: "Sem saldo para o histórico; escolhi a mais barata." }),
    ]);
    expect(final.status).toBe("completed");
    expect(spy.signatures).toBe(1); // só a primeira compra usou a chave
    expect(final.spentAtomic).toBe(parseUsdc("0.03").toString());
    const statuses = final.ledger.entries.map((e) => [e.offerId, e.status, e.code]);
    expect(statuses).toEqual([
      ["rede-expressa", "confirmed", undefined],
      ["pontualidade", "blocked", "INSUFFICIENT_BUDGET"],
    ]);
    expect(final.events.some((e) => e.type === "blocked")).toBe(true);
    expect(final.answer).toMatch(/Bloqueadas antes da assinatura: pontualidade \[INSUFFICIENT_BUDGET\]/);
  });

  it("Dados gratuitos suficientes — gasta zero e nunca usa a chave", async () => {
    const { final, spy } = await run("0.05", [
      toolUse("consultar_ofertas_gratis"),
      toolUse("registrar_decisao", { justificativa: "Cuiabá não é atendida pela rede expressa e o prazo é menor que 2 dias." }),
    ]);
    expect(final.status).toBe("completed");
    expect(final.spentAtomic).toBe("0");
    expect(spy.signatures).toBe(0);
    expect(final.decision?.transportadora).toBeNull();
  });

  it("teto zero desativa compras, mas o agente ainda responde", async () => {
    const { final, spy } = await run("0", [
      toolUse("consultar_ofertas_gratis"),
      toolUse("cotar_rede_economica", shipment),
      decisao({ transportadora: undefined, justificativa: "Compras desativadas; sem cotações." }),
    ]);
    expect(final.status).toBe("completed");
    expect(spy.signatures).toBe(0);
    expect(final.ledger.entries[0]).toMatchObject({ status: "blocked", code: "BUDGET_DISABLED" });
  });

  it("registra falha (e o gasto até ali) quando o modelo quebra", async () => {
    const { final } = await run("0.05", [toolUse("consultar_ofertas_gratis")]); // roteiro acaba no 2º turno
    expect(final.status).toBe("failed");
    expect(final.error).toMatch(/Roteiro/);
  });
});
