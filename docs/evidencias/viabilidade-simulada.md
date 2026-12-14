# Viabilidade econômica simulada — Base Mainnet (USDC real), us-east-1

Endpoint: `POST /rede-economica/cotacoes` a US$ 0,01 por chamada. Câmbio hipotético: US$ 1 = R$ 5,50.

## Lado vendedor (seller)

| Item | 5.000 chamadas/mês | 500.000 chamadas/mês |
|---|---:|---:|
| **Receita** (USDC) | US$ 50,00 | US$ 5.000,00 |
| Facilitador CDP (liquidação) | − US$ 4,00 | − US$ 499,00 |
| API Gateway | − US$ 0,010 | − US$ 1,000 |
| Lambda (requisições + compute) | − US$ 0,055 | − US$ 5,513 |
| CloudWatch Logs | − US$ 0,010 | − US$ 1,000 |
| Dados (hipótese: US$ 0,001/chamada) | − US$ 5,00 | − US$ 500,00 |
| **Custo total** | US$ 9,08 | US$ 1.006,51 |
| **Resultado mensal** | US$ 40,92 | US$ 3.993,49 |
| Margem | 81.8% | 79.9% |
| **Preço de equilíbrio por chamada** | US$ 0,0018 | US$ 0,0020 |

## Lado comprador (buyer / agente)

| Item | 5.000 tarefas/mês | 500.000 tarefas/mês |
|---|---:|---:|
| Dados pagos aos vendedores (USDC) | US$ 110,00 | US$ 11.000,00 |
| Inferência (Bedrock Haiku 4.5) | US$ 63,25 | US$ 6.325,00 |
| Custódia/assinatura (KMS: chave + requisições) | US$ 1,135 | US$ 14,500 |
| Lambda worker + API + DynamoDB + logs | US$ 0,99 | US$ 99,23 |
| **Custo total** | US$ 175,38 | US$ 17.438,73 |
| **Custo por tarefa** | US$ 0,0351 | US$ 0,0349 |
| **Economia mínima de frete por envio para empatar** | R$ 0,19 | R$ 0,19 |

Referência (dados FICTÍCIOS): na simulação de KPI a economia pareada foi de R$ 63,37 por envio, muito acima do ponto de equilíbrio acima — mas isso vale só para o conjunto simulado e não deve ser extrapolado como receita real.

Leitura: no vendedor a margem fica em ~80–82% nos dois volumes, porque os custos dominantes (taxa de liquidação do facilitador após as 1.000 grátis e o custo de dados) são por chamada; a infraestrutura AWS é irrisória (~US$ 0,00002 por chamada paga). O preço de equilíbrio (~US$ 0,0020) fica bem abaixo dos US$ 0,01 cobrados. No comprador, a inferência (US$ 0,0127/tarefa) pesa mais que a chave KMS e a infraestrutura; o custo total por tarefa (~US$ 0,035) só se justifica se cada envio economizar mais que o ponto de equilíbrio.
