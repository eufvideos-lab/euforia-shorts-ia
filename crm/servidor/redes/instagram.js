// Instagram pela API oficial (login do próprio Instagram). O token vai no cabeçalho, para não aparecer em registro de endereço.
const { Falha, chamar, baixar, traduzirMeta } = require('./falha');
const CAMPOS = ['comments', 'messages'];

module.exports = function instagram({ base = 'https://graph.instagram.com', versao = 'v27.0' } = {}) {
  const pedir = (c, caminho, { params, ...o } = {}) => chamar(`${base}/${versao}/${caminho}${params ? '?' + new URLSearchParams(params) : ''}`,
    { traduzir: traduzirMeta, cabecalhos: { authorization: `Bearer ${c.token}` }, ...o });
  const criar = (c, caminho, corpo) => pedir(c, caminho, { metodo: 'POST', corpo, grava: true });

  // Rascunho criado e não publicado não aparece para ninguém: repetir esta parte não duplica nada.
  const rascunho = (c, corpo) => pedir(c, `${c.externoId}/media`, { metodo: 'POST', corpo }).then(r => r.id);
  const estado = (c, id) => pedir(c, id, { params: { fields: 'status_code,status' } });
  const video = m => /\.(mp4|mov)(\?|$)/i.test(m);
  const midia = m => (video(m) ? { video_url: m } : { image_url: m });

  return {
    /** Entra na conta e confirma que é a certa e que os avisos dela chegam até nós. */
    async conferir(c) {
      const eu = await pedir(c, 'me', { params: { fields: 'user_id,username' } });
      if (c.externoId && String(eu.user_id) !== c.externoId) throw new Falha('outra_conta', `Entrou @${eu.username}`);
      // A Meta desliga os avisos de quem fica fora do ar por 1 hora, sem mexer no login. Sem esta parte, tudo pareceria bem.
      const ass = await pedir(c, 'me/subscribed_apps');
      const tem = ((ass.data || [])[0] || {}).subscribed_fields || [];
      const religou = !CAMPOS.every(x => tem.includes(x));
      if (religou) await pedir(c, 'me/subscribed_apps', { metodo: 'POST', params: { subscribed_fields: CAMPOS.join(',') } });
      return { externoId: String(eu.user_id), conta: eu.username, religou };
    },

    /**
     * Lê comentários e directs novos, no mesmo formato do aviso da Meta. Serve enquanto a Meta não manda os avisos sozinha:
     * eles só chegam depois da análise do aplicativo. Duas chamadas por volta, mais uma por post que ganhou comentário.
     */
    async buscar(c, antes) {
      const agora = Date.now(), desde = antes ? antes.desde : agora, meu = u => !!u && (String(u.id) === c.externoId || u.username === c.conta);
      const id = u => (meu(u) ? c.externoId : u && String(u.id)), novo = d => Date.parse(d) >= desde;
      const posts = (await pedir(c, 'me/media', { params: { fields: 'id,comments_count', limit: 25 } })).data || [];
      const contagem = Object.fromEntries(posts.map(p => [p.id, p.comments_count || 0]));
      if (!antes) return { corpo: { object: 'instagram', entry: [] }, busca: { desde, contagem } }; // primeira volta: marca o ponto de partida, sem responder o que é antigo
      const changes = [], messaging = [];
      for (const p of posts) if (p.comments_count && p.comments_count !== antes.contagem[p.id])
        for (const m of (await pedir(c, `${p.id}/comments`, { params: { fields: 'id,text,timestamp,from,username', limit: 50 } })).data || [])
          if (novo(m.timestamp) && m.from) changes.push({ field: 'comments', em: Date.parse(m.timestamp), value: { id: m.id, text: m.text, from: { id: id(m.from), username: m.from.username || m.username }, media: { id: p.id } } });
      const ks = await pedir(c, 'me/conversations', { params: { platform: 'instagram', limit: 20, fields: 'updated_time,messages.limit(10){id,created_time,from,to,message,attachments}' } });
      for (const k of ks.data || []) for (const m of (k.messages && k.messages.data) || []) {
        const para = m.to && m.to.data && m.to.data[0];
        if (!novo(m.created_time) || !m.from || !para) continue;
        const anexos = ((m.attachments && m.attachments.data) || []).map(a => ({ type: /^audio/.test(a.mime_type || '') ? 'audio' : 'file', payload: { url: a.file_url } }));
        messaging.push({ sender: { id: id(m.from) }, recipient: { id: id(para) }, timestamp: Date.parse(m.created_time), message: { mid: m.id, text: m.message || undefined, ...(meu(m.from) && { is_echo: true }), ...(anexos.length && { attachments: anexos }) } });
      }
      changes.sort((a, b) => a.em - b.em); messaging.sort((a, b) => a.timestamp - b.timestamp);
      // volta 5 minutos para não perder o que a rede demora a mostrar; repetido não entra
      return { corpo: { object: 'instagram', entry: [{ id: c.externoId, changes, messaging }] }, busca: { desde: Math.max(antes.inicio || desde, agora - 5 * 60e3), inicio: antes.inicio || antes.desde, contagem } };
    },

    async audio(c, { url }) {
      if (!/^https:/.test(url || '') && !/^http:\/\/127\.0\.0\.1:/.test(base)) throw new Falha('pedido', 'Áudio sem endereço');
      return baixar(url);
    },

    async renovar(c) {
      const r = await chamar(`${base}/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: c.token })}`, { traduzir: traduzirMeta });
      return { token: r.access_token, venceEm: Date.now() + r.expires_in * 1000 };
    },

    /** Deixa a peça pronta sem publicar. Guarda cada passo: se parar no meio, continua de onde estava. */
    async preparar(c, corpo, progresso, guardar) {
      const p = { ...progresso }, { formato, midias, legenda = '' } = corpo;
      if (!Array.isArray(midias) || !midias.length) throw new Falha('pedido', 'A peça está sem arquivo.');
      if (formato === 'carrossel' && !p.rascunho) {
        p.filhos = p.filhos || [];
        while (p.filhos.length < midias.length) {
          const m = midias[p.filhos.length];
          p.filhos.push(await rascunho(c, { ...midia(m), ...(video(m) && { media_type: 'VIDEO' }), is_carousel_item: true }));
          await guardar(p);
        }
        for (const f of p.filhos) if (!(await pronto(f))) return { pronto: false, progresso: p };
      }
      if (!p.rascunho) {
        p.rascunho = await rascunho(c, {
          carrossel: { media_type: 'CAROUSEL', children: p.filhos, caption: legenda },
          reels: { media_type: 'REELS', ...midia(midias[0]), caption: legenda, share_to_feed: true },
          story: { media_type: 'STORIES', ...midia(midias[0]) },
          foto: { ...midia(midias[0]), caption: legenda }
        }[formato] || (() => { throw new Falha('pedido', `Formato desconhecido: ${formato}`); })());
        await guardar(p);
      }
      return { pronto: await pronto(p.rascunho), progresso: p };

      async function pronto(id) {
        const e = await estado(c, id);
        if (['ERROR', 'EXPIRED'].includes(e.status_code)) { await guardar({}); throw new Falha('pedido', `O Instagram não aceitou o arquivo. ${e.status || ''}`.trim()); }
        return ['FINISHED', 'PUBLISHED'].includes(e.status_code);
      }
    },

    publicar: (c, corpo, p) => criar(c, `${c.externoId}/media_publish`, { creation_id: p.rascunho }).then(r => ({ externoId: r.id })),

    /** A resposta se perdeu. Saiu? true, false ou null (ainda não dá para saber). */
    async saiu(c, t) {
      if (t.tipo === 'publicar') return ({ PUBLISHED: true, FINISHED: false })[(await estado(c, t.progresso.rascunho)).status_code] ?? null;
      if (t.corpo.modo === 'comentario') {
        const r = await pedir(c, `${t.corpo.comentario}/replies`, { params: { fields: 'text,username' } });
        return (r.data || []).some(x => x.text === t.corpo.texto && (!x.username || x.username === c.conta));
      }
      return null;
    },

    responder(c, { modo, comentario, para, texto }) {
      const feito = r => ({ externoId: r.message_id || r.id });
      if (modo === 'comentario') return criar(c, `${comentario}/replies`, { message: texto }).then(feito);
      const recipient = modo === 'privada' ? { comment_id: comentario } : { id: para };
      return criar(c, `${c.externoId}/messages`, { recipient, message: { text: texto } }).then(feito);
    }
  };
};
