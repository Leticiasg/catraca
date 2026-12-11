# F03: Vendas na vitrine (spec)

PRD: seção 4, F03. Wave W3. Consome F01 e F02. Complexidade: complexa (concorrência e processamento assíncrono).

## Visão geral

A vitrine pública lista os eventos à venda; o participante compra um ingresso com o número do cartão; a compra nasce pendente, ocupa vaga e é respondida na hora; o gateway simulado responde depois e confirma ou recusa. Aqui fica o motor de compra único, também usado pela API (F04), e a parte do cancelamento que mexe nos ingressos.

## Escopo

- Dentro: tabela `tickets`; motor de compra; gateway simulado; vitrine `/`; compra `POST /eventos/{id}/comprar`; "Meus ingressos"; validação de lotação na edição; transformação dos ingressos no cancelamento; cálculo de vagas.
- Fora: rotas da API (F04); check-in (F05, mas a coluna `checked_in_at` nasce aqui para não haver migração concorrente na W4); painel (F06).

## Decisões técnicas

| Decisão | Escolha | Alternativa descartada |
|---|---|---|
| R07 sob concorrência | transação: `SELECT ... FROM events WHERE id=$1 FOR UPDATE`; confere `status='published'`; conta ingressos `pending`+`confirmed`; se `>= capacity`, `sold_out`; senão insere o ingresso `pending`; `COMMIT`. A trava da linha do evento serializa as compras do mesmo evento | contador separado (precisa ficar sincronizado com os ingressos); transação serializável (exige repetição) |
| Vagas | sempre calculadas: `capacity - count(pending, confirmed)`, ou 0 se cancelado | coluna de cache: pode divergir |
| Gateway | ao comprar, o resultado e o momento da resposta são sorteados pela tabela e gravados no ingresso (`gateway_outcome`, `gateway_due_at`); um `setTimeout` no servidor aplica o resultado no momento; na subida do app, todo ingresso `pending` é reagendado pelo `gateway_due_at` | fila externa: mais um serviço; guardar o cartão: desnecessário e sensível |
| Tempos | `0001`/`0002`/outros: 2 a 4,5 s; `0003`/`0004`: 30 a 40 s; multiplicados por `GATEWAY_DELAY_FACTOR` (padrão 1, só os testes mudam) | 2 a 5 s exatos: confirmação no limite dos 5 s do critério |
| Resposta tardia | `UPDATE tickets SET status=$2 WHERE id=$1 AND status='pending'` | update incondicional: desfaria o cancelamento |
| Cancelamento | dentro de `cancelEvent` (F02), na mesma transação: `confirmed → refunded`, `pending → cancelled` | varredura periódica: atraso e mais código |
| Preço | `price_cents` do evento copiado para o ingresso na compra | ler o preço atual na receita: quebra R03 |
| Código | 8 caracteres de `A-Z0-9`, aleatórios, `UNIQUE`; repete em caso de colisão | sequencial: adivinhável |
| Cartão | só a validação (16 dígitos); o número não é gravado | |

## Modelo de dados

```sql
CREATE TABLE IF NOT EXISTS tickets (
  id              text PRIMARY KEY,               -- tkt_ + aleatório
  event_id        text NOT NULL REFERENCES events(id),
  code            text NOT NULL UNIQUE,
  status          text NOT NULL CHECK (status IN ('pending','confirmed','declined','cancelled','refunded')),
  price_cents     integer NOT NULL,
  buyer_user_id   text REFERENCES users(id),      -- null nas compras pela API
  buyer_email     text NOT NULL,
  gateway_outcome text NOT NULL CHECK (gateway_outcome IN ('approved','declined')),
  gateway_due_at  timestamptz NOT NULL,
  checked_in_at   timestamptz,                    -- preenchido pela F05
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tickets_event_status ON tickets (event_id, status);
```

## Interfaces

- `purchase({ eventId, buyerEmail, buyerUserId, cardNumber })` → `{ ok: true, ticket }` ou `{ ok: false, error: 'invalid_card' | 'event_not_available' | 'sold_out' }`. Checa o cartão antes de abrir a transação.
- `availableSeats(eventId)`; `scheduleGateway(ticket)`; `rescheduleAllPending()` chamado no `main.ts`.

## Rotas

| Método e caminho | Comportamento |
|---|---|
| `GET /` | vitrine: eventos `published`, com nome, data, local, preço e vagas; com vaga, formulário `cardNumber` (só para participante logado; visitante vê link para entrar); sem vaga, `Ingressos esgotados` no lugar do formulário |
| `POST /eventos/{id}/comprar` | visitante → `303 /entrar`; organizador → `404`; cartão inválido → `422` `Cartão precisa ter 16 dígitos`; evento indisponível → `404`; sem vaga → `409` com `Ingressos esgotados`; ok → `303` para `/meus-ingressos` |
| `GET /meus-ingressos` | participante logado: tabela com evento, status (rótulo: pendente, confirmado, recusado, cancelado, estornado) e código; visitante → `303 /entrar` |

Na edição do evento (F02), um validador registrado recusa lotação menor que as vagas ocupadas com `422` `Lotação menor que as vagas ocupadas`, conferindo com o evento travado (`FOR UPDATE`).

## Pontos de integração

- Consome de F01: `currentUser`, `layout`. De F02: `events`, `cancelEvent`, `editValidators`.
- Provê para F04: `purchase`, `availableSeats`, a tabela `tickets`. Para F05: `tickets.code`, `status`, `checked_in_at`. Para F06: `tickets.status`, `price_cents`, `checked_in_at`, `availableSeats`.

## Testes automatizados

- Concorrência: evento de lotação 5, 30 chamadas simultâneas a `purchase` com conexões separadas → exatamente 5 `ok`, 25 `sold_out`, 5 ingressos no banco; repetido em 3 eventos novos.
- Gateway com `GATEWAY_DELAY_FACTOR` pequeno: `0001` confirma, `0002` recusa e libera a vaga.
- Resposta tardia: ingresso `0003` pendente, evento cancelado → `cancelled`; depois do tempo do gateway continua `cancelled`. Confirmado no cancelamento → `refunded`.
- Preço: compra, muda o preço, compra de novo → ingressos com preços diferentes.
- Lotação: com 2 ocupadas, editar para 1 → `422`; para 3 → ok.
- Cartão com 15 dígitos → `invalid_card`, nenhum ingresso criado.

## Suposições

- Um processo de app só; o reagendamento na subida cobre reinícios.
- O participante vê só os próprios ingressos (`buyer_user_id`).
