/*
Regras de acesso da API: quem pode ler e quem pode alterar cada coleção.

Perfis (docs/MODELO-DADOS.md):
- visitante: sem login. Só lê o que é público.
- artesao: lê o que é público e os próprios dados; altera só o que é dele.
- admin: equipe do Liceu. Lê e altera tudo.

Cada coleção tem uma lista fixa de campos aceitos. Campo fora da lista
gera erro 400, para ninguém conseguir gravar algo que não devia (por
exemplo, `senhaHash`). O `perfil` de uma conta só é escolhido por um admin.
*/
import { ErroBanco } from './banco.js';

export const PERFIS = Object.freeze({ ADMIN: 'admin', ARTESAO: 'artesao' });

const STATUS = ['rascunho', 'aguardando', 'publicado', 'rejeitado'];

/** Status que o próprio artesão pode escolher. Os outros só o Liceu define. */
const STATUS_DO_ARTESAO = ['rascunho', 'aguardando'];

const CAMPOS = {
  usuarios: [
    'perfil', 'nome', 'email', 'senha', 'foto', 'nomeNegocio',
    'nichoIds', 'tecnicaIds', 'historia', 'redeSocial', 'whatsapp',
  ],
  produtos: [
    'artesaoId', 'nome', 'descricao', 'imagem', 'categoriaIds', 'tecnicaIds',
    'materiais', 'status', 'motivoRejeicao', 'enviadoEm', 'avaliadoEm',
  ],
  tecnicas: ['nome', 'descricao', 'categoriaId'],
  nichos: ['nome'],
  categorias: ['nome'],
};

/** Campos que o servidor preenche e que o cliente não manda. */
const CAMPOS_DO_SERVIDOR = ['id', 'criadoEm'];

/** Dados de um artesão que qualquer visitante pode ver. */
const CAMPOS_PUBLICOS_USUARIO = [
  'id', 'perfil', 'nome', 'foto', 'nomeNegocio', 'nichoIds', 'tecnicaIds',
  'historia', 'redeSocial', 'whatsapp',
];

/** Campos de produto que só o Liceu altera. */
const CAMPOS_DA_ANALISE = ['motivoRejeicao', 'avaliadoEm'];

const ehAdmin = (usuario) => usuario?.perfil === PERFIS.ADMIN;
const ehArtesao = (usuario) => usuario?.perfil === PERFIS.ARTESAO;

function negar(usuario) {
  if (!usuario) throw new ErroBanco(401, 'Entre com uma conta para fazer isso.');
  throw new ErroBanco(403, 'Sua conta não tem permissão para fazer isso.');
}

/* ===== Leitura ===== */

/**
 * Devolve a versão do item que o usuário pode ver, ou `null` se ele não
 * puder ver o item. O `senhaHash` nunca sai do servidor.
 */
export function paraLeitura(colecao, item, usuario) {
  if (!item) return null;

  if (colecao === 'usuarios') {
    const { senhaHash, ...semSenha } = item;
    if (ehAdmin(usuario) || usuario?.id === item.id) return semSenha;
    if (item.perfil !== PERFIS.ARTESAO) return null;
    return Object.fromEntries(
      CAMPOS_PUBLICOS_USUARIO.filter((campo) => campo in item).map((campo) => [campo, item[campo]])
    );
  }

  if (colecao === 'produtos') {
    if (ehAdmin(usuario) || item.status === 'publicado') return item;
    if (ehArtesao(usuario) && item.artesaoId === usuario.id) return item;
    return null;
  }

  return item;
}

/* ===== Escrita ===== */

/** Recusa campos fora da lista da coleção e tira os que o servidor preenche. */
function filtrarCampos(colecao, dados) {
  const limpos = {};
  for (const [campo, valor] of Object.entries(dados)) {
    if (CAMPOS_DO_SERVIDOR.includes(campo)) continue;
    if (!CAMPOS[colecao].includes(campo)) {
      throw new ErroBanco(400, `Campo não permitido: ${campo}.`);
    }
    limpos[campo] = valor;
  }
  return limpos;
}

function validarUsuario(dados, usuario, anterior) {
  if ('perfil' in dados && !Object.values(PERFIS).includes(dados.perfil)) {
    throw new ErroBanco(400, 'Perfil inválido.');
  }

  if (ehAdmin(usuario)) return dados;

  // Quem não é admin não escolhe perfil: cadastro novo é sempre de artesão
  // e uma conta existente mantém o perfil que já tinha.
  const perfilAtual = anterior?.perfil ?? PERFIS.ARTESAO;
  if ('perfil' in dados && dados.perfil !== perfilAtual) negar(usuario);
  return { ...dados, perfil: perfilAtual };
}

function validarProduto(dados, usuario, anterior) {
  if ('status' in dados && !STATUS.includes(dados.status)) {
    throw new ErroBanco(400, 'Status inválido.');
  }
  if (ehAdmin(usuario)) return dados;

  if ('artesaoId' in dados && dados.artesaoId !== usuario.id) negar(usuario);
  if ('status' in dados && dados.status !== anterior?.status
      && !STATUS_DO_ARTESAO.includes(dados.status)) {
    negar(usuario);
  }
  for (const campo of CAMPOS_DA_ANALISE) {
    if (campo in dados && dados[campo] !== (anterior?.[campo] ?? null)) negar(usuario);
  }
  return { ...dados, artesaoId: usuario.id };
}

/**
 * Confere se o usuário pode fazer a operação e devolve os dados que podem
 * ser gravados.
 *
 * @param {string} colecao
 * @param {'criar'|'substituir'|'atualizar'|'remover'} operacao
 * @param {object|null} dados corpo da requisição (null ao remover)
 * @param {object|null} usuario conta logada, ou null para visitante
 * @param {object|null} anterior item atual (null ao criar)
 * @returns {{ dados: object|null, preservar: string[] }}
 */
export function prepararEscrita(colecao, operacao, dados, usuario, anterior) {
  const preservar = ['criadoEm'];

  if (colecao === 'usuarios') {
    // Sem ser admin, só dá para criar a própria conta (sem estar logado)
    // ou alterar a própria conta. Apagar conta é só com o admin.
    if (!ehAdmin(usuario)) {
      const visitanteCriando = operacao === 'criar' && !usuario;
      const donoAlterando = ['substituir', 'atualizar'].includes(operacao)
        && anterior && usuario?.id === anterior.id;
      if (!visitanteCriando && !donoAlterando) negar(usuario);
    }
    preservar.push('senhaHash');
    if (operacao === 'remover') return { dados: null, preservar };
    return { dados: validarUsuario(filtrarCampos(colecao, dados), usuario, anterior), preservar };
  }

  if (colecao === 'produtos') {
    const ehDono = ehArtesao(usuario) && (!anterior || anterior.artesaoId === usuario.id);
    if (!ehAdmin(usuario) && !ehDono) negar(usuario);
    if (!ehAdmin(usuario)) preservar.push(...CAMPOS_DA_ANALISE);
    if (operacao === 'remover') return { dados: null, preservar };
    return { dados: validarProduto(filtrarCampos(colecao, dados), usuario, anterior), preservar };
  }

  // Técnicas, nichos e categorias são listas fixas mantidas pelo Liceu.
  if (!ehAdmin(usuario)) negar(usuario);
  if (operacao === 'remover') return { dados: null, preservar };
  return { dados: filtrarCampos(colecao, dados), preservar };
}
