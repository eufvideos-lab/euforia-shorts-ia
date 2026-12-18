// Teste do robô do TikTok contra um TikTok Studio falso (não toca no TikTok): node teste-tiktok.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'robo-tt-'));
process.env.ROBO_PASTA = path.join(tmp, 'ROBO'); fs.mkdirSync(process.env.ROBO_PASTA);
process.env.ROBO_PERFIL = path.join(tmp, 'perfil'); process.env.ROBO_HEADLESS = '1';
process.env.ROBO_STUDIO = 'http://127.0.0.1:9444'; // não deixa o robô abrir o YouTube de verdade
process.env.ROBO_TIKTOK = 'http://127.0.0.1:9445';
process.env.ROBO_PERFIS_TIKTOK = path.join(tmp, 'tiktok');
const { srv, salvo, limpar } = require('./teste/tiktok-falso');
srv.listen(9445, async () => {
  const { Robo } = require('./robo');
  fs.mkdirSync(path.join(tmp, 'tiktok', 'conta.teste'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'tiktok', 'outra'), { recursive: true });
  const video = path.join(tmp, 'short.mp4'); fs.writeFileSync(video, 'x');
  const r = new Robo(() => {});
  const ler = () => fs.readdirSync(path.join(process.env.ROBO_PASTA, 'feito')).sort().map((n) => JSON.parse(fs.readFileSync(path.join(process.env.ROBO_PASTA, 'feito', n))));
  const checks = [];
  const roda = async (pedido) => { const id = r.pedir(pedido); await r.rodada(); return ler().find((f) => f.id === id) || { naoRodou: true, id }; };

  let f = await roda({ tipo: 'tiktok_conferir', conta: '@conta.teste' });
  checks.push(['conferir', f.ok && f.conta === '@conta.teste']);
  f = await roda({ tipo: 'tiktok_conferir', conta: '@outra' });
  checks.push(['conta errada recusa', !f.ok && /conta errada/.test(f.erro)]);
  f = await roda({ tipo: 'tiktok_publicar', conta: 'xx yy', video });
  checks.push(['pedido inválido', !f.ok && /inválid/.test(f.erro)]);

  limpar();
  f = await roda({ tipo: 'tiktok_publicar', conta: '@conta.teste', cliente: 'Teste', video, legenda: 'COMO CRESCER NO TIKTOK #dica #euforia', visibilidade: 'amigos', comentarios: false });
  const s1 = salvo();
  checks.push(['publicar agora', f.ok && f.modo === 'agora' && s1 && /COMO CRESCER/.test(s1.legenda) && !/nome-do-arquivo/.test(s1.legenda) && s1.vis === 'Amigos' && s1.com === false && !s1.agendar]);

  limpar();
  const q = new Date(Date.now() + 2 * 24 * 3600e3); q.setUTCMinutes(Math.floor(q.getUTCMinutes() / 5) * 5, 0, 0);
  f = await roda({ tipo: 'tiktok_publicar', conta: '@conta.teste', video, legenda: 'AGENDADO', quando: q.toISOString() });
  const s2 = salvo();
  const esperado = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(q).replace(',', '');
  checks.push(['agendar 2 dias', f.ok && f.modo === 'agendar' && s2 && s2.agendar && `${s2.data} ${s2.hora}` === esperado]);
  if (!(f.ok && s2 && `${s2.data} ${s2.hora}` === esperado)) console.log('agendar:', f.erro || '', f.passo || '', s2, esperado);

  limpar();
  f = await roda({ tipo: 'tiktok_publicar', conta: '@conta.teste', video, legenda: 'SÓ SIMULAÇÃO', simular: true });
  checks.push(['simular não publica', f.ok && f.simulacao && salvo() === null]);

  f = await roda({ tipo: 'tiktok_publicar', conta: '@conta.teste', video, legenda: 'DAQUI A 20 DIAS', quando: new Date(Date.now() + 20 * 24 * 3600e3).toISOString() });
  checks.push(['além de 10 dias fica na fila', f.naoRodou && fs.readdirSync(path.join(process.env.ROBO_PASTA, 'fila')).length === 1]);

  for (const [n, ok] of checks) console.log(ok ? '✔' : '✖', n);
  const tudo = checks.every((c) => c[1]);
  console.log(tudo ? 'TESTE TIKTOK OK' : 'TESTE TIKTOK FALHOU');
  srv.close(); process.exit(tudo ? 0 : 1);
});
