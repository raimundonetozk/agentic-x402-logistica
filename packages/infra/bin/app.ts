import { App } from "aws-cdk-lib";
import { LogisticaX402Stack } from "../lib/stack.js";

const app = new App();

const sellerPayTo = String(app.node.tryGetContext("sellerPayTo") ?? "");
if (!/^0x[0-9a-fA-F]{40}$/.test(sellerPayTo)) {
  throw new Error(
    "Informe o endereço que RECEBE os pagamentos do vendedor: cdk deploy -c sellerPayTo=0xSEU_ENDERECO (carteira pública, Base Sepolia).",
  );
}

const webHosting = String(app.node.tryGetContext("webHosting") ?? "local");
if (webHosting !== "local" && webHosting !== "lambda" && webHosting !== "cloudfront") {
  throw new Error('webHosting deve ser "local" (padrão), "lambda" (site em Lambda) ou "cloudfront".');
}

new LogisticaX402Stack(app, "LogisticaX402", {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? "us-east-1" },
  sellerPayTo,
  facilitatorUrl: String(app.node.tryGetContext("facilitatorUrl") ?? "https://x402.org/facilitator"),
  defaultBudgetUsdc: String(app.node.tryGetContext("defaultBudgetUsdc") ?? "0.05"),
  maxBudgetUsdc: String(app.node.tryGetContext("maxBudgetUsdc") ?? "0.50"),
  bedrockModelId: String(app.node.tryGetContext("bedrockModelId") ?? "us.anthropic.claude-haiku-4-5-20251001-v1:0"),
  alertEmail: app.node.tryGetContext("alertEmail") ? String(app.node.tryGetContext("alertEmail")) : undefined,
  monthlyBudgetUsd: Number(app.node.tryGetContext("monthlyBudgetUsd") ?? 15),
  webHosting: webHosting as "local" | "lambda" | "cloudfront",
});
