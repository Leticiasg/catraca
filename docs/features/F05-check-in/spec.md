# F05: Check-in (spec)

PRD: seção 4, F05. Wave W4 (em paralelo com F04). Consome F02 e F03. Complexidade: simples.

## Visão geral

Na página de gestão do evento, o organizador digita o código de um ingresso e vê uma de cinco mensagens, definida pela primeira situação verdadeira da lista do PRD. Ingresso liberado fica marcado com check-in.

## Escopo

- Dentro: bloco de check-in na página de gestão (registrado via `registerManagementBlock`), rota de check-in, marcação `checked_in_at`.
- Fora: painel e contagem de check-ins (F06); API (F04). A coluna `checked_in_at` já existe (F03).

## Decisões técnicas

| Decisão | Escolha | Alternativa descartada |
|---|---|---|
| Ordem das regras | função pura `checkinMessage(evento, ingresso)` que testa, na ordem: ingresso nulo ou de outro evento → `Ingresso inválido para este evento`; evento cancelado → `Evento cancelado`; status ≠ `confirmed` → `Ingresso não confirmado`; `checked_in_at` preenchido → `Ingresso já utilizado`; senão → `Entrada liberada` | ifs espalhados na rota: ordem fácil de quebrar |
| Corrida de dois check-ins do mesmo código | marcação com `UPDATE tickets SET checked_in_at = now() WHERE id=$1 AND checked_in_at IS NULL AND status='confirmed'`; se nenhuma linha mudar, a mensagem é recalculada | ler e depois gravar: dois "Entrada liberada" |
| Busca do código | por `code` exato, depois de `trim` e maiúsculas | |
| Evento cancelado | o bloco mostra `Evento cancelado` no lugar do campo; a rota continua aplicando a lista completa | |
| Resposta | `POST` devolve `200` com a página de gestão e a mensagem no bloco de check-in | redirect com mensagem em query: mais estado |

## Rotas (sob a guarda de organizador; evento de outro organizador → `404`, como na F02)

| Rota | Comportamento |
|---|---|
| `POST /organizador/eventos/{id}/checkin` | campo `code`; aplica a lista e mostra a mensagem |

## Pontos de integração

- Consome de F02: `getOwnEvent`, status, `registerManagementBlock`. De F03: `tickets` (`code`, `event_id`, `status`, `checked_in_at`).
- Provê para F06: `checked_in_at` preenchido.
- Não altera arquivos da F04; só registra a própria rota e o bloco.

## Testes automatizados

- `checkinMessage` cobre as cinco mensagens e a precedência (ex.: código de outro evento cancelado → inválido; código pendente em evento cancelado → `Evento cancelado`).
- Rota: confirmado → liberada e depois já utilizado; B → `404`.
- Dois check-ins simultâneos do mesmo código → só um `Entrada liberada`.
