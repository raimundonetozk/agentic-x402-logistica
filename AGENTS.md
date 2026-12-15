# AGENTS.md — instruções para agentes de código (Claude Code, Copilot, Codex, etc.)

Projeto: **agente comprador + API vendedora** com pagamentos **x402** (USDC de teste, Base Sepolia), trilha **Logística**.
Idioma de código, comentários, commits e docs: **português do Brasil** (nomes de funções/identificadores em inglês ou português, seguindo o que já existe).

## Mapa do repositório

| Pasta | O que é |
|---|---|
| `packages/shared` | Regras puras e compartilhadas: catálogo de ofertas, dados fictícios de logística, `BudgetLedger`, `checkPayment` (guarda de autorização), `agentPolicy` / `baselinePolicy` |
| `packages/seller` | API vendedora (Hono) com 3 rotas pagas via x402 + `/ofertas` e `/health` gratuitos |
| `packages/buyer` | Agente comprador: carteira KMS, `Payer` (bloqueia antes de assinar), agente Bedrock, API autenticada (Cognito), Lambdas |
| `packages/web` | Frontend React + Vite (login Cognito, chat, "Opções avançadas" com o teto) |
| `packages/infra` | AWS CDK (TypeScript): API Gateway + Lambda, DynamoDB, Cognito, KMS, site local por padrão (`-c webHosting=local`; opções `lambda` e `cloudfront` — a SCP da conta do desafio bloqueia CloudFront) |
| `scripts/` | Deploy/destroy manuais, CLI, simulações (KPI e viabilidade), testes de acesso |
| `docs/` | Passo a passo AWS, GitHub, viabilidade, apresentação, evidências |

## Comandos

```bash
npm ci               # instalar (Node >= 22)
npm run check        # lint + typecheck + testes + build — rode ANTES de abrir PR
npm run lint | typecheck | test | build
npm run simulate     # KPI offline (baseline × agente)
npm run economics    # viabilidade econômica simulada
```

## Regras que NÃO podem ser quebradas

1. **Nunca** colocar chave privada, seed, token, senha ou `.env` real no código, no Git, em prompts, em logs, em testes ou em variáveis de ambiente em texto claro. A carteira do buyer é uma chave **AWS KMS** (`ECC_SECG_P256K1`, `SIGN_VERIFY`); só a role `x402-logistica-payment-role` pode `kms:Sign`. Não adicionar `kms:Sign` a nenhuma outra role.
2. **O teto de orçamento é decidido só pelo backend** (campo estruturado `budgetUsdc` / flag `--budget`). Texto do chat e argumentos de ferramentas do modelo **não podem** criar, alterar ou ampliar o teto. Nenhuma ferramenta do agente recebe valor de orçamento.
3. **Bloquear antes de assinar.** Todo pagamento passa por `checkPayment` (rede, ativo, destinatário, valor) e por reserva no `BudgetLedger` *antes* de qualquer assinatura. Não crie caminhos que assinem sem passar por `Payer`.
4. **Autenticação:** toda rota do buyer que cria tarefa, configura teto ou aciona o agente exige token de **acesso** Cognito válido (401 sem token). O vendedor x402 continua público (paga-se por chamada, sem login).
5. **Sem CI/CD de deploy.** Workflows do GitHub Actions só fazem lint, tipos, testes, build e `cdk synth`. Proibido adicionar `cdk deploy`, credenciais AWS, OIDC de deploy ou qualquer etapa de deploy (nem manual/aprovada). O deploy é feito pela pessoa, no terminal, com `scripts/deploy.sh`.
6. Cadastro público do Cognito fica **desabilitado** (só convite por administrador).
7. Dados de logística são **fictícios e determinísticos**. Não inventar preços "reais" de transportadoras.

## Convenções

- TypeScript estrito, ESM, Node 22. Formatação/lint: `npm run lint` (sem warnings novos).
- Teste junto de toda regra nova (Vitest). Regras de dinheiro/autorização exigem teste de caso negativo (bloqueio).
- Commits no padrão **Conventional Commits** (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `ci:`, `refactor:`), em português, no imperativo.
- Mudou a infraestrutura? Rode `npx cdk synth -c sellerPayTo=0x1111111111111111111111111111111111111111` em `packages/infra` e confira o template (KMS e Cognito em especial).
- Valores monetários em USDC usam `bigint` em unidades atômicas (6 casas) — nunca `number`.
- Endereço do USDC (Base Sepolia): confira sempre na documentação oficial da Circle/x402 antes de alterar `packages/shared/src/catalog.ts`.

## Antes de concluir uma tarefa

`npm run check` verde, sem segredos no diff (`git diff --staged`), docs atualizadas se o comportamento mudou.
