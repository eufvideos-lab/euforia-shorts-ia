// Servidor do CRM: recebe os avisos das redes e mantém o vigia, a fila e as conversas rodando.
const http = require('node:http');
const avisos = require('./avisos');
const corpo = require('./corpo');

function porta({ banco, outras = [], segredos = [], senhaMeta, senhaZap, api = null, entrada = null }) {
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
      if (entrada && u.pathname === '/entrar/instagram' && req.method === 'GET') {
        // a pessoa volta do Instagram para cá, no navegador dela
        let titulo = 'Instagram conectado', texto = 'Pode fechar esta página. Está tudo certo.', codigo = 200;
        try { await entrada.voltar(u.searchParams); } catch (e) { codigo = e.codigo || 500; titulo = 'Ainda não conectou'; texto = e.codigo ? e.message : 'Não deu certo agora. Abra o link e tente de novo.'; if (!e.codigo) console.error('entrada:', e.message); }
        res.writeHead(codigo, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" });
        return res.end(PAGINA(titulo, texto));
      }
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

const seguro = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const PAGINA = (titulo, texto) => `<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${seguro(titulo)}</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#050505;color:#F2EFEA;font:18px/1.5 Inter,system-ui,sans-serif"><main style="max-width:30em;padding:24px"><h1 style="font-size:32px;line-height:1.1;margin:0 0 12px">${seguro(titulo)}</h1><p style="margin:0">${seguro(texto)}</p></main></body></html>`;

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
  const lembretes = require('./lembretes')({ banco, conversas });
  if (ouvir) ouvir.avisar = conversas.ouvida;
  const telas = require('./telas')({ banco, conexoes, conversas, ia, entrar: require('./acesso')(env.CRM_ACESSO || env.CRM_BANCO) });
  const entrada = require('./entrada')({ banco, cofre, conexoes, chave: env.CRM_CHAVE, endereco: (env.CRM_ENDERECO || '').replace(/\/$/, ''), instagram: { appId: env.INSTAGRAM_APP, segredo: env.META_SEGREDO_INSTAGRAM },
    whatsapp: { base: env.EVOLUTION_URL, chave: env.EVOLUTION_CHAVE, senhaAvisos: env.WHATSAPP_SENHA_AVISOS } });
  const api = require('./api')({ telas, entrada, origens: (env.CRM_ORIGEM || 'https://grupoeuforia.com.br').split(',').map(x => x.trim()) });
  return { banco, conexoes, fila, conversas, lembretes, ouvir, telas, porta: porta({ banco, api, entrada, outras: ['lembretes', ...(ouvir ? ['ouvido'] : [])], senhaZap: env.WHATSAPP_SENHA_AVISOS, segredos: [env.META_SEGREDO_INSTAGRAM, env.META_SEGREDO_WHATSAPP].filter(Boolean), senhaMeta: env.META_SENHA_AVISOS }) };
}

if (require.main === module) {
  const s = montar(process.env);
  s.porta.listen(process.env.PORT || 3400);
  const parar = [repetir('vigia', () => s.conexoes.rodada(), 15e3), repetir('fila', () => s.fila.rodada(), 2e3), repetir('conversas', () => s.conversas.rodada(), 1e3),
    repetir('busca', () => s.conexoes.buscar(), 5e3), repetir('lembretes', () => s.lembretes.rodada(), 60e3)];
  // um áudio por vez em cada ouvido: ele já usa o processador inteiro
  if (s.ouvir) s.ouvir.enderecos.forEach(e => parar.push(repetir('ouvido', () => s.ouvir.rodada(e), 1e3)));
  process.on('SIGTERM', () => { parar.forEach(f => f()); s.porta.close(); setTimeout(() => process.exit(0), 5e3).unref(); });
}

module.exports = { porta, repetir, montar };
