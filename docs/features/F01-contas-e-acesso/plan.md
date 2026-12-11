# F01: Contas e acesso (plano)

1. Conferir no context7 as versões de `@fastify/formbody` e `@fastify/cookie` e registrá-los em `src/app.ts`.
2. Adicionar `sessions` ao `db/schema.sql`.
3. Criar `src/html.ts` (`layout`, `esc`) e `src/auth.ts` (hash/verificação de senha, sessão, `currentUser`, `requireOrganizer`).
4. Rotas `/cadastro`, `/entrar`, `/sair` e `/` mínima; placeholder `GET /organizador/eventos`.
5. Testes em `tests/auth.test.ts` (seção Testes da spec).
6. `./scripts/gates.sh` e `./scripts/up.sh`; rodar os itens do contrato com `curl`.
7. Atualizar `docs/estado.json` para `implemented`.
