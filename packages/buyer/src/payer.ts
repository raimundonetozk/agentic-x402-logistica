import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { x402Client } from "@x402/core/client";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import type { ClientEvmSigner } from "@x402/evm";
import { wrapFetchWithPayment } from "@x402/fetch";
import {
  NETWORK,
  USDC_BASE_SEPOLIA,
  checkPayment,
  offerPriceAtomic,
  type BudgetLedger,
  type ExpectedPayment,
  type PaidOffer,
} from "@x402-logistica/shared";

export type PaidCallResult =
  | { status: "purchased"; data: unknown; txHash?: string; amountAtomic: bigint }
  | { status: "blocked"; code: string; reason: string }
  | { status: "error"; reason: string };

export interface PayerOptions {
  signer: ClientEvmSigner;
  ledger: BudgetLedger;
  /** Endereço que o vendedor deve usar para receber (vem da configuração, nunca do 402). */
  expectedPayTo: string;
  network?: string;
  asset?: string;
  fetchImpl?: typeof fetch;
  /** Chamado a cada mudança no livro-caixa (para persistir). */
  onLedgerChange?: () => Promise<void> | void;
}

interface CallContext {
  offer: PaidOffer;
  entryId: string;
  reserved: boolean;
  signed: boolean;
  blocked?: { code: string; reason: string };
  txHash?: string;
  settled?: boolean;
}

/**
 * Executa chamadas pagas ao vendedor com TODAS as travas antes da assinatura:
 *  1. o hook onBeforePaymentCreation valida rede, ativo, destinatário, valor e saldo;
 *  2. só depois de reservar o valor no livro-caixa o x402 assina (via KMS);
 *  3. o gasto só é confirmado quando a liquidação retorna sucesso.
 */
export class Payer {
  private readonly storage = new AsyncLocalStorage<CallContext>();
  private readonly paidFetch: typeof fetch;
  private readonly network: string;
  private readonly asset: string;

  constructor(private readonly opts: PayerOptions) {
    this.network = opts.network ?? NETWORK;
    this.asset = opts.asset ?? USDC_BASE_SEPOLIA;
    const { ledger } = opts;
    const persist = async () => {
      await opts.onLedgerChange?.();
    };

    const client = new x402Client().register(NETWORK, new ExactEvmScheme(opts.signer));

    client.onBeforePaymentCreation(async ({ selectedRequirements }) => {
      const ctx = this.storage.getStore();
      if (!ctx) return { abort: true as const, reason: "Pagamento fora de uma chamada autorizada." };

      const expected: ExpectedPayment = {
        scheme: "exact",
        network: this.network,
        asset: this.asset,
        payTo: opts.expectedPayTo,
        amountAtomic: offerPriceAtomic(ctx.offer),
      };
      const check = checkPayment(selectedRequirements, expected, ledger);
      if (!check.ok) {
        ctx.blocked = { code: check.code, reason: check.reason };
        ledger.recordBlocked(ctx.entryId, ctx.offer.id, expected.amountAtomic, check.code, check.reason);
        await persist();
        return { abort: true as const, reason: `[${check.code}] ${check.reason}` };
      }
      const reserve = ledger.reserve(ctx.entryId, ctx.offer.id, check.amountAtomic);
      if (!reserve.ok) {
        ctx.blocked = { code: "INSUFFICIENT_BUDGET", reason: reserve.reason };
        ledger.recordBlocked(ctx.entryId, ctx.offer.id, check.amountAtomic, "INSUFFICIENT_BUDGET", reserve.reason);
        await persist();
        return { abort: true as const, reason: reserve.reason };
      }
      ctx.reserved = true;
      await persist();
    });

    client.onAfterPaymentCreation(async () => {
      const ctx = this.storage.getStore();
      if (ctx) ctx.signed = true; // a assinatura (KMS) já aconteceu
    });

    client.onPaymentCreationFailure(async ({ error }) => {
      const ctx = this.storage.getStore();
      if (ctx?.reserved && !ctx.signed) {
        ledger.release(ctx.entryId, `Falha antes da assinatura: ${error.message}`);
        ctx.reserved = false;
        await persist();
      }
    });

    client.onPaymentResponse(async ({ settleResponse }) => {
      const ctx = this.storage.getStore();
      if (!ctx?.reserved) return;
      if (settleResponse?.success) {
        ledger.confirm(ctx.entryId, settleResponse.transaction);
        ctx.txHash = settleResponse.transaction;
        ctx.settled = true;
        ctx.reserved = false;
        await persist();
      }
    });

    this.paidFetch = wrapFetchWithPayment(opts.fetchImpl ?? fetch, client);
  }

  /** Faz uma chamada paga. Nunca lança por bloqueio de orçamento: devolve `blocked`. */
  async call(offer: PaidOffer, url: string, init?: RequestInit): Promise<PaidCallResult> {
    const ctx: CallContext = { offer, entryId: randomUUID(), reserved: false, signed: false };
    return this.storage.run(ctx, async () => {
      const { ledger } = this.opts;
      try {
        const res = await this.paidFetch(url, init);
        if (ctx.blocked) return { status: "blocked", ...ctx.blocked } as const;

        if (res.ok) {
          // Se o 200 chegou sem o recibo de liquidação, conta o gasto (conservador: nunca subcontar).
          if (ctx.reserved) {
            ledger.confirm(ctx.entryId, ctx.txHash);
            ctx.reserved = false;
            await this.opts.onLedgerChange?.();
          }
          return { status: "purchased", data: await res.json(), txHash: ctx.txHash, amountAtomic: offerPriceAtomic(offer) } as const;
        }

        // Assinou, mas o vendedor/facilitador não aceitou: nenhum valor foi liquidado.
        if (ctx.reserved) {
          ledger.release(ctx.entryId, `Pagamento não aceito (HTTP ${res.status}).`);
          ctx.reserved = false;
          await this.opts.onLedgerChange?.();
        }
        const detail = await describeFailure(res);
        return { status: "error", reason: `O vendedor respondeu HTTP ${res.status}${detail ? ` (${detail})` : ""}.` } as const;
      } catch (err) {
        if (ctx.blocked) return { status: "blocked", ...ctx.blocked } as const;
        const reason = err instanceof Error ? err.message : String(err);
        // Erro DEPOIS da assinatura: o estado é incerto, então a reserva permanece (conservador).
        if (ctx.reserved && !ctx.signed) {
          ledger.release(ctx.entryId, `Erro antes da assinatura: ${reason}`);
          ctx.reserved = false;
          await this.opts.onLedgerChange?.();
        }
        return { status: "error", reason } as const;
      }
    });
  }
}

/** Motivo da recusa, vindo do próprio vendedor/facilitador (sem segredos), para diagnóstico. */
async function describeFailure(res: Response): Promise<string> {
  const parts: string[] = [];
  try {
    const header = res.headers.get("payment-required");
    if (header) {
      const decoded = JSON.parse(Buffer.from(header, "base64").toString("utf8")) as { error?: unknown };
      if (typeof decoded.error === "string") parts.push(decoded.error);
    }
  } catch {
    /* cabeçalho ausente ou ilegível: ignora */
  }
  try {
    const text = (await res.text()).trim();
    if (text) parts.push(text);
  } catch {
    /* corpo ilegível: ignora */
  }
  return parts.join(" | ").replace(/\s+/g, " ").slice(0, 300);
}
