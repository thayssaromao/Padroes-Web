/*jslint browser */
/**
 * dados.js — acesso aos dados simulados (data/banco.json) e à sessão.
 *
 * Sem back-end: o JSON é a "base de dados" inicial e o localStorage
 * guarda a sessão e as alterações compartilhadas pelos painéis.
 * Guia: docs/DESIGN.md §10 e docs/ESPECIFICACOES.md (Fonte de Dados).
 */

const CHAVE_SESSAO = "liceu:sessao";
const CHAVE_SESSOES = "liceu:sessoes";
const CHAVE_TENTATIVAS = "liceu:tentativas";
const CHAVE_BASE = "liceu:base:v1";

/** Valor mínimo recomendado pela OWASP para PBKDF2-SHA-256. */
const ITERACOES_SENHA = 600000;
let migracaoCredenciais;

const MINUTO = 60 * 1000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

/**
 * Prazos da sessão. Ela vence pelo que acontecer primeiro: tempo parado
 * (sem abrir nenhuma página) ou tempo total desde o login.
 */
const PRAZOS_SESSAO = {
    lembrar: {inatividade: DIA, maximo: 7 * DIA},
    normal: {inatividade: 30 * MINUTO, maximo: 8 * HORA}
};

/** Depois de 5 senhas erradas para o mesmo e-mail, espera 15 minutos. */
const MAXIMO_TENTATIVAS = 5;
const ESPERA_TENTATIVAS = 15 * MINUTO;

function codificarBytes(bytes) {
    return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

function decodificarBytes(texto) {
    return Uint8Array.from(atob(texto), function (letra) {
        return letra.charCodeAt(0);
    });
}

async function derivarSenha(senha, salt, iteracoes) {
    const chave = await crypto.subtle.importKey(
        "raw", new TextEncoder().encode(senha), "PBKDF2", false,
        ["deriveBits"]
    );
    const bits = await crypto.subtle.deriveBits({
        hash: "SHA-256",
        iterations: iteracoes,
        name: "PBKDF2",
        salt
    }, chave, 256);
    return codificarBytes(bits);
}

async function criarCredencial(senha) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    return {
        algoritmo: "PBKDF2-SHA-256",
        hash: await derivarSenha(senha, salt, ITERACOES_SENHA),
        iteracoes: ITERACOES_SENHA,
        salt: codificarBytes(salt)
    };
}

/** Credencial criada com menos iterações do que o valor atual. */
function credencialDesatualizada(credencial) {
    return Boolean(credencial) && credencial.iteracoes < ITERACOES_SENHA;
}

async function conferirCredencial(senha, credencial) {
    if (!credencial) {
        const banco = await carregarBanco();
        return senha === banco.autenticacao.senhaArtesaoPadrao;
    }
    if (credencial.algoritmo !== "PBKDF2-SHA-256"
            || !Number.isInteger(credencial.iteracoes)
            || credencial.iteracoes < 1 || credencial.iteracoes > 1000000) {
        return false;
    }
    return await derivarSenha(senha, decodificarBytes(credencial.salt),
        credencial.iteracoes) === credencial.hash;
}

/** Converte a base antiga sem excluir contas, trabalhos ou sessões. */
async function executarMigracaoCredenciais() {
    const antigas = Object.entries(lerBase().credenciais).filter(
        function (item) {
            return typeof item[1] === "string";
        }
    );
    if (!antigas.length) {
        return;
    }
    const novas = await Promise.all(antigas.map(async function (item) {
        return [item[0], item[1], await criarCredencial(item[1])];
    }));
    const base = lerBase();
    novas.forEach(function (item) {
        if (base.credenciais[item[0]] === item[1]) {
            base.credenciais[item[0]] = item[2];
        }
    });
    gravarBase(base);
}

function migrarCredenciais() {
    if (!migracaoCredenciais) {
        migracaoCredenciais = executarMigracaoCredenciais().finally(
            function () {
                migracaoCredenciais = undefined;
            }
        );
    }
    return migracaoCredenciais;
}

/** Lê registros do formato anterior sem apagar as chaves originais. */
function lerLegado(chave) {
    try {
        const dados = JSON.parse(localStorage.getItem(chave));
        return Array.isArray(dados) ? dados
            : dados && typeof dados === "object" ? Object.values(dados) : [];
    } catch (ignore) {
        return [];
    }
}

function lerBase() {
    const texto = localStorage.getItem(CHAVE_BASE);
    const base = texto ? JSON.parse(texto)
        : {artesaos: [], credenciais: {}, trabalhos: []};
    if (!Array.isArray(base.artesaos) || !Array.isArray(base.trabalhos)
            || !base.credenciais) {
        throw new Error("Dados locais inválidos. Não foi possível ler a base.");
    }
    const usuarios = lerLegado("liceu:usuarios");
    const antigos = lerLegado("liceu:artesaos").map(function (artesao) {
        const usuario = usuarios.find(function (item) {
            return item.artesaoId === artesao.id;
        });
        return Object.assign({}, artesao, {
            cadastroPendente: Boolean(usuario && artesao.status === "inativo"
                && !artesao.categorias?.length && !artesao.tecnicas?.length)
        });
    });
    ["artesaos", "trabalhos"].forEach(function (nome) {
        const lista = nome === "artesaos" ? antigos : lerLegado("liceu:trabalhos");
        const mapa = new Map(lista.filter(function (item) {
            return item && item.id;
        }).map(function (item) { return [item.id, item]; }));
        base[nome].forEach(function (item) { mapa.set(item.id, item); });
        base[nome] = Array.from(mapa.values());
    });
    usuarios.forEach(function (usuario) {
        if (usuario.artesaoId && typeof usuario.senha === "string"
                && !Object.hasOwn(base.credenciais, usuario.artesaoId)) {
            base.credenciais[usuario.artesaoId] = usuario.senha;
        }
    });
    return base;
}

function gravarBase(base) {
    try {
        localStorage.setItem(CHAVE_BASE, JSON.stringify(base));
    } catch (ignore) {
        throw new Error("Não foi possível salvar. Verifique o espaço do "
            + "navegador ou reduza as imagens e tente novamente.");
    }
}

/** Lê o formato anterior e mantém aliases de leitura para integrações antigas. */
function normalizarTrabalho(trabalho) {
    const categorias = Array.from(new Set(Array.isArray(trabalho.categorias)
        ? trabalho.categorias : (trabalho.categoria ? [trabalho.categoria] : [])));
    const tecnicas = Array.from(new Set(Array.isArray(trabalho.tecnicas)
        ? trabalho.tecnicas : (trabalho.tecnica ? [trabalho.tecnica] : [])));
    return Object.assign({}, trabalho, {
        categorias, tecnicas, categoria: categorias[0] || "", tecnica: tecnicas[0] || ""
    });
}

async function carregarColecao(nome) {
    const iniciais = await lerColecaoInicial(nome);
    await migrarCredenciais();
    const alterados = lerBase()[nome];
    const mapa = new Map(iniciais.map(function (item) {
        return [item.id, item];
    }));
    alterados.forEach(function (item) {
        mapa.set(item.id, item);
    });
    return structuredClone(Array.from(mapa.values()).filter(function (item) {
        return !item.excluido;
    }).map(function (item) {
        return nome === "trabalhos" ? normalizarTrabalho(item) : item;
    }));
}

function exigirSessao(perfil) {
    const sessao = obterSessao();
    if (!sessao || (perfil && sessao.perfil !== perfil)) {
        throw new Error("Entre com uma conta autorizada para esta ação.");
    }
    return sessao;
}

function substituir(lista, registro) {
    return lista.filter(function (item) {
        return item.id !== registro.id;
    }).concat([registro]);
}
let bancoInicial;

/** Uma única requisição compartilhada; falhas permitem tentar novamente. */
async function carregarBanco() {
    if (!bancoInicial) {
        bancoInicial = (async function () {
            const resposta = await fetch("data/banco.json");
            if (!resposta.ok) {
                throw new Error("Falha ao carregar data/banco.json");
            }
            const banco = await resposta.json();
            if (banco.versao !== 1 || !Array.isArray(banco.artesaos)
                    || !Array.isArray(banco.trabalhos)
                    || !Array.isArray(banco.usuarios)
                    || !Array.isArray(banco.tecnicas)
                    || !Array.isArray(banco.categorias?.categorias)
                    || !Array.isArray(banco.categorias?.tecnicas)
                    || !banco.sessoesDemonstracao
                    || !banco.autenticacao?.senhaArtesaoPadrao) {
                throw new Error("Base JSON inválida ou versão não suportada.");
            }
            return banco;
        }());
    }
    try {
        return await bancoInicial;
    } catch (erro) {
        bancoInicial = undefined;
        throw erro;
    }
}

/** Isola os consumidores para não alterar a base inicial em memória. */
async function lerColecaoInicial(nome) {
    const banco = await carregarBanco();
    return structuredClone(banco[nome]);
}

/** @returns {Promise<Array<object>>} lista de artesãos */
function carregarArtesaos() {
    return carregarColecao("artesaos");
}

/** @returns {Promise<Array<object>>} lista de trabalhos (produtos) */
function carregarTrabalhos() {
    return carregarColecao("trabalhos");
}

/** @returns {Promise<{categorias: string[], tecnicas: string[]}>} */
function carregarCategorias() {
    return lerColecaoInicial("categorias");
}

/** Catálogo institucional de técnicas já publicado na main. */
function carregarTecnicas() {
    return lerColecaoInicial("tecnicas");
}

function emailValido(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email).trim());
}

function senhaValida(senha) {
    const texto = String(senha);
    const tamanho = Array.from(texto).length;
    return tamanho >= 8 && tamanho <= 12 && /\d/.test(texto)
        && /[^\p{L}\p{N}\s]/u.test(texto);
}

/** Integra o autocadastro existente à base compartilhada e às credenciais. */
async function registrarArtesao(dados) {
    const nome = String(dados.nome || "").trim();
    const email = String(dados.email || "").trim().toLowerCase();
    if (!nome || !emailValido(email)) {
        throw new Error("Informe nome e um e-mail válido.");
    }
    if (!senhaValida(dados.senha)) {
        throw new Error("A senha deve ter de 8 a 12 caracteres, com número e símbolo.");
    }
    if (dados.senha !== dados.confirmar) {
        throw new Error("As senhas não são iguais.");
    }
    const artesaos = await carregarArtesaos();
    const usuarios = await lerColecaoInicial("usuarios");
    if (artesaos.some(function (item) { return item.email === email; })
            || usuarios.some(function (item) { return item.email === email; })) {
        throw new Error("Este e-mail já está cadastrado.");
    }
    const artesao = {
        bio: "", cadastroPendente: true, cadastradoEm: new Date().toISOString(),
        categorias: [], cidade: "", email, empreendimento: "",
        foto: "assets/img/avatar-padrao.jpg", id: crypto.randomUUID(),
        instagram: "", nome, status: "inativo", tecnicas: [], whatsapp: ""
    };
    const credencial = await criarCredencial(dados.senha);
    const base = lerBase();
    base.artesaos.push(artesao);
    base.credenciais[artesao.id] = credencial;
    gravarBase(base);
    const sessao = {artesaoId: artesao.id, foto: artesao.foto,
        nome, perfil: "painel-artesao"};
    salvarSessao(sessao);
    return sessao;
}

/**
 * @param {string} id
 * @returns {Promise<object|undefined>}
 */
async function buscarArtesao(id) {
    const artesaos = await carregarArtesaos();
    return artesaos.find(function (artesao) {
        return artesao.id === id;
    });
}

/**
 * @param {string} artesaoId
 * @returns {Promise<Array<object>>}
 */
async function trabalhosDoArtesao(artesaoId) {
    const trabalhos = await carregarTrabalhos();
    return trabalhos.filter(function (trabalho) {
        return trabalho.artesaoId === artesaoId;
    });
}

/**
 * Junta o nome do artesão em cada trabalho (útil para tabelas e cards).
 * @param {Array<object>} trabalhos
 * @returns {Promise<Array<object>>}
 */
async function comNomeDoArtesao(trabalhos) {
    const artesaos = await carregarArtesaos();
    return trabalhos.map(function (trabalho) {
        const artesao = artesaos.find(function (item) {
            return item.id === trabalho.artesaoId;
        });
        return Object.assign({}, trabalho, {
            artesaoNome: (
                artesao
                ? artesao.nome
                : "—"
            )
        });
    });
}

/**
 * Conta itens por status: {publicado: 8, "em-analise": 3, ...}.
 * @param {Array<{status: string}>} lista
 * @returns {object}
 */
function contarPorStatus(lista) {
    return lista.reduce(function (contagem, item) {
        contagem[item.status] = (contagem[item.status] || 0) + 1;
        return contagem;
    }, {});
}

/**
 * Formata data ISO como "10/11/2026 às 09:24".
 * @param {string} iso
 * @param {boolean} [comHora=true]
 * @returns {string}
 */
function formatarData(iso, comHora = true) {
    const data = new Date(iso);
    const dia = data.toLocaleDateString("pt-BR");
    if (!comHora) {
        return dia;
    }
    const hora = data.toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit"
    });
    return dia + " às " + hora;
}

// ===== Sessão =====
//
// Isto é uma demonstração: tudo fica no navegador, e quem abre o DevTools
// consegue mexer em qualquer chave. Em produção, a sessão precisa ser criada
// e conferida pelo servidor (branch backend, rota /api/sessao).
//
// Para não bastar escrever uma sessão à mão em "liceu:sessao", essa chave
// guarda só um token aleatório. Os dados da sessão (perfil, conta e prazos)
// ficam em "liceu:sessoes", e só valem se foram criados por salvarSessao.

function lerSessoes() {
    try {
        const sessoes = JSON.parse(localStorage.getItem(CHAVE_SESSOES));
        return sessoes && typeof sessoes === "object" ? sessoes : {};
    } catch (ignore) {
        return {};
    }
}

function gravarSessoes(sessoes) {
    localStorage.setItem(CHAVE_SESSOES, JSON.stringify(sessoes));
}

function sessaoVencida(registro, agora) {
    const prazos = (
        registro.lembrar
        ? PRAZOS_SESSAO.lembrar
        : PRAZOS_SESSAO.normal
    );
    return !Number.isFinite(registro.criadaEm)
        || !Number.isFinite(registro.ultimoUso)
        || agora - registro.ultimoUso > prazos.inatividade
        || agora - registro.criadaEm > prazos.maximo;
}

/** Lê o token salvo nesta aba ou no navegador. */
function lerTokenSessao() {
    try {
        const salvo = JSON.parse(
            sessionStorage.getItem(CHAVE_SESSAO)
            || localStorage.getItem(CHAVE_SESSAO)
        );
        return typeof salvo?.token === "string" ? salvo.token : null;
    } catch (ignore) {
        return null;
    }
}

/**
 * Confere o token e os prazos. Uma sessão vencida é apagada.
 * @returns {object|null} perfil, artesaoId, nome e foto da sessão
 */
function sessaoRegistrada() {
    const token = lerTokenSessao();
    const sessoes = lerSessoes();
    const registro = token ? sessoes[token] : undefined;
    if (!registro) {
        return null;
    }
    const agora = Date.now();
    if (sessaoVencida(registro, agora)) {
        encerrarSessao();
        return null;
    }
    // Grava o último uso no máximo uma vez por minuto.
    if (agora - registro.ultimoUso > MINUTO) {
        registro.ultimoUso = agora;
        gravarSessoes(sessoes);
    }
    return registro;
}

/** @returns {object|null} sessão salva no navegador */
function obterSessao() {
    try {
        const registro = sessaoRegistrada();
        if (!registro || !["painel-artesao", "painel-liceu"].includes(
            registro.perfil
        )) {
            return null;
        }
        const sessao = {
            artesaoId: registro.artesaoId,
            foto: registro.foto,
            nome: registro.nome,
            perfil: registro.perfil
        };
        if (sessao.perfil === "painel-artesao") {
            const artesao = lerBase().artesaos.find(function (item) {
                return item.id === sessao.artesaoId;
            });
            if (!sessao.artesaoId || (artesao && artesao.status !== "ativo"
                    && !artesao.cadastroPendente)) {
                return null;
            }
            if (artesao) {
                return Object.assign({}, sessao, {
                    foto: artesao.foto,
                    nome: artesao.nome
                });
            }
        }
        return sessao;
    } catch (ignore) {
        return null;
    }
}

/** Token aleatório de 32 bytes, em base64. */
function gerarToken() {
    return codificarBytes(crypto.getRandomValues(new Uint8Array(32)));
}

/**
 * Persiste a sessão localmente ou somente nesta aba.
 * Com "lembrar", ela dura mais, mas também tem prazo (PRAZOS_SESSAO).
 */
function salvarSessao(sessao, lembrar = true) {
    const armazenamento = lembrar ? localStorage : sessionStorage;
    encerrarSessao();
    const agora = Date.now();
    const token = gerarToken();
    const sessoes = lerSessoes();
    Object.keys(sessoes).forEach(function (chave) {
        if (sessaoVencida(sessoes[chave], agora)) {
            delete sessoes[chave];
        }
    });
    sessoes[token] = {
        artesaoId: sessao.artesaoId,
        criadaEm: agora,
        foto: sessao.foto,
        lembrar: Boolean(lembrar),
        nome: sessao.nome,
        perfil: sessao.perfil,
        ultimoUso: agora
    };
    gravarSessoes(sessoes);
    armazenamento.setItem(CHAVE_SESSAO, JSON.stringify({token}));
}

function encerrarSessao() {
    const token = lerTokenSessao();
    if (token) {
        const sessoes = lerSessoes();
        delete sessoes[token];
        gravarSessoes(sessoes);
    }
    localStorage.removeItem(CHAVE_SESSAO);
    sessionStorage.removeItem(CHAVE_SESSAO);
}

// ===== Limite de tentativas de login =====

function lerTentativas() {
    try {
        const tentativas = JSON.parse(localStorage.getItem(CHAVE_TENTATIVAS));
        return tentativas && typeof tentativas === "object" ? tentativas : {};
    } catch (ignore) {
        return {};
    }
}

/** Minutos até liberar o e-mail, ou 0 se ainda pode tentar. */
function minutosBloqueado(email, agora = Date.now()) {
    const registro = lerTentativas()[email];
    if (!registro || agora - registro.inicio >= ESPERA_TENTATIVAS
            || registro.falhas < MAXIMO_TENTATIVAS) {
        return 0;
    }
    return Math.ceil((registro.inicio + ESPERA_TENTATIVAS - agora) / MINUTO);
}

function registrarFalha(email, agora = Date.now()) {
    const tentativas = lerTentativas();
    Object.keys(tentativas).forEach(function (chave) {
        if (agora - tentativas[chave].inicio >= ESPERA_TENTATIVAS) {
            delete tentativas[chave];
        }
    });
    const registro = tentativas[email] || {falhas: 0, inicio: agora};
    registro.falhas += 1;
    tentativas[email] = registro;
    localStorage.setItem(CHAVE_TENTATIVAS, JSON.stringify(tentativas));
}

function limparFalhas(email) {
    const tentativas = lerTentativas();
    delete tentativas[email];
    localStorage.setItem(CHAVE_TENTATIVAS, JSON.stringify(tentativas));
}

/** Refaz o hash de uma senha antiga com o número atual de iterações. */
async function atualizarCredencial(artesaoId, senha) {
    const credencial = await criarCredencial(senha);
    const base = lerBase();
    if (credencialDesatualizada(base.credenciais[artesaoId])) {
        base.credenciais[artesaoId] = credencial;
        gravarBase(base);
    }
}

/** Autenticação acadêmica local: nunca usar senhas reais. */
async function autenticar(email, senha, lembrar = true) {
    let endereco = email.trim().toLowerCase();
    const digitado = endereco;
    const espera = minutosBloqueado(digitado);
    if (espera > 0) {
        throw new Error("Muitas tentativas com senha errada. Tente de novo em "
            + espera + (espera === 1 ? " minuto." : " minutos."));
    }
    const usuarios = await lerColecaoInicial("usuarios");
    const contaPadrao = usuarios.find(function (item) {
        return item.email === endereco && item.senha === senha;
    });
    if (contaPadrao?.perfil === "painel-artesao"
            && !lerBase().credenciais[contaPadrao.artesaoId]) {
        const artesao = await buscarArtesao(contaPadrao.artesaoId);
        endereco = artesao?.email || endereco;
    }
    let sessao;
    if (contaPadrao?.perfil === "painel-liceu") {
        sessao = await sessaoDemonstracao("painel-liceu");
    } else {
        const artesaos = await carregarArtesaos();
        const artesao = artesaos.find(function (item) {
            return item.email.toLowerCase() === endereco;
        });
        const credenciais = lerBase().credenciais;
        const valida = artesao && await conferirCredencial(
            senha, credenciais[artesao.id]
        );
        if (!artesao || (artesao.status !== "ativo"
                && !artesao.cadastroPendente) || !valida) {
            registrarFalha(digitado);
            throw new Error("E-mail ou senha inválidos, ou conta inativa.");
        }
        if (credencialDesatualizada(credenciais[artesao.id])) {
            await atualizarCredencial(artesao.id, senha);
        }
        sessao = {
            artesaoId: artesao.id,
            foto: artesao.foto,
            nome: artesao.nome,
            perfil: "painel-artesao"
        };
    }
    limparFalhas(digitado);
    salvarSessao(sessao, lembrar);
    return sessao;
}

/**
 * Identidade de demonstração mantida para compatibilidade das telas.
 * @param {string} layout "painel-liceu" | "painel-artesao"
 * @returns {Promise<object>}
 */
async function sessaoDemonstracao(layout) {
    const banco = await carregarBanco();
    return structuredClone(banco.sessoesDemonstracao[layout]);
}

// ===== Escrita local compartilhada entre os papéis =====

/** Cria ou atualiza um trabalho; alterações publicadas voltam à análise. */
async function salvarTrabalho(trabalho) {
    const sessao = exigirSessao();
    const trabalhos = await carregarTrabalhos();
    const anterior = trabalhos.find(function (item) {
        return item.id === trabalho.id;
    });
    const agora = new Date().toISOString();
    if ((trabalho.categorias !== undefined && !Array.isArray(trabalho.categorias))
            || (trabalho.tecnicas !== undefined && !Array.isArray(trabalho.tecnicas))) {
        throw new Error("Categorias e técnicas devem ser listas.");
    }
    const registro = normalizarTrabalho(Object.assign({}, anterior, trabalho, {
        atualizadoEm: agora,
        id: trabalho.id || crypto.randomUUID()
    }));
    if (sessao.perfil === "painel-artesao") {
        if (registro.artesaoId !== sessao.artesaoId
                || (anterior && anterior.artesaoId !== sessao.artesaoId)) {
            throw new Error("Você só pode alterar seus próprios trabalhos.");
        }
        if (anterior && ["em-analise", "reenviado"].includes(anterior.status)) {
            throw new Error("Aguarde a análise antes de editar este trabalho.");
        }
        if (anterior && ["publicado", "oculto"].includes(anterior.status)) {
            registro.status = "em-analise";
        }
        if (!["rascunho", "em-analise", "reenviado"].includes(registro.status)) {
            throw new Error("Status inválido para envio do artesão.");
        }
        if (registro.status !== "rascunho") {
            registro.enviadoEm = agora;
            registro.motivoRejeicao = null;
            registro.publicadoEm = null;
            registro.analisadoEm = null;
        }
    }
    if (!registro.titulo || !registro.titulo.trim() || !registro.artesaoId) {
        throw new Error("Informe título e artesão do trabalho.");
    }
    const opcoes = await carregarCategorias();
    if (registro.status !== "rascunho" && (
        !registro.categorias.length || !registro.tecnicas.length
        || !registro.categorias.every(function (valor) {
            return opcoes.categorias.includes(valor);
        }) || !registro.tecnicas.every(function (valor) {
            return opcoes.tecnicas.includes(valor);
        })
    )) {
        throw new Error("Selecione pelo menos uma categoria e uma técnica predefinidas.");
    }
    registro.titulo = registro.titulo.trim();
    const base = lerBase();
    const persistido = Object.assign({}, registro);
    delete persistido.categoria;
    delete persistido.tecnica;
    base.trabalhos = substituir(base.trabalhos, persistido);
    gravarBase(base);
    return structuredClone(registro);
}

/** Modera somente trabalhos que aguardam análise. */
async function atualizarStatusTrabalho(id, status, motivo = "") {
    exigirSessao("painel-liceu");
    const trabalhos = await carregarTrabalhos();
    const trabalho = trabalhos.find(function (item) {
        return item.id === id;
    });
    if (!trabalho || !["em-analise", "reenviado"].includes(trabalho.status)) {
        throw new Error("Este trabalho não está aguardando análise.");
    }
    if (!["publicado", "rejeitado"].includes(status)) {
        throw new Error("Decisão de análise inválida.");
    }
    if (status === "rejeitado" && !motivo.trim()) {
        throw new Error("Informe o motivo da rejeição.");
    }
    return salvarTrabalho(Object.assign({}, trabalho, {
        analisadoEm: new Date().toISOString(),
        motivoRejeicao: status === "rejeitado" ? motivo.trim() : null,
        publicadoEm: status === "publicado" ? new Date().toISOString() : null,
        status
    }));
}

/** Salva perfil e credenciais locais em uma única escrita. */
async function salvarArtesao(artesao) {
    const sessao = exigirSessao();
    const artesaos = await carregarArtesaos();
    const anterior = artesaos.find(function (item) {
        return item.id === artesao.id;
    });
    const registro = Object.assign({
        bio: "",
        cadastradoEm: new Date().toISOString(),
        categorias: [],
        cidade: "Curitiba - PR",
        empreendimento: "",
        foto: "assets/img/avatar-padrao.jpg",
        instagram: "",
        status: "ativo",
        tecnicas: [],
        whatsapp: ""
    }, anterior, artesao, {
        id: artesao.id || crypto.randomUUID()
    });
    if (sessao.perfil === "painel-artesao") {
        if (!anterior || anterior.id !== sessao.artesaoId) {
            throw new Error("Você só pode alterar seu próprio perfil.");
        }
        registro.status = anterior.status;
        if (anterior.cadastroPendente && registro.categorias?.length
                && registro.tecnicas?.length) {
            registro.cadastroPendente = false;
            registro.status = "ativo";
        }
    } else if (artesao.status === "inativo") {
        registro.cadastroPendente = false;
    }
    registro.email = (registro.email || "").trim().toLowerCase();
    registro.nome = (registro.nome || "").trim();
    if (!registro.nome || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registro.email)
            || artesaos.some(function (item) {
        return item.id !== registro.id && item.email === registro.email;
    })) {
        throw new Error("Informe nome e um e-mail válido ainda não cadastrado.");
    }
    const usuariosPadrao = await lerColecaoInicial("usuarios");
    if (usuariosPadrao.some(function (usuario) {
        return usuario.email === registro.email && usuario.artesaoId !== registro.id;
    })) {
        throw new Error("Este e-mail já está cadastrado.");
    }
    let credencial;
    if (registro.senha) {
        if (sessao.perfil !== "painel-liceu" || registro.senha.length < 6) {
            throw new Error("A senha provisória deve ter ao menos 6 caracteres.");
        }
        credencial = await criarCredencial(registro.senha);
    }
    const base = lerBase();
    if (credencial) {
        base.credenciais[registro.id] = credencial;
    }
    delete registro.senha;
    base.artesaos = substituir(base.artesaos, registro);
    gravarBase(base);
    return structuredClone(registro);
}

/** Remove da base visível sem modificar os JSON iniciais. */
async function excluirTrabalho(id) {
    const sessao = exigirSessao();
    const trabalhos = await carregarTrabalhos();
    const trabalho = trabalhos.find(function (item) {
        return item.id === id;
    });
    if (!trabalho) {
        throw new Error("Trabalho não encontrado.");
    }
    if (sessao.perfil === "painel-artesao" && (
        trabalho.artesaoId !== sessao.artesaoId
        || !["rascunho", "rejeitado"].includes(trabalho.status)
    )) {
        throw new Error("Só é possível excluir seus rascunhos ou rejeitados.");
    }
    const base = lerBase();
    base.trabalhos = substituir(base.trabalhos,
        Object.assign({}, trabalho, {excluido: true}));
    gravarBase(base);
}

const MAXIMO_FOTOS_CARROSSEL = 6;
const MAXIMO_ALT_CARROSSEL = 150;

/** @returns {Promise<Array<{src: string, alt: string}>>} fotos padrão */
async function carregarCarrosselPadrao() {
    const banco = await carregarBanco();
    return structuredClone(Array.isArray(banco.carrossel)
        ? banco.carrossel : []);
}

/**
 * Fotos do carrossel da Home: as salvas pelo Liceu ou as padrão.
 * @returns {Promise<Array<{src: string, alt: string}>>}
 */
async function carregarCarrossel() {
    const padrao = await carregarCarrosselPadrao();
    const salvas = lerBase().carrossel;
    return Array.isArray(salvas) && salvas.length
        ? structuredClone(salvas) : padrao;
}

/** Aceita apenas recortes JPEG gerados no painel ou imagens do projeto. */
function fotoCarrosselValida(foto) {
    return Boolean(foto) && typeof foto.src === "string"
        && (foto.src.startsWith("data:image/jpeg;base64,")
            || /^assets\/img\/[\w\-\/]+\.(?:jpe?g|png)$/.test(foto.src))
        && (foto.alt === undefined || typeof foto.alt === "string");
}

/**
 * Salva as fotos do carrossel da Home (apenas o Liceu).
 * @param {Array<{src: string, alt: string}>} fotos de 1 a 6, em ordem
 * @returns {Promise<Array<{src: string, alt: string}>>}
 */
async function salvarCarrossel(fotos) {
    exigirSessao("painel-liceu");
    if (!Array.isArray(fotos) || fotos.length < 1
            || fotos.length > MAXIMO_FOTOS_CARROSSEL) {
        throw new Error("O carrossel deve ter de 1 a "
            + MAXIMO_FOTOS_CARROSSEL + " fotos.");
    }
    if (!fotos.every(fotoCarrosselValida)) {
        throw new Error("Há uma foto inválida no carrossel.");
    }
    const registro = fotos.map(function (foto) {
        return {
            alt: String(foto.alt ?? "").trim().slice(0, MAXIMO_ALT_CARROSSEL),
            src: foto.src
        };
    });
    const base = lerBase();
    base.carrossel = registro;
    gravarBase(base);
    return structuredClone(registro);
}

export {
    ITERACOES_SENHA,
    MAXIMO_ALT_CARROSSEL,
    PRAZOS_SESSAO,
    MAXIMO_FOTOS_CARROSSEL,
    atualizarStatusTrabalho,
    autenticar,
    buscarArtesao,
    carregarArtesaos,
    carregarBanco,
    carregarCarrossel,
    carregarCarrosselPadrao,
    carregarCategorias,
    carregarTrabalhos,
    carregarTecnicas,
    emailValido,
    registrarArtesao,
    senhaValida,
    comNomeDoArtesao,
    contarPorStatus,
    encerrarSessao,
    excluirTrabalho,
    formatarData,
    obterSessao,
    salvarArtesao,
    salvarCarrossel,
    salvarSessao,
    salvarTrabalho,
    sessaoDemonstracao,
    trabalhosDoArtesao
};
