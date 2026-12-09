/*jslint browser */
import {abrirSubdialogo, criarChips, criarDialogo, escaparHtml, icone, mostrarAviso} from "../../componentes.js";
import {
    alterarTaxonomia, carregarArtesaos, carregarCategorias, carregarConfiguracoes,
    carregarPermissoes, carregarTecnicas, salvarConfiguracoes, salvarPermissoes
} from "../../dados.js";
import {abrirAlteracaoSenha} from "../../senha.js";

const ROTULOS = {categorias: "categorias", tecnicas: "técnicas"};

async function montarConfiguracoes(raiz) {
    const marco = raiz.firstElementChild;
    const formulario = raiz.querySelector("[data-formulario]");
    let categorias = await carregarCategorias();
    let tecnicas = await carregarTecnicas();
    if (!marco.isConnected) { return; }
    const listas = raiz.querySelector("#config-categorias")
        .closest("section").querySelector(".liceu-bloco-config__corpo");
    const resumo = document.createElement("div");
    resumo.className = "taxonomias-resumo";
    listas.replaceChildren(resumo);
    const feedback = document.createElement("p");
    feedback.setAttribute("role", "status");
    formulario.append(feedback);

    function preencher() {
        const dados = carregarConfiguracoes();
        ["nome", "email", "telefone", "whatsapp", "instagram"].forEach(function (nome) {
            formulario.elements[nome].value = dados[nome];
        });
        ["notificacoes", "destaque", "recentes"].forEach(function (nome) {
            formulario.elements["pref-" + nome].checked = dados[nome];
        });
    }
    function renderizar() {
        resumo.innerHTML = ["categorias", "tecnicas"].map(function (tipo) {
            const categoria = tipo === "categorias";
            const singular = categoria ? "categoria" : "tecnica";
            const rotulo = categoria ? "Categorias" : "Técnicas";
            return '<section class="taxonomia-grupo" aria-labelledby="resumo-' + tipo + '">'
                + '<header><div class="taxonomia-grupo__cabecalho"><h3 id="resumo-' + tipo + '">'
                + rotulo + '</h3><span class="taxonomia-grupo__contagem">'
                + categorias[tipo].length + ' cadastradas</span></div>'
                + '<p class="taxonomia-grupo__descricao">'
                + (categoria ? "Organize os trabalhos por tipo de produto."
                    : "Apresente os ofícios e seus processos na página Saberes.")
                + '</p></header>' + criarChips(categorias[tipo])
                + '<div class="taxonomia-grupo__acoes">'
                + '<button type="button" class="btn btn--secundario btn--pequeno" data-acao="adicionar-' + singular + '">'
                + icone("lucide:plus") + 'Adicionar ' + (categoria ? "categoria" : "técnica") + '</button>'
                + '<button type="button" class="btn btn--suave btn--pequeno" data-acao="gerenciar-' + tipo + '">'
                + icone("lucide:list") + 'Gerenciar ' + ROTULOS[tipo] + '</button>'
                + '</div></section>';
        }).join("");
    }
    function editar(tipo, anterior = null) {
        const tecnica = tecnicas.find(function (item) { return item.nome === anterior; });
        const campoDescricao = tipo === "tecnicas" ? '<div class="campo">'
            + '<label class="campo__rotulo" for="taxonomia-descricao">Descrição da técnica *</label>'
            + '<textarea id="taxonomia-descricao" name="descricao" class="campo__entrada" rows="5" required maxlength="2000" aria-describedby="taxonomia-ajuda">'
            + escaparHtml(tecnica?.descricao || "") + '</textarea>'
            + '<p id="taxonomia-ajuda">Explique o processo e os materiais. Este texto aparece nos cards, nos detalhes e na busca da página Saberes.</p></div>' : "";
        const titulo = tipo === "tecnicas" ? (anterior === null ? "Adicionar técnica" : "Editar técnica")
            : (anterior === null ? "Adicionar item" : "Renomear item");
        const modal = criarDialogo(titulo,
            '<form id="taxonomia-form" class="pilha"><div class="campo">'
            + '<label class="campo__rotulo" for="taxonomia-nome">Nome (' + ROTULOS[tipo] + ')</label>'
            + '<input id="taxonomia-nome" name="nome" class="campo__entrada" required maxlength="60" value="'
            + escaparHtml(anterior || "") + '"></div>' + campoDescricao + '<p role="status" data-erro></p></form>',
            '<button type="button" class="btn btn--secundario" data-fechar-modal>Cancelar</button>'
            + '<button type="submit" form="taxonomia-form" class="btn btn--primario">Salvar item</button>');
        modal.querySelector("form").addEventListener("submit", async function (evento) {
            evento.preventDefault();
            const botao = modal.querySelector('[type="submit"]');
            if (botao.disabled) { return; }
            botao.disabled = true;
            try {
                const campos = evento.currentTarget.elements;
                categorias = await alterarTaxonomia(tipo, anterior, campos.nome.value, campos.descricao?.value);
                tecnicas = await carregarTecnicas();
                renderizar();
                modal.close("salvo");
                mostrarAviso("Lista atualizada. A alteração já está disponível no portal e nos formulários.");
            } catch (erro) {
                modal.querySelector("[data-erro]").textContent = erro.message;
            } finally { botao.disabled = false; }
        });
        return modal;
    }
    function gerenciar(tipo, termo = "") {
        const categoria = tipo === "categorias";
        const modal = criarDialogo("Gerenciar " + ROTULOS[tipo],
            '<div class="gestao-taxonomias"><p class="texto-suave">'
            + (categoria ? "Organize as categorias usadas no catálogo."
                : "Edite os nomes e as descrições que aparecem na página Saberes.")
            + '</p><div class="gestao-taxonomias__barra"><div class="campo">'
            + '<label class="campo__rotulo" for="gestao-busca">Buscar ' + ROTULOS[tipo] + '</label>'
            + '<input id="gestao-busca" class="campo__entrada" type="search" value="' + escaparHtml(termo) + '"></div>'
            + '<button type="button" class="btn btn--primario btn--pequeno" data-adicionar>'
            + icone("lucide:plus") + (categoria ? "Adicionar categoria" : "Adicionar técnica") + '</button></div>'
            + '<p class="gestao-taxonomias__contagem" role="status" data-contagem></p>'
            + '<div class="gestao-taxonomias__painel" role="region" aria-label="Lista de '
            + ROTULOS[tipo] + '" tabindex="0"><ul class="gestao-taxonomias__lista" data-lista></ul>'
            + '<p class="texto-suave texto-pequeno">Renomear preserva os vínculos com artesãos e trabalhos. Só é possível excluir itens sem vínculos.</p></div>'
            + '<p role="status" data-erro></p></div>',
            '<button type="button" class="btn btn--secundario" data-fechar-modal>Concluir</button>',
            {tamanho: "grande"});
        modal.classList.add("modal--gestao-taxonomias");
        const busca = modal.querySelector("#gestao-busca");
        function normalizar(texto) {
            return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        }
        function atualizar() {
            const itens = categorias[tipo].map(function (nome, indice) {
                const descricao = categoria ? "" : (tecnicas.find(function (item) { return item.nome === nome; })?.descricao || "");
                return {nome, indice, descricao};
            }).filter(function (item) {
                return normalizar(item.nome + " " + item.descricao).includes(normalizar(busca.value.trim()));
            });
            modal.querySelector("[data-contagem]").textContent = itens.length + " de "
                + categorias[tipo].length + " " + ROTULOS[tipo];
            modal.querySelector("[data-lista]").innerHTML = itens.map(function (item) {
                const trecho = item.descricao.length > 160 ? item.descricao.slice(0, 157) + "…" : item.descricao;
                return '<li class="gestao-taxonomias__item"><div class="gestao-taxonomias__texto">'
                    + '<h3 class="gestao-taxonomias__nome">' + escaparHtml(item.nome) + '</h3>'
                    + (categoria ? "" : '<p class="gestao-taxonomias__descricao">'
                        + escaparHtml(trecho || "Adicione uma descrição para apresentar esta técnica no portal.") + '</p>')
                    + '</div><div class="gestao-taxonomias__acoes">'
                    + '<button type="button" class="btn btn--secundario btn--pequeno" data-editar="' + item.indice + '">'
                    + icone("lucide:pencil") + (categoria ? "Renomear" : "Editar") + '</button>'
                    + '<button type="button" class="btn btn--secundario btn--pequeno gestao-taxonomias__excluir" data-excluir="' + item.indice + '">'
                    + icone("lucide:trash-2") + 'Excluir</button></div></li>';
            }).join("") || '<li class="gestao-taxonomias__vazio">'
                + (busca.value.trim() ? "Nenhum resultado. Tente outro nome ou limpe a busca."
                    : "Nenhum item cadastrado. Use o botão Adicionar para começar.") + '</li>';
        }
        busca.addEventListener("input", atualizar);
        atualizar();
        modal.addEventListener("click", function (evento) {
            const editarBotao = evento.target.closest("[data-editar]");
            const excluirBotao = evento.target.closest("[data-excluir]");
            if (evento.target.closest("[data-adicionar]")) {
                abrirSubdialogo(modal, function () { return editar(tipo); }, {aoRetornar: atualizar});
            }
            if (editarBotao) {
                const nome = categorias[tipo][Number(editarBotao.dataset.editar)];
                abrirSubdialogo(modal, function () { return editar(tipo, nome); }, {aoRetornar: atualizar});
            }
            if (excluirBotao) {
                const nome = categorias[tipo][Number(excluirBotao.dataset.excluir)];
                abrirSubdialogo(modal, function () {
                    const confirmacao = criarDialogo("Excluir item?", "<p>Excluir “" + escaparHtml(nome) + "” da lista?</p><p role=\"status\" data-erro></p>",
                        '<button type="button" class="btn btn--secundario" data-fechar-modal>Cancelar</button>'
                        + '<button type="button" class="btn btn--perigo" data-confirmar>Excluir item</button>');
                    confirmacao.querySelector("[data-confirmar]").addEventListener("click", async function (acao) {
                        const botao = acao.currentTarget;
                        if (botao.disabled) { return; }
                        botao.disabled = true;
                        try {
                            categorias = await alterarTaxonomia(tipo, nome, null);
                            tecnicas = await carregarTecnicas();
                            renderizar();
                            confirmacao.close("salvo");
                            mostrarAviso("Item excluído.");
                        } catch (erro) {
                            confirmacao.querySelector("[data-erro]").textContent = erro.message;
                        } finally { botao.disabled = false; }
                    });
                    return confirmacao;
                }, {aoRetornar: atualizar});
            }
        });
    }
    async function permissoes() {
        const artesaos = await carregarArtesaos();
        if (!marco.isConnected) { return; }
        const modal = criarDialogo("Gerenciar permissões", '<form id="permissoes-form" class="pilha">'
            + '<p>O Liceu mantém a administração e a moderação. Escolha as ações permitidas para cada artesão. A suspensão da conta é feita em Artesãos.</p>'
            + '<div class="campo"><label class="campo__rotulo" for="permissao-artesao">Artesão</label><select class="campo__entrada" id="permissao-artesao" name="artesao">'
            + artesaos.map(function (item) { return '<option value="' + escaparHtml(item.id) + '">' + escaparHtml(item.nome) + '</option>'; }).join("")
            + '</select></div><label><input type="checkbox" name="perfil"> Editar o próprio perfil</label>'
            + '<label><input type="checkbox" name="trabalhos"> Criar, editar, enviar e excluir os próprios trabalhos</label>'
            + '<p role="status" data-erro></p></form>',
            '<button type="button" class="btn btn--secundario" data-fechar-modal>Cancelar</button>'
            + '<button type="submit" form="permissoes-form" class="btn btn--primario">Salvar permissões</button>');
        const form = modal.querySelector("form");
        function carregar() {
            const dados = carregarPermissoes(form.elements.artesao.value);
            form.elements.perfil.checked = dados.perfil;
            form.elements.trabalhos.checked = dados.trabalhos;
        }
        carregar();
        form.elements.artesao.addEventListener("change", carregar);
        form.addEventListener("submit", async function (evento) {
            evento.preventDefault();
            const botao = modal.querySelector('[type="submit"]');
            if (botao.disabled) { return; }
            botao.disabled = true;
            try {
                await salvarPermissoes(form.elements.artesao.value, {
                    perfil: form.elements.perfil.checked, trabalhos: form.elements.trabalhos.checked
                });
                modal.close();
                mostrarAviso("Permissões salvas.");
            } catch (erro) { modal.querySelector("[data-erro]").textContent = erro.message; }
            finally { botao.disabled = false; }
        });
    }
    formulario.addEventListener("click", function (evento) {
        const acao = evento.target.closest("[data-acao]")?.dataset.acao;
        if (!acao) { return; }
        if (acao === "alterar-senha") { abrirAlteracaoSenha(); }
        else if (acao === "gerenciar-permissoes") { permissoes().catch(function (erro) { mostrarAviso(erro.message); }); }
        else {
            const tipo = acao.endsWith("categoria") || acao.endsWith("categorias") ? "categorias" : "tecnicas";
            if (acao.startsWith("adicionar")) { editar(tipo); }
            else if (acao.startsWith("gerenciar")) { gerenciar(tipo); }
        }
    });
    formulario.addEventListener("reset", function (evento) {
        evento.preventDefault();
        preencher();
        feedback.textContent = "Alterações não salvas descartadas. As listas são salvas em seus próprios diálogos.";
    });
    formulario.addEventListener("submit", function (evento) {
        evento.preventDefault();
        const dados = Object.fromEntries(new FormData(formulario));
        ["notificacoes", "destaque", "recentes"].forEach(function (nome) {
            dados[nome] = formulario.elements["pref-" + nome].checked;
        });
        try {
            salvarConfiguracoes(dados);
            feedback.textContent = "Configurações salvas e aplicadas ao portal.";
        } catch (erro) { feedback.textContent = erro.message; }
    });
    preencher();
    renderizar();
}

export {montarConfiguracoes};
