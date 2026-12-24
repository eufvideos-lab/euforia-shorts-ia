// Studio de mentira para testar o robô sem tocar no YouTube: mesmos seletores, fluxo de envio simplificado.
const http = require('node:http');
const html = `<!doctype html><html><body><ytcp-app>
<div>Painel do canal</div><div id="entity-name">Canal Teste Euforia</div>
<div id="picker"><ytcp-uploads-file-picker><input type="file" name="Filedata"></ytcp-uploads-file-picker></div>
<div id="det" style="display:none">
 <div id="title-textarea"><div id="textbox" contenteditable="true">nome-do-arquivo</div></div>
 <div id="description-textarea"><div id="textbox" contenteditable="true"></div></div>
 <input type="file" id="file-loader">
 <tp-yt-paper-radio-button name="VIDEO_MADE_FOR_KIDS_NOT_MFK" onclick="this.setAttribute('checked','')">não infantil</tp-yt-paper-radio-button>
 <button id="toggle-button">mais</button><div id="tags-container"><input id="text-input"></div>
 <span class="video-url-fadeable"><a href="https://youtu.be/AbCdEfGhIjK">link</a></span>
 <div id="passo">0</div>
 <button id="next-button" onclick="passo.textContent=+passo.textContent+1;if(+passo.textContent==3)vis.style.display='block'">Próximo</button>
 <div id="vis" style="display:none">
  <tp-yt-paper-radio-button name="PRIVATE" onclick="window.escolha='PRIVATE'">privado</tp-yt-paper-radio-button>
  <tp-yt-paper-radio-button name="UNLISTED" onclick="window.escolha='UNLISTED'">não listado</tp-yt-paper-radio-button>
  <tp-yt-paper-radio-button name="PUBLIC" onclick="window.escolha='PUBLIC'">público</tp-yt-paper-radio-button>
 </div>
 <ytcp-video-upload-progress><span class="progress-label">Enviando 40%</span></ytcp-video-upload-progress>
 <button id="done-button" disabled onclick="window.salvo={titulo:document.querySelector('#title-textarea #textbox').innerText,desc:document.querySelector('#description-textarea #textbox').innerText,vis:window.escolha,thumb:document.getElementById('file-loader').files.length,kids:!!document.querySelector('[name=VIDEO_MADE_FOR_KIDS_NOT_MFK][checked]'),tags:document.querySelector('#tags-container input').value};fetch('/salvo',{method:'POST',body:JSON.stringify(window.salvo)});document.body.insertAdjacentHTML('beforeend','<button id=close-button>fechar</button>')">Salvar</button>
</div>
<script>
document.querySelector('input[name=Filedata]').onchange=()=>{picker.style.display='none';det.style.display='block';
 setTimeout(()=>{document.querySelector('.progress-label').textContent='Envio concluído';document.getElementById('done-button').removeAttribute('disabled')},4000)};
</script>__FOCO__</ytcp-app></body></html>`;
// Modo "foco ruim" (caso do Além, 24/12): o campo de tags devolve o foco para a descrição, como quando o clique falha.
const FOCO_RUIM = `<script>document.querySelector('#tags-container input').addEventListener('focus',()=>{const d=document.querySelector('#description-textarea #textbox');d.focus();const r=document.createRange();r.selectNodeContents(d);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);})</script>`;
let focoRuim = false;
let salvo = null;
const srv = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/salvo') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { salvo = JSON.parse(b); res.end('ok'); }); return; }
  if (req.url === '/salvo') { res.end(JSON.stringify(salvo)); return; }
  res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(html.replace('__FOCO__', focoRuim ? FOCO_RUIM : ''));
});
module.exports = { srv, salvo: () => salvo, modoFocoRuim: (v) => { focoRuim = !!v; } };
