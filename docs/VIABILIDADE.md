# Viabilidade econômica — um endpoint na Base Mainnet

Simulação do endpoint `POST /rede-economica/cotacoes` a **US$ 0,01** (USDC), região **AWS us-east-1**, em **dois volumes mensais**: 5.000 e 500.000 chamadas pagas. Reproduzível com `npm run economics` (parâmetros no topo de `scripts/economics.ts`). Preços consultados em **09–10/12/2026**; conferir de novo antes de decidir algo real.

## Resultado

Veja a tabela completa gerada em [`evidencias/viabilidade-simulada.md`](evidencias/viabilidade-simulada.md). Resumo:

| | 5.000 chamadas/mês | 500.000 chamadas/mês |
|---|---:|---:|
| Receita | US$ 50,00 | US$ 5.000,00 |
| Custo total do vendedor | US$ 9,08 | US$ 1.006,51 |
| **Resultado do vendedor** | **US$ 40,92** | **US$ 3.993,49** |
| **Preço de equilíbrio do vendedor** | **US$ 0,0018** | **US$ 0,0020** |
| Custo do comprador por tarefa | US$ 0,035 | US$ 0,035 |
| Economia mínima de frete para o comprador empatar | R$ 0,19 | R$ 0,19 |

Leitura: com US$ 0,01 por chamada o vendedor opera com margem de ~80%; o custo dominante é a liquidação do facilitador (após as 1.000 grátis) e o custo de dados (hipótese), não a AWS (~US$ 0,00002 por chamada). Para o comprador, a **inferência** (Bedrock) pesa mais que os dados pagos e que a custódia; ele só se justifica se cada envio economizar mais que ~R$ 0,19 — na simulação de KPI (dados fictícios) a economia pareada foi de ~R$ 63 por envio.

## Fontes e preços usados

| Item | Valor usado | Fonte |
|---|---|---|
| Facilitador Coinbase CDP | 1.000 liquidações grátis/mês; depois US$ 0,001 por liquidação on-chain; verificação grátis | [Documentação CDP x402 — Facilitator](https://docs.cdp.coinbase.com/x402/core-concepts/facilitator.md) |
| API Gateway (HTTP API) | US$ 1,00 por milhão de requisições (primeiros 300 mi) | [Preços do Amazon API Gateway](https://aws.amazon.com/api-gateway/pricing/) |
| Lambda | US$ 0,20 por milhão de requisições; US$ 0,0000166667 por GB-s (preço x86 como teto — a stack usa arm64, mais barato) | [Preços do AWS Lambda](https://aws.amazon.com/lambda/pricing/) |
| AWS KMS | US$ 1/mês por chave; assinatura assimétrica ≈ US$ 0,15 por 10.000 requisições (exemplo oficial de ECC 256; **assumido igual para secp256k1**) | [Preços do AWS KMS](https://aws.amazon.com/kms/pricing/) |
| Bedrock — Claude Haiku 4.5 (perfil US) | US$ 1,10 / US$ 5,50 por milhão de tokens (entrada/saída) | Fonte **secundária** ([pi.dev](https://pi.dev/models/amazon-bedrock/us-anthropic-claude-haiku-4-5-20251001-v1-0)); a página oficial de preços não pôde ser lida por completo — **confirmar em** [aws.amazon.com/bedrock/pricing](https://aws.amazon.com/bedrock/pricing/) |
| Gás na Base | Pago pelo facilitador no esquema `exact` (EIP-3009); referência: base fee mínimo de 0,005 gwei, ~US$ 0,002 por 200 mil de gás só de execução L2 (sem a taxa L1) | [Taxas da Base](https://docs.base.org/chain/fees) |

## Hipóteses (todas ajustáveis em `scripts/economics.ts`)

- USDC = US$ 1,00. Câmbio ilustrativo US$ 1 = R$ 5,50.
- Cada compra = 2 requisições HTTP (a primeira recebe 402). Lambda do vendedor: 256 MB, 0,05 s no 402 e 2,5 s na chamada paga (inclui verificar + liquidar no facilitador).
- **Custo de dados do vendedor: US$ 0,001 por chamada** (hipótese — manutenção/licença da base de tarifas).
- Facilitador: CDP (Mainnet). O facilitador de testes `x402.org` usado no desafio é só para testnet.
- Comprador: 7.000 tokens de entrada e 900 de saída por tarefa; 1,8 compra e US$ 0,022 de dados por tarefa (média da simulação de 20 casos); worker de 20 s a 512 MB.
- Não inclui: impostos, saque/conversão de USDC, suporte, equipe, domínio próprio, tráfego de saída, WAF.

## Limitações

- Nenhum valor foi medido em produção; tudo é estimativa de preço de lista.
- KMS secp256k1 e preços de Bedrock devem ser reconferidos (veja a tabela).
- A economia de frete do comprador vem de dados **fictícios**; não é receita real.
