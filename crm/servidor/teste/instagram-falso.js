// Um Instagram de mentira, com memória, para derrubar de propósito. Nada aqui sai do computador.
const http = require('node:http');

module.exports = async function instagramFalso() {
  const m = { token: 'bom', usuario: '100', assinados: ['comments', 'messages'], rascunhos: {}, publicados: [], respostas: [], diretos: [], defeito: null, posts: [], comentarios: {}, conversas: [], demora: 0, n: 0, pedidos: [] };
  const erro = (res, status, code, sub, message = 'x') => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { code, error_subcode: sub, message } })); };
  const s = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), partes = []; for await (const p of req) partes.push(p);
    const corpo = partes.length ? JSON.parse(Buffer.concat(partes)) : {}, caminho = u.pathname.replace(/^\/v[\d.]+/, ''), chave = `${req.method} ${caminho}`;
    m.pedidos.push(chave);
    const ok = j => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    const d = m.defeito && m.defeito(chave, corpo);
    if (d === 'corta') return req.socket.destroy();
    if (Array.isArray(d)) return erro(res, ...d);
    const token = u.searchParams.get('access_token') || (req.headers.authorization || '').slice(7);
    if (token !== m.token) return erro(res, 400, 190, 460);
    if (caminho === '/refresh_access_token') { m.token = 'renovado'; return ok({ access_token: 'renovado', expires_in: 60 * 86400 }); }
    if (chave === 'GET /me') return ok({ user_id: m.usuario, username: 'conta' });
    if (chave === 'GET /me/subscribed_apps') return ok({ data: m.assinados.length ? [{ subscribed_fields: m.assinados }] : [] });
    if (chave === 'POST /me/subscribed_apps') { m.assinados = u.searchParams.get('subscribed_fields').split(','); return ok({ success: true }); }
    if (chave === 'GET /me/media') return ok({ data: m.posts });
    if (chave === 'GET /me/conversations') return ok({ data: m.conversas });
    if (/^GET .*\/comments$/.test(chave)) return ok({ data: m.comentarios[caminho.split('/')[1]] || [] });
    if (/\/media$/.test(caminho)) { const id = `r${++m.n}`; m.rascunhos[id] = { corpo, voltas: m.demora, publicado: false }; return ok({ id }); }
    let feito = null;
    if (/\/media_publish$/.test(caminho)) { m.rascunhos[corpo.creation_id].publicado = true; m.publicados.push(corpo.creation_id); feito = { id: `p${m.n}` }; }
    else if (chave === 'POST /c1/replies') { m.respostas.push(corpo.message); feito = { id: 'resp' }; }
    else if (/\/messages$/.test(caminho)) { m.diretos.push(corpo); feito = { message_id: 'mid' }; }
    if (feito) return d === 'faz_e_corta' ? req.socket.destroy() : ok(feito); // executou, mas a resposta não chegou
    if (chave === 'GET /c1/replies') return ok({ data: m.respostas.map(text => ({ text, username: 'conta' })) });
    const r = m.rascunhos[caminho.slice(1)];
    if (r) return ok({ status_code: r.publicado ? 'PUBLISHED' : r.voltas-- > 0 ? 'IN_PROGRESS' : 'FINISHED' });
    return erro(res, 404, 100);
  });
  await new Promise(f => s.listen(0, '127.0.0.1', f));
  return Object.assign(m, { base: `http://127.0.0.1:${s.address().port}`, fechar: () => { s.closeAllConnections(); s.close(); } });
};
