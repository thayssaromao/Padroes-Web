/*jslint browser */
/**
 * paginas/painel-artesao/imagens.js — leitura e redução de imagens antes
 * de salvar no navegador (foto do perfil, fotos dos trabalhos e fotos do
 * carrossel da Home).
 * Guia: docs/DESIGN.md.
 */

const MAX_BYTES = 10 * 1024 * 1024;
const TIPOS_IMAGEM = ["image/jpeg", "image/png"];

/**
 * Valida (JPG/PNG de até 10 MB) e carrega o arquivo como imagem.
 * @param {File} arquivo
 * @returns {Promise<HTMLImageElement>}
 */
function abrirImagem(arquivo) {
    return new Promise(function (resolver, rejeitar) {
        if (!TIPOS_IMAGEM.includes(arquivo.type)
                || arquivo.size > MAX_BYTES) {
            rejeitar(new Error("Escolha uma imagem JPG ou PNG de até 10 MB."));
            return;
        }
        const leitor = new FileReader();
        leitor.onerror = function () {
            rejeitar(new Error("Não foi possível ler a imagem."));
        };
        leitor.onload = function () {
            const imagem = new Image();
            imagem.onerror = function () {
                rejeitar(new Error("O arquivo não contém uma imagem válida."));
            };
            imagem.onload = function () {
                resolver(imagem);
            };
            imagem.src = leitor.result;
        };
        leitor.readAsDataURL(arquivo);
    });
}

/** Reduz fotos antes de persistir no armazenamento limitado do navegador. */
async function lerImagem(arquivo) {
    const imagem = await abrirImagem(arquivo);
    const escala = Math.min(1, 1000 / Math.max(
        imagem.naturalWidth,
        imagem.naturalHeight
    ));
    const tela = document.createElement("canvas");
    tela.width = Math.max(1, Math.round(imagem.naturalWidth * escala));
    tela.height = Math.max(1, Math.round(imagem.naturalHeight * escala));
    const contexto = tela.getContext("2d");
    contexto.fillStyle = "white";
    contexto.fillRect(0, 0, tela.width, tela.height);
    contexto.drawImage(imagem, 0, 0, tela.width, tela.height);
    return tela.toDataURL("image/jpeg", 0.75);
}

export {
    abrirImagem,
    lerImagem
};
