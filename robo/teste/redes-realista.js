// TikTok, Instagram e LinkedIn falsos "quase reais" (24/12/2026), para testar o robô antes de instalar sem tocar nas
// redes. Copiam o que atrapalha nas telas de verdade: aviso de cookies por cima do botão, "ativar verificações de
// conteúdo", dica de novidade, upload lento com %, legenda já preenchida com o nome do arquivo, lista de sugestão de
// hashtag que troca o texto no Enter, Esc que pergunta se quer descartar o post (Instagram e LinkedIn), botão de mídia
// que abre a janela de arquivo do Windows (LinkedIn), página que dá "Algo deu errado" ao carregar, sessão que cai no
// meio e internet que some depois do clique em Publicar.
// Uso: const f = require('./teste/redes-realista'); await f.ligar(); f.modo('tiktok', { cookies: true, ... });
const http = require('node:http');

const PADRAO = {
  lentoMs: 0, cookies: false, notif: false, checagem: false, dica: false, uploadMs: 800, falhaUpload: false,
  erroCarregar: 0, continuar: false, cairEm: '', semResposta: false, avisoReels: true, shareMs: 600,
};
const cfg = { tiktok: { ...PADRAO }, instagram: { ...PADRAO }, linkedin: { ...PADRAO } };
const salvos = { tiktok: [], instagram: [], linkedin: [] };
const erros = { tiktok: 0, instagram: 0, linkedin: 0 };

const pagina = (corpo, script, c) => `<!doctype html><html><head><meta charset="utf-8"><style>
body{font-family:sans-serif;margin:0;min-height:1400px}[hidden]{display:none!important}
.sobre{position:fixed;inset:0;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;z-index:50}
.sobre>div{background:#fff;padding:20px;min-width:300px}
.lista{position:absolute;background:#fff;border:1px solid #999;z-index:40}
</style></head><body>${corpo}<script>const CFG=${JSON.stringify(c || {})};${script ? `(${script.toString()})();` : ''}</script></body></html>`;
const usuario = (req, rede) => (String(req.headers.cookie || '').match(new RegExp(`s_${rede}=([\\w.%-]+)`)) || [])[1];
const telaLogin = (rede, volta) => pagina(`<h1>Entrar</h1><input name="username" id="u"><button id="entrar" onclick="document.cookie='s_${rede}='+u.value+'; Max-Age=31536000; Path=/'; location.href='${volta}'">Entrar</button>`);

/* Comportamentos que as três telas dividem (vão para dentro da página como texto). */
const comum = function () {
  window.sair = (rede, para) => { document.cookie = `s_${rede}=; Max-Age=0; Path=/`; location.href = para; };
  window.salvar = (o) => (CFG.semResposta ? new Promise(() => {}) : fetch('/salvar', { method: 'POST', body: JSON.stringify(o) }));
  window.dialogo = (html, id) => { const d = document.createElement('div'); d.className = 'sobre'; if (id) d.id = id; d.innerHTML = `<div role="dialog">${html}</div>`; document.body.appendChild(d); return d; };
  /** Lista de sugestão de hashtag/menção: Enter com a lista aberta troca a palavra pela sugestão (como nas redes). */
  window.sugestoes = (ed) => {
    const l = document.createElement('div'); l.className = 'lista'; l.setAttribute('role', 'listbox'); l.hidden = true; document.body.appendChild(l);
    const palavra = () => { const t = ed.innerText.replace(/\u00a0/g, ' '); const m = t.match(/([#@][\wÀ-ú]+)$/); return m && m[1]; };
    ed.addEventListener('input', () => { const p = palavra(); if (p && p.length > 1) { l.innerHTML = `<div role="option">${p}dicasdeouro</div>`; l.hidden = false; } else l.hidden = true; });
    ed.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !l.hidden) { e.preventDefault(); const p = palavra(); ed.innerText = ed.innerText.replace(/[#@][\wÀ-ú]+$/, p + 'dicasdeouro '); l.hidden = true; }
      if (e.key === 'Escape') l.hidden = true;
    }, true);
  };
};

/* ------------------------------------------------------------------ TikTok Studio */
const ttUpload = function () {
  const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  let mes = new Date().getMonth(), ano = new Date().getFullYear();
  setTimeout(() => {
    app.hidden = false; carregando.hidden = true;
    if (CFG.cookies && !document.cookie.includes('ck=1')) {
      const b = document.createElement('tiktok-cookie-banner'); document.body.appendChild(b);
      const r = b.attachShadow({ mode: 'open' });
      r.innerHTML = '<div style="position:fixed;left:0;right:0;bottom:0;height:260px;background:#222;color:#fff;z-index:60">Usamos cookies<button id="rec">Recusar cookies opcionais</button><button id="ok">Permitir todos</button></div>';
      r.querySelectorAll('button').forEach((x) => (x.onclick = () => { document.cookie = 'ck=1; Path=/'; b.remove(); }));
    }
  }, CFG.lentoMs);
  sugestoes(leg);
  f.onchange = () => {
    if (CFG.checagem) setTimeout(() => { const d = dialogo('<h2>Ativar verificações automáticas de conteúdo?</h2><button class="c">Cancelar</button><button class="c">Ativar</button>'); d.querySelectorAll('.c').forEach((x) => (x.onclick = () => d.remove())); }, 300);
    if (CFG.falhaUpload) { setTimeout(() => { st.textContent = 'Falha no upload. Tente de novo'; }, 500); return; }
    const t0 = Date.now();
    const iv = setInterval(() => {
      const p = Math.min(100, Math.round(((Date.now() - t0) / CFG.uploadMs) * 100));
      st.textContent = p < 100 ? `Carregando ${p}%` : 'Enviado (12,4 MB)';
      if (p >= 100) {
        clearInterval(iv); pub.removeAttribute('data-disabled');
        if (CFG.dica) { const d = document.createElement('div'); d.className = 'react-joyride__tooltip sobre'; d.innerHTML = '<div>Novo: edite a capa aqui<button>Entendi</button></div>'; d.querySelector('button').onclick = () => d.remove(); document.body.appendChild(d); }
      }
    }, 200);
  };
  vis.onclick = () => { ops.hidden = false; };
  ops.querySelectorAll('li').forEach((li) => (li.onclick = () => { vis.textContent = li.textContent; ops.hidden = true; }));
  ag.onchange = () => { sp.hidden = false; pub.textContent = 'Agendar'; };
  const desenha = () => { mt.textContent = nomes[mes] + ' ' + ano; dias.innerHTML = ''; for (let d = 1; d <= 31; d++) { const s = document.createElement('span'); s.className = 'day valid'; s.textContent = d; s.onclick = () => { data.value = ano + '-' + String(mes + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0'); cal.hidden = true; }; dias.appendChild(s); } };
  data.onclick = () => { desenha(); cal.hidden = false; };
  prox.onclick = () => { mes++; if (mes > 11) { mes = 0; ano++; } desenha(); };
  hora.onclick = () => {
    lh.innerHTML = ''; lm.innerHTML = ''; tp.hidden = false;
    for (let h = 0; h < 24; h++) { const s = document.createElement('span'); s.className = 'option'; s.textContent = String(h).padStart(2, '0'); s.onclick = () => { hora.value = s.textContent + ':' + hora.value.split(':')[1]; }; lh.appendChild(s); }
    for (let m = 0; m < 60; m += 5) { const s = document.createElement('span'); s.className = 'option'; s.textContent = String(m).padStart(2, '0'); s.onclick = () => { hora.value = hora.value.split(':')[0] + ':' + s.textContent; }; lm.appendChild(s); }
  };
  const enviar = async () => {
    if (CFG.cairEm === 'publicar') return sair('tiktok', '/login/qrcode');
    await salvar({ legenda: leg.innerText, vis: vis.textContent, com: com.checked, due: due.checked, agendar: ag.checked, hora: hora.value, data: data.value });
    location.href = '/tiktokstudio/content';
  };
  pub.onclick = () => {
    if (pub.hasAttribute('data-disabled')) return;
    if (CFG.continuar) { const d = dialogo('<h2>Continuar a publicar?</h2><p>A verificação ainda não terminou.</p><button id="pa">Publicar agora</button><button>Cancelar</button>'); d.querySelector('#pa').onclick = () => { d.remove(); enviar(); }; return; }
    enviar();
  };
};
const ttCorpo = `<div id="carregando">Carregando…</div><div id="app" hidden>
<div><button id="sel" onclick="f.click()">Selecionar vídeo</button><input type="file" accept="video/*" id="f" hidden></div>
<div data-e2e="upload_status_container" id="st"></div>
<div class="DraftEditor-root"><div class="public-DraftEditor-content" contenteditable="true" id="leg" style="min-height:60px;border:1px solid #ccc">nome-do-arquivo_final_v3</div></div>
<div><span>Quem pode ver este post</span><div role="combobox" id="vis" tabindex="0">Todos</div>
<ul id="ops" hidden><li role="option">Todos</li><li role="option">Amigos</li><li role="option">Somente você</li></ul></div>
<label><input type="checkbox" id="com" checked> Comentário</label><label><input type="checkbox" id="due" checked> Dueto</label>
<div><label><input type="radio" name="q" id="agora" checked> Agora</label><label><input type="radio" name="q" id="ag"> Agendar</label></div>
<div class="scheduled-picker" id="sp" hidden>
  <input readonly class="TUXTextInputCore-input" id="hora" value="12:00"><input readonly class="TUXTextInputCore-input" id="data" value="2026-01-01">
  <div class="calendar-wrapper" id="cal" hidden><div class="month-title" id="mt"></div><button class="arrow" id="prox">›</button><div id="dias"></div></div>
  <div class="tiktok-timepicker" id="tp" hidden><div class="option-list" id="lh"></div><div class="option-list" id="lm"></div></div>
</div>
<div style="height:500px"></div>
<button data-e2e="post_video_button" id="pub" data-disabled="true" style="position:fixed;bottom:40px;right:40px;z-index:10">Publicar</button></div>`;

/* ------------------------------------------------------------------ Instagram */
const igInicio = function () {
  setTimeout(() => {
    app.hidden = false;
    if (CFG.notif) { const d = dialogo('<h2>Ativar notificações</h2><button class="x">Ativar</button><button class="x">Agora não</button>'); d.querySelectorAll('.x').forEach((b) => (b.onclick = () => d.remove())); }
  }, CFG.lentoMs);
  let etapa = 0, qtd = 0, video = false;
  criar.onclick = (e) => { e.preventDefault(); menu.hidden = false; };
  menuPost.onclick = (e) => { e.preventDefault(); menu.hidden = true; dlg.hidden = false; };
  const mostra = () => { pCorte.hidden = etapa !== 1; pEditar.hidden = etapa !== 2; pLegenda.hidden = etapa !== 3; av.hidden = !(etapa === 1 || etapa === 2); };
  f.onchange = () => {
    qtd = f.files.length; video = [...f.files].some((x) => /\.(mp4|mov)$/i.test(x.name)); escolher.hidden = true; etapa = 1; mostra();
    if (video && CFG.avisoReels) { const d = dialogo('<p>Os posts de vídeo agora são compartilhados como reels</p><button>OK</button>'); d.querySelector('button').onclick = () => d.remove(); }
  };
  av.onclick = () => { etapa++; mostra(); };
  sugestoes(leg);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || dlg.hidden || document.getElementById('desc')) return;
    const d = dialogo('<h2>Descartar publicação?</h2><p>Se você sair, suas edições não serão salvas.</p><button id="desc1">Descartar</button><button id="canc">Cancelar</button>', 'desc');
    d.querySelector('#canc').onclick = () => d.remove();
    d.querySelector('#desc1').onclick = () => { d.remove(); dlg.hidden = true; etapa = 0; mostra(); escolher.hidden = false; leg.innerText = ''; };
  });
  share.onclick = async () => {
    if (CFG.cairEm === 'publicar') return sair('instagram', '/accounts/login/');
    const legenda = leg.innerText; pLegenda.hidden = true; fim.textContent = 'Compartilhando';
    await salvar({ legenda, qtd, video });
    setTimeout(() => { fim.textContent = video ? 'Seu reel foi compartilhado.' : 'Sua publicação foi compartilhada.'; }, CFG.shareMs);
  };
};
const igCorpo = (u) => `<div id="app" hidden><nav><a href="#" id="criar" role="link"><svg aria-label="Nova publicação" width="20" height="20"><rect width="20" height="20"/></svg> Criar</a>
<div id="menu" hidden><a href="#" id="menuPost"><span>Publicação</span></a><a href="#"><span>Live vídeo</span></a></div>
<img alt="Foto do perfil de ${u}" src="data:,"></nav>
<div class="sobre" id="dlg" hidden><div role="dialog"><h2>Criar nova publicação</h2><svg aria-label="Fechar" width="10" height="10" onclick="dlg.hidden=true"><rect width="10" height="10"/></svg>
 <div id="escolher"><p>Arraste as fotos e os vídeos aqui</p><button onclick="f.click()">Selecionar do computador</button>
 <input type="file" id="f" multiple accept="image/jpeg,image/png,image/heic,image/heif,video/mp4,video/quicktime" style="display:none"></div>
 <div id="pCorte" hidden>Cortar</div><div id="pEditar" hidden>Editar</div>
 <div role="button" id="av" hidden tabindex="0">Avançar</div>
 <div id="pLegenda" hidden><div aria-label="Escreva uma legenda..." contenteditable="true" role="textbox" id="leg" style="min-height:60px;border:1px solid #ccc"></div><div role="button" id="share" tabindex="0">Compartilhar</div></div>
 <div id="fim"></div></div></div></div>`;

/* ------------------------------------------------------------------ LinkedIn */
const liFeed = function () {
  setTimeout(() => {
    app.hidden = false;
    if (CFG.cookies && !document.cookie.includes('ck=1')) { const b = document.createElement('div'); b.style = 'position:fixed;bottom:0;left:0;right:0;height:120px;background:#eee;z-index:60'; b.innerHTML = 'Este site usa cookies <button action-type="DENY">Recusar</button><button action-type="ACCEPT">Aceitar</button>'; b.querySelectorAll('button').forEach((x) => (x.onclick = () => { document.cookie = 'ck=1; Path=/'; b.remove(); })); document.body.appendChild(b); }
  }, CFG.lentoMs);
  let qtd = 0, video = false, pronto = true;
  comecar.onclick = () => { dlg.hidden = false; };
  sugestoes(ed);
  mid.onclick = () => { // como no LinkedIn: o campo de arquivo nasce na hora e abre a janela do Windows
    const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.style.display = 'none'; document.body.appendChild(i);
    i.onchange = () => { qtd = i.files.length; video = [...i.files].some((x) => /\.(mp4|mov)$/i.test(x.name)); i.remove(); compor.hidden = true; editorMidia.hidden = false; };
    i.click();
  };
  av.onclick = () => {
    editorMidia.hidden = true; compor.hidden = false;
    if (video) { pronto = false; pub.setAttribute('aria-disabled', 'true'); pub.disabled = true; setTimeout(() => { pronto = true; pub.disabled = false; pub.removeAttribute('aria-disabled'); }, CFG.uploadMs); }
  };
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || dlg.hidden || document.getElementById('rasc')) return;
    const d = document.createElement('div'); d.className = 'sobre'; d.id = 'rasc';
    d.innerHTML = '<div role="alertdialog"><h2>Salvar este post como rascunho?</h2><button aria-label="Fechar" id="xr">×</button><button id="descr">Descartar</button><button id="salvr">Salvar como rascunho</button></div>';
    document.body.appendChild(d);
    d.querySelector('#xr').onclick = () => d.remove();
    d.querySelector('#descr').onclick = () => { d.remove(); dlg.hidden = true; ed.innerText = ''; };
    d.querySelector('#salvr').onclick = () => { d.remove(); dlg.hidden = true; };
  });
  pub.onclick = async () => {
    if (!pronto) return;
    if (CFG.cairEm === 'publicar') return sair('linkedin', '/login');
    await salvar({ legenda: ed.innerText, qtd, video });
    dlg.hidden = true; fim.textContent = 'Publicação realizada com sucesso. Ver publicação';
  };
};
const liCorpo = (u) => `<div id="app" hidden><a href="/in/${u}/">Eu</a><button id="comecar">Começar um post</button><div id="fim"></div></div>
<div class="sobre" id="dlg" hidden><div role="dialog"><div id="compor">
 <div class="ql-editor" contenteditable="true" role="textbox" id="ed" style="min-height:60px;border:1px solid #ccc"></div>
 <button aria-label="Adicionar mídia" id="mid">foto</button><button class="share-actions__primary-action" id="pub">Publicar</button></div>
 <div id="editorMidia" hidden>Editor <button id="av">Avançar</button></div></div></div>`;

function servidor(rede) {
  return http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const eu = usuario(req, rede);
    const c = cfg[rede];
    if (u.pathname === '/salvar') { let b = ''; req.on('data', (x) => (b += x)); req.on('end', () => { salvos[rede].push(JSON.parse(b)); res.end('ok'); }); return; }
    const json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    if (rede === 'tiktok' && u.pathname.startsWith('/passport/web/account/info')) return json(eu ? { data: { username: eu, screen_name: 'Conta ' + eu } } : { data: {} });
    if (rede === 'instagram' && u.pathname.startsWith('/api/v1/accounts/current_user')) return json(eu && req.headers['x-ig-app-id'] ? { user: { username: eu, full_name: 'Conta ' + eu } } : { status: 'fail' });
    if (rede === 'linkedin' && u.pathname === '/voyager/api/me') return json(eu ? { miniProfile: { publicIdentifier: eu, firstName: 'Conta', lastName: eu } } : {});
    res.setHeader('content-type', 'text/html; charset=utf-8');
    const login = { tiktok: '/login/qrcode', instagram: '/accounts/login/', linkedin: '/login' }[rede];
    const inicio = { tiktok: '/tiktokstudio', instagram: '/', linkedin: '/feed/' }[rede];
    if (u.pathname === login) return res.end(telaLogin(rede, inicio));
    if (!eu) { res.statusCode = 302; res.setHeader('location', login); return res.end(); }
    const telaDoPost = (rede === 'tiktok' && u.pathname === '/tiktokstudio/upload') || (rede !== 'tiktok' && u.pathname === inicio);
    if (telaDoPost && erros[rede] < c.erroCarregar) { erros[rede]++; return res.end(pagina('<h2>Algo deu errado</h2><button>Tentar novamente</button>')); }
    const junta = (fn) => `(${comum.toString()})();(${fn.toString()})()`;
    if (rede === 'tiktok') {
      if (u.pathname === '/tiktokstudio/upload') return res.end(pagina(ttCorpo, '() => {' + junta(ttUpload) + '}', c));
      if (u.pathname === '/tiktokstudio/content') return res.end(pagina('<h1>Publicações</h1><p>Seu vídeo está sendo publicado</p>'));
      return res.end(pagina(`<a href="/@${eu}">Ver perfil</a>`));
    }
    if (rede === 'instagram') return res.end(pagina(igCorpo(eu), '() => {' + junta(igInicio) + '}', c));
    return res.end(pagina(liCorpo(eu), '() => {' + junta(liFeed) + '}', c));
  });
}

const portas = { tiktok: 9455, instagram: 9456, linkedin: 9457 };
const srvs = Object.fromEntries(Object.keys(portas).map((r) => [r, servidor(r)]));
module.exports = {
  portas, PADRAO,
  salvos: (r) => salvos[r], ultimo: (r) => salvos[r][salvos[r].length - 1] || null,
  modo: (r, o = {}) => { cfg[r] = { ...PADRAO, ...o }; erros[r] = 0; },
  limpar: () => { for (const k of Object.keys(salvos)) { salvos[k] = []; cfg[k] = { ...PADRAO }; erros[k] = 0; } },
  ligar: () => Promise.all(Object.entries(srvs).map(([r, s]) => new Promise((ok) => s.listen(portas[r], ok)))),
  desligar: () => Object.values(srvs).forEach((s) => { s.closeAllConnections?.(); s.close(); }),
};
