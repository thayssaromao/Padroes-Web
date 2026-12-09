/*jslint browser */
/**
 * paginas/painel-liceu/formularios.js — diálogos e campos dos modais do Liceu,
 * salvamento com proteção contra envio duplo e recarga da aba atual.
 * Guia: docs/DESIGN.md.
 */

import {
    adicionarVoltarDialogo,
    criarCampoSenha,
    criarDialogo,
    html,
    mostrarAviso,
    prepararAcoes
} from "../../componentes.js";
import {estadoListagem, restaurarListagem} from "./listagem.js";
import {montarArtesaos} from "./artesaos.js";
import {montarCadastro} from "./cadastro.js";
import {montarInicio} from "./inicio.js";
import {montarPendentes} from "./pendentes.js";
import {montarPublicacoes} from "./publicacoes.js";

/**
 * Monta um diálogo usando exclusivamente a anatomia do design system.
 * O conteúdo precisa vir de html``; uma string comum aparece como texto.
 */
function dialogo(titulo, conteudo, tamanho = "medio") {
    const modal = criarDialogo(titulo, conteudo, "", {tamanho});
    adicionarVoltarDialogo(modal, function () { modal.close("voltar"); });
    return modal;
}

/** Recarrega apenas a parcial atual após uma mutação confirmada. */
async function atualizarAba() {
    const raiz = document.getElementById("conteudo");
    const marco = raiz.firstElementChild;
    const hash = window.location.hash;
    const estado = estadoListagem(raiz);
    const rolagem = {x: window.scrollX, y: window.scrollY,
        tabela: raiz.querySelector(".tabela-container")?.scrollLeft || 0};
    if (!hash.startsWith("#/painel-liceu")) {
        return;
    }
    const aba = hash.split("/")[2] || "inicio";
    const inicios = {
        artesaos: montarArtesaos,
        "cadastrar-artesao": montarCadastro,
        inicio: montarInicio,
        publicacoes: montarPublicacoes,
        "trabalhos-pendentes": montarPendentes
    };
    if (!inicios[aba]) {
        return;
    }
    const resposta = await fetch("pages/painel-liceu/" + aba + ".html");
    if (!resposta.ok) {
        throw new Error("Não foi possível atualizar a listagem.");
    }
    const html = await resposta.text();
    if (!marco.isConnected || window.location.hash !== hash) {
        return;
    }
    const parcial = document.createElement("div");
    parcial.innerHTML = html;
    // Diálogos em um fluxo continuam conectados, inclusive os suspensos.
    Array.from(raiz.childNodes).forEach(function (no) {
        if (no.nodeName !== "DIALOG") { no.remove(); }
    });
    raiz.prepend(...parcial.childNodes);
    await inicios[aba](raiz);
    restaurarListagem(raiz, estado);
    const tabela = raiz.querySelector(".tabela-container");
    if (tabela) { tabela.scrollLeft = rolagem.tabela; }
    window.scrollTo(rolagem.x, rolagem.y);
    prepararAcoes(raiz);
}

function campo(nome, rotulo, valor = "", tipo = "text", obrigatorio = false) {
    if (tipo === "password") {
        return criarCampoSenha("liceu-" + nome, nome, rotulo, obrigatorio);
    }
    return html`${[
        html`<div class="campo"><label class="campo__rotulo"`,
        html` for="liceu-${nome}">${rotulo}</label>`,
        html`<input class="campo__entrada" id="liceu-${nome}" name="${nome}"`,
        html` type="${tipo}"`,
        html` value="${valor}"${obrigatorio && html` required`}></div>`
    ]}`;
}

function areaTexto(nome, rotulo, valor = "") {
    return html`${[
        html`<div class="campo"><label class="campo__rotulo"`,
        html` for="liceu-${nome}">${rotulo}</label>`,
        html`<textarea class="campo__entrada" id="liceu-${nome}"`,
        html` name="${nome}" rows="4">`,
        html`${valor || ""}</textarea></div>`
    ]}`;
}

function selecionarCampo(nome, rotulo, opcoes, valores, multiplo = false, obrigatorio = !multiplo) {
    const itens = opcoes.map(function (valor) {
        const marcado = valores.includes(valor) && html` selected`;
        return html`<option value="${valor}"${marcado}>${valor}</option>`;
    });
    return html`${[
        html`<div class="campo"><label class="campo__rotulo"`,
        html` for="liceu-${nome}">${rotulo}</label>`,
        html`<select class="campo__entrada" id="liceu-${nome}" name="${nome}"`,
        html`${multiplo && html` multiple`}${obrigatorio && html` required`}>`,
        html`${itens}</select></div>`
    ]}`;
}

function acoesFormulario(rotulo = "Salvar alterações") {
    return html`${[
        html`<p role="alert" data-erro></p><div class="modal__acoes">`,
        html`<button type="button" class="btn btn--secundario"`,
        html` data-fechar-modal>Cancelar</button>`,
        html`<button type="submit" class="btn btn--primario">${rotulo}`,
        html`</button></div>`
    ]}`;
}

/** Evita envios duplicados e conserva os dados quando a escrita falha. */
function ligarSalvar(modal, salvar, mensagem) {
    const formulario = modal.querySelector("form");
    formulario.querySelectorAll("input[type=tel]").forEach(function (telefone) {
        telefone.addEventListener("input", function () {
            const digitos = telefone.value.replace(/\D/g, "");
            telefone.setCustomValidity(telefone.value && (digitos.length < 10
                || digitos.length > 13)
                ? "Informe um telefone válido com DDD." : "");
        });
    });
    formulario.addEventListener("submit", async function (evento) {
        evento.preventDefault();
        const botao = formulario.querySelector("[type=submit]");
        if (botao.disabled || !formulario.reportValidity()) {
            return;
        }
        botao.disabled = true;
        try {
            await salvar(formulario.elements);
            if (!modal.isConnected) {
                return;
            }
            await atualizarAba();
            modal.close("salvo");
            mostrarAviso(mensagem);
        } catch (erro) {
            const alvo = formulario.querySelector("[data-erro]");
            alvo.textContent = erro.message || "Não foi possível salvar.";
        } finally {
            botao.disabled = false;
        }
    });
}

export {
    acoesFormulario,
    areaTexto,
    atualizarAba,
    campo,
    dialogo,
    ligarSalvar,
    selecionarCampo
};
