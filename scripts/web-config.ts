/**
 * Gera packages/web/.env.local (ignorado pelo Git) com os endereços do deploy, para o site rodar local
 * (`npm run dev:web`) apontando para a API implantada. Só endereços públicos e IDs — nenhum segredo.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "./lib/config.js";

const cfg = loadConfig();
const linhas = [
  `VITE_REGION=${cfg.region}`,
  `VITE_USER_POOL_ID=${cfg.userPoolId}`,
  `VITE_CLIENT_ID=${cfg.userPoolClientId}`,
  `VITE_BUYER_API_URL=${cfg.buyerApiUrl}`,
  `VITE_SELLER_URL=${cfg.sellerUrl}`,
  "",
];
const destino = resolve(process.cwd(), "packages/web/.env.local");
writeFileSync(destino, linhas.join("\n"));
console.log(`✔ Gerado ${destino}`);
console.log("  Agora rode:  npm run dev:web   e abra http://localhost:5173");
