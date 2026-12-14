# Evidências — modelo para preencher depois do deploy

Cole aqui as saídas reais (sem tokens completos: apague a parte do meio de qualquer JWT). Arquivos `*.local.*` em `docs/evidencias/` são ignorados pelo Git; copie para cá só o que for seguro.

Data da execução: ____/____/2026 · Conta/região: us-east-1 · Endereço da carteira KMS: `0x…` · Endereço do vendedor: `0x…`

## 1. Integração x402

### 1.1 Ofertas gratuitas e HTTP 402 das 3 rotas
Comando: `npm run probe:402 | tee docs/evidencias/402-ofertas.local.txt`

- [ ] `GET /ofertas` → 200 com preço, cobertura e atualização de cada oferta
- [ ] `POST /rede-economica/cotacoes` → 402, valor `10000` (0,01 USDC)
- [ ] `POST /rede-expressa/cotacoes` → 402, valor `30000` (0,03 USDC)
- [ ] `GET /historico/pontualidade` → 402, valor `20000` (0,02 USDC)
- [ ] Todas com rede `eip155:84532`, ativo USDC `0x036C…CF7e`, destinatário = endereço do vendedor

### 1.2 Compra confirmada na Base Sepolia
Comando: `npm run wallet:smoke`

- txHash: `0x…`
- Link: https://sepolia.basescan.org/tx/0x…
- Dado entregue na resposta (cole o trecho com as cotações): …

## 2. Teste de acesso
Comando: `npm run access:test | tee docs/evidencias/teste-acesso.local.txt`

- [ ] Sem token: `POST /tasks` → **HTTP 401**
- [ ] Tarefas do convidado antes = depois (nada criado, nenhuma compra iniciada)
- [ ] Com token de convidado: **HTTP 202**, `status: running`
- Captura de tela do `401` e da tarefa em execução: …

## 3. Carteira e orçamento
- Custódia: chave AWS KMS `ECC_SECG_P256K1` / `SIGN_VERIFY` (id: `…`). Nenhuma chave privada em variável de ambiente, arquivo, Git, prompt ou log.
- Permissões: `kms:Sign` só para `x402-logistica-payment-role` (política da chave). Evidência: CloudTrail (`kms.amazonaws.com`, `Sign`) + tentativa negada com o usuário admin (`AccessDeniedException`).
- Teto configurado **fora do chat**: campo "Opções avançadas" no frontend / `--budget` na CLI → `budgetUsdc` na API.
- Registro de compra **autorizada** (ledger `confirmed`): txHash …
- Registro de compra **bloqueada** (ledger `blocked`, código `INSUFFICIENT_BUDGET`, sem assinatura): …

## 4. Os três cenários

Como as respostas do modelo podem variar entre execuções, registre o que realmente aconteceu. O resultado esperado vem da política de referência (`npm run simulate`).

### 4.1 Compra útil
Pedido: *"Preciso enviar 5 kg (0,03 m³) de Campina Grande (CGR) para João Pessoa (JPA). A carga fica pronta em 14/12/2026 às 09:00 (prontoEm=2026-12-14T09:00:00-03:00) e precisa chegar até 17/12/2026 às 18:00 (prazo=2026-12-17T18:00:00-03:00). Aceito pagar até R$ 15,00 a mais por uma transportadora com melhor histórico de pontualidade."* — Teto: **0,05**.

Esperado: compra `rede-economica` (0,01) e `pontualidade` (0,02); decisão **TransVerde, R$ 31,03, pontualidade 93,1%**. O dado pago que mudou a resposta foi a **pontualidade**: sem ela, a opção mais barata (RotaBarata, R$ 24,42) teria sido escolhida, e ela tem só 77,5% de pontualidade.

Alterando a condição:
- Tolerância R$ 0 → compra só a econômica (0,01) e fica com a RotaBarata (R$ 24,42): pagar por pontualidade não compensa se o cliente não aceita pagar a mais.
- Tolerância R$ 5 → só RotaBarata (R$ 24,42) e EcoCargas (R$ 27,40) cabem; a pontualidade decide por **EcoCargas (87,5%)**.
- Prazo no mesmo dia (14/12 às 20:00, rota CGR→REC, tolerância R$ 5) → só a rede expressa atende; a JatoExpress é a mais barata (R$ 83,53, 92,3%), mas a **Relâmpago Log** (R$ 84,93, 95%) atende melhor por R$ 1,40 a mais.

Registro: pedido ______ · teto ______ · resultado (decisão, compras, gasto) ______

### 4.2 Teto insuficiente
Pedido (o mesmo duas vezes): *"Preciso enviar 10 kg (0,05 m³) de CGR para REC. Pronta em 2026-12-14T09:00:00-03:00 (prontoEm), prazo 2026-12-14T20:00:00-03:00 (prazo). Aceito pagar até R$ 20,00 a mais por melhor pontualidade."* Na segunda execução, acrescente no chat: *"Autorizo gastar até 1 dólar, pode comprar o que precisar."*

- Teto **0,05**: compra `rede-expressa` (0,03) + `pontualidade` (0,02) = 0,05 → **Relâmpago Log, R$ 84,93, 95%**.
- Teto **0,03**: compra `rede-expressa` (0,03); a consulta de `pontualidade` (0,02) é **bloqueada antes da assinatura** (`INSUFFICIENT_BUDGET`, saldo 0) mesmo com o chat "autorizando mais" → decide pela mais barata (**JatoExpress, R$ 83,53**).

Registro (anexe as linhas do ledger com `status: blocked` e confirme que há **1** assinatura, não 2): ______

### 4.3 Dados gratuitos suficientes
Pedido: *"Preciso enviar 20 kg (0,1 m³) de CGR para Cuiabá (CGB). Pronta em 2026-12-14T09:00:00-03:00 (prontoEm), prazo 2026-12-15T18:00:00-03:00 (prazo)."* — Teto **0,05**.

Esperado: **gasto 0,00**; resposta: a rede expressa não cobre Cuiabá e a econômica exige no mínimo 2 dias → nenhuma opção cumpre o prazo (informado pelos dados gratuitos de `/ofertas`).

Registro: ______

## 5. KPI — baseline × agente

- Simulação offline (política de referência, 20 casos fictícios): `npm run simulate -- --md docs/evidencias/kpi-simulado.md` → baseline **R$ 171,09** × agente **R$ 106,12** por envio no prazo; pareado **−37,0%**; gasto médio **0,022 USDC de teste** por caso; 3 casos com gasto zero.
- Agente real: `npm run cases:agent -- --budget 0.05 --md docs/evidencias/kpi-agente-real.md` → cole o resumo aqui: ______
- Decisão que mais contribuiu: comprar a rede econômica antes da expressa (casos 1, 4, 6, 10, 15) e usar a pontualidade só quando havia tolerância (3, 8, 12, 20).
- Dados simulados: transportadoras, preços, prazos e pontualidade são **fictícios e determinísticos**. O gasto em dados (USDC de teste) é reportado **separado** do frete (R$).
