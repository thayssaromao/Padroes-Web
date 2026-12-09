/** Testes de integração do mock, sem dependências: node --test tests/dados.mjs */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";

function armazenamento() {
    const mapa = new Map();
    return {
        clear() { mapa.clear(); },
        getItem(chave) { return mapa.get(chave) ?? null; },
        removeItem(chave) { mapa.delete(chave); },
        setItem(chave, valor) { mapa.set(chave, String(valor)); }
    };
}
globalThis.localStorage = armazenamento();
globalThis.sessionStorage = armazenamento();
const requisicoes = [];
globalThis.fetch = async function (caminho) {
    requisicoes.push(caminho);
    const conteudo = await readFile(new URL("../" + caminho, import.meta.url));
    return {json: async () => JSON.parse(conteudo), ok: true};
};
const fonte = await readFile(new URL("../js/dados.js", import.meta.url), "utf8");
const dados = await import("data:text/javascript;base64,"
    + Buffer.from(fonte).toString("base64"));

test("base única compartilha requisições concorrentes e isola as leituras", async () => {
    const [artesaos, trabalhos, categorias, tecnicas] = await Promise.all([
        dados.carregarArtesaos(), dados.carregarTrabalhos(),
        dados.carregarCategorias(), dados.carregarTecnicas()
    ]);
    assert.deepEqual(requisicoes, ["data/banco.json"]);
    assert.ok(artesaos.length && trabalhos.length && tecnicas.length);
    categorias.categorias.length = 0;
    tecnicas[0].nome = "Alteração externa";
    assert.ok((await dados.carregarCategorias()).categorias.length);
    assert.notEqual((await dados.carregarTecnicas())[0].nome, "Alteração externa");
});

test("base indisponível ou inválida permite nova tentativa sem apagar dados locais", async () => {
    const fetchOriginal = globalThis.fetch;
    const isolado = await import("data:text/javascript;base64,"
        + Buffer.from(fonte + "\n// teste de recuperação").toString("base64"));
    localStorage.setItem("preservar", "registro local");
    try {
        globalThis.fetch = async () => ({ok: false});
        await assert.rejects(isolado.carregarArtesaos(), /Falha ao carregar/);
        globalThis.fetch = async () => ({ok: true, json: async () => ({versao: 99})});
        await assert.rejects(isolado.carregarArtesaos(), /Base JSON inválida/);
        globalThis.fetch = fetchOriginal;
        assert.ok((await isolado.carregarArtesaos()).length);
        assert.equal(localStorage.getItem("preservar"), "registro local");
    } finally {
        globalThis.fetch = fetchOriginal;
        localStorage.removeItem("preservar");
    }
});

function limpar() {
    localStorage.clear();
    sessionStorage.clear();
}

async function entrarArtesao() {
    return dados.autenticar("ana@exemplo.com", "artesao123", false);
}
async function entrarLiceu() {
    return dados.autenticar("liceu@exemplo.com", "liceu123");
}
function novo(titulo = "Peça de integração") {
    return {
        artesaoId: "ana-martins", categoria: "Decoração",
        descricao: "Peça artesanal", imagens: [], status: "em-analise",
        tecnica: "Cerâmica", titulo
    };
}

test("envio, aprovação, leitura compartilhada e edição voltando à análise", async () => {
    limpar();
    await entrarArtesao();
    const enviado = await dados.salvarTrabalho(novo());
    assert.equal(enviado.status, "em-analise");
    await assert.rejects(dados.atualizarStatusTrabalho(enviado.id, "publicado"));
    await entrarLiceu();
    await dados.atualizarStatusTrabalho(enviado.id, "publicado");
    const publicado = (await dados.carregarTrabalhos()).find(x => x.id === enviado.id);
    assert.ok(publicado.publicadoEm);
    await entrarArtesao();
    const editado = await dados.salvarTrabalho({...publicado, titulo: "Peça corrigida"});
    assert.equal(editado.status, "em-analise");
    assert.equal(editado.publicadoEm, null);
});

test("rejeição exige motivo, artesão lê e reenvia à mesma fila", async () => {
    limpar();
    await entrarArtesao();
    const enviado = await dados.salvarTrabalho(novo());
    await entrarLiceu();
    await assert.rejects(dados.atualizarStatusTrabalho(enviado.id, "rejeitado", "  "));
    await dados.atualizarStatusTrabalho(enviado.id, "rejeitado", "Rever fotos");
    await entrarArtesao();
    const rejeitado = (await dados.trabalhosDoArtesao("ana-martins"))
        .find(x => x.id === enviado.id);
    assert.equal(rejeitado.motivoRejeicao, "Rever fotos");
    const reenviado = await dados.salvarTrabalho({...rejeitado, status: "reenviado"});
    assert.equal(reenviado.status, "reenviado");
    assert.equal(reenviado.motivoRejeicao, null);
    await entrarLiceu();
    await dados.atualizarStatusTrabalho(enviado.id, "publicado");
});

test("cadastro administrativo cria credencial e desativação revoga sessão", async () => {
    limpar();
    await assert.rejects(dados.salvarArtesao({nome: "Sem permissão"}));
    await entrarLiceu();
    const artesao = await dados.salvarArtesao({
        email: "novo@exemplo.com", nome: "Novo artesão", senha: "nova123"
    });
    assert.equal(artesao.senha, undefined);
    assert.ok(artesao.cadastradoEm);
    await dados.autenticar("novo@exemplo.com", "nova123", false);
    assert.equal(dados.obterSessao().artesaoId, artesao.id);
    await entrarLiceu();
    await dados.salvarArtesao({...artesao, status: "inativo"});
    await assert.rejects(dados.autenticar("novo@exemplo.com", "nova123"));
    dados.salvarSessao({artesaoId: artesao.id, perfil: "painel-artesao"});
    assert.equal(dados.obterSessao(), null);
});

test("ownership, bloqueio durante análise e exclusão dos próprios rascunhos", async () => {
    limpar();
    await entrarArtesao();
    await assert.rejects(dados.salvarTrabalho({...novo(), artesaoId: "carlos-silva"}));
    const enviado = await dados.salvarTrabalho(novo());
    await assert.rejects(dados.salvarTrabalho({...enviado, titulo: "Alteração indevida"}));
    await assert.rejects(dados.excluirTrabalho(enviado.id));
    const rascunho = await dados.salvarTrabalho({...novo(), status: "rascunho"});
    await dados.excluirTrabalho(rascunho.id);
    assert.equal((await dados.carregarTrabalhos()).some(x => x.id === rascunho.id), false);
});

test("leituras não mutam base, lembrar e logout respeitam armazenamento", async () => {
    limpar();
    await entrarArtesao();
    assert.ok(sessionStorage.getItem("liceu:sessao"));
    assert.equal(localStorage.getItem("liceu:sessao"), null);
    const lista = await dados.carregarArtesaos();
    lista[0].nome = "Mutação acidental";
    assert.notEqual((await dados.carregarArtesaos())[0].nome, lista[0].nome);
    await entrarLiceu();
    assert.ok(localStorage.getItem("liceu:sessao"));
    assert.equal(sessionStorage.getItem("liceu:sessao"), null);
    dados.encerrarSessao();
    assert.equal(dados.obterSessao(), null);
});

test("falha de armazenamento não confirma alterações nem modifica a base", async () => {
    limpar();
    await entrarArtesao();
    const original = localStorage.setItem;
    const antes = localStorage.getItem("liceu:base:v1");
    localStorage.setItem = function () { throw new Error("QuotaExceededError"); };
    try {
        await assert.rejects(dados.salvarTrabalho(novo()), /Não foi possível salvar/);
        assert.equal(localStorage.getItem("liceu:base:v1"), antes);
    } finally {
        localStorage.setItem = original;
    }
});

test("e-mail único e taxonomias predefinidas são validados", async () => {
    limpar();
    await entrarArtesao();
    await assert.rejects(dados.salvarTrabalho({...novo(), tecnica: "Inventada"}));
    await entrarLiceu();
    await assert.rejects(dados.salvarArtesao({
        email: "ana@exemplo.com", nome: "Duplicado", senha: "nova123"
    }));
    await assert.rejects(dados.salvarArtesao({email: "inválido", nome: "Inválido"}));
    await assert.rejects(dados.autenticar("ana@exemplo.com", "errada"));
});

test("credenciais novas usam hash com salt e sessões nunca guardam senha", async () => {
    limpar();
    await entrarLiceu();
    const a = await dados.salvarArtesao({
        email: "hash-a@exemplo.com", nome: "Hash A", senha: "segredo123"
    });
    const b = await dados.salvarArtesao({
        email: "hash-b@exemplo.com", nome: "Hash B", senha: "segredo123"
    });
    const texto = localStorage.getItem("liceu:base:v1");
    const base = JSON.parse(texto);
    assert.equal(texto.includes("segredo123"), false);
    assert.equal(base.credenciais[a.id].algoritmo, "PBKDF2-SHA-256");
    assert.notEqual(base.credenciais[a.id].salt, base.credenciais[b.id].salt);
    assert.notEqual(base.credenciais[a.id].hash, base.credenciais[b.id].hash);
    await dados.autenticar(a.email, "segredo123", true);
    assert.equal(dados.obterSessao().artesaoId, a.id);
    dados.salvarSessao({...dados.obterSessao(), senha: "nunca-persistir"});
    assert.equal(localStorage.getItem("liceu:sessao").includes("senha"), false);
});

test("migração remove senha legada sem perder os dados nem o acesso", async () => {
    limpar();
    localStorage.setItem("liceu:base:v1", JSON.stringify({
        artesaos: [], credenciais: {"ana-martins": "provisoria123"},
        trabalhos: [{...novo("Preservado"), id: "preservado"}]
    }));
    await dados.carregarArtesaos();
    assert.equal(localStorage.getItem("liceu:base:v1").includes("provisoria123"), false);
    await dados.autenticar("ana@exemplo.com", "provisoria123", false);
    assert.equal(dados.obterSessao().artesaoId, "ana-martins");
    assert.ok((await dados.carregarTrabalhos()).some(x => x.id === "preservado"));
    await assert.rejects(dados.autenticar("ana@exemplo.com", "artesao123"));
});

test("autocadastro integra credenciais, perfil pendente e ativação ao completar", async () => {
    limpar();
    const cadastro = {nome: "Nova artesã", email: "nova@teste.local", senha: "Nova123!", confirmar: "Nova123!"};
    await assert.rejects(dados.registrarArtesao({...cadastro, confirmar: "outra"}));
    await assert.rejects(dados.registrarArtesao({...cadastro, email: "admin@liceu.mock"}));
    const sessao = await dados.registrarArtesao(cadastro);
    assert.equal(dados.obterSessao().artesaoId, sessao.artesaoId);
    const inicial = await dados.buscarArtesao(sessao.artesaoId);
    assert.equal(inicial.status, "inativo");
    assert.equal(inicial.cadastroPendente, true);
    assert.equal(localStorage.getItem("liceu:base:v1").includes(cadastro.senha), false);
    await assert.rejects(dados.registrarArtesao(cadastro));
    dados.encerrarSessao();
    await dados.autenticar(cadastro.email, cadastro.senha);
    const completo = await dados.salvarArtesao({...inicial, categorias: ["Decoração"], tecnicas: ["Cerâmica"]});
    assert.equal(completo.status, "ativo");
    assert.equal(completo.cadastroPendente, false);
    await entrarLiceu();
    await dados.salvarArtesao({...completo, status: "inativo"});
    await assert.rejects(dados.autenticar(cadastro.email, cadastro.senha));
});

test("formatos locais anteriores preservam contas e trabalhos na integração", async () => {
    limpar();
    const artesao = {id: "legado", nome: "Legado", email: "legado@teste.local", status: "ativo", categorias: ["Decoração"], tecnicas: ["Cerâmica"]};
    localStorage.setItem("liceu:artesaos", JSON.stringify([artesao]));
    localStorage.setItem("liceu:usuarios", JSON.stringify([{artesaoId: artesao.id, email: artesao.email, senha: "Legado123!", perfil: "painel-artesao"}]));
    localStorage.setItem("liceu:trabalhos", JSON.stringify([{...novo("Legado preservado"), id: "legado-trabalho", artesaoId: artesao.id}]));
    await dados.autenticar(artesao.email, "Legado123!");
    assert.equal(dados.obterSessao().artesaoId, artesao.id);
    assert.ok((await dados.carregarTrabalhos()).some(x => x.id === "legado-trabalho"));
    assert.equal(JSON.parse(localStorage.getItem("liceu:base:v1")).credenciais.legado.algoritmo, "PBKDF2-SHA-256");
    assert.ok(localStorage.getItem("liceu:artesaos"));
});

test("contas de demonstração da main permanecem disponíveis", async () => {
    limpar();
    assert.equal((await dados.autenticar("admin@liceu.mock", "admin123")).perfil, "painel-liceu");
    assert.equal((await dados.autenticar("artesao@liceu.mock", "artesao123")).artesaoId, "ana-martins");
    const perfil = await dados.buscarArtesao("ana-martins");
    await assert.rejects(dados.salvarArtesao({...perfil, email: "admin@liceu.mock"}));
});


test("trabalhos preservam múltiplas classificações no envio, moderação e edição", async () => {
    limpar();
    await entrarArtesao();
    const trabalho = await dados.salvarTrabalho({...novo("Trabalho misto"),
        categorias: ["Decoração", "Utilitários", "Decoração"],
        tecnicas: ["Cerâmica", "Bordado", "Bordado"]});
    assert.deepEqual(trabalho.categorias, ["Decoração", "Utilitários"]);
    assert.deepEqual(trabalho.tecnicas, ["Cerâmica", "Bordado"]);
    const persistido = JSON.parse(localStorage.getItem("liceu:base:v1")).trabalhos[0];
    assert.equal(Object.hasOwn(persistido, "categoria"), false);
    assert.equal(Object.hasOwn(persistido, "tecnica"), false);
    await entrarLiceu();
    await dados.atualizarStatusTrabalho(trabalho.id, "publicado");
    const publicado = (await dados.carregarTrabalhos()).find(t => t.id === trabalho.id);
    assert.deepEqual(publicado.categorias, ["Decoração", "Utilitários"]);
    assert.deepEqual(publicado.tecnicas, ["Cerâmica", "Bordado"]);
    const editado = await dados.salvarTrabalho({...publicado,
        categorias: ["Acessórios", "Outros"], tecnicas: ["Bordado", "Madeira"]});
    assert.deepEqual(editado.categorias, ["Acessórios", "Outros"]);
    assert.deepEqual(editado.tecnicas, ["Bordado", "Madeira"]);
});

test("classificação antiga é lida como lista sem apagar o armazenamento", async () => {
    limpar();
    const legado = {...novo("Legado"), id: "legado"};
    localStorage.setItem("liceu:base:v1", JSON.stringify({artesaos: [], credenciais: {}, trabalhos: [legado]}));
    const antes = localStorage.getItem("liceu:base:v1");
    const trabalho = (await dados.carregarTrabalhos()).find(t => t.id === "legado");
    assert.deepEqual(trabalho.categorias, ["Decoração"]);
    assert.deepEqual(trabalho.tecnicas, ["Cerâmica"]);
    assert.equal(localStorage.getItem("liceu:base:v1"), antes);
});

test("envio valida todas as opções e exige ambos os grupos; rascunho aceita listas vazias", async () => {
    limpar();
    await entrarArtesao();
    const valido = {...novo(), categorias: ["Decoração", "Utilitários"], tecnicas: ["Cerâmica", "Bordado"]};
    await assert.rejects(dados.salvarTrabalho({...valido, categorias: []}), /pelo menos uma/);
    await assert.rejects(dados.salvarTrabalho({...valido, tecnicas: []}), /pelo menos uma/);
    await assert.rejects(dados.salvarTrabalho({...valido, categorias: ["Decoração", "Inventada"]}));
    await assert.rejects(dados.salvarTrabalho({...valido, tecnicas: ["Cerâmica", "Inventada"]}));
    await assert.rejects(dados.salvarTrabalho({...valido, categorias: "Decoração"}), /devem ser listas/);
    const rascunho = await dados.salvarTrabalho({...valido, status: "rascunho", categorias: [], tecnicas: []});
    assert.deepEqual(rascunho.categorias, []);
    assert.deepEqual(rascunho.tecnicas, []);
});

test("carrossel da Home usa as fotos padrão e só o Liceu salva de 1 a 6 fotos", async () => {
    limpar();
    const padrao = await dados.carregarCarrossel();
    assert.equal(padrao.length, 4);
    assert.ok(padrao.every(foto => foto.src.startsWith("assets/img/carrossel/")));
    await entrarArtesao();
    const recorte = {alt: "  Peça em cerâmica  ", src: "data:image/jpeg;base64,AAAA"};
    await assert.rejects(dados.salvarCarrossel([recorte]), /conta autorizada/);
    await entrarLiceu();
    await assert.rejects(dados.salvarCarrossel([]), /de 1 a 6/);
    await assert.rejects(dados.salvarCarrossel(Array(7).fill(recorte)), /de 1 a 6/);
    await assert.rejects(dados.salvarCarrossel([{src: "javascript:alert(1)"}]), /inválida/);
    await assert.rejects(dados.salvarCarrossel([{src: "assets/img/../../x.jpg"}]), /inválida/);
    const salvas = await dados.salvarCarrossel([recorte, {src: padrao[0].src}]);
    assert.deepEqual(salvas, [
        {alt: "Peça em cerâmica", src: recorte.src},
        {alt: "", src: padrao[0].src}
    ]);
    assert.deepEqual(await dados.carregarCarrossel(), salvas);
    assert.deepEqual(await dados.carregarCarrosselPadrao(), padrao);
});

test("taxonomias: criação, duplicatas, renomeação de vínculos e exclusão protegida", async () => {
    limpar();
    await entrarLiceu();
    await dados.alterarTaxonomia("categorias", null, "Papelaria");
    await assert.rejects(dados.alterarTaxonomia("categorias", null, "papelaria"), /Já existe/);
    const antes = (await dados.carregarTrabalhos()).filter(x => x.categorias.includes("Decoração"));
    await dados.alterarTaxonomia("categorias", "Decoração", "Arte decorativa");
    const depois = await dados.carregarTrabalhos();
    assert.ok(antes.length);
    for (const item of antes) {
        assert.ok(depois.find(x => x.id === item.id).categorias.includes("Arte decorativa"));
        assert.ok(!depois.find(x => x.id === item.id).categorias.includes("Decoração"));
    }
    const perfil = await dados.buscarArtesao("ana-martins");
    assert.ok(perfil.categorias.includes("Arte decorativa"));
    const base = localStorage.getItem("liceu:base:v1");
    await assert.rejects(dados.alterarTaxonomia("categorias", "Arte decorativa", null), /em uso/);
    assert.equal(localStorage.getItem("liceu:base:v1"), base);
    await dados.alterarTaxonomia("categorias", "Papelaria", null);
    assert.ok(!(await dados.carregarCategorias()).categorias.includes("Papelaria"));
    await dados.alterarTaxonomia("tecnicas", null, "Origami", "Dobradura manual de papel.");
    assert.ok((await dados.carregarTecnicas()).some(x => x.nome === "Origami"));
    await entrarArtesao();
    await assert.rejects(dados.alterarTaxonomia("tecnicas", null, "Teste"), /autorizada/);
});

test("configurações: validação, persistência e destaque na aprovação", async () => {
    limpar();
    await entrarLiceu();
    const padrao = dados.carregarConfiguracoes();
    assert.throws(() => dados.salvarConfiguracoes({...padrao, email: "inválido"}), /válido/);
    assert.throws(() => dados.salvarConfiguracoes({...padrao, instagram: "javascript:alert(1)"}), /Instagram/);
    dados.salvarConfiguracoes({...padrao, nome: "Instituição teste", destaque: false, recentes: false});
    assert.equal(dados.carregarConfiguracoes().nome, "Instituição teste");
    await entrarArtesao();
    assert.throws(() => dados.salvarConfiguracoes(padrao), /autorizada/);
    const trabalho = await dados.salvarTrabalho(novo());
    await entrarLiceu();
    await dados.atualizarStatusTrabalho(trabalho.id, "publicado");
    assert.equal((await dados.carregarTrabalhos()).find(x => x.id === trabalho.id).destaque, false);
});

test("permissões suspendem escritas do artesão sem conceder poderes administrativos", async () => {
    limpar();
    await entrarArtesao();
    const trabalho = await dados.salvarTrabalho({...novo(), status: "rascunho"});
    await entrarLiceu();
    await dados.salvarPermissoes("ana-martins", {perfil: false, trabalhos: false});
    await entrarArtesao();
    await assert.rejects(dados.salvarTrabalho(novo()), /permissão/);
    await assert.rejects(dados.excluirTrabalho(trabalho.id), /permissão/);
    await assert.rejects(dados.salvarArtesao(await dados.buscarArtesao("ana-martins")), /permissão/);
    await assert.rejects(dados.salvarPermissoes("ana-martins", {perfil: true, trabalhos: true}), /autorizada/);
    await entrarLiceu();
    await dados.salvarPermissoes("ana-martins", {perfil: true, trabalhos: true});
    await entrarArtesao();
    assert.ok(await dados.salvarTrabalho(novo()));
});

test("troca de senha administrativa invalida a antiga nos dois aliases e protege falhas", async () => {
    limpar();
    await entrarLiceu();
    await assert.rejects(dados.alterarSenha("errada", "Nova123!", "Nova123!"), /atual incorreta/);
    assert.equal(localStorage.getItem("liceu:base:v1"), null);
    await dados.alterarSenha("liceu123", "Nova123!", "Nova123!");
    assert.ok(dados.obterSessao());
    dados.encerrarSessao();
    await assert.rejects(entrarLiceu(), /inválidos/);
    await assert.rejects(dados.autenticar("admin@liceu.mock", "admin123"), /inválidos/);
    assert.equal((await dados.autenticar("liceu@exemplo.com", "Nova123!")).perfil, "painel-liceu");
    assert.equal((await dados.autenticar("admin@liceu.mock", "Nova123!")).perfil, "painel-liceu");
    assert.ok(!localStorage.getItem("liceu:base:v1").includes("Nova123!"));
});

test("artesão troca a própria senha e falha de armazenamento preserva a credencial", async () => {
    limpar();
    await entrarArtesao();
    const gravar = localStorage.setItem;
    localStorage.setItem = () => { throw new Error("quota"); };
    await assert.rejects(dados.alterarSenha("artesao123", "Nova123!", "Nova123!"), /Não foi possível salvar/);
    localStorage.setItem = gravar;
    await entrarArtesao();
    await dados.alterarSenha("artesao123", "Nova123!", "Nova123!");
    await assert.rejects(entrarArtesao(), /inválidos/);
    assert.equal((await dados.autenticar("ana@exemplo.com", "Nova123!")).artesaoId, "ana-martins");
});

test("técnicas preservam descrições institucionais e edição acompanha a renomeação", async () => {
    limpar();
    const iniciais = await dados.carregarTecnicas();
    assert.ok(iniciais.length);
    assert.ok(iniciais.every(item => item.descricao.trim()));
    const ceramica = iniciais.find(item => item.nome === "Cerâmica");
    assert.match(ceramica.descricao, /argila/);
    await entrarLiceu();
    await assert.rejects(dados.alterarTaxonomia("tecnicas", null, "Origami", "   "), /descrição/);
    await assert.rejects(dados.alterarTaxonomia("tecnicas", null, "Origami", "a".repeat(2001)), /descrição/);
    const descricao = 'Dobradura de papel para criar figuras, sem cola ou corte.';
    await dados.alterarTaxonomia("tecnicas", null, "Origami", descricao);
    await dados.alterarTaxonomia("tecnicas", "Origami", "Dobradura em papel");
    let tecnicas = await dados.carregarTecnicas();
    assert.equal(tecnicas.find(item => item.nome === "Dobradura em papel").descricao, descricao);
    assert.ok(!tecnicas.some(item => item.nome === "Origami"));
    const nova = 'Modelagem manual em argila e queima em forno.';
    await dados.alterarTaxonomia("tecnicas", "Cerâmica", "Cerâmica artística", nova);
    tecnicas = await dados.carregarTecnicas();
    const editada = tecnicas.find(item => item.nome === "Cerâmica artística");
    assert.equal(editada.id, ceramica.id);
    assert.deepEqual(editada.materiais, ceramica.materiais);
    assert.equal(editada.descricao, nova);
    assert.ok((await dados.buscarArtesao("ana-martins")).tecnicas.includes(editada.nome));
    assert.ok((await dados.carregarTrabalhos()).some(item => item.tecnicas.includes(editada.nome)));
    // Os consumidores recebem cópias, sem alterar o texto salvo em memória.
    editada.descricao = "Alterada fora da camada de dados";
    assert.equal((await dados.carregarTecnicas()).find(item => item.id === ceramica.id).descricao, nova);
    const base = localStorage.getItem("liceu:base:v1");
    await entrarArtesao();
    await assert.rejects(dados.alterarTaxonomia("tecnicas", "Cerâmica artística", "Cerâmica artística", "Outra"), /autorizada/);
    assert.equal(localStorage.getItem("liceu:base:v1"), base);
});

test("exclusão e falha de escrita não deixam descrições órfãs ou parciais", async () => {
    limpar();
    await entrarLiceu();
    await dados.alterarTaxonomia("tecnicas", null, "Origami", "Dobradura de papel.");
    const base = localStorage.getItem("liceu:base:v1");
    const gravar = localStorage.setItem;
    try {
        localStorage.setItem = () => { throw new Error("quota"); };
        await assert.rejects(dados.alterarTaxonomia("tecnicas", "Origami", "Papel dobrado", "Nova descrição."), /Não foi possível salvar/);
    } finally { localStorage.setItem = gravar; }
    assert.equal(localStorage.getItem("liceu:base:v1"), base);
    await dados.alterarTaxonomia("tecnicas", "Origami", null);
    assert.ok(!(await dados.carregarTecnicas()).some(item => item.nome === "Origami"));
    await dados.alterarTaxonomia("tecnicas", null, "Origami", "Outra descrição para o novo registro.");
    assert.equal((await dados.carregarTecnicas()).find(item => item.nome === "Origami").descricao, "Outra descrição para o novo registro.");
});

test("status de usuários valida valores e permite desativar e reativar sem perder o cadastro", async () => {
    limpar();
    await entrarLiceu();
    const ana = await dados.buscarArtesao("ana-martins");
    await assert.rejects(dados.salvarArtesao({...ana, status:"publicado"}), /status de conta válido/);
    await dados.salvarArtesao({...ana, status:"inativo"});
    await assert.rejects(entrarArtesao(), /inativa/);
    await entrarLiceu();
    const inativa = await dados.buscarArtesao(ana.id);
    assert.equal(inativa.status, "inativo");
    assert.deepEqual(inativa.tecnicas, ana.tecnicas);
    assert.deepEqual(inativa.categorias, ana.categorias);
    await dados.salvarArtesao({...inativa, status:"ativo"});
    assert.equal((await entrarArtesao()).artesaoId, ana.id);
    // O próprio usuário não consegue alterar o status concedido pelo Liceu.
    await dados.salvarArtesao({...ana, status:"inativo"});
    assert.equal((await dados.buscarArtesao(ana.id)).status, "ativo");
});

test("excluir cadastro encerra login e sessão e retira perfil e trabalhos sem restaurar por edição", async () => {
    limpar();
    const sessao = await entrarArtesao();
    const rascunho = await dados.salvarTrabalho({...novo(), status:"rascunho"});
    await assert.rejects(dados.excluirCadastroArtesao(sessao.artesaoId, "liceu123"), /autorizada/);
    await entrarLiceu();
    const ana = await dados.buscarArtesao(sessao.artesaoId);
    await dados.salvarArtesao({...ana, senha:"Temporaria123!"});
    const antes = localStorage.getItem("liceu:base:v1");
    await assert.rejects(dados.excluirCadastroArtesao(ana.id, "errada"), /Senha do administrador/);
    assert.equal(localStorage.getItem("liceu:base:v1"), antes);
    await dados.excluirCadastroArtesao(ana.id, "liceu123");
    assert.equal(await dados.buscarArtesao(ana.id), undefined);
    assert.ok(!(await dados.carregarTrabalhos()).some(item => item.artesaoId === ana.id));
    assert.equal((await dados.trabalhosDoArtesao(ana.id)).length, 0);
    const persistida = JSON.parse(localStorage.getItem("liceu:base:v1"));
    assert.equal(persistida.credenciais[ana.id], undefined);
    assert.ok(persistida.trabalhos.find(item => item.id === rascunho.id).excluido);
    await assert.rejects(dados.salvarArtesao({...ana, status:"ativo"}), /excluído/);
    await assert.rejects(dados.salvarTrabalho(novo()), /cadastro excluído/);
    await assert.rejects(dados.autenticar(ana.email, "Temporaria123!"), /inválidos/);
    dados.salvarSessao(sessao, false);
    assert.equal(dados.obterSessao(), null);
});

test("falha de armazenamento na exclusão preserva conta, credenciais e trabalhos", async () => {
    limpar();
    await entrarLiceu();
    const ana = await dados.buscarArtesao("ana-martins");
    await dados.salvarArtesao({...ana, senha:"Temporaria123!"});
    const antes = localStorage.getItem("liceu:base:v1");
    const gravar = localStorage.setItem;
    try {
        localStorage.setItem = () => { throw new Error("quota"); };
        await assert.rejects(dados.excluirCadastroArtesao(ana.id, "liceu123"), /Não foi possível salvar/);
    } finally { localStorage.setItem = gravar; }
    assert.equal(localStorage.getItem("liceu:base:v1"), antes);
    assert.equal((await dados.autenticar(ana.email, "Temporaria123!")).artesaoId, ana.id);
});

test("compatibilidade legada não recria o acesso de um cadastro excluído", async () => {
    limpar();
    localStorage.setItem("liceu:usuarios", JSON.stringify([
        {artesaoId:"ana-martins", email:"ana@exemplo.com", senha:"Legada123!"}
    ]));
    await entrarLiceu();
    await dados.excluirCadastroArtesao("ana-martins", "liceu123");
    await dados.carregarArtesaos();
    await dados.carregarTrabalhos();
    assert.equal(JSON.parse(localStorage.getItem("liceu:base:v1")).credenciais["ana-martins"], undefined);
    await assert.rejects(dados.autenticar("ana@exemplo.com", "Legada123!"), /inválidos/);
});

test("exclusão exige a senha atual do administrador e rejeita senhas anteriores sem alterar o cadastro", async () => {
    limpar();
    await entrarLiceu();
    await dados.alterarSenha("liceu123", "Admin123!", "Admin123!");
    const antes = localStorage.getItem("liceu:base:v1");
    for (const senha of [undefined, "", "liceu123", "admin123", "ana@exemplo.com"]) {
        await assert.rejects(dados.excluirCadastroArtesao("ana-martins", senha), /Senha do administrador incorreta/);
        assert.equal(localStorage.getItem("liceu:base:v1"), antes);
    }
    await dados.excluirCadastroArtesao("ana-martins", "Admin123!");
    assert.equal(await dados.buscarArtesao("ana-martins"), undefined);
    assert.ok(!localStorage.getItem("liceu:base:v1").includes("Admin123!"));
});

test("sessão escrita à mão no navegador não dá acesso", async () => {
    limpar();
    localStorage.setItem("liceu:sessao", JSON.stringify({perfil: "painel-liceu"}));
    assert.equal(dados.obterSessao(), null);
    localStorage.setItem("liceu:sessao", JSON.stringify({token: "inventado"}));
    assert.equal(dados.obterSessao(), null);
    await entrarLiceu();
    assert.equal(dados.obterSessao().perfil, "painel-liceu");
});

test("sessão vence por inatividade e por tempo máximo", async () => {
    const agoraReal = Date.now;
    let agora = agoraReal();
    Date.now = () => agora;
    try {
        limpar();
        await entrarArtesao();
        const normal = dados.PRAZOS_SESSAO.normal;
        agora += normal.inatividade - 1000;
        assert.ok(dados.obterSessao(), "ainda dentro do prazo");
        agora += normal.inatividade + 1000;
        assert.equal(dados.obterSessao(), null, "venceu por inatividade");
        assert.equal(sessionStorage.getItem("liceu:sessao"), null);

        await entrarLiceu();
        const lembrar = dados.PRAZOS_SESSAO.lembrar;
        const fim = agora + lembrar.maximo;
        while (agora < fim) {
            agora += lembrar.inatividade / 2;
            dados.obterSessao();
        }
        agora += 60 * 1000;
        assert.equal(dados.obterSessao(), null, "venceu pelo tempo máximo");
    } finally {
        Date.now = agoraReal;
    }
});

test("login bloqueia depois de várias senhas erradas", async () => {
    limpar();
    for (let tentativa = 0; tentativa < 5; tentativa += 1) {
        await assert.rejects(dados.autenticar("ana@exemplo.com", "errada"),
            /inválidos/);
    }
    await assert.rejects(dados.autenticar("ana@exemplo.com", "artesao123"),
        /Muitas tentativas/);
    await dados.autenticar("liceu@exemplo.com", "liceu123");
    localStorage.removeItem("liceu:tentativas");
    await entrarArtesao();
});

test("senha nova usa 600 mil iterações e a antiga é refeita no login", async () => {
    limpar();
    assert.ok(dados.ITERACOES_SENHA >= 600000);
    await entrarLiceu();
    const artesao = await dados.salvarArtesao({
        email: "hash@exemplo.com", nome: "Hash", senha: "senha123"
    });
    const base = JSON.parse(localStorage.getItem("liceu:base:v1"));
    assert.equal(base.credenciais[artesao.id].iteracoes, dados.ITERACOES_SENHA);

    // Simula uma credencial criada antes, com 120 mil iterações.
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const chave = await crypto.subtle.importKey("raw",
        new TextEncoder().encode("senha123"), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({
        hash: "SHA-256", iterations: 120000, name: "PBKDF2", salt
    }, chave, 256);
    base.credenciais[artesao.id] = {
        algoritmo: "PBKDF2-SHA-256",
        hash: Buffer.from(bits).toString("base64"),
        iteracoes: 120000,
        salt: Buffer.from(salt).toString("base64")
    };
    localStorage.setItem("liceu:base:v1", JSON.stringify(base));

    await dados.autenticar("hash@exemplo.com", "senha123");
    const depois = JSON.parse(localStorage.getItem("liceu:base:v1"));
    assert.equal(depois.credenciais[artesao.id].iteracoes, dados.ITERACOES_SENHA);
    await dados.autenticar("hash@exemplo.com", "senha123");
});
