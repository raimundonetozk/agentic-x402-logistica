import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { handle } from "hono/aws-lambda";
import { createBuyerApp, type TaskDispatcher } from "./app.js";
import { cognitoVerifier } from "./auth.js";
import { budgetPolicyFromEnv, requireEnv } from "./env.js";
import { DynamoTaskStore } from "./store.js";

/** Invoca a Lambda de pagamento (a única com permissão de assinar) de forma assíncrona. */
class LambdaDispatcher implements TaskDispatcher {
  private readonly lambda = new LambdaClient({});
  constructor(private readonly functionName: string) {}

  async dispatch(taskId: string) {
    await this.lambda.send(new InvokeCommand({ FunctionName: this.functionName, InvocationType: "Event", Payload: JSON.stringify({ taskId }) }));
  }
}

const app = createBuyerApp({
  verifier: cognitoVerifier(requireEnv("USER_POOL_ID"), requireEnv("USER_POOL_CLIENT_ID")),
  store: new DynamoTaskStore(requireEnv("TABLE_NAME")),
  dispatcher: new LambdaDispatcher(requireEnv("WORKER_FUNCTION_NAME")),
  budget: budgetPolicyFromEnv(),
});

export const handler = handle(app);
