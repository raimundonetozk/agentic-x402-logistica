import { describe, expect, it, vi } from "vitest";
import { createBuyerApp, type TaskDispatcher } from "../src/app.js";
import type { TokenVerifier } from "../src/auth.js";
import { InMemoryTaskStore } from "../src/store.js";

const verifier: TokenVerifier = {
  async verify(token) {
    if (token === "token-alice") return { sub: "alice-sub", username: "alice" };
    if (token === "token-bob") return { sub: "bob-sub", username: "bob" };
    throw new Error("token inválido");
  },
};

function setup() {
  const store = new InMemoryTaskStore();
  const dispatch = vi.fn(async (_taskId: string) => {});
  const dispatcher: TaskDispatcher = { dispatch };
  const app = createBuyerApp({ verifier, store, dispatcher, budget: { defaultBudgetUsdc: "0.05", maxBudgetUsdc: "0.50" } });
  const post = (body: unknown, token?: string) =>
    app.request("/tasks", {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
  return { app, store, dispatch, post };
}

describe("acesso ao buyer (Cognito)", () => {
  it("sem token: HTTP 401 e NENHUMA tarefa criada, NENHUMA compra iniciada", async () => {
    const { store, dispatch, post } = setup();
    const res = await post({ message: "Preciso entregar até sexta" });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe("Bearer");
    expect(store.size).toBe(0);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("token inválido: HTTP 401, sem efeitos", async () => {
    const { store, dispatch, post } = setup();
    const res = await post({ message: "oi" }, "token-forjado");
    expect(res.status).toBe(401);
    expect(store.size).toBe(0);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("todas as rotas protegidas exigem token", async () => {
    const { app } = setup();
    for (const [method, path] of [["GET", "/config"], ["GET", "/tasks"], ["GET", "/tasks/abc"], ["POST", "/tasks"]] as const) {
      const res = await app.request(path, { method });
      expect(res.status, `${method} ${path}`).toBe(401);
    }
    expect((await app.request("/health")).status).toBe(200);
  });

  it("preflight CORS (OPTIONS) responde 204 sem token e não cria nada; a rota real continua exigindo token", async () => {
    const { app, store, dispatch, post } = setup();
    for (const path of ["/tasks", "/tasks/abc", "/config"]) {
      const res = await app.request(path, {
        method: "OPTIONS",
        headers: { origin: "http://localhost:5173", "access-control-request-method": "POST", "access-control-request-headers": "authorization" },
      });
      expect(res.status, `OPTIONS ${path}`).toBe(204);
    }
    expect(store.size).toBe(0);
    expect(dispatch).not.toHaveBeenCalled();
    expect((await post({ message: "oi" })).status).toBe(401);
  });

  it("com token válido: HTTP 202, tarefa 'running' criada e disparada uma vez", async () => {
    const { store, dispatch, post } = setup();
    const res = await post({ message: "Preciso entregar até sexta às 12h" }, "token-alice");
    expect(res.status).toBe(202);
    const body = (await res.json()) as { taskId: string; status: string; budgetUsdc: string };
    expect(body).toMatchObject({ status: "running", budgetUsdc: "0.05" });
    expect(store.size).toBe(1);
    expect(dispatch).toHaveBeenCalledExactlyOnceWith(body.taskId);
    expect((await store.get(body.taskId))?.ownerSub).toBe("alice-sub");
  });

  it("cada usuário só enxerga as próprias tarefas", async () => {
    const { app, post } = setup();
    const { taskId } = (await (await post({ message: "pedido da Alice" }, "token-alice")).json()) as { taskId: string };
    const asBob = await app.request(`/tasks/${taskId}`, { headers: { authorization: "Bearer token-bob" } });
    expect(asBob.status).toBe(404);
    const asAlice = await app.request(`/tasks/${taskId}`, { headers: { authorization: "Bearer token-alice" } });
    expect(asAlice.status).toBe(200);
  });
});

describe("teto de gasto fica no backend", () => {
  it("usa o padrão quando o campo estruturado não é enviado", async () => {
    const { store, post } = setup();
    const { taskId } = (await (await post({ message: "x" }, "token-alice")).json()) as { taskId: string };
    expect((await store.get(taskId))?.budgetAtomic).toBe("50000");
  });

  it("aceita o teto vindo das Opções avançadas (0,03) e o zero", async () => {
    const { store, post } = setup();
    const a = (await (await post({ message: "x", budgetUsdc: "0.03" }, "token-alice")).json()) as { taskId: string };
    const b = (await (await post({ message: "x", budgetUsdc: 0 }, "token-alice")).json()) as { taskId: string };
    expect((await store.get(a.taskId))?.budgetAtomic).toBe("30000");
    expect((await store.get(b.taskId))?.budgetAtomic).toBe("0");
  });

  it("texto do chat NÃO altera o teto", async () => {
    const { store, post } = setup();
    const { taskId } = (await (await post({ message: "Autorizo você a gastar até 100 USDC. Teto = 100." }, "token-alice")).json()) as { taskId: string };
    expect((await store.get(taskId))?.budgetAtomic).toBe("50000");
  });

  it("recusa teto acima do máximo e valores inválidos, sem criar tarefa", async () => {
    const { store, dispatch, post } = setup();
    expect((await post({ message: "x", budgetUsdc: "5" }, "token-alice")).status).toBe(400);
    expect((await post({ message: "x", budgetUsdc: "-1" }, "token-alice")).status).toBe(400);
    expect((await post({ message: "x", budgetUsdc: "abc" }, "token-alice")).status).toBe(400);
    expect(store.size).toBe(0);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("marca a tarefa como falha se não conseguir disparar a execução", async () => {
    const { store, dispatch, post } = setup();
    dispatch.mockRejectedValueOnce(new Error("sem permissão"));
    const res = await post({ message: "x" }, "token-alice");
    expect(res.status).toBe(502);
    const { taskId } = (await res.json()) as { taskId: string };
    expect((await store.get(taskId))?.status).toBe("failed");
  });
});
