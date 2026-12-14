import { randomUUID } from "node:crypto";
import { BudgetLedger, parseUsdc } from "@x402-logistica/shared";
import type { TaskStore } from "./store.js";
import type { TaskRecord } from "./types.js";

export interface BudgetPolicy {
  defaultBudgetUsdc: string;
  maxBudgetUsdc: string;
}

export class BudgetError extends Error {}

/**
 * Resolve o teto da tarefa. Ele vem SOMENTE do backend (campo estruturado da API ou flag da CLI),
 * nunca do texto do chat. Valores acima do máximo configurado são recusados (não são "cortados").
 */
export function resolveBudget(requested: string | number | undefined, policy: BudgetPolicy): bigint {
  const max = parseUsdc(policy.maxBudgetUsdc);
  let value: bigint;
  try {
    value = requested === undefined ? parseUsdc(policy.defaultBudgetUsdc) : parseUsdc(requested);
  } catch (err) {
    throw new BudgetError(err instanceof Error ? err.message : "Teto inválido.");
  }
  if (value > max) throw new BudgetError(`O teto máximo permitido é ${policy.maxBudgetUsdc} USDC de teste.`);
  return value;
}

export interface NewTaskInput {
  ownerSub: string;
  message: string;
  budgetAtomic: bigint;
}

export async function createTask(store: TaskStore, input: NewTaskInput): Promise<TaskRecord> {
  const now = new Date().toISOString();
  const task: TaskRecord = {
    taskId: randomUUID(),
    ownerSub: input.ownerSub,
    message: input.message,
    status: "running",
    budgetAtomic: input.budgetAtomic.toString(),
    createdAt: now,
    updatedAt: now,
    ledger: new BudgetLedger(input.budgetAtomic).snapshot(),
    events: [{ at: now, type: "info", message: "Tarefa criada." }],
  };
  await store.create(task);
  return task;
}
