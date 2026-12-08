# Modelo de Dados do Portal

Este documento descreve as estruturas de dados do Portal do Artesão e a API do servidor que as guarda.

> ⚠️ **Todos os dados em `data/` são fictícios** e existem só para desenvolvimento e testes. Os nomes seguem o padrão `teste_<entidade>_<n>` (ex.: `teste_artesao_1`) para que nunca sejam confundidos com dados reais.

## Visão geral

- O banco de dados é um conjunto de arquivos `.json`, um por coleção, lido e gravado pelo servidor Node (`server/`).
- `data/` guarda os **dados iniciais** (semente), versionados no git. `db/` é o **banco em uso**: o servidor cria essa pasta copiando `data/` na primeira execução, e é nela que todas as alterações são gravadas. `db/` fica fora do git.
- Para voltar ao estado inicial, rode `npm run resetar` (apaga as alterações e copia `data/` de novo para `db/`). Faça isso também depois de mudar algo em `data/`.
- O navegador nunca lê os arquivos direto: usa as funções de `js/dados.js`, que fazem requisições para a API em `/api`.
- Só existem **dois perfis de conta**: `admin` (equipe do Liceu) e `artesao`. Visitantes não têm conta.

| Arquivo (semente)       | Coleção      | Conteúdo                                   |
| ----------------------- | ------------ | ------------------------------------------ |
| `data/usuarios.json`    | `usuarios`   | Contas de admin e artesão (com o perfil público do artesão) |
| `data/produtos.json`    | `produtos`   | Produtos/trabalhos cadastrados pelos artesãos |
| `data/tecnicas.json`    | `tecnicas`   | Técnicas pré-definidas                     |
| `data/nichos.json`      | `nichos`     | Nichos pré-definidos                       |
| `data/categorias.json`  | `categorias` | Categorias pré-definidas                   |

## Relacionamentos

```
categoria 1 ──── N técnica            (tecnica.categoriaId)

usuário (perfil "artesao")
   │  N ──── N nicho                  (usuario.nichoIds[])
   │  N ──── N técnica                (usuario.tecnicaIds[])
   │
   1
   │
   N
produto
      N ──── N categoria              (produto.categoriaIds[])
      N ──── N técnica                (produto.tecnicaIds[])
```

- Um **artesão** tem vários **produtos**. Cada produto pertence a exatamente um artesão (`produto.artesaoId` → `usuario.id`).
- Artesão e produto podem ter vários nichos, técnicas e categorias, sempre referenciados por `id`.
- Cada técnica pertence a uma categoria, o que permite filtrar técnicas por categoria na página Saberes.

## Entidades

### Usuário (`usuarios`)

Login e perfil público ficam no **mesmo objeto**. Os campos de perfil público só existem quando `perfil` é `"artesao"`.

| Campo         | Tipo                      | Obrigatório | Descrição |
| ------------- | ------------------------- | ----------- | --------- |
| `id`          | string                    | sim         | Identificador único. |
| `perfil`      | `"admin"` \| `"artesao"`  | sim         | Tipo de conta. |
| `nome`        | string                    | sim         | Nome da pessoa. |
| `email`       | string                    | sim         | E-mail de login. Nunca exibido na área pública. |
| `senhaHash`   | string                    | sim         | SHA-256 (hex) da senha. Veja [Senhas](#senhas). |
| `criadoEm`    | string (ISO 8601)         | sim         | Data de criação da conta. |
| `foto`        | string \| null            | artesão     | Caminho da imagem ou data URL. |
| `nomeNegocio` | string \| null            | artesão     | Nome do negócio ou @ profissional. |
| `nichoIds`    | string[]                  | artesão     | Ids de `nichos`. |
| `tecnicaIds`  | string[]                  | artesão     | Ids de `tecnicas`. |
| `historia`    | string \| null            | artesão     | Como começou no artesanato. |
| `redeSocial`  | string \| null            | artesão     | URL da rede social. |
| `whatsapp`    | string \| null            | artesão     | Só dígitos, com DDI e DDD (ex.: `5541999999999`), pronto para `https://wa.me/<numero>`. |

Um artesão recém-cadastrado (issue #24) tem os campos de perfil vazios (`null` ou `[]`) até completar o perfil (issue #27).

### Produto (`produtos`)

| Campo            | Tipo               | Obrigatório | Descrição |
| ---------------- | ------------------ | ----------- | --------- |
| `id`             | string             | sim         | Identificador único. |
| `artesaoId`      | string             | sim         | `id` do usuário artesão dono do produto. |
| `nome`           | string             | sim         | Nome do trabalho. |
| `descricao`      | string             | sim         | Descrição. |
| `imagem`         | string \| null     | ao enviar   | Caminho da imagem ou data URL (upload). |
| `categoriaIds`   | string[]           | ao enviar   | Ids de `categorias`. |
| `tecnicaIds`     | string[]           | ao enviar   | Ids de `tecnicas`. |
| `materiais`      | string[]           | não         | Materiais usados (texto livre). |
| `status`         | string             | sim         | Veja [Status das publicações](#status-das-publicações). |
| `motivoRejeicao` | string \| null     | não         | Preenchido pelo Liceu ao rejeitar. |
| `criadoEm`       | string (ISO 8601)  | sim         | Criação do produto. |
| `enviadoEm`      | string \| null     | não         | Último envio para análise. |
| `avaliadoEm`     | string \| null     | não         | Última aprovação ou rejeição. |

"Ao enviar" quer dizer que o campo pode ficar vazio no rascunho, mas deve ser validado antes do envio para análise.

### Técnica (`tecnicas`)

| Campo         | Tipo   | Descrição |
| ------------- | ------ | --------- |
| `id`          | string | Identificador (slug). |
| `nome`        | string | Nome exibido. |
| `descricao`   | string | Breve descrição (página Saberes). |
| `categoriaId` | string | Id da categoria à qual a técnica pertence. |

### Nicho (`nichos`) e Categoria (`categorias`)

| Campo  | Tipo   | Descrição |
| ------ | ------ | --------- |
| `id`   | string | Identificador (slug). |
| `nome` | string | Nome exibido. |

## Status das publicações

O produto guarda **apenas o estado atual** (sem histórico). Os valores e rótulos estão em `STATUS` e `ROTULOS_STATUS`, exportados por `js/dados.js`.

| Valor        | Rótulo                | Aparece na área pública? |
| ------------ | --------------------- | ------------------------ |
| `rascunho`   | Rascunho              | Não |
| `aguardando` | Aguardando aprovação  | Não |
| `publicado`  | Publicado             | **Sim** |
| `rejeitado`  | Rejeitado             | Não |

Fluxo previsto:

```
rascunho ──enviar──▶ aguardando ──aprovar──▶ publicado
                        │
                        └──rejeitar──▶ rejeitado ──corrigir e reenviar──▶ aguardando
```

- Ao enviar: `status = "aguardando"`, `enviadoEm = agora`.
- Ao aprovar: `status = "publicado"`, `avaliadoEm = agora`, `motivoRejeicao = null`.
- Ao rejeitar: `status = "rejeitado"`, `avaliadoEm = agora`, `motivoRejeicao = "<motivo>"`.

## Senhas

- O servidor guarda as senhas como SHA-256 em hexadecimal (`senhaHash`). O campo `senhaHash` **nunca** é devolvido pela API.
- Para criar um usuário ou trocar a senha, envie o campo `senha` em texto (mínimo de 6 caracteres). O servidor gera o hash e descarta a senha. Um `senhaHash` enviado pelo cliente é ignorado.
- O login é feito por `POST /api/login`, que compara o hash no servidor.
- **Senha de todas as contas fictícias: `teste123`.**

> ⚠️ **Limitação.** SHA-256 sem *salt* não é adequado para contas reais (o ideal seria `scrypt` ou `bcrypt`).

## Sessão e permissões

O login cria uma **sessão no servidor**. O servidor manda um cookie `sessao` com um token aleatório, e o navegador devolve esse cookie sozinho nas próximas requisições. O cookie é:

- `HttpOnly`: nenhum script da página consegue ler o token.
- `SameSite=Strict`: outro site não consegue fazer requisições usando a sessão.
- `Secure` quando `NODE_ENV=production`: só trafega por HTTPS.

A sessão expira depois de **30 minutos sem uso** ou **8 horas** depois do login, o que vier primeiro. Ela fica na memória do servidor, então reiniciar o servidor desloga todo mundo. Trocar a senha encerra as outras sessões da conta, e apagar a conta encerra todas.

O que cada perfil pode fazer (as regras estão em `server/acesso.js`):

| Coleção | Visitante | Artesão | Admin |
| ------- | --------- | ------- | ----- |
| `usuarios` | Lê artesãos, sem `email`. Cria a própria conta (sempre como `artesao`). | Lê e altera a própria conta, sem mudar o `perfil`. | Tudo, inclusive escolher o `perfil`. |
| `produtos` | Lê só os `publicado`. | Lê os publicados e os próprios. Cria, altera e apaga só os próprios. Só usa os status `rascunho` e `aguardando`, e não mexe em `motivoRejeicao` e `avaliadoEm`. | Tudo. |
| `tecnicas`, `nichos`, `categorias` | Lê. | Lê. | Tudo. |

- Cada coleção aceita só uma **lista fixa de campos**. Um campo fora da lista (como `senhaHash` ou `isAdmin`) gera erro `400`. `id` e `criadoEm` são sempre preenchidos pelo servidor.
- Um item que a pessoa não pode ver responde `404`, como se não existisse.
- Os filtros da query rodam depois de esconder os campos privados. Assim não dá para descobrir um e-mail filtrando por ele.

## Limites e proteções do servidor

| Proteção | Valor |
| -------- | ----- |
| Senhas erradas por IP | 10 a cada 15 minutos |
| Senhas erradas por conta | 5 a cada 15 minutos |
| Contas novas criadas por visitante, por IP | 5 por hora |
| Gravações (`POST`, `PUT`, `PATCH`, `DELETE`) por IP | 60 por minuto |
| Tamanho do corpo sem login | 16 KB |
| Tamanho do corpo com login, em `usuarios` e `produtos` (fotos em data URL) | 5 MB |

Passando do limite de tentativas, a API responde `429` com o cabeçalho `Retry-After` (segundos até liberar). Gravações com cabeçalho `Origin` de outro site são recusadas com `403`.

Todas as respostas levam os cabeçalhos `Content-Security-Policy` (com `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` e `Strict-Transport-Security`.

### Variáveis de ambiente

| Variável | Padrão | Para que serve |
| -------- | ------ | -------------- |
| `PORTA` | `3000` | Porta do servidor. |
| `HOST` | `127.0.0.1` | Interface onde o servidor escuta. Em produção, deixe `127.0.0.1` e use um proxy reverso (nginx, Caddy) com HTTPS na frente. |
| `CONFIAR_PROXY` | desligado | Com `1`, o IP de quem acessa vem do `X-Forwarded-For`. Só ligue atrás de um proxy, senão qualquer um troca o próprio IP e escapa dos limites. |
| `NODE_ENV` | — | Com `production`, o cookie de sessão ganha `Secure`. |
| `PASTA_BANCO` | `db/` | Pasta do banco em uso. Os testes usam uma pasta temporária. |

## API REST do servidor

Rode `npm start` e acesse `http://localhost:3000`. O servidor entrega o site e responde em `/api`. `<colecao>` é uma de `usuarios`, `produtos`, `tecnicas`, `nichos` ou `categorias`.

| Método   | Rota                    | Corpo           | Resposta |
| -------- | ----------------------- | --------------- | -------- |
| `GET`    | `/api/<colecao>`        | —               | `200` com a lista. Aceita filtros na query (veja abaixo). |
| `GET`    | `/api/<colecao>/<id>`   | —               | `200` com o item, ou `404`. |
| `POST`   | `/api/<colecao>`        | item sem `id`   | `201` com o item criado. O `id` é gerado pelo servidor. |
| `PUT`    | `/api/<colecao>/<id>`   | item completo   | `200` com o item. Substitui tudo (exceto `senhaHash`, que é mantido). |
| `PATCH`  | `/api/<colecao>/<id>`   | só os campos a mudar | `200` com o item atualizado. |
| `DELETE` | `/api/<colecao>/<id>`   | —               | `204`, ou `404`. |
| `POST`   | `/api/login`            | `{ email, senha }` | `200` com o usuário e o cookie de sessão, `401` ou `429`. |
| `POST`   | `/api/logout`           | —               | `204`. Encerra a sessão. |
| `GET`    | `/api/sessao`           | —               | `200` com o usuário logado, ou `401`. |

As rotas de coleção seguem as permissões de [Sessão e permissões](#sessão-e-permissões).

- **Filtros:** cada parâmetro da query compara um campo por igualdade. Em campos de array, basta conter o valor. Ex.: `/api/produtos?status=publicado&tecnicaIds=teste_tecnica_1`.
- **Erros** vêm como `{ "erro": "mensagem" }`: `400` (JSON inválido, senha curta, campo não permitido), `401` (precisa entrar), `403` (sem permissão), `404`, `409` (e-mail já cadastrado), `413` (corpo grande demais), `429` (muitas tentativas).
- O `id` da URL sempre prevalece sobre um `id` enviado no corpo.
- Gravações na mesma coleção são feitas uma de cada vez, então requisições simultâneas não se sobrescrevem.

## API de `js/dados.js`

Todas as funções que acessam o servidor retornam `Promise` (use `await`). Quando a API responde com erro, elas lançam `ErroApi`, que tem `status` (código HTTP) e `message`.

| Função | Retorno | Uso |
| ------ | ------- | --- |
| `listar(colecao, filtros?)` | array | Itens de uma coleção. `filtros` é opcional, ex.: `{ status: 'publicado' }`. |
| `buscarPorId(colecao, id)` | objeto \| `null` | Um item pelo id. |
| `criar(colecao, item)` | objeto | Cria o item. O servidor gera o `id`. |
| `substituir(colecao, id, item)` | objeto | Troca o item inteiro. |
| `atualizar(colecao, id, campos)` | objeto | Altera só os campos enviados. |
| `remover(colecao, id)` | `null` | Apaga o item. |
| `salvar(colecao, item)` | objeto | Atalho: `criar` sem `id`, `substituir` com `id`. |
| `entrar(email, senha)` | objeto | Login. Lança `ErroApi` com status `401` se falhar, ou `429` depois de muitas tentativas. |
| `sair()` | `null` | Encerra a sessão. |
| `usuarioLogado()` | objeto \| `null` | Conta da sessão atual, ou `null`. |
| `listarArtesaos()` | array | Artesãos **sem** `email`. |
| `buscarArtesao(id)` | objeto \| `null` | Um artesão, sem `email`. |
| `listarProdutosPublicados()` | array | Só produtos com status `publicado`. |
| `listarProdutosDoArtesao(artesaoId)` | array | Todos os produtos de um artesão (qualquer status). |
| `listarProdutosAguardando()` | array | Produtos aguardando aprovação (painel do Liceu). |

Exemplo de uso em um módulo dentro de `js/`:

```js
import { listar, listarArtesaos, atualizar, STATUS } from './dados.js';

const nichos = await listar('nichos');
const artesaos = await listarArtesaos();

// Aprovar um produto
await atualizar('produtos', 'teste_produto_2', {
  status: STATUS.PUBLICADO,
  avaliadoEm: new Date().toISOString(),
  motivoRejeicao: null,
});
```

## Dados fictícios incluídos

| Entidade   | Itens |
| ---------- | ----- |
| Usuários   | `teste_admin_1` (admin), `teste_artesao_1`, `teste_artesao_2`, `teste_artesao_3` (perfil vazio) |
| Produtos   | `teste_produto_1` (publicado), `teste_produto_2` (aguardando), `teste_produto_3` (rejeitado), `teste_produto_4` (rascunho) |
| Técnicas   | `teste_tecnica_1`, `teste_tecnica_2`, `teste_tecnica_3` |
| Nichos     | `teste_nicho_1`, `teste_nicho_2` |
| Categorias | `teste_categoria_1`, `teste_categoria_2` |

Imagens fictícias: `assets/placeholders/artesao.svg` e `assets/placeholders/produto.svg`.
