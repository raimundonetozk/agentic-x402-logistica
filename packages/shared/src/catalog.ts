import { parseUsdc } from "./usdc.js";

/** Rede de teste e ativo usados por toda a aplicação (x402 v2, identificadores CAIP-2). */
export const NETWORK = "eip155:84532" as const; // Base Sepolia
/**
 * USDC oficial da Circle na Base Sepolia (mesmo endereço que o SDK x402 anuncia).
 * Confira sempre na documentação da Circle antes de mudar: um endereço errado faz a
 * guarda de pagamento bloquear toda compra (WRONG_ASSET).
 */
export const USDC_BASE_SEPOLIA = "0x036CbD53842c5426634e7929541eC2318f3dCF7e" as const;
export const FACILITATOR_TESTNET_URL = "https://x402.org/facilitator";

export type OfferId = "rede-economica" | "rede-expressa" | "pontualidade";

export interface PaidOffer {
  id: OfferId;
  method: "GET" | "POST";
  path: string;
  /** Preço por chamada em USDC de teste. */
  priceUsdc: string;
  titulo: string;
  descricao: string;
  /** Cobertura publicada gratuitamente (o agente decide a compra com base nisso). */
  cobertura: string;
  /** Prazo/horário mínimo que a oferta consegue atender. */
  limiteMinimo: string;
  atualizacao: string;
}

export const PAID_OFFERS: readonly PaidOffer[] = [
  {
    id: "rede-economica",
    method: "POST",
    path: "/rede-economica/cotacoes",
    priceUsdc: "0.01",
    titulo: "Rede econômica — cotações por rota, peso e volume",
    descricao: "Preços (R$) e prazos em dias de três transportadoras econômicas. Útil para entregas flexíveis.",
    cobertura: "Todas as cidades da malha (10 cidades).",
    limiteMinimo: "Prazo mínimo de 2 dias entre o fim da coleta e a entrega.",
    atualizacao: "Tabela atualizada diariamente.",
  },
  {
    id: "rede-expressa",
    method: "POST",
    path: "/rede-expressa/cotacoes",
    priceUsdc: "0.03",
    titulo: "Rede expressa — cotações com janela de coleta e hora prevista",
    descricao: "Preços (R$), janela de coleta e data/hora prevista de entrega de três transportadoras expressas. Útil quando há horário-limite.",
    cobertura: "Malha expressa: 9 cidades (não atende Cuiabá/CGB).",
    limiteMinimo: "Entrega a partir de ~4 horas após a coleta, conforme a distância.",
    atualizacao: "Tempo real (calculado no momento da consulta).",
  },
  {
    id: "pontualidade",
    method: "GET",
    path: "/historico/pontualidade",
    priceUsdc: "0.02",
    titulo: "Histórico de pontualidade por transportadora e rota",
    descricao: "Percentual de entregas no prazo, período e tamanho da amostra, por transportadora em uma rota (parâmetros: origem, destino).",
    cobertura: "Todas as transportadoras (econômicas e expressas) nas rotas da malha.",
    limiteMinimo: "Amostra dos últimos 90 dias.",
    atualizacao: "Atualizado semanalmente.",
  },
] as const;

export function getOffer(id: OfferId): PaidOffer {
  const offer = PAID_OFFERS.find((o) => o.id === id);
  if (!offer) throw new Error(`Oferta desconhecida: ${id}`);
  return offer;
}

export function offerPriceAtomic(offer: PaidOffer): bigint {
  return parseUsdc(offer.priceUsdc);
}

/** Chave de rota no formato esperado pelo middleware x402, ex.: "POST /rede-economica/cotacoes". */
export function routeKey(offer: PaidOffer): string {
  return `${offer.method} ${offer.path}`;
}
