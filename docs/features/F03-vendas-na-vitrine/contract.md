# F03: Vendas na vitrine (contrato)

## Pré-requisitos

- `./scripts/up.sh` em modo padrão (sem `GATEWAY_DELAY_FACTOR`); `WEB=http://localhost:3000`.
- Cookies de A (`a.txt`) e do participante da seed (`p.txt`) via `POST /entrar`; participante novo criado por `POST /cadastro` (`n.txt`).
- Eventos criados e publicados por A pelas rotas da F02, com data no mês seguinte. `{id}` vem do `redirect_url` da criação.

## Gates

- G1: `./scripts/gates.sh` → `Gates: OK`, com os testes da F03 (concorrência em 3 eventos, gateway, resposta tardia, preço, lotação, cartão).

## Itens

| ID | Dado / Quando / Então | Como verificar |
|---|---|---|
| F03-I1 | Dado E1 rascunho de A, quando um visitante abre `/`, então E1 não aparece; depois de publicar, aparece | `curl -s $WEB/ \| grep -c 'E1-<sufixo>'` antes (0) e depois (1) |
| F03-I2 | Dado E3 publicado e cancelado por A, então ele não aparece em `/` e `POST /eventos/{E3}/comprar` responde `404` | `grep -c` = 0; `curl -b n.txt -w '%{http_code}' -d cardNumber=4000000000000001 ...` |
| F03-I3 | Participante novo compra E1 com `4000000000000001`: resposta `303 /meus-ingressos` imediata (menos de 1 s); a página mostra E1, `pendente` e um código de 8 caracteres; após 5 s, `confirmado` | `time curl ...`; `curl -b n.txt $WEB/meus-ingressos`; `sleep 5`; de novo |
| F03-I4 | O participante da seed não vê o ingresso do participante novo em "Meus ingressos" | `curl -b p.txt $WEB/meus-ingressos \| grep -c <código>` = 0 |
| F03-I5 | Visitante que envia `POST /eventos/{E1}/comprar` → `303 /entrar` | `curl -w '%{http_code} %{redirect_url}'` |
| F03-I6 | Evento lotação 1: compra com `4000000000000004` fica pendente e a vitrine mostra `Ingressos esgotados`; nova compra → `409` com `Ingressos esgotados`; passados 45 s, o ingresso está `recusado` e a vitrine volta a mostrar o formulário | `curl` + `grep`; `sleep 45`; `curl` + `grep` |
| F03-I7 | Compra com `4000000000000002` fica `recusado` em até 5 s e não ocupa vaga | `meus-ingressos` e vitrine |
| F03-I8 | Cartão `123` → `422` `Cartão precisa ter 16 dígitos` e nenhum ingresso novo em "Meus ingressos" | `curl -w '%{http_code}'`; contagem de linhas antes/depois |
| F03-I9 | Com E1 de lotação 2 e 2 vagas ocupadas, editar a lotação para 1 → `422` `Lotação menor que as vagas ocupadas`; para 3 → `303` | dois `curl` na edição da F02 |
| F03-I10 | Compra a R$ 100,00, preço muda para R$ 150,00, nova compra: no banco os ingressos têm `price_cents` 10000 e 15000 | `docker compose exec -T db psql -U catraca -d catraca -tAc "select price_cents from tickets where event_id='<id>' order by created_at"` |
| F03-I11 | E3 com um ingresso `0001` já confirmado e um `0003` pendente: A cancela E3; em até 10 s os ingressos estão `estornado` e `cancelado` em "Meus ingressos"; passados 45 s da compra `0003`, continua `cancelado` | `curl .../cancelar`; `sleep 10`; `grep`; `sleep 35`; `grep` |
| F03-I12 | Teste de concorrência (30 compras simultâneas, lotação 5, 3 eventos) passa com exatamente 5 ingressos por evento | saída do G1 |

## Mapeamento dos critérios do PRD

| Critério | Itens |
|---|---|
| F03-C1 | F03-I1, F03-I2 |
| F03-C2 | F03-I3 |
| F03-C3 | F03-I3, F03-I4 |
| F03-C4 | F03-I6, F03-I7 |
| F03-C5 | F03-I6 |
| F03-C6 | F03-I12 |
| F03-C7 | F03-I8 |
| F03-C8 | F03-I10 |
| X02 (D2: F03 → F01) | F03-I3 (conta criada no cadastro compra), F03-I4, F03-I5 |
| X03 (D3: F03 → F02) | F03-I1 |
| X04 (D3: F03 → F02) | F03-I9 |
| X05 (D3: F03 → F02) | F03-I2, F03-I11 |
