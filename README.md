# Portal do Artesão - Liceu de Ofícios de Curitiba

Projeto de extensão acadêmica desenvolvido para a disciplina de **Padrões Web** da UTFPR. O objetivo é criar uma plataforma digital de divulgação e catálogo para os artesãos do Liceu de Ofícios.
[Documento de Especificação](docs/ESPECIFICACOES.md)

## 🚀 Tecnologias Utilizadas

- HTML5 Semântico
- CSS3
- JavaScript Puro (Vanilla ES Modules)

### Biblioteca externa: Iconify (`iconify-icon` 2.3.0)

Única biblioteca JS do projeto, carregada via CDN no `index.html`. **Justificativa:** os wireframes usam cerca de 50 ícones de linha; o Iconify oferece um *web component* leve que baixa sob demanda apenas os ícones usados, sem etapa de build e sem framework, mantendo o HTML válido no W3C. Detalhes e tabela de ícones em [`docs/DESIGN.md`](docs/DESIGN.md) §6.

## 🎨 Design System

O guia visual e de código está em [`docs/DESIGN.md`](docs/DESIGN.md): tokens, componentes, layouts, padrão de popups e checklist de entrega de cada página. As proteções de segurança (sessão, CSP, montagem segura de HTML) e o que configurar na hospedagem estão em [`docs/SEGURANCA.md`](docs/SEGURANCA.md). As imagens são placeholders trocáveis: veja [`assets/img/LEIAME.md`](assets/img/LEIAME.md).

---

## 🛠️ Como Rodar o Projeto Localmente

Como o projeto utiliza **ES Modules** em JavaScript (`type="module"`), os navegadores modernos bloqueiam a execução direta dos arquivos via protocolo local (`file:///`) por questões de segurança (CORS). Portanto, é necessário utilizar um servidor local estático.

Aqui estão as duas principais formas de rodar o projeto:

### Opção 1: Usando Node.js (`http-server`) — Recomendado
Caso você tenha o Node.js instalado no seu computador:

1. Abra o terminal na pasta raiz do projeto.
2. Execute o comando abaixo (o npm perguntará se deseja instalar o pacote, basta digitar `y`):
   ```bash
   npx http-server -p 8080 -c-1
   ```

3. Acesse `http://localhost:8080`. A opção `-c-1` desativa o cache do servidor durante o desenvolvimento, evitando arquivos antigos ao trocar de branch.

Se o servidor já estava rodando sem essa opção, encerre-o com `Ctrl+C` e execute novamente o comando acima. Depois faça uma recarga completa no navegador (`Ctrl+Shift+R`) para descartar os arquivos que já estavam em cache.

## Opção 2: Usando o Live Server (VS Code)
Se você estiver utilizando o Visual Studio Code:

1. Instale a extensão Live Server (criada por Ritwick Dey) no VS Code.

2. Abra a pasta do projeto no editor.

3. Clique com o botão direito no arquivo index.html e selecione "Open with Live Server".

4. O navegador abrirá automaticamente no endereço local sincronizado.
### Opção 3: Usando Python
Caso você tenha o Python instalado no seu computador:

1. Abra o terminal na pasta raiz do projeto.
2. Execute o comando abaixo:
   ```bash
   python3 -m http.server 8000
   ```

## Funcionalidades e persistência

O Liceu pode cadastrar, renomear e excluir categorias e técnicas em **Configurações**.
Renomear atualiza os perfis e trabalhos vinculados; a exclusão de itens em uso é
impedida para preservar esses vínculos. As listas são compartilhadas por filtros,
Saberes, cadastro de artesãos, perfil e trabalhos. Técnicas exigem uma descrição no
cadastro e na edição; esse conteúdo aparece nos cards e detalhes de Saberes e pode
ser encontrado pela busca pública. Renomear preserva a descrição e os vínculos.
O status Ativo/Inativo pertence às contas dos artesãos. O admin pode alterá-lo em
**Artesãos → Editar → Status da conta** ou em **Mais ações**. Desativar impede login
e retira o perfil e seus trabalhos do portal; reativar devolve o acesso e a
visibilidade dos trabalhos publicados, preservando os dados.
Em **Mais ações**, “Revogar acesso” equivale a tornar a conta inativa, e
“Restaurar acesso” equivale a reativá-la. “Excluir cadastro” é um fluxo separado:
exige a senha atual do administrador, encerra o login e retira perfil e todos os
trabalhos do portal e dos painéis. A exclusão não tem restauração na interface.
Os registros iniciais do JSON não são reescritos: a remoção usa marcação local,
com retirada das credenciais e permissões salvas.

Diálogos abertos a partir de outro diálogo têm uma seta **Voltar**. Voltar, Cancelar
e Escape retomam o diálogo anterior com a busca e a posição da lista preservadas.
Após salvar, os dados são atualizados; filtros, ordenação e página da tabela são
mantidos. O menu do cadastro é encerrado quando sua exclusão é concluída.

As configurações institucionais atualizam os canais da página Contato. As preferências
controlam notificações do painel, destaque de novas aprovações e ordenação inicial
do portal. É possível salvar ou descartar alterações. Listas, permissões e senhas
são salvas separadamente nos respectivos diálogos.

O administrador gerencia as permissões de edição de perfil e de trabalhos por artesão;
a moderação continua exclusiva do Liceu. Ambos os papéis podem trocar a própria senha
no menu da conta, informando a senha atual. O administrador também tem esse atalho em
Configurações. A prévia do perfil permite abrir os detalhes antes de salvar.

Os dados continuam armazenados **neste navegador e nesta origem**, em `localStorage`:
não há sincronização entre dispositivos nem autenticação de servidor. O formulário de
contato mantém o Web3Forms; o e-mail configurado altera o canal público de contato,
enquanto o destinatário do formulário depende da configuração da conta Web3Forms.
“Esqueci minha senha” encaminha ao contato com o Liceu para redefinição administrativa.

Validação: veja [tests/README.md](tests/README.md), incluindo a suíte `configuracoes.cjs`.

## API do backend

Com Node.js 20.11 ou superior, rode `npm start` na raiz para iniciar a API em `http://localhost:3000/api`. Rode `npm test` para testar o servidor. Para apresentar o portal completo, use o servidor estático descrito acima, em `http://localhost:8080`: a interface atual ainda usa `data/banco.json` e `localStorage`, e sua integração com a API está pendente. O servidor da API bloqueia o acesso direto à pasta `data/`. Consulte os comandos de desenvolvimento e o contrato da API em [docs/MODELO-DADOS.md](docs/MODELO-DADOS.md).
