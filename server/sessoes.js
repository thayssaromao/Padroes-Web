/*
Sessões de login guardadas no servidor.

Depois do login, o servidor cria um token aleatório e manda para o navegador
num cookie `HttpOnly`. O navegador devolve esse cookie em cada requisição, e
o servidor procura o token na memória para saber quem está logado.

- `HttpOnly`: scripts da página não conseguem ler o cookie.
- `SameSite=Strict`: outro site não consegue usar o cookie numa requisição.
- `Secure`: em produção o cookie só trafega por HTTPS.

A sessão guarda só o id do usuário. O perfil é lido do banco em cada
requisição, então uma conta apagada ou rebaixada perde o acesso na hora.

As sessões ficam só na memória: reiniciar o servidor desloga todo mundo.
*/
import { randomBytes } from 'node:crypto';

export const NOME_COOKIE = 'sessao';

/** Sem uso por 30 minutos, a sessão expira. */
export const LIMITE_INATIVIDADE = 30 * 60 * 1000;

/** Mesmo em uso, a sessão dura no máximo 8 horas. */
export const DURACAO_MAXIMA = 8 * 60 * 60 * 1000;

const COOKIE_SEGURO = process.env.NODE_ENV === 'production';

const sessoes = new Map();

function expirou(sessao, agora) {
  return agora - sessao.ultimoUso > LIMITE_INATIVIDADE
    || agora - sessao.criadaEm > DURACAO_MAXIMA;
}

/** Remove da memória as sessões vencidas. */
function limparVencidas(agora = Date.now()) {
  for (const [token, sessao] of sessoes) {
    if (expirou(sessao, agora)) sessoes.delete(token);
  }
}

export function criarSessao(usuarioId) {
  const agora = Date.now();
  limparVencidas(agora);
  const token = randomBytes(32).toString('base64url');
  sessoes.set(token, { usuarioId, criadaEm: agora, ultimoUso: agora });
  return token;
}

/** Devolve a sessão do token, ou `null` se não existir ou tiver vencido. */
export function buscarSessao(token) {
  const sessao = token ? sessoes.get(token) : undefined;
  if (!sessao) return null;

  const agora = Date.now();
  if (expirou(sessao, agora)) {
    sessoes.delete(token);
    return null;
  }
  sessao.ultimoUso = agora;
  return sessao;
}

export function encerrarSessao(token) {
  if (token) sessoes.delete(token);
}

/** Encerra todas as sessões de um usuário (ex.: conta apagada ou senha trocada). */
export function encerrarSessoesDoUsuario(usuarioId, exceto) {
  for (const [token, sessao] of sessoes) {
    if (sessao.usuarioId === usuarioId && token !== exceto) sessoes.delete(token);
  }
}

/** Lê o token do cabeçalho `Cookie`. */
export function lerToken(req) {
  const cabecalho = req.headers.cookie ?? '';
  for (const parte of cabecalho.split(';')) {
    const [nome, ...valor] = parte.trim().split('=');
    if (nome === NOME_COOKIE) return valor.join('=');
  }
  return null;
}

function montarCookie(valor, maxAgeSegundos) {
  const partes = [
    `${NOME_COOKIE}=${valor}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAgeSegundos}`,
  ];
  if (COOKIE_SEGURO) partes.push('Secure');
  return partes.join('; ');
}

export function cookieDaSessao(token) {
  return montarCookie(token, DURACAO_MAXIMA / 1000);
}

export function cookieApagado() {
  return montarCookie('', 0);
}
