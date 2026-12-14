import type { BudgetLedger } from "./budget.js";

/** O que a aplicação ESPERA pagar por uma oferta (vem do catálogo/configuração, nunca do vendedor). */
export interface ExpectedPayment {
  scheme: "exact";
  network: string;
  asset: string;
  payTo: string;
  amountAtomic: bigint;
}

/** Subconjunto dos requisitos de pagamento que o vendedor anunciou no HTTP 402. */
export interface RequirementLike {
  scheme: string;
  network: string;
  asset: string;
  amount: string;
  payTo: string;
}

export type GuardCode =
  | "BUDGET_DISABLED"
  | "WRONG_SCHEME"
  | "WRONG_NETWORK"
  | "WRONG_ASSET"
  | "WRONG_RECIPIENT"
  | "WRONG_AMOUNT"
  | "INSUFFICIENT_BUDGET";

export type GuardResult = { ok: true; amountAtomic: bigint } | { ok: false; code: GuardCode; reason: string };

/**
 * Validação feita ANTES de assinar: rede, ativo, destinatário, valor e saldo.
 * Função pura — qualquer falha impede que a chave seja usada.
 */
export function checkPayment(req: RequirementLike, expected: ExpectedPayment, ledger: BudgetLedger): GuardResult {
  if (ledger.capAtomic === 0n) {
    return { ok: false, code: "BUDGET_DISABLED", reason: "Compras desativadas: o teto desta tarefa é zero." };
  }
  if (req.scheme !== expected.scheme) {
    return { ok: false, code: "WRONG_SCHEME", reason: `Esquema de pagamento inesperado: ${req.scheme}.` };
  }
  if (req.network !== expected.network) {
    return { ok: false, code: "WRONG_NETWORK", reason: `Rede inesperada: ${req.network} (esperado ${expected.network}).` };
  }
  if (req.asset.toLowerCase() !== expected.asset.toLowerCase()) {
    return { ok: false, code: "WRONG_ASSET", reason: `Ativo inesperado: ${req.asset}.` };
  }
  if (req.payTo.toLowerCase() !== expected.payTo.toLowerCase()) {
    return { ok: false, code: "WRONG_RECIPIENT", reason: `Destinatário inesperado: ${req.payTo}.` };
  }
  let amount: bigint;
  try {
    amount = BigInt(req.amount);
  } catch {
    return { ok: false, code: "WRONG_AMOUNT", reason: `Valor ilegível no pedido de pagamento: ${req.amount}.` };
  }
  if (amount !== expected.amountAtomic) {
    return { ok: false, code: "WRONG_AMOUNT", reason: `Valor divergente do catálogo: ${amount} (esperado ${expected.amountAtomic}).` };
  }
  if (amount > ledger.available) {
    return {
      ok: false,
      code: "INSUFFICIENT_BUDGET",
      reason: `Saldo insuficiente: disponível ${ledger.available} < ${amount} (unidades atômicas de USDC).`,
    };
  }
  return { ok: true, amountAtomic: amount };
}
