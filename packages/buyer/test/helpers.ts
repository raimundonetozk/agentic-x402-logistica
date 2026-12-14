import type { Message, Tool } from "@aws-sdk/client-bedrock-runtime";
import type { FacilitatorClient } from "@x402/core/server";
import type { ClientEvmSigner } from "@x402/evm";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSellerApp } from "@x402-logistica/seller/src/app.js";
import { NETWORK } from "@x402-logistica/shared";
import type { LlmClient, LlmTurn } from "../src/agent.js";

export const PAY_TO = "0x1111111111111111111111111111111111111111" as const;
export const SELLER_URL = "http://seller.test";
export const TX = `0x${"ab".repeat(32)}`;

/** Vendedor real (x402 v2) rodando em memória, com facilitador falso. */
export function inMemorySeller(payTo: `0x${string}` = PAY_TO) {
  const facilitator: FacilitatorClient = {
    getSupported: async () => ({ kinds: [{ x402Version: 2, scheme: "exact", network: NETWORK }], extensions: [], signers: { "eip155:*": [payTo] } }),
    verify: async () => ({ isValid: true, payer: payTo }),
    settle: async () => ({ success: true, transaction: TX, network: NETWORK, payer: payTo }),
  };
  const app = createSellerApp({ payTo, facilitator });
  const fetchImpl: typeof fetch = async (input, init) => app.fetch(new Request(input as string | URL | Request, init));
  return { app, fetchImpl };
}

/** Signer de teste que conta quantas vezes a "chave" foi usada. */
export function spySigner() {
  const account = privateKeyToAccount(generatePrivateKey());
  const spy = { signatures: 0 };
  const signer: ClientEvmSigner = {
    address: account.address,
    signTypedData: async (message) => {
      spy.signatures += 1;
      return account.signTypedData(message as Parameters<typeof account.signTypedData>[0]);
    },
  };
  return { signer, spy };
}

let counter = 0;
export const toolUse = (name: string, input: Record<string, unknown> = {}): Message => ({
  role: "assistant",
  content: [{ toolUse: { toolUseId: `tu-${++counter}`, name, input: input as never } }],
});

/** Modelo roteirizado: devolve as mensagens na ordem, ignorando as respostas das ferramentas. */
export function scriptedLlm(script: Message[]): LlmClient {
  let i = 0;
  return {
    async converse(_system: string, _messages: Message[], _tools: Tool[]): Promise<LlmTurn> {
      const message = script[i++];
      if (!message) throw new Error("Roteiro do modelo falso acabou.");
      return { message, inputTokens: 100, outputTokens: 20 };
    },
  };
}

export const shipment = { origem: "CGR", destino: "REC", pesoKg: 10, volumeM3: 0.05, prontoEm: "2026-12-10T14:00:00-03:00" };
