/**
 * Prova da integração x402 no vendedor: chama as 3 rotas pagas SEM pagar e mostra o HTTP 402 e as exigências
 * (rede, ativo, destinatário, valor) decodificadas do cabeçalho PAYMENT-REQUIRED. Também lista as ofertas gratuitas.
 */
import { loadConfig } from "./lib/config.js";

const cfg = loadConfig();
const base = cfg.sellerUrl;

console.log(`\n== Ofertas publicadas GRATUITAMENTE (GET ${base}/ofertas) ==`);
const free = await fetch(`${base}/ofertas`);
console.log(`HTTP ${free.status}`);
console.log(JSON.stringify(await free.json(), null, 2));

const sample = { origem: "CGR", destino: "REC", pesoKg: 10, volumeM3: 0.05, prontoEm: "2026-12-14T09:00:00-03:00" };
const calls: Array<{ label: string; url: string; init: RequestInit }> = [
  { label: "POST /rede-economica/cotacoes", url: `${base}/rede-economica/cotacoes`, init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sample) } },
  { label: "POST /rede-expressa/cotacoes", url: `${base}/rede-expressa/cotacoes`, init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sample) } },
  { label: "GET /historico/pontualidade", url: `${base}/historico/pontualidade?origem=CGR&destino=REC`, init: { method: "GET" } },
];

for (const c of calls) {
  const res = await fetch(c.url, c.init);
  console.log(`\n== ${c.label} sem pagamento ==\nHTTP ${res.status}`);
  const header = res.headers.get("payment-required");
  if (header) {
    const decoded = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
    console.log("PAYMENT-REQUIRED (decodificado):");
    console.log(JSON.stringify(decoded, null, 2));
  } else {
    console.log("(sem cabeçalho PAYMENT-REQUIRED)", await res.text());
  }
}
