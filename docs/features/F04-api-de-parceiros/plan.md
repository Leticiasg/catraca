# F04: API de parceiros (plano)

1. `PARTNER_API_KEY` no `compose.yaml` e no `compose.gates.yaml`; chave documentada no `AGENTS.md`.
2. `src/partner-api.ts`: plugin com prefixo `/api/partner`, hook de chave, tratador de erro de parse para `422`, as três rotas.
3. Registrar o plugin em `src/app.ts`.
4. Testes em `tests/partner-api.test.ts`.
5. Gates, subida e itens do contrato (`curl` e a rajada).
6. `docs/estado.json` → `implemented`.
