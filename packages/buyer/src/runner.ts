import type { ClientEvmSigner } from "@x402/evm";
import { BudgetLedger, formatUsdc } from "@x402-logistica/shared";
import { buildSystemPrompt, runAgent, type LlmClient } from "./agent.js";
import { Payer } from "./payer.js";
import type { TaskStore } from "./store.js";
import { TOOLS, executeTool } from "./tools.js";
import type { TaskEvent, TaskRecord } from "./types.js";

export interface RunnerDeps {
  store: TaskStore;
  llm: LlmClient;
  /** Fornece o signer (KMS em produção). Só é chamado quando a tarefa realmente roda. */
  getSigner: () => Promise<ClientEvmSigner>;
  sellerUrl: string;
  sellerPayTo: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

function brazilNow(date: Date): string {
  const shifted = new Date(date.getTime() - 3 * 3600_000);
  return `${shifted.toISOString().slice(0, 19)}-03:00`;
}

/** Texto determinístico com o resumo financeiro (gerado pelo código, não pelo modelo). */
export function spendSummary(ledger: BudgetLedger): string {
  const entries = ledger.snapshot().entries;
  const bought = entries.filter((e) => e.status === "confirmed");
  const blocked = entries.filter((e) => e.status === "blocked");
  const lines = [
    `Total gasto em consultas: ${formatUsdc(ledger.confirmed)} USDC de teste (teto da tarefa: ${formatUsdc(ledger.capAtomic)}).`,
    bought.length ? `Compras: ${bought.map((e) => `${e.offerId} (${formatUsdc(BigInt(e.amountAtomic))})`).join(", ")}.` : "Compras: nenhuma.",
  ];
  if (blocked.length) lines.push(`Bloqueadas antes da assinatura: ${blocked.map((e) => `${e.offerId} [${e.code}]`).join(", ")}.`);
  return lines.join(" ");
}

export async function runTask(taskId: string, deps: RunnerDeps): Promise<TaskRecord> {
  const { store } = deps;
  const task = await store.get(taskId);
  if (!task) throw new Error(`Tarefa não encontrada: ${taskId}`);
  // Idempotência: uma tarefa já finalizada nunca é reexecutada (evita gasto duplicado).
  if (task.status !== "running") return task;

  const ledger = new BudgetLedger(BigInt(task.budgetAtomic), task.ledger);
  const events: TaskEvent[] = [...task.events];
  let chain: Promise<void> = Promise.resolve();

  // Persistência serializada: o painel mostra a tarefa "em execução" enquanto ela avança.
  const persist = (patch: Partial<TaskRecord> = {}) => {
    chain = chain.then(() => store.update(taskId, { ledger: ledger.snapshot(), events: [...events], ...patch }));
    return chain;
  };
  const onEvent = async (e: Omit<TaskEvent, "at">) => {
    events.push({ at: (deps.now?.() ?? new Date()).toISOString(), ...e });
    await persist();
  };

  try {
    const fetchImpl = deps.fetchImpl ?? fetch;
    const signer = await deps.getSigner();
    const payer = new Payer({
      signer,
      ledger,
      expectedPayTo: deps.sellerPayTo,
      fetchImpl,
      onLedgerChange: () => persist(),
    });

    const result = await runAgent({
      llm: deps.llm,
      system: buildSystemPrompt(brazilNow(deps.now?.() ?? new Date())),
      userMessage: task.message,
      tools: TOOLS,
      execute: (name, input) => executeTool(name, input, { payer, ledger, sellerUrl: deps.sellerUrl, fetchImpl, onEvent }),
    });

    const answer = `${result.answer}\n\n${spendSummary(ledger)}`;
    events.push({ at: new Date().toISOString(), type: "answer", message: "Tarefa concluída." });
    await persist({
      status: "completed",
      decision: result.decision,
      answer,
      spentAtomic: ledger.confirmed.toString(),
      usage: result.usage,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    events.push({ at: new Date().toISOString(), type: "error", message: `Falha: ${message}` });
    await persist({ status: "failed", error: message, spentAtomic: ledger.confirmed.toString() });
  }
  await chain;
  return (await store.get(taskId))!;
}
