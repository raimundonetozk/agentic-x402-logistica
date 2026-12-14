/**
 * Roda os 20 casos com o AGENTE REAL (via API deployada) e compara com a estratégia inicial (JatoExpress).
 * Custa USDC de teste e centavos de inferência no Bedrock. Use um teto e um nº de casos conscientes:
 *
 *   npm run cases:agent -- --budget 0.05 --limit 20 --md docs/evidencias/kpi-agente-real.md
 */
import { writeFileSync } from "node:fs";
import { baselinePolicy, formatUsdc, parseUsdc } from "@x402-logistica/shared";
import { CASES, caseToMessage } from "./lib/cases.js";
import { getToken, loadConfig, sleep } from "./lib/config.js";

const args = process.argv.slice(2);
const opt = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const budget = opt("budget") ?? "0.05";
const limit = Number(opt("limit") ?? CASES.length);
const md = opt("md");

const cfg = loadConfig();
const headers = { "content-type": "application/json", authorization: `Bearer ${await getToken(cfg)}` };

interface View {
  status: string;
  spentUsdc: string;
  decision?: { transportadora: string | null; precoBRL: number | null; entregaPrevista: string | null; justificativa: string };
  ledger: Array<{ offerId: string; status: string }>;
}

const rows: string[] = [];
const baseCosts: number[] = [];
const agentCosts: number[] = [];
const paired: Array<[number, number]> = [];
let spent = 0n;

for (const c of CASES.slice(0, limit)) {
  const created = await fetch(`${cfg.buyerApiUrl}/tasks`, { method: "POST", headers, body: JSON.stringify({ message: caseToMessage(c), budgetUsdc: budget }) });
  const { taskId } = (await created.json()) as { taskId: string };
  let view: View | undefined;
  for (let i = 0; i < 90; i++) {
    await sleep(2000);
    view = (await (await fetch(`${cfg.buyerApiUrl}/tasks/${taskId}`, { headers })).json()) as View;
    if (view.status !== "running") break;
  }
  const base = baselinePolicy(c);
  const d = view?.decision;
  const meets = !!d?.transportadora && !!d.entregaPrevista && new Date(d.entregaPrevista).getTime() <= new Date(c.prazoLimite).getTime();
  if (base.atendePrazo) baseCosts.push(base.precoBRL!);
  if (meets && d?.precoBRL != null) agentCosts.push(d.precoBRL);
  if (base.atendePrazo && meets && d?.precoBRL != null) paired.push([base.precoBRL!, d.precoBRL]);
  const spentUsdc = view?.spentUsdc ?? "0";
  spent += parseUsdc(spentUsdc);
  const buys = (view?.ledger ?? []).filter((l) => l.status === "confirmed").map((l) => l.offerId).join(" + ") || "nenhuma";
  rows.push(`| ${c.id} | ${c.origem}→${c.destino} | ${base.atendePrazo ? `R$ ${base.precoBRL!.toFixed(2)}` : "—"} | ${meets ? `${d!.transportadora} R$ ${d!.precoBRL!.toFixed(2)}` : "sem opção"} | ${buys} (${spentUsdc}) | ${view?.status} |`);
  console.log(rows.at(-1));
}

const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const pb = mean(paired.map((p) => p[0]));
const pa = mean(paired.map((p) => p[1]));
const text = [
  `# KPI com o agente real — ${Math.min(limit, CASES.length)} casos, teto ${budget} USDC de teste`,
  "",
  "| # | Rota | Baseline | Agente | Compras (USDC teste) | Status |",
  "|---|------|----------|--------|----------------------|--------|",
  ...rows,
  "",
  `- KPI baseline (custo médio por envio no prazo): R$ ${mean(baseCosts).toFixed(2)} (${baseCosts.length} envios)`,
  `- KPI agente: R$ ${mean(agentCosts).toFixed(2)} (${agentCosts.length} envios)`,
  `- Pareado (${paired.length} casos): baseline R$ ${pb.toFixed(2)} × agente R$ ${pa.toFixed(2)} → variação ${(((pa - pb) / pb) * 100).toFixed(1)}%`,
  `- Gasto em dados pagos (USDC de teste): ${formatUsdc(spent)}`,
].join("\n");
console.log("\n" + text);
if (md) writeFileSync(md, text + "\n");
