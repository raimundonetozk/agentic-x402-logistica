/**
 * Simulação OFFLINE do KPI (sem AWS, sem custo): estratégia inicial × agente.
 *
 *   KPI = custo médio do frete por envio que atende ao prazo (R$)
 *
 * - baseline: contratar sempre a JatoExpress, sem comparar e sem consultar nada (gasto 0 em dados).
 * - agente:   política de referência `agentPolicy` (a mesma descrita no prompt do agente real),
 *             com o teto informado (padrão 0,05 USDC de teste).
 *
 * Dados de transportadoras/preços são FICTÍCIOS e determinísticos. O gasto em dados pagos é em USDC de teste
 * e é reportado SEPARADO do frete (R$).
 *
 * Uso: npm run simulate [-- --budget 0.05] [-- --md docs/evidencias/kpi-simulado.md]
 */
import { writeFileSync } from "node:fs";
import { agentPolicy, baselinePolicy, formatUsdc, parseUsdc } from "@x402-logistica/shared";
import { CASES } from "./lib/cases.js";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const budget = parseUsdc(opt("budget") ?? "0.05");
const mdPath = opt("md");

const brl = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

interface Row {
  id: number;
  rota: string;
  baseline: ReturnType<typeof baselinePolicy>;
  agent: ReturnType<typeof agentPolicy>;
}
const rows: Row[] = CASES.map((c) => ({
  id: c.id,
  rota: `${c.origem}→${c.destino}`,
  baseline: baselinePolicy(c),
  agent: agentPolicy(c, budget),
}));

const baseOk = rows.filter((r) => r.baseline.atendePrazo);
const agentOk = rows.filter((r) => r.agent.decision.atendePrazo);
const both = rows.filter((r) => r.baseline.atendePrazo && r.agent.decision.atendePrazo);

const kpiBase = mean(baseOk.map((r) => r.baseline.precoBRL!));
const kpiAgent = mean(agentOk.map((r) => r.agent.decision.precoBRL!));
const pairedBase = mean(both.map((r) => r.baseline.precoBRL!));
const pairedAgent = mean(both.map((r) => r.agent.decision.precoBRL!));
const spent = rows.reduce((a, r) => a + r.agent.spentAtomic, 0n);
const noSpend = rows.filter((r) => r.agent.spentAtomic === 0n).length;

const lines: string[] = [];
const out = (s = "") => lines.push(s);

out(`# KPI simulado — baseline × agente (${CASES.length} casos, teto ${formatUsdc(budget)} USDC de teste por tarefa)`);
out();
out("| # | Rota | Baseline (JatoExpress) | Agente | Compras (USDC teste) | Motivo |");
out("|---|------|------------------------|--------|----------------------|--------|");
for (const r of rows) {
  const b = r.baseline.atendePrazo ? `${brl(r.baseline.precoBRL!)} ✔` : r.baseline.precoBRL ? `${brl(r.baseline.precoBRL)} ✘ prazo` : "sem opção";
  const a = r.agent.decision.atendePrazo ? `${r.agent.decision.transportadora} ${brl(r.agent.decision.precoBRL!)} ✔` : "sem opção que cumpra";
  const buys = r.agent.purchases.length ? `${r.agent.purchases.join(" + ")} (${formatUsdc(r.agent.spentAtomic)})` : "nenhuma (0)";
  out(`| ${r.id} | ${r.rota} | ${b} | ${a} | ${buys} | ${r.agent.decision.motivo} |`);
}
out();
out("## Resumo");
out();
out(`- Casos: **${CASES.length}** (dados fictícios e determinísticos).`);
out(`- Envios atendidos no prazo — baseline: **${baseOk.length}**; agente: **${agentOk.length}**.`);
out(`- **KPI (custo médio do frete por envio que atende ao prazo)** — baseline: **${brl(kpiBase)}**; agente: **${brl(kpiAgent)}**.`);
out(`- Comparação pareada (só os ${both.length} casos em que os dois atendem): baseline ${brl(pairedBase)} × agente ${brl(pairedAgent)} → variação **${(((pairedAgent - pairedBase) / pairedBase) * 100).toFixed(1)}%**.`);
out(`- Casos extras que só o agente resolveu: **${agentOk.length - both.length}** (ex.: rotas que a JatoExpress não cobre ou prazos longos em que a rede econômica basta).`);
out(`- Gasto em dados pagos (USDC de teste, separado do frete): total **${formatUsdc(spent)}**, média **${formatUsdc(spent / BigInt(CASES.length))}** por caso; **${noSpend}** casos com gasto zero (dados gratuitos bastaram).`);
out();
out("> Atenção: os números acima vêm da política de referência determinística, sobre dados simulados. A execução com o agente real (LLM) está em `npm run cases:agent` e deve ser registrada em docs/EVIDENCIAS.md.");

const text = lines.join("\n");
console.log(text);
if (mdPath) {
  writeFileSync(mdPath, text + "\n");
  console.log(`\nSalvo em ${mdPath}`);
}
