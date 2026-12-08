/*jslint browser */
/**
 * paginas/painel-liceu/carrossel.js — aba Carrossel da Home
 * (#/painel-liceu/carrossel): envio, recorte 4:3, ordem e descrição das
 * fotos, com pré-visualização do topo da Home.
 * Guia: docs/DESIGN.md.
 */

import {
    criarCarrossel,
    criarDialogo,
    escaparHtml,
    html,
    icone,
    iniciarCarrossel,
    mostrarAviso,
    prepararAcoes
} from "../../componentes.js";
import {
    MAXIMO_ALT_CARROSSEL,
    MAXIMO_FOTOS_CARROSSEL,
    carregarCarrossel,
    carregarCarrosselPadrao,
    salvarCarrossel
} from "../../dados.js";
import {confirmar} from "../painel-artesao/compartilhado.js";
import {abrirImagem} from "../painel-artesao/imagens.js";

const LARGURA_SAIDA = 1200;
const ALTURA_SAIDA = 900;
const PROPORCAO = 3 / 4;
const ZOOM_MAXIMO = 4;
const PASSO_ZOOM = 0.1;
const PASSO_TECLADO = 10;

/**
 * Modal de recorte 4:3: arrastar (mouse, toque ou setas) e zoom.
 * @param {HTMLImageElement} imagem imagem original já carregada
 * @returns {Promise<string|null>} JPEG 1200×900 em data URL, ou null
 */
function recortarImagem(imagem) {
    return new Promise(function (resolver) {
        const modal = criarDialogo(
            "Ajustar recorte",
            html`${[
                html`<p class="modal__descricao" id="recorte-ajuda">`,
                html`Arraste a imagem para posicioná-la e use o zoom para`,
                html` ajustar. `,
                html`No teclado, use as setas para mover e + ou − para o zoom.`,
                html` `,
                html`Só a área dentro da moldura aparece no carrossel.</p>`,
                html`<div class="recorte" tabindex="0" role="group"`,
                html` aria-roledescription="área de recorte"`,
                html` aria-label="Recorte 4:3 da foto"`,
                html` aria-describedby="recorte-ajuda" data-recorte>`,
                html`<img class="recorte__imagem" src="${imagem.src}" alt=""`,
                html` width="${imagem.naturalWidth}"`,
                html` height="${imagem.naturalHeight}" draggable="false">`,
                html`</div>`,
                html`<div class="campo recorte__zoom">`,
                html`<label for="recorte-zoom" class="campo__rotulo">Zoom`,
                html`</label>`,
                html`<input type="range" id="recorte-zoom" min="1"`,
                html` max="${ZOOM_MAXIMO}" step="0.05" value="1" data-zoom>`,
                html`</div>`
            ]}`,
            html`${[
                html`<button type="button" class="btn btn--secundario"`,
                html` data-fechar-modal>Cancelar</button>`,
                html`<button type="button" class="btn btn--primario"`,
                html` data-aplicar-recorte>`,
                html`${icone("lucide:crop")}Usar recorte</button>`
            ]}`
        );
        modal.classList.add("modal--recorte");
        const moldura = modal.querySelector("[data-recorte]");
        const foto = moldura.querySelector("img");
        const zoom = modal.querySelector("[data-zoom]");
        const largura = imagem.naturalWidth;
        const altura = imagem.naturalHeight;
        // Maior recorte 4:3 que cabe na imagem (zoom 1), em px originais.
        const larguraBase = Math.min(largura, altura / PROPORCAO);
        const recorte = {
            esquerda: 0,
            largura: larguraBase,
            topo: 0
        };
        let resultado = null;
        let ponteiro;

        recorte.esquerda = (largura - recorte.largura) / 2;
        recorte.topo = (altura - recorte.largura * PROPORCAO) / 2;

        function limitar() {
            recorte.esquerda = Math.min(
                Math.max(0, recorte.esquerda),
                largura - recorte.largura
            );
            recorte.topo = Math.min(
                Math.max(0, recorte.topo),
                altura - recorte.largura * PROPORCAO
            );
        }

        function desenhar() {
            const escala = moldura.clientWidth / recorte.largura;
            if (!escala) {
                return;
            }
            foto.style.width = (largura * escala) + "px";
            foto.style.transform = "translate("
                + (-recorte.esquerda * escala) + "px, "
                + (-recorte.topo * escala) + "px)";
        }

        function aplicarZoom(valor) {
            const nivel = Math.min(ZOOM_MAXIMO, Math.max(1, valor));
            const centroX = recorte.esquerda + recorte.largura / 2;
            const centroY = recorte.topo + recorte.largura * PROPORCAO / 2;
            recorte.largura = larguraBase / nivel;
            recorte.esquerda = centroX - recorte.largura / 2;
            recorte.topo = centroY - recorte.largura * PROPORCAO / 2;
            zoom.value = String(nivel);
            limitar();
            desenhar();
        }

        /** Desloca a imagem na tela (px da moldura). */
        function mover(deslocamentoX, deslocamentoY) {
            const escala = moldura.clientWidth / recorte.largura;
            recorte.esquerda -= deslocamentoX / escala;
            recorte.topo -= deslocamentoY / escala;
            limitar();
            desenhar();
        }

        moldura.addEventListener("pointerdown", function (evento) {
            ponteiro = {
                id: evento.pointerId,
                x: evento.clientX,
                y: evento.clientY
            };
            moldura.setPointerCapture(evento.pointerId);
            moldura.classList.add("recorte--arrastando");
        });
        moldura.addEventListener("pointermove", function (evento) {
            if (!ponteiro || ponteiro.id !== evento.pointerId) {
                return;
            }
            mover(evento.clientX - ponteiro.x, evento.clientY - ponteiro.y);
            ponteiro.x = evento.clientX;
            ponteiro.y = evento.clientY;
        });
        ["pointerup", "pointercancel"].forEach(function (tipo) {
            moldura.addEventListener(tipo, function () {
                ponteiro = undefined;
                moldura.classList.remove("recorte--arrastando");
            });
        });
        moldura.addEventListener("wheel", function (evento) {
            evento.preventDefault();
            aplicarZoom(Number(zoom.value) - Math.sign(evento.deltaY)
                * PASSO_ZOOM);
        }, {passive: false});
        moldura.addEventListener("keydown", function (evento) {
            const passo = PASSO_TECLADO * (evento.shiftKey ? 4 : 1);
            const acoes = {
                "+": function () {
                    aplicarZoom(Number(zoom.value) + PASSO_ZOOM);
                },
                "-": function () {
                    aplicarZoom(Number(zoom.value) - PASSO_ZOOM);
                },
                "=": function () {
                    aplicarZoom(Number(zoom.value) + PASSO_ZOOM);
                },
                ArrowDown: function () {
                    mover(0, passo);
                },
                ArrowLeft: function () {
                    mover(-passo, 0);
                },
                ArrowRight: function () {
                    mover(passo, 0);
                },
                ArrowUp: function () {
                    mover(0, -passo);
                }
            };
            if (acoes[evento.key]) {
                evento.preventDefault();
                acoes[evento.key]();
            }
        });
        zoom.addEventListener("input", function () {
            aplicarZoom(Number(zoom.value));
        });

        const observador = new ResizeObserver(desenhar);
        observador.observe(moldura);

        modal.querySelector("[data-aplicar-recorte]").addEventListener(
            "click",
            function () {
                const tela = document.createElement("canvas");
                tela.width = LARGURA_SAIDA;
                tela.height = ALTURA_SAIDA;
                const contexto = tela.getContext("2d");
                contexto.fillStyle = "white";
                contexto.fillRect(0, 0, tela.width, tela.height);
                contexto.drawImage(
                    imagem,
                    recorte.esquerda,
                    recorte.topo,
                    recorte.largura,
                    recorte.largura * PROPORCAO,
                    0,
                    0,
                    tela.width,
                    tela.height
                );
                resultado = tela.toDataURL("image/jpeg", 0.8);
                modal.close();
            }
        );
        modal.addEventListener("close", function () {
            observador.disconnect();
            resolver(resultado);
        });
        desenhar();
        moldura.focus();
    });
}

/**
 * Linha da lista: miniatura, descrição opcional e ações da foto.
 * @param {{src: string, alt: string}} foto
 * @param {number} indice
 * @param {number} total
 * @returns {string}
 */
function criarItemFoto(foto, indice, total) {
    const numero = indice + 1;
    const id = "carrossel-alt-" + numero;
    function botao(acao, nome, rotulo, desabilitado) {
        return (
            "<button type=\"button\" class=\"btn btn--icone\""
            + " data-foto-acao=\"" + acao + "\" aria-label=\"" + rotulo
            + " a foto " + numero + "\" title=\"" + rotulo + "\""
            + (desabilitado ? " disabled" : "") + ">" + icone(nome)
            + "</button>"
        );
    }
    return (
        "<li class=\"carrossel-foto\" data-indice=\"" + indice + "\">"
        + "<img class=\"carrossel-foto__miniatura\" src=\""
        + escaparHtml(foto.src) + "\" alt=\"Miniatura da foto " + numero
        + "\" width=\"160\" height=\"120\">"
        + "<div class=\"carrossel-foto__campos\">"
        + "<p class=\"carrossel-foto__titulo\">Foto " + numero
        + (numero === 1 ? " <span class=\"texto-suave\">· exibida primeiro"
            + "</span>" : "") + "</p>"
        + "<div class=\"campo\"><label for=\"" + id + "\""
        + " class=\"campo__rotulo\">Descrição da imagem (opcional)</label>"
        + "<input type=\"text\" id=\"" + id + "\" class=\"campo__entrada\""
        + " maxlength=\"" + MAXIMO_ALT_CARROSSEL + "\" value=\""
        + escaparHtml(foto.alt || "") + "\""
        + " placeholder=\"Ex.: Artesã modelando uma peça de cerâmica\""
        + " data-alt></div></div>"
        + "<div class=\"carrossel-foto__acoes\">"
        + botao("subir", "lucide:arrow-up", "Mover para cima", indice === 0)
        + botao("descer", "lucide:arrow-down", "Mover para baixo",
                indice === total - 1)
        + botao("trocar", "lucide:crop", "Trocar e recortar", false)
        + botao("remover", "lucide:trash-2", "Remover", total === 1)
        + "</div></li>"
    );
}

/**
 * Aba Carrossel da Home: lista editável e pré-visualização.
 * @param {HTMLElement} raiz o <main id="conteudo"> com a parcial
 */
async function montarCarrossel(raiz) {
    const marco = raiz.firstElementChild;
    const [salvas, padrao] = await Promise.all([
        carregarCarrossel(),
        carregarCarrosselPadrao()
    ]);
    if (!marco.isConnected) {
        return;
    }
    const formulario = raiz.querySelector("[data-form-carrossel]");
    const lista = raiz.querySelector("[data-lista-fotos]");
    const entrada = raiz.querySelector("[data-foto-entrada]");
    const adicionar = raiz.querySelector("[data-adicionar-foto]");
    const contador = raiz.querySelector("[data-contador]");
    const feedback = raiz.querySelector("[data-carrossel-feedback]");
    const previa = raiz.querySelector("[data-previa-carrossel]");
    let fotos = structuredClone(salvas);
    let substituir = -1;
    let salvo;

    function estado(lista = fotos) {
        return JSON.stringify(lista.map(function (foto) {
            return {alt: (foto.alt || "").trim(), src: foto.src};
        }));
    }

    function renderizarPrevia() {
        if (!fotos.length) {
            previa.innerHTML = "<p class=\"previa-inicio__vazio\">"
                + "Adicione ao menos uma foto.</p>";
            return;
        }
        previa.innerHTML = criarCarrossel(
            fotos,
            "Pré-visualização do carrossel da Home"
        );
        iniciarCarrossel(previa.firstElementChild);
    }

    /** Redesenha lista e prévia; foco opcional após a mudança. */
    function renderizar(foco) {
        lista.innerHTML = fotos.map(function (foto, indice) {
            return criarItemFoto(foto, indice, fotos.length);
        }).join("");
        prepararAcoes(lista);
        contador.textContent = fotos.length + " de "
            + MAXIMO_FOTOS_CARROSSEL + " fotos";
        adicionar.disabled = fotos.length >= MAXIMO_FOTOS_CARROSSEL;
        renderizarPrevia();
        feedback.textContent = "";
        if (foco) {
            const alvo = lista.querySelector(foco);
            if (alvo && !alvo.disabled) {
                alvo.focus();
            } else {
                adicionar.focus();
            }
        }
    }

    function escolherArquivo(indice) {
        substituir = indice;
        entrada.click();
    }

    function mover(indice, destino) {
        const [foto] = fotos.splice(indice, 1);
        fotos.splice(destino, 0, foto);
        // Nas pontas, o botão usado fica desabilitado; foca o oposto.
        const subiu = destino < indice;
        const acao = (subiu && destino > 0)
                || (!subiu && destino === fotos.length - 1)
            ? "subir" : "descer";
        renderizar("[data-indice=\"" + destino + "\"] [data-foto-acao=\""
            + acao + "\"]");
        mostrarAviso("Foto movida para a posição " + (destino + 1) + ".");
    }

    lista.addEventListener("input", function (evento) {
        const campo = evento.target.closest("[data-alt]");
        if (!campo) {
            return;
        }
        const indice = Number(campo.closest("[data-indice]").dataset.indice);
        fotos[indice].alt = campo.value;
        const imagem = previa.querySelectorAll(".carrossel__slide img")[indice];
        if (imagem) {
            imagem.alt = campo.value.trim();
        }
    });

    lista.addEventListener("click", function (evento) {
        const botao = evento.target.closest("[data-foto-acao]");
        if (!botao || botao.disabled) {
            return;
        }
        const indice = Number(botao.closest("[data-indice]").dataset.indice);
        const acoes = {
            descer: function () {
                mover(indice, indice + 1);
            },
            remover: function () {
                fotos.splice(indice, 1);
                renderizar("[data-indice=\""
                    + Math.min(indice, fotos.length - 1)
                    + "\"] [data-foto-acao=\"remover\"]");
                mostrarAviso("Foto " + (indice + 1) + " removida.");
            },
            subir: function () {
                mover(indice, indice - 1);
            },
            trocar: function () {
                escolherArquivo(indice);
            }
        };
        acoes[botao.dataset.fotoAcao]();
    });

    adicionar.addEventListener("click", function () {
        escolherArquivo(-1);
    });

    entrada.addEventListener("change", async function () {
        const arquivo = entrada.files[0];
        const indice = substituir;
        entrada.value = "";
        if (!arquivo) {
            return;
        }
        try {
            const recorte = await recortarImagem(await abrirImagem(arquivo));
            if (!recorte || !marco.isConnected) {
                return;
            }
            if (indice >= 0 && fotos[indice]) {
                fotos[indice].src = recorte;
                renderizar("[data-indice=\"" + indice + "\"] [data-alt]");
                mostrarAviso("Foto " + (indice + 1) + " substituída.");
            } else if (fotos.length < MAXIMO_FOTOS_CARROSSEL) {
                fotos.push({alt: "", src: recorte});
                renderizar("[data-indice=\"" + (fotos.length - 1)
                    + "\"] [data-alt]");
                mostrarAviso("Foto adicionada ao carrossel.");
            }
        } catch (erro) {
            mostrarAviso(erro.message);
        }
    });

    raiz.querySelector("[data-restaurar]").addEventListener(
        "click",
        async function () {
            if (estado() !== estado(padrao) && !await confirmar(
                "Restaurar fotos padrão?",
                "As fotos da lista serão substituídas pelas fotos padrão do "
                + "Portal. A Home só muda depois de salvar.",
                "Restaurar"
            )) {
                return;
            }
            fotos = structuredClone(padrao);
            renderizar();
            mostrarAviso("Fotos padrão restauradas. Salve para aplicar.");
        }
    );

    raiz.querySelector("[data-cancelar]").addEventListener(
        "click",
        async function () {
            if (estado() !== salvo && !await confirmar(
                "Descartar alterações?",
                "As alterações não salvas do carrossel serão descartadas.",
                "Descartar"
            )) {
                return;
            }
            fotos = JSON.parse(salvo);
            renderizar();
            mostrarAviso("Alterações descartadas.");
        }
    );

    formulario.addEventListener("submit", async function (evento) {
        evento.preventDefault();
        const botao = formulario.querySelector("[type=\"submit\"]");
        if (botao.disabled) {
            return;
        }
        if (!fotos.length) {
            feedback.textContent = "Adicione ao menos uma foto.";
            adicionar.focus();
            return;
        }
        feedback.textContent = "";
        botao.disabled = true;
        try {
            fotos = await salvarCarrossel(fotos);
            salvo = estado();
            mostrarAviso("Carrossel da página inicial atualizado.");
        } catch (erro) {
            feedback.textContent = erro.message
                || "Não foi possível salvar o carrossel.";
        } finally {
            botao.disabled = false;
        }
    });

    salvo = estado();
    renderizar();
}

export {
    montarCarrossel
};
