import { handle } from "hono/aws-lambda";
import { createSellerApp, sellerConfigFromEnv } from "./app.js";

// Inicializado uma vez por container (cold start); reaproveitado nas próximas invocações.
export const handler = handle(createSellerApp(sellerConfigFromEnv()));
