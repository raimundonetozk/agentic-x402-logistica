#!/usr/bin/env bash
# Deploy MANUAL na AWS (CDK). Rode na SUA máquina, no terminal — nunca via CI/CD.
#
#   export SELLER_PAY_TO=0xSEU_ENDERECO_PUBLICO      # carteira que recebe os pagamentos
#   export ALERT_EMAIL=voce@example.com              # opcional: alerta de custo
#   bash scripts/deploy.sh
#
# Primeira vez na conta/região? Rode antes:  BOOTSTRAP=1 bash scripts/deploy.sh
# CDKToolkit padrão quebrado na conta? Use um bootstrap próprio:  export CDK_QUALIFIER=x402lab
# O site roda local (npm run web:config + npm run dev:web). Opções: export WEB_HOSTING=lambda | cloudfront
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

QUAL=()
DEPLOY_QUAL=()
CTX=(-c "sellerPayTo=${SELLER_PAY_TO}")
if [[ -n "${CDK_QUALIFIER:-}" ]]; then
  QUAL=(--qualifier "${CDK_QUALIFIER}" --toolkit-stack-name "CDKToolkit-${CDK_QUALIFIER}")
  DEPLOY_QUAL=(--toolkit-stack-name "CDKToolkit-${CDK_QUALIFIER}")
  CTX+=(-c "@aws-cdk/core:bootstrapQualifier=${CDK_QUALIFIER}")
fi
if [[ -n "${WEB_HOSTING:-}" ]]; then CTX+=(-c "webHosting=${WEB_HOSTING}"); fi

if [[ "${BOOTSTRAP:-0}" == "1" ]]; then
  echo "▶ cdk bootstrap (somente na primeira vez)…"
  (cd packages/infra && npx cdk bootstrap "aws://${ACCOUNT_ID}/${CDK_DEFAULT_REGION}" "${QUAL[@]}" -c "sellerPayTo=${SELLER_PAY_TO}")
fi

if [[ -n "${ALERT_EMAIL:-}" ]]; then CTX+=(-c "alertEmail=${ALERT_EMAIL}"); fi

echo "▶ cdk deploy…"
(cd packages/infra && npx cdk deploy "${CTX[@]}" "${DEPLOY_QUAL[@]}" --require-approval broadening --outputs-file ../../cdk-outputs.json)

echo
echo "✔ Pronto. Endereços em cdk-outputs.json (ignorado pelo Git)."
echo "  Próximo passo: docs/AWS-PASSO-A-PASSO.md, seção 'Depois do deploy'."
