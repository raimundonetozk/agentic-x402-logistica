import { z } from "zod";

/* ------------------------------------------------------------------ *
 * Dados 100% FICTÍCIOS de logística. Nada aqui representa preços ou
 * transportadoras reais. Tudo é determinístico (sem aleatoriedade) para
 * que qualquer pessoa reproduza os cenários.
 * ------------------------------------------------------------------ */

export const CITIES = {
  CGR: { nome: "Campina Grande", lat: -7.23, lon: -35.88 },
  JPA: { nome: "João Pessoa", lat: -7.12, lon: -34.86 },
  REC: { nome: "Recife", lat: -8.05, lon: -34.88 },
  NAT: { nome: "Natal", lat: -5.79, lon: -35.21 },
  FOR: { nome: "Fortaleza", lat: -3.73, lon: -38.52 },
  SSA: { nome: "Salvador", lat: -12.97, lon: -38.5 },
  BSB: { nome: "Brasília", lat: -15.79, lon: -47.88 },
  SAO: { nome: "São Paulo", lat: -23.55, lon: -46.63 },
  CWB: { nome: "Curitiba", lat: -25.43, lon: -49.27 },
  CGB: { nome: "Cuiabá", lat: -15.6, lon: -56.1 },
} as const;

export type CityCode = keyof typeof CITIES;
export const CITY_CODES = Object.keys(CITIES) as CityCode[];
/** A rede expressa não atende Cuiabá. */
export const EXPRESS_CITIES: readonly CityCode[] = CITY_CODES.filter((c) => c !== "CGB");

export const ECONOMY_MIN_DAYS = 2;
export const EXPRESS_MIN_HOURS = 4;

const cityEnum = z.enum(CITY_CODES as [CityCode, ...CityCode[]]);

export const ShipmentSchema = z.object({
  origem: cityEnum,
  destino: cityEnum,
  pesoKg: z.number().positive().max(1000),
  volumeM3: z.number().positive().max(50),
});
export type Shipment = z.infer<typeof ShipmentSchema>;

/** `prontoEm` = data/hora em que a carga estará pronta para coleta (ISO 8601, ex.: 2026-12-10T14:00:00-03:00). */
export const ExpressRequestSchema = ShipmentSchema.extend({
  prontoEm: z.string().datetime({ offset: true }),
});
export type ExpressRequest = z.infer<typeof ExpressRequestSchema>;

/** `prontoEm` também é exigido na rede econômica para calcular a data prevista. */
export const EconomyRequestSchema = ExpressRequestSchema;
export type EconomyRequest = z.infer<typeof EconomyRequestSchema>;

export const PunctualityQuerySchema = z.object({
  origem: cityEnum,
  destino: cityEnum,
});
export type PunctualityQuery = z.infer<typeof PunctualityQuerySchema>;

/* ----------------------------- geografia ----------------------------- */

export function distanceKm(a: CityCode, b: CityCode): number {
  if (a === b) return 0;
  const A = CITIES[a];
  const B = CITIES[b];
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(B.lat - A.lat);
  const dLon = rad(B.lon - A.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(A.lat)) * Math.cos(rad(B.lat)) * Math.sin(dLon / 2) ** 2;
  const crowKm = 2 * 6371 * Math.asin(Math.sqrt(h));
  return Math.round(crowKm * 1.25); // fator rodoviário
}

/* --------------------------- transportadoras -------------------------- */

interface CarrierBase {
  id: string;
  nome: string;
  baseBRL: number;
  perKg: number;
  perM3: number;
  perKm: number;
  /** Pontualidade média histórica (%) antes do ajuste por distância. */
  basePontualidade: number;
}
interface EconomyCarrier extends CarrierBase {
  kmPorDia: number;
  diasManuseio: number;
}
interface ExpressCarrier extends CarrierBase {
  kmPorHora: number;
  /** Hora limite (local) para coleta no mesmo dia. */
  corteHora: number;
}

export const ECONOMY_CARRIERS: readonly EconomyCarrier[] = [
  { id: "EcoCargas", nome: "EcoCargas", baseBRL: 18, perKg: 0.9, perM3: 60, perKm: 0.022, kmPorDia: 350, diasManuseio: 1, basePontualidade: 88 },
  { id: "RotaBarata", nome: "RotaBarata", baseBRL: 14, perKg: 1.1, perM3: 70, perKm: 0.02, kmPorDia: 300, diasManuseio: 1, basePontualidade: 79 },
  { id: "TransVerde", nome: "TransVerde", baseBRL: 22, perKg: 0.8, perM3: 55, perKm: 0.024, kmPorDia: 400, diasManuseio: 1, basePontualidade: 92 },
];

export const EXPRESS_CARRIERS: readonly ExpressCarrier[] = [
  { id: "JatoExpress", nome: "JatoExpress", baseBRL: 42, perKg: 2.2, perM3: 140, perKm: 0.07, kmPorHora: 55, corteHora: 15, basePontualidade: 91 },
  { id: "Relampago", nome: "Relâmpago Log", baseBRL: 38, perKg: 2.6, perM3: 150, perKm: 0.075, kmPorHora: 50, corteHora: 16, basePontualidade: 96 },
  { id: "AeroRapido", nome: "AeroRápido", baseBRL: 55, perKg: 2.4, perM3: 130, perKm: 0.08, kmPorHora: 65, corteHora: 14, basePontualidade: 94 },
];

function price(c: CarrierBase, s: Shipment, km: number): number {
  const raw = c.baseBRL + c.perKg * s.pesoKg + c.perM3 * s.volumeM3 + c.perKm * km;
  return Math.round(raw * 100) / 100;
}

/* ------------------------------ datas -------------------------------- */

const BRT_OFFSET_MS = -3 * 60 * 60 * 1000;

/** Converte um instante para os componentes de relógio em UTC-03:00. */
function toBrt(date: Date): Date {
  return new Date(date.getTime() + BRT_OFFSET_MS);
}
function fromBrtParts(y: number, m: number, d: number, hh: number, mm = 0): Date {
  return new Date(Date.UTC(y, m, d, hh, mm) - BRT_OFFSET_MS);
}
export function formatBrt(date: Date): string {
  const b = toBrt(date);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${b.getUTCFullYear()}-${p(b.getUTCMonth() + 1)}-${p(b.getUTCDate())}T${p(b.getUTCHours())}:${p(b.getUTCMinutes())}:00-03:00`;
}

/* ------------------------------ cotações ------------------------------ */

export interface EconomyQuote {
  transportadora: string;
  precoBRL: number;
  prazoDias: number;
  /** Fim do dia útil previsto (18:00 de Brasília). */
  entregaPrevistaAte: string;
}

export function quoteEconomy(req: EconomyRequest): EconomyQuote[] {
  const km = distanceKm(req.origem, req.destino);
  const ready = new Date(req.prontoEm);
  const b = toBrt(ready);
  return ECONOMY_CARRIERS.map((c) => {
    const prazoDias = Math.max(ECONOMY_MIN_DAYS, Math.ceil(km / c.kmPorDia) + c.diasManuseio);
    const due = fromBrtParts(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate() + prazoDias, 18);
    return {
      transportadora: c.nome,
      precoBRL: price(c, req, km),
      prazoDias,
      entregaPrevistaAte: formatBrt(due),
    };
  }).sort((a, z) => a.precoBRL - z.precoBRL);
}

export interface ExpressQuote {
  transportadora: string;
  precoBRL: number;
  janelaColeta: { inicio: string; fim: string };
  entregaPrevista: string;
}

export function quoteExpress(req: ExpressRequest): ExpressQuote[] {
  if (!EXPRESS_CITIES.includes(req.origem) || !EXPRESS_CITIES.includes(req.destino)) return [];
  const km = distanceKm(req.origem, req.destino);
  const ready = new Date(req.prontoEm);
  const b = toBrt(ready);
  return EXPRESS_CARRIERS.map((c) => {
    // Coleta no mesmo dia se pronto antes do horário de corte; senão, no dia seguinte às 08:00.
    const sameDay = b.getUTCHours() < c.corteHora;
    const pickupStart = sameDay
      ? new Date(Math.max(ready.getTime(), fromBrtParts(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate(), 8).getTime()))
      : fromBrtParts(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate() + 1, 8);
    const pickupEnd = new Date(pickupStart.getTime() + 2 * 60 * 60 * 1000);
    const transitHours = Math.max(EXPRESS_MIN_HOURS, Math.ceil(km / c.kmPorHora) + 2);
    const eta = new Date(pickupEnd.getTime() + transitHours * 60 * 60 * 1000);
    return {
      transportadora: c.nome,
      precoBRL: price(c, req, km),
      janelaColeta: { inicio: formatBrt(pickupStart), fim: formatBrt(pickupEnd) },
      entregaPrevista: formatBrt(eta),
    };
  }).sort((a, z) => a.precoBRL - z.precoBRL);
}

/* ---------------------------- pontualidade ---------------------------- */

export interface PunctualityRecord {
  transportadora: string;
  rede: "economica" | "expressa";
  origem: CityCode;
  destino: CityCode;
  pontualidadePct: number;
  amostra: number;
  periodo: string;
}

function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function punctuality(query: PunctualityQuery): PunctualityRecord[] {
  const km = distanceKm(query.origem, query.destino);
  const all: Array<[CarrierBase, "economica" | "expressa"]> = [
    ...ECONOMY_CARRIERS.map((c) => [c, "economica"] as [CarrierBase, "economica"]),
    ...EXPRESS_CARRIERS.map((c) => [c, "expressa"] as [CarrierBase, "expressa"]),
  ];
  return all
    .filter(([, rede]) => rede === "economica" || (EXPRESS_CITIES.includes(query.origem) && EXPRESS_CITIES.includes(query.destino)))
    .map(([c, rede]) => {
      const noise = (fnv1a(`${c.id}:${query.origem}:${query.destino}`) % 41) / 10 - 2; // -2.0 .. +2.0
      const pct = Math.min(99.5, Math.max(60, c.basePontualidade - (km / 500) * 0.8 + noise));
      const amostra = 120 + (fnv1a(`${query.origem}${query.destino}${c.id}`) % 380);
      return {
        transportadora: c.nome,
        rede,
        origem: query.origem,
        destino: query.destino,
        pontualidadePct: Math.round(pct * 10) / 10,
        amostra,
        periodo: "últimos 90 dias",
      };
    });
}
