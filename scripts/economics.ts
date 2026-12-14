/**
 * Viabilidade econômica — simulação de UM endpoint pago na Base MAINNET (USDC real), em dois volumes mensais.
 *
 * Endpoint simulado: POST /rede-economica/cotacoes (US$ 0,01 por chamada).
 * Região AWS: us-east-1. Câmbio e volumes são HIPÓTESES (parâmetros abaixo). Preços de lista consultados
 * em 09–10/12/2026 (fontes em docs/VIABILIDADE.md). Nada aqui é garantia de preço futuro.
 *
 * Uso: npm run economics [-- --md docs/evidencias/viabilidade.md]
 */
import { writeFileSync } from "node:fs";

/* ------------------------------ PREÇOS (USD) ------------------------------ */
const P = {
  priceCall: 0.01, // preço do endpoint (USDC ≈ US$ 1)
  // Facilitador Coinbase CDP (docs.cdp.coinbase.com): 1.000 liquidações grátis/mês, depois US$ 0,001 cada. Verificação é grátis.
  cdpFreeSettlements: 1000,
  cdpFeePerSettlement: 0.001,
  // API Gateway HTTP API: US$ 1,00 por milhão de requisições (primeiros 300 mi).
  apiGwPerMillion: 1.0,
  // Lambda: US$ 0,20 por 1 mi de requisições; US$ 0,0000166667 por GB-s (preço x86 verificado; a stack usa arm64,
  // que costuma ser ~20% mais barato — usamos o x86 por conservadorismo).
  lambdaPerMillionReq: 0.2,
  lambdaPerGbSec: 0.0000166667,
  // AWS KMS: US$ 1/mês por chave; requisições assimétricas ≈ US$ 0,15 por 10.000 (exemplo oficial p/ ECC 256; secp256k1 ASSUMIDO igual).
  kmsKeyPerMonth: 1.0,
  kmsPer10kAsym: 0.15,
  // Bedrock, Claude Haiku 4.5, perfil de inferência US (fonte secundária: US$ 1,10 / US$ 5,50 por milhão de tokens).
  haikuInPerM: 1.1,
  haikuOutPerM: 5.5,
  // CloudWatch Logs: ~US$ 0,50/GB ingerido.
  logsPerGb: 0.5,
  // DynamoDB on-demand (aprox.): US$ 1,25/mi gravações, US$ 0,25/mi leituras.
  ddbWritePerM: 1.25,
  ddbReadPerM: 0.25,
};

/* ------------------------------ HIPÓTESES ------------------------------ */
const A = {
  volumes: [5_000, 500_000], // chamadas pagas por mês
  brlPerUsd: 5.5, // HIPÓTESE de câmbio (ajuste)
  // seller
  sellerDataCostPerCall: 0.001, // HIPÓTESE: custo de manter/licenciar a base de tarifas por chamada (US$)
  sellerRequestsPerPurchase: 2, // 1ª requisição recebe 402, 2ª leva o pagamento
  sellerLambdaMemGb: 0.25,
  sellerLambda402Sec: 0.05,
  sellerLambdaPaidSec: 2.5, // inclui verify + settle no facilitador (liquidação on-chain na Base)
  logKbPerRequest: 2,
  // buyer (por tarefa de frete)
  buyerTasksPerMonth: [5_000, 500_000],
  buyerPaidSpendPerTask: 0.022, // USDC médio por tarefa na simulação de 20 casos (npm run simulate)
  buyerPurchasesPerTask: 1.8, // compras médias por tarefa (idem)
  buyerTokensIn: 7_000,
  buyerTokensOut: 900,
  buyerWorkerSec: 20,
  buyerWorkerMemGb: 0.5,
  buyerApiRequestsPerTask: 8, // criar tarefa + polling + /ofertas
  // valor gerado pelo agente (simulação de KPI: R$ 171,09 → R$ 106,12 por envio no prazo; usamos a variação PAREADA)
  savingsPerTaskBrl: 171.09 - 107.72,
  // lucro-alvo para o "preço de equilíbrio" = 0 (ponto de equilíbrio)
};

const usd = (n: number, d = 2) => `US$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const usd4 = (n: number) => usd(n, 4);

function seller(n: number) {
  const revenue = n * P.priceCall;
  const settlements = n; // 1 liquidação por compra confirmada
  const cdp = Math.max(0, settlements - P.cdpFreeSettlements) * P.cdpFeePerSettlement;
  const reqs = n * A.sellerRequestsPerPurchase;
  const apiGw = (reqs / 1e6) * P.apiGwPerMillion;
  const lambdaReq = (reqs / 1e6) * P.lambdaPerMillionReq;
  const lambdaCompute = n * (A.sellerLambda402Sec + A.sellerLambdaPaidSec) * A.sellerLambdaMemGb * P.lambdaPerGbSec;
  const logs = ((reqs * A.logKbPerRequest) / 1e6) * P.logsPerGb; // KB → GB
  const data = n * A.sellerDataCostPerCall;
  const aws = apiGw + lambdaReq + lambdaCompute + logs;
  const cost = cdp + aws + data;
  return { n, revenue, cdp, apiGw, lambdaReq, lambdaCompute, logs, data, aws, cost, result: revenue - cost, breakEven: cost / n };
}

function buyer(tasks: number) {
  const purchases = tasks * A.buyerPurchasesPerTask;
  const paidData = tasks * A.buyerPaidSpendPerTask; // USDC pagos ao(s) vendedor(es)
  const inference = tasks * ((A.buyerTokensIn / 1e6) * P.haikuInPerM + (A.buyerTokensOut / 1e6) * P.haikuOutPerM);
  const kms = P.kmsKeyPerMonth + (purchases / 1e4) * P.kmsPer10kAsym;
  const worker = tasks * (A.buyerWorkerSec * A.buyerWorkerMemGb * P.lambdaPerGbSec + P.lambdaPerMillionReq / 1e6);
  const apiReqs = tasks * A.buyerApiRequestsPerTask;
  const api = (apiReqs / 1e6) * (P.apiGwPerMillion + P.lambdaPerMillionReq); // compute da Lambda da API é desprezível (~10 ms)
  const ddb = (tasks * 6 * P.ddbWritePerM) / 1e6 + (tasks * 10 * P.ddbReadPerM) / 1e6;
  const logs = ((tasks * 12 * A.logKbPerRequest) / 1e6) * P.logsPerGb;
  const infra = inference + kms + worker + api + ddb + logs;
  const totalCost = paidData + infra;
  const costPerTask = totalCost / tasks;
  // Economia mínima de frete por envio para o agente "se pagar" (empate), em R$.
  const breakEvenSavingsBrl = costPerTask * A.brlPerUsd;
  return { tasks, purchases, paidData, inference, kms, worker, api, ddb, logs, infra, totalCost, costPerTask, breakEvenSavingsBrl };
}

const L: string[] = [];
const out = (s = "") => L.push(s);

out("# Viabilidade econômica simulada — Base Mainnet (USDC real), us-east-1");
out();
out(`Endpoint: \`POST /rede-economica/cotacoes\` a ${usd(P.priceCall)} por chamada. Câmbio hipotético: US$ 1 = R$ ${A.brlPerUsd.toFixed(2).replace(".", ",")}.`);
out();
out("## Lado vendedor (seller)");
out();
out("| Item | " + A.volumes.map((v) => `${v.toLocaleString("pt-BR")} chamadas/mês`).join(" | ") + " |");
out("|---|" + A.volumes.map(() => "---:").join("|") + "|");
const S = A.volumes.map(seller);
const row = (label: string, f: (s: ReturnType<typeof seller>) => string) => out(`| ${label} | ${S.map(f).join(" | ")} |`);
row("**Receita** (USDC)", (s) => usd(s.revenue));
row("Facilitador CDP (liquidação)", (s) => `− ${usd(s.cdp)}`);
row("API Gateway", (s) => `− ${usd(s.apiGw, 3)}`);
row("Lambda (requisições + compute)", (s) => `− ${usd(s.lambdaReq + s.lambdaCompute, 3)}`);
row("CloudWatch Logs", (s) => `− ${usd(s.logs, 3)}`);
row("Dados (hipótese: US$ 0,001/chamada)", (s) => `− ${usd(s.data)}`);
row("**Custo total**", (s) => usd(s.cost));
row("**Resultado mensal**", (s) => usd(s.result));
row("Margem", (s) => `${((s.result / s.revenue) * 100).toFixed(1)}%`);
row("**Preço de equilíbrio por chamada**", (s) => usd4(s.breakEven));
out();
out("## Lado comprador (buyer / agente)");
out();
out("| Item | " + A.buyerTasksPerMonth.map((v) => `${v.toLocaleString("pt-BR")} tarefas/mês`).join(" | ") + " |");
out("|---|" + A.buyerTasksPerMonth.map(() => "---:").join("|") + "|");
const B = A.buyerTasksPerMonth.map(buyer);
const rowB = (label: string, f: (b: ReturnType<typeof buyer>) => string) => out(`| ${label} | ${B.map(f).join(" | ")} |`);
rowB("Dados pagos aos vendedores (USDC)", (b) => usd(b.paidData));
rowB("Inferência (Bedrock Haiku 4.5)", (b) => usd(b.inference));
rowB("Custódia/assinatura (KMS: chave + requisições)", (b) => usd(b.kms, 3));
rowB("Lambda worker + API + DynamoDB + logs", (b) => usd(b.worker + b.api + b.ddb + b.logs, 2));
rowB("**Custo total**", (b) => usd(b.totalCost));
rowB("**Custo por tarefa**", (b) => usd4(b.costPerTask));
rowB("**Economia mínima de frete por envio para empatar**", (b) => `R$ ${b.breakEvenSavingsBrl.toFixed(2).replace(".", ",")}`);
out();
out(
  `Referência (dados FICTÍCIOS): na simulação de KPI a economia pareada foi de R$ ${A.savingsPerTaskBrl.toFixed(2).replace(".", ",")} por envio, muito acima do ponto de equilíbrio acima — mas isso vale só para o conjunto simulado e não deve ser extrapolado como receita real.`,
);
out();
const m0 = S[0]!.result / S[0]!.revenue;
const m1 = S[1]!.result / S[1]!.revenue;
out(
  `Leitura: no vendedor a margem fica em ~${(m1 * 100).toFixed(0)}–${(m0 * 100).toFixed(0)}% nos dois volumes, porque os custos dominantes (taxa de liquidação do facilitador após as 1.000 grátis e o custo de dados) são por chamada; a infraestrutura AWS é irrisória (~US$ ${(S[1]!.aws / S[1]!.n).toFixed(5).replace(".", ",")} por chamada paga). O preço de equilíbrio (~US$ ${S[1]!.breakEven.toFixed(4).replace(".", ",")}) fica bem abaixo dos US$ 0,01 cobrados. No comprador, a inferência (US$ ${(B[0]!.inference / B[0]!.tasks).toFixed(4).replace(".", ",")}/tarefa) pesa mais que a chave KMS e a infraestrutura; o custo total por tarefa (~US$ ${B[0]!.costPerTask.toFixed(3).replace(".", ",")}) só se justifica se cada envio economizar mais que o ponto de equilíbrio.`,
);

const text = L.join("\n");
console.log(text);
const mdIdx = process.argv.indexOf("--md");
if (mdIdx >= 0 && process.argv[mdIdx + 1]) {
  writeFileSync(process.argv[mdIdx + 1]!, text + "\n");
  console.log(`\nSalvo em ${process.argv[mdIdx + 1]}`);
}
