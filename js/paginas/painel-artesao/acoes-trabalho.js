/*jslint browser */
/**
 * paginas/painel-artesao/acoes-trabalho.js — ações sobre um trabalho
 * (editar, menu, motivo da rejeição, enviar para análise).
 * Guia: docs/DESIGN.md.
 */

import {
    criarStatus,
    html,
    mostrarAviso
} from "../../componentes.js";
import {
    excluirTrabalho,
    salvarTrabalho
} from "../../dados.js";
import {
    confirmar,
    dialogo
} from "./compartilhado.js";

/**
 * Abre a edição de um trabalho.
 * @param {object} trabalho
 */
function editarTrabalho(trabalho) {
    if (["em-analise", "reenviado"].includes(trabalho.status)) {
        mostrarAviso(
            "Aguarde a análise do Liceu antes de editar este trabalho."
        );
        return;
    }
    window.location.hash = "#/painel-artesao/novo-trabalho?id="
        + encodeURIComponent(trabalho.id);
}

function abrirMenuTrabalho(trabalho, aoMudar) {
    const editavel = !["em-analise", "reenviado"].includes(trabalho.status);
    const publicado = trabalho.status === "publicado";
    const linkPortal = "#/produto?id=" + encodeURIComponent(trabalho.id);
    const podeExcluir = ["rascunho", "rejeitado"].includes(trabalho.status);
    const modal = dialogo(
        trabalho.titulo,
        html`<p>${criarStatus(trabalho.status)}</p>`,
        html`${[
            publicado && html`${[
                html`<a class="btn btn--secundario" href="${linkPortal}">`,
                html`Ver no portal</a>`
            ]}`,
            editavel && html`${[
                html`<button type="button" class="btn btn--secundario"`,
                html` data-editar>Editar</button>`
            ]}`,
            html`<button type="button" class="btn btn--secundario"`,
            html` data-duplicar>Duplicar</button>`,
            trabalho.status === "rascunho" && html`${[
                html`<button type="button" class="btn btn--primario"`,
                html` data-enviar>Enviar para análise</button>`
            ]}`,
            podeExcluir && html`${[
                html`<button type="button" class="btn btn--perigo"`,
                html` data-excluir>Excluir</button>`
            ]}`
        ]}`
    );
    modal.querySelector(".modal__acoes").classList.add("modal__acoes--grade");
    modal.addEventListener("click", async function (evento) {
        const botao = evento.target.closest("button");
        if (!botao || botao.disabled) {
            return;
        }
        try {
            if (botao.hasAttribute("data-editar")) {
                modal.close();
                editarTrabalho(trabalho);
            } else if (botao.hasAttribute("data-duplicar")) {
                botao.disabled = true;
                const copia = Object.assign({}, trabalho, {
                    atualizadoEm: new Date().toISOString(),
                    destaque: false,
                    enviadoEm: null,
                    id: undefined,
                    motivoRejeicao: null,
                    publicadoEm: null,
                    status: "rascunho",
                    titulo: trabalho.titulo + " (cópia)"
                });
                await salvarTrabalho(copia);
                modal.close();
                mostrarAviso("Trabalho duplicado como rascunho.");
                await aoMudar();
            } else if (botao.hasAttribute("data-enviar")) {
                await enviarParaAnalise(trabalho, aoMudar, modal);
            } else if (botao.hasAttribute("data-excluir")) {
                if (await confirmar("Excluir trabalho?", trabalho.titulo
                        + " será excluído deste navegador.", "Excluir", modal)) {
                    await excluirTrabalho(trabalho.id);
                    mostrarAviso("Trabalho excluído.");
                    await aoMudar();
                }
            }
        } catch (erro) {
            mostrarAviso(erro.message || "Não foi possível concluir a ação.");
            botao.disabled = false;
        }
    });
}

function verMotivo(trabalho) {
    const modal = dialogo(
        "Motivo da rejeição",
        html`${[
            html`<div class="pilha"><h3>${trabalho.titulo}</h3>`,
            html`<p>${trabalho.motivoRejeicao || "Nenhum motivo informado."}`,
            html`</p></div>`
        ]}`,
        html`${[
            html`<button type="button" class="btn btn--secundario"`,
            html` data-fechar-modal>Voltar</button>`,
            html`<button type="button" class="btn btn--primario"`,
            html` data-editar>Editar e reenviar</button>`
        ]}`
    );
    modal.querySelector("[data-editar]").addEventListener("click", function () {
        modal.close();
        editarTrabalho(trabalho);
    });
}

async function enviarParaAnalise(trabalho, aoMudar, anterior) {
    if (!trabalho.titulo.trim() || !trabalho.categorias.length || !trabalho.tecnicas.length) {
        mostrarAviso("Complete nome, categoria e técnica antes de enviar.");
        if (anterior) { anterior.close(); }
        editarTrabalho(trabalho);
        return;
    }
    if (!await confirmar("Enviar para análise?", trabalho.titulo
            + " será analisado pelo Liceu antes da publicação.", "Enviar", anterior)) {
        return;
    }
    try {
        await salvarTrabalho(Object.assign({}, trabalho, {
            enviadoEm: new Date().toISOString(),
            motivoRejeicao: null,
            status: trabalho.motivoRejeicao ? "reenviado" : "em-analise"
        }));
        mostrarAviso("Trabalho enviado para análise.");
        await aoMudar();
    } catch (erro) {
        mostrarAviso(erro.message || "Não foi possível enviar o trabalho.");
    }
}

export {
    abrirMenuTrabalho,
    editarTrabalho,
    enviarParaAnalise,
    verMotivo
};
