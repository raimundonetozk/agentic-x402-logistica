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


describe("registro das recusas de pagamento", () => {
  /** Monta um pagamento qualquer a partir do 402 anunciado (o facilitador falso decide o resultado). */
  async function pagar(app: ReturnType<typeof createSellerApp>) {
    const init = { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } };
    const unpaid = await app.request("/rede-economica/cotacoes", init);
    const required = decodePaymentRequired(unpaid);
    const payload = {
      x402Version: 2,
      resource: required.resource,
      accepted: required.accepts[0],
      payload: { signature: "0x00", authorization: {} },
    };
    return app.request("/rede-economica/cotacoes", {
      ...init,
      headers: { ...init.headers, "payment-signature": Buffer.from(JSON.stringify(payload)).toString("base64") },
    });
  }

  it("verificação recusada pelo facilitador: devolve 402 e registra o motivo", async () => {
    const eventos: Array<Record<string, unknown>> = [];
    const facilitator: FacilitatorClient = {
      ...fakeFacilitator,
      verify: async () => ({ isValid: false, invalidReason: "invalid_exact_evm_payload_signature", payer: PAY_TO }),
    };
    const res = await pagar(createSellerApp({ payTo: PAY_TO, facilitator, log: (e) => eventos.push(e) }));
    expect(res.status).toBe(402);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ evento: "x402_verificacao_recusada", motivo: "invalid_exact_evm_payload_signature", valor: "10000" });
    expect(JSON.stringify(eventos)).not.toContain("signature\":\"0x00");
  });

  it("liquidação recusada: devolve 402 e registra o motivo", async () => {
    const eventos: Array<Record<string, unknown>> = [];
    const facilitator: FacilitatorClient = {
      ...fakeFacilitator,
      settle: async () => ({ success: false, errorReason: "insufficient_funds", transaction: "", network: NETWORK, payer: PAY_TO }),
    };
    const res = await pagar(createSellerApp({ payTo: PAY_TO, facilitator, log: (e) => eventos.push(e) }));
    expect(res.status).toBe(402);
    expect(eventos.some((e) => String(e.evento).startsWith("x402_liquidacao"))).toBe(true);
    expect(JSON.stringify(eventos)).toContain("insufficient_funds");
  });

  it("pagamento aceito: responde 200 e não registra recusa", async () => {
    const eventos: Array<Record<string, unknown>> = [];
    const res = await pagar(createSellerApp({ payTo: PAY_TO, facilitator: fakeFacilitator, log: (e) => eventos.push(e) }));
    expect(res.status).toBe(200);
    expect(eventos).toHaveLength(0);
  });
});
