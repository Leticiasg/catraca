# Catraca

Venda de ingressos para eventos pequenos: shows em bar, workshops, meetups. O organizador cria e opera os próprios eventos, o participante compra pela vitrine e parceiros externos vendem pela API. Todo pagamento passa por um gateway simulado, e a lotação vale mesmo com compras simultâneas.

## Como rodar

Pré-requisitos: Docker com Compose, Git e Node.js LTS. O app e o banco rodam em containers; não há nenhum outro passo de instalação.

| Ação | Comando |
|---|---|
| Subir (banco e app, com schema e seed aplicados) | `./scripts/up.sh` |
| Derrubar tudo que a subida iniciou | `./scripts/down.sh` |
| Derrubar e apagar os dados do banco | `./scripts/down.sh --clean` |
| Gates (typecheck e testes automatizados) | `./scripts/gates.sh` |

A subida espera o banco e o app ficarem saudáveis e imprime o endereço. Os gates rodam num projeto Docker separado, com banco descartável, e não mexem no ambiente que está no ar. Para usar outra porta: `PORT=3001 ./scripts/up.sh`.

O pagamento é sempre simulado: não existe chave de pagamento real em nenhum modo.

## Endereços

| | Endereço |
|---|---|
| Produto (`$WEB`) | `http://localhost:3000` |
| API de parceiros (`$API`) | `http://localhost:3000` (rotas em `/api/partner/...`) |

## Credenciais (seed de teste)

A seed roda a cada subida e pode rodar de novo sem erro. Senha de todas as contas: `catraca123`.

| Papel | E-mail |
|---|---|
| Organizadora A | `org.a@catraca.test` |
| Organizador B | `org.b@catraca.test` |
| Participante | `participante@catraca.test` |

Chave de parceiro (`$KEY`), enviada no cabeçalho `X-Api-Key`: `catraca-parceiro-teste`.

```bash
curl -s -H "X-Api-Key: catraca-parceiro-teste" http://localhost:3000/api/partner/events
```

## Cartões de teste

O gateway simulado decide pelo final do cartão de 16 dígitos:

| Final | Resposta | Tempo |
|---|---|---|
| `0001` | aprova | 2 a 4,5 s |
| `0002` | recusa | 2 a 4,5 s |
| `0003` | aprova | 30 a 40 s |
| `0004` | recusa | 30 a 40 s |
| outro | recusa | 2 a 4,5 s |

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| PRD (features, dependências, waves e critérios de aceite) | [`docs/PRD.md`](docs/PRD.md) |
| Arquivo de estado | [`docs/estado.json`](docs/estado.json) |
| Porta de entrada dos agentes | [`AGENTS.md`](AGENTS.md) (o `CLAUDE.md` aponta para ele) |

Cada feature tem uma pasta com spec, plano, contrato e o relatório de avaliação:

| Feature | Wave | Pasta | Relatório |
|---|---|---|---|
| F01 Contas e acesso | W1 | [`docs/features/F01-contas-e-acesso/`](docs/features/F01-contas-e-acesso/) | [`eval-report-2026-12-11-1555.md`](docs/features/F01-contas-e-acesso/eval-report-2026-12-11-1555.md) |
| F02 Eventos do organizador | W2 | [`docs/features/F02-eventos-do-organizador/`](docs/features/F02-eventos-do-organizador/) | [`eval-report-2026-12-11-1601.md`](docs/features/F02-eventos-do-organizador/eval-report-2026-12-11-1601.md) |
| F03 Vendas na vitrine | W3 | [`docs/features/F03-vendas-na-vitrine/`](docs/features/F03-vendas-na-vitrine/) | [`eval-report-2026-12-11-1617.md`](docs/features/F03-vendas-na-vitrine/eval-report-2026-12-11-1617.md) |
| F04 API de parceiros | W4 | [`docs/features/F04-api-de-parceiros/`](docs/features/F04-api-de-parceiros/) | [`eval-report-2026-12-11-1729.md`](docs/features/F04-api-de-parceiros/eval-report-2026-12-11-1729.md) |
| F05 Check-in | W4 | [`docs/features/F05-check-in/`](docs/features/F05-check-in/) | [`eval-report-2026-12-11-1734.md`](docs/features/F05-check-in/eval-report-2026-12-11-1734.md) |
| F06 Painel | W5 | [`docs/features/F06-painel/`](docs/features/F06-painel/) | [`eval-report-2026-12-11-1742.md`](docs/features/F06-painel/eval-report-2026-12-11-1742.md) |

### Wave paralela (W4)

F04 e F05 foram implementadas ao mesmo tempo, cada uma na sua worktree e branch, por sessões de agente separadas, e integradas à `main` por PR:

- [#1 F04: API de parceiros](https://github.com/Leticiasg/catraca/pull/1) (`f04-api-parceiros`)
- [#2 F05: Check-in](https://github.com/Leticiasg/catraca/pull/2) (`f05-checkin`)

Os commits das duas branches se intercalam entre 16:39 e 17:27 (horário de Brasília): o primeiro commit de cada PR é anterior ao último do outro. O PR #2 entrou depois do #1 e resolveu o conflito em `src/app.ts`, onde as duas features registram suas rotas.

## Decisões

### Stack

Node.js 26 executando TypeScript direto (sem build), Fastify, PostgreSQL 18 via `pg`, testes com `node:test`, tudo em Docker Compose. Um único app serve as páginas (HTML renderizado no servidor, formulários comuns) e a API. Com poucas dependências e sem etapa de build, a subida fica simples. O Postgres entrou pelas transações e travas de linha, que garantem a lotação.

### Lotação sob concorrência (R07)

Toda compra, da vitrine ou da API, passa pelo mesmo motor (`purchase` em [`src/sales.ts`](src/sales.ts)). Numa transação, ele trava a linha do evento com `SELECT ... FOR UPDATE`, confere que o evento está publicado, conta os ingressos pendentes e confirmados e só insere o ingresso pendente se ainda houver vaga. Compras do mesmo evento ficam em fila nessa trava, então contagem e inserção nunca se intercalam. As vagas são sempre calculadas a partir dos ingressos, sem contador separado que possa divergir. Os testes disparam 30 compras simultâneas, em conexões separadas, contra eventos de lotação 5 e esperam exatamente 5 ingressos em cada um: em três eventos chamando o motor direto e em dois eventos por HTTP, pela API.

### Gateway assíncrono

Na compra, o resultado e o momento da resposta são sorteados pela tabela do gateway e gravados no ingresso; o número do cartão não é guardado. A compra responde na hora com o ingresso pendente, e um timer no servidor aplica a resposta no momento gravado ([`src/gateway.ts`](src/gateway.ts)). A atualização só vale para ingresso ainda pendente (`... WHERE status = 'pending'`), então uma resposta que chega depois do cancelamento do evento não muda nada. Quando o app sobe, reagenda todo ingresso pendente, e por isso um reinício não perde respostas. Nos testes, `GATEWAY_DELAY_FACTOR` encurta os tempos; sem a variável, vale a tabela.

### Avaliação isolada

Cada feature foi avaliada por uma sessão nova do Claude Code, que não participou da implementação e começou com contexto vazio. Ela leu só o repositório (PRD, contrato e `AGENTS.md`) e executou cada item do contrato, inclusive as esperas reais do gateway. O relatório registra data, commit avaliado, ferramenta e modelo, e traz a evidência de cada item. Relatório commitado não é editado; uma reprovação geraria um relatório novo. O arquivo de estado só marca uma feature como `done` com o relatório aprovado commitado.
