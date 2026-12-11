# F01: Contas e acesso (contrato)

## Pré-requisitos

- `./scripts/up.sh` rodado a partir da raiz; `WEB=http://localhost:3000`.
- Contas da seed (senha `catraca123`): `org.a@catraca.test`, `org.b@catraca.test`, `participante@catraca.test`.
- `curl` com arquivo de cookies (`-c`/`-b`) para simular o navegador.

## Gates

- G1: `./scripts/gates.sh` termina com `Gates: OK` e exit 0, com os testes da F01 listados.

## Itens

| ID | Dado / Quando / Então | Como verificar |
|---|---|---|
| F01-I1 | Dado um visitante, quando envia `POST /cadastro` com nome, e-mail novo e senha, então recebe `303` para `/` e um cookie `catraca_session`; `GET /` com o cookie mostra o nome | `curl -s -c c.txt -o /dev/null -w '%{http_code} %{redirect_url}' -d 'name=Ana&email=ana+N@ex.com&password=x1' $WEB/cadastro`; depois `curl -s -b c.txt $WEB/ \| grep Ana` |
| F01-I2 | Quando o participante do I1 envia `POST /sair`, então `GET /` com o mesmo cookie não mostra mais o nome; entrar de novo com as mesmas credenciais funciona | `curl -b c.txt -X POST $WEB/sair`; `curl -b c.txt $WEB/`; `curl -c c2.txt -d 'email=...&password=x1' $WEB/entrar` → `303` |
| F01-I3 | Cadastro com e-mail já usado, e-mail `abc` ou campo vazio → `422` com a mensagem correspondente | três `curl -w '%{http_code}'` em `/cadastro`, conferindo o texto |
| F01-I4 | `POST /entrar` com senha errada → `401` e `E-mail ou senha inválidos` | `curl -d 'email=org.a@catraca.test&password=errada' $WEB/entrar` |
| F01-I5 | As três contas da seed entram (`303`); organizadores vão para `/organizador/eventos` | `curl -w '%{redirect_url}'` para cada uma |
| F01-I6 | Visitante em `GET /organizador/eventos` → `303` para `/entrar`; participante da seed → `404` | dois `curl -w '%{http_code}'`, um sem cookie e um com cookie do participante |
| F01-I7 | Testes automatizados de cadastro, entrar, sair e guarda passam | saída do G1 |

## Mapeamento dos critérios do PRD

| Critério | Itens |
|---|---|
| F01-C1 | F01-I1, F01-I2, F01-I7 |
| F01-C2 | F01-I3, F01-I4, F01-I7 |
| F01-C3 | F01-I5 |
| F01-C4 | F01-I6, F01-I7 |

Critérios cross-feature desta feature: nenhum como dona; X01 e X02 (consumidores F02 e F03) são verificados nos contratos delas.
