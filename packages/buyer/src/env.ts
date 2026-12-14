export function requireEnv(name: string, env: Record<string, string | undefined> = process.env): string {
  const value = env[name];
  if (!value) throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  return value;
}

export function budgetPolicyFromEnv(env: Record<string, string | undefined> = process.env) {
  return {
    defaultBudgetUsdc: env.DEFAULT_BUDGET_USDC || "0.05",
    maxBudgetUsdc: env.MAX_BUDGET_USDC || "0.50",
  };
}
