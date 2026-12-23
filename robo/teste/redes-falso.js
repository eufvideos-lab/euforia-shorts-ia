// TikTok, Instagram e LinkedIn falsos para testar o robô sem tocar nas redes (node teste-redes.js).
// Login de mentira: a tela de login grava um cookie de 1 ano com o usuário digitado; sem cookie, toda página manda
// para a tela de login. Assim o teste vê se o login continua depois de fechar e reabrir o Chrome da conta.
const http = require('node:http');
const salvos = { tiktok: null, instagram: null, linkedin: null };
const pagina = (corpo) => `<!doctype html><html><head><meta charset="utf-8"></head><body>${corpo}</body></html>`;
const usuario = (req, rede) => (String(req.headers.cookie || '').match(new RegExp(`s_${rede}=([\\w.%-]+)`)) || [])[1];
const telaLogin = (rede, volta) => pagina(`<h1>Entrar</h1><input name="username" id="u"><button id="entrar" onclick="document.cookie='s_${rede}='+u.value+'; Max-Age=31536000; Path=/'; location.href='${volta}'">Entrar</button>`);

const ttUpload = `
<input type="file" accept="video/*" id="f"><div data-e2e="upload_status_container" id="st"></div>
<div class="public-DraftEditor-content" contenteditable="true" id="leg">nome-do-arquivo</div>
<div><span>Quem pode ver este post</span><div role="combobox" id="vis" tabindex="0">Todos</div>
<ul id="ops" style="display:none"><li role="option">Todos</li><li role="option">Amigos</li><li role="option">Somente você</li></ul></div>
<label><input type="checkbox" id="com" checked> Comentário</label><label><input type="checkbox" id="due" checked> Dueto</label>
<div><label><input type="radio" name="q" id="agora" checked> Agora</label><label><input type="radio" name="q" id="ag"> Agendar</label></div>
<div class="scheduled-picker" id="sp" style="display:none">
  <input readonly class="TUXTextInputCore-input" id="hora" value="12:00"><input readonly class="TUXTextInputCore-input" id="data" value="2026-01-01">
  <div class="calendar-wrapper" id="cal" style="display:none"><div class="month-title" id="mt"></div><button class="arrow" id="prox">›</button><div id="dias"></div></div>
  <div class="tiktok-timepicker" id="tp" style="display:none"><div class="option-list" id="lh"></div><div class="option-list" id="lm"></div></div>
</div>
<button data-e2e="post_video_button" id="pub" disabled>Publicar</button>
<script>
const nomes=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];let mes=new Date().getMonth(),ano=new Date().getFullYear();
f.onchange=()=>{setTimeout(()=>{st.textContent='Enviado';pub.disabled=false;},800);};
vis.onclick=()=>{ops.style.display='block';};ops.querySelectorAll('li').forEach(li=>li.onclick=()=>{vis.textContent=li.textContent;ops.style.display='none';});
ag.onchange=()=>{sp.style.display='block';pub.textContent='Agendar';};
function desenha(){mt.textContent=nomes[mes]+' '+ano;dias.innerHTML='';for(let d=1;d<=31;d++){const s=document.createElement('span');s.className='day valid';s.textContent=d;s.onclick=()=>{data.value=ano+'-'+String(mes+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');cal.style.display='none';};dias.appendChild(s);}}
data.onclick=()=>{desenha();cal.style.display='block';};prox.onclick=()=>{mes++;if(mes>11){mes=0;ano++;}desenha();};
hora.onclick=()=>{lh.innerHTML='';lm.innerHTML='';tp.style.display='block';
 for(let h=0;h<24;h++){const s=document.createElement('span');s.className='option';s.textContent=String(h).padStart(2,'0');s.onclick=()=>{hora.value=s.textContent+':'+hora.value.split(':')[1];};lh.appendChild(s);}
 for(let m=0;m<60;m+=5){const s=document.createElement('span');s.className='option';s.textContent=String(m).padStart(2,'0');s.onclick=()=>{hora.value=hora.value.split(':')[0]+':'+s.textContent;};lm.appendChild(s);}};
pub.onclick=async()=>{await fetch('/salvar',{method:'POST',body:JSON.stringify({legenda:leg.innerText,vis:vis.textContent,com:com.checked,due:due.checked,agendar:ag.checked,hora:hora.value,data:data.value})});location.href='/tiktokstudio/content';};
</script>`;

const igInicio = (u) => `<nav><a href="#" id="criar"><svg aria-label="Nova publicação" width="20" height="20"><rect width="20" height="20"/></svg></a><img alt="Foto do perfil de ${u}" src=""></nav>
<div role="dialog" id="dlg" style="display:none"><input type="file" id="f" multiple>
 <div id="passo"></div><div role="button" id="av" style="display:none">Avançar</div>
 <div id="cap" style="display:none"><div aria-label="Escreva uma legenda..." contenteditable="true" id="leg"></div><div role="button" id="share">Compartilhar</div></div>
 <div id="fim"></div></div>
<script>let n=0,qtd=0;criar.onclick=(e)=>{e.preventDefault();dlg.style.display='block';};
f.onchange=()=>{qtd=f.files.length;av.style.display='block';};
av.onclick=()=>{n++;if(n>=2){av.style.display='none';cap.style.display='block';}};
share.onclick=async()=>{await fetch('/salvar',{method:'POST',body:JSON.stringify({legenda:leg.innerText,qtd})});cap.style.display='none';fim.textContent='Seu post foi compartilhado.';};</script>`;

const liFeed = (u) => `<a href="/in/${u}/">Eu</a><button id="comecar">Começar um post</button>
<div role="dialog" id="dlg" style="display:none"><button aria-label="Adicionar mídia" id="mid">foto</button><input type="file" id="f" multiple style="display:none">
 <button id="av" style="display:none">Avançar</button>
 <div class="ql-editor" contenteditable="true" id="ed"></div><button class="share-actions__primary-action" id="pub">Publicar</button></div><div id="fim"></div>
<script>let qtd=0;comecar.onclick=()=>{dlg.style.display='block';};mid.onclick=()=>{f.style.display='block';ed.style.display='none';};
f.onchange=()=>{qtd=f.files.length;av.style.display='block';};av.onclick=()=>{av.style.display='none';f.style.display='none';ed.style.display='block';};
pub.onclick=async()=>{await fetch('/salvar',{method:'POST',body:JSON.stringify({legenda:ed.innerText,qtd})});dlg.style.display='none';fim.textContent='Sua publicação foi compartilhada. Ver publicação';};</script>`;

function servidor(rede) {
  return http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const eu = usuario(req, rede);
    if (u.pathname === '/salvar') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { salvos[rede] = JSON.parse(b); res.end('ok'); }); return; }
    const json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    if (rede === 'tiktok' && u.pathname.startsWith('/passport/web/account/info')) return json(eu ? { data: { username: eu, screen_name: 'Conta ' + eu } } : { data: {} });
    if (rede === 'instagram' && u.pathname.startsWith('/api/v1/accounts/current_user')) return json(eu && req.headers['x-ig-app-id'] ? { user: { username: eu, full_name: 'Conta ' + eu } } : { status: 'fail' });
    if (rede === 'linkedin' && u.pathname === '/voyager/api/me') return json(eu ? { miniProfile: { publicIdentifier: eu, firstName: 'Conta', lastName: eu } } : {});
    res.setHeader('content-type', 'text/html; charset=utf-8');
    const login = { tiktok: '/login/qrcode', instagram: '/accounts/login/', linkedin: '/login' }[rede];
    const inicio = { tiktok: '/tiktokstudio', instagram: '/', linkedin: '/feed/' }[rede];
    if (u.pathname === login) return res.end(telaLogin(rede, inicio));
    if (!eu) { res.statusCode = 302; res.setHeader('location', login); return res.end(); }
    if (rede === 'tiktok') {
      if (u.pathname === '/tiktokstudio/upload') return res.end(pagina(ttUpload));
      if (u.pathname === '/tiktokstudio/content') return res.end(pagina('<h1>Publicações</h1><p>Seu vídeo está sendo publicado</p>'));
      return res.end(pagina(`<a href="/@${eu}">Ver perfil</a>`));
    }
    if (rede === 'instagram') return res.end(pagina(igInicio(eu)));
    return res.end(pagina(liFeed(eu)));
  });
}
const portas = { tiktok: 9445, instagram: 9446, linkedin: 9447 };
const srvs = Object.fromEntries(Object.keys(portas).map((r) => [r, servidor(r)]));
module.exports = {
  portas, salvo: (r) => salvos[r], limpar: () => { for (const k of Object.keys(salvos)) salvos[k] = null; },
  ligar: () => Promise.all(Object.entries(srvs).map(([r, s]) => new Promise((ok) => s.listen(portas[r], ok)))),
  desligar: () => Object.values(srvs).forEach((s) => s.close()),
};
