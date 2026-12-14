import { describe, expect, it } from "vitest";
import type { FacilitatorClient } from "@x402/core/server";
import type { ClientEvmSigner } from "@x402/evm";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSellerApp } from "@x402-logistica/seller/src/app.js";
import { BudgetLedger, NETWORK, getOffer, parseUsdc } from "@x402-logistica/shared";
import { Payer } from "../src/payer.js";

const PAY_TO = "0x1111111111111111111111111111111111111111" as const;
const TX = `0x${"ab".repeat(32)}`;
const BASE = "http://seller.test";

function setup(opts: { sellerPayTo?: `0x${string}`; settleOk?: boolean } = {}) {
  const facilitator: FacilitatorClient = {
    getSupported: async () => ({ kinds: [{ x402Version: 2, scheme: "exact", network: NETWORK }], extensions: [], signers: { "eip155:*": [PAY_TO] } }),
    verify: async () => ({ isValid: true, payer: PAY_TO }),
    settle: async () =>
      opts.settleOk === false
        ? { success: false, errorReason: "insufficient_funds", transaction: "", network: NETWORK }
        : { success: true, transaction: TX, network: NETWORK, payer: PAY_TO },
  };
  const seller = createSellerApp({ payTo: opts.sellerPayTo ?? PAY_TO, facilitator });
  const fetchImpl: typeof fetch = async (input, init) => seller.fetch(new Request(input as string | URL | Request, init));

  const account = privateKeyToAccount(generatePrivateKey());
  const spy = { signatures: 0 };
  const signer: ClientEvmSigner = {
    address: account.address,
    signTypedData: async (message) => {
      spy.signatures += 1; // conta quantas vezes a "chave" foi usada
      return account.signTypedData(message as Parameters<typeof account.signTypedData>[0]);
    },
  };
  const make = (capUsdc: string) => {
    const ledger = new BudgetLedger(parseUsdc(capUsdc));
    const payer = new Payer({ signer, ledger, expectedPayTo: PAY_TO, fetchImpl });
    return { ledger, payer };
  };
  return { make, spy };
}

const express = getOffer("rede-expressa");
const punctual = getOffer("pontualidade");
const economy = getOffer("rede-economica");

const expressInit = (): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ origem: "CGR", destino: "REC", pesoKg: 10, volumeM3: 0.05, prontoEm: "2026-12-10T14:00:00-03:00" }),
});

describe("Payer: compra autorizada (x402 ponta a ponta, em memória)", () => {
  it("assina, paga, recebe o dado e confirma o gasto com o hash da transação", async () => {
    const { make, spy } = setup();
    const { payer, ledger } = make("0.05");
    const r = await payer.call(express, `${BASE}${express.path}`, expressInit());
    expect(r.status).toBe("purchased");
    if (r.status !== "purchased") return;
    expect((r.data as { cotacoes: unknown[] }).cotacoes.length).toBeGreaterThan(0);
    expect(r.txHash).toBe(TX);
    expect(spy.signatures).toBe(1);
    expect(ledger.confirmed).toBe(parseUsdc("0.03"));
    expect(ledger.available).toBe(parseUsdc("0.02"));
    expect(ledger.snapshot().entries[0]).toMatchObject({ status: "confirmed", txHash: TX });
  });
});

describe("Payer: teto insuficiente — bloqueio ANTES da assinatura", () => {
  it("com teto 0,05 as duas consultas (0,03 + 0,02) passam", async () => {
    const { make, spy } = setup();
    const { payer, ledger } = make("0.05");
    expect((await payer.call(express, `${BASE}${express.path}`, expressInit())).status).toBe("purchased");
    expect((await payer.call(punctual, `${BASE}${punctual.path}?origem=CGR&destino=REC`)).status).toBe("purchased");
    expect(spy.signatures).toBe(2);
    expect(ledger.confirmed).toBe(parseUsdc("0.05"));
    expect(ledger.available).toBe(0n);
  });

  it("com teto 0,03, depois de gastar 0,03 a consulta de 0,02 é bloqueada sem assinar", async () => {
    const { make, spy } = setup();
    const { payer, ledger } = make("0.03");
    expect((await payer.call(express, `${BASE}${express.path}`, expressInit())).status).toBe("purchased");
    expect(spy.signatures).toBe(1);

    const blocked = await payer.call(punctual, `${BASE}${punctual.path}?origem=CGR&destino=REC`);
    expect(blocked).toMatchObject({ status: "blocked", code: "INSUFFICIENT_BUDGET" });
    expect(spy.signatures).toBe(1); // nenhuma assinatura nova
    expect(ledger.confirmed).toBe(parseUsdc("0.03"));
    const last = ledger.snapshot().entries.at(-1)!;
    expect(last).toMatchObject({ status: "blocked", offerId: "pontualidade", code: "INSUFFICIENT_BUDGET" });
  });

  it("teto zero desativa compras", async () => {
    const { make, spy } = setup();
    const { payer, ledger } = make("0");
    const r = await payer.call(economy, `${BASE}${economy.path}`, expressInit());
    expect(r).toMatchObject({ status: "blocked", code: "BUDGET_DISABLED" });
    expect(spy.signatures).toBe(0);
    expect(ledger.confirmed).toBe(0n);
  });
});

describe("Payer: validação de destinatário e liquidação", () => {
  it("bloqueia vendedor que anuncia outro destinatário (payTo)", async () => {
    const { make, spy } = setup({ sellerPayTo: "0x2222222222222222222222222222222222222222" });
    const { payer } = make("0.05");
    const r = await payer.call(economy, `${BASE}${economy.path}`, expressInit());
    expect(r).toMatchObject({ status: "blocked", code: "WRONG_RECIPIENT" });
    expect(spy.signatures).toBe(0);
  });

  it("se a liquidação falha, o valor reservado volta ao saldo", async () => {
    const { make } = setup({ settleOk: false });
    const { payer, ledger } = make("0.05");
    const r = await payer.call(express, `${BASE}${express.path}`, expressInit());
    expect(r.status).toBe("error");
    expect(ledger.confirmed).toBe(0n);
    expect(ledger.available).toBe(parseUsdc("0.05"));
  });
});
