import { describe, expect, it } from "vitest";
import type { FacilitatorClient } from "@x402/core/server";
import { NETWORK, USDC_BASE_SEPOLIA } from "@x402-logistica/shared";
import { createSellerApp } from "../src/app.js";

const PAY_TO = "0x1111111111111111111111111111111111111111" as const;

/** Facilitador falso: os testes não dependem da internet. */
const fakeFacilitator: FacilitatorClient = {
  getSupported: async () => ({
    kinds: [{ x402Version: 2, scheme: "exact", network: NETWORK }],
    extensions: [],
    signers: { "eip155:*": [PAY_TO] },
  }),
  verify: async () => ({ isValid: true, payer: PAY_TO }),
  settle: async () => ({ success: true, transaction: `0x${"ab".repeat(32)}`, network: NETWORK, payer: PAY_TO }),
};

const app = createSellerApp({ payTo: PAY_TO, facilitator: fakeFacilitator });

const body = {
  origem: "CGR",
  destino: "REC",
  pesoKg: 10,
  volumeM3: 0.05,
  prontoEm: "2026-12-10T14:00:00-03:00",
};

function decodePaymentRequired(res: Response) {
  const header = res.headers.get("payment-required");
  expect(header, "cabeçalho PAYMENT-REQUIRED").toBeTruthy();
  return JSON.parse(Buffer.from(header!, "base64").toString("utf8"));
}

describe("rotas gratuitas", () => {
  it("GET /ofertas publica preço, cobertura e atualização sem cobrar", async () => {
    const res = await app.request("/ofertas");
    expect(res.status).toBe(200);
    const json = (await res.json()) as { rede: string; ofertas: Array<{ precoUsdc: string; cobertura: string; atualizacao: string }> };
    expect(json.rede).toBe(NETWORK);
    expect(json.ofertas.map((o) => o.precoUsdc)).toEqual(["0.01", "0.03", "0.02"]);
    for (const o of json.ofertas) {
      expect(o.cobertura).toBeTruthy();
      expect(o.atualizacao).toBeTruthy();
    }
  });
});

describe("HTTP 402 nas três rotas pagas (x402 v2, Base Sepolia)", () => {
  const cases: Array<[string, string, RequestInit, string]> = [
    ["rede econômica", "/rede-economica/cotacoes", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }, "10000"],
    ["rede expressa", "/rede-expressa/cotacoes", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }, "30000"],
    ["pontualidade", "/historico/pontualidade?origem=CGR&destino=REC", { method: "GET" }, "20000"],
  ];

  it.each(cases)("%s anuncia o preço fixo via 402", async (_nome, path, init, amount) => {
    const res = await app.request(path, init);
    expect(res.status).toBe(402);
    const required = decodePaymentRequired(res);
    expect(required.x402Version).toBe(2);
    const accept = required.accepts[0];
    expect(accept).toMatchObject({
      scheme: "exact",
      network: NETWORK,
      amount,
      payTo: PAY_TO,
    });
    expect(accept.asset.toLowerCase()).toBe(USDC_BASE_SEPOLIA.toLowerCase());
  });
});

describe("validação antes do pagamento", () => {
  it("corpo inválido devolve 400 (e não 402)", async () => {
    const res = await app.request("/rede-expressa/cotacoes", {
      method: "POST",
      body: JSON.stringify({ ...body, origem: "XXX" }),
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(400);
  });

  it("query inválida devolve 400", async () => {
    const res = await app.request("/historico/pontualidade?origem=CGR");
    expect(res.status).toBe(400);
  });
});
