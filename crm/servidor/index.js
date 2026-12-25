// Servidor do CRM: recebe os avisos das redes e mantém o vigia, a fila e as conversas rodando.
const http = require('node:http');
const avisos = require('./avisos');
const TAMANHO = 5e6;

function porta({ banco, segredos = [], senhaMeta, senhaZap }) {
  return http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://local'), fim = (n, t = '') => { res.writeHead(n, { 'content-type': 'text/plain; charset=utf-8' }); res.end(t); };
    try {
      // Um vigia de fora confere este endereço: o servidor não consegue avisar que ele mesmo parou.
      if (u.pathname === '/saude') {
        const vivos = await banco.fora(`select parte from crm.batimentos where em > now() - interval '3 minutes'`);
        const faltam = ['vigia', 'fila', 'conversas'].filter(p => !vivos.some(v => v.parte === p));
        return fim(faltam.length ? 503 : 200, faltam.length ? `parado: ${faltam.join(', ')}` : 'ok');
      }
      const zap = u.pathname === '/avisos/whatsapp';
      if (u.pathname !== '/avisos/meta' && !zap) return fim(404);
      if (req.method === 'GET' && !zap) {
        const certo = !!senhaMeta && u.searchParams.get('hub.verify_token') === senhaMeta;
        return certo ? fim(200, u.searchParams.get('hub.challenge') || '') : fim(403);
      }
      if (req.method !== 'POST') return fim(405);
      const partes = []; let n = 0;
      for await (const p of req) { if ((n += p.length) > TAMANHO) return fim(413); partes.push(p); }
      const bytes = Buffer.concat(partes);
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
  const conversas = require('./conversas')({ banco, fila, ia: require('./ia')({ modelo: env.CRM_MODELO || undefined }) });
  return { banco, conexoes, fila, conversas, porta: porta({ banco, senhaZap: env.WHATSAPP_SENHA_AVISOS, segredos: [env.META_SEGREDO_INSTAGRAM, env.META_SEGREDO_WHATSAPP].filter(Boolean), senhaMeta: env.META_SENHA_AVISOS }) };
}

if (require.main === module) {
  const s = montar(process.env);
  s.porta.listen(process.env.PORT || 3400);
  const parar = [repetir('vigia', () => s.conexoes.rodada(), 15e3), repetir('fila', () => s.fila.rodada(), 2e3), repetir('conversas', () => s.conversas.rodada(), 1e3)];
  process.on('SIGTERM', () => { parar.forEach(f => f()); s.porta.close(); setTimeout(() => process.exit(0), 5e3).unref(); });
}

module.exports = { porta, repetir, montar };
