# AGENTS.md

Porta de entrada para agentes neste repositório. Leia antes de qualquer tarefa.

## O que é

Catraca: venda de ingressos para eventos pequenos. Os requisitos estão no PRD (`docs/PRD.md`), que deriva do brief do produto (regras R01 a R13).

## Comandos

Pré-requisitos no host: Docker (com Compose), Git e Node.js LTS. Todo o resto roda em container.

| Ação | Comando |
|---|---|
| Subir (banco + app, schema e seed aplicados) | `./scripts/up.sh` |
| Derrubar tudo que a subida iniciou | `./scripts/down.sh` |
| Derrubar e apagar os dados do banco | `./scripts/down.sh --clean` |
| Gates (typecheck + testes automatizados) | `./scripts/gates.sh` |

- Produto em `http://localhost:3000` (ou na porta de `PORT`, ex.: `PORT=3001 ./scripts/up.sh`).
- Os gates usam um projeto Docker separado, com banco descartável: não mexem no ambiente que está no ar.
- Não suba servidores nem bancos por fora desses scripts.
- Gateway simulado: sem variável, vale a tabela do PRD (2 a 4,5 s e 30 a 40 s). `GATEWAY_DELAY_FACTOR` multiplica esses tempos e só é usado pelos testes; não defina no `compose.yaml`.

## Contas da seed (teste local)

Senha de todas: `catraca123`.

| Papel | E-mail |
|---|---|
| Organizadora A | `org.a@catraca.test` |
| Organizador B | `org.b@catraca.test` |
| Participante | `participante@catraca.test` |

A seed roda a cada subida e é idempotente.

## API de parceiros (teste local)

Rotas em `/api/partner` (contrato na seção 4.1 do PRD). Toda requisição leva o cabeçalho `X-Api-Key: catraca-parceiro-teste`, valor da variável `PARTNER_API_KEY` no `compose.yaml`.

## Stack

Node.js 26 (TypeScript executado direto, sem build), Fastify, PostgreSQL 18 via `pg`, testes com `node:test`.

- `src/main.ts`: inicialização (schema, seed, servidor).
- `src/app.ts`: rotas.
- `db/schema.sql`: schema, aplicado a cada subida; só comandos idempotentes.
- `tests/`: testes rodados pelos gates.

## Regras do projeto

- O PRD é a fonte de requisitos. Não implemente nada que ele não peça.
- Ordem: PRD, depois spec, plano e contrato da feature, depois código. Uma feature por vez, na ordem das waves.
- Implemente para cumprir o contrato da feature. Rode os gates antes de dizer que terminou.
- Quem implementa não avalia. A avaliação é feita por outra sessão, de contexto vazio, contra o contrato.
- Relatório de avaliação commitado nunca é editado. Reprovação gera um relatório novo.
- O arquivo de estado registra só o que é verdade: `implemented` depois da implementação, `done` só com relatório aprovado commitado.
- Pagamento sempre pelo gateway simulado. Nenhuma chave real.
- Commits, pushes, PRs e merges são feitos pela pessoa responsável: deixe as mudanças staged e sugira a mensagem.
- Trabalho paralelo: cada feature na sua worktree e branch (`fNN-nome-curto`), com `PORT` própria. O nome do projeto Docker vem da pasta, então bancos de worktrees diferentes não se misturam.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| PRD | `docs/PRD.md` |
| Por feature: spec, plano, contrato e relatórios de avaliação | `docs/features/<ID>-<nome>/` (`spec.md`, `plan.md`, `contract.md`, `eval-report-<data>.md`) |
| Arquivo de estado | `docs/estado.json` |
