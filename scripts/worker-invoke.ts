/**
 * Invoca a Lambda de pagamento (a única com acesso à chave KMS) com permissão IAM do SEU usuário AWS.
 *
 *   npm run wallet:address   → mostra o endereço PÚBLICO da carteira KMS (para pedir USDC de teste no faucet)
 *   npm run wallet:smoke     → faz UMA compra de teste de 0,01 USDC na rede econômica e mostra o link do BaseScan
 */
import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { loadConfig } from "./lib/config.js";

const action = process.argv[2];
if (action !== "address" && action !== "smoke") {
  console.error("Uso: tsx scripts/worker-invoke.ts <address|smoke>");
  process.exit(1);
}

const cfg = loadConfig();
const lambda = new LambdaClient({ region: cfg.region });
const res = await lambda.send(new InvokeCommand({ FunctionName: cfg.paymentWorkerName, Payload: JSON.stringify({ action }) }));
const payload = res.Payload ? JSON.parse(new TextDecoder().decode(res.Payload)) : {};
if (res.FunctionError) {
  console.error("A Lambda retornou erro:", JSON.stringify(payload, null, 2));
  process.exit(1);
}
console.log(JSON.stringify(payload, null, 2));
if (action === "address") {
  console.log(`\nPeça USDC de teste (Base Sepolia) em https://faucet.circle.com para o endereço acima.`);
  console.log(`Confira o saldo em https://sepolia.basescan.org/address/${payload.address}`);
}
