import { AuthenticationDetails, CognitoUser, CognitoUserPool, type CognitoUserSession } from "amazon-cognito-identity-js";
import type { AppConfig } from "./config";

let pool: CognitoUserPool | undefined;

export function initAuth(cfg: AppConfig): void {
  pool = new CognitoUserPool({ UserPoolId: cfg.userPoolId, ClientId: cfg.clientId });
}

function requirePool(): CognitoUserPool {
  if (!pool) throw new Error("Autenticação não inicializada.");
  return pool;
}

export type SignInResult =
  | { kind: "ok" }
  /** Convidados recebem uma senha temporária e precisam definir a definitiva no primeiro acesso. */
  | { kind: "newPassword"; complete: (newPassword: string) => Promise<void> };

export function signIn(email: string, password: string): Promise<SignInResult> {
  const user = new CognitoUser({ Username: email, Pool: requirePool() });
  const details = new AuthenticationDetails({ Username: email, Password: password });
  return new Promise((resolve, reject) => {
    user.authenticateUser(details, {
      onSuccess: () => resolve({ kind: "ok" }),
      onFailure: (err: Error) => reject(err),
      newPasswordRequired: (attrs: Record<string, string>) => {
        delete attrs.email_verified;
        delete attrs.email;
        resolve({
          kind: "newPassword",
          complete: (newPassword) =>
            new Promise<void>((res, rej) => {
              user.completeNewPasswordChallenge(newPassword, attrs, { onSuccess: () => res(), onFailure: (e: Error) => rej(e) });
            }),
        });
      },
    });
  });
}

function session(): Promise<CognitoUserSession | null> {
  const user = requirePool().getCurrentUser();
  if (!user) return Promise.resolve(null);
  return new Promise((resolve) => {
    user.getSession((err: Error | null, s: CognitoUserSession | null) => resolve(err || !s || !s.isValid() ? null : s));
  });
}

export async function currentEmail(): Promise<string | null> {
  const s = await session();
  const payload = s?.getIdToken().payload as { email?: string } | undefined;
  return payload?.email ?? null;
}

/** Token de ACESSO (é o que o backend valida). O SDK renova sozinho com o refresh token. */
export async function accessToken(): Promise<string | null> {
  return (await session())?.getAccessToken().getJwtToken() ?? null;
}

export function signOut(): void {
  requirePool().getCurrentUser()?.signOut();
}
