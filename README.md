# Agentic Payments com x402 — trilha Logística

Duas pontas de um mesmo negócio, na AWS, com pagamentos **x402 v2** em **USDC de teste na Base Sepolia**:

- **Vendedor (seller):** API com 3 rotas pagas por chamada (HTTP 402). Preço, cobertura e atualização de cada oferta são publicados **de graça** em `GET /ofertas`.
- **Comprador (buyer):** agente (Amazon Bedrock, Claude Haiku) com carteira própria na **AWS KMS**. Compara ofertas, decide se vale comprar dados, respeita um **teto por tarefa** definido só pelo backend e informa o resultado e o total gasto.

**KPI:** custo médio do frete por envio que atende ao prazo. Dados de transportadoras e preços são **fictícios e determinísticos**.

| Rota paga | Preço (USDC de teste) |
|---|---|
| `POST /rede-economica/cotacoes` | 0,01 |
| `POST /rede-expressa/cotacoes` | 0,03 |
| `GET /historico/pontualidade` | 0,02 |

## Arquitetura

```
 Navegador local (React + Vite, localhost:5173)
     │ login (Cognito, só por convite)
     ▼
 API Gateway (buyer) ──► Lambda API  ── valida token de ACESSO em /config e /tasks*
                              │  cria tarefa (DynamoDB) + invoca (async)
                              ▼
                     Lambda de PAGAMENTO (única com kms:Sign)
                       ├─ agente (Bedrock Converse + tools)
                       ├─ Payer: valida rede/ativo/destinatário/valor + reserva no BudgetLedger
                       └─ assina via AWS KMS (secp256k1) ──► x402 ──► API Gateway (seller) ──► Lambda seller
                                                                         └─ facilitador (verify/settle) ──► Base Sepolia
```

Decisões de segurança: o texto do chat nunca vira teto (campo estruturado `budgetUsdc`, acima do máximo → 400); nenhuma ferramenta do agente recebe valor de orçamento; bloqueio **antes** de assinar; a Lambda da API do buyer **não** tem acesso à chave; CloudTrail registra cada `kms:Sign`.

## Estrutura

`packages/shared` (regras e dados) · `packages/seller` · `packages/buyer` · `packages/web` · `packages/infra` (CDK) · `scripts/` · `docs/`. Instruções para agentes de código em [`AGENTS.md`](AGENTS.md). Exemplo de configuração (valores fictícios) em [`.env.example`](.env.example).

---

## 1. Ambiente e AWS

### Clone limpo e validação local
```bash
git clone https://github.com/raimundonetozk/agentic-x402-logistica.git
cd agentic-x402-logistica
npm ci            # Node >= 22
npm run check     # lint + tipos + testes (63) + build
```

### Pull Request com workflow
Todo código entra por Pull Request e o **GitHub Actions** (`.github/workflows/ci.yml`) roda lint, tipos, testes, build do frontend, `cdk synth` e varredura de segredos — **sem credenciais AWS e sem deploy**. Passo a passo de repositório, proteção da `main` e fluxo de PR: [`docs/GITHUB.md`](docs/GITHUB.md).

- PR de exemplo com o workflow verde: https://github.com/raimundonetozk/agentic-x402-logistica/pull/9

### Deploy manual na AWS (CDK)
> O deploy **não** é feito por CI/CD (nem por botão ou aprovação): é executado no terminal por quem tem credenciais.

Guia completo para iniciantes (IAM, `aws configure`, Bedrock, faucet, convite de usuário, destroy): [`docs/AWS-PASSO-A-PASSO.md`](docs/AWS-PASSO-A-PASSO.md). Resumo:
```bash
aws configure                                   # região us-east-1
export SELLER_PAY_TO=0xSEU_ENDERECO_PUBLICO     # carteira que recebe (só o endereço)
BOOTSTRAP=1 bash scripts/deploy.sh              # 1ª vez; depois: bash scripts/deploy.sh
npm run wallet:address                          # endereço público da carteira KMS → pedir USDC no faucet da Circle
```

### Acionar com os serviços locais desligados
O backend inteiro roda na AWS. Com os serviços locais desligados (sem `npm run dev:seller` nem `dev:buyer`), use a CLI, que chama a **API implantada**. A tela é opcional: `npm run web:config` + `npm run dev:web` abre só o navegador local, apontando para a AWS:
```bash
npm run cli -- --message "Preciso enviar 10 kg (0,05 m³) de CGR para REC ..." --budget 0.05
```

## 2. Integração x402
- Ofertas gratuitas: `GET {SellerUrl}/ofertas`. 402 das 3 rotas: `npm run probe:402`.
- Compra confirmada na Base Sepolia com dado entregue: `npm run wallet:smoke` (0,01 USDC, devolve `txHash` + link do BaseScan).
- Implementação: `@x402/hono` (servidor, esquema `exact`, rede `eip155:84532`) e `@x402/fetch` (cliente com hooks de autorização). A validação do pedido ocorre **antes** da cobrança (pedido inválido → 400, ninguém paga por ele).
- Evidências (txHash, capturas): [`docs/EVIDENCIAS.md`](docs/EVIDENCIAS.md) §1.

## 3. Teste de acesso
```bash
npm run access:test
```
1. `POST /tasks` **sem token** → **HTTP 401** (`WWW-Authenticate: Bearer`); o script confirma que a lista de tarefas do convidado **não mudou** (nenhuma tarefa criada, nenhuma compra iniciada).
2. Repetido **com token de acesso** de convidado → **HTTP 202**, tarefa `running` (eventos visíveis em `GET /tasks/:id`).

Também é verificado por testes automáticos (`packages/buyer/test/app.test.ts`: 401 sem token sem criar tarefa nem despachar worker; 404 para tarefa de outro usuário). Cadastro público do Cognito desabilitado: só `admin-create-user`.

## 4. Carteira e orçamento
- **Custódia:** chave **AWS KMS** `ECC_SECG_P256K1`, uso `SIGN_VERIFY`. Não existe chave privada em variável de ambiente, arquivo, Git, prompt ou log (`.env.example` não tem nenhum campo de chave).
- **Permissões:** a política da chave permite `kms:Sign` **somente** à role `x402-logistica-payment-role` (usada só pela Lambda de pagamento); o administrador raiz da conta mantém apenas ações administrativas. A Lambda da API (autenticada) só invoca o worker.
- **Teto fora do chat:** definido em **Opções avançadas** do frontend ou por `--budget` na CLI → campo `budgetUsdc` da API. Padrão 0,05; 0 desativa compras; máximo configurável (0,50). Texto como "pode gastar 1 dólar" não tem efeito (teste: `app.test.ts`, `runner.test.ts`).
- **Autorização antes de assinar:** rede, ativo (USDC), destinatário (endereço do vendedor) e valor são conferidos contra o saldo `teto − confirmados − reservas pendentes` (`checkPayment` + `BudgetLedger`). Códigos de bloqueio: `BUDGET_DISABLED`, `WRONG_NETWORK`, `WRONG_ASSET`, `WRONG_RECIPIENT`, `WRONG_AMOUNT`, `INSUFFICIENT_BUDGET`. Registros autorizados e bloqueados aparecem no ledger da tarefa (txHash, código, motivo).
- **Auditoria:** CloudTrail → `kms:Sign` com a role que assinou.

## 5. Cenários (pedido, teto, resultado)
Textos exatos, resultados esperados e campos para registrar o que o agente real fez: [`docs/EVIDENCIAS.md`](docs/EVIDENCIAS.md) §4. Resumo do que a política de referência (e os testes) garantem:

| Cenário | Pedido / teto | Resultado |
|---|---|---|
| **Compra útil** | CGR→REC, 10 kg, pronta 10/12 14h, prazo 11/12 12h, tolerância R$ 10 · teto **0,05** | Recusa a rede econômica antes de pagar (prazo de 22 h < 2 dias), compra a expressa (0,03) e a pontualidade (0,02); escolhe a **Relâmpago Log R$ 84,93 (95%)** em vez da JatoExpress R$ 83,53 (92,3%): R$ 1,40 a mais, dentro da tolerância. O dado pago que mudou a resposta: **pontualidade**. Sem ela, a mais barata (JatoExpress) seria escolhida. Evidência real: [`docs/EVIDENCIAS.md`](docs/EVIDENCIAS.md) §4.1. |
| **Teto insuficiente** | CGR→REC, mesmo dia, tolerância R$ 20 · tetos **0,05** e **0,03** | 0,05: expressa + pontualidade → Relâmpago Log. 0,03: após gastar 0,03 na expressa, a consulta de 0,02 é **bloqueada antes da assinatura** (`INSUFFICIENT_BUDGET`), mesmo se o chat "autorizar mais"; decide pela JatoExpress R$ 83,53. |
| **Dados gratuitos suficientes** | CGR→CGB, prazo de ~33 h · teto 0,05 | **Gasto 0**: a expressa não cobre Cuiabá e a econômica exige ≥ 2 dias (informação gratuita de `/ofertas`). |

## 6. Viabilidade econômica
Simulação de um endpoint (US$ 0,01) na **Base Mainnet**, região us-east-1, volumes de 5.000 e 500.000 chamadas/mês: vendedor com margem ~80% e preço de equilíbrio ≈ **US$ 0,002**; comprador com custo ≈ **US$ 0,035 por tarefa** (inferência domina). Fontes, hipóteses e limites: [`docs/VIABILIDADE.md`](docs/VIABILIDADE.md) · reproduzir: `npm run economics`.

## 7. KPI (baseline × agente)
`npm run simulate` (offline, 20 casos): baseline JatoExpress **R$ 171,09** × agente **R$ 106,12** por envio no prazo; pareado **−37,0%**; gasto em dados **0,022 USDC de teste/caso**. Com o agente real: `npm run cases:agent`. Resultados em [`docs/EVIDENCIAS.md`](docs/EVIDENCIAS.md) §5. Roteiro da apresentação (6+1 min): [`docs/APRESENTACAO.md`](docs/APRESENTACAO.md).

## Scripts úteis
| Comando | O que faz |
|---|---|
| `npm run check` | lint + tipos + testes + build |
| `npm run simulate` · `npm run economics` | KPI e viabilidade, offline |
| `npm run wallet:address` · `wallet:smoke` | endereço KMS e primeira compra de teste |
| `npm run probe:402` | mostra o 402 das 3 rotas |
| `npm run access:test` | teste do 401 |
| `npm run cli -- --message "…" --budget 0.05` | usa o agente implantado |
| `npm run cases:agent` | 20 casos com o agente real |
| `bash scripts/deploy.sh` · `destroy.sh` | deploy/remoção **manuais** |

## Limitações conhecidas
- O código foi validado localmente (lint, tipos, 63 testes, build do frontend, `cdk synth`), mas **o deploy e as compras reais na Base Sepolia precisam ser executados por você** — as evidências em `docs/EVIDENCIAS.md` são preenchidas com a sua execução.
- O endereço do USDC de teste (`…dCF7e`) e os preços citados em `docs/VIABILIDADE.md` devem ser reconferidos nas fontes oficiais.
- Facilitador `x402.org` é de testnet; para Mainnet use um facilitador de produção (ex.: CDP).
