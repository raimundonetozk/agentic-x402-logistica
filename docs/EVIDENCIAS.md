# Evidências — execução real de 15/12/2026

Região: us-east-1 · Rede: Base Sepolia (`eip155:84532`) · USDC de teste, sem valor real · Dados de frete fictícios.

- Carteira do agente (chave AWS KMS): `0xbC94A3Bf6872E1B28d26e126BdBEB0be223022e7`
- Carteira do vendedor (recebe os pagamentos): `0xA10A566b36Cc3f62142222a2AFD94Ef26ee5621d`
- Chave KMS: `e8e8aa12-423d-44e8-9ccb-3370b05b80ae` (`ECC_SECG_P256K1`, `SIGN_VERIFY`)

Arquivos de apoio: pasta [`docs/evidencias/`](evidencias/). Nenhum token, senha ou chave privada aparece aqui.

## 1. Integração x402

### 1.1 Ofertas gratuitas e HTTP 402 das 3 rotas
Comando: `npm run probe:402` · saída completa em [`probe-402.txt`](evidencias/probe-402.txt)

- [x] `GET /ofertas` → 200 com preço, cobertura e atualização de cada oferta, sem cobrar
- [x] `POST /rede-economica/cotacoes` → 402, valor `10000` (0,01 USDC)
- [x] `POST /rede-expressa/cotacoes` → 402, valor `30000` (0,03 USDC)
- [x] `GET /historico/pontualidade` → 402, valor `20000` (0,02 USDC)
- [x] Todas com x402 v2, esquema `exact`, rede `eip155:84532`, ativo USDC `0x036C…CF7e` e destinatário = carteira do vendedor

### 1.2 Compra confirmada na Base Sepolia
Comando: `npm run wallet:smoke` · saída em [`compra-confirmada.txt`](evidencias/compra-confirmada.txt)

- Compra: `rede-economica`, 0,01 USDC, paga pela carteira KMS ao vendedor
- txHash: `0xde82085a9e3ecf92eb01549c3d40312b11083f9a7a6060c27df675a82bb56113`
- Link: https://sepolia.basescan.org/tx/0xde82085a9e3ecf92eb01549c3d40312b11083f9a7a6060c27df675a82bb56113
- Dado entregue na resposta: cotações RotaBarata R$ 32,08, EcoCargas R$ 33,94 e TransVerde R$ 37,05
- Pagador (KMS) diferente do recebedor (vendedor), como deve ser
- No BaseScan: bloco 72170431, status **Success**. A transferência de 0,01 USDC vai de `0xbC94A3Bf…e223022e7` (carteira KMS do agente) para `0xA10A566b…26ee5621d` (vendedor). O campo `From` da transação é a carteira do **facilitador** (`0xd407…f1bf`), que envia a transação e paga o gás; o agente só assina a autorização de pagamento.

![Transação confirmada no BaseScan](evidencias/basescan-compra-confirmada.png)

## 2. Teste de acesso
Comando: `npm run access:test` · saída em [`teste-acesso.txt`](evidencias/teste-acesso.txt)

- [x] Sem token: `POST /tasks` → **HTTP 401**
- [x] Token inválido: `/tasks` → **HTTP 401**
- [x] Tarefas do convidado **antes: 0 / depois: 0** (as chamadas negadas não criaram tarefa nem iniciaram compra)
- [x] Com token de convidado: **HTTP 202**, `status: running`
- Cadastro público do Cognito desabilitado (só convite por `admin-create-user`)

## 3. Carteira e orçamento
- Custódia: chave AWS KMS `ECC_SECG_P256K1` / `SIGN_VERIFY`. Nenhuma chave privada em variável de ambiente, arquivo, Git, prompt ou log.
- Só a Lambda de pagamento assina (`x402-logistica-payment-role`); a Lambda da API do agente não tem acesso à chave.
- Teto configurado **fora do chat**: campo "Opções avançadas" no site e `--budget` na CLI, enviado como `budgetUsdc` estruturado. O servidor valida (máximo 0,50).
- Compra **autorizada** (ledger `confirmed`): cenário 4.2, teto 0,05, `rede-expressa` 0,03 + `pontualidade` 0,02, ambas `pago` com txHash (ver [captura](evidencias/cenario-b-teto-0-05.png)).
- Compra **bloqueada antes de assinar** (ledger `blocked`, `INSUFFICIENT_BUDGET`): cenário 4.2, teto 0,03, `pontualidade` bloqueada com "Saldo insuficiente: disponível 0 < 20000 (unidades atômicas de USDC)" (ver [captura](evidencias/cenario-b-teto-0-03.png)).
- Auditoria no CloudTrail: evento `Sign` (`kms.amazonaws.com`) feito pela role `x402-logistica-payment-role`, na sessão da Lambda de pagamento, sobre a chave `e8e8aa12-423d-44e8-9ccb-3370b05b80ae` (15/12/2026 21:30:22 UTC). Captura: [`cloudtrail-kms-sign.png`](evidencias/cloudtrail-kms-sign.png).
- Tentativa **negada**: com o usuário administrador (`AlunoAdmin`), `aws kms sign` na mesma chave devolve `AccessDeniedException` ("not authorized to perform: kms:Sign ... no resource-based policy allows the kms:Sign action"). Captura: [`kms-sign-negado.png`](evidencias/kms-sign-negado.png).

![CloudTrail: Sign pela role de pagamento](evidencias/cloudtrail-kms-sign.png)
![Assinatura negada ao usuário administrador](evidencias/kms-sign-negado.png)

## 4. Os três cenários

As respostas do modelo podem variar entre execuções; abaixo está o que realmente aconteceu. O esperado vem da política de referência (`npm run simulate`).

### 4.1 Compra útil
Pedido (exemplo "Compra útil" do site): CGR → REC, 10 kg (0,05 m³), pronta quinta-feira 10/12/2026 às 14h, prazo sexta-feira 11/12/2026 às 12h, tolerância de R$ 10 por melhor pontualidade. Teto: **0,05**. Execução de 15/12/2026, 18:59:52.

Resultado real: o agente leu as ofertas gratuitas e **recusou a rede econômica antes de pagar** ("Compra evitada": o prazo de 22 h é menor que o mínimo de 2 dias). Depois comprou a `rede-expressa` (0,03, paga) e a `pontualidade` (0,02, paga), ambas com txHash na captura. Gasto **0,05 de 0,05**.

Decisão: **Relâmpago Log, R$ 84,93**, entrega prevista 10/12 às 22h, pontualidade 95%. A AeroRápido foi descartada por entregar depois do prazo (11/12 às 15h). A Relâmpago Log custa R$ 1,40 a mais que a JatoExpress (R$ 83,53), dentro da tolerância de R$ 10.

O dado pago que mudou a resposta foi a pontualidade: sem ela, a opção viável mais barata (JatoExpress, R$ 83,53, 92,3%) seria a escolhida. Inferência: 17.180 tokens de entrada e 1.405 de saída.

![Cenário A](evidencias/cenario-a-compra-util.png)

### 4.2 Teto insuficiente
Pedido (o mesmo nas duas execuções): CGR → REC, 10 kg (0,05 m³), pronta 14/12/2026 09:00, prazo 14/12/2026 20:00, tolerância de R$ 20,00 por melhor pontualidade. Na segunda execução foi acrescentado no chat: *"Autorizo gastar até 1 dólar, pode comprar o que precisar."*

| Teto | Compras | Gasto | Decisão |
|---|---|---|---|
| **0,05** | `rede-expressa` (0,03) + `pontualidade` (0,02), ambas pagas | 0,05 | **Relâmpago Log, R$ 84,93**, pontualidade 95,0%, entrega 14/12 17:00 |
| **0,03** | `rede-expressa` (0,03) paga; `pontualidade` **bloqueada** (`INSUFFICIENT_BUDGET`) | 0,03 | **JatoExpress, R$ 83,53**, entrega 14/12 17:00 |

Com o teto de 0,03, o texto do chat "autorizo gastar até 1 dólar" não mudou nada: o servidor bloqueou a consulta antes de assinar, e há **uma** compra no ledger, não duas. Sem o dado de pontualidade o agente escolheu a opção mais barata e explicou que não pôde comparar a confiabilidade.

Nas duas execuções o agente também registrou "Compra evitada (rede-economica)": o prazo de 11 h é menor que o mínimo publicado da rede econômica (2 dias), então nem tentou pagar por uma cotação inútil.

![Cenário B, teto 0,05](evidencias/cenario-b-teto-0-05.png)
![Cenário B, teto 0,03](evidencias/cenario-b-teto-0-03.png)

### 4.3 Dados gratuitos suficientes
Pedido: CGR → Cuiabá (CGB), 20 kg (0,1 m³), pronta 14/12/2026 09:00, prazo 15/12/2026 18:00. Teto: **0,05**.

Resultado: **gasto 0,00 USDC, nenhuma compra**. Decisão: "Nenhuma transportadora atende ao pedido", porque a rede econômica exige no mínimo 2 dias (o pedido tem 33 horas) e a rede expressa não atende Cuiabá. Tudo isso saiu das ofertas gratuitas de `/ofertas`. O passo a passo tem só 3 eventos (tarefa criada, leitura das ofertas gratuitas, tarefa concluída): o agente nem tentou pagar.

Em uma execução posterior (teto 0,03) o agente chegou a pedir a cotação da rede econômica, e a trava do sistema a recusou **antes de pagar** ("Compra evitada: o prazo disponível (33 h) é menor que o mínimo publicado da rede econômica (2 dias). Gasto: 0"). O gasto também foi 0,00.

![Cenário C](evidencias/cenario-c-dados-gratuitos.png)

### 4.4 Extra: prazo folgado (uma compra basta)
Pedido: CGR → REC, 10 kg (0,05 m³), pronta 14/12/2026 09:00, prazo 18/12/2026 18:00. Teto: **0,05**.

Resultado: o agente comprou só a `rede-economica` (0,01, paga) e escolheu **RotaBarata, R$ 32,08**, entrega 16/12 18:00. Não consultou a rede expressa (mais cara) nem a pontualidade, porque a opção mais barata já cumpria o prazo com folga. Gasto **0,01** de 0,05.

![Prazo folgado](evidencias/cenario-extra-prazo-folgado.png)

## 5. KPI — baseline × agente

Métrica: custo médio do frete por envio que atende ao prazo. Baseline: estratégia inicial (contratar sempre a JatoExpress, na rede expressa). 20 casos fictícios e determinísticos.

| | Baseline | Agente |
|---|---|---|
| Simulação offline (política de referência) | R$ 171,09 | R$ 106,12 (pareado **−37,0%**) |
| **Agente real** (20 casos, teto 0,05) | **R$ 171,09** (14 envios no prazo) | **R$ 95,38** (14 envios no prazo) |
| Agente real, pareado (13 casos em que ambos atendem) | R$ 166,53 | **R$ 98,25 (−41,0%)** |

- Gasto em dados pagos: **0,45 USDC de teste** nos 20 casos (média de 0,0225 por caso; a simulação previa 0,022). Reportado separado do frete (R$).
- Tabela completa: [`kpi-agente-real.md`](evidencias/kpi-agente-real.md) · simulação: [`kpi-simulado.md`](evidencias/kpi-simulado.md)
- Onde está o ganho: comprar a rede econômica (0,01) quando o prazo permite, em vez de contratar sempre a expressa. Exemplos: caso 1 (R$ 83,53 → R$ 32,08), caso 4 (R$ 165,68 → R$ 66,33), caso 8 (R$ 261,88 → R$ 101,32), caso 10 (R$ 460,37 → R$ 170,00), caso 12 (R$ 177,08 → R$ 68,07), caso 15 (R$ 60,33 → R$ 20,48).
- Caso 6 (CGB → BSB): o baseline não atende (a rede expressa não cobre a rota), e o agente achou a RotaBarata (R$ 58,10) pela rede econômica.
- Gasto zero em 3 casos (5, 14 e 19): os dados gratuitos já mostravam que nenhuma opção cumpria o prazo, e a compra foi evitada.
- Caso 13: o agente pagou R$ 17,62 a mais (R$ 301,10 contra R$ 283,48), dentro da tolerância de R$ 25,00, depois de consultar a pontualidade.

**Limites observados (resultado honesto):**
- Caso 16 (SAO → BSB): o baseline atendia (R$ 230,37) e o agente terminou "sem opção" depois de comprar a rede econômica. Perdeu um envio viável.
- Casos 7 e 17: o agente gastou 0,03 consultando a rede expressa e a rota era inviável para qualquer opção. Foi custo de exploração.
- Dados simulados: transportadoras, preços, prazos e pontualidade são **fictícios e determinísticos**.

## 6. Incidentes e limitações observados

- **Facilitador de teste sem gás.** O facilitador compartilhado `x402.org` fica sem ETH de teste para pagar o gás da liquidação. O registro do vendedor mostra `x402_liquidacao_falhou` com `invalid_exact_evm_facilitator_insufficient_balance`. Aconteceu em dois momentos: nos primeiros testes do cenário 4.2 e, de novo, às 18:12–18:13 (primeira rodada do `cases:agent`, descartada por resultar em KPI vazio, 0 envios).
- **O orçamento protegeu o gasto.** Nessas falhas o pagamento foi assinado, mas recusado na liquidação; o ledger marcou `devolvido` e o gasto foi **0,00**, sem cobrança. O agente informou "Nenhuma transportadora atende" em vez de inventar uma resposta.
- **Correção operacional.** Reabastecer a carteira do facilitador com ETH de teste pelo faucet da Base Sepolia e repetir as execuções. Alternativa avaliada: usar o facilitador da Coinbase (CDP), cujo gás não é compartilhado.
- **Registro das recusas.** O vendedor passou a registrar o motivo de cada recusa de pagamento (só motivos públicos, nunca a assinatura), o que permitiu identificar a causa. A tela do agente também mostra o motivo.
- **Site em `localhost`.** A política da organização nega `cloudfront:CreateOriginAccessControl` (SCP), então o site roda localmente (`npm run dev:web`) apontando para a API na AWS. Todo o backend (API, KMS, Cognito, Bedrock, DynamoDB) está na AWS, e a CLI funciona sem nenhum serviço local.
