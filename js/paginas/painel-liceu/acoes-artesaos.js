/*jslint browser */
/**
 * paginas/painel-liceu/acoes-artesaos.js — ações sobre artesãos
 * (ver perfil, editar, ativar/desativar, redefinir senha).
 * Guia: docs/DESIGN.md.
 */

import {
    abrirSubdialogo,
    criarChips,
    criarStatus,
    escaparHtml,
    prepararAcoes
} from "../../componentes.js";
import {
    buscarArtesao,
    carregarCategorias,
    salvarArtesao,
    excluirCadastroArtesao,
    trabalhosDoArtesao
} from "../../dados.js";
import {
    acoesFormulario,
    areaTexto,
    campo,
    dialogo,
    ligarSalvar,
    selecionarCampo
} from "./formularios.js";

async function verPerfilArtesao(id) {
    const marco = document.getElementById("conteudo").firstElementChild;
    const artesao = await buscarArtesao(id);
    if (!artesao || !marco.isConnected) {
        return;
    }
    dialogo(artesao.nome,
        "<div class=\"perfil-consulta__identidade\">"
        + `<img class="avatar" src="${escaparHtml(artesao.foto)}"`
        + " alt=\"\" width=\"64\" height=\"64\"><div><p>"
        + escaparHtml(artesao.empreendimento) + "</p>"
        + "<p class=\"perfil-consulta__local\">"
        + escaparHtml(artesao.cidade) + "</p></div></div>"
        + criarChips(artesao.categorias.concat(artesao.tecnicas))
        + "<p>" + escaparHtml(artesao.bio || "Perfil em elaboração.")
        + "</p><section class=\"perfil-consulta__contato\" aria-label=\"Contato\">"
        + "<h3>Contato</h3><p>"
        + escaparHtml(artesao.email) + "</p><p>"
        + escaparHtml(artesao.whatsapp || "WhatsApp não informado")
        + "</p><p>" + escaparHtml(artesao.instagram || "") + "</p></section>",
        "perfil");
}

async function editarArtesao(id) {
    const marco = document.getElementById("conteudo").firstElementChild;
    const dados = await Promise.all([buscarArtesao(id), carregarCategorias()]);
    if (!dados[0] || !marco.isConnected) {
        return;
    }
    const artesao = dados[0];
    const modal = dialogo("Editar artesão", "<form>"
        + campo("nome", "Nome completo *", artesao.nome, "text", true)
        + campo("email", "E-mail *", artesao.email, "email", true)
        + selecionarCampo("status", "Status da conta", ["ativo", "inativo"], [artesao.status])
        + campo("empreendimento", "Empreendimento", artesao.empreendimento)
        + campo("cidade", "Cidade", artesao.cidade)
        + selecionarCampo("categorias", "Categorias (selecione uma ou mais)",
            dados[1].categorias, artesao.categorias, true)
        + selecionarCampo("tecnicas", "Técnicas (selecione uma ou mais)",
            dados[1].tecnicas, artesao.tecnicas, true)
        + areaTexto("bio", "História e apresentação", artesao.bio)
        + campo("whatsapp", "WhatsApp", artesao.whatsapp, "tel")
        + campo("instagram", "Instagram / Rede social", artesao.instagram)
        + acoesFormulario() + "</form>");
    modal.querySelectorAll('[name="status"] option').forEach(function (opcao) {
        opcao.textContent = opcao.value === "ativo" ? "Ativo" : "Inativo";
    });
    ligarSalvar(modal, async function (campos) {
        if (!campos.nome.value.trim()) {
            throw new Error("Informe o nome do artesão.");
        }
        await salvarArtesao(Object.assign({}, artesao, {
            bio: campos.bio.value.trim(),
            categorias: Array.from(campos.categorias.selectedOptions,
                function (opcao) { return opcao.value; }),
            cidade: campos.cidade.value.trim(),
            email: campos.email.value.trim(),
            empreendimento: campos.empreendimento.value.trim(),
            instagram: campos.instagram.value.trim(),
            nome: campos.nome.value.trim(),
            status: campos.status.value,
            tecnicas: Array.from(campos.tecnicas.selectedOptions,
                function (opcao) { return opcao.value; }),
            whatsapp: campos.whatsapp.value.trim()
        }));
    }, "Cadastro do artesão atualizado.");
}

async function abrirMenuArtesao(id) {
    const marco = document.getElementById("conteudo").firstElementChild;
    let artesao = await buscarArtesao(id);
    if (!artesao || !marco.isConnected) { return; }
    const modal = dialogo("Acesso de " + artesao.nome, "");

    function desenhar() {
        const ativo = artesao.status === "ativo";
        modal.querySelector(".modal__corpo").innerHTML = "<p>" + criarStatus(artesao.status)
            + '</p><p>' + (ativo
                ? 'Revogar acesso torna a conta inativa, impede login e retira o perfil e os trabalhos do portal. Os dados são preservados para reativação.'
                : 'Este acesso está revogado. Restaurar acesso reativa a conta, permite login e devolve ao portal o perfil e os trabalhos publicados.') + '</p>'
            + '<p>Excluir cadastro encerra a conta e retira seu perfil e todos os trabalhos. Não há restauração pela interface.</p>'
            + '<div class="modal__acoes"><button type="button" class="btn btn--secundario" data-alterar-status>'
            + (ativo ? "Revogar acesso" : "Restaurar acesso") + '</button>'
            + '<button type="button" class="btn btn--secundario" data-senha>Redefinir senha</button>'
            + '<button type="button" class="btn btn--perigo" data-excluir-cadastro>Excluir cadastro</button></div>';
        prepararAcoes(modal);
    }
    async function atualizar() {
        artesao = await buscarArtesao(id);
        if (artesao) { desenhar(); }
    }
    desenhar();
    modal.addEventListener("click", function (evento) {
        if (evento.target.closest("[data-alterar-status]")) {
            const ativo = artesao.status === "ativo";
            abrirSubdialogo(modal, function () {
                const confirmar = dialogo(ativo ? "Revogar acesso?" : "Restaurar acesso?",
                    "<form><p>" + escaparHtml(artesao.nome) + "</p><p>"
                    + (ativo ? "A conta ficará inativa. O perfil e os trabalhos sairão do portal, mas os dados serão preservados para uma possível reativação."
                        : "A conta voltará a permitir login e os trabalhos publicados retornarão ao portal.")
                    + "</p>" + acoesFormulario(ativo ? "Revogar acesso" : "Restaurar acesso") + "</form>", "pequeno");
                ligarSalvar(confirmar, async function () {
                    await salvarArtesao(Object.assign({}, artesao, {status: ativo ? "inativo" : "ativo"}));
                }, ativo ? "Acesso revogado. A conta está inativa." : "Acesso restaurado.");
                return confirmar;
            }, {aoRetornar: atualizar});
        }
        if (evento.target.closest("[data-senha]")) {
            abrirSubdialogo(modal, function () {
                const senha = dialogo("Redefinir senha provisória", "<form>"
                    + campo("senha", "Nova senha provisória *", "", "password", true)
                    + campo("confirmar", "Confirmar senha *", "", "password", true)
                    + acoesFormulario("Redefinir senha") + "</form>", "pequeno");
                senha.querySelector("[name=senha]").minLength = 6;
                ligarSalvar(senha, async function (campos) {
                    if (campos.senha.value !== campos.confirmar.value) { throw new Error("As senhas não conferem."); }
                    await salvarArtesao(Object.assign({}, artesao, {senha: campos.senha.value}));
                }, "Senha provisória redefinida neste navegador.");
                return senha;
            });
        }
        if (evento.target.closest("[data-excluir-cadastro]")) {
            abrirSubdialogo(modal, async function () {
                const trabalhos = await trabalhosDoArtesao(id);
                const excluir = dialogo("Excluir cadastro de artesão?", "<form><p><strong>"
                    + escaparHtml(artesao.nome) + '</strong></p><p class="texto-suave">'
                    + escaparHtml(artesao.email) + '</p><p>A conta será encerrada, e o perfil e '
                    + trabalhos.length + ' trabalho(s) sairão do portal e dos painéis. Essa exclusão não pode ser desfeita pela interface.</p>'
                    + campo("senhaAdministrador", "Digite sua senha de administrador para confirmar", "", "password", true)
                    + acoesFormulario("Excluir cadastro") + "</form>", "medio");
                excluir.querySelector('[type="submit"]').classList.replace("btn--primario", "btn--perigo");
                ligarSalvar(excluir, async function (campos) {
                    await excluirCadastroArtesao(id, campos.senhaAdministrador.value);
                }, "Cadastro excluído. O acesso foi encerrado e os trabalhos foram retirados do portal.");
                return excluir;
            }, {encerrarAoSalvar: true});
        }
    });
    return modal;
}

export {
    abrirMenuArtesao,
    editarArtesao,
    verPerfilArtesao
};
