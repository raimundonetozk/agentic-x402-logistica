# Roteiro da apresentação — 7 minutos (6 de fala + 1 de perguntas)

## 1) Problema — 1 min
- Quem: uma operação que precisa **contratar frete** com prazo. Hoje a estratégia inicial é fixa: contratar sempre a **JatoExpress** (expressa), sem comparar.
- KPI: **custo médio do frete por envio que atende ao prazo**. Valor inicial (baseline, 20 casos simulados): **R$ 171,09**; 14 de 20 envios atendidos no prazo.
- Dor: comparar ofertas exige consultar dados que têm preço por consulta (x402). O agente precisa decidir **quando vale pagar** e **quanto pode gastar**.

## 2) Solução — 2 min (mostrar o diagrama do README)
- **Vendedor** (API Gateway + Lambda): 3 rotas pagas por x402 em Base Sepolia (0,01 / 0,03 / 0,02 USDC de teste), com preço, cobertura e atualização publicados de graça em `/ofertas`.
- **Comprador/agente** (Bedrock Claude Haiku + Lambda de pagamento): compara, decide se compra, informa resultado e total gasto.
- **Teto por tarefa** definido só pelo backend (Opções avançadas / CLI). Chat não altera.
- **Carteira em AWS KMS** (secp256k1): a chave nunca sai; só a role de pagamento assina; compra bloqueada **antes** de assinar.
- **Cognito** só por convite + validação do token em toda rota que inicia tarefa; backend 100% na AWS; a tela roda local (a SCP da conta bloqueia CloudFront) e há opção de hospedar o site em Lambda.
- **GitHub Actions** só valida; **deploy manual** (CDK).

## 3) Resultado — 3 min
1. **Demo na AWS** (backend na AWS, serviços locais (seller/buyer) desligados, tela local ou CLI): login de convidado → pedido do cenário 4.1 → compras e link BaseScan → resposta com total gasto.
2. Mostrar rapidamente o **teto 0,03** bloqueando a consulta de 0,02 antes da assinatura (ledger `blocked`) e o **401** sem token.
3. **KPI baseline × agente**, nos **mesmos 20 casos**: número de casos (20), variação do KPI (simulação: R$ 171,09 → R$ 106,12; pareado −37,0%), decisão que mais contribuiu (rede econômica primeiro; pontualidade só com tolerância), **dados simulados identificados** (transportadoras e preços fictícios) e **gasto separado em USDC de teste** (média 0,022 por caso). *Troque pelos números da execução com o agente real (`npm run cases:agent`).*
4. Viabilidade: vendedor opera com margem ~80% a US$ 0,01/chamada; comprador paga ~US$ 0,035 por tarefa, dominado pela inferência.

## 4) Perguntas — 1 min
Prepare respostas para: por que 402 antes da validação? (valida o pedido **antes** de cobrar); como o chat não muda o teto?; quem pode assinar?; o que acontece se a liquidação falhar? (reserva devolvida); o que muda na Mainnet?

## Plano B (se a internet/AWS falhar)
- Vídeo gravado da demo completa (grave antes, 2 min).
- Capturas: 402 das 3 rotas, tx no BaseScan, 401, ledger autorizado/bloqueado, CloudTrail `Sign`.
- `npm run simulate` e `npm run economics` rodam **offline** na sua máquina.
