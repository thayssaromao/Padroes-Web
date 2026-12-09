# Segurança do portal

Este documento junta as proteções do front-end e o que ainda falta para colocar o portal no ar com contas reais.

## O login no navegador é uma demonstração

Hoje o portal roda só no navegador. Os dados, as senhas (em hash) e a sessão ficam no `localStorage`. Isso serve para apresentar o projeto, mas não protege de verdade: quem abre o DevTools consegue ler e alterar qualquer chave.

As medidas abaixo dificultam os ataques mais simples, mas não substituem um servidor. A sessão de verdade precisa ser criada e conferida no servidor, como faz a branch `backend` (cookie `HttpOnly` e a rota `/api/sessao`).

## Sessão

- `liceu:sessao` guarda só um token aleatório de 32 bytes. Perfil, conta e prazos ficam em `liceu:sessoes`, e só valem se foram criados no login. Escrever `{"perfil": "painel-liceu"}` à mão em `liceu:sessao` não abre o painel.
- A sessão vence pelo que acontecer primeiro:

| Opção | Sem uso por | Tempo máximo |
| ----- | ----------- | ------------ |
| Sem "Lembrar de mim" | 30 minutos | 8 horas |
| Com "Lembrar de mim" | 24 horas | 7 dias |

- Os prazos estão em `PRAZOS_SESSAO`, em `js/dados.js`.

## Senhas e tentativas de login

- As senhas criadas no navegador usam PBKDF2-SHA-256 com salt aleatório e **600 mil iterações**, o mínimo recomendado pela OWASP. As credenciais antigas, com 120 mil iterações, são refeitas no próximo login certo.
- Depois de **5 senhas erradas** para o mesmo e-mail, o login fica bloqueado por **15 minutos** neste navegador. Como o contador também fica no `localStorage`, isso só atrapalha quem testa senhas pela tela. O limite que vale de verdade é o do servidor.

## Montagem de HTML

Montar HTML juntando strings é perigoso: se um dado do usuário (nome, descrição, motivo) entrar sem escape, ele vira código na página (XSS). Por isso o projeto tem o template `html`, em `js/componentes.js`:

```js
import {html, icone} from "./componentes.js";

const corpo = html`<p>${artesao.nome}</p>${icone("lucide:user")}`;
```

- Todo valor dentro de `${...}` é escapado. Se o nome for `<script>...`, ele aparece como texto.
- O que já é HTML seguro entra como está: outro `` html`...` ``, `icone()`, `criarStatus()`, `criarChips()`, `criarDetalhesTrabalho()`, `criarCampoSenha()` e os campos de `painel-liceu/formularios.js`.
- Uma lista de pedaços vira um só: `` html`${[parte1, parte2]}` ``. Valores `null`, `undefined` e `false` não aparecem, o que ajuda em condições: `` html`${podeExcluir && botaoExcluir}` ``.
- `criarDialogo` (corpo e ações) e `criarCardProduto` (`opcoes.acoes`) só aceitam HTML vindo de `html`. Uma string comum é escapada. Assim, esquecer o escape mostra o texto com as tags, mas não executa nada.

Em código novo, prefira `html` ou `textContent` e `createElement` em vez de juntar strings com `escaparHtml`.

## Política de segurança de conteúdo (CSP)

O `index.html` define a CSP numa tag `<meta>`. O servidor (`server/servidor.js`) envia as mesmas permissões no cabeçalho HTTP, acrescidas de `frame-ancestors 'none'`. As duas políticas são aplicadas pelo navegador; ambas precisam permitir os serviços usados pelo portal. O teste `tests/servidor.mjs` verifica essa correspondência. A política diz de onde a página pode carregar cada coisa:

| Diretiva | Permitido | Motivo |
| -------- | --------- | ------ |
| `script-src` | o próprio site e `cdn.jsdelivr.net` | Iconify |
| `style-src` | o próprio site, estilos inline e `fonts.googleapis.com` | fonte Inter e estilos do Iconify |
| `font-src` | `fonts.gstatic.com` | arquivos da fonte Inter |
| `img-src` | o próprio site e `data:` | fotos enviadas no painel ficam em data URL |
| `connect-src` | o próprio site, Web3Forms e as APIs do Iconify | formulário de contato e ícones |
| `frame-src` | `www.youtube-nocookie.com` | vídeo da página inicial |
| `object-src` | nenhum | |

Se o portal passar a usar outro serviço externo, ele precisa entrar nessa lista, senão o navegador bloqueia.

## O que configurar na hospedagem

Algumas proteções só funcionam como cabeçalho HTTP, e não pela tag `<meta>`. Quando a hospedagem for escolhida (issue #14), configure:

```
Content-Security-Policy: <a mesma política do index.html>; frame-ancestors 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

- `frame-ancestors 'none'` e `X-Frame-Options` impedem que outro site abra o portal dentro de um iframe invisível para enganar a pessoa (clickjacking). Enquanto isso não estiver configurado, o `js/router.js` não monta o portal quando ele é aberto num iframe de outro site.
- `nosniff` faz o navegador respeitar o tipo do arquivo.
- HSTS obriga o uso de HTTPS depois da primeira visita.

O servidor da branch `backend` já envia esses cabeçalhos (veja `docs/MODELO-DADOS.md` naquela branch).
