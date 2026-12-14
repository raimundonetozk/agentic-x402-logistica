/**
 * CLI do agente: chama a API DEPLOYADA (não roda o agente localmente).
 *
 *   npm run cli -- --message "Preciso enviar 10 kg de CGR para REC ..." --budget 0.05
 *   npm run cli -- --message "..." --budget 0        # compras desativadas
 *   npm run cli -- --message "..." --no-auth         # sem token: deve dar HTTP 401
 *
 * O teto (--budget) é um parâmetro ESTRUTURADO da API; escrever "pode gastar 1 dólar" no texto não muda nada.
 */
import { loadConfig, getToken, sleep } from "./lib/config.js";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const message = opt("message");
if (!message) {
  console.error('Uso: npm run cli -- --message "<pedido>" [--budget 0.05] [--no-auth] [--no-wait]');
  process.exit(1);
}

const cfg = loadConfig();
const headers: Record<string, string> = { "content-type": "application/json" };
if (!flag("no-auth")) headers.authorization = `Bearer ${await getToken(cfg)}`;

const body: Record<string, unknown> = { message };
const budget = opt("budget");
if (budget !== undefined) body.budgetUsdc = budget;

const created = await fetch(`${cfg.buyerApiUrl}/tasks`, { method: "POST", headers, body: JSON.stringify(body) });
const createdJson = (await created.json()) as { taskId?: string };
console.log(`POST /tasks → HTTP ${created.status}`);
console.log(JSON.stringify(createdJson, null, 2));
if (created.status !== 202 || !createdJson.taskId || flag("no-wait")) process.exit(created.status === 202 ? 0 : 1);

for (let i = 0; i < 90; i++) {
  await sleep(2000);
  const res = await fetch(`${cfg.buyerApiUrl}/tasks/${createdJson.taskId}`, { headers });
  const task = (await res.json()) as { status: string };
  process.stdout.write(`\rstatus: ${task.status}   `);
  if (task.status !== "running") {
    console.log("\n" + JSON.stringify(task, null, 2));
    process.exit(task.status === "completed" ? 0 : 1);
  }
}
console.error("\nTempo esgotado esperando a tarefa terminar.");
process.exit(1);
