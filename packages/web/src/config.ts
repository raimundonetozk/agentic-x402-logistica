export interface AppConfig {
  region: string;
  userPoolId: string;
  clientId: string;
  buyerApiUrl: string;
  sellerUrl: string;
}

/**
 * Em produção (site servido pela AWS) a configuração vem de `/config.json`, gerado pelo deploy.
 * No desenvolvimento local (`npm run dev:web`) ela vem de `packages/web/.env.local`, gerado por
 * `npm run web:config` a partir do `cdk-outputs.json`. Nenhum dos dois contém segredos.
 */
export async function loadConfig(): Promise<AppConfig> {
  if (import.meta.env.DEV && import.meta.env.VITE_BUYER_API_URL) {
    return {
      region: import.meta.env.VITE_REGION ?? "us-east-1",
      userPoolId: import.meta.env.VITE_USER_POOL_ID,
      clientId: import.meta.env.VITE_CLIENT_ID,
      buyerApiUrl: import.meta.env.VITE_BUYER_API_URL,
      sellerUrl: import.meta.env.VITE_SELLER_URL,
    };
  }
  const res = await fetch("/config.json", { cache: "no-store" });
  if (!res.ok) throw new Error("Não foi possível carregar /config.json. Rode `npm run web:config` e reinicie o `npm run dev:web`.");
  return (await res.json()) as AppConfig;
}
