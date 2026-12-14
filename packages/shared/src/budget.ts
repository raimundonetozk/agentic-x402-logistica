/**
 * Livro-caixa do orçamento de UMA tarefa.
 *
 * saldo disponível = teto − gastos confirmados − reservas pendentes
 *
 * O teto é definido pelo backend (Opções avançadas / CLI) e nunca passa pelo
 * chat nem por argumentos do modelo.
 */
export type EntryStatus = "reserved" | "confirmed" | "released" | "blocked";

export interface LedgerEntry {
  id: string;
  offerId: string;
  amountAtomic: string;
  status: EntryStatus;
  at: string;
  txHash?: string;
  /** Código curto da regra que bloqueou (apenas quando status = blocked). */
  code?: string;
  reason?: string;
}

export interface LedgerSnapshot {
  capAtomic: string;
  entries: LedgerEntry[];
}

export type ReserveResult = { ok: true } | { ok: false; reason: string };

export class BudgetLedger {
  readonly capAtomic: bigint;
  private entries: LedgerEntry[];
  private readonly now: () => Date;

  constructor(capAtomic: bigint, snapshot?: LedgerSnapshot, now: () => Date = () => new Date()) {
    if (capAtomic < 0n) throw new Error("O teto não pode ser negativo.");
    this.capAtomic = capAtomic;
    this.entries = snapshot ? snapshot.entries.map((e) => ({ ...e })) : [];
    this.now = now;
  }

  private sum(status: EntryStatus): bigint {
    return this.entries.filter((e) => e.status === status).reduce((acc, e) => acc + BigInt(e.amountAtomic), 0n);
  }

  get confirmed(): bigint {
    return this.sum("confirmed");
  }
  get reserved(): bigint {
    return this.sum("reserved");
  }
  get available(): bigint {
    const left = this.capAtomic - this.confirmed - this.reserved;
    return left > 0n ? left : 0n;
  }

  /** Reserva o valor antes de assinar. Só é possível se houver saldo disponível. */
  reserve(id: string, offerId: string, amountAtomic: bigint): ReserveResult {
    if (this.entries.some((e) => e.id === id)) throw new Error(`Reserva duplicada: ${id}`);
    if (amountAtomic <= 0n) return { ok: false, reason: "Valor deve ser positivo." };
    if (amountAtomic > this.available) {
      return { ok: false, reason: "Saldo disponível insuficiente para esta compra." };
    }
    this.entries.push({ id, offerId, amountAtomic: amountAtomic.toString(), status: "reserved", at: this.now().toISOString() });
    return { ok: true };
  }

  /** Transforma a reserva em gasto confirmado (pagamento liquidado). */
  confirm(id: string, txHash?: string): void {
    const entry = this.find(id, "reserved");
    entry.status = "confirmed";
    if (txHash) entry.txHash = txHash;
    entry.at = this.now().toISOString();
  }

  /** Devolve a reserva ao saldo (pagamento não liquidado ou falha). */
  release(id: string, reason?: string): void {
    const entry = this.entries.find((e) => e.id === id);
    if (!entry || entry.status !== "reserved") return; // idempotente
    entry.status = "released";
    if (reason) entry.reason = reason;
    entry.at = this.now().toISOString();
  }

  /** Registra uma tentativa recusada ANTES da assinatura (evidência de auditoria). */
  recordBlocked(id: string, offerId: string, amountAtomic: bigint, code: string, reason: string): void {
    this.entries.push({ id, offerId, amountAtomic: amountAtomic.toString(), status: "blocked", at: this.now().toISOString(), code, reason });
  }

  snapshot(): LedgerSnapshot {
    return { capAtomic: this.capAtomic.toString(), entries: this.entries.map((e) => ({ ...e })) };
  }

  private find(id: string, status: EntryStatus): LedgerEntry {
    const entry = this.entries.find((e) => e.id === id);
    if (!entry) throw new Error(`Lançamento não encontrado: ${id}`);
    if (entry.status !== status) throw new Error(`Lançamento ${id} está "${entry.status}", esperado "${status}".`);
    return entry;
  }
}
