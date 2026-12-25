// Teste "quase real" das redes (24/12/2026): o robô contra TikTok, Instagram e LinkedIn falsos que copiam o que
// atrapalha nas telas de verdade (teste/redes-realista.js). Não toca nas redes. node teste-quase-real.js [repeticoes]
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'robo-real-'));
Object.assign(process.env, {
  ROBO_PASTA: path.join(tmp, 'ROBO'), ROBO_PERFIL: path.join(tmp, 'perfil-yt'), ROBO_REDES: path.join(tmp, 'redes'), ROBO_HEADLESS: '1',
  ROBO_STUDIO: 'http://127.0.0.1:9444', ROBO_TIKTOK: 'http://127.0.0.1:9455', ROBO_INSTAGRAM: 'http://127.0.0.1:9456', ROBO_LINKEDIN: 'http://127.0.0.1:9457',
  ROBO_LOGIN_ESPERA_MS: '1000', ROBO_REDES_CONFIRMA_MS: '15000',
  ...(Number(process.argv[2] || 1) > 1 ? { ROBO_REDES_LIMITE: '100' } : {}), // repetindo, o limite por dia (que funcionou) não deixa testar o resto
});
fs.mkdirSync(path.join(process.env.ROBO_PASTA, 'prints'), { recursive: true });
const falso = require('./teste/redes-realista');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const REP = Number(process.argv[2] || 1);

(async () => {
  await falso.ligar();
  const redes = require('./redes');
  const nav = require('./navegador');
  const { chromium } = require('playwright-core');
  const prints = path.join(process.env.ROBO_PASTA, 'prints');
  let n = 0;
  const exec = (p) => redes.executar({ id: `t${++n}`, ...p }, prints, (m) => process.env.VER && console.log('     ', m));
  const checks = [];
  const ok = (nome, v, extra) => { checks.push([nome, !!v]); console.log(v ? '✔' : '✖', nome); if (!v && extra) console.log('   ', JSON.stringify(extra).slice(0, 500)); };
  const sit = (rede, conta) => (nav.registro()[nav.chave(rede, conta)] || {}).situacao;
  const logar = async (rede, conta) => {
    await exec({ tipo: `${rede}_logar`, conta });
    const c = nav.registro()[nav.chave(rede, conta)];
    const b = await chromium.connectOverCDP(`http://127.0.0.1:${c.porta}`);
    let p; for (let i = 0; i < 40 && !p; i++) { p = b.contexts()[0].pages().find((x) => /login/.test(x.url())); if (!p) await espera(250); }
    if (!p) console.log('  sem tela de login; abas:', b.contexts().map((x) => x.pages().map((y) => y.url())), JSON.stringify(nav.registro()[nav.chave(rede, conta)]));
    await p.waitForSelector('#u');
    await p.fill('#u', conta.replace('@', '')); await p.click('#entrar'); await espera(600); await b.close();
    for (let i = 0; i < 40 && sit(rede, conta) !== 'logado'; i++) { await redes.vigiarLogins((m) => process.env.VER && console.log('   vigia', m)); await espera(300); }
    return sit(rede, conta) === 'logado';
  };
  const arq = (nome) => { const p = path.join(tmp, nome); fs.writeFileSync(p, nome + Math.random()); return p; };

  const LEG_DIFICIL = 'COMO A ANA SAIU DO ZERO 🚀\n\nTrês passos:\n1) começar\n2) não parar\n\nSalva e manda pra quem precisa! #empreendedorismo #euforia @grupoeuforia\nação, coração, pão de açúcar';
  const avisos = { cookies: true, notif: true, checagem: true, dica: true, continuar: true, lentoMs: 2500, uploadMs: 4000, erroCarregar: 1 };

  ok('logar TikTok', await logar('tiktok', '@ana.teste'));
  ok('logar Instagram', await logar('instagram', '@ana.teste'));
  ok('logar LinkedIn', await logar('linkedin', '@ana-teste'));

  for (let rep = 1; rep <= REP; rep++) {
    const sfx = REP > 1 ? ` (rodada ${rep})` : '';
    // 1) Tudo que atrapalha ao mesmo tempo + legenda difícil (emoji, acento, linhas, #, @).
    falso.limpar(); falso.modo('tiktok', avisos);
    let f = await exec({ tipo: 'tiktok_publicar', conta: '@ana.teste', video: arq(`v${rep}a.mp4`), legenda: LEG_DIFICIL, visibilidade: 'amigos', comentarios: false });
    let s = falso.ultimo('tiktok');
    ok('TikTok com cookies, checagem, dica, upload lento, erro ao carregar e "continuar"' + sfx, f.ok && s && s.legenda.replace(/\s+/g, ' ').trim() === LEG_DIFICIL.replace(/\s+/g, ' ').trim() && !/dicasdeouro|nome-do-arquivo/.test(s.legenda) && s.vis === 'Amigos' && s.com === false, { f, s });

    falso.modo('instagram', avisos);
    f = await exec({ tipo: 'instagram_publicar', conta: '@ana.teste', video: arq(`v${rep}b.mp4`), legenda: LEG_DIFICIL });
    s = falso.ultimo('instagram');
    ok('Instagram reels com notificações, erro ao carregar, sem descartar o post' + sfx, f.ok && f.formato === 'reels' && s && s.legenda.replace(/\s+/g, ' ').trim() === LEG_DIFICIL.replace(/\s+/g, ' ').trim(), { f, s });

    falso.modo('linkedin', avisos);
    f = await exec({ tipo: 'linkedin_publicar', conta: '@ana-teste', video: arq(`v${rep}c.mp4`), legenda: LEG_DIFICIL });
    s = falso.ultimo('linkedin');
    ok('LinkedIn vídeo pela janela de arquivo, cookies, botão travado no envio' + sfx, f.ok && s && s.video && s.legenda.replace(/\s+/g, ' ').trim() === LEG_DIFICIL.replace(/\s+/g, ' ').trim(), { f, s });

    falso.modo('instagram'); const cards = [arq(`c${rep}1.png`), arq(`c${rep}2.png`), arq(`c${rep}3.png`)];
    f = await exec({ tipo: 'instagram_publicar', conta: '@ana.teste', midias: cards, legenda: 'CARROSSEL ' + rep });
    ok('Instagram carrossel de 3' + sfx, f.ok && f.formato === 'carrossel' && falso.ultimo('instagram')?.qtd === 3, f);
  }

  // 2) Mesmo post pedido duas vezes (n8n repetiu): a 2ª é recusada; com "forcar" sai.
  falso.limpar();
  const vd = arq('dup.mp4');
  let f = await exec({ tipo: 'tiktok_publicar', conta: '@ana.teste', video: vd, legenda: 'POST ÚNICO' });
  let g = await exec({ tipo: 'tiktok_publicar', conta: '@ana.teste', video: vd, legenda: 'POST ÚNICO' });
  ok('mesmo post 2x: o 2º é recusado (DUPLICADO)', f.ok && !g.ok && /DUPLICADO/.test(g.erro) && falso.salvos('tiktok').length === 1, { f, g });

  // 3) Internet some depois do clique em Publicar: não diz que saiu, e um novo pedido igual não posta de novo.
  falso.modo('linkedin', { semResposta: true });
  f = await exec({ tipo: 'linkedin_publicar', conta: '@ana-teste', legenda: 'SEM INTERNET NO FIM' });
  falso.modo('linkedin');
  g = await exec({ tipo: 'linkedin_publicar', conta: '@ana-teste', legenda: 'SEM INTERNET NO FIM' });
  ok('internet caiu após Publicar: avisa conferir e não repete', !f.ok && /conferir/.test(f.erro) && !g.ok && /DUPLICADO/.test(g.erro), { f, g });

  // 4) Sessão cai no meio (no clique em Publicar): erro claro, conta marcada "caiu".
  falso.modo('instagram', { cairEm: 'publicar' });
  f = await exec({ tipo: 'instagram_publicar', conta: '@ana.teste', video: arq('caiu.mp4'), legenda: 'SESSÃO CAI' });
  ok('sessão cai no meio: não diz que saiu', !f.ok && /sess|login|conferir/i.test(f.erro), f);
  ok('a conta precisa de login de novo', !(await exec({ tipo: 'instagram_conferir', conta: '@ana.teste' })).ok && sit('instagram', '@ana.teste') === 'caiu');
  falso.modo('instagram'); ok('relogar Instagram', await logar('instagram', '@ana.teste'));

  // 5) Upload recusado pela rede.
  falso.modo('tiktok', { falhaUpload: true });
  f = await exec({ tipo: 'tiktok_publicar', conta: '@ana.teste', video: arq('ruim.mp4'), legenda: 'RUIM' });
  ok('TikTok recusa o vídeo: erro claro', !f.ok && /recusou/.test(f.erro), f);

  // 6) Site fora do ar (dá erro 3 vezes ao carregar).
  falso.modo('linkedin', { erroCarregar: 5 });
  f = await exec({ tipo: 'linkedin_publicar', conta: '@ana-teste', legenda: 'FORA DO AR' });
  ok('site com erro 3x: desiste com erro claro', !f.ok && /não carregou/.test(f.erro), f);
  falso.modo('linkedin');

  // 7) Alguém fecha a janela do Chrome da conta no meio do envio: erro, nada fica preso, o próximo funciona.
  falso.modo('tiktok', { uploadMs: 8000 });
  const p = exec({ tipo: 'tiktok_publicar', conta: '@ana.teste', video: arq('fecha.mp4'), legenda: 'FECHARAM A JANELA' });
  await espera(9000);
  try { const c = nav.registro()[nav.chave('tiktok', '@ana.teste')]; const b = await chromium.connectOverCDP(`http://127.0.0.1:${c.porta}`); const cdp = await b.newBrowserCDPSession(); await cdp.send('Browser.close').catch(() => {}); } catch {}
  f = await p;
  falso.modo('tiktok');
  g = await exec({ tipo: 'tiktok_publicar', conta: '@ana.teste', video: arq('depois.mp4'), legenda: 'DEPOIS DE FECHAREM' });
  ok('janela fechada no meio: erro, e o post seguinte sai', !f.ok && g.ok && falso.ultimo('tiktok')?.legenda.includes('DEPOIS'), { f, g });

  // 8) Legenda longa (2.200 caracteres do TikTok) sem cortar.
  const longa = ('Conteúdo de valor com acentuação: ação, mãe, você. '.repeat(44)).slice(0, 2190).trim();
  f = await exec({ tipo: 'tiktok_publicar', conta: '@ana.teste', video: arq('longa.mp4'), legenda: longa });
  ok('legenda de 2.190 caracteres inteira', f.ok && falso.ultimo('tiktok')?.legenda.replace(/\s+/g, ' ').trim() === longa.replace(/\s+/g, ' ').trim(), { f: f.erro });

  let abertos = 0; for (const c of nav.listar()) if (await nav.portaViva(c.porta)) abertos++;
  ok('nenhum Chrome de conta sobrou aberto', abertos === 0);

  const tudo = checks.every((c) => c[1]);
  console.log(tudo ? `TESTE QUASE REAL OK (${checks.length}/${checks.length})` : `TESTE QUASE REAL FALHOU (${checks.filter((c) => !c[1]).length} de ${checks.length})`);
  falso.desligar(); process.exit(tudo ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
