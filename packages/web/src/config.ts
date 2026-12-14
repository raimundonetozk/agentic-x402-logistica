export interface AppConfig {
  region: string;
  userPoolId: string;
  clientId: string;
  buyerApiUrl: string;
  sellerUrl: string;
}

/** A configuração é gerada pelo deploy (config.json na raiz do CloudFront), sem segredos. */
export async function loadConfig(): Promise<AppConfig> {
  const res = await fetch("/config.json", { cache: "no-store" });
  if (!res.ok) throw new Error("Não foi possível carregar /config.json.");
  return (await res.json()) as AppConfig;
}
