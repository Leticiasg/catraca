# F04: API de parceiros (contrato)

## Pré-requisitos

- `./scripts/up.sh` em modo padrão; `API=http://localhost:3000`; `KEY=catraca-parceiro-teste`.
- Cookie de A (`a.txt`) para criar, publicar, editar e cancelar eventos pelas rotas da F02.
- Participante novo (`n.txt`) para comprar na vitrine.

## Gates

- G1: `./scripts/gates.sh` → `Gates: OK`, com os testes da F04.

## Itens

| ID | Dado / Quando / Então | Como verificar |
|---|---|---|
| F04-I1 | Nas três rotas, sem cabeçalho e com `X-Api-Key: errada` → `401` e corpo `{"error":"unauthorized"}` | 6 `curl -s -w ' %{http_code}'` |
| F04-I2 | Dado E1 rascunho (lotação 2, R$ 100,00), `GET /api/partner/events` não o lista; depois de publicado, lista com `availableSeats` 2, `priceCents` 10000 e os campos `id`, `name`, `startsAt` | `curl -s -H "X-Api-Key: $KEY" $API/api/partner/events` antes e depois |
| F04-I3 | Compra válida em E1 → `202` com `ticketId`, `code` (8 caracteres) e `status` `pending` | `curl -s -w ' %{http_code}' -X POST -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d '{"buyerEmail":"t2@example.com","cardNumber":"4000000000000004"}' $API/api/partner/events/$E1/purchases` |
| F04-I4 | `"cardNumber":"123"`, `buyerEmail` faltando, e-mail `abc` e corpo `{` → `422 invalid_request`; evento inexistente e rascunho → `404 event_not_available`; com corpo inválido **e** evento inexistente → `422` (ordem) | `curl` para cada caso |
| F04-I5 | Dado E1 de lotação 2 com uma compra na vitrine (F03) e uma pela API, `availableSeats` é 0, a vitrine mostra `Ingressos esgotados` e uma compra pela API → `409 {"error":"sold_out"}` | `curl` da listagem, `curl $API/ \| grep`, `curl` da compra |
| F04-I6 | Ticket comprado com `0004`: `pending` antes de 30 s; passados 45 s, `declined`, e `availableSeats` do evento volta a 1; ticket com `0001` está `confirmed` em até 5 s | `GET /api/partner/tickets/$T` com `sleep` |
| F04-I7 | `GET /api/partner/tickets/$T` tem exatamente `ticketId`, `code`, `eventId`, `status`, `checkedIn` (false); id `tkt_inexistente` → `404 {"error":"ticket_not_found"}` | `curl` + conferência das chaves |
| F04-I8 | Dado E3 publicado com ticket `0003` (T5) e ticket `0001` já confirmado (T6), quando A cancela E3 antes de 30 s de T5, então E3 sai de `GET events`, a compra em E3 → `404 event_not_available`, em até 10 s T6 está `refunded` e T5 `cancelled`; passados 45 s de T5, continua `cancelled` | `curl` de cancelar (F02), listagem, compra, `GET tickets` com `sleep` |
| F04-I9 | Rajada de 30 compras simultâneas em E4 novo (lotação 5) → `5 202` e `25 409`; repetir em E5 novo com o mesmo resultado | comando `seq 30 \| xargs -P 30 ... \| sort \| uniq -c` do brief |
| F04-I10 | Testes automatizados da F04 passam | G1 |

## Mapeamento dos critérios do PRD

| Critério | Itens |
|---|---|
| F04-C1 | F04-I1, F04-I10 |
| F04-C2 | F04-I2 |
| F04-C3 | F04-I3 |
| F04-C4 | F04-I4, F04-I5, F04-I10 |
| F04-C5 | F04-I9, F04-I10 |
| F04-C6 | F04-I7 |
| X06 (D4: F04 → F02) | F04-I2, F04-I8 |
| X07 (D5: F04 → F03) | F04-I5 |
| X08 (D5: F04 → F03) | F04-I6, F04-I8 |
