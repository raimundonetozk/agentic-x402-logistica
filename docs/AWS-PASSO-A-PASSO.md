# Passo a passo na AWS (para quem está começando)

Tudo aqui é **manual**, no seu computador. Custo esperado: **centavos** (limite do desafio: US$ 15). Região usada: **us-east-1 (N. Virginia)**.

Legenda: 🖱️ = clique no site da AWS · ⌨️ = comando no terminal.

---

## 0. O que você precisa ter

- Conta AWS ativa (com cartão cadastrado).
- Node.js 22+ (`node --version`) e Git.
- **AWS CLI v2** — https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html (`aws --version`).
- Uma carteira **só para receber** os pagamentos do vendedor (endereço público `0x…`). Crie uma conta nova na MetaMask (ou outra carteira) **exclusiva para teste**. Você só vai usar o **endereço público**; nunca cole a frase secreta em lugar nenhum.

## 1. Proteger a conta e criar um usuário para trabalhar

1. 🖱️ Entre como *root* → canto superior direito → **Security credentials** → ative **MFA** (autenticador no celular).
2. 🖱️ Console → busque **IAM** → **Users → Create user**. Nome: `raimundo-dev`. Marque *Provide user access to the AWS Management Console* (opcional).
3. 🖱️ **Permissions → Attach policies directly → AdministratorAccess** (é uma conta de estudo; em empresa você usaria permissões menores). Crie o usuário.
4. 🖱️ Abra o usuário → **Security credentials → Create access key → Command Line Interface (CLI)** → copie *Access key ID* e *Secret access key* (aparecem uma vez só).
5. ⌨️ `aws configure` → cole as duas chaves → *Default region name*: `us-east-1` → *output*: `json`.
6. ⌨️ `aws sts get-caller-identity` → deve mostrar sua conta. **Nunca** coloque essas chaves em arquivo do projeto ou no GitHub.

## 2. Travar o custo (faça antes de tudo)

O deploy já cria um **AWS Budget** de US$ 15/mês com alertas se você informar um e-mail. Além disso:

1. 🖱️ **Billing and Cost Management → Billing preferences** → ative *Receive Billing Alerts* e *Free Tier usage alerts*.
2. 🖱️ **Budgets → Create budget → Zero spend budget** (opcional, avisa qualquer cobrança).

## 3. Habilitar o modelo de IA (Amazon Bedrock)

O agente usa o **Claude Haiku 4.5** pelo perfil de inferência `us.anthropic.claude-haiku-4-5-20251001-v1:0`.

1. 🖱️ Console → região **N. Virginia** → busque **Amazon Bedrock**.
2. 🖱️ No menu, abra **Model catalog** (ou *Playground → Chat*), escolha **Claude Haiku 4.5** e envie uma mensagem de teste.
3. Se a AWS pedir para **preencher o formulário de uso** (caso de uso da Anthropic) ou **solicitar acesso ao modelo**, preencha com uso educacional/estudo e aguarde a aprovação (costuma ser rápida). A tela muda com o tempo — se algo diferir, siga o que o console mostrar.
4. Se o modelo for diferente na sua conta, mude no deploy: `-c bedrockModelId=<id>`.

## 4. Instalar e validar o projeto

```bash
git clone https://github.com/raimundonetozk/agentic-x402-logistica.git
cd agentic-x402-logistica
npm ci
npm run check          # lint + tipos + testes + build — tudo deve ficar verde
```

## 5. Deploy manual

```bash
export SELLER_PAY_TO=0xSEU_ENDERECO_PUBLICO_DE_TESTE   # carteira que RECEBE (só o endereço)
export ALERT_EMAIL=seu-email@exemplo.com               # opcional: alertas de custo
BOOTSTRAP=1 bash scripts/deploy.sh                     # a 1ª vez usa BOOTSTRAP=1 (prepara a conta para o CDK)
```

O que acontece: o script confere a conta, roda `npm run check`, faz `cdk bootstrap` (1ª vez) e `cdk deploy`. O CDK mostra um **resumo das permissões IAM** e pergunta `Do you wish to deploy these changes (y/n)?` → leia e responda `y`.

Ao final, os endereços ficam em **`cdk-outputs.json`** (ignorado pelo Git). Você verá `WebUrl` (texto informativo: o site roda local, veja 6.6), `BuyerApiUrl`, `SellerUrl`, `UserPoolId`, `UserPoolClientId`, `KmsKeyId`, `PaymentWorkerName`.

Depois do primeiro deploy, os próximos são só `bash scripts/deploy.sh`.

**Conta sem permissão para CloudFront?** (SCP com `explicit deny`, como na conta do desafio.) Por isso o projeto **não usa CloudFront**: por padrão o site abre no seu computador (`-c webHosting=local`) e o backend todo fica na AWS. Opções: `-c webHosting=lambda` hospeda o site numa Lambda (precisa de `npm run build` antes) e `-c webHosting=cloudfront` usa CloudFront em contas que permitam.

**Bootstrap próprio (quando o `CDKToolkit` padrão da conta está quebrado):**
```bash
export CDK_QUALIFIER=x402lab
BOOTSTRAP=1 bash scripts/deploy.sh
```
O script então usa `--qualifier x402lab` e a stack `CDKToolkit-x402lab`.

## 6. Depois do deploy

### 6.1 Descobrir o endereço da carteira KMS (sem nenhuma chave privada)

```bash
npm run wallet:address
```
Mostra `{"address":"0x…","network":"eip155:84532"}`. Esse é o endereço **público** da carteira do agente (a chave fica no KMS e não sai de lá).

### 6.2 Pedir USDC de teste (faucet)

1. Abra https://faucet.circle.com
2. Rede **Base Sepolia**, token **USDC**, cole o endereço da carteira KMS, resolva e envie. O faucet costuma liberar **20 USDC de teste** por pedido.
3. Confira em `https://sepolia.basescan.org/address/<endereço>`.
> Não precisa de ETH: no esquema `exact` do x402 quem paga o gás é o facilitador.

### 6.3 Ver o 402 das três rotas (sem pagar)

```bash
npm run probe:402 | tee docs/evidencias/402-ofertas.local.txt
```
Mostra `GET /ofertas` (gratuito) e o **HTTP 402** com rede `eip155:84532`, USDC, destinatário e valores 0,01 / 0,03 / 0,02.

### 6.4 Primeira compra confirmada (cliente simples, antes do agente)

```bash
npm run wallet:smoke
```
Faz **uma compra de 0,01 USDC** na `rede-economica` com a carteira KMS e devolve `txHash` + link do BaseScan. Abra o link: a transferência deve aparecer como *Success* e o dado de cotação volta na resposta. Guarde para as evidências.

### 6.5 Convidar um usuário (cadastro público está desligado)

```bash
# anote UserPoolId e UserPoolClientId em cdk-outputs.json
aws cognito-idp admin-create-user \
  --user-pool-id <UserPoolId> \
  --username convidado@exemplo.com \
  --user-attributes Name=email,Value=convidado@exemplo.com Name=email_verified,Value=true \
  --temporary-password 'SenhaTemp#12345' --message-action SUPPRESS

# senha definitiva (para usar a CLI/testes sem passar pela tela de troca):
aws cognito-idp admin-set-user-password --user-pool-id <UserPoolId> \
  --username convidado@exemplo.com --password 'UmaSenhaForte#2026' --permanent
```
Coloque `CLI_USERNAME` e `CLI_PASSWORD` no seu `.env` (que o Git ignora). No navegador, quem receber a senha temporária cai numa tela para criar a senha nova.

### 6.6 Usar o frontend

Rode `npm run web:config` e `npm run dev:web`, abra http://localhost:5173 → entre com o convidado → escolha um exemplo → **Opções avançadas** → defina o teto (padrão 0,05) → envie. A tela acompanha a tarefa, mostra as compras (com link do BaseScan) e as bloqueadas.

### 6.7 Teste de acesso (401)

```bash
npm run access:test | tee docs/evidencias/teste-acesso.local.txt
```
Prova que, **sem token**, `POST /tasks` devolve **401** e nada é criado, e que **com token** a tarefa é criada e fica `running`.

### 6.8 Os 3 cenários e o KPI com o agente real

Comandos em `docs/EVIDENCIAS.md`. Resumo: `npm run cli -- --message "…" --budget 0.05`; `npm run cases:agent -- --budget 0.05` para os 20 casos (gasta alguns USDC de teste e centavos de inferência).

## 7. Auditar quem usou a chave (CloudTrail)

🖱️ **CloudTrail → Event history** → filtro *Event source* = `kms.amazonaws.com`, *Event name* = `Sign`. Cada assinatura mostra a role que assinou (`x402-logistica-payment-role`) — é a prova de que só a Lambda de pagamento assina. Para mostrar uma tentativa **negada**: com seu usuário admin, `aws kms sign --key-id <KmsKeyId> --message abc --message-type RAW --signing-algorithm ECDSA_SHA_256` deve falhar com `AccessDeniedException` (a política da chave só permite a role de pagamento).

## 8. Apagar tudo no final

```bash
bash scripts/destroy.sh
```
Remove a stack (a chave KMS fica em *pending deletion* por 7 dias, comportamento normal e custo desprezível). Se criou o *Zero spend budget* manual, apague-o em Budgets.

## 9. Problemas comuns

| Sintoma | Causa provável / solução |
|---|---|
| `cdk bootstrap` pede região/conta | Rode `aws configure` e `aws sts get-caller-identity`; use `BOOTSTRAP=1`. |
| Tarefa termina `failed` com erro de Bedrock/AccessDenied no modelo | Passo 3 (acesso ao modelo) incompleto, ou região diferente de `us-east-1`. |
| `402` mas a compra falha na liquidação | Carteira sem USDC de teste (passo 6.2) ou facilitador de testes fora do ar; tente de novo em alguns minutos. |
| Login da CLI recusado | Usuário com senha temporária: use o `admin-set-user-password --permanent` do 6.5. |
| Frontend em branco após deploy | Rode `npm run web:config`, reinicie o `npm run dev:web` e force o recarregamento (Ctrl+F5). |
| `401` mesmo com token | Use o **access token** (a CLI já usa); o ID token não é aceito. |
