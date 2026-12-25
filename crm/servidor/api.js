// Porta das telas: estado, mudanças, cadastro, conferir e ensaiar. A sessão do login único vem no cabeçalho.
const corpo = require('./corpo');

module.exports = function api({ telas, entrada, origens }) {
  return async function atender(req, res, u) {
    const origem = req.headers.origin;
    const cab = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'origin', ...(origens.includes(origem) && { 'access-control-allow-origin': origem, 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400' }) };
    const fim = (n, o) => { res.writeHead(n, cab); res.end(o === undefined ? '' : JSON.stringify(o)); };
    if (req.method === 'OPTIONS') return fim(204);
    if (req.method !== 'POST') return fim(405);
    try {
      const pessoa = await telas.quem((req.headers.authorization || '').replace(/^Bearer /, ''));
      const bytes = await corpo(req); if (!bytes) return fim(413, { erro: 'Arquivo grande demais.' });
      let x; try { x = JSON.parse(bytes.length ? bytes : '{}'); } catch { return fim(400, { erro: 'Pedido inválido.' }); }
      const estado = async (p, id) => { const e = await telas.estado(p, id); return e.marca === x.marca ? { igual: true } : e; };
      switch (u.pathname) {
        case '/api/estado': return fim(200, await estado(pessoa, x.empresa));
        case '/api/mudar': await telas.mudar(pessoa, x.empresa, x.mudancas); return fim(200, await estado(pessoa, x.empresa));
        case '/api/criar': { const n = await telas.criar(pessoa, x.nova); return fim(200, await estado(n.pessoa, n.id)); }
        case '/api/conferir': await telas.conferir(pessoa, x.empresa, x.rede); return fim(200, await estado(pessoa, x.empresa));
        case '/api/entrar': if (telas.papelEm(pessoa, x.empresa) === 'atendente') return fim(403, { erro: 'Seu acesso não permite conectar redes.' }); return fim(200, await entrada.comecar(x.empresa, x.rede === 'instagram' ? 'instagram' : 'whatsapp'));
        case '/api/ensaiar': return fim(200, await telas.ensaiar(pessoa, x.empresa, x));
        default: return fim(404, { erro: 'Endereço desconhecido.' });
      }
    } catch (e) {
      if (e.codigo) return fim(e.codigo, { erro: e.message });
      console.error('api:', u.pathname, e.message); return fim(500, { erro: 'Não deu certo agora. Tente de novo em instantes.' });
    }
  };
};
