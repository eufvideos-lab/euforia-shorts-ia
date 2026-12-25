// TikTok Studio falso para testar o robô sem tocar no TikTok (node teste-tiktok.js).
const http = require('node:http');
let ultimo = null;
const pagina = (corpo) => `<!doctype html><html><head><meta charset="utf-8"></head><body>${corpo}</body></html>`;

const upload = `
<input type="file" accept="video/*" id="f">
<div data-e2e="upload_status_container" id="st"></div>
<div class="public-DraftEditor-content" contenteditable="true" id="leg">nome-do-arquivo</div>
<div><span>Quem pode ver este post</span><div role="combobox" id="vis" tabindex="0">Todos</div>
<ul id="ops" style="display:none"><li role="option">Todos</li><li role="option">Amigos</li><li role="option">Somente você</li></ul></div>
<label><input type="checkbox" id="com" checked> Comentário</label>
<label><input type="checkbox" id="due" checked> Dueto</label>
<div><label><input type="radio" name="q" id="agora" checked> Agora</label><label><input type="radio" name="q" id="ag"> Agendar</label></div>
<div class="scheduled-picker" id="sp" style="display:none">
  <input readonly class="TUXTextInputCore-input" id="hora" value="12:00">
  <input readonly class="TUXTextInputCore-input" id="data" value="2026-01-01">
  <div class="calendar-wrapper" id="cal" style="display:none"><div class="month-title" id="mt"></div><button class="arrow" id="prox">›</button><div id="dias"></div></div>
  <div class="tiktok-timepicker" id="tp" style="display:none"><div class="option-list" id="lh"></div><div class="option-list" id="lm"></div></div>
</div>
<button data-e2e="post_video_button" id="pub" disabled>Publicar</button>
<script>
const nomes=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
let mes=new Date().getMonth(), ano=new Date().getFullYear();
f.onchange=()=>{ setTimeout(()=>{ st.textContent='Enviado'; pub.disabled=false; }, 800); };
vis.onclick=()=>{ ops.style.display='block'; };
ops.querySelectorAll('li').forEach(li=>li.onclick=()=>{ vis.textContent=li.textContent; ops.style.display='none'; });
ag.onchange=()=>{ sp.style.display='block'; pub.textContent='Agendar'; };
function desenha(){ mt.textContent=nomes[mes]+' '+ano; dias.innerHTML=''; for(let d=1; d<=28; d++){ const s=document.createElement('span'); s.className='day valid'; s.textContent=d; s.onclick=()=>{ data.value=ano+'-'+String(mes+1).padStart(2,'0')+'-'+String(d).padStart(2,'0'); cal.style.display='none'; }; dias.appendChild(s);} }
data.onclick=()=>{ desenha(); cal.style.display='block'; };
prox.onclick=()=>{ mes++; if(mes>11){mes=0;ano++;} desenha(); };
hora.onclick=()=>{ lh.innerHTML=''; lm.innerHTML=''; tp.style.display='block';
  for(let h=0;h<24;h++){ const s=document.createElement('span'); s.className='option'; s.textContent=String(h).padStart(2,'0'); s.onclick=()=>{ hora.value=s.textContent+':'+hora.value.split(':')[1]; }; lh.appendChild(s); }
  for(let m=0;m<60;m+=5){ const s=document.createElement('span'); s.className='option'; s.textContent=String(m).padStart(2,'0'); s.onclick=()=>{ hora.value=hora.value.split(':')[0]+':'+s.textContent; }; lm.appendChild(s); } };
pub.onclick=async()=>{ await fetch('/salvar',{method:'POST',body:JSON.stringify({legenda:leg.innerText,vis:vis.textContent,com:com.checked,due:due.checked,agendar:ag.checked,hora:hora.value,data:data.value})}); location.href='/tiktokstudio/content'; };
</script>`;

const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/passport/web/account/info')) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ data: { username: 'conta.teste', screen_name: 'Conta Teste' } })); }
  if (u.pathname === '/salvar') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { ultimo = JSON.parse(b); res.end('ok'); }); return; }
  res.setHeader('content-type', 'text/html; charset=utf-8');
  if (u.pathname === '/tiktokstudio/upload') return res.end(pagina(upload));
  if (u.pathname === '/tiktokstudio/content') return res.end(pagina('<h1>Publicações</h1><p>Seu vídeo está sendo publicado</p>'));
  if (u.pathname.startsWith('/tiktokstudio')) return res.end(pagina('<a href="/@conta.teste">Ver perfil</a>'));
  res.end(pagina('login'));
});
module.exports = { srv, salvo: () => ultimo, limpar: () => { ultimo = null; } };
