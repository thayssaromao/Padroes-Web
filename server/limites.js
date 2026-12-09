/*
Limite de tentativas por janela de tempo.

Cada limitador conta quantas vezes uma chave (um IP ou um e-mail) apareceu
nos últimos `janela` milissegundos. Passando de `maximo`, a chave fica
bloqueada até a janela acabar.

Os contadores ficam na memória e somem quando o servidor reinicia.
*/

export function criarLimitador({ maximo, janela }) {
  const contagens = new Map();

  function atual(chave, agora) {
    const registro = contagens.get(chave);
    if (!registro || agora - registro.inicio >= janela) return null;
    return registro;
  }

  return {
    /** Segundos até liberar a chave, ou 0 se ela ainda pode tentar. */
    bloqueadoPor(chave, agora = Date.now()) {
      const registro = atual(chave, agora);
      if (!registro || registro.total < maximo) return 0;
      return Math.ceil((registro.inicio + janela - agora) / 1000);
    },

    registrar(chave, agora = Date.now()) {
      const registro = atual(chave, agora) ?? { inicio: agora, total: 0 };
      registro.total += 1;
      contagens.set(chave, registro);

      // Evita que o mapa cresça sem fim com chaves antigas.
      if (contagens.size > 10000) {
        for (const [outra, dados] of contagens) {
          if (agora - dados.inicio >= janela) contagens.delete(outra);
        }
      }
    },

    limpar(chave) {
      contagens.delete(chave);
    },
  };
}
