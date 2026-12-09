/*jslint browser */
import {prepararSeletores} from "./seletores.js";
/**
 * componentes.js — componentes reutilizáveis (geram HTML ou ligam eventos).
 * Guia visual: docs/DESIGN.md §5 e §8.
 */

const STATUS = Object.freeze({
    "ativo": {icone: "lucide:circle-check", texto: "Ativo"},
    "em-analise": {icone: "lucide:clock", texto: "Em análise"},
    "inativo": {icone: "lucide:circle-x", texto: "Inativo"},
    "oculto": {icone: "lucide:eye-off", texto: "Oculto pelo Liceu"},
    "publicado": {icone: "lucide:circle-check", texto: "Publicado"},
    "rascunho": {icone: "lucide:file-text", texto: "Rascunho"},
    "reenviado": {icone: "lucide:refresh-cw", texto: "Reenviado"},
    "rejeitado": {icone: "lucide:circle-x", texto: "Rejeitado"}
});

const INTERVALO_CARROSSEL = 6000;
const senhasPreparadas = new WeakSet();
const dialogosSuspensos = new WeakSet();
const modaisPreparados = new WeakSet();
let numeroDialogo = 0;

// Compatibilidade das páginas antigas com os ícones aprovados no design system.
const ICONES_PADRAO = Object.freeze({
    "akar-icons:light-bulb": "lucide:lightbulb",
    "boxicons:user": "lucide:user",
    "bx:shopping-bag": "lucide:shopping-bag",
    "solar:bag-4-bold": "lucide:shopping-bag",
    "solar:buildings-2-bold": "lucide:landmark",
    "solar:user-bold": "lucide:user",
    "uix-sharp:greek-temple": "lucide:landmark"
});

const ENTIDADES = Object.freeze({
    "&": "&amp;",
    "'": "&#39;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;"
});

/**
 * Escapa texto para inserir com segurança em innerHTML.
 * @param {string} texto
 * @returns {string}
 */
function escaparHtml(texto) {
    return String(texto ?? "").replace(/[&<>"']/g, function (caractere) {
        return ENTIDADES[caractere];
    });
}

/**
 * Pedaços de HTML montados pelo template `html`, que já escapou os dados.
 * Só este módulo marca um valor como seguro, então não dá para "fingir"
 * um HtmlSeguro de fora. Ao ser concatenado com uma string, o valor vira o
 * próprio HTML (toString).
 * @typedef {{toString: function(): string}} HtmlSeguro
 */
const htmlSeguro = new WeakSet();

/** @returns {HtmlSeguro} */
function marcarSeguro(texto) {
    const valor = Object.freeze({
        toString: function () {
            return texto;
        }
    });
    htmlSeguro.add(valor);
    return valor;
}

/**
 * Converte um valor para HTML: HtmlSeguro entra como está, listas são
 * juntadas e qualquer outra coisa é escapada (vira texto).
 * @param {*} valor
 * @returns {string}
 */
function paraHtml(valor) {
    if (htmlSeguro.has(valor)) {
        return String(valor);
    }
    if (Array.isArray(valor)) {
        return valor.map(paraHtml).join("");
    }
    if (valor === null || valor === undefined || valor === false) {
        return "";
    }
    return escaparHtml(valor);
}

/**
 * Template para montar HTML sem risco de XSS. Todo valor dentro de ${...}
 * é escapado, a não ser que já seja um HtmlSeguro (outro html`...`,
 * icone(), criarStatus()...). Exemplo:
 *
 *     html`<p>${artesao.nome}</p>${icone("lucide:user")}`
 *
 * Se o nome for "<script>", ele aparece como texto na tela.
 * Valores null, undefined e false não aparecem.
 * @returns {HtmlSeguro}
 */
function html(partes, ...valores) {
    let texto = partes[0];
    valores.forEach(function (valor, indice) {
        texto += paraHtml(valor) + partes[indice + 1];
    });
    return marcarSeguro(texto);
}

/**
 * Ícone Iconify decorativo.
 * @param {string} nome ex.: "lucide:house"
 * @returns {HtmlSeguro}
 */
function icone(nome) {
    const padrao = ICONES_PADRAO[nome] || nome;
    return html`${[
        html`<iconify-icon icon="${padrao}" aria-hidden="true" noobserver>`,
        html`</iconify-icon>`
    ]}`;
}

/**
 * Aplica os ícones aprovados às parciais HTML de páginas ainda não migradas.
 * @param {HTMLElement} raiz conteúdo recém-carregado
 */
function padronizarIcones(raiz) {
    raiz.querySelectorAll("iconify-icon[icon]").forEach(function (elemento) {
        const padrao = ICONES_PADRAO[elemento.getAttribute("icon")];
        if (padrao) {
            elemento.setAttribute("icon", padrao);
        }
    });
}

/** Aceita o formato singular anterior e as listas da base atual. */
function classificacoesDoTrabalho(trabalho) {
    return (trabalho.tecnicas || [trabalho.tecnica]).concat(
        trabalho.categorias || [trabalho.categoria]
    ).filter(Boolean);
}

/**
 * Badge de status (§5.4).
 * @param {string} status chave de STATUS
 * @returns {HtmlSeguro}
 */
function criarStatus(status) {
    const info = STATUS[status] ?? {icone: "lucide:circle", texto: status};
    return html`${[
        html`<span class="status" data-status="${status}">`,
        html`${icone(info.icone)}${info.texto}</span>`
    ]}`;
}

/** Registro semântico: a mesma ação mantém o mesmo ícone em toda a UI. */
const ACOES = Object.freeze([
    [/^(editar|corrigir)/i, "pencil"],
    [/^(confirmar rejei|rejeitar)/i, "circle-x"],
    [/^(aprovar|publicar|republicar)/i, "circle-check"],
    [/^(enviar|reenviar)/i, "send"],
    [/^(excluir|remover)/i, "trash-2"],
    [/^duplicar/i, "copy"],
    [/^ocultar/i, "eye-off"],
    [/^(salvar|cadastrar$)/i, "check"],
    [/^(cancelar|descartar|limpar)/i, "x"],
    [/^voltar ao portal/i, "external-link"],
    [/^(voltar|retornar)/i, "arrow-left"],
    [/^(adicionar|cadastrar novo|nova publica|novo trabalho)/i, "plus"],
    [/^(analisar|ver trabalhos pendentes)/i, "file-search"],
    [/^(ver no portal)/i, "external-link"],
    [/^(ver em grade|visualiza.*grade)/i, "layout-grid"],
    [/^(ver em lista|visualiza.*lista)/i, "list"],
    [/^(ver perfil|visualizar|ver publica)/i, "eye"],
    [/^(ver motivo|saber mais)/i, "info"],
    [/^(filtrar|aplicar filtros)/i, "sliders-horizontal"],
    [/^(redefinir senha|alterar senha)/i, "key-round"],
    [/^(gerenciar permiss)/i, "lock"],
    [/^(gerenciar categor|gerenciar t)/i, "list"],
    [/^(meu perfil|minha conta)/i, "user"],
    [/^sair/i, "log-out"],
    [/^entrar/i, "log-in"]
]);

function iconeAcao(texto) {
    const regra = ACOES.find(function (item) {
        return item[0].test(texto.trim());
    });
    return regra ? "lucide:" + regra[1] : "";
}

/** Texto deve ser explícito: o helper nunca troca o nome de uma ação. */
function conteudoAcao(texto) {
    const nome = iconeAcao(texto);
    return html`${nome && icone(nome)}${texto}`;
}

/** A mesma categoria/técnica conserva sua cor em cards, filtros e painéis. */
function corChip(texto) {
    const grupos = [
        ["Decoração", "Macramê", "Cestaria"],
        ["Utilitários", "Cerâmica"],
        ["Acessórios", "Bordado"],
        ["Organização", "Crochê"],
        ["Arte em tecido", "Madeira"],
        ["Outros", "Patchwork", "Fibras naturais"]
    ];
    const cores = ["turquesa", "rosa", "amarelo", "azul", "verde", "violeta"];
    const indice = grupos.findIndex(function (grupo) {
        return grupo.includes(texto.trim());
    });
    return cores[indice < 0 ? 0 : indice];
}

/** Aplica cores de assunto às etiquetas, inclusive em prévias dinâmicas. */
function prepararChips(raiz) {
    raiz.querySelectorAll(".chip, .filtro-chip:not(.catalogo-favoritos)").forEach(
        function (chip) {
            chip.dataset.cor = corChip(chip.textContent);
        }
    );
}

/** Migra ações existentes sem alterar handlers, texto ou semântica. */
function prepararAcoes(raiz) {
    prepararSeletores(raiz);
    prepararChips(raiz);
    padronizarIcones(raiz);
    raiz.querySelectorAll("iconify-icon").forEach(function (elemento) {
        if (!elemento.hasAttribute("noobserver")) {
            elemento.setAttribute("noobserver", "");
        }
    });
    raiz.querySelectorAll("button, a.btn, a.link-seta").forEach(
        function (botao) {
            if (botao.hasAttribute("data-alternar-senha")) {
                return;
            }
            const texto = botao.textContent.trim();
            const rotulo = botao.getAttribute("aria-label")
                || botao.getAttribute("title") || texto;
            if (!texto && rotulo) {
                botao.setAttribute("aria-label", rotulo);
                botao.setAttribute("title", rotulo);
            }
            if (botao.classList.contains("modal__fechar")) {
                botao.setAttribute("title", rotulo || "Fechar");
            }
            if (botao.matches(".chip__remover, .miniatura__remover")) {
                return;
            }
            const nome = iconeAcao(texto || rotulo);
            if (!nome || botao.classList.contains("paginacao__botao")) {
                return;
            }
            const desenho = botao.querySelector("iconify-icon, svg");
            if (desenho && desenho.localName === "iconify-icon") {
                const primeiro = Array.from(botao.childNodes).find(
                    function (node) {
                        return node.nodeType === Node.ELEMENT_NODE
                            || node.textContent.trim();
                    }
                );
                if (primeiro !== desenho) {
                    // Reconectar um custom element pode invalidar seu SVG.
                    desenho.remove();
                    botao.insertAdjacentHTML("afterbegin", icone(nome));
                } else if (desenho.getAttribute("icon") !== nome) {
                    desenho.setAttribute("icon", nome);
                }
            } else if (desenho) {
                desenho.remove();
                botao.insertAdjacentHTML("afterbegin", icone(nome));
            } else {
                botao.insertAdjacentHTML("afterbegin", icone(nome));
            }
        }
    );
}

/** Campo reutilizável para senhas provisórias e suas confirmações. */
function criarCampoSenha(id, nome, rotulo, obrigatorio = false) {
    // Uma lista de pedaços html`` vira um HtmlSeguro só.
    return html`${[
        html`<div class="campo"><label class="campo__rotulo"`,
        html` for="${id}">${rotulo}</label>`,
        html`<div class="campo__grupo">${icone("lucide:lock")}`,
        html`<input class="campo__entrada campo__entrada--senha" id="${id}"`,
        html` name="${nome}"`,
        html` type="password" autocomplete="new-password"`,
        html` minlength="6"${obrigatorio && html` required`}>`,
        html`<button type="button" class="btn btn--icone"`,
        html` data-alternar-senha="${id}"`,
        html` aria-label="Mostrar senha" title="Mostrar senha"`,
        html` aria-pressed="false">`,
        html`${icone("lucide:eye-off")}</button></div></div>`
    ]}`;
}

/** Conteúdo compartilhado de visualização e análise de trabalhos. */
function criarDetalhesTrabalho(trabalho) {
    const imagens = trabalho.imagens && trabalho.imagens.length
        ? trabalho.imagens : ["assets/img/avatar-padrao.jpg"];
    const galeria = imagens.map(function (imagem, indice) {
        return html`${[
            html`<img src="${imagem}"`,
            html` alt="${trabalho.titulo} — foto ${indice + 1}"`,
            html` width="640" height="480" loading="lazy">`
        ]}`;
    });
    const preco = trabalho.preco === null || trabalho.preco === undefined
        ? "Sob consulta" : Number(trabalho.preco).toLocaleString(
            "pt-BR", {currency: "BRL", style: "currency"}
        );
    const dados = [
        ["layers", "Materiais", trabalho.materiais || "Não informado"],
        ["ruler", "Dimensões", trabalho.dimensoes || "Não informado"],
        ["banknote", "Preço", preco]
    ];
    const metadados = dados.map(function (item) {
        return html`${[
            html`<div><dt>${icone("lucide:" + item[0])}${item[1]}</dt>`,
            html`<dd>${item[2]}</dd></div>`
        ]}`;
    });
    return html`${[
        html`<div class="detalhe-trabalho">`,
        html`<div class="detalhe-trabalho__galeria"`,
        html` role="group" aria-label="Imagens do trabalho">${galeria}</div>`,
        html`<div class="pilha"><p class="linha">${icone("lucide:user")}`,
        html`<strong>Artesão</strong> `,
        html`${trabalho.artesaoNome || "Não informado"}</p>`,
        html`<p>${criarStatus(trabalho.status)}</p>`,
        criarChips(classificacoesDoTrabalho(trabalho)),
        html`<div class="pilha"><h3>Descrição</h3>`,
        html`<p>${trabalho.descricao || "Não informada"}</p></div>`,
        html`<dl class="detalhe-trabalho__metadados">${metadados}</dl></div>`,
        html`</div>`
    ]}`;
}

/**
 * Lista de chips estáticos (§5.3).
 * @param {string[]} itens
 * @returns {HtmlSeguro}
 */
function criarChips(itens) {
    const chips = itens.map(function (item) {
        return html`<li class="chip" data-cor="${corChip(item)}">${item}</li>`;
    });
    return html`<ul class="chips">${chips}</ul>`;
}

/**
 * Card de produto/trabalho (§5.5).
 * @param {object} trabalho registro de data/banco.json (trabalhos)
 * @param {object} [opcoes]
 * @param {boolean} [opcoes.favorito=true] mostra o botão de favorito
 * @param {boolean} [opcoes.status=false] mostra o badge de status
 * @param {HtmlSeguro} [opcoes.acoes] HTML extra no rodapé do card, montado
 *     com html``. Uma string comum aparece como texto.
 * @param {string} [opcoes.href] link do título
 * @returns {string}
 */
function criarCardProduto(trabalho, opcoes = {}) {
    const href = opcoes.href ?? "#/produto?id="
        + encodeURIComponent(trabalho.id);
    const favorito = (
        opcoes.favorito === false
        ? ""
        : "<button type=\"button\" class=\"card-produto__favorito\""
        + " aria-pressed=\"false\" aria-label=\"Favoritar "
        + escaparHtml(trabalho.titulo) + "\">"
        + icone("lucide:heart") + "</button>"
    );
    const status = (
        opcoes.status
        ? "<p>" + criarStatus(trabalho.status) + "</p>"
        : ""
    );
    // Texto comum em opcoes.acoes é escapado; HTML precisa vir de html``.
    const acoes = (
        opcoes.acoes
        ? html`<div class="card-produto__acoes">${opcoes.acoes}</div>`
        : ""
    );
    const imagem = escaparHtml(
        (trabalho.imagens && trabalho.imagens[0])
        || "assets/img/avatar-padrao.jpg"
    );
    return (
        "<article class=\"card card--clicavel card-produto\">"
        + `<img class="card-produto__imagem" src="${imagem}"`
        + ` alt="${escaparHtml(trabalho.titulo)}" width="400" height="150"`
        + " loading=\"lazy\">"
        + favorito
        + "<div class=\"card-produto__corpo\">"
        + `<h3 class="card-produto__titulo"><a href="${href}">`
        + escaparHtml(trabalho.titulo) + "</a></h3>"
        + "<p class=\"card-produto__meta\">"
        + escaparHtml(classificacoesDoTrabalho(trabalho).join(" • ")) + "</p>"
        + status + acoes
        + "</div></article>"
    );
}

/**
 * Card de técnica da página Saberes (§5.5).
 * @param {object} tecnica registro de data/banco.json (tecnicas)
 * @param {object} [opcoes]
 * @param {boolean} [opcoes.favoritado=false] estado inicial do favorito
 * @returns {string}
 */
function criarCardTecnica(tecnica, opcoes = {}) {
    const nome = escaparHtml(tecnica.nome);
    const id = escaparHtml(tecnica.id);
    const imagem = (
        tecnica.imagem
        ? `<img class="card-tecnica__imagem" src="${escaparHtml(tecnica.imagem)}"`
        + ` alt="" width="400" height="150" loading="lazy">`
        : "<div class=\"card-tecnica__imagem\" aria-hidden=\"true\"></div>"
    );
    return (
        "<article class=\"card card-tecnica\">"
        + imagem
        + "<button type=\"button\" class=\"card-tecnica__favorito\""
        + ` data-favorito="${id}"`
        + ` aria-pressed="${Boolean(opcoes.favoritado)}"`
        + ` aria-label="Favoritar ${nome}">`
        + icone("lucide:heart") + "</button>"
        + "<div class=\"card-tecnica__corpo\">"
        + `<h3 class="card-tecnica__titulo">${nome}</h3>`
        + "<p class=\"card-tecnica__descricao\">"
        + escaparHtml(tecnica.descricao) + "</p>"
        + "<button type=\"button\" class=\"btn btn--secundario btn--bloco"
        + ` btn--pequeno" data-tecnica="${id}"`
        + ` aria-label="Saiba mais sobre ${nome}">`
        + "Saiba mais" + icone("lucide:arrow-right")
        + "</button></div></article>"
    );
}

/**
 * Card de estatística (§5.5).
 * @param {{icone: string, numero: number, rotulo: string}} dados
 * @returns {string}
 */
function criarCardEstatistica(dados) {
    return (
        "<article class=\"card card-estatistica\">"
        + icone(dados.icone)
        + "<p><strong class=\"card-estatistica__numero\">"
        + escaparHtml(dados.numero) + "</strong>"
        + "<span class=\"card-estatistica__rotulo\">"
        + escaparHtml(dados.rotulo) + "</span></p></article>"
    );
}

/**
 * Paginação (§5.9). Os botões têm data-pagina para o clique.
 * @param {number} atual página atual (começa em 1)
 * @param {number} total total de páginas
 * @returns {string}
 */
function criarPaginacao(atual, total) {
    const paginas = Array.from({length: total}, function (ignore, indice) {
        return indice + 1;
    });
    const numeros = paginas.map(function (pagina) {
        const corrente = (
            pagina === atual
            ? " aria-current=\"page\""
            : ""
        );
        return (
            "<li><button type=\"button\" class=\"paginacao__botao\""
            + ` data-pagina="${pagina}"${corrente}>${pagina}</button></li>`
        );
    }).join("");
    const anterior = Math.max(1, atual - 1);
    const proxima = Math.min(total, atual + 1);
    return (
        "<ul class=\"paginacao__lista\">"
        + "<li><button type=\"button\" class=\"paginacao__botao "
        + `paginacao__botao--seta" data-pagina="${anterior}"`
        + (atual <= 1 ? " disabled" : "")
        + " aria-label=\"Página anterior\">" + icone("lucide:chevron-left")
        + "</button></li>"
        + numeros
        + "<li><button type=\"button\" class=\"paginacao__botao "
        + `paginacao__botao--seta" data-pagina="${proxima}"`
        + (atual >= total ? " disabled" : "")
        + " aria-label=\"Próxima página\">" + icone("lucide:chevron-right")
        + "</button></li></ul>"
    );
}

/**
 * Liga um carrossel já presente no HTML (§5.7).
 * Estrutura esperada: .carrossel > .carrossel__janela > .carrossel__trilho
 * > .carrossel__slide; botões .carrossel__seta--anterior/--proxima;
 * .carrossel__indicadores > .carrossel__ponto.
 * @param {HTMLElement} carrossel
 */
function iniciarCarrossel(carrossel) {
    const trilho = carrossel.querySelector(".carrossel__trilho");
    const slides = carrossel.querySelectorAll(".carrossel__slide");
    const pontos = carrossel.querySelectorAll(".carrossel__ponto");
    const reduzir = window.matchMedia("(prefers-reduced-motion: reduce)");
    let atual = 0;
    let pausado = false;
    let pausaSolicitada = reduzir.matches;
    let temporizador;
    const reproducao = document.createElement("button");
    reproducao.type = "button";
    reproducao.className = "btn btn--link carrossel__reproducao";
    function atualizarReproducao() {
        reproducao.textContent = pausaSolicitada ? "Retomar rotação" : "Pausar rotação";
    }
    function acompanharMovimento() {
        if (reduzir.matches) {
            pausaSolicitada = true;
            atualizarReproducao();
        }
    }
    reproducao.addEventListener("click", function () {
        pausaSolicitada = !pausaSolicitada;
        atualizarReproducao();
    });
    atualizarReproducao();
    if (slides.length > 1) {
        carrossel.querySelector(".carrossel__indicadores").append(reproducao);
        reduzir.addEventListener("change", acompanharMovimento);
    }

    function irPara(indice) {
        atual = (indice + slides.length) % slides.length;
        trilho.style.transform = `translateX(-${atual * 100}%)`;
        slides.forEach(function (slide, posicao) {
            slide.setAttribute("aria-hidden", String(posicao !== atual));
        });
        pontos.forEach(function (ponto, posicao) {
            ponto.setAttribute("aria-current", String(posicao === atual));
        });
    }

    function avancar() {
        if (!document.body.contains(carrossel)) {
            clearInterval(temporizador);
            reduzir.removeEventListener("change", acompanharMovimento);
            return;
        }
        if (!pausado && !pausaSolicitada && !document.hidden) {
            irPara(atual + 1);
        }
    }

    carrossel.querySelector(".carrossel__seta--anterior").addEventListener(
        "click",
        function () {
            irPara(atual - 1);
        }
    );
    carrossel.querySelector(".carrossel__seta--proxima").addEventListener(
        "click",
        function () {
            irPara(atual + 1);
        }
    );
    pontos.forEach(function (ponto, posicao) {
        ponto.addEventListener("click", function () {
            irPara(posicao);
        });
    });
    ["mouseenter", "focusin"].forEach(function (evento) {
        carrossel.addEventListener(evento, function () {
            pausado = true;
        });
    });
    ["mouseleave", "focusout"].forEach(function (evento) {
        carrossel.addEventListener(evento, function () {
            pausado = false;
        });
    });

    irPara(0);
    if (slides.length > 1) {
        temporizador = setInterval(avancar, INTERVALO_CARROSSEL);
    }
}

/**
 * Marcação do carrossel (§5.7) a partir de uma lista de fotos 4:3.
 * Descrição vazia torna a imagem decorativa; o slide mantém "n de total".
 * @param {Array<{src: string, alt: string}>} fotos
 * @param {string} rotulo nome acessível do carrossel
 * @returns {string}
 */
function criarCarrossel(fotos, rotulo) {
    const total = fotos.length;
    const oculto = total > 1 ? "" : " hidden";
    const slides = fotos.map(function (foto, indice) {
        return (
            "<li class=\"carrossel__slide\" aria-roledescription=\"slide\""
            + " aria-label=\"" + (indice + 1) + " de " + total + "\">"
            + "<img src=\"" + escaparHtml(foto.src) + "\" alt=\""
            + escaparHtml(foto.alt || "") + "\" width=\"1200\" height=\"900\""
            + (indice === 0 ? "" : " loading=\"lazy\"") + "></li>"
        );
    }).join("");
    const pontos = fotos.map(function (ignore, indice) {
        return (
            "<button type=\"button\" class=\"carrossel__ponto\""
            + " aria-label=\"Ir para slide " + (indice + 1) + "\""
            + (indice === 0 ? " aria-current=\"true\"" : "") + "></button>"
        );
    }).join("");
    return (
        "<section class=\"carrossel\" aria-roledescription=\"carrossel\""
        + " aria-label=\"" + escaparHtml(rotulo) + "\">"
        + "<div class=\"carrossel__janela\"><ul class=\"carrossel__trilho\">"
        + slides + "</ul></div>"
        + "<button type=\"button\" class=\"btn btn--icone carrossel__seta"
        + " carrossel__seta--anterior\" aria-label=\"Slide anterior\""
        + oculto + ">"
        + icone("lucide:chevron-left") + "</button>"
        + "<button type=\"button\" class=\"btn btn--icone carrossel__seta"
        + " carrossel__seta--proxima\" aria-label=\"Próximo slide\""
        + oculto + ">"
        + icone("lucide:chevron-right") + "</button>"
        + "<div class=\"carrossel__indicadores\"" + oculto + ">"
        + pontos + "</div>"
        + "</section>"
    );
}

// ===== Modais (§8) =====

/** @param {string} id id do <dialog> */
function abrirModal(id) {
    const modal = document.getElementById(id);
    if (modal && !modal.open) {
        modal.showModal();
    }
}

/** @param {string} id id do <dialog> */
function fecharModal(id) {
    const modal = document.getElementById(id);
    if (modal && modal.open) {
        modal.close();
    }
}

/**
 * Liga fechar (botão .modal__fechar, [data-fechar-modal] e clique no
 * fundo) em todos os <dialog class="modal"> dentro de raiz.
 * @param {HTMLElement} raiz
 */
function prepararModais(raiz) {
    raiz.querySelectorAll("dialog.modal").forEach(function (modal) {
        if (modaisPreparados.has(modal)) {
            return;
        }
        modaisPreparados.add(modal);
        modal.querySelectorAll(
            ".modal__fechar, [data-fechar-modal]"
        ).forEach(function (botao) {
            botao.addEventListener("click", function () {
                modal.close();
            });
        });
        // O fundo (::backdrop) e o espaço vazio do próprio <dialog> têm o
        // mesmo target, então decide pela posição do clique: só fecha se
        // ele cair fora do retângulo do modal.
        modal.addEventListener("click", function (evento) {
            const area = modal.getBoundingClientRect();
            const fora = (
                evento.clientX < area.left ||
                evento.clientX > area.right ||
                evento.clientY < area.top ||
                evento.clientY > area.bottom
            );
            if (evento.target === modal && fora) {
                modal.close();
            }
        });
    });
}

/**
 * Cria conteúdo variável na anatomia compartilhada dos modais.
 * @param {string} titulo texto do título (sempre escapado)
 * @param {HtmlSeguro} corpo conteúdo montado com html``
 * @param {HtmlSeguro} [acoes] botões do rodapé, montados com html``
 * @param {object} [opcoes] {raiz, tamanho}
 * @returns {HTMLDialogElement}
 */
function criarDialogo(titulo, corpo, acoes = "", opcoes = {}) {
    const raiz = opcoes.raiz || document.getElementById("conteudo");
    const modal = document.createElement("dialog");
    numeroDialogo += 1;
    const id = "dialogo-" + numeroDialogo;
    modal.id = id;
    modal.className = "modal modal--" + (opcoes.tamanho || "medio");
    modal.setAttribute("aria-labelledby", id + "-titulo");
    // corpo e acoes só entram como HTML se vierem de html``. Uma string
    // comum é escapada, então um dado esquecido sem escape não vira XSS.
    modal.innerHTML = html`${[
        html`<button type="button" class="modal__fechar" aria-label="Fechar">`,
        html`${icone("lucide:circle-x")}</button>`,
        html`<h2 class="modal__titulo" id="${id}-titulo">${titulo}</h2>`,
        html`<div class="modal__corpo">${corpo}</div>`,
        acoes && html`<div class="modal__acoes">${acoes}</div>`
    ]}`;
    raiz.append(modal);
    prepararModais(raiz);
    prepararCamposSenha(modal);
    prepararMultisselecao(modal);
    prepararAcoes(modal);
    modal.addEventListener("close", function () {
        if (!dialogosSuspensos.has(modal)) { modal.remove(); }
    });
    abrirModal(id);
    return modal;
}

/** Seta explícita para retornar a uma etapa anterior do mesmo fluxo. */
function adicionarVoltarDialogo(modal, voltar) {
    let botao = modal.querySelector("[data-voltar-dialogo]");
    if (!botao) {
        botao = document.createElement("button");
        botao.type = "button";
        botao.className = "btn btn--suave modal__voltar";
        botao.dataset.voltarDialogo = "";
        botao.innerHTML = icone("lucide:arrow-left") + "Voltar";
        modal.querySelector(".modal__titulo").before(botao);
    }
    botao.onclick = function () {
        if (!modal.querySelector('[type="submit"]:disabled, [data-confirmar]:disabled')) { voltar(); }
    };
    return botao;
}

/** Suspende o pai sem descartá-lo; voltar restaura DOM, rolagem e foco. */
async function abrirSubdialogo(anterior, abrir, opcoes = {}) {
    const foco = document.activeElement;
    const atributosFoco = ["data-editar", "data-excluir", "data-adicionar", "data-alterar-status", "data-senha"].filter(function (atributo) {
        return foco?.hasAttribute(atributo);
    }).map(function (atributo) {
        return "[" + atributo + '="' + CSS.escape(foco.getAttribute(atributo)) + '"]';
    }).join("");
    const posicoes = [anterior, ...anterior.querySelectorAll(
        ".modal__corpo, .gestao-taxonomias__painel"
    )].map(function (elemento) {
        return {elemento, top: elemento.scrollTop, left: elemento.scrollLeft};
    });
    if (!anterior.open) { return; }
    dialogosSuspensos.add(anterior);
    const fechado = new Promise(function (resolver) {
        anterior.addEventListener("close", resolver, {once: true});
    });
    anterior.close("suspenso");
    await fechado;
    let proximo;
    try {
        proximo = await abrir();
        if (!proximo) { throw new Error("Não foi possível abrir a próxima etapa."); }
    } catch (erro) {
        dialogosSuspensos.delete(anterior);
        if (anterior.isConnected) { anterior.returnValue = ""; anterior.showModal(); }
        mostrarAviso(erro.message);
        return;
    }
    adicionarVoltarDialogo(proximo, function () { proximo.close("voltar"); });
    proximo.addEventListener("close", async function () {
        if (dialogosSuspensos.has(proximo)) { return; }
        dialogosSuspensos.delete(anterior);
        if (!anterior.isConnected) { return; }
        if (proximo.returnValue === "salvo" && opcoes.encerrarAoSalvar) {
            anterior.remove();
            (document.querySelector("[data-busca]") || document.getElementById("conteudo"))?.focus({preventScroll: true});
            return;
        }
        try {
            if (proximo.returnValue === "salvo" && opcoes.aoRetornar) {
                await opcoes.aoRetornar();
            }
        } catch (erro) { mostrarAviso(erro.message); }
        if (!anterior.isConnected) { return; }
        anterior.returnValue = "";
        anterior.showModal();
        requestAnimationFrame(function () {
            posicoes.forEach(function (item) {
                item.elemento.scrollTop = item.top;
                item.elemento.scrollLeft = item.left;
            });
            const alvo = foco?.isConnected && anterior.contains(foco) ? foco
                : atributosFoco ? anterior.querySelector(atributosFoco) : null;
            alvo?.focus({preventScroll: true});
        });
    });
    return proximo;
}

/**
 * Botões "olho" que alternam campos de senha (§5.2).
 * Marcação: <button data-alternar-senha="idDoInput" aria-pressed="false">.
 * @param {HTMLElement} raiz
 */
function prepararCamposSenha(raiz) {
    raiz.querySelectorAll("[data-alternar-senha]").forEach(function (botao) {
        const campo = raiz.querySelector("#" + CSS.escape(
            botao.dataset.alternarSenha
        ));
        if (!campo) {
            return;
        }
        function atualizar() {
            const visivel = campo.type === "text";
            const rotulo = visivel ? "Ocultar senha" : "Mostrar senha";
            botao.innerHTML = icone(visivel
                ? "lucide:eye" : "lucide:eye-off");
            botao.setAttribute("aria-pressed", String(visivel));
            botao.setAttribute("aria-label", rotulo);
            botao.setAttribute("title", rotulo);
            botao.setAttribute("aria-controls", campo.id);
            campo.classList.add("campo__entrada--senha");
        }
        atualizar();
        if (senhasPreparadas.has(botao)) {
            return;
        }
        senhasPreparadas.add(botao);
        botao.addEventListener("click", function () {
            campo.type = campo.type === "password" ? "text" : "password";
            atualizar();
        });
        if (campo.form) {
            campo.form.addEventListener("reset", function () {
                campo.type = "password";
                atualizar();
            });
        }
    });
}

/**
 * Mensagem flutuante temporária (§8.4).
 * @param {string} mensagem
 */
function mostrarAviso(mensagem) {
    const aviso = document.createElement("p");
    aviso.className = "aviso-flutuante";
    aviso.setAttribute("role", "status");
    aviso.textContent = mensagem;
    document.body.append(aviso);
    setTimeout(function () {
        aviso.remove();
    }, 4000);
}

/** Opções visíveis: checkboxes para múltiplas e radios para escolha única. */
function prepararMultisselecao(raiz) {
    raiz.querySelectorAll("select[multiple], select[data-escolha-unica]").forEach(function (select) {
        if (select.dataset.multisselecao) {
            return;
        }
        select.dataset.multisselecao = "true";
        const multipla = select.multiple;
        const obrigatorio = select.required;
        const rotulo = select.labels[0];
        const grupo = document.createElement("fieldset");
        grupo.className = "multisselecao";
        const legenda = document.createElement("legend");
        legenda.textContent = rotulo ? rotulo.textContent : select.name;
        grupo.append(legenda);
        const opcoes = document.createElement("div");
        opcoes.className = "multisselecao__opcoes";
        const resumo = document.createElement("p");
        resumo.className = "multisselecao__resumo";
        resumo.setAttribute("aria-live", "polite");
        const alternativas = Array.from(select.options).filter(function (opcao) {
            return opcao.value !== "";
        });
        const controles = alternativas.map(function (opcao) {
            const label = document.createElement("label");
            label.className = "multisselecao__opcao";
            const controle = document.createElement("input");
            controle.type = multipla ? "checkbox" : "radio";
            if (!multipla) {
                controle.name = select.name || select.id;
                controle.required = obrigatorio;
                controle.value = opcao.value;
            }
            controle.checked = opcao.selected;
            controle.disabled = select.disabled || opcao.disabled;
            controle.addEventListener("change", function () {
                if (multipla) {
                    opcao.selected = controle.checked;
                } else {
                    select.value = opcao.value;
                }
                select.dispatchEvent(new Event("change", {bubbles: true}));
            });
            label.append(controle, document.createTextNode(opcao.text));
            opcoes.append(label);
            return controle;
        });
        function atualizar() {
            controles.forEach(function (controle, indice) {
                controle.checked = alternativas[indice].selected;
            });
            if (multipla && controles.length) {
                controles[0].setCustomValidity(obrigatorio
                    && !select.selectedOptions.length
                    ? "Selecione pelo menos uma opção." : "");
            }
            resumo.textContent = Array.from(select.selectedOptions).map(
                function (opcao) { return opcao.text; }
            ).join(", ") || "Nenhuma opção selecionada";
        }
        select.addEventListener("change", atualizar);
        grupo.append(opcoes, resumo);
        select.after(grupo);
        select.hidden = true;
        // Os controles visíveis recebem a validação, inclusive em grupos múltiplos.
        select.required = false;
        if (rotulo) {
            rotulo.hidden = true;
        }
        atualizar();
    });
}

export {
    abrirSubdialogo,
    adicionarVoltarDialogo,
    STATUS,
    abrirModal,
    conteudoAcao,
    criarCampoSenha,
    criarCardEstatistica,
    criarCardProduto,
    criarCardTecnica,
    criarCarrossel,
    criarChips,
    criarDetalhesTrabalho,
    criarDialogo,
    criarPaginacao,
    criarStatus,
    escaparHtml,
    fecharModal,
    html,
    icone,
    iniciarCarrossel,
    mostrarAviso,
    padronizarIcones,
    prepararAcoes,
    prepararChips,
    prepararCamposSenha,
    prepararModais,
    prepararMultisselecao
};
