# F04: API de parceiros (spec)

PRD: seção 4, F04 e 4.1. Wave W4 (em paralelo com F05). Consome F02 e F03. Complexidade: simples.

## Visão geral

Três rotas JSON com contrato fixo para sistemas parceiros: listar eventos à venda, comprar um ingresso e consultar um ingresso. Toda compra passa pelo mesmo motor da vitrine (F03).

## Escopo

- Dentro: as três rotas, autenticação por `X-Api-Key`, validação do corpo e a ordem dos erros.
- Fora: qualquer regra de vaga, gateway ou cancelamento (F03 e F02 já fazem); check-in (F05).

## Decisões técnicas

| Decisão | Escolha | Alternativa descartada |
|---|---|---|
| Chave | variável `PARTNER_API_KEY` no serviço `app` do `compose.yaml`, com valor de teste `catraca-parceiro-teste`; comparação com `timingSafeEqual` | chave no banco: sem necessidade de várias chaves |
| Ordem dos erros | hook `onRequest` no prefixo `/api/partner` checa a chave **antes** de ler o corpo (`401` primeiro); depois validação do corpo (`422`); depois o motor (`404`, `409`) | validar corpo antes: inverteria a ordem do contrato |
| Corpo inválido | JSON mal formado, corpo vazio, campo faltando, e-mail mal formado ou cartão sem 16 dígitos → `422 {"error":"invalid_request"}`; o erro padrão de parse do Fastify (`400`) é trocado por esse | aceitar o `400` padrão: quebra o contrato |
| `startsAt` | ISO 8601 (`toISOString()`) | |
| Rotas desconhecidas sob o prefixo | `404` padrão | |

## Rotas

| Rota | Resposta |
|---|---|
| `GET /api/partner/events` | `200` lista de `{ id, name, startsAt, priceCents, availableSeats }` dos eventos `published` |
| `POST /api/partner/events/{eventId}/purchases` | `202 { ticketId, code, status: "pending" }`; erros `422 invalid_request`, `404 event_not_available`, `409 sold_out` |
| `GET /api/partner/tickets/{ticketId}` | `200 { ticketId, code, eventId, status, checkedIn }` (`checkedIn = checked_in_at is not null`); `404 ticket_not_found` |

Sem chave ou chave errada, em qualquer rota: `401 {"error":"unauthorized"}`.

## Pontos de integração

- Consome de F03: `purchase` (com `buyerUserId = null`), `availableSeats`, `tickets`. De F02: `events.status`.
- Não altera arquivos da F05; só registra as próprias rotas em `src/app.ts`.

## Testes automatizados

- `401` nas três rotas sem chave e com chave errada.
- `422` para cada forma de corpo inválido, inclusive JSON mal formado.
- `404 event_not_available` para inexistente, rascunho e cancelado; `409 sold_out` com evento lotado.
- Formato exato dos campos de `GET events` e `GET tickets`.
- 30 compras HTTP simultâneas em evento de lotação 5 → 5 × `202` e 25 × `409`, em 2 eventos novos.
