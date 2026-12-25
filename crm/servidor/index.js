// Servidor do CRM: recebe os avisos das redes e mantém o vigia, a fila e as conversas rodando.
const http = require('node:http');
const avisos = require('./avisos');
const corpo = require('./corpo');

function porta({ banco, outras = [], segredos = [], senhaMeta, senhaZap, api = null }) {
  return http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://local'), fim = (n, t = '') => { res.writeHead(n, { 'content-type': 'text/plain; charset=utf-8' }); res.end(t); };
    try {
      // Um vigia de fora confere este endereço: o servidor não consegue avisar que ele mesmo parou.
      if (u.pathname === '/saude') {
        const vivos = await banco.fora(`select parte from crm.batimentos where em > now() - interval '3 minutes'`);
        const faltam = ['vigia', 'fila', 'conversas', ...outras].filter(p => !vivos.some(v => v.parte === p));
        return fim(faltam.length ? 503 : 200, faltam.length ? `parado: ${faltam.join(', ')}` : 'ok');
      }
      if (api && u.pathname.startsWith('/api/')) return await api(req, res, u);
      const zap = u.pathname === '/avisos/whatsapp';
      if (u.pathname !== '/avisos/meta' && !zap) return fim(404);
      if (req.method === 'GET' && !zap) {
        const certo = !!senhaMeta && u.searchParams.get('hub.verify_token') === senhaMeta;
        return certo ? fim(200, u.searchParams.get('hub.challenge') || '') : fim(403);
      }
      if (req.method !== 'POST') return fim(405);
      const bytes = await corpo(req); if (!bytes) return fim(413);
      if (!(zap ? avisos.senhaVale(req.headers['x-crm-senha'], senhaZap) : segredos.some(s => avisos.assinaturaVale(bytes, req.headers['x-hub-signature-256'], s)))) return fim(401);
      // Só responde 200 depois de guardar. Se o banco falhar, a rede manda de novo.
      await avisos.guardar(banco, (zap ? avisos.separarComum : avisos.separar)(JSON.parse(bytes)));
      return fim(200, 'ok');
    } catch (e) { console.error('porta:', e.message); return fim(500); }
  });
}

/** Repete sem encavalar: a próxima volta só começa quando a anterior termina. Uma volta com erro não para o relógio. */
function repetir(nome, fn, cada) {
  let ligado = true, relogio;
  const volta = async () => {
    try { await fn(); } catch (e) { console.error(`${nome}:`, e.message); }
    if (ligado) relogio = setTimeout(volta, cada);
  };
  volta();
  return () => { ligado = false; clearTimeout(relogio); };
}

function montar(env) {
  const banco = require('./banco')(env.CRM_BANCO), cofre = require('./cofre')(env.CRM_CHAVE), zap = require('./redes/whatsapp');
  const redes = { instagram: require('./redes/instagram')({ versao: env.META_VERSAO || undefined }), whatsapp_oficial: zap.oficial({ versao: env.META_VERSAO || undefined }) };
  // WhatsApp não oficial é o padrão do produto; o oficial entra quando o cliente escolhe. O número é sempre novo.
  if (env.EVOLUTION_URL) redes.whatsapp_nao_oficial = zap.naoOficial({ base: env.EVOLUTION_URL });
  const conexoes = require('./conexoes')({ banco, cofre, redes }), fila = require('./fila')({ banco, conexoes, redes });
  const enderecos = (env.CRM_OUVIDO || '').split(',').map(x => x.trim()).filter(Boolean);
  const ia = require('./ia')({ modelo: env.CRM_MODELO || undefined });
  const ouvir = enderecos.length ? require('./ouvir')({ banco, conexoes, redes, enderecos }) : null;
  const conversas = require('./conversas')({ banco, fila, ouvir, ia });
  if (ouvir) ouvir.avisar = conversas.ouvida;
  const telas = require('./telas')({ banco, conexoes, conversas, ia, entrar: require('./acesso')(env.CRM_ACESSO || env.CRM_BANCO) });
  const api = require('./api')({ telas, origens: (env.CRM_ORIGEM || 'https://grupoeuforia.com.br').split(',').map(x => x.trim()) });
  return { banco, conexoes, fila, conversas, ouvir, telas, porta: porta({ banco, api, outras: ouvir ? ['ouvido'] : [], senhaZap: env.WHATSAPP_SENHA_AVISOS, segredos: [env.META_SEGREDO_INSTAGRAM, env.META_SEGREDO_WHATSAPP].filter(Boolean), senhaMeta: env.META_SENHA_AVISOS }) };
}

if (require.main === module) {
  const s = montar(process.env);
  s.porta.listen(process.env.PORT || 3400);
  const parar = [repetir('vigia', () => s.conexoes.rodada(), 15e3), repetir('fila', () => s.fila.rodada(), 2e3), repetir('conversas', () => s.conversas.rodada(), 1e3),
    repetir('busca', () => s.conexoes.buscar(), 5e3)];
  // um áudio por vez em cada ouvido: ele já usa o processador inteiro
  if (s.ouvir) s.ouvir.enderecos.forEach(e => parar.push(repetir('ouvido', () => s.ouvir.rodada(e), 1e3)));
  process.on('SIGTERM', () => { parar.forEach(f => f()); s.porta.close(); setTimeout(() => process.exit(0), 5e3).unref(); });
}

module.exports = { porta, repetir, montar };
