import type { LedgerSnapshot } from "@x402-logistica/shared";

export type TaskStatus = "running" | "completed" | "failed";

export interface TaskEvent {
  at: string;
  type: "info" | "tool" | "purchase" | "blocked" | "answer" | "error";
  message: string;
  data?: unknown;
}

export interface AgentDecision {
  transportadora: string | null;
  precoBRL: number | null;
  entregaPrevista: string | null;
  justificativa: string;
}

export interface TaskRecord {
  taskId: string;
  ownerSub: string;
  message: string;
  status: TaskStatus;
  /** Teto da tarefa em unidades atômicas de USDC (definido pelo backend, nunca pelo chat). */
  budgetAtomic: string;
  createdAt: string;
  updatedAt: string;
  ledger: LedgerSnapshot;
  events: TaskEvent[];
  decision?: AgentDecision;
  answer?: string;
  spentAtomic?: string;
  usage?: { inputTokens: number; outputTokens: number };
  error?: string;
}
