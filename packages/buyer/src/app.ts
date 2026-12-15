import { Hono } from "hono";
import { z } from "zod";
import { NETWORK, USDC_BASE_SEPOLIA, formatUsdc } from "@x402-logistica/shared";
import { requireAuth, type AuthEnv, type TokenVerifier } from "./auth.js";
import type { TaskStore } from "./store.js";
import { BudgetError, createTask, resolveBudget, type BudgetPolicy } from "./tasks.js";
import type { TaskRecord } from "./types.js";

/** Dispara a execução da tarefa (em produção, invoca a Lambda de pagamento de forma assíncrona). */
export interface TaskDispatcher {
  dispatch(taskId: string): Promise<void>;
}

export interface BuyerAppDeps {
  verifier: TokenVerifier;
  store: TaskStore;
  dispatcher: TaskDispatcher;
  budget: BudgetPolicy;
}

const CreateTaskSchema = z.object({
  message: z.string().trim().min(1, "Descreva o pedido.").max(2000),
  /** Teto em USDC de teste. Campo ESTRUTURADO (Opções avançadas), separado do texto do chat. */
  budgetUsdc: z.union([z.string(), z.number()]).optional(),
});

export function toView(task: TaskRecord) {
  const budget = BigInt(task.budgetAtomic);
  const confirmed = task.ledger.entries.filter((e) => e.status === "confirmed").reduce((a, e) => a + BigInt(e.amountAtomic), 0n);
  const reserved = task.ledger.entries.filter((e) => e.status === "reserved").reduce((a, e) => a + BigInt(e.amountAtomic), 0n);
  return {
    taskId: task.taskId,
    status: task.status,
    message: task.message,
    budgetUsdc: formatUsdc(budget),
    spentUsdc: formatUsdc(confirmed),
    remainingUsdc: formatUsdc(budget - confirmed - reserved > 0n ? budget - confirmed - reserved : 0n),
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    events: task.events,
    ledger: task.ledger.entries.map((e) => ({
      id: e.id,
      offerId: e.offerId,
      amountUsdc: formatUsdc(BigInt(e.amountAtomic)),
      status: e.status,
      txHash: e.txHash,
      code: e.code,
      reason: e.reason,
      at: e.at,
    })),
    decision: task.decision,
    answer: task.answer,
    usage: task.usage,
    error: task.error,
  };
}

export function createBuyerApp(deps: BuyerAppDeps): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>();
  const auth = requireAuth(deps.verifier);

  app.get("/health", (c) => c.json({ ok: true }));

  // Pré-verificação (preflight) de CORS do navegador: não leva credenciais, não lê nem cria nada.
  // Precisa responder 2xx ANTES da autenticação; as demais rotas continuam exigindo token.
  app.options("*", (c) => c.body(null, 204));

  // Tudo que cria tarefa, configura teto ou aciona o buyer exige token válido.
  app.use("/config", auth);
  app.use("/tasks", auth);
  app.use("/tasks/*", auth);

  app.get("/config", (c) =>
    c.json({
      network: NETWORK,
      asset: USDC_BASE_SEPOLIA,
      defaultBudgetUsdc: deps.budget.defaultBudgetUsdc,
      maxBudgetUsdc: deps.budget.maxBudgetUsdc,
    }),
  );

  app.post("/tasks", async (c) => {
    let json: unknown;
    try {
      json = await c.req.json();
    } catch {
      return c.json({ erro: "Corpo JSON inválido." }, 400);
    }
    const parsed = CreateTaskSchema.safeParse(json);
    if (!parsed.success) return c.json({ erro: "Pedido inválido.", detalhes: parsed.error.flatten() }, 400);

    let budgetAtomic: bigint;
    try {
      budgetAtomic = resolveBudget(parsed.data.budgetUsdc, deps.budget);
    } catch (err) {
      if (err instanceof BudgetError) return c.json({ erro: err.message }, 400);
      throw err;
    }

    const task = await createTask(deps.store, { ownerSub: c.get("user").sub, message: parsed.data.message, budgetAtomic });
    try {
      await deps.dispatcher.dispatch(task.taskId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await deps.store.update(task.taskId, { status: "failed", error: `Não foi possível iniciar a execução: ${message}` });
      return c.json({ erro: "Não foi possível iniciar a tarefa.", taskId: task.taskId }, 502);
    }
    return c.json({ taskId: task.taskId, status: "running", budgetUsdc: formatUsdc(budgetAtomic) }, 202);
  });

  app.get("/tasks", async (c) => {
    const tasks = await deps.store.listByOwner(c.get("user").sub);
    return c.json({ tasks: tasks.map(toView) });
  });

  app.get("/tasks/:id", async (c) => {
    const task = await deps.store.get(c.req.param("id"));
    // 404 (e não 403) para tarefas de outras pessoas: não revela que existem.
    if (!task || task.ownerSub !== c.get("user").sub) return c.json({ erro: "Tarefa não encontrada." }, 404);
    return c.json(toView(task));
  });

  return app;
}
