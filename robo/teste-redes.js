// Teste do Navegador Euforia + TikTok, Instagram e LinkedIn contra sites falsos (não toca nas redes): node teste-redes.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'robo-redes-'));
Object.assign(process.env, {
  ROBO_PASTA: path.join(tmp, 'ROBO'), ROBO_PERFIL: path.join(tmp, 'perfil-yt'), ROBO_REDES: path.join(tmp, 'redes'), ROBO_HEADLESS: '1',
  ROBO_STUDIO: 'http://127.0.0.1:9444', ROBO_TIKTOK: 'http://127.0.0.1:9445', ROBO_INSTAGRAM: 'http://127.0.0.1:9446', ROBO_LINKEDIN: 'http://127.0.0.1:9447',
  ROBO_LOGIN_ESPERA_MS: '1500',
});
fs.mkdirSync(process.env.ROBO_PASTA);
const falso = require('./teste/redes-falso');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  await falso.ligar();
  const { Robo } = require('./robo');
  const redes = require('./redes');
  const nav = require('./navegador');
  const { chromium } = require('playwright-core');
  const r = new Robo(() => {});
  const ler = () => fs.readdirSync(path.join(process.env.ROBO_PASTA, 'feito')).map((n) => JSON.parse(fs.readFileSync(path.join(process.env.ROBO_PASTA, 'feito', n))));
  const roda = async (pedido) => { const id = r.pedir(pedido); await r.rodada(); return ler().find((f) => f.id === id) || { naoRodou: true, id }; };
  const sit = (rede, conta) => (nav.registro()[nav.chave(rede, conta)] || {}).situacao;
  const vigiaAte = async (fn, s = 20) => { for (let i = 0; i < s * 2 && !fn(); i++) { await redes.vigiarLogins(() => {}); await espera(500); } return fn(); };
  /** Faz o papel da pessoa: entra na janela de login da conta e digita o usuário. */
  const pessoaLoga = async (rede, conta, comoUsuario) => {
    const c = nav.registro()[nav.chave(rede, conta)];
    const b = await chromium.connectOverCDP(`http://127.0.0.1:${c.porta}`);
    const p = b.contexts()[0].pages().find((x) => /login/.test(x.url()));
    await p.fill('#u', comoUsuario); await p.click('#entrar'); await espera(800);
    await b.close(); // só solta o controle deste teste
  };
  const vivo = async (rede, conta) => nav.portaViva(nav.registro()[nav.chave(rede, conta)].porta);
  const checks = [];
  const ok = (n, v, extra) => { checks.push([n, !!v]); if (!v && extra) console.log('   ', n, JSON.stringify(extra).slice(0, 400)); };

  const video = path.join(tmp, 'short.mp4'); fs.writeFileSync(video, 'x');
  const f1 = path.join(tmp, 'card1.png'), f2 = path.join(tmp, 'card2.png'); fs.writeFileSync(f1, 'x'); fs.writeFileSync(f2, 'x');

  // 1) Login pelo robô, sem senha guardada: abre a janela, a pessoa entra, o robô confere e fecha sozinho.
  let f = await roda({ tipo: 'tiktok_logar', conta: '@conta.teste' });
  ok('tiktok_logar abre a janela', f.ok && sit('tiktok', 'conta.teste') === 'esperando_login', f);
  await pessoaLoga('tiktok', 'conta.teste', 'conta.teste');
  ok('vigia vê o login e marca logado', await vigiaAte(() => sit('tiktok', 'conta.teste') === 'logado'));
  ok('janela de login fechada pelo próprio Chrome', !(await vivo('tiktok', 'conta.teste')));

  // 2) Fica logado até deslogar: reabre o Chrome da conta e o login continua.
  f = await roda({ tipo: 'tiktok_conferir', conta: '@conta.teste' });
  ok('login continua depois de fechar e reabrir', f.ok && f.conta === '@conta.teste', f);
  ok('Chrome da conta fecha ao fim da tarefa', !(await vivo('tiktok', 'conta.teste')));

  // 3) Conta nunca logada: erro claro, marca "caiu" e NÃO pausa o robô (YouTube segue).
  f = await roda({ tipo: 'tiktok_conferir', conta: '@outra' });
  ok('conta sem login dá SEM_LOGIN_REDE', !f.ok && /SEM_LOGIN_REDE/.test(f.erro) && sit('tiktok', 'outra') === 'caiu', f);
  ok('robô do YouTube segue ligado', r.ligado && r.login === 'ok');

  // 4) Pessoa entra com a conta errada: o robô recusa.
  await roda({ tipo: 'instagram_logar', conta: '@cliente.certo' });
  await pessoaLoga('instagram', 'cliente.certo', 'outra.pessoa');
  ok('login com conta errada vira conta_errada', await vigiaAte(() => sit('instagram', 'cliente.certo') === 'conta_errada'));
  await nav.fechar('instagram', 'cliente.certo');

  // 5) TikTok: publicar agora, agendar, simular.
  falso.limpar();
  f = await roda({ tipo: 'tiktok_publicar', conta: '@conta.teste', cliente: 'Teste', video, legenda: 'COMO CRESCER NO TIKTOK #dica #euforia', visibilidade: 'amigos', comentarios: false });
  let s = falso.salvo('tiktok');
  ok('tiktok publicar agora', f.ok && f.modo === 'agora' && s && /COMO CRESCER/.test(s.legenda) && !/nome-do-arquivo/.test(s.legenda) && s.vis === 'Amigos' && s.com === false && !s.agendar, { f, s });
  falso.limpar();
  const q = new Date(Date.now() + 2 * 24 * 3600e3); q.setUTCMinutes(Math.floor(q.getUTCMinutes() / 5) * 5, 0, 0);
  f = await roda({ tipo: 'tiktok_publicar', conta: '@conta.teste', video, legenda: 'AGENDADO', quando: q.toISOString() });
  s = falso.salvo('tiktok');
  const esperado = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(q).replace(',', '');
  ok('tiktok agenda 2 dias no próprio TikTok', f.ok && f.modo === 'agendar' && s && s.agendar && `${s.data} ${s.hora}` === esperado, { f, s, esperado });
  falso.limpar();
  f = await roda({ tipo: 'tiktok_publicar', conta: '@conta.teste', video, legenda: 'SÓ SIMULAÇÃO', simular: true });
  ok('simular não publica', f.ok && f.simulacao && falso.salvo('tiktok') === null, f);
  f = await roda({ tipo: 'tiktok_publicar', conta: 'xx yy', video });
  ok('pedido inválido recusado', !f.ok && /inválid/.test(f.erro), f);

  // 6) Instagram: reels e carrossel; com hora marcada fica na fila (o site não agenda).
  await roda({ tipo: 'instagram_logar', conta: '@gyraser.teste' });
  await pessoaLoga('instagram', 'gyraser.teste', 'gyraser.teste');
  ok('instagram logado', await vigiaAte(() => sit('instagram', 'gyraser.teste') === 'logado'));
  falso.limpar();
  f = await roda({ tipo: 'instagram_publicar', conta: '@gyraser.teste', video, legenda: 'REELS DE TESTE #euforia' });
  ok('instagram reels', f.ok && f.formato === 'reels' && falso.salvo('instagram')?.legenda.includes('REELS DE TESTE'), { f, s: falso.salvo('instagram') });
  falso.limpar();
  f = await roda({ tipo: 'instagram_publicar', conta: '@gyraser.teste', midias: [f1, f2], legenda: 'CARROSSEL' });
  ok('instagram carrossel', f.ok && f.formato === 'carrossel' && falso.salvo('instagram')?.qtd === 2, { f, s: falso.salvo('instagram') });
  f = await roda({ tipo: 'instagram_publicar', conta: '@gyraser.teste', video, legenda: 'DAQUI A 2 HORAS', quando: new Date(Date.now() + 2 * 3600e3).toISOString() });
  ok('instagram com hora espera na fila', f.naoRodou && fs.readdirSync(path.join(process.env.ROBO_PASTA, 'fila')).length === 1);

  // 7) LinkedIn: texto com foto.
  await roda({ tipo: 'linkedin_logar', conta: '@maria-teste' });
  await pessoaLoga('linkedin', 'maria-teste', 'maria-teste');
  ok('linkedin logado', await vigiaAte(() => sit('linkedin', 'maria-teste') === 'logado'));
  falso.limpar();
  f = await roda({ tipo: 'linkedin_publicar', conta: '@maria-teste', midias: [f1], legenda: 'Post de teste no LinkedIn #lideranca' });
  ok('linkedin post com foto', f.ok && falso.salvo('linkedin')?.legenda.includes('Post de teste') && falso.salvo('linkedin')?.qtd === 1, { f, s: falso.salvo('linkedin') });

  // 8) Limite de posts por dia: o 4º post do dia no LinkedIn fica para depois (volta para a fila).
  for (let i = 0; i < 2; i++) await roda({ tipo: 'linkedin_publicar', conta: '@maria-teste', legenda: 'só texto ' + i });
  f = await roda({ tipo: 'linkedin_publicar', conta: '@maria-teste', legenda: 'quarto do dia' });
  ok('limite do dia segura o post', f.naoRodou && redes.postsHoje('linkedin', 'maria-teste') === 3);

  // 9) Painel/n8n veem as contas sem nada sigiloso; nenhum Chrome de conta ficou aberto.
  const pub = JSON.parse(fs.readFileSync(path.join(process.env.ROBO_PASTA, 'redes-contas.json'), 'utf8'));
  ok('redes-contas.json sem porta nem perfil', pub.length >= 4 && !JSON.stringify(pub).includes('porta') && !JSON.stringify(pub).includes(tmp));
  let abertos = 0; for (const c of nav.listar()) if (await nav.portaViva(c.porta)) abertos++;
  ok('nenhum Chrome de conta sobrou aberto', abertos === 0);

  for (const [n, v] of checks) console.log(v ? '✔' : '✖', n);
  const tudo = checks.every((c) => c[1]);
  console.log(tudo ? `TESTE REDES OK (${checks.length}/${checks.length})` : 'TESTE REDES FALHOU');
  falso.desligar(); process.exit(tudo ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
