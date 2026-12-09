const {chromium, firefox} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const base = process.env.PORTAL_URL || 'http://127.0.0.1:8080/';

(async () => {
    for (const [nome, engine] of Object.entries({chromium, firefox})) {
        const browser = await engine.launch({headless: true});
        const page = await browser.newPage();
        const erros = [];
        page.on('pageerror', erro => erros.push(erro.message));
        async function rota(caminho, seletor) {
            await page.goto(base + '#' + caminho);
            await page.locator(seletor).waitFor();
        }
        async function login(email, senha) {
            await rota('/login', '#modal-login[open]');
            await page.fill('#login-email', email);
            await page.fill('#login-senha', senha);
            await page.locator('#modal-login [type=submit]').click();
            await page.locator('#modal-login').waitFor({state: 'hidden'});
            await page.locator('[data-usuario-nome]').waitFor();
        }
        async function sair() {
            await page.locator('[data-acao="sair"]').click();
            await page.locator('[data-confirmar-sair]').click();
            await page.locator('#inicio-produtos').waitFor();
        }
        async function adicionar(tipo, valor) {
            await page.locator('[data-acao="adicionar-' + tipo + '"]').click();
            await page.fill('#taxonomia-nome', valor);
            if (tipo === 'tecnica') {
                await page.fill('#taxonomia-descricao', 'Dobradura manual de papel para criar figuras e objetos.');
            }
            await page.locator('[form="taxonomia-form"]').click();
            await page.locator('#taxonomia-form').waitFor({state: 'hidden'});
        }
        try {
            await login('liceu@exemplo.com', 'liceu123');
            await rota('/painel-liceu/configuracoes', '#config-nome');
            await page.waitForFunction(() => document.querySelector('#config-nome').value === 'Liceu de Ofícios Criativos');
            assert.equal(await page.locator('[data-formulario] :disabled').count(), 0);
            await adicionar('categoria', 'Papelaria');
            await adicionar('tecnica', 'Origami');
            await page.locator('[data-acao="gerenciar-tecnicas"]').click();
            await page.fill('#gestao-busca', 'ARGILA');
            assert.equal(await page.locator('dialog[open] [data-editar]').count(), 1);
            assert.match(await page.locator('dialog[open] [data-lista]').innerText(), /Cerâmica/);
            await page.fill('#gestao-busca', 'sem resultado fictício');
            await page.locator('.gestao-taxonomias__vazio').waitFor();
            assert.equal(await page.locator('dialog[open] [data-editar]').count(), 0);
            await page.fill('#gestao-busca', '');
            await page.locator('dialog[open] li').filter({hasText:'Origami'}).getByRole('button', {name:'Editar', exact:true}).click();
            assert.equal(await page.inputValue('#taxonomia-descricao'), 'Dobradura manual de papel para criar figuras e objetos.');
            await page.fill('#taxonomia-nome', 'Dobradura em papel');
            await page.fill('#taxonomia-descricao', 'Composições geométricas feitas por dobraduras manuais de papel.');
            await page.locator('[form="taxonomia-form"]').click();
            await page.locator('dialog[open] [data-lista]').waitFor();
            await page.locator('dialog[open] li').filter({hasText:'Cerâmica'}).getByRole('button', {name:'Editar', exact:true}).click();
            assert.match(await page.inputValue('#taxonomia-descricao'), /argila/);
            await page.fill('#taxonomia-descricao', 'Modelagem de argila com acabamento em esmaltação e queima.');
            await page.locator('[form="taxonomia-form"]').click();
            await page.locator('dialog[open] [data-lista]').waitFor();
            await page.locator('dialog[open] .modal__fechar').click();
            await page.locator('[data-acao="gerenciar-categorias"]').click();
            const linha = page.locator('dialog[open] li').filter({hasText: 'Decoração'});
            await linha.getByRole('button', {name: 'Renomear'}).click();
            await page.fill('#taxonomia-nome', 'Arte decorativa');
            await page.locator('[form="taxonomia-form"]').click();
            await page.locator('dialog[open] [data-lista]').waitFor();
            await page.locator('dialog[open] li').filter({hasText: 'Arte decorativa'}).getByRole('button', {name: 'Excluir', exact: true}).click();
            await page.locator('[data-confirmar]').click();
            await page.locator('dialog[open] [data-erro]').filter({hasText: 'em uso'}).waitFor();
            await page.locator('dialog[open] .modal__fechar').click();
            await page.locator('dialog[open] [data-lista]').waitFor();
            await page.locator('dialog[open] li').filter({hasText: 'Papelaria'}).getByRole('button', {name: 'Excluir', exact: true}).click();
            await page.locator('[data-confirmar]').click();
            await page.locator('dialog[open] [data-lista]').waitFor();
            assert.equal(await page.locator('dialog[open] li').filter({hasText: 'Papelaria'}).count(), 0);
            await page.locator('dialog[open] .modal__fechar').click();
            await page.fill('#config-nome', 'Liceu de teste');
            await page.fill('#config-email', 'instituicao@teste.local');
            await page.fill('#config-telefone', '4133334444');
            await page.fill('#config-whatsapp', '41999998888');
            await page.fill('#config-instagram', '@instituicaoteste');
            await page.uncheck('#pref-recentes');
            await page.uncheck('#pref-notificacoes');
            await page.locator('[data-formulario] [type=submit]').click();
            await page.getByRole('status').filter({hasText: 'Configurações salvas'}).waitFor();
            await page.reload();
            await page.waitForFunction(() => document.querySelector('#config-nome')?.value === 'Liceu de teste');
            await page.fill('#config-nome', 'Descartar');
            await page.locator('[type=reset]').click();
            assert.equal(await page.inputValue('#config-nome'), 'Liceu de teste');
            await page.locator('[data-acao="gerenciar-permissoes"]').click();
            await page.selectOption('#permissao-artesao', 'ana-martins');
            await page.locator('input[name=trabalhos]').uncheck();
            await page.locator('input[name=perfil]').uncheck();
            await page.locator('[form="permissoes-form"]').click();
            await page.locator('#permissoes-form').waitFor({state:'hidden'});
            await sair();
            await rota('/contato', '.contato-canais');
            await page.getByText('Liceu de teste — 4133334444').waitFor();
            assert.equal(await page.locator('.contato-canais a[href^="mailto:"]').getAttribute('href'), 'mailto:instituicao@teste.local');
            assert.equal(await page.locator('.contato-canais a[href*="wa.me"]').getAttribute('href'), 'https://wa.me/41999998888');
            await rota('/produtos', '#selectOrdenacao');
            assert.equal(await page.inputValue('#selectOrdenacao'), 'nome');
            await page.getByRole('button', {name: 'Arte decorativa', exact:true}).waitFor();
            await rota('/saberes', '#saberes-grade');
            await page.fill('#saberes-busca', 'geométricas');
            const saber = page.locator('#saberes-grade article').filter({hasText:'Dobradura em papel'});
            await saber.waitFor();
            assert.match(await saber.innerText(), /Composições geométricas/);
            await saber.getByRole('button', {name:'Saber mais'}).click();
            assert.equal(await page.locator('#saber-detalhe-texto').innerText(), 'Composições geométricas feitas por dobraduras manuais de papel.');
            await page.locator('dialog[open] .modal__fechar').click();
            await page.fill('#saberes-busca', 'esmaltação');
            await page.locator('#saberes-grade article').filter({hasText:'Cerâmica'}).getByRole('button', {name:'Saber mais'}).click();
            await page.locator('#saber-detalhe-produtos').click();
            await page.locator('#gradeProdutos .card-produto').first().waitFor();
            assert.ok(await page.locator('.chk-tecnica[value="Cerâmica"]').isChecked());
            await login('ana@exemplo.com', 'artesao123');
            await rota('/painel-artesao/meu-perfil', '[data-previa-detalhes]');
            await page.waitForFunction(() => document.querySelector('#perfil-nome')?.value === 'Ana Martins Mock');
            await page.getByRole('checkbox', {name: 'Arte decorativa', exact:true}).waitFor();
            await page.locator('[data-form-perfil] [type=submit]').click();
            await page.locator('[data-perfil-feedback]').filter({hasText:'suspendeu sua permissão'}).waitFor();
            await page.locator('[data-previa-detalhes]').click();
            await page.locator('dialog[open]').getByText('Ana Martins Mock', {exact:true}).waitFor();
            await page.locator('dialog[open] .modal__fechar').click();
            await page.locator('[data-acao="menu-usuario"]').click();
            await page.locator('[data-senha]').click();
            await page.fill('#senha-atual', 'artesao123');
            await page.fill('#senha-nova', 'Nova123!');
            await page.fill('#senha-confirmar', 'Nova123!');
            await page.locator('[form="alterar-senha-form"]').click();
            await page.locator('#alterar-senha-form').waitFor({state:'hidden'});
            if (await page.locator('[data-acao="menu-usuario"]').getAttribute('aria-expanded') === 'true') {
                await page.locator('dialog[open] .modal__fechar').click();
            }
            await sair();
            await login('ana@exemplo.com', 'Nova123!');
            await sair();
            await login('liceu@exemplo.com', 'liceu123');
            await rota('/painel-liceu/configuracoes', '#config-nome');
            await page.locator('[data-acao="alterar-senha"]').click();
            await page.fill('#senha-atual', 'liceu123');
            await page.fill('#senha-nova', 'Admin123!');
            await page.fill('#senha-confirmar', 'Admin123!');
            await page.locator('[form="alterar-senha-form"]').click();
            await page.locator('#alterar-senha-form').waitFor({state:'hidden'});
            if (await page.locator('[data-acao="menu-usuario"]').getAttribute('aria-expanded') === 'true') {
                await page.locator('dialog[open] .modal__fechar').click();
            }
            await sair();
            await login('liceu@exemplo.com', 'Admin123!');
            await rota('/painel-liceu/configuracoes', '#config-nome');
            await page.locator('[data-acao="gerenciar-tecnicas"]').click();
            assert.equal(await page.locator('dialog[open] button[data-status]').count(), 0);
            const alturas = await page.evaluate(() => {
                const campo = document.querySelector('#gestao-busca').getBoundingClientRect();
                const botao = document.querySelector('[data-adicionar]').getBoundingClientRect();
                return {campo:campo.height, botao:botao.height, diferenca:Math.abs(campo.top-botao.top)};
            });
            assert.ok(alturas.campo >= 44 && alturas.botao >= 44);
            assert.ok(alturas.diferenca < 1);
            await page.getByRole('button', {name:'Concluir', exact:true}).click();
            async function statusUsuario(status) {
                await rota('/painel-liceu/artesaos', '[data-busca]');
                await page.locator('[data-busca]').fill('ana@exemplo.com');
                const linha = page.locator('[data-corpo] tr').filter({has:page.locator('[data-acao="editar"][data-id="ana-martins"]')});
                await linha.locator('[data-acao="editar"]').click();
                await page.selectOption('#liceu-status', status);
                await page.locator('dialog[open] [type=submit]').click();
                await page.locator('dialog[open]').waitFor({state:'hidden'});
                await page.locator('[data-busca]').fill('ana@exemplo.com');
                await linha.locator('span[data-status="' + status + '"]').waitFor();
            }
            await statusUsuario('inativo');
            await page.reload();
            await page.locator('[data-busca]').fill('ana@exemplo.com');
            await page.locator('[data-corpo] tr').filter({has:page.locator('[data-acao="editar"][data-id="ana-martins"]')}).locator('span[data-status=inativo]').waitFor();
            await sair();
            await rota('/login', '#modal-login[open]');
            await page.fill('#login-email', 'ana@exemplo.com');
            await page.fill('#login-senha', 'Nova123!');
            await page.locator('#modal-login [type=submit]').click();
            await page.locator('[data-login-erro]').filter({hasText:'inativa'}).waitFor();
            await page.locator('#modal-login .modal__fechar').click();
            await login('liceu@exemplo.com', 'Admin123!');
            await statusUsuario('ativo');
            // Percorre todas as rotas usando cada papel, sem enviar mensagens externas.
            const rotas = await page.evaluate(async () => (await import('/js/rotas.js')).ROTAS.map(r => ({caminho:r.caminho, layout:r.layout})));
            for (const rotaItem of rotas.filter(r => r.layout !== 'painel-artesao')) {
                await rota(rotaItem.caminho, '#conteudo');
                await page.locator('#conteudo h1').waitFor();
                assert.doesNotMatch(await page.locator('#conteudo').innerText(), /Não foi possível concluir o carregamento|etapa futura|Página indisponível/);
            }
            await rota('/painel-liceu', '[data-usuario-nome]');
            await sair();
            await login('ana@exemplo.com', 'Nova123!');
            for (const rotaItem of rotas.filter(r => r.layout === 'painel-artesao')) {
                await rota(rotaItem.caminho, '#conteudo');
                await page.locator('#conteudo h1').waitFor();
                assert.doesNotMatch(await page.locator('#conteudo').innerText(), /Não foi possível concluir o carregamento|Página indisponível/);
            }
            assert.deepEqual(erros, []);
            console.log(JSON.stringify({browser:nome, configuracoes:true, taxonomias:true, contatos:true, senhaAdmin:true, senhaArtesao:true, previa:true, rotas:rotas.length, erros}));
        } finally { await browser.close(); }
    }
})().catch(erro => {console.error(erro); process.exitCode = 1;});
