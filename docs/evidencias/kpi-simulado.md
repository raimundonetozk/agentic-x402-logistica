# KPI simulado — baseline × agente (20 casos, teto 0.05 USDC de teste por tarefa)

| # | Rota | Baseline (JatoExpress) | Agente | Compras (USDC teste) | Motivo |
|---|------|------------------------|--------|----------------------|--------|
| 1 | CGR→REC | R$ 83,53 ✔ | RotaBarata R$ 32,08 ✔ | rede-economica (0.01) | Mais barata que cumpre o prazo. |
| 2 | CGR→REC | R$ 83,53 ✔ | JatoExpress R$ 83,53 ✔ | rede-expressa (0.03) | Mais barata que cumpre o prazo. |
| 3 | CGR→JPA | R$ 67,07 ✔ | TransVerde R$ 31,03 ✔ | rede-economica + pontualidade (0.03) | Melhor pontualidade (93.1%) dentro da tolerância de R$ 15.00. |
| 4 | SAO→CWB | R$ 165,68 ✔ | EcoCargas R$ 66,33 ✔ | rede-economica (0.01) | Mais barata que cumpre o prazo. |
| 5 | CGR→CGB | sem opção | sem opção que cumpra | nenhuma (0) | Rota sem rede capaz de cumprir o prazo (expressa não cobre a rota; econômica exige no mínimo 2 dias). |
| 6 | CGB→BSB | sem opção | RotaBarata R$ 58,10 ✔ | rede-economica (0.01) | Mais barata que cumpre o prazo. |
| 7 | REC→NAT | R$ 87,39 ✘ prazo | sem opção que cumpra | rede-expressa (0.03) | Nenhuma cotação cumpre o prazo. |
| 8 | FOR→SSA | R$ 261,88 ✔ | TransVerde R$ 101,32 ✔ | rede-economica + pontualidade (0.03) | Melhor pontualidade (89.3%) dentro da tolerância de R$ 20.00. |
| 9 | BSB→SAO | R$ 153,17 ✔ | JatoExpress R$ 153,17 ✔ | rede-expressa (0.03) | Mais barata que cumpre o prazo. |
| 10 | CWB→CGR | R$ 460,37 ✔ | EcoCargas R$ 170,00 ✔ | rede-economica (0.01) | Mais barata que cumpre o prazo. |
| 11 | JPA→NAT | R$ 64,77 ✔ | Relâmpago Log R$ 63,13 ✔ | rede-expressa (0.03) | Mais barata que cumpre o prazo. |
| 12 | SSA→REC | R$ 177,08 ✔ | TransVerde R$ 70,51 ✔ | rede-economica + pontualidade (0.03) | Melhor pontualidade (90%) dentro da tolerância de R$ 10.00. |
| 13 | CGR→SAO | R$ 283,48 ✔ | JatoExpress R$ 283,48 ✔ | rede-economica + rede-expressa (0.04) | Mais barata que cumpre o prazo (sem saldo para consultar o histórico de pontualidade). |
| 14 | NAT→FOR | R$ 97,27 ✘ prazo | sem opção que cumpra | nenhuma (0) | Prazo menor que o mínimo publicado de qualquer rede. |
| 15 | REC→CGR | R$ 60,33 ✔ | RotaBarata R$ 20,48 ✔ | rede-economica (0.01) | Mais barata que cumpre o prazo. |
| 16 | SAO→BSB | R$ 230,37 ✔ | JatoExpress R$ 230,37 ✔ | rede-economica + rede-expressa (0.04) | Mais barata que cumpre o prazo. |
| 17 | CGR→FOR | R$ 111,36 ✘ prazo | AeroRápido R$ 131,74 ✔ | rede-expressa (0.03) | Mais barata que cumpre o prazo. |
| 18 | CWB→SAO | R$ 136,88 ✔ | JatoExpress R$ 136,88 ✔ | rede-economica + rede-expressa (0.04) | Mais barata que cumpre o prazo. |
| 19 | CGB→CGR | sem opção | sem opção que cumpra | nenhuma (0) | Rota sem rede capaz de cumprir o prazo (expressa não cobre a rota; econômica exige no mínimo 2 dias). |
| 20 | BSB→SSA | R$ 167,14 ✔ | TransVerde R$ 65,83 ✔ | rede-economica + pontualidade (0.03) | Melhor pontualidade (89.6%) dentro da tolerância de R$ 30.00. |

## Resumo

- Casos: **20** (dados fictícios e determinísticos).
- Envios atendidos no prazo — baseline: **14**; agente: **16**.
- **KPI (custo médio do frete por envio que atende ao prazo)** — baseline: **R$ 171,09**; agente: **R$ 106,12**.
- Comparação pareada (só os 14 casos em que os dois atendem): baseline R$ 171,09 × agente R$ 107,72 → variação **-37.0%**.
- Casos extras que só o agente resolveu: **2** (ex.: rotas que a JatoExpress não cobre ou prazos longos em que a rede econômica basta).
- Gasto em dados pagos (USDC de teste, separado do frete): total **0.44**, média **0.022** por caso; **3** casos com gasto zero (dados gratuitos bastaram).

> Atenção: os números acima vêm da política de referência determinística, sobre dados simulados. A execução com o agente real (LLM) está em `npm run cases:agent` e deve ser registrada em docs/EVIDENCIAS.md.
