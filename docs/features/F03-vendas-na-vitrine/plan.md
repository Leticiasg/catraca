# F03: Vendas na vitrine (plano)

1. `tickets` e índice no `db/schema.sql`; `GATEWAY_DELAY_FACTOR` documentado no `AGENTS.md` (sem valor no `compose.yaml`).
2. `src/sales.ts`: validação de cartão, geração de código, `purchase` com transação e `FOR UPDATE`, `availableSeats`.
3. `src/gateway.ts`: sorteio de resultado e tempo, `scheduleGateway`, aplicação condicional, `rescheduleAllPending` no `main.ts`.
4. Estender `cancelEvent` (F02) com a transformação dos ingressos; registrar o validador de lotação em `editValidators`.
5. Rotas: vitrine em `GET /` (substitui a página mínima da F01), `POST /eventos/{id}/comprar`, `GET /meus-ingressos`.
6. Testes em `tests/sales.test.ts` (incluindo concorrência e resposta tardia).
7. Gates, subida e itens do contrato em modo padrão (sem `GATEWAY_DELAY_FACTOR`).
8. `docs/estado.json` → `implemented`.
