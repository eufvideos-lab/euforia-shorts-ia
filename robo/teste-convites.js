// Teste da tarefa "convites" contra um Gmail de mentira (não toca no Google): node teste-convites.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const http = require('node:http');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'robo-cv-'));
process.env.ROBO_PASTA = path.join(tmp, 'ROBO'); fs.mkdirSync(process.env.ROBO_PASTA);
process.env.ROBO_PERFIL = path.join(tmp, 'perfil'); process.env.ROBO_HEADLESS = '1';
process.env.ROBO_STUDIO = 'http://127.0.0.1:9446'; process.env.ROBO_GMAIL = 'http://127.0.0.1:9445';
let aceitou = 0;
const lista = `<!doctype html><html><body><table>
<tr class="zA" onclick="show(1)"><td>YouTube</td><td>Convite para gerenciar o canal Canal da Cliente</td></tr>
<tr class="zA" onclick="show(2)"><td>YouTube</td><td>Novidades do YouTube</td></tr></table>
<div id="msg"></div><script>
function show(n){document.querySelector('table').remove();document.getElementById('msg').innerHTML = n==1
 ? '<h2 class="hP">Convite para gerenciar o canal Canal da Cliente</h2><div class="a3s">Você foi convidado. <a href="http://127.0.0.1:9445/convite?next=youtube.com/invite">Aceitar convite</a> <a href="http://127.0.0.1:9445/ajuda?youtube.com">Ajuda</a></div>'
 : '<h2 class="hP">Novidades</h2><div class="a3s">Sem link de convite. <a href="http://127.0.0.1:9445/blog?youtube.com">Blog</a></div>';}
</script></body></html>`;
const srv = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  if (req.url.startsWith('/convite')) return res.end('<html><body><p>Convite do canal Canal da Cliente</p><button onclick="fetch(\'/ok\');document.body.innerHTML=\'Agora você tem acesso\'">Aceitar</button></body></html>');
  if (req.url === '/ok') { aceitou++; return res.end('ok'); }
  res.end(lista);
});
srv.listen(9445, async () => {
  const { Robo } = require('./robo'); const chrome = require('./chrome');
  fs.writeFileSync(path.join(process.env.ROBO_PASTA, 'canais-lista.json'), JSON.stringify([{ canal: 'UC' + 'b'.repeat(22), cliente: 'Cliente' }]));
  const r = new Robo(() => {});
  r.pedir({ tipo: 'convites', simular: true });
  await r.rodada();
  r.pedir({ tipo: 'convites' });
  await r.rodada();
  // aceitou → pediu nova varredura de canais (tira da fila: ela iria ao YouTube de verdade)
  const pf = path.join(process.env.ROBO_PASTA, 'fila');
  const varredura = fs.readdirSync(pf).filter((n) => n.includes('-canais-'));
  for (const n of varredura) fs.unlinkSync(path.join(pf, n));
  r.pedir({ tipo: 'convites' });
  await r.rodada();
  const feitos = fs.readdirSync(path.join(process.env.ROBO_PASTA, 'feito')).sort().map((n) => JSON.parse(fs.readFileSync(path.join(process.env.ROBO_PASTA, 'feito', n))));
  for (const f of feitos) console.log(f.tipo, f.ok, f.erro || '', JSON.stringify({ sim: f.simulacao, achados: f.achados, aceitos: f.aceitos, erros: f.erros }));
  console.log('aceites no servidor:', aceitou, '· varredura pedida:', varredura.length);
  const ok = feitos.length === 3 && feitos[0].achados.length === 1 && feitos[0].aceitos.length === 0 && feitos[1].aceitos.length === 1
    && feitos[2].aceitos.length === 0 && feitos[2].achados[0].ja_aceito && aceitou === 1 && varredura.length === 1;
  console.log(ok ? 'TESTE OK' : 'TESTE FALHOU');
  chrome.fecharRobo(); srv.close(); process.exit(ok ? 0 : 1);
});
