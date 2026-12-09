# Testes de regressão

O projeto mantém oito suítes voltadas às funcionalidades e à acessibilidade do portal.

## Dados e estrutura

Sem dependências adicionais:

```bash
node tests/dados.mjs
node tests/estrutura.mjs
```

`dados.mjs` verifica persistência, permissões, moderação, cadastro público e
administrativo, credenciais, unicidade de e-mail e compatibilidade dos dados
locais anteriores. Também verifica a base JSON única, requisições concorrentes,
isolamento das coleções e recuperação após falha de leitura. As verificações
de dados incluem listas múltiplas, opções inválidas, compatibilidade singular
e rascunhos incompletos, além das fotos do carrossel da Home
(padrão, permissão, limite de 1 a 6 e origem das imagens). As verificações de
segurança cobrem sessão escrita à mão, prazo da sessão, bloqueio depois de
senhas erradas e o número de iterações do hash de senha. `estrutura.mjs` verifica rotas, parciais e contratos HTML.

## Fluxos no navegador

Com o servidor estático ativo e uma instalação existente de Playwright com
Chromium e Firefox disponíveis:

```bash
export PORTAL_URL="http://127.0.0.1:8080/"
# Se o módulo não estiver na resolução padrão, informe a instalação existente:
# export PLAYWRIGHT_MODULE="/caminho/para/node_modules/playwright"
# export PLAYWRIGHT_BROWSERS_PATH="/caminho/para/navegadores"
node tests/fluxos.cjs
node tests/regressoes.cjs
node tests/perfil-multisselecao.cjs
node tests/configuracoes.cjs
node tests/navegacao-acessos.cjs
```

`fluxos.cjs` cobre envio, aprovação, rejeição e reenvio, cadastro administrativo,
autocadastro, conclusão do perfil, login, sessão e guardas de acesso.
`regressoes.cjs` cobre catálogo, favoritos, produto, tabela administrativa,
ações compartilhadas, identidade/logout entre abas e navegação rápida.

`perfil-multisselecao.cjs` cobre categorias e técnicas por checkbox, prévia,
descarte, persistência de múltiplos valores, teclado e responsividade. Também
confere as opções visíveis de Novo/Editar trabalho, seleção múltipla, valores
salvos e obrigatoriedade com foco no controle visível.

As suítes usam contextos isolados e dados fictícios. Evidências geradas ficam
por padrão no diretório temporário do sistema; `RELATORIO_DIR` permite escolher
outro destino. Não utilizar perfis pessoais de navegador nos testes.

## Acessibilidade, teclado e falhas de carregamento

Com o mesmo servidor e a instalação de Playwright descritos acima:

```bash
node tests/acessibilidade.cjs
```

A suíte verifica, em Chromium e Firefox, o atalho ao conteúdo sem alteração da
rota, menu móvel por teclado, pausa persistente do carrossel, movimento reduzido,
acordeões nativos, nomes acessíveis no painel móvel, rótulo de upload, alvos de
interação e recuperação após falhas de parcial e de layout. Os relógios de 6s
do carrossel são acelerados somente no contexto de teste. Nenhum perfil pessoal
ou serviço de mensagens externo é utilizado.

A auditoria de 23/11/2026 e sua metodologia estão em
[`docs/AUDITORIA_UI_UX.md`](../docs/AUDITORIA_UI_UX.md), com evidências resumidas
no JSON associado. Axe foi usado temporariamente para a auditoria, sem nova
dependência de execução do portal; a suíte acima usa apenas Playwright.

`configuracoes.cjs` verifica em Chromium e Firefox a criação, renomeação e exclusão
de taxonomias, proteção de vínculos em uso, persistência e descarte de configurações,
reflexos nos contatos/filtros/Saberes, permissões, troca de senha dos dois papéis e
prévia do perfil. Percorre também as 21 rotas com seus respectivos papéis. Não envia
mensagens pelo serviço externo de contato. Os testes de dados cobrem rejeição de
escritas sem permissão, validações, efeito da preferência de destaque na aprovação,
falhas de armazenamento e bloqueio da senha administrativa antiga nos dois aliases.

A suíte de configurações verifica também a descrição obrigatória das técnicas,
a edição e renomeação com preservação de texto, a busca por palavras da descrição,
o conteúdo dos cards e detalhes de Saberes e o acesso ao catálogo filtrado pela técnica.
Os testes de dados cobrem descrições institucionais, limites de texto, autorização,
preservação de metadados e atomicidade em falhas de armazenamento.

O gerenciamento de listas inclui busca sem distinção de acentos/maiúsculas por nome
e descrição, mensagem de nenhum resultado e retorno à lista após cancelar ações.
Esses comportamentos são verificados pela suíte de configurações.

O teste de status de usuários verifica desativação e reativação pelo formulário de
edição do admin, persistência e bloqueio de login enquanto inativo. A busca e o botão
de adicionar mantêm altura e alinhamento verificados no navegador.

`navegacao-acessos.cjs` verifica em Chromium e Firefox o retorno com busca, rolagem
e foco preservados; Voltar e Escape; revogar/restaurar acesso; confirmação pela senha do administrador
na exclusão; retirada do perfil e dos trabalhos; bloqueio de login e preservação da
busca/ordenação da tabela. Usa contextos isolados e contas fictícias. Os testes de
dados incluem autorização, exclusão atômica e falhas de armazenamento.
