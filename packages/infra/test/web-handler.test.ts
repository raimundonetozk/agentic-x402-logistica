import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import type { handler as Handler } from "../web-handler/index.mjs";

const SRC = path.resolve(import.meta.dirname, "../web-handler/index.mjs");
let handler: typeof Handler;
let caminhoSeguro: (p: string | undefined) => string | null;

const ev = (rawPath: string, method = "GET") => ({
  rawPath,
  requestContext: { http: { method }, domainName: "abc123.execute-api.us-east-1.amazonaws.com" },
});

beforeAll(async () => {
  // Reproduz o pacote da Lambda: index.mjs ao lado de site/.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "web-handler-"));
  fs.mkdirSync(path.join(dir, "site/assets"), { recursive: true });
  fs.writeFileSync(path.join(dir, "site/index.html"), "<html>app</html>");
  fs.writeFileSync(path.join(dir, "site/assets/app-123.js"), "console.log(1)");
  fs.writeFileSync(path.join(dir, "site/logo.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(path.join(dir, "segredo.txt"), "NAO-PODE-VAZAR");
  fs.copyFileSync(SRC, path.join(dir, "index.mjs"));
  const mod = await import(pathToFileURL(path.join(dir, "index.mjs")).href);
  handler = mod.handler;
  caminhoSeguro = mod.caminhoSeguro;
  process.env.USER_POOL_ID = "us-east-1_ABC";
  process.env.USER_POOL_CLIENT_ID = "client123";
  process.env.SELLER_URL = "https://seller.example";
  process.env.AWS_REGION = "us-east-1";
});

describe("Lambda web (site sem CloudFront)", () => {
  it("serve o index.html na raiz, sem cache", async () => {
    const r = await handler(ev("/"));
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain("app");
    expect(r.headers["content-type"]).toContain("text/html");
    expect(r.headers["cache-control"]).toBe("no-cache");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("gera /config.json em tempo de execução usando o domínio da chamada, sem segredos", async () => {
    const r = await handler(ev("/config.json"));
    const cfg = JSON.parse(r.body);
    expect(cfg).toEqual({
      region: "us-east-1",
      userPoolId: "us-east-1_ABC",
      clientId: "client123",
      buyerApiUrl: "https://abc123.execute-api.us-east-1.amazonaws.com",
      sellerUrl: "https://seller.example",
    });
    expect(r.headers["cache-control"]).toBe("no-store");
  });

  it("assets com hash têm cache imutável", async () => {
    const r = await handler(ev("/assets/app-123.js"));
    expect(r.statusCode).toBe(200);
    expect(r.headers["cache-control"]).toContain("immutable");
    expect(r.headers["content-type"]).toContain("javascript");
  });

  it("binários vão em base64", async () => {
    const r = await handler(ev("/logo.png"));
    expect(r.isBase64Encoded).toBe(true);
    expect(Buffer.from(r.body, "base64")[0]).toBe(0x89);
  });

  it("rota desconhecida cai no index.html (SPA); arquivo inexistente com extensão dá 404", async () => {
    expect((await handler(ev("/qualquer/rota"))).body).toContain("app");
    expect((await handler(ev("/nao-existe.js"))).statusCode).toBe(404);
  });

  it("bloqueia path traversal e não vaza arquivos fora de site/", async () => {
    for (const p of ["/../segredo.txt", "/%2e%2e/segredo.txt", "/assets/../../segredo.txt", "/..%2fsegredo.txt", "/%00"]) {
      const r = await handler(ev(p));
      expect(r.body, p).not.toContain("NAO-PODE-VAZAR");
      expect([400, 404, 200], p).toContain(r.statusCode);
    }
    expect(caminhoSeguro("/a/../b")).toBeNull();
    expect(caminhoSeguro("/a\\b")).toBeNull();
    expect(caminhoSeguro("/%E0%A4%A")).toBeNull();
    expect(caminhoSeguro("/a/b/")).toBe("a/b");
  });

  it("só aceita GET e HEAD", async () => {
    expect((await handler(ev("/", "POST"))).statusCode).toBe(405);
    expect((await handler(ev("/", "DELETE"))).statusCode).toBe(405);
    const head = await handler(ev("/", "HEAD"));
    expect(head.statusCode).toBe(200);
    expect(head.body).toBe("");
  });
});
