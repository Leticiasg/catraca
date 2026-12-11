# F02: Eventos do organizador (plano)

1. `events` no `db/schema.sql`; `TZ=America/Sao_Paulo` no serviço `app` do `compose.yaml`.
2. `src/events.ts`: parse e validação dos campos, `createEvent`, `updateEvent` (com `editValidators`), `publishEvent`, `cancelEvent` em transação com `FOR UPDATE`, `getOwnEvent`, `listOwnEvents`.
3. `src/management.ts`: `registerManagementBlock` e a renderização dos blocos.
4. Rotas da seção Rotas, substituindo o placeholder de `/organizador/eventos` da F01.
5. Testes em `tests/events.test.ts`.
6. Gates, subida e itens do contrato com `curl`.
7. `docs/estado.json` → `implemented`.
