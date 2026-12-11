# F02: Eventos do organizador (contrato)

## Pré-requisitos

- `./scripts/up.sh`; `WEB=http://localhost:3000`.
- Cookies de sessão: `curl -s -c a.txt -d 'email=org.a@catraca.test&password=catraca123' $WEB/entrar` (A) e o mesmo para B (`b.txt`) e participante (`p.txt`).
- Datas: `AMANHA_MES=$(date -v+1m +%Y-%m-%dT21:00)` (macOS) ou `date -d '+1 month' +%Y-%m-%dT21:00` (Linux); `ONTEM` análogo com `-1d`.

## Gates

- G1: `./scripts/gates.sh` → `Gates: OK`, com os testes da F02.

## Itens

| ID | Dado / Quando / Então | Como verificar |
|---|---|---|
| F02-I1 | Dado A logado, quando cria evento E1 (lotação 2, preço `100,00`, data no mês seguinte), então recebe `303` para `/organizador/eventos/evt_...` e a gestão mostra o status rascunho | `curl -b a.txt -w '%{http_code} %{redirect_url}' -d "name=E1&startsAt=$AMANHA_MES&venue=Bar&capacity=2&price=100,00" $WEB/organizador/eventos`; `curl -b a.txt <url> \| grep -i rascunho` |
| F02-I2 | Criar com data de ontem → `422` e `Data de início precisa estar no futuro`; editar E1 para ontem → `422` | dois `curl -w '%{http_code}'` |
| F02-I3 | Lotação `0`, lotação `1.5` e preço `0` → `422` com a mensagem de cada um | três `curl` |
| F02-I4 | A gestão de E1 tem endereço próprio e, nela, editar (nome novo) → `303` e o nome novo aparece; publicar → status publicado | `curl` em `/organizador/eventos/{id}`, `/publicar` |
| F02-I5 | Mudar o preço de E1 publicado para `150,00` é aceito e a gestão mostra R$ 150,00 | `curl -d '...price=150,00'` → `303`; `grep '150,00'` |
| F02-I6 | Dado E3 publicado, quando A cancela, então a gestão mostra cancelado e não tem formulário de edição nem botão publicar; `POST` de edição e de publicar → `409` | `curl .../cancelar`; `grep`; dois `curl -w '%{http_code}'` |
| F02-I7 | A lista de B não contém E1; B em `GET /organizador/eventos/{E1}` → `404` sem o nome de E1; B em `POST .../publicar` e `.../cancelar` de E1 → `404` | `curl -b b.txt $WEB/organizador/eventos \| grep -c E1` = 0; `curl -b b.txt -w '%{http_code}' ...` |
| F02-I8 | Participante e visitante no endereço da gestão de E1 não veem dados (participante `404`, visitante `303 /entrar`) | dois `curl` |
| F02-I9 | Testes automatizados da F02 passam | G1 |

## Mapeamento dos critérios do PRD

| Critério | Itens |
|---|---|
| F02-C1 | F02-I1 |
| F02-C2 | F02-I2, F02-I3, F02-I9 |
| F02-C3 | F02-I4 |
| F02-C4 | F02-I6, F02-I9 |
| F02-C5 | F02-I7, F02-I8, F02-I9 |
| F02-C6 | F02-I5 |
| X01 (D1: F02 → F01) | F02-I1 (organizador da seed entra e cria), F02-I8 (participante logado bloqueado) |
