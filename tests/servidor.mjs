/*
Testes de segurança da API: node --test tests/servidor.mjs

Sobe o servidor numa porta livre, com o banco numa pasta temporária, e
confere login, sessão, permissões, limites e cabeçalhos.
Senha de todas as contas fictícias: teste123 (docs/MODELO-DADOS.md).
*/
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const SENHA = 'teste123';
let processo;
let pasta;
let base;

before(async () => {
  pasta = await mkdtemp(path.join(tmpdir(), 'portal-teste-'));
  processo = spawn(process.execPath, ['server/servidor.js'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, PORTA: '0', PASTA_BANCO: pasta },
  });
  base = await new Promise((resolve, reject) => {
    processo.stdout.on('data', (texto) => {
      const endereco = String(texto).match(/http:\/\/\S+/);
      if (endereco) resolve(endereco[0]);
    });
    processo.on('exit', () => reject(new Error('O servidor fechou antes de iniciar.')));
  });
});

after(async () => {
  processo.kill();
  await rm(pasta, { recursive: true, force: true });
});

async function pedir(caminho, { metodo = 'GET', corpo, cookie, cabecalhos = {} } = {}) {
  const headers = { ...cabecalhos };
  if (cookie) headers.Cookie = cookie;
  if (corpo !== undefined) headers['Content-Type'] = 'application/json';
  const resposta = await fetch(base + caminho, {
    method: metodo,
    headers,
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const texto = await resposta.text();
  return {
    status: resposta.status,
    corpo: texto ? JSON.parse(texto) : null,
    cookie: resposta.headers.get('set-cookie')?.split(';')[0],
    cabecalhos: resposta.headers,
  };
}

async function entrar(email, senha = SENHA, cabecalhos) {
  const resposta = await pedir('/api/login', { metodo: 'POST', corpo: { email, senha }, cabecalhos });
  assert.equal(resposta.status, 200, `login de ${email}`);
  return resposta.cookie;
}

test('sem login, a API não deixa alterar nem apagar nada (#67)', async () => {
  for (const [metodo, caminho] of [
    ['DELETE', '/api/produtos/teste_produto_1'],
    ['PATCH', '/api/produtos/teste_produto_1'],
    ['PUT', '/api/usuarios/teste_artesao_1'],
    ['DELETE', '/api/usuarios/teste_artesao_1'],
    ['POST', '/api/categorias'],
  ]) {
    const resposta = await pedir(caminho, { metodo, corpo: metodo === 'DELETE' ? undefined : { nome: 'x' } });
    assert.equal(resposta.status, 401, `${metodo} ${caminho}`);
  }
  assert.equal((await pedir('/api/produtos/teste_produto_1')).status, 200);
});

test('visitante só vê produtos publicados e artesãos sem e-mail', async () => {
  const produtos = (await pedir('/api/produtos')).corpo;
  assert.ok(produtos.length > 0);
  assert.ok(produtos.every((produto) => produto.status === 'publicado'));
  assert.equal((await pedir('/api/produtos/teste_produto_4')).status, 404);

  const usuarios = (await pedir('/api/usuarios')).corpo;
  assert.ok(usuarios.every((usuario) => usuario.perfil === 'artesao'));
  assert.ok(usuarios.every((usuario) => !('email' in usuario) && !('senhaHash' in usuario)));
  assert.equal((await pedir('/api/usuarios?email=teste_admin_1@exemplo.com')).corpo.length, 0);
});

test('login cria sessão em cookie HttpOnly e logout encerra', async () => {
  const resposta = await pedir('/api/login', {
    metodo: 'POST', corpo: { email: 'teste_artesao_1@exemplo.com', senha: SENHA },
  });
  const cookie = resposta.cabecalhos.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);

  const sessao = await pedir('/api/sessao', { cookie: resposta.cookie });
  assert.equal(sessao.status, 200);
  assert.equal(sessao.corpo.id, 'teste_artesao_1');

  await pedir('/api/logout', { metodo: 'POST', cookie: resposta.cookie });
  assert.equal((await pedir('/api/sessao', { cookie: resposta.cookie })).status, 401);
  assert.equal((await pedir('/api/sessao', { cookie: 'sessao=inventado' })).status, 401);
});

test('cadastro público vira sempre artesão e ninguém se promove a admin (#68)', async () => {
  const criado = await pedir('/api/usuarios', {
    metodo: 'POST',
    corpo: { nome: 'Novo', email: 'novo@exemplo.com', senha: 'senha123', perfil: 'admin' },
  });
  assert.equal(criado.status, 401);

  const artesao = await pedir('/api/usuarios', {
    metodo: 'POST', corpo: { nome: 'Novo', email: 'novo@exemplo.com', senha: 'senha123' },
  });
  assert.equal(artesao.status, 201);
  assert.equal(artesao.corpo.perfil, 'artesao');

  const cookie = await entrar('novo@exemplo.com', 'senha123');
  const promover = await pedir(`/api/usuarios/${artesao.corpo.id}`, {
    metodo: 'PATCH', corpo: { perfil: 'admin' }, cookie,
  });
  assert.equal(promover.status, 403);

  const campoEstranho = await pedir(`/api/usuarios/${artesao.corpo.id}`, {
    metodo: 'PATCH', corpo: { senhaHash: '0'.repeat(64) }, cookie,
  });
  assert.equal(campoEstranho.status, 400);

  const admin = await entrar('teste_admin_1@exemplo.com');
  const promovido = await pedir(`/api/usuarios/${artesao.corpo.id}`, {
    metodo: 'PATCH', corpo: { perfil: 'admin' }, cookie: admin,
  });
  assert.equal(promovido.status, 200);
  assert.equal(promovido.corpo.perfil, 'admin');
});

test('artesão só mexe nos próprios dados e não aprova o próprio produto', async () => {
  const cookie = await entrar('teste_artesao_2@exemplo.com');

  const alheio = await pedir('/api/produtos/teste_produto_1', {
    metodo: 'PATCH', corpo: { nome: 'invadido' }, cookie,
  });
  assert.equal(alheio.status, 403);
  assert.equal((await pedir('/api/usuarios/teste_artesao_1', {
    metodo: 'PATCH', corpo: { nome: 'invadido' }, cookie,
  })).status, 403);

  const novo = await pedir('/api/produtos', {
    metodo: 'POST',
    corpo: { nome: 'Meu produto', descricao: 'x', status: 'rascunho', artesaoId: 'teste_artesao_2' },
    cookie,
  });
  assert.equal(novo.status, 201);
  assert.equal(novo.corpo.artesaoId, 'teste_artesao_2');

  const aprovar = await pedir(`/api/produtos/${novo.corpo.id}`, {
    metodo: 'PATCH', corpo: { status: 'publicado' }, cookie,
  });
  assert.equal(aprovar.status, 403);

  const enviar = await pedir(`/api/produtos/${novo.corpo.id}`, {
    metodo: 'PATCH', corpo: { status: 'aguardando' }, cookie,
  });
  assert.equal(enviar.status, 200);
  assert.equal((await pedir(`/api/produtos/${novo.corpo.id}`, { metodo: 'DELETE', cookie })).status, 204);
});

test('login bloqueia depois de várias senhas erradas (#76 e #81)', async () => {
  const email = 'teste_artesao_3@exemplo.com';
  for (let tentativa = 0; tentativa < 5; tentativa += 1) {
    const resposta = await pedir('/api/login', { metodo: 'POST', corpo: { email, senha: 'errada' } });
    assert.equal(resposta.status, 401);
  }
  const bloqueado = await pedir('/api/login', { metodo: 'POST', corpo: { email, senha: SENHA } });
  assert.equal(bloqueado.status, 429);
  assert.ok(Number(bloqueado.cabecalhos.get('retry-after')) > 0);
});

test('corpo grande é recusado sem login e gravação de outro site é barrada (#76)', async () => {
  const grande = await pedir('/api/usuarios', {
    metodo: 'POST', corpo: { nome: 'x'.repeat(20 * 1024), email: 'grande@exemplo.com', senha: 'senha123' },
  });
  assert.equal(grande.status, 413);

  const cookie = await entrar('teste_admin_1@exemplo.com');
  const deFora = await pedir('/api/categorias', {
    metodo: 'POST', corpo: { nome: 'x' }, cookie, cabecalhos: { Origin: 'https://site-malicioso.exemplo' },
  });
  assert.equal(deFora.status, 403);
});

test('respostas trazem CSP e outros cabeçalhos de proteção (#74)', async () => {
  for (const caminho of ['/', '/api/categorias']) {
    const resposta = await fetch(base + caminho);
    assert.match(resposta.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal(resposta.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(resposta.headers.get('x-frame-options'), 'DENY');
    assert.match(resposta.headers.get('strict-transport-security'), /max-age=/);
  }
});

test('CSP do servidor permite os mesmos recursos do HTML do portal', async () => {
  const resposta = await fetch(base + '/');
  const html = await resposta.text();
  const politicaHtml = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const diretivas = (politica) => new Map(politica.split(';').filter((item) => item.trim()).map((item) => {
    const [nome, ...origens] = item.trim().split(/\s+/);
    return [nome, origens.sort()];
  }));
  const cabecalho = diretivas(resposta.headers.get('content-security-policy'));
  for (const [nome, origens] of diretivas(politicaHtml)) {
    assert.deepEqual(cabecalho.get(nome), origens, `Diretiva ${nome} diverge do HTML`);
  }
  assert.deepEqual(cabecalho.get('frame-ancestors'), ["'none'"]);
});
