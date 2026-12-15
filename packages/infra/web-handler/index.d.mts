export interface WebEvent {
  rawPath?: string;
  requestContext?: { http?: { method?: string }; domainName?: string };
}
export interface WebResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  isBase64Encoded: boolean;
}
export function caminhoSeguro(rawPath: string | undefined): string | null;
export function handler(event: WebEvent): Promise<WebResult>;
