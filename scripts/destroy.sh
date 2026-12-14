#!/usr/bin/env bash
# Remove TUDO que o deploy criou (para parar qualquer cobrança). Rode na sua máquina.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${SELLER_PAY_TO:=0x0000000000000000000000000000000000000000}" # só para o CDK aceitar o contexto
export CDK_DEFAULT_REGION="${CDK_DEFAULT_REGION:-${AWS_REGION:-us-east-1}}"
export CDK_DEFAULT_ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"

(cd packages/infra && npx cdk destroy -c "sellerPayTo=${SELLER_PAY_TO}" --force)
rm -f cdk-outputs.json
echo "✔ Stack removida. A chave KMS fica 'agendada para exclusão' por 7 dias (comportamento normal do KMS)."
