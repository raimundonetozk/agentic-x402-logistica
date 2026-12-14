import { serve } from "@hono/node-server";
import { createSellerApp, sellerConfigFromEnv } from "./app.js";

const port = Number(process.env.PORT ?? 4021);
const app = createSellerApp(sellerConfigFromEnv());
serve({ fetch: app.fetch, port }, () => {
  console.log(`Seller x402 (Base Sepolia) em http://localhost:${port}  —  GET /ofertas é gratuito`);
});
