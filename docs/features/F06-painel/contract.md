# F06: Painel (contrato)

## Pré-requisitos

- `./scripts/up.sh` em modo padrão; `WEB=API=http://localhost:3000`; `KEY=catraca-parceiro-teste`.
- Cookies de A (`a.txt`), B (`b.txt`), participante da seed (`p.txt`) e de um participante novo (`n.txt`).
- Painel lido com `curl -s -b a.txt $WEB/organizador/eventos/$E \| grep -E 'Confirmados|Pendentes|Check-ins|Vagas disponíveis|Receita|Estornados'`.

## Gates

- G1: `./scripts/gates.sh` → `Gates: OK`, com os testes da F06.

## Itens

| ID | Dado / Quando / Então | Como verificar |
|---|---|---|
| F06-I1 | Dado E1 (lotação 2, R$ 100,00) com C1 comprado na vitrine (`0001`) e T3 pela API (`0001`), ambos confirmados, quando A muda o preço para R$ 150,00 e a lotação para 3 e T4 é comprado pela API (`0001`) e confirma, então o painel mostra `Confirmados: 3`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 350,00`, `Estornados: 0` | rotas da F02, vitrine, API, `sleep 5`, leitura do painel |
| F06-I2 | Com uma compra pela API com `0004` ainda pendente em outro evento, o painel desse evento mostra `Pendentes: 1` e as vagas reduzidas | compra + leitura antes de 30 s |
| F06-I3 | Depois do check-in de T3 (código da API) no E1 (`Entrada liberada`), o painel mostra `Check-ins: 1` e continua `Confirmados: 3` | `curl` do check-in (F05) + leitura |
| F06-I4 | Dado E3 com T6 (`0001`) confirmado e T5 (`0003`) pendente, depois de A cancelar E3 e passados 45 s de T5, o painel mostra `Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 0,00`, `Estornados: 1` | API, cancelar, `sleep`, leitura |
| F06-I5 | Rajada de 30 compras simultâneas pela API em E4 (lotação 5, R$ 10,00) → em até 10 s o painel mostra `Confirmados: 5`, `Vagas disponíveis: 0`, `Receita: R$ 50,00` | comando da rajada, `sleep 10`, leitura |
| F06-I6 | B, o participante da seed e um visitante abrindo o endereço da gestão de E1 não veem nenhum número do painel nem o nome de E1 | três `curl` com `grep -c` = 0 |
| F06-I7 | Testes automatizados da F06 passam | G1 |

## Mapeamento dos critérios do PRD

| Critério | Itens |
|---|---|
| F06-C1 | F06-I1, F06-I2, F06-I4, F06-I7 |
| F06-C2 | F06-I1 |
| F06-C3 | F06-I6 |
| X11 (D8: F06 → F02) | F06-I4 (cancelado: vagas 0), F06-I6 |
| X12 (D9: F06 → F03) | F06-I1, F06-I4 |
| X13 (D10: F06 → F04) | F06-I1, F06-I2, F06-I5 |
| X14 (D11: F06 → F05) | F06-I3 |
