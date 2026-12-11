# F06: Painel (spec)

PRD: seção 4, F06. Wave W5. Consome F02, F03, F04 e F05. Complexidade: simples.

## Visão geral

Bloco na página de gestão com seis números do evento, contando vendas da vitrine e da API. Os números saem de uma consulta direta aos ingressos, sem cache, para sempre baterem com o estado real.

## Escopo

- Dentro: consulta de agregados e o bloco "Painel" registrado na página de gestão.
- Fora: qualquer escrita; regras de venda, check-in e cancelamento (F02 a F05).

## Decisões técnicas

| Decisão | Escolha | Alternativa descartada |
|---|---|---|
| Cálculo | uma consulta: `count(*) filter (where status='confirmed')`, `... 'pending'`, `... status='confirmed' and checked_in_at is not null`, `... 'refunded'` e `coalesce(sum(price_cents) filter (where status='confirmed'), 0)`; vagas por `availableSeats` (F03) | contadores gravados: podem divergir dos ingressos |
| Receita | soma de `tickets.price_cents` (preço pago), formatada `R$ 350,00` | preço atual × quantidade: quebra R03 |
| Formato na página | uma linha por número, `Rótulo: valor` (`Confirmados: 3`, `Receita: R$ 350,00`) | |
| Acesso | só aparece na gestão, que já responde `404` para quem não é o dono (F02) | |

## Pontos de integração

- Consome de F02: `registerManagementBlock`, `getOwnEvent`, status. De F03: `tickets.status`, `price_cents`, `availableSeats`. De F04: os ingressos da API, que estão na mesma tabela (`buyer_user_id` nulo). De F05: `checked_in_at`.

## Testes automatizados

- Agregados com ingressos em todos os status e preços diferentes: números e receita conferidos.
- Ingresso com check-in conta em Confirmados e em Check-ins.
- Estornado não entra na receita e aparece em Estornados.
- Evento cancelado: Vagas disponíveis 0.
- Ingresso criado sem `buyer_user_id` (API) entra nos números.
