# F01: Contas e acesso (spec)

PRD: seção 4, F01. Wave W1. Complexidade: simples.

## Visão geral

Cadastro de participante, entrar e sair para participante e organizador, sessão por cookie e a guarda que mantém visitante e participante fora da área de organizador. É a base que as outras features usam para saber quem está na página.

## Escopo

- Dentro: páginas `/cadastro`, `/entrar`, ação `/sair`; tabela `sessions`; função que lê o usuário da sessão; guarda da área `/organizador`; layout HTML comum e escape de texto.
- Fora (outras features): eventos e a página de gestão (F02); vitrine e "Meus ingressos" (F03). A página `/` é criada aqui só como ponto de entrada mínimo e a F03 a transforma na vitrine.

## Decisões técnicas

| Decisão | Escolha | Alternativa descartada |
|---|---|---|
| Sessão | token aleatório (32 bytes, hex) em cookie `catraca_session` (`HttpOnly`, `SameSite=Lax`, `Path=/`), linha em `sessions` | JWT: não dá para invalidar no sair sem lista de bloqueio |
| Senha | `scrypt` do Node com sal (já usado na seed), comparação com `timingSafeEqual` | biblioteca externa: desnecessária |
| Páginas | HTML gerado no servidor, formulários comuns (`application/x-www-form-urlencoded`) | front-end separado: mais peças sem ganho para o brief |
| Plugins | `@fastify/formbody` e `@fastify/cookie` (versões conferidas na implementação) | parse manual de cookie e corpo |
| Respostas | sucesso em formulário → `303` para a próxima página; erro de validação → `422` com a página e a mensagem | |

## Modelo de dados

```sql
CREATE TABLE IF NOT EXISTS sessions (
  id         text PRIMARY KEY,
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

`users` já existe (harness). Cadastro cria `role = 'participant'` com id `usr_` + aleatório.

## Rotas

| Método e caminho | Comportamento |
|---|---|
| `GET /cadastro` | formulário `name`, `email`, `password` |
| `POST /cadastro` | valida (campos não vazios, e-mail com formato `x@y.z`, e-mail livre); cria conta e sessão; `303` para `/` |
| `GET /entrar` | formulário `email`, `password` |
| `POST /entrar` | credenciais válidas → sessão e `303` para `/organizador/eventos` (organizador) ou `/` (participante); inválidas → `401` com `E-mail ou senha inválidos` |
| `POST /sair` | apaga a sessão, limpa o cookie, `303` para `/` |
| `GET /` | página inicial mínima com links de entrar/cadastro ou nome do usuário e botão sair (a F03 substitui pelo conteúdo da vitrine) |

Mensagens de erro do cadastro: `Preencha todos os campos`, `E-mail inválido`, `E-mail já cadastrado` (todas com `422`).

## Pontos de integração (provê)

- `currentUser(request)`: devolve `{ id, name, email, role }` ou `null`.
- `requireOrganizer` (hook do Fastify) para tudo sob `/organizador`: sem sessão → `303` para `/entrar`; sessão de participante → `404`.
- `layout(title, body, user)` e `esc(text)` em `src/html.ts`, usados por todas as páginas.

## Testes automatizados

- Cadastro cria participante e sessão; e-mail duplicado e mal formado dão `422`.
- Entrar com senha errada dá `401`; com a certa, cookie de sessão.
- `/organizador/...` sem sessão → `303 /entrar`; com participante → `404`.
- Sair apaga a sessão.

## Suposições

- Não há recuperação de senha nem troca de senha (fora do brief).
- Uma rota placeholder `GET /organizador/eventos` responde 200 para organizador até a F02 existir, só para a guarda ser testável.
