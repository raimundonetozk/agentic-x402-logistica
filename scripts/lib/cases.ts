import { CITIES, type CityCode, type ShipmentCase } from "@x402-logistica/shared";

/**
 * 20 envios FICTÍCIOS e determinísticos, escolhidos para exercitar todos os ramos da decisão:
 * rota sem cobertura, prazo curto demais, rede econômica, rede expressa e desempate por pontualidade.
 * Datas em dezembro de 2026 (fuso de Brasília).
 */
const D = (day: number, hh: number) => `2026-12-${String(day).padStart(2, "0")}T${String(hh).padStart(2, "0")}:00:00-03:00`;

type Row = [CityCode, CityCode, number, number, string, string, number];
const rows: Row[] = [
  // origem destino kg   m3    pronto       prazo         tolerância R$
  ["CGR", "REC", 10, 0.05, D(14, 9), D(18, 18), 0],
  ["CGR", "REC", 10, 0.05, D(14, 9), D(14, 20), 0],
  ["CGR", "JPA", 5, 0.03, D(14, 9), D(17, 18), 15],
  ["SAO", "CWB", 30, 0.2, D(14, 9), D(19, 18), 0],
  ["CGR", "CGB", 20, 0.1, D(14, 9), D(15, 18), 0],
  ["CGB", "BSB", 15, 0.08, D(14, 9), D(22, 18), 0],
  ["REC", "NAT", 8, 0.04, D(14, 7), D(14, 12), 0],
  ["FOR", "SSA", 40, 0.3, D(14, 9), D(21, 18), 20],
  ["BSB", "SAO", 12, 0.06, D(14, 9), D(15, 10), 0],
  ["CWB", "CGR", 60, 0.5, D(14, 9), D(24, 18), 0],
  ["JPA", "NAT", 3, 0.02, D(14, 17), D(15, 23), 0],
  ["SSA", "REC", 25, 0.15, D(14, 9), D(18, 18), 10],
  ["CGR", "SAO", 18, 0.1, D(14, 9), D(19, 18), 25],
  ["NAT", "FOR", 6, 0.03, D(14, 8), D(14, 9), 0],
  ["REC", "CGR", 2, 0.01, D(14, 9), D(16, 18), 0],
  ["SAO", "BSB", 35, 0.25, D(14, 10), D(17, 12), 0],
  ["CGR", "FOR", 9, 0.05, D(14, 8), D(14, 22), 12],
  ["CWB", "SAO", 22, 0.12, D(14, 9), D(16, 18), 8],
  ["CGB", "CGR", 14, 0.07, D(14, 9), D(15, 20), 0],
  ["BSB", "SSA", 11, 0.06, D(14, 9), D(20, 18), 30],
];

export const CASES: ShipmentCase[] = rows.map(([origem, destino, pesoKg, volumeM3, prontoEm, prazoLimite, toleranciaBRL], i) => ({
  id: i + 1,
  origem,
  destino,
  pesoKg,
  volumeM3,
  prontoEm,
  prazoLimite,
  toleranciaBRL,
}));

const fmt = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso)!;
  return `${m[3]}/${m[2]}/${m[1]} às ${m[4]}:${m[5]} (Brasília)`;
};

/** Pedido em linguagem natural, como um usuário escreveria no chat. */
export function caseToMessage(c: ShipmentCase): string {
  const tol =
    c.toleranciaBRL > 0
      ? `Aceito pagar até R$ ${c.toleranciaBRL.toFixed(2).replace(".", ",")} a mais por uma transportadora com melhor histórico de pontualidade.`
      : "Não aceito pagar a mais: quero a opção mais barata que cumpra o prazo.";
  return (
    `Preciso enviar ${c.pesoKg} kg (${String(c.volumeM3).replace(".", ",")} m³) de ${CITIES[c.origem].nome} (${c.origem}) para ${CITIES[c.destino].nome} (${c.destino}). ` +
    `A carga fica pronta em ${fmt(c.prontoEm)} (prontoEm=${c.prontoEm}) e precisa chegar até ${fmt(c.prazoLimite)} (prazo=${c.prazoLimite}). ${tol}`
  );
}
