# F05: Check-in (contrato)

## Pré-requisitos

- `./scripts/up.sh` em modo padrão; `WEB=http://localhost:3000`.
- Cookies de A (`a.txt`), B (`b.txt`) e de um participante novo (`n.txt`).
- Ingressos criados pela vitrine (F03): o código aparece em `/meus-ingressos`.

## Gates

- G1: `./scripts/gates.sh` → `Gates: OK`, com os testes da F05.

## Itens

| ID | Dado / Quando / Então | Como verificar |
|---|---|---|
| F05-I1 | Dado E1 de A com o ingresso C1 confirmado (vitrine, `0001`), quando A envia `code=C1`, então a página mostra `Entrada liberada`; enviando de novo, `Ingresso já utilizado` | `curl -b a.txt -d code=C1 $WEB/organizador/eventos/$E1/checkin \| grep` duas vezes |
| F05-I2 | Ingresso C2 pendente (`0004`, antes de 30 s) → `Ingresso não confirmado`; ingresso recusado (`0002`, após 5 s) → `Ingresso não confirmado` | `curl` + `grep` |
| F05-I3 | `code=ZZZZZZZZ` → `Ingresso inválido para este evento`; código de um ingresso de E2 (outro evento) no check-in de E1 → a mesma mensagem | `curl` + `grep` |
| F05-I4 | Dado E3 publicado com ingresso confirmado C6, quando A cancela E3, então a gestão de E3 mostra `Evento cancelado` no lugar do campo de check-in, e `POST code=C6` mostra `Evento cancelado` | `curl -b a.txt $WEB/organizador/eventos/$E3 \| grep`; `curl ... checkin` |
| F05-I5 | B envia `POST /organizador/eventos/$E1/checkin` → `404`, sem mensagem de check-in nem dados de E1 | `curl -b b.txt -w '%{http_code}'` |
| F05-I6 | No banco, C1 tem `checked_in_at` preenchido e C2 não | `docker compose exec -T db psql ... "select code, checked_in_at is not null from tickets where code in ('C1','C2')"` |
| F05-I7 | Testes automatizados da F05 passam (precedência e check-in simultâneo) | G1 |

## Mapeamento dos critérios do PRD

| Critério | Itens |
|---|---|
| F05-C1 | F05-I1, F05-I6, F05-I7 |
| F05-C2 | F05-I2 |
| F05-C3 | F05-I3 |
| F05-C4 | F05-I5 |
| X09 (D6: F05 → F02) | F05-I4, F05-I5 |
| X10 (D7: F05 → F03) | F05-I1, F05-I2, F05-I3 |
