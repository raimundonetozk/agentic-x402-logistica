# GitHub: criar o repositório, usar o Actions e trabalhar com Git de forma profissional

Guia para quem está começando. Tudo aqui é feito na **sua máquina** (terminal) e no **site do GitHub** — o Claude não tem acesso à sua conta.

> Lembrete do desafio: o GitHub Actions deste projeto **só valida** (lint, tipos, testes, build, `cdk synth`). **Deploy na AWS é sempre manual**, no seu terminal. Não crie nenhum workflow que faça deploy, nem com botão ou aprovação.

---

## 1. Preparar a máquina (uma vez)

```bash
git --version          # se não existir: instale o Git (https://git-scm.com/downloads)
node --version         # precisa ser 22 ou maior

git config --global user.name  "Raimundo Neto"
git config --global user.email "seu-email-do-github@exemplo.com"   # use o e-mail da sua conta GitHub
git config --global init.defaultBranch main
git config --global pull.rebase true        # "git pull" refaz seus commits em cima do remoto (histórico linear)
git config --global fetch.prune true        # remove referências de branches apagadas no remoto
```

**Autenticação com o GitHub** (escolha uma):

- **GitHub CLI (mais fácil):** instale `gh` (https://cli.github.com) e rode `gh auth login` → *GitHub.com* → *HTTPS* → *Login with a web browser*.
- **Chave SSH:** `ssh-keygen -t ed25519 -C "seu-email"`, depois cole o conteúdo de `~/.ssh/id_ed25519.pub` em *GitHub → Settings → SSH and GPG keys → New SSH key*.

## 2. Criar o repositório no GitHub

1. Entre em https://github.com/new (conta `raimundonetozk`).
2. **Repository name:** `agentic-x402-logistica`.
3. **Description:** `Agente comprador + API vendedora com pagamentos x402 (Base Sepolia) — trilha Logística`.
4. **Visibilidade:** escolha **Private** se ainda não for apresentar, ou **Public** se o desafio pedir link aberto (confirme com a organização do desafio; se for privado, adicione quem for avaliar em *Settings → Collaborators*). O repositório não contém segredos, então ambos são seguros.
5. **NÃO marque** *Add a README*, *.gitignore* nem *license* — o projeto já tem esses arquivos e marcar cria um conflito no primeiro push.
6. Clique em **Create repository**. Copie a URL (ex.: `https://github.com/raimundonetozk/agentic-x402-logistica.git`).

(Alternativa pelo terminal, depois de `gh auth login`: `gh repo create agentic-x402-logistica --private --source=. --remote=origin` dentro da pasta do projeto.)

## 3. Primeiro envio do código (a única vez em que se commita direto na `main`)

Dentro da pasta do projeto (`agentic-x402-logistica/`):

```bash
git init                          # cria o repositório local
git status                        # confira a lista: NÃO pode aparecer .env, cdk.out, node_modules, cdk-outputs.json
git branch -M main
```

Se aparecer qualquer arquivo secreto ou gerado na lista, **pare** e confira o `.gitignore`.

Faça commits **pequenos e temáticos** (é o que um revisor espera ver no histórico):

```bash
git add package.json package-lock.json tsconfig*.json vitest.config.ts eslint.config.js .gitignore .env.example AGENTS.md CLAUDE.md
git commit -m "chore: estrutura do monorepo, lint e configurações base"

git add packages/shared
git commit -m "feat(shared): catálogo de ofertas, dados fictícios de logística, orçamento e guarda de pagamento"

git add packages/seller
git commit -m "feat(seller): API vendedora com 3 rotas pagas via x402 em Base Sepolia"

git add packages/buyer
git commit -m "feat(buyer): agente comprador com carteira AWS KMS, teto por tarefa e API autenticada"

git add packages/web
git commit -m "feat(web): frontend com login Cognito, chat e opções avançadas de teto"

git add packages/infra scripts
git commit -m "feat(infra): stack CDK (API Gateway, Lambda, KMS, Cognito, site em Lambda) e scripts de deploy manual"

git add .github
git commit -m "ci: workflow de validação (lint, tipos, testes, build, synth) sem deploy"

git add README.md docs
git commit -m "docs: README, passo a passo AWS, viabilidade, apresentação e evidências"

git status                        # deve dizer "nothing to commit, working tree clean"
git remote add origin https://github.com/raimundonetozk/agentic-x402-logistica.git
git push -u origin main           # -u: "main" local passa a acompanhar "origin/main"
```

Abra o repositório no navegador: na aba **Actions** o workflow **CI** já deve ter rodado. Se estiver vermelho, abra a execução e leia o passo que falhou (seção 7).

## 4. Configurar o GitHub (uma vez, logo depois do primeiro push)

Em **Settings** do repositório:

1. **General → Pull Requests:** marque *Allow squash merging* e **desmarque** *merge commits* e *rebase merging* (histórico limpo: 1 PR = 1 commit na `main`). Marque *Automatically delete head branches*.
2. **Rules → Rulesets → New ruleset → New branch ruleset** (ou *Branches → Add branch protection rule* para `main`):
   - *Enforcement:* Active · *Target:* `main` (Default branch)
   - ✔ **Require a pull request before merging** (0 aprovações basta quando você trabalha sozinho; use 1 se houver um colega)
   - ✔ **Require status checks to pass** → adicione **`Lint, tipos, testes e build`** e **`Varredura de segredos`** (só aparecem na lista depois da primeira execução do CI)
   - ✔ **Block force pushes** · ✔ **Restrict deletions**
   - Observação: em repositório **privado no plano gratuito**, o GitHub pode não oferecer essas proteções. Nesse caso, siga a regra por disciplina: *nunca* dê push direto na `main`.
3. **Code security** (ou *Security → Code security*): ative **Dependabot alerts**, **Dependabot security updates** e **Secret scanning / Push protection** (se disponíveis). O arquivo `.github/dependabot.yml` já agenda atualizações semanais.
4. **Actions → General:** *Workflow permissions* = **Read repository contents** (somente leitura). Nunca crie *secrets* de credencial AWS no repositório: o CI não precisa deles.

## 5. O dia a dia profissional (o fluxo de toda mudança)

```
atualizar main  →  criar branch  →  codar + testar  →  commits pequenos  →  push  →  Pull Request  →  CI verde  →  merge (squash)  →  atualizar main  →  apagar branch
```

| # | Momento | Comando | Por quê |
|---|---------|---------|---------|
| 1 | **Antes de começar qualquer coisa** | `git switch main && git pull` | Começar sempre do código mais recente (evita conflito depois). |
| 2 | Nova tarefa | `git switch -c feat/nome-curto` | Uma branch por assunto. Prefixos: `feat/`, `fix/`, `docs/`, `ci/`, `chore/`, `test/`. |
| 3 | Enquanto codifica | `git status` · `git diff` | Ver o que mudou, sem surpresas. |
| 4 | Ao terminar um **pedaço lógico** (não só no fim do dia) | `npm run check` → `git add <arquivos>` → `git commit -m "feat(buyer): ..."` | Commit pequeno, que compila e passa nos testes. Prefira `git add <arquivo>` a `git add .` para não levar lixo. |
| 5 | Antes do push | `git fetch origin && git rebase origin/main` | Traz o que mudou na `main` enquanto você trabalhava; resolva conflitos **agora**, na sua máquina. |
| 6 | Enviar | `git push -u origin feat/nome-curto` (nas vezes seguintes só `git push`) | Publica a branch. Depois de um rebase, use `git push --force-with-lease` (nunca `--force`). |
| 7 | Abrir o **Pull Request** | `gh pr create --fill` ou o botão *Compare & pull request* no site | Preencha o template (o que mudou, como testar, checklist). |
| 8 | Esperar o **CI** | aba *Checks* do PR | Só faça merge com tudo verde. Se falhar: corrija, novo commit, `git push` — o PR atualiza sozinho. |
| 9 | Revisão | releia seu próprio diff na aba *Files changed* | Procure segredos, `console.log` de teste, arquivos que não deviam subir. |
| 10 | **Merge** | botão *Squash and merge* (título no padrão Conventional Commits) | 1 PR = 1 commit limpo na `main`. |
| 11 | Depois do merge | `git switch main && git pull && git branch -d feat/nome-curto` | Volta ao ponto de partida e apaga a branch local. |

### Quando usar cada comando

- **`git pull`** — sempre que for **começar** a trabalhar e sempre antes de criar uma branch nova, estando na `main`. Em branch sua, prefira `git fetch` + `git rebase origin/main`.
- **`git status`** — o tempo todo; é grátis e evita acidentes.
- **`git commit`** — a cada unidade de trabalho que faz sentido sozinha (uma função + o teste dela, uma correção, um arquivo de doc). Não acumule um dia inteiro num commit só.
- **`git push`** — ao fim de cada sessão de trabalho (é seu backup) e quando for abrir/atualizar o PR.
- **Pull Request** — toda mudança na `main`, mesmo pequena, mesmo trabalhando sozinho. É assim que o CI roda e que o histórico fica rastreável.
- **`git stash`** — precisa trocar de branch com trabalho pela metade: `git stash` guarda, `git stash pop` devolve.
- **`git log --oneline --graph -15`** — para entender onde você está.

### Padrão de mensagens de commit (Conventional Commits)

`tipo(escopo): resumo no imperativo, até ~72 caracteres`

```
feat(buyer): bloquear compra quando o destinatário não é o do vendedor
fix(seller): validar peso máximo antes de cobrar
docs: explicar como convidar usuário no Cognito
test(shared): cobrir teto zero desativando compras
ci: adicionar varredura de segredos
chore: atualizar dependências
```

Tipos: `feat`, `fix`, `docs`, `test`, `refactor`, `ci`, `chore`. Escreva o **porquê** no corpo do commit quando não for óbvio.

## 6. O PR "com workflow" que o README pede

O README do desafio pede que se mostre um PR em que o workflow rodou. Faça este PR de verdade, logo depois da seção 4:

```bash
git switch main && git pull
git switch -c docs/evidencia-ci
# edite README.md: troque o marcador "LINK-DO-PR-AQUI" pelo link que o GitHub vai gerar (faça depois de abrir o PR) ou
# faça uma mudança pequena e real, por exemplo corrigir um texto em docs/
git add -A && git commit -m "docs: ajustar texto do passo a passo e validar CI via PR"
git push -u origin docs/evidencia-ci
gh pr create --fill
```

Espere o CI ficar verde, **tire uma captura da aba Checks**, cole o link do PR no README (seção *Ambiente e AWS*) e faça o *Squash and merge*.

## 7. Como ler o GitHub Actions

- Aba **Actions** → clique na execução → clique no *job* (`Lint, tipos, testes e build`) → cada passo pode ser expandido. O ✘ vermelho mostra o passo que falhou e a mensagem.
- Falhou no **Lint**? Rode `npm run lint` local (ou `npx eslint . --fix`).
- Falhou em **Testes**? `npm test` local mostra o mesmo erro.
- Falhou no **Synth**? Rode `npx cdk synth -c sellerPayTo=0x1111111111111111111111111111111111111111` dentro de `packages/infra`.
- **gitleaks** acusou segredo? Trate como vazamento real: **revogue/rotacione** o segredo, depois remova do histórico (seção 8). Apagar só no commit seguinte não basta.
- O workflow `.github/workflows/ci.yml` roda em todo PR e em todo push na `main`, com permissão **somente leitura** e **sem credenciais AWS**.

## 8. Erros comuns e como sair deles

| Situação | O que fazer |
|---|---|
| Commitei um arquivo que não devia (mas **ainda não** dei push) | `git reset --soft HEAD~1`, remova o arquivo da área de stage (`git restore --staged arquivo`), commite de novo. |
| Subi um **segredo** (token, chave, `.env`) | 1) **Revogue/rotacione agora** (a chave KMS nunca sai da AWS, então o risco real é token Cognito, senha ou credencial AWS). 2) Reescreva o histórico (`git filter-repo` ou BFG) e faça `git push --force-with-lease`. 3) Considere o segredo comprometido mesmo assim. |
| `git pull` deu conflito | Abra os arquivos marcados com `<<<<<<<`, escolha o trecho certo, `git add arquivo`, `git rebase --continue`. Em dúvida: `git rebase --abort` volta ao estado anterior. |
| Fiz commit na `main` por engano (sem push) | `git branch feat/minha-mudanca` (guarda o commit) → `git reset --hard origin/main` → `git switch feat/minha-mudanca`. |
| Quero desfazer alterações não commitadas de um arquivo | `git restore arquivo` (⚠ apaga as alterações). |
| O push foi recusado ("non-fast-forward") | `git fetch && git rebase origin/main` e tente de novo. |

## 9. Checklist de segurança do repositório

- [ ] `.env` está no `.gitignore` e **não** aparece em `git status`.
- [ ] Nenhuma variável de ambiente guarda chave privada (a carteira é KMS).
- [ ] Nenhum secret de credencial AWS em *Settings → Secrets*.
- [ ] Nenhum workflow executa `cdk deploy` (a ausência de CD é requisito do desafio).
- [ ] `main` protegida (ou disciplina de nunca dar push direto).
- [ ] `cdk-outputs.json`, `cdk.out/` e `node_modules/` ignorados.

> Observação: este guia segue boas práticas gerais de GitHub. Se o repositório do workshop tiver workflows ou convenções próprias, compare com eles e ajuste `.github/workflows/ci.yml` (mantendo a regra de **não ter deploy**).
