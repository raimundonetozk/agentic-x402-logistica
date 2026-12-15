import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Descobre as URLs do deploy: variáveis de ambiente têm prioridade; senão lê cdk-outputs.json
 * (gerado por scripts/deploy.sh). Também carrega .env simples (sem dependências) se existir.
 */
function loadDotEnv(): void {
  const file = resolve(process.cwd(), ".env");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith("#") && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
  }
}

export interface DeployConfig {
  region: string;
  buyerApiUrl: string;
  sellerUrl: string;
  userPoolId: string;
  userPoolClientId: string;
  paymentWorkerName: string;
}

export function loadConfig(): DeployConfig {
  loadDotEnv();
  let outputs: Record<string, string> = {};
  const file = resolve(process.cwd(), "cdk-outputs.json");
  if (existsSync(file)) {
    const all = JSON.parse(readFileSync(file, "utf8")) as Record<string, Record<string, string>>;
    outputs = Object.values(all)[0] ?? {};
  }
  const pick = (env: string, key: string): string => {
    const v = process.env[env] ?? outputs[key];
    if (!v) throw new Error(`Não encontrei ${key}. Rode o deploy (gera cdk-outputs.json) ou defina ${env} no .env.`);
    return v.replace(/\/$/, "");
  };
  return {
    region: process.env.AWS_REGION ?? "us-east-1",
    buyerApiUrl: pick("BUYER_API_URL", "BuyerApiUrl"),
    sellerUrl: pick("SELLER_URL", "SellerUrl"),
    userPoolId: pick("USER_POOL_ID", "UserPoolId"),
    userPoolClientId: pick("USER_POOL_CLIENT_ID", "UserPoolClientId"),
    paymentWorkerName: pick("PAYMENT_WORKER_NAME", "PaymentWorkerName"),
  };
}

/** Login no Cognito (USER_PASSWORD_AUTH) e devolve o ACCESS TOKEN (o backend valida o token de acesso). */
export async function login(cfg: DeployConfig, username: string, password: string): Promise<string> {
  const res = await fetch(`https://cognito-idp.${cfg.region}.amazonaws.com/`, {
    method: "POST",
    headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.InitiateAuth" },
    body: JSON.stringify({ AuthFlow: "USER_PASSWORD_AUTH", ClientId: cfg.userPoolClientId, AuthParameters: { USERNAME: username, PASSWORD: password } }),
  });
  const body = (await res.json()) as { AuthenticationResult?: { AccessToken: string }; ChallengeName?: string; message?: string };
  if (body.ChallengeName === "NEW_PASSWORD_REQUIRED") {
    throw new Error(
      "Este usuário ainda tem a senha temporária. Defina uma definitiva com:\n  aws cognito-idp admin-set-user-password --user-pool-id <UserPoolId> --username <email> --password '<SenhaForte>' --permanent",
    );
  }
  if (!body.AuthenticationResult) throw new Error(`Login recusado: ${body.message ?? res.status}`);
  return body.AuthenticationResult.AccessToken;
}

export async function getToken(cfg: DeployConfig): Promise<string> {
  if (process.env.ACCESS_TOKEN) return process.env.ACCESS_TOKEN;
  const u = process.env.CLI_USERNAME;
  const p = process.env.CLI_PASSWORD;
  if (!u || !p) throw new Error("Defina CLI_USERNAME e CLI_PASSWORD no .env (usuário convidado do Cognito) ou ACCESS_TOKEN.");
  return login(cfg, u, p);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
