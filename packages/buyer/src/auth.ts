import { CognitoJwtVerifier } from "aws-jwt-verify";
import type { MiddlewareHandler } from "hono";

export interface AuthUser {
  sub: string;
  username?: string;
}

export interface TokenVerifier {
  verify(token: string): Promise<AuthUser>;
}

/** Valida o TOKEN DE ACESSO do Cognito (assinatura, emissor, expiração, client e tipo de token). */
export function cognitoVerifier(userPoolId: string, clientId: string): TokenVerifier {
  const verifier = CognitoJwtVerifier.create({ userPoolId, tokenUse: "access", clientId });
  return {
    async verify(token) {
      const payload = await verifier.verify(token);
      return { sub: payload.sub, username: typeof payload.username === "string" ? payload.username : undefined };
    },
  };
}

export type AuthEnv = { Variables: { user: AuthUser } };

/** Exige `Authorization: Bearer <token>`. Sem token válido: HTTP 401 e a rota NÃO é executada. */
export function requireAuth(verifier: TokenVerifier): MiddlewareHandler<AuthEnv> {
  return async (c, next) => {
    const header = c.req.header("authorization") ?? "";
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match?.[1]) {
      return c.json({ erro: "Não autenticado: envie o token de acesso no cabeçalho Authorization." }, 401, { "WWW-Authenticate": "Bearer" });
    }
    try {
      c.set("user", await verifier.verify(match[1]));
    } catch {
      return c.json({ erro: "Token inválido ou expirado." }, 401, { "WWW-Authenticate": 'Bearer error="invalid_token"' });
    }
    await next();
  };
}
