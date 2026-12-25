// Studio de mentira para testar o robô sem tocar no YouTube: mesmos seletores, fluxo de envio simplificado.
const http = require('node:http');
const html = `<!doctype html><html><body><ytcp-app>
<div>Painel do canal</div><div id="entity-name">Canal Teste Euforia</div>
<div id="picker"><ytcp-uploads-file-picker><input type="file" name="Filedata"></ytcp-uploads-file-picker></div>
<ytcp-uploads-dialog id="dlg" workflow-step="DETAILS"><div id="det" style="display:none">
 <div id="title-textarea"><div id="textbox" contenteditable="true">nome-do-arquivo</div></div>
 <div id="description-textarea"><div id="textbox" contenteditable="true"></div></div>
 <input type="file" id="file-loader">
 <tp-yt-paper-radio-button name="VIDEO_MADE_FOR_KIDS_NOT_MFK" onclick="this.setAttribute('checked','')">não infantil</tp-yt-paper-radio-button>
 <button id="toggle-button">mais</button><div id="tags-container"><input id="text-input"></div>
 <span class="video-url-fadeable"><a href="https://youtu.be/AbCdEfGhIjK">link</a></span>
 <ytcp-video-metadata-playlists><ytcp-dropdown-trigger aria-label="Selecionar playlists" onclick="pld.style.display='block'">Selecionar</ytcp-dropdown-trigger></ytcp-video-metadata-playlists>
 <ytcp-playlist-dialog id="pld" style="display:none"><ytcp-search-bar id="search-input"><input placeholder="Pesquisar playlist"></ytcp-search-bar>
  <ytcp-checkbox-group id="playlists-list">
   <ytcp-checkbox-lit id="checkbox-0" aria-labelledby="checkbox-label-0"><div role="checkbox" aria-checked="false" onclick="this.setAttribute('aria-checked',this.getAttribute('aria-checked')==='true'?'false':'true')"></div></ytcp-checkbox-lit><span id="checkbox-label-0"><span class="label-text">Podcasts Completos</span></span>
   <ytcp-checkbox-lit id="checkbox-1" aria-labelledby="checkbox-label-1"><div role="checkbox" aria-checked="false" onclick="this.setAttribute('aria-checked',this.getAttribute('aria-checked')==='true'?'false':'true')"></div></ytcp-checkbox-lit><span id="checkbox-label-1"><span class="label-text">Cortes Podcast Além do CNPJ</span></span>
  </ytcp-checkbox-group><button class="done-button" onclick="pld.style.display='none'">Concluir</button></ytcp-playlist-dialog>
 <div id="mon" style="display:none"><ytcp-uploads-monetization><ytcp-video-metadata-monetization>Monetização Anúncios na página de exibição e YouTube Premium
  <ytcp-video-monetization><div class="m10n-text clickable" onclick="monpop.style.display='block'"><span id="monv">__MONV__</span></div>
   <div id="monpop" style="display:none"><tp-yt-paper-radio-button onclick="window.monEsc='Ativada'">Ativada</tp-yt-paper-radio-button><tp-yt-paper-radio-button onclick="window.monEsc='Desativada'">Desativada</tp-yt-paper-radio-button>
   <ytcp-button onclick="if(window.monEsc){monv.textContent=window.monEsc;window.monet=window.monEsc}monpop.style.display='none';ajustaNext()">Concluído</ytcp-button></div>
  </ytcp-video-monetization></ytcp-video-metadata-monetization></ytcp-uploads-monetization></div>
 <div id="adeq" style="display:none">Adequação de anúncios: responda ao questionário</div>
 <button id="next-button" onclick="proximo()">Próximo</button>
 <div id="vis" style="display:none">
  <tp-yt-paper-radio-button name="PRIVATE" onclick="window.escolha='PRIVATE'">privado</tp-yt-paper-radio-button>
  <tp-yt-paper-radio-button name="UNLISTED" onclick="window.escolha='UNLISTED'">não listado</tp-yt-paper-radio-button>
  <tp-yt-paper-radio-button name="PUBLIC" onclick="window.escolha='PUBLIC'">público</tp-yt-paper-radio-button>
 </div>
 <ytcp-video-upload-progress><span class="progress-label">Enviando 40%</span></ytcp-video-upload-progress>
 <button id="done-button" disabled onclick="window.salvo={titulo:document.querySelector('#title-textarea #textbox').innerText,desc:document.querySelector('#description-textarea #textbox').innerText,vis:window.escolha,thumb:document.getElementById('file-loader').files.length,kids:!!document.querySelector('[name=VIDEO_MADE_FOR_KIDS_NOT_MFK][checked]'),tags:document.querySelector('#tags-container input').value,monet:window.monet||null,playlists:[...document.querySelectorAll('#playlists-list [aria-checked=true]')].map(c=>c.parentElement.nextElementSibling.innerText)};fetch('/salvo',{method:'POST',body:JSON.stringify(window.salvo)});document.body.insertAdjacentHTML('beforeend','<button id=close-button>fechar</button>')">Salvar</button>
</div></ytcp-uploads-dialog>
<script>
const MODO='__MODO__';window.monet=MODO==='ativada'?'Ativada':MODO==='desativada'?'Desativada':null;
const passos=['DETAILS'].concat(MODO?['MONETIZATION']:[]).concat(MODO==='ativada'?['AD_SUITABILITY']:[]).concat(['VIDEO_ELEMENTS','CHECKS','REVIEW']);let ip=0;
function ajustaNext(){const b=document.getElementById('next-button');if(passos[ip]==='MONETIZATION'&&!window.monet)b.setAttribute('disabled','');else if(passos[ip]==='AD_SUITABILITY')b.setAttribute('disabled','');else b.removeAttribute('disabled');}
function proximo(){ip++;const p=passos[ip];dlg.setAttribute('workflow-step',p);mon.style.display=p==='MONETIZATION'?'block':'none';adeq.style.display=p==='AD_SUITABILITY'?'block':'none';if(p==='REVIEW'){vis.style.display='block';document.getElementById('next-button').style.display='none'}ajustaNext();}
document.querySelector('input[name=Filedata]').onchange=()=>{picker.style.display='none';det.style.display='block';
 setTimeout(()=>{document.querySelector('.progress-label').textContent='Envio concluído';document.getElementById('done-button').removeAttribute('disabled')},4000)};
</script>__FOCO__</ytcp-app></body></html>`;
// Modo "foco ruim" (caso do Além, 24/12): o campo de tags devolve o foco para a descrição, como quando o clique falha.
const FOCO_RUIM = `<script>document.querySelector('#tags-container input').addEventListener('focus',()=>{const d=document.querySelector('#description-textarea #textbox');d.focus();const r=document.createRange();r.selectNodeContents(d);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);})</script>`;
let focoRuim = false, monet = '';
let salvo = null;
const srv = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/salvo') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { salvo = JSON.parse(b); res.end('ok'); }); return; }
  if (req.url === '/salvo') { res.end(JSON.stringify(salvo)); return; }
  res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(html.replace('__FOCO__', focoRuim ? FOCO_RUIM : '').replace('__MODO__', monet).replace('__MONV__', monet === 'vazio' ? 'Selecionar Seu vídeo precisa de uma configuração de monetização' : monet === 'ativada' ? 'Ativada' : 'Desativada'));
});
module.exports = { srv, salvo: () => salvo, modoFocoRuim: (v) => { focoRuim = !!v; },
  /** '' = canal sem monetização (3 cliques), 'desativada' | 'ativada' | 'vazio' (Studio pede a escolha). */
  modoMonet: (v) => { monet = v || ''; } };
