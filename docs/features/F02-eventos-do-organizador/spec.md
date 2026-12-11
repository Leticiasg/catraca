# F02: Eventos do organizador (spec)

PRD: seção 4, F02. Wave W2. Consome F01. Complexidade: média.

## Visão geral

Organizador cria, edita, publica e cancela os próprios eventos, cada um com uma página de gestão de endereço próprio. Outro organizador, participante ou visitante não vê nada de um evento alheio.

## Escopo

- Dentro: tabela `events`; lista `/organizador/eventos`; criar; página de gestão `/organizador/eventos/{id}` com edição, publicar e cancelar; validações de R01; bloqueio de edição e republicação após cancelar; ponto de composição da página de gestão.
- Fora (outras features): ingressos, vitrine e o efeito do cancelamento nos ingressos (F03); a regra "lotação ≥ vagas ocupadas" (F03 acrescenta na edição); check-in (F05); painel (F06); API (F04).

## Decisões técnicas

| Decisão | Escolha | Alternativa descartada |
|---|---|---|
| Status | coluna `status` (`draft`, `published`, `cancelled`) | colunas booleanas separadas: estados inválidos possíveis |
| Preço | `price_cents` inteiro; formulário aceita `100`, `100,00` ou `100.00` | float: erro de arredondamento |
| Data | `starts_at timestamptz`; formulário `datetime-local` interpretado no fuso `America/Sao_Paulo` (variável `TZ` no container) | sem fuso: hora errada na tela |
| Isolamento | toda consulta da área filtra `organizer_id = usuário`; evento não encontrado ou alheio → `404` com página genérica (sem nome nem números) | `403`: confirmaria que o evento existe |
| Composição da página de gestão | `src/management.ts` com uma lista de blocos `(evento, request) => Promise<string>`; F03, F05 e F06 registram os seus sem editar a rota da F02 | cada feature editar a mesma rota: conflito certo na wave paralela |
| Cancelar | função `cancelEvent(client, eventId)` numa transação com `SELECT ... FOR UPDATE` na linha do evento; só sai de `published` | update solto: corrida com compras |

## Modelo de dados

```sql
CREATE TABLE IF NOT EXISTS events (
  id           text PRIMARY KEY,               -- evt_ + aleatório
  organizer_id text NOT NULL REFERENCES users(id),
  name         text NOT NULL,
  starts_at    timestamptz NOT NULL,
  venue        text NOT NULL,
  capacity     integer NOT NULL CHECK (capacity >= 1),
  price_cents  integer NOT NULL CHECK (price_cents > 0),
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','cancelled')),
  created_at   timestamptz NOT NULL DEFAULT now()
);
```

## Rotas (todas sob a guarda de organizador da F01)

| Método e caminho | Comportamento |
|---|---|
| `GET /organizador/eventos` | lista dos eventos do organizador (nome, data, status, link da gestão) e formulário de novo evento |
| `POST /organizador/eventos` | campos `name`, `startsAt`, `venue`, `capacity`, `price`; válido → cria rascunho, `303` para a gestão; inválido → `422` |
| `GET /organizador/eventos/{id}` | página de gestão: dados, formulário de edição (se não cancelado), botão publicar (se rascunho), botão cancelar (se publicado) e os blocos registrados |
| `POST /organizador/eventos/{id}` | edita os mesmos campos; `422` se inválido; `409` com `Evento cancelado não pode ser editado` se cancelado |
| `POST /organizador/eventos/{id}/publicar` | rascunho → publicado; `409` se cancelado |
| `POST /organizador/eventos/{id}/cancelar` | publicado → cancelado; `409` se não estiver publicado |

Mensagens (`422`): `Data de início precisa estar no futuro`, `Lotação precisa ser um inteiro maior ou igual a 1`, `Preço precisa ser maior que zero`, `Preencha todos os campos`. Todas as respostas de sucesso de formulário são `303` para a gestão.

## Pontos de integração (provê)

- `events` e o status; `getOwnEvent(userId, eventId)` (null se não for do usuário).
- `cancelEvent(client, eventId)`: a F03 acrescenta a transformação dos ingressos dentro da mesma transação.
- Validação de edição extensível: `editValidators` em `src/events.ts`, onde a F03 registra a checagem de lotação.
- `registerManagementBlock(fn)` em `src/management.ts`.

## Testes automatizados

- Criação válida nasce `draft`; data passada, lotação 0 e preço 0 dão `422`.
- Editar com data passada dá `422`.
- Publicar e cancelar mudam o status; cancelado não edita (`409`) nem republica (`409`).
- Organizador B recebe `404` na gestão e nas ações do evento de A; a lista de B não traz o evento de A.

## Suposições

- Datas usadas pelo avaliador têm pelo menos um dia de folga; o fuso fixo basta.
- Rascunho não tem cancelar nem excluir (fora de escopo no PRD).
