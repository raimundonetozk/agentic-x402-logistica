/**
 * Teste de acesso exigido no desafio:
 *  1) chamar a API do buyer SEM token → HTTP 401, e confirmar que NÃO criou tarefa nem iniciou compra;
 *  2) repetir COM token de convidado → tarefa criada e em execução.
 */
import { getToken, loadConfig, sleep } from "./lib/config.js";

const cfg = loadConfig();
const token = await getToken(cfg);
const auth = { authorization: `Bearer ${token}` };
const json = { "content-type": "application/json" };
const pedido = { message: "Preciso enviar 10 kg (0,05 m³) de CGR para REC. Pronto em 2026-12-14T09:00:00-03:00 (prontoEm), prazo 2026-12-18T18:00:00-03:00 (prazo).", budgetUsdc: "0.05" };

const count = async () => ((await (await fetch(`${cfg.buyerApiUrl}/tasks`, { headers: auth })).json()) as { tasks: unknown[] }).tasks.length;

const before = await count();
console.log(`Tarefas do convidado ANTES: ${before}`);

console.log("\n[1] POST /tasks SEM token");
const denied = await fetch(`${cfg.buyerApiUrl}/tasks`, { method: "POST", headers: json, body: JSON.stringify(pedido) });
console.log(`    → HTTP ${denied.status} ${denied.headers.get("www-authenticate") ?? ""}`);
console.log(`    esperado: 401 → ${denied.status === 401 ? "OK" : "FALHOU"}`);

console.log("\n[1b] GET /config SEM token e POST /tasks com token INVÁLIDO");
const noCfg = await fetch(`${cfg.buyerApiUrl}/config`);
const bad = await fetch(`${cfg.buyerApiUrl}/tasks`, { method: "POST", headers: { ...json, authorization: "Bearer token.invalido.aqui" }, body: JSON.stringify(pedido) });
console.log(`    /config sem token → ${noCfg.status}; /tasks com token inválido → ${bad.status} (esperado 401 e 401)`);

await sleep(1500);
const after = await count();
console.log(`\nTarefas do convidado DEPOIS das chamadas negadas: ${after}  (${after === before ? "OK, nada foi criado" : "FALHOU: algo foi criado!"})`);

console.log("\n[2] POST /tasks COM token de convidado");
const ok = await fetch(`${cfg.buyerApiUrl}/tasks`, { method: "POST", headers: { ...json, ...auth }, body: JSON.stringify(pedido) });
const created = (await ok.json()) as { taskId: string };
console.log(`    → HTTP ${ok.status}`, JSON.stringify(created));
await sleep(1500);
const view = (await (await fetch(`${cfg.buyerApiUrl}/tasks/${created.taskId}`, { headers: auth })).json()) as { status: string; events: unknown[] };
console.log(`    status da tarefa: ${view.status}; eventos: ${view.events.length}`);
console.log("\nGuarde esta saída em docs/EVIDENCIAS.md (item Teste de acesso).");
