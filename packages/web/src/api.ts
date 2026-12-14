import { accessToken } from "./auth";
import type { AppConfig } from "./config";

export interface LedgerRow {
  id: string;
  offerId: string;
  amountUsdc: string;
  status: "reserved" | "confirmed" | "released" | "blocked";
  txHash?: string;
  code?: string;
  reason?: string;
  at: string;
}
export interface TaskEvent {
  at: string;
  type: "info" | "tool" | "purchase" | "blocked" | "answer" | "error";
  message: string;
}
export interface TaskView {
  taskId: string;
  status: "running" | "completed" | "failed";
  message: string;
  budgetUsdc: string;
  spentUsdc: string;
  remainingUsdc: string;
  createdAt: string;
  events: TaskEvent[];
  ledger: LedgerRow[];
  decision?: { transportadora: string | null; precoBRL: number | null; entregaPrevista: string | null; justificativa: string };
  answer?: string;
  usage?: { inputTokens: number; outputTokens: number };
  error?: string;
}
export interface BuyerConfig {
  network: string;
  defaultBudgetUsdc: string;
  maxBudgetUsdc: string;
}

export class Api {
  constructor(private readonly cfg: AppConfig) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await accessToken();
    if (!token) throw new Error("Sessão expirada. Entre novamente.");
    const res = await fetch(`${this.cfg.buyerApiUrl}${path}`, {
      ...init,
      headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...init.headers },
    });
    const body = (await res.json().catch(() => ({}))) as T & { erro?: string };
    if (!res.ok) throw new Error(body.erro ?? `Erro HTTP ${res.status}`);
    return body;
  }

  config() {
    return this.request<BuyerConfig>("/config");
  }
  listTasks() {
    return this.request<{ tasks: TaskView[] }>("/tasks").then((r) => r.tasks);
  }
  getTask(id: string) {
    return this.request<TaskView>(`/tasks/${id}`);
  }
  /** O teto vai em campo ESTRUTURADO (Opções avançadas), nunca misturado ao texto do pedido. */
  createTask(message: string, budgetUsdc: string | undefined) {
    return this.request<{ taskId: string }>("/tasks", {
      method: "POST",
      body: JSON.stringify(budgetUsdc === undefined || budgetUsdc === "" ? { message } : { message, budgetUsdc }),
    });
  }
}
