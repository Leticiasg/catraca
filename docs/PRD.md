# PRD: Catraca

## 1. Visão

A Catraca vende ingressos para eventos pequenos: shows em bar, workshops, meetups. O organizador cria e opera os próprios eventos. O participante compra pela vitrine. Parceiros externos vendem pela API. Todas as vendas passam por um gateway de pagamento simulado e respeitam a lotação, inclusive sob compras simultâneas.

O risco principal deste produto é a integração: cada parte pode funcionar sozinha e falhar quando se encontra com as outras. Exemplos são evento cancelado que ainda deixa entrar, estorno somado como receita e lotação estourada num pico de vendas. Por isso cada dependência entre features tem critério próprio (seção 7).

## 2. Usuários

| Usuário | Como entra | O que faz |
|---|---|---|
| Visitante | sem login | vê a vitrine |
| Participante | cria a própria conta (nome, e-mail, senha) | entra, sai, compra ingressos, vê os próprios ingressos |
| Organizador | conta criada pela seed | cria e opera os próprios eventos |
| Parceiro | chave no cabeçalho `X-Api-Key` | lista eventos, compra e consulta ingressos pela API |

## 3. Conceitos e definições

**Status do evento:** rascunho → publicado → cancelado. Todo evento nasce rascunho (R02). Só evento publicado pode ser cancelado, e o cancelamento é irreversível (R11).

**Status do ingresso** (rótulo na interface / valor na API):

| Rótulo | Valor | Quando |
|---|---|---|
| pendente | `pending` | compra criada, aguardando o gateway |
| confirmado | `confirmed` | o gateway aprovou |
| recusado | `declined` | o gateway recusou |
| cancelado | `cancelled` | estava pendente quando o evento foi cancelado |
| estornado | `refunded` | estava confirmado quando o evento foi cancelado |

O check-in não é um status. É uma informação à parte (`checkedIn` na API).

**Vagas ocupadas:** ingressos pendentes + confirmados. **Vagas disponíveis:** lotação − ocupadas; zero em evento cancelado (R05).

**Gateway simulado** (modo padrão), pelo final do cartão de 16 dígitos:

| Final | Resposta | Tempo |
|---|---|---|
| `0001` | aprovado | 2 a 5 s |
| `0002` | recusado | 2 a 5 s |
| `0003` | aprovado | 30 a 40 s |
| `0004` | recusado | 30 a 40 s |
| outro | recusado | 2 a 5 s |

Cartão fora de 16 dígitos é rejeitado antes de criar o ingresso. Como a confirmação precisa ser vista em até 5 s, as respostas rápidas são sorteadas entre 2 e 4,5 s, o que fica dentro da tabela. O atraso pode ser reduzido por variável de ambiente nos testes. Sem a variável, vale a tabela.

## 4. Features

### F01: Contas e acesso

- **Escopo:** cadastro de participante (nome, e-mail, senha); entrar e sair, para participante e organizador; sessão com o papel do usuário; bloqueio da área de organizador para quem não é organizador.
- **Provê:** sessão autenticada com `id` e papel (`participant` ou `organizer`); guarda da área de organizador (`/organizador/...`); páginas de entrar, sair e cadastro.
- **Consome:** as contas da seed (harness).
- **Erros esperados:** e-mail já cadastrado; e-mail mal formado; campos vazios; credenciais inválidas.

### F02: Eventos do organizador

- **Escopo:** criar e editar evento (nome, data e hora de início, local, lotação inteira ≥ 1, preço em reais > 0, início no futuro); publicar; cancelar evento publicado; lista dos próprios eventos; página de gestão com endereço próprio por evento; isolamento entre organizadores.
- **Provê:** eventos com status (rascunho, publicado, cancelado) e preço vigente; a ação de cancelar (muda o status); a página de gestão `/organizador/eventos/{id}`, onde F03, F05 e F06 colocam os seus blocos; a regra de acesso "só o dono vê a página do evento" (outro usuário recebe 404).
- **Consome:** F01 (sessão e papel).
- **Erros esperados:** data no passado; lotação < 1 ou não inteira; preço ≤ 0; editar ou republicar evento cancelado.

### F03: Vendas na vitrine

- **Escopo:** vitrine pública com os eventos publicados e não cancelados; compra de um ingresso pelo participante; motor de compra único (usado também pela API), com a lotação garantida no banco sob concorrência; gateway simulado assíncrono; preço do evento gravado no ingresso no momento da compra; código único por ingresso; "Meus ingressos"; efeito do cancelamento nos ingressos; validação de lotação contra vagas ocupadas na edição do evento.
- **Provê:** o motor de compra (cria ingresso pendente ou responde esgotado); a tabela de ingressos (status, código, evento, preço pago, comprador, check-in); o processamento da resposta do gateway (só altera ingresso pendente); a transformação dos ingressos ao cancelar o evento; o cálculo de vagas disponíveis.
- **Consome:** F01 (sessão do participante); F02 (eventos, status, preço vigente, ação de cancelar, edição de lotação).
- **Erros esperados:** cartão sem 16 dígitos; evento sem vaga (`Ingressos esgotados`); evento indisponível.

### F04: API de parceiros

- **Escopo:** as três rotas do contrato fixo (seção 4.1), autenticadas por chave.
- **Provê:** `GET /api/partner/events`, `POST /api/partner/events/{eventId}/purchases`, `GET /api/partner/tickets/{ticketId}`.
- **Consome:** F02 (eventos e status); F03 (motor de compra, ingressos, vagas disponíveis).

### F05: Check-in

- **Escopo:** campo de check-in na página de gestão do evento. O organizador informa um código, e a primeira situação verdadeira da lista define a mensagem: 1. `Ingresso inválido para este evento` (código não existe ou é de outro evento); 2. `Evento cancelado`; 3. `Ingresso não confirmado`; 4. `Ingresso já utilizado`; 5. `Entrada liberada`. Em evento cancelado, a mensagem `Evento cancelado` aparece no lugar do campo.
- **Provê:** a marcação de check-in no ingresso.
- **Consome:** F02 (página de gestão, status do evento, isolamento); F03 (ingressos, códigos, status).

### F06: Painel

- **Escopo:** painel na página de gestão com: Confirmados (inclui os que fizeram check-in), Pendentes, Check-ins (confirmados com check-in), Vagas disponíveis (R05), Receita (soma do preço pago pelos confirmados) e Estornados. Conta vendas da vitrine e da API.
- **Provê:** os números do painel.
- **Consome:** F02 (página de gestão, isolamento); F03 (ingressos, preço pago, vagas); F04 (vendas pela API); F05 (check-ins).

### 4.1 Contrato fixo da API de parceiros

Toda rota exige `X-Api-Key` com a chave documentada no README. Sem a chave, ou com chave inválida: `401 {"error":"unauthorized"}`. IDs são strings (`evt_...`, `tkt_...`).

- `GET /api/partner/events` → `200`, lista dos eventos publicados e não cancelados: `[{ "id", "name", "startsAt", "priceCents", "availableSeats" }]`.
- `POST /api/partner/events/{eventId}/purchases` com `{ "buyerEmail", "cardNumber" }` → `202 { "ticketId", "code", "status": "pending" }`. Erros, nesta ordem, depois da chave: corpo inválido (campo faltando, e-mail mal formado, cartão sem 16 dígitos) → `422 {"error":"invalid_request"}`; evento inexistente, em rascunho ou cancelado → `404 {"error":"event_not_available"}`; sem vaga → `409 {"error":"sold_out"}`.
- `GET /api/partner/tickets/{ticketId}` → `200 { "ticketId", "code", "eventId", "status", "checkedIn" }`; inexistente → `404 {"error":"ticket_not_found"}`.

Compras pela API não ficam ligadas a contas de participante, mas valem para lotação, painel, check-in e cancelamento como as da vitrine.

## 5. Grafo de dependências

A seta vai de quem consome para quem provê.

```mermaid
graph LR
  F02 --> F01
  F03 --> F01
  F03 --> F02
  F04 --> F02
  F04 --> F03
  F05 --> F02
  F05 --> F03
  F06 --> F02
  F06 --> F03
  F06 --> F04
  F06 --> F05
```

| Dependência | O que passa |
|---|---|
| D1: F02 → F01 | sessão e papel de organizador |
| D2: F03 → F01 | sessão do participante |
| D3: F03 → F02 | eventos, status, preço vigente, cancelar, editar lotação |
| D4: F04 → F02 | status do evento |
| D5: F04 → F03 | motor de compra, ingressos, vagas |
| D6: F05 → F02 | página de gestão, status cancelado, isolamento |
| D7: F05 → F03 | ingressos, códigos, status |
| D8: F06 → F02 | página de gestão, isolamento |
| D9: F06 → F03 | ingressos, preço pago, vagas |
| D10: F06 → F04 | vendas pela API |
| D11: F06 → F05 | check-ins |

## 6. Waves

| Wave | Features | Pode começar quando |
|---|---|---|
| W1 | F01 | harness pronto |
| W2 | F02 | F01 concluída |
| W3 | F03 | F02 concluída |
| W4 | **F04 e F05, em paralelo** | F03 concluída |
| W5 | F06 | F04 e F05 concluídas |

F04 e F05 não consomem nada uma da outra: as duas leem os ingressos da F03. A W4 é implementada em paralelo, cada feature na sua branch (`f04-api-parceiros`, `f05-checkin`), integradas à `main` por PR.

## 7. Critérios de aceite

Cada critério tem ID, cita as regras do brief que cobre e é verificável por comando ou efeito observável.

### 7.1 Por feature

**F01: Contas e acesso**
- **F01-C1** Visitante cria conta de participante com nome, e-mail e senha e entra com ela; sai e volta a ser visitante.
- **F01-C2** Cadastro com e-mail já usado, e-mail mal formado ou campo vazio é recusado com mensagem; entrar com senha errada é recusado.
- **F01-C3** Organizadora A, Organizador B e Participante da seed entram com as credenciais documentadas.
- **F01-C4** Visitante e participante que acessam qualquer endereço da área de organizador não veem a área (são mandados para entrar ou recebem 404) (R13).

**F02: Eventos do organizador**
- **F02-C1** Organizador cria evento com nome, data e hora, local, lotação e preço; ele nasce rascunho (R01, R02).
- **F02-C2** Criar ou editar com data de início no passado é rejeitado; lotação < 1 ou não inteira e preço ≤ 0 são rejeitados (R01).
- **F02-C3** Cada evento tem página de gestão em endereço próprio, onde o organizador edita, publica e cancela (R04).
- **F02-C4** Organizador cancela evento publicado; depois disso a página de gestão não permite editar nem republicar, e tentativas diretas são recusadas (R11).
- **F02-C5** A lista da área de organizador mostra só os eventos do organizador logado; o endereço da página de gestão de um evento de outro organizador responde 404, sem nome, números nem ingressos (R13).
- **F02-C6** Mudar o preço de um evento publicado é aceito e passa a ser o preço vigente (R03).

**F03: Vendas na vitrine**
- **F03-C1** A vitrine (sem login) mostra os eventos publicados e não cancelados, e não mostra rascunhos nem cancelados (R02).
- **F03-C2** Participante compra um ingresso com cartão final `0001`: o ingresso nasce pendente, a resposta não espera o gateway, e em até 5 s (recarregando) fica confirmado (R06, R08).
- **F03-C3** "Meus ingressos" mostra evento, status e código de cada ingresso do participante; os códigos são únicos (R09).
- **F03-C4** Ingresso pendente ocupa vaga; recusa do gateway (final `0002`, ou `0004` após 30–40 s) deixa o ingresso recusado e libera a vaga (R05, R08).
- **F03-C5** Sem vaga disponível, a vitrine mostra `Ingressos esgotados` no lugar da compra, e uma tentativa de compra recebe a mesma mensagem (R07).
- **F03-C6** Em teste automatizado, compras simultâneas num evento de lotação 5 criam exatamente 5 ingressos, em rodadas repetidas; as vagas ocupadas nunca passam da lotação (R05, R07).
- **F03-C7** Cartão sem 16 dígitos é rejeitado antes de criar o ingresso (gateway).
- **F03-C8** O ingresso grava o preço vigente no momento da compra; mudar o preço depois não altera ingressos já comprados (R03).

**F04: API de parceiros**
- **F04-C1** Nas três rotas, sem `X-Api-Key` ou com chave errada: `401 {"error":"unauthorized"}`.
- **F04-C2** `GET /api/partner/events` lista só publicados e não cancelados, com `id`, `name`, `startsAt`, `priceCents` e `availableSeats` (R02, R05).
- **F04-C3** Compra válida responde `202` com `ticketId`, `code` e `status: "pending"` (R06).
- **F04-C4** Erros da compra na ordem: `422 invalid_request` (campo faltando, e-mail mal formado, `"cardNumber":"123"`), depois `404 event_not_available` (inexistente, rascunho ou cancelado), depois `409 sold_out` (R07).
- **F04-C5** 30 compras simultâneas pela API num evento novo de lotação 5 dão exatamente 5 × `202` e 25 × `409`, em duas rodadas com eventos novos (R07).
- **F04-C6** `GET /api/partner/tickets/{id}` devolve `ticketId`, `code`, `eventId`, `status` e `checkedIn`; id inexistente: `404 ticket_not_found`.

**F05: Check-in**
- **F05-C1** Código confirmado sem check-in: `Entrada liberada`; o mesmo código de novo: `Ingresso já utilizado` (R10).
- **F05-C2** Código pendente ou recusado: `Ingresso não confirmado` (R10).
- **F05-C3** Código inexistente (ex.: `ZZZZZZZZ`) ou de outro evento: `Ingresso inválido para este evento` (R10).
- **F05-C4** Só o dono do evento usa o check-in daquele evento (R13).

**F06: Painel**
- **F06-C1** O painel mostra Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita (em reais) e Estornados, com as definições da seção 4 (R12).
- **F06-C2** Receita soma o preço pago por ingresso confirmado: com 2 ingressos a R$ 100,00 e 1 a R$ 150,00, mostra R$ 350,00 (R03, R12).
- **F06-C3** Só o dono do evento vê o painel (R13).

### 7.2 Cross-feature (pelo menos um por dependência)

- **X01 (D1: F02 → F01)** Organizador da seed entra (F01) e cria evento na área de organizador (F02); participante logado (F01) que abre a área recebe bloqueio (R13).
- **X02 (D2: F03 → F01)** Participante criado no cadastro (F01) compra na vitrine (F03), e o ingresso aparece em "Meus ingressos" só dessa conta; visitante que tenta comprar é levado a entrar (R06, R09).
- **X03 (D3: F03 → F02)** Evento criado como rascunho (F02) não aparece na vitrine (F03); depois de publicado (F02), aparece e aceita compra (R02).
- **X04 (D3: F03 → F02)** Com ingressos pendentes e confirmados no evento (F03), reduzir a lotação abaixo das vagas ocupadas na edição (F02) é rejeitado, e aumentar é aceito (R03, R05).
- **X05 (D3: F03 → F02)** Cancelar o evento (F02) tira o evento da vitrine e impede compra; em até 10 s os confirmados viram estornados e os pendentes cancelados; uma resposta do gateway que chega depois (cartão `0003`) não muda o status (R08, R11).
- **X06 (D4: F04 → F02)** Rascunho (F02) fica fora de `GET /api/partner/events`; publicado aparece; cancelado (F02) sai da listagem e a compra responde `404 event_not_available` (R02, R11).
- **X07 (D5: F04 → F03)** Compra pela API (F04) ocupa vaga do mesmo jeito que a da vitrine (F03): com lotação 2, uma compra pela vitrine e uma pela API zeram `availableSeats`, a vitrine mostra `Ingressos esgotados` e uma nova compra pela API responde `409 sold_out` (R05, R07).
- **X08 (D5: F04 → F03)** O ingresso criado pela API muda de status pelo gateway (F03): `pending` → `confirmed` com `0001` em até 5 s; `0004` → `declined` após 30–40 s, devolvendo a vaga em `availableSeats`; após cancelar o evento, `GET /api/partner/tickets/{id}` mostra `refunded` ou `cancelled` (R08, R11).
- **X09 (D6: F05 → F02)** Em evento cancelado (F02), a página de gestão mostra `Evento cancelado` no lugar do campo de check-in; outro organizador não acessa o check-in do evento (R10, R11, R13).
- **X10 (D7: F05 → F03)** Ingresso comprado na vitrine e confirmado pelo gateway (F03) libera a entrada no check-in (F05); ingresso pendente do cartão `0004` (F03) resulta em `Ingresso não confirmado`; código de ingresso de outro evento resulta em `Ingresso inválido para este evento` (R09, R10).
- **X11 (D8: F06 → F02)** Painel na página de gestão (F02): organizador B e participante que abrem o endereço do evento de A não veem números (R04, R13); evento cancelado (F02) mostra Vagas disponíveis 0 (R05).
- **X12 (D9: F06 → F03)** Depois de mudar o preço (F02/F03) e de novas compras (F03), Receita usa o preço de cada compra; estornados não entram na Receita e aparecem em Estornados (R03, R11, R12).
- **X13 (D10: F06 → F04)** Compras pela API (F04) entram em Confirmados, Pendentes, Vagas disponíveis e Receita; depois de 30 compras simultâneas pela API num evento de lotação 5, o painel mostra Confirmados 5 e Vagas disponíveis 0 em até 10 s (R07, R12).
- **X14 (D11: F06 → F05)** Ingresso comprado pela API (F04) passa no check-in (F05) e o painel (F06) mostra Check-ins 1, sem mudar Confirmados (R10, R12).

## 8. Rastreio das regras

| Regra | Critérios |
|---|---|
| R01 | F02-C1, F02-C2 |
| R02 | F02-C1, F03-C1, F04-C2, X03, X06 |
| R03 | F02-C6, F03-C8, F06-C2, X04, X12 |
| R04 | F02-C3, X11 |
| R05 | F03-C4, F03-C6, F04-C2, X04, X07, X11 |
| R06 | F03-C2, F04-C3, X02 |
| R07 | F03-C5, F03-C6, F04-C4, F04-C5, X07, X13 |
| R08 | F03-C2, F03-C4, X05, X08 |
| R09 | F03-C3, X02, X10 |
| R10 | F05-C1, F05-C2, F05-C3, X09, X10, X14 |
| R11 | F02-C4, X05, X06, X08, X09, X12 |
| R12 | F06-C1, F06-C2, X12, X13, X14 |
| R13 | F01-C4, F02-C5, F05-C4, F06-C3, X01, X09, X11 |

## 9. Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de ingresso pelo participante.
- Cancelar ou excluir evento em rascunho.
- Atualização em tempo real: recarregar a página mostra o status novo.
- Tratamento de fuso horário além do usado pela aplicação.
