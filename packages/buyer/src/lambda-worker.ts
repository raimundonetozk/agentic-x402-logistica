import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { KMSClient } from "@aws-sdk/client-kms";
import type { ClientEvmSigner } from "@x402/evm";
import { BudgetLedger, getOffer, parseUsdc } from "@x402-logistica/shared";
import { DEFAULT_MODEL_ID, bedrockLlm } from "./agent.js";
import { requireEnv } from "./env.js";
import { awsKmsBackend, createKmsAccount } from "./kms-account.js";
import { Payer } from "./payer.js";
import { runTask } from "./runner.js";
import { DynamoTaskStore } from "./store.js";

/**
 * Lambda de PAGAMENTO — a única função com permissão de usar a chave KMS (kms:Sign).
 *
 * Eventos aceitos:
 *   { "taskId": "..." }       roda a tarefa do agente (disparado pela API autenticada)
 *   { "action": "address" }   devolve o endereço público da carteira (para pedir USDC de teste)
 *   { "action": "smoke" }     faz UMA compra de teste (0,01 USDC) na rede econômica
 * As ações "address" e "smoke" só são alcançáveis por quem tem permissão IAM de invocar esta função.
 */
type WorkerEvent = { taskId?: string; action?: "address" | "smoke" };

let signerPromise: Promise<ClientEvmSigner & { address: `0x${string}` }> | undefined;
function getSigner() {
  signerPromise ??= createKmsAccount(awsKmsBackend(new KMSClient({}), requireEnv("KMS_KEY_ID")));
  return signerPromise;
}

const SAMPLE_BODY = { origem: "CGR", destino: "REC", pesoKg: 10, volumeM3: 0.05, prontoEm: "2026-12-10T14:00:00-03:00" };

export const handler = async (event: WorkerEvent) => {
  if (event.action === "address") {
    return { address: (await getSigner()).address, network: "eip155:84532" };
  }

  if (event.action === "smoke") {
    const sellerUrl = requireEnv("SELLER_URL");
    const offer = getOffer("rede-economica");
    const signer = await getSigner();
    const ledger = new BudgetLedger(parseUsdc("0.01"));
    const payer = new Payer({ signer, ledger, expectedPayTo: requireEnv("SELLER_PAY_TO") });
    const result = await payer.call(offer, `${sellerUrl}${offer.path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(SAMPLE_BODY),
    });
    return {
      buyer: signer.address,
      result: result.status === "purchased" ? { ...result, amountAtomic: result.amountAtomic.toString() } : result,
      explorer: result.status === "purchased" && result.txHash ? `https://sepolia.basescan.org/tx/${result.txHash}` : undefined,
      ledger: ledger.snapshot(),
    };
  }

  if (event.taskId) {
    const final = await runTask(event.taskId, {
      store: new DynamoTaskStore(requireEnv("TABLE_NAME")),
      llm: bedrockLlm(new BedrockRuntimeClient({ region: process.env.BEDROCK_REGION || process.env.AWS_REGION }), process.env.BEDROCK_MODEL_ID || DEFAULT_MODEL_ID),
      getSigner,
      sellerUrl: requireEnv("SELLER_URL"),
      sellerPayTo: requireEnv("SELLER_PAY_TO"),
    });
    return { taskId: final.taskId, status: final.status };
  }

  throw new Error("Evento inválido: informe taskId ou action.");
};
