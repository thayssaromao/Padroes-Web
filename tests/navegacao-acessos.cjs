const {chromium, firefox} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const base = process.env.PORTAL_URL || 'http://127.0.0.1:8080/';
(async () => {
    for (const [nome, engine] of Object.entries({chromium, firefox})) {
        const browser = await engine.launch();
        const context = await browser.newContext({viewport:{width:1440,height:850},reducedMotion:'reduce'});
        const page = await context.newPage();
        const erros = [];
        page.on('pageerror', e => erros.push(e.message));
        async function rota(caminho, seletor) {
            await page.goto(base + '#' + caminho);
            await page.locator(seletor).first().waitFor();
        }
        async function login(email, senha) {
            await rota('/login', '#modal-login[open]');
            await page.fill('#login-email', email);
            await page.fill('#login-senha', senha);
            await page.locator('#modal-login [name=lembrar]').uncheck();
            await page.locator('#modal-login [type=submit]').click();
            await page.locator('#modal-login').waitFor({state:'hidden'});
            await page.locator('[data-usuario-nome]').waitFor();
        }
        const aberto = () => page.locator('dialog[open]');
        const linhaAna = () => page.locator('[data-corpo] tr').filter({has:page.locator('[data-acao=mais][data-id="ana-martins"]')});
        async function acessoAna() {
            await rota('/painel-liceu/artesaos', '[data-corpo] tr');
            await page.locator('[data-busca]').fill('Ana Martins');
            await page.selectOption('[data-ordem]', 'nome');
            await linhaAna().locator('[data-acao=mais]').click();
            await aberto().locator('[data-alterar-status]').waitFor();
        }
        try {
            await login('liceu@exemplo.com', 'liceu123');
            await rota('/painel-liceu/configuracoes', '[data-acao=gerenciar-tecnicas]');
            await page.locator('[data-acao=gerenciar-tecnicas]').click();
            await page.fill('#gestao-busca', 'a');
            const editar = aberto().locator('[data-editar]').last();
            await editar.scrollIntoViewIfNeeded();
            const rolagem = await page.locator('.gestao-taxonomias__painel').evaluate(el => el.scrollTop);
            const indice = await editar.getAttribute('data-editar');
            await editar.click();
            await page.locator('#taxonomia-form').waitFor();
            await aberto().locator('[data-voltar-dialogo]').click();
            await page.locator('#gestao-busca').waitFor();
            assert.equal(await page.inputValue('#gestao-busca'), 'a');
            await page.waitForFunction(valor => Math.abs(document.querySelector('.gestao-taxonomias__painel').scrollTop - valor) < 2, rolagem);
            assert.equal(await page.evaluate(() => document.activeElement.dataset.editar), indice);
            assert.equal(await aberto().count(), 1);
            await aberto().locator('[data-excluir]').last().click();
            await aberto().getByRole('heading', {name:'Excluir item?'}).waitFor();
            await page.keyboard.press('Escape');
            await page.locator('#gestao-busca').waitFor();
            assert.equal(await page.inputValue('#gestao-busca'), 'a');
            await aberto().getByRole('button', {name:'Concluir',exact:true}).click();

            await acessoAna();
            await aberto().locator('[data-alterar-status]').click();
            await aberto().getByRole('heading', {name:'Revogar acesso?',exact:true}).waitFor();
            await aberto().locator('[data-voltar-dialogo]').click();
            await aberto().locator('span[data-status=ativo]').waitFor();
            await aberto().locator('[data-alterar-status]').click();
            await aberto().locator('[type=submit]').click();
            await aberto().locator('span[data-status=inativo]').waitFor();
            assert.match(await aberto().innerText(), /Este acesso está revogado. Restaurar acesso reativa a conta/);
            assert.doesNotMatch(await aberto().innerText(), /Revogar acesso torna a conta inativa/);
            await aberto().locator('.modal__fechar').click();
            assert.equal(await page.inputValue('[data-busca]'), 'Ana Martins');
            assert.equal(await page.inputValue('[data-ordem]'), 'nome');
            await linhaAna().locator('span[data-status=inativo]').waitFor();
            await linhaAna().locator('[data-acao=mais]').click();
            await aberto().locator('[data-alterar-status]').click();
            await aberto().locator('[type=submit]').click();
            await aberto().locator('span[data-status=ativo]').waitFor();
            await aberto().locator('[data-senha]').click();
            await aberto().getByRole('heading', {name:'Redefinir senha provisória'}).waitFor();
            await aberto().locator('[data-voltar-dialogo]').click();
            await aberto().locator('[data-excluir-cadastro]').click();
            await page.fill('#liceu-senhaAdministrador', 'senha errada');
            await aberto().locator('[type=submit]').click();
            await aberto().locator('[data-erro]').filter({hasText:'Senha do administrador'}).waitFor();
            await aberto().locator('[data-voltar-dialogo]').click();
            await aberto().locator('[data-excluir-cadastro]').click();
            await page.fill('#liceu-senhaAdministrador', 'liceu123');
            await aberto().locator('[type=submit]').click();
            await page.waitForFunction(() => !document.querySelector('dialog[open]'));
            assert.equal(await page.inputValue('[data-busca]'), 'Ana Martins');
            assert.equal(await linhaAna().count(), 0);
            const dados = await page.evaluate(async () => {
                const api = await import('/js/dados.js');
                return {artesao:await api.buscarArtesao('ana-martins'),trabalhos:await api.trabalhosDoArtesao('ana-martins')};
            });
            assert.equal(dados.artesao, undefined);
            assert.deepEqual(dados.trabalhos, []);
            await page.locator('[data-acao=sair]').click();
            await page.locator('[data-confirmar-sair]').click();
            await rota('/login', '#modal-login[open]');
            await page.fill('#login-email', 'ana@exemplo.com');
            await page.fill('#login-senha', 'artesao123');
            await page.locator('#modal-login [type=submit]').click();
            await page.locator('[data-login-erro]').filter({hasText:'inválidos'}).waitFor();
            assert.deepEqual(erros, []);
            console.log(JSON.stringify({browser:nome,voltar:true,buscaRolagemFoco:true,revogarRestaurar:true,excluirCadastro:true,loginBloqueado:true,erros}));
        } catch (e) {
            console.error('Falha em', nome, await page.locator('body').innerText());
            throw e;
        } finally { await browser.close(); }
    }
})().catch(e => {console.error(e); process.exitCode=1;});
