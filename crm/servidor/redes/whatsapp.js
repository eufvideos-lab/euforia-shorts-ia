// WhatsApp pelos dois caminhos, com as mesmas funções. Trocar de um para o outro é trocar a rede da conexão.
const { Falha, chamar, baixar, traduzirMeta } = require('./falha');
const digitos = s => String(s || '').replace(/\D/g, '');

/** API oficial da Meta. externoId = número de identificação do telefone na Meta. */
function oficial({ base = 'https://graph.facebook.com', versao = 'v27.0' } = {}) {
  const pedir = (c, caminho, o = {}) => chamar(`${base}/${versao}/${caminho}`, { traduzir: traduzirMeta, cabecalhos: { authorization: `Bearer ${c.token}` }, ...o });
  return {
    async conferir(c) {
      const r = await pedir(c, `${c.externoId}?fields=display_phone_number`);
      if (digitos(r.display_phone_number) !== digitos(c.conta)) throw new Falha('outra_conta', 'O número ligado é outro');
      return {};
    },
    responder: (c, { para, texto }) => pedir(c, `${c.externoId}/messages`, {
      metodo: 'POST', grava: true, corpo: { messaging_product: 'whatsapp', to: digitos(para), type: 'text', text: { body: texto } }
    }).then(r => ({ externoId: ((r.messages || [])[0] || {}).id })),
    audio: async (c, { midia }) => baixar((await pedir(c, midia)).url, { cabecalhos: { authorization: `Bearer ${c.token}` } }),
    saiu: async () => null
  };
}

/** Não oficial (Evolution). externoId = nome da instância; token = chave da instância. */
function naoOficial({ base } = {}) {
  const traduzir = (status, j) => ({
    falha: status === 401 || status === 403 || status === 404 ? 'desconhecida' : status === 429 ? 'limite' : status >= 500 ? 'rede_fora' : 'pedido',
    texto: `Erro ${status} ${j ? JSON.stringify(j.response || j.message || j).slice(0, 200) : ''}`
  });
  const pedir = (c, caminho, o = {}) => chamar(`${base}/${caminho}/${encodeURIComponent(c.externoId)}`, { traduzir, cabecalhos: { apikey: c.token }, ...o });
  return {
    async conferir(c) {
      const r = await pedir(c, 'instance/connectionState'), estado = r.instance && r.instance.state;
      if (estado === 'open') return {};
      throw new Falha(estado === 'connecting' ? 'sem_internet' : 'sessao_encerrada', `Situação: ${estado}`);
    },
    responder: (c, { para, texto }) => pedir(c, 'message/sendText', { metodo: 'POST', grava: true, corpo: { number: /@lid$/.test(para) ? para : digitos(para), text: texto } })
      .then(r => ({ externoId: r.key && r.key.id })),
    async audio(c, { chave }) {
      const r = await pedir(c, 'chat/getBase64FromMediaMessage', { metodo: 'POST', prazo: 60e3, corpo: { message: { key: chave }, convertToMp4: false } });
      if (!r.base64) throw new Falha('pedido', 'O WhatsApp não devolveu o áudio');
      return Buffer.from(r.base64, 'base64');
    },
    saiu: async () => null
  };
}

module.exports = { oficial, naoOficial };
