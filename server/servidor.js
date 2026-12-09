/*
Servidor do Portal do Artesão.

- Serve os arquivos do site (index.html, css/, js/, pages/, assets/).
- Expõe a API REST em /api, que lê e grava o banco JSON (server/banco.js).

Rotas da API (documentadas em docs/MODELO-DADOS.md):
  GET    /api/<colecao>?campo=valor   lista (com filtros opcionais)
  GET    /api/<colecao>/<id>          busca um item
  POST   /api/<colecao>               cria (o id é gerado pelo servidor)
  PUT    /api/<colecao>/<id>          substitui o item inteiro
  PATCH  /api/<colecao>/<id>          altera só os campos enviados
  DELETE /api/<colecao>/<id>          remove
  POST   /api/login                   { email, senha } -> usuário + cookie de sessão
  POST   /api/logout                  encerra a sessão
  GET    /api/sessao                  usuário logado, ou 401

Quem pode fazer o quê em cada rota está em server/acesso.js.
*/
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import {
  COLECOES, ErroBanco, inicializarBanco,
  listar, filtrar, buscar, inserir, substituir, atualizar, remover,
} from './banco.js';
import { PERFIS, paraLeitura, prepararEscrita } from './acesso.js';
import {
  buscarSessao, cookieApagado, cookieDaSessao, criarSessao,
  encerrarSessao, encerrarSessoesDoUsuario, lerToken,
} from './sessoes.js';
import { criarLimitador } from './limites.js';

const PORTA = Number(process.env.PORTA ?? 3000);

// Por padrão o servidor só atende na própria máquina. Em produção ele deve
// ficar atrás de um proxy reverso (nginx, Caddy...) que cuida do HTTPS.
const HOST = process.env.HOST ?? '127.0.0.1';

// Atrás de um proxy, o IP de quem acessa vem no X-Forwarded-For.
const CONFIAR_PROXY = process.env.CONFIAR_PROXY === '1';

const RAIZ = path.resolve(import.meta.dirname, '..');
const PASTAS_PUBLICAS = ['css', 'js', 'pages', 'assets'];

// Só usuários logados mandam imagem (foto do perfil e do produto, em data URL).
// O resto das requisições é texto curto.
const LIMITE_CORPO = 16 * 1024; // 16 KB
const LIMITE_CORPO_COM_IMAGEM = 5 * 1024 * 1024; // 5 MB
const COLECOES_COM_IMAGEM = ['usuarios', 'produtos'];

const MINUTO = 60 * 1000;
const limites = {
  // Senhas erradas seguidas, por IP e por conta.
  loginPorIp: criarLimitador({ maximo: 10, janela: 15 * MINUTO }),
  loginPorConta: criarLimitador({ maximo: 5, janela: 15 * MINUTO }),
  // Cadastros novos de visitantes, por IP.
  cadastroPorIp: criarLimitador({ maximo: 5, janela: 60 * MINUTO }),
  // Qualquer gravação (POST, PUT, PATCH, DELETE), por IP.
  escritaPorIp: criarLimitador({ maximo: 60, janela: MINUTO }),
};

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/*
Cabeçalhos de proteção enviados em todas as respostas.

- CSP: permite os recursos do site e os serviços externos usados pelo portal,
  e impede abertura dentro de um iframe de outro site (clickjacking).
- nosniff: o navegador respeita o Content-Type e não "adivinha" o tipo.
- HSTS: depois da primeira visita por HTTPS, o navegador não usa mais HTTP.
*/
const POLITICA_CONTEUDO = [
  "default-src 'self'",
  "script-src 'self' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data:",
  "connect-src 'self' https://api.web3forms.com https://api.iconify.design https://api.simplesvg.com https://api.unisvg.com",
  "font-src https://fonts.gstatic.com",
  "frame-src https://www.youtube-nocookie.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const CABECALHOS_SEGURANCA = {
  'Content-Security-Policy': POLITICA_CONTEUDO,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

/* ===== Respostas ===== */

function responderJson(res, status, corpo) {
  res.writeHead(status, { 'Content-Type': TIPOS['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(corpo));
}

function responderErro(res, status, mensagem) {
  responderJson(res, status, { erro: mensagem });
}

function responderMuitasTentativas(res, segundos) {
  res.setHeader('Retry-After', String(segundos));
  const minutos = Math.ceil(segundos / 60);
  responderErro(res, 429, `Muitas tentativas. Tente de novo em ${minutos} minuto(s).`);
}

async function lerCorpo(req, limite = LIMITE_CORPO) {
  if (Number(req.headers['content-length']) > limite) {
    throw new ErroBanco(413, 'Corpo da requisição muito grande.');
  }

  const partes = [];
  let tamanho = 0;
  for await (const parte of req) {
    tamanho += parte.length;
    if (tamanho > limite) throw new ErroBanco(413, 'Corpo da requisição muito grande.');
    partes.push(parte);
  }

  let corpo;
  try {
    corpo = JSON.parse(Buffer.concat(partes).toString('utf8'));
  } catch {
    throw new ErroBanco(400, 'O corpo da requisição precisa ser um JSON válido.');
  }
  if (corpo === null || typeof corpo !== 'object' || Array.isArray(corpo)) {
    throw new ErroBanco(400, 'O corpo da requisição precisa ser um objeto JSON.');
  }
  return corpo;
}

function ipDe(req) {
  if (CONFIAR_PROXY) {
    const encaminhado = req.headers['x-forwarded-for'];
    if (encaminhado) return encaminhado.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? 'desconhecido';
}

/**
 * Recusa gravações que vieram de outro site. O cookie já é `SameSite=Strict`;
 * esta checagem é uma segunda barreira para navegadores antigos.
 */
function conferirOrigem(req) {
  const origem = req.headers.origin;
  if (!origem) return;
  let host;
  try {
    host = new URL(origem).host;
  } catch {
    host = null;
  }
  if (host !== req.headers.host) throw new ErroBanco(403, 'Origem da requisição não permitida.');
}

/* ===== Usuários, senhas e sessão ===== */

const hashSenha = (senha) => createHash('sha256').update(String(senha)).digest('hex');

/** Troca `senha` (texto) por `senhaHash`. */
function prepararSenha({ senha, ...dados }) {
  if (senha !== undefined) {
    if (typeof senha !== 'string' || senha.length < 6) {
      throw new ErroBanco(400, 'A senha precisa ter pelo menos 6 caracteres.');
    }
    dados.senhaHash = hashSenha(senha);
  }
  return dados;
}

/** Conta logada nesta requisição, ou `null` para visitante. */
async function usuarioDaRequisicao(req) {
  const sessao = buscarSessao(lerToken(req));
  if (!sessao) return null;
  return buscar('usuarios', sessao.usuarioId);
}

async function login(req, res) {
  const ip = ipDe(req);
  const { email, senha } = await lerCorpo(req);
  const conta = typeof email === 'string' ? email.trim().toLowerCase() : '';

  const espera = Math.max(limites.loginPorIp.bloqueadoPor(ip), limites.loginPorConta.bloqueadoPor(conta));
  if (espera > 0) return responderMuitasTentativas(res, espera);

  const usuarios = await listar('usuarios');
  const usuario = usuarios.find((u) => conta && u.email.toLowerCase() === conta);

  const esperado = Buffer.from(usuario?.senhaHash ?? '0'.repeat(64), 'hex');
  const recebido = Buffer.from(hashSenha(senha ?? ''), 'hex');
  if (!usuario || !timingSafeEqual(esperado, recebido)) {
    limites.loginPorIp.registrar(ip);
    if (conta) limites.loginPorConta.registrar(conta);
    return responderErro(res, 401, 'E-mail ou senha incorretos.');
  }

  limites.loginPorConta.limpar(conta);
  encerrarSessao(lerToken(req));
  res.setHeader('Set-Cookie', cookieDaSessao(criarSessao(usuario.id)));
  responderJson(res, 200, paraLeitura('usuarios', usuario, usuario));
}

function logout(req, res) {
  encerrarSessao(lerToken(req));
  res.setHeader('Set-Cookie', cookieApagado());
  res.writeHead(204);
  res.end();
}

async function sessaoAtual(req, res) {
  const usuario = await usuarioDaRequisicao(req);
  if (!usuario) return responderErro(res, 401, 'Nenhuma sessão ativa.');
  responderJson(res, 200, paraLeitura('usuarios', usuario, usuario));
}

/* ===== API ===== */

/** Garante que o produto aponta para uma conta de artesão que existe. */
async function conferirDonoDoProduto(dados) {
  if (!('artesaoId' in dados)) return;
  const dono = await buscar('usuarios', dados.artesaoId);
  if (dono?.perfil !== PERFIS.ARTESAO) throw new ErroBanco(400, 'artesaoId não é um artesão.');
}

async function tratarApi(req, res, url) {
  const [, , colecao, id, ...sobra] = url.pathname.split('/').map(decodeURIComponent);
  const ehLeitura = req.method === 'GET' || req.method === 'HEAD';

  if (!ehLeitura) {
    conferirOrigem(req);
    const ip = ipDe(req);
    const espera = limites.escritaPorIp.bloqueadoPor(ip);
    if (espera > 0) return responderMuitasTentativas(res, espera);
    limites.escritaPorIp.registrar(ip);
  }

  if (!id && sobra.length === 0) {
    if (colecao === 'login' && req.method === 'POST') return login(req, res);
    if (colecao === 'logout' && req.method === 'POST') return logout(req, res);
    if (colecao === 'sessao' && req.method === 'GET') return sessaoAtual(req, res);
  }
  if (!COLECOES.includes(colecao) || sobra.length > 0) {
    return responderErro(res, 404, 'Rota não encontrada.');
  }

  const usuario = await usuarioDaRequisicao(req);
  const ehUsuarios = colecao === 'usuarios';
  const limiteCorpo = usuario && COLECOES_COM_IMAGEM.includes(colecao)
    ? LIMITE_CORPO_COM_IMAGEM : LIMITE_CORPO;
  const ver = (item) => paraLeitura(colecao, item, usuario);

  /** Confere a permissão e prepara o corpo para gravar. */
  async function prepararCorpo(operacao, anterior) {
    const corpo = await lerCorpo(req, limiteCorpo);
    const { dados, preservar } = prepararEscrita(colecao, operacao, corpo, usuario, anterior);
    if (colecao === 'produtos') await conferirDonoDoProduto(dados);
    return {
      dados: ehUsuarios ? prepararSenha(dados) : dados,
      opcoes: { unicos: ehUsuarios ? ['email'] : [], preservar },
      trocouSenha: ehUsuarios && 'senha' in dados,
    };
  }

  if (!id) {
    if (req.method === 'GET') {
      // Os filtros rodam depois de esconder os campos privados, para não
      // dar para descobrir um e-mail filtrando por ele.
      const visiveis = (await listar(colecao)).map(ver).filter(Boolean);
      return responderJson(res, 200, filtrar(visiveis, Object.fromEntries(url.searchParams)));
    }
    if (req.method === 'POST') {
      if (ehUsuarios && !usuario) {
        const ip = ipDe(req);
        const espera = limites.cadastroPorIp.bloqueadoPor(ip);
        if (espera > 0) return responderMuitasTentativas(res, espera);
        limites.cadastroPorIp.registrar(ip);
      }
      const { dados, opcoes } = await prepararCorpo('criar', null);
      if (ehUsuarios && !dados.senhaHash) throw new ErroBanco(400, 'Informe a senha do usuário.');
      const item = await inserir(colecao, { ...dados, criadoEm: new Date().toISOString() }, opcoes);
      res.setHeader('Location', `/api/${colecao}/${encodeURIComponent(item.id)}`);
      return responderJson(res, 201, ver(item));
    }
    res.setHeader('Allow', 'GET, POST');
    return responderErro(res, 405, 'Método não permitido.');
  }

  const anterior = await buscar(colecao, id);
  // Item que o usuário não pode ver responde como inexistente.
  if (!ver(anterior)) return responderErro(res, 404, 'Item não encontrado.');

  let resultado;
  switch (req.method) {
    case 'GET':
      return responderJson(res, 200, ver(anterior));
    case 'PUT':
    case 'PATCH': {
      const operacao = req.method === 'PUT' ? 'substituir' : 'atualizar';
      const { dados, opcoes, trocouSenha } = await prepararCorpo(operacao, anterior);
      resultado = operacao === 'substituir'
        ? await substituir(colecao, id, dados, opcoes)
        : await atualizar(colecao, id, dados, opcoes);
      if (trocouSenha) encerrarSessoesDoUsuario(id, lerToken(req));
      break;
    }
    case 'DELETE':
      prepararEscrita(colecao, 'remover', null, usuario, anterior);
      if (!(await remover(colecao, id))) return responderErro(res, 404, 'Item não encontrado.');
      if (ehUsuarios) encerrarSessoesDoUsuario(id);
      res.writeHead(204);
      return res.end();
    default:
      res.setHeader('Allow', 'GET, PUT, PATCH, DELETE');
      return responderErro(res, 405, 'Método não permitido.');
  }

  if (!resultado) return responderErro(res, 404, 'Item não encontrado.');
  responderJson(res, 200, ver(resultado));
}

/* ===== Arquivos do site ===== */

async function servirArquivo(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return responderErro(res, 405, 'Método não permitido.');
  }

  const relativo = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).slice(1);
  const caminho = path.resolve(RAIZ, relativo);
  const pasta = path.relative(RAIZ, caminho).split(path.sep)[0];

  // Só index.html e as pastas públicas. Bloqueia data/, db/, server/, .git etc.
  const permitido = relativo === 'index.html' || PASTAS_PUBLICAS.includes(pasta);
  if (!permitido || !caminho.startsWith(RAIZ + path.sep)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Não encontrado');
  }

  try {
    const conteudo = await readFile(caminho);
    res.writeHead(200, {
      'Content-Type': TIPOS[path.extname(caminho).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : conteudo);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Não encontrado');
  }
}

/* ===== Início ===== */

const servidor = http.createServer(async (req, res) => {
  for (const [nome, valor] of Object.entries(CABECALHOS_SEGURANCA)) res.setHeader(nome, valor);
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      await tratarApi(req, res, url);
    } else {
      await servirArquivo(req, res, url);
    }
  } catch (erro) {
    if (res.headersSent) return res.destroy();
    if (erro instanceof ErroBanco) return responderErro(res, erro.status, erro.message);
    if (erro instanceof URIError) return responderErro(res, 400, 'URL inválida.');
    console.error(erro);
    responderErro(res, 500, 'Erro interno do servidor.');
  }
});

// Fecha conexões lentas demais, que prenderiam o servidor sem mandar nada.
servidor.requestTimeout = 30 * 1000;
servidor.headersTimeout = 10 * 1000;

await inicializarBanco();
servidor.listen(PORTA, HOST, () => {
  const { port } = servidor.address();
  console.log(`Portal do Artesão rodando em http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${port}`);
});
