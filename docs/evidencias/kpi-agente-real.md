# KPI com o agente real — 20 casos, teto 0.05 USDC de teste

| # | Rota | Baseline | Agente | Compras (USDC teste) | Status |
|---|------|----------|--------|----------------------|--------|
| 1 | CGR→REC | R$ 83.53 | RotaBarata R$ 32.08 | rede-economica (0.01) | completed |
| 2 | CGR→REC | R$ 83.53 | JatoExpress R$ 83.53 | rede-expressa (0.03) | completed |
| 3 | CGR→JPA | R$ 67.07 | RotaBarata R$ 24.42 | rede-economica + rede-expressa (0.04) | completed |
| 4 | SAO→CWB | R$ 165.68 | EcoCargas R$ 66.33 | rede-economica + rede-expressa (0.04) | completed |
| 5 | CGR→CGB | — | sem opção | nenhuma (0.00) | completed |
| 6 | CGB→BSB | — | RotaBarata R$ 58.10 | rede-economica (0.01) | completed |
| 7 | REC→NAT | — | sem opção | rede-expressa (0.03) | completed |
| 8 | FOR→SSA | R$ 261.88 | TransVerde R$ 101.32 | rede-economica + pontualidade (0.03) | completed |
| 9 | BSB→SAO | R$ 153.17 | JatoExpress R$ 153.17 | rede-expressa (0.03) | completed |
| 10 | CWB→CGR | R$ 460.37 | EcoCargas R$ 170.00 | rede-economica (0.01) | completed |
| 11 | JPA→NAT | R$ 64.77 | Relâmpago Log R$ 63.13 | rede-expressa (0.03) | completed |
| 12 | SSA→REC | R$ 177.08 | EcoCargas R$ 68.07 | rede-economica (0.01) | completed |
| 13 | CGR→SAO | R$ 283.48 | Relâmpago Log R$ 301.10 | rede-expressa + pontualidade (0.05) | completed |
| 14 | NAT→FOR | — | sem opção | nenhuma (0.00) | completed |
| 15 | REC→CGR | R$ 60.33 | RotaBarata R$ 20.48 | rede-economica (0.01) | completed |
| 16 | SAO→BSB | R$ 230.37 | sem opção | rede-economica (0.01) | completed |
| 17 | CGR→FOR | — | sem opção | rede-expressa (0.03) | completed |
| 18 | CWB→SAO | R$ 136.88 | JatoExpress R$ 136.88 | rede-economica + rede-expressa (0.04) | completed |
| 19 | CGB→CGR | — | sem opção | nenhuma (0.00) | completed |
| 20 | BSB→SSA | R$ 167.14 | RotaBarata R$ 56.74 | rede-economica + rede-expressa (0.04) | completed |

- KPI baseline (custo médio por envio no prazo): R$ 171.09 (14 envios)
- KPI agente: R$ 95.38 (14 envios)
- Pareado (13 casos): baseline R$ 166.53 × agente R$ 98.25 → variação -41.0%
- Gasto em dados pagos (USDC de teste): 0.45
