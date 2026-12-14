/** USDC tem 6 casas decimais. Todo cálculo de dinheiro usa unidades atômicas (bigint). */
export const USDC_DECIMALS = 6;
const SCALE = 10n ** BigInt(USDC_DECIMALS);

/**
 * Converte "0.05" (ou o número 0.05) em unidades atômicas (50000n).
 * Lança erro para valores negativos, notação científica ou mais de 6 casas decimais.
 */
export function parseUsdc(input: string | number): bigint {
  const text = typeof input === "number" ? String(input) : input.trim();
  if (!/^\d+(\.\d{1,6})?$/.test(text)) {
    throw new Error(`Valor em USDC inválido: "${text}". Use algo como 0.05 (até 6 casas decimais).`);
  }
  const [whole = "0", frac = ""] = text.split(".");
  return BigInt(whole) * SCALE + BigInt(frac.padEnd(USDC_DECIMALS, "0"));
}

/** Formata unidades atômicas como decimal, com no mínimo 2 e no máximo 6 casas ("0.05", "0.015"). */
export function formatUsdc(atomic: bigint): string {
  const negative = atomic < 0n;
  const abs = negative ? -atomic : atomic;
  const whole = abs / SCALE;
  let frac = (abs % SCALE).toString().padStart(USDC_DECIMALS, "0").replace(/0+$/, "");
  if (frac.length < 2) frac = frac.padEnd(2, "0");
  return `${negative ? "-" : ""}${whole}.${frac}`;
}
