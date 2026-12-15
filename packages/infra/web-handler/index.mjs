/* global process */
// Lambda que serve o frontend (arquivos estáticos do Vite) atrás do API Gateway.
// Existe porque a conta do desafio bloqueia o CloudFront por SCP. Sem dependências.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "site");

const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};
const TEXTUAIS = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".map"]);

const SEGURANCA = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
};

function resposta(statusCode, headers, body = "", isBase64Encoded = false) {
  return { statusCode, headers: { ...SEGURANCA, ...headers }, body, isBase64Encoded };
}

/** Converte o caminho da URL em caminho relativo seguro (sem `..`), ou null se for suspeito. */
export function caminhoSeguro(rawPath) {
  let decodificado;
  try {
    decodificado = decodeURIComponent(rawPath || "/");
  } catch {
    return null;
  }
  if (decodificado.includes("\0") || decodificado.includes("\\")) return null;
  const partes = decodificado.split("/").filter(Boolean);
  if (partes.some((p) => p === ".." || p === ".")) return null;
  return partes.join("/");
}

export async function handler(event) {
  const metodo = (event.requestContext?.http?.method ?? "GET").toUpperCase();
  if (metodo !== "GET" && metodo !== "HEAD") {
    return resposta(405, { allow: "GET, HEAD", "content-type": "text/plain; charset=utf-8" }, "Método não permitido");
  }

  const relativo = caminhoSeguro(event.rawPath);
  if (relativo === null) return resposta(400, { "content-type": "text/plain; charset=utf-8" }, "Caminho inválido");

  // Configuração dinâmica (sem segredos): a URL da API é o próprio domínio que recebeu a chamada.
  if (relativo === "config.json") {
    const dominio = event.requestContext?.domainName;
    const cfg = {
      region: process.env.AWS_REGION,
      userPoolId: process.env.USER_POOL_ID,
      clientId: process.env.USER_POOL_CLIENT_ID,
      buyerApiUrl: `https://${dominio}`,
      sellerUrl: process.env.SELLER_URL,
    };
    return resposta(200, { "content-type": TIPOS[".json"], "cache-control": "no-store" }, metodo === "HEAD" ? "" : JSON.stringify(cfg));
  }

  let alvo = relativo === "" ? "index.html" : relativo;
  let ext = path.extname(alvo).toLowerCase();
  let buffer;
  try {
    buffer = await readFile(path.join(SITE_DIR, alvo));
  } catch {
    // Pedido com extensão que não existe é 404 de verdade; o resto é rota do app (SPA).
    if (ext && ext !== ".html") return resposta(404, { "content-type": "text/plain; charset=utf-8" }, "Não encontrado");
    try {
      alvo = "index.html";
      ext = ".html";
      buffer = await readFile(path.join(SITE_DIR, alvo));
    } catch {
      return resposta(500, { "content-type": "text/plain; charset=utf-8" }, "Site não empacotado");
    }
  }

  const imutavel = alvo.startsWith("assets/");
  const headers = {
    "content-type": TIPOS[ext] ?? "application/octet-stream",
    "cache-control": imutavel ? "public, max-age=31536000, immutable" : "no-cache",
  };
  if (metodo === "HEAD") return resposta(200, headers, "");
  const textual = TEXTUAIS.has(ext);
  return resposta(200, headers, textual ? buffer.toString("utf8") : buffer.toString("base64"), !textual);
}
