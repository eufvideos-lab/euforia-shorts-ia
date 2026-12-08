// Teste de ponta a ponta do robô contra o Studio falso (não toca no YouTube): node teste.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'robo-'));
process.env.ROBO_PASTA = path.join(tmp, 'ROBO'); fs.mkdirSync(process.env.ROBO_PASTA);
process.env.ROBO_PERFIL = path.join(tmp, 'perfil'); process.env.ROBO_HEADLESS = '1';
process.env.ROBO_STUDIO = 'http://127.0.0.1:9444';
const { srv, salvo } = require('./teste/studio-falso');
srv.listen(9444, async () => {
  const { Robo } = require('./robo'); const chrome = require('./chrome');
  const video = path.join(tmp, 'v.mp4'); fs.writeFileSync(video, 'x'); const thumb = path.join(tmp, 't.png'); fs.writeFileSync(thumb, 'x');
  const r = new Robo(() => {});
  const canal = 'UC' + 'a'.repeat(22);
  r.pedir({ tipo: 'conferir', canal, cliente: 'Teste' });
  r.pedir({ tipo: 'publicar', canal, cliente: 'Teste', video, thumb, titulo: 'COMO CRESCER NO YOUTUBE', descricao: 'Descrição de teste\nlinha 2', tags: ['a', 'b'], visibilidade: 'nao_listado' });
  r.pedir({ tipo: 'publicar', canal: 'xx', titulo: '' });
  for (let i = 0; i < 3; i++) await r.rodada();
  const feitos = fs.readdirSync(path.join(process.env.ROBO_PASTA, 'feito')).sort().map((n) => JSON.parse(fs.readFileSync(path.join(process.env.ROBO_PASTA, 'feito', n))));
  for (const f of feitos) console.log(f.tipo, f.ok, f.erro || f.link || f.canal_nome, f.visibilidade || '');
  console.log('salvo no Studio falso:', JSON.stringify(salvo()));
  const ok = feitos.length === 3 && feitos.filter((f) => f.ok).length === 2 && salvo()?.vis === 'UNLISTED' && salvo()?.titulo === 'COMO CRESCER NO YOUTUBE' && salvo()?.kids && salvo()?.thumb === 1;
  console.log(ok ? 'TESTE OK' : 'TESTE FALHOU');
  chrome.fecharRobo(); srv.close(); process.exit(ok ? 0 : 1);
});
