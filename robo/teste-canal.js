// Teste da tarefa "canal" (Personalização) contra uma tela falsa: node teste-canal.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const http = require('node:http');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'robo-canal-'));
process.env.ROBO_PASTA = path.join(tmp, 'ROBO'); fs.mkdirSync(process.env.ROBO_PASTA);
process.env.ROBO_PERFIL = path.join(tmp, 'perfil'); process.env.ROBO_HEADLESS = '1';
process.env.ROBO_STUDIO = 'http://127.0.0.1:9445';
const html = `<!doctype html><html><body>
<ytcp-channel-editing-channel-name><input value="Nome Antigo" oninput="mud()"></ytcp-channel-editing-channel-name>
<ytcp-channel-editing-channel-handle><input value="antigo" oninput="mud()"></ytcp-channel-editing-channel-handle>
<div id="description-textbox"><div id="textbox" contenteditable="true" oninput="mud()">desc antiga</div></div>
<div id="lks"><ytcp-channel-link-item><input><input></ytcp-channel-link-item></div>
<button onclick="lks.insertAdjacentHTML('beforeend','<ytcp-channel-link-item><input><input></ytcp-channel-link-item>')">Adicionar link</button>
<ytcp-banner-upload><input type="file" id="file-selector" onchange="ed.style.display='block'"></ytcp-banner-upload>
<ytcp-dialog id="editor-dialog" style="display:none" id2="ed"><button id="done-button" onclick="document.getElementById('editor-dialog').style.display='none';mud()">Pronto</button></ytcp-dialog>
<button id="discard-changes-button" disabled onclick="fetch('/descartado',{method:'POST'})">Cancelar</button>
<button id="publish-button" disabled onclick="this.setAttribute('disabled','');fetch('/salvo',{method:'POST',body:JSON.stringify({nome:document.querySelector('ytcp-channel-editing-channel-name input').value,handle:document.querySelector('ytcp-channel-editing-channel-handle input').value,desc:document.querySelector('#textbox').innerText,links:[...document.querySelectorAll('ytcp-channel-link-item')].map(l=>[...l.querySelectorAll('input')].map(i=>i.value)),banner:document.querySelector('#file-selector').files.length})})">Publicar</button>
<script>const ed=document.getElementById('editor-dialog');document.querySelectorAll('input').forEach(i=>i.addEventListener('input',mud));
function mud(){['publish-button','discard-changes-button'].forEach(i=>document.getElementById(i).removeAttribute('disabled'))}</script></body></html>`;
let salvo = null, descartado = false;
const srv = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/salvo') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { salvo = JSON.parse(b); res.end('ok'); }); return; }
  if (req.method === 'POST' && req.url === '/descartado') { descartado = true; res.end('ok'); return; }
  res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(html);
});
srv.listen(9445, async () => {
  const { Robo } = require('./robo'); const chrome = require('./chrome');
  const banner = path.join(tmp, 'banner.png'); fs.writeFileSync(banner, 'x');
  const r = new Robo(() => {});
  const canal = 'UC' + 'b'.repeat(22);
  const perfil = { nome: 'Nome Novo', handle: '@novo.handle', descricao: 'Descrição com palavras-chave\nlinha 2', links: [{ titulo: 'Site', url: 'https://a.com' }, { titulo: 'Insta', url: 'https://b.com' }] };
  r.pedir({ tipo: 'canal', canal, cliente: 'Teste', simular: true, perfil });
  await r.rodada();
  const simOk = descartado && !salvo;
  r.pedir({ tipo: 'canal', canal, cliente: 'Teste', perfil, imagens: { banner } });
  r.pedir({ tipo: 'canal', canal, cliente: 'Teste', perfil: { handle: 'x' } });
  await r.rodada(); await r.rodada();
  const feitos = fs.readdirSync(path.join(process.env.ROBO_PASTA, 'feito')).sort().map((n) => JSON.parse(fs.readFileSync(path.join(process.env.ROBO_PASTA, 'feito', n))));
  for (const f of feitos) console.log(f.tipo, f.ok, f.simulacao || '', (f.feito || []).join(', '), f.erro || '', (f.avisos || []).join(' | '));
  console.log('salvo:', JSON.stringify(salvo));
  const ok = simOk && feitos.length === 3 && salvo && salvo.nome === 'Nome Novo' && salvo.handle === 'novo.handle' && salvo.desc.startsWith('Descrição com') && salvo.links.length === 2 && salvo.links[1][1] === 'https://b.com' && salvo.banner === 1 && feitos.filter((f) => f.ok).length === 2;
  console.log(ok ? 'TESTE CANAL OK' : 'TESTE CANAL FALHOU');
  chrome.fecharRobo(); srv.close(); process.exit(ok ? 0 : 1);
});
