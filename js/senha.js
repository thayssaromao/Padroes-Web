/*jslint browser */
import {alterarSenha} from "./dados.js";
import {criarCampoSenha, criarDialogo, html, mostrarAviso} from "./componentes.js";

/** Troca autenticada disponível aos dois papéis, com confirmação e feedback. */
function abrirAlteracaoSenha() {
    const modal = criarDialogo("Alterar senha", html`<form class="pilha" id="alterar-senha-form">
        ${criarCampoSenha("senha-atual", "atual", "Senha atual", true)}
        ${criarCampoSenha("senha-nova", "nova", "Nova senha", true)}
        ${criarCampoSenha("senha-confirmar", "confirmar", "Confirmar nova senha", true)}
        <p>Use de 8 a 12 caracteres, com número e símbolo.</p><p role="status" data-erro></p></form>`,
        html`<button type="button" class="btn btn--secundario" data-fechar-modal>Cancelar</button>
        <button type="submit" form="alterar-senha-form" class="btn btn--primario">Salvar senha</button>`);
    modal.querySelector("form").addEventListener("submit", async function (evento) {
        evento.preventDefault();
        const botao = modal.querySelector('[type="submit"]');
        if (botao.disabled) { return; }
        botao.disabled = true;
        const valores = new FormData(evento.currentTarget);
        try {
            await alterarSenha(valores.get("atual"), valores.get("nova"), valores.get("confirmar"));
            modal.close("salvo");
            mostrarAviso("Senha alterada.");
        } catch (erro) {
            modal.querySelector("[data-erro]").textContent = erro.message;
        } finally {
            botao.disabled = false;
        }
    });
    return modal;
}

export {abrirAlteracaoSenha};
