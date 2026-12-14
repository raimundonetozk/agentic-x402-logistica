#!/usr/bin/env bash
# Deploy MANUAL na AWS (CDK). Rode na SUA máquina, no terminal — nunca via CI/CD.
#
#   export SELLER_PAY_TO=0xSEU_ENDERECO_PUBLICO      # carteira que recebe os pagamentos
#   export ALERT_EMAIL=voce@example.com              # opcional: alerta de custo
#   bash scripts/deploy.sh
#
# Primeira vez na conta/região? Rode antes:  BOOTSTRAP=1 bash scripts/deploy.sh
set -euo pipefail

cd "$(dirname "$0")/.."

: "${SELLER_PAY_TO:?Defina SELLER_PAY_TO=0x... (endereço público que recebe os pagamentos)}"
export CDK_DEFAULT_REGION="${CDK_DEFAULT_REGION:-${AWS_REGION:-us-east-1}}"

echo "▶ Conferindo credenciais AWS…"
ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
export CDK_DEFAULT_ACCOUNT="$ACCOUNT_ID"
echo "  conta $ACCOUNT_ID · região $CDK_DEFAULT_REGION"

echo "▶ Instalando dependências (npm ci)…"
npm ci

echo "▶ Verificando qualidade (lint + tipos + testes + build do frontend)…"
npm run check

if [[ "${BOOTSTRAP:-0}" == "1" ]]; then
  echo "▶ cdk bootstrap (somente na primeira vez)…"
  (cd packages/infra && npx cdk bootstrap "aws://${ACCOUNT_ID}/${CDK_DEFAULT_REGION}")
fi

CTX=(-c "sellerPayTo=${SELLER_PAY_TO}")
if [[ -n "${ALERT_EMAIL:-}" ]]; then CTX+=(-c "alertEmail=${ALERT_EMAIL}"); fi

echo "▶ cdk deploy…"
(cd packages/infra && npx cdk deploy "${CTX[@]}" --require-approval broadening --outputs-file ../../cdk-outputs.json)

echo
echo "✔ Pronto. Endereços em cdk-outputs.json (ignorado pelo Git)."
echo "  Próximo passo: docs/AWS-PASSO-A-PASSO.md, seção 'Depois do deploy'."
