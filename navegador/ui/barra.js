// Barra do Euforia Cronos: abas, endereço, atalhos, busca na página, downloads e mensagens.
const $ = (i) => document.getElementById(i);
let est = { abas: [] };

/* ---------- abas: só mexe no que mudou (trocar tudo a cada evento perdia cliques e piscava os ícones) */
const nos = new Map();
function noAba(id) {
  const n = document.createElement('div');
  n.className = 'aba'; n.dataset.id = id; n.draggable = true; n.setAttribute('role', 'tab');
  n.innerHTML = '<span class="ic"></span><span class="tx"></span><svg class="som" viewBox="0 0 24 24" hidden><path d="M5 9v6h4l5 4V5L9 9zM17 9a4 4 0 0 1 0 6"/></svg><button class="x" title="Fechar aba (Ctrl+W)" aria-label="Fechar aba" tabindex="-1"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
  return n;
}
function letra(ic, a) { const b = document.createElement('b'); b.textContent = (a.titulo || '?').trim()[0] || '?'; ic.replaceChildren(b); }
function pintaIcone(n, a) {
  const chave = a.carregando ? 'gira' : !/^http/.test(a.url) ? 'inicio' : a.icone || 'letra:' + (a.titulo || '')[0];
  if (n._ic === chave) return; n._ic = chave;
  const ic = n.firstChild;
  if (a.carregando) { const g = document.createElement('span'); g.className = 'gira'; return ic.replaceChildren(g); }
  if (chave !== 'inicio' && !a.icone) return letra(ic, a);
  const im = new Image(); im.src = chave !== 'inicio' ? a.icone : 'logo-simbolo.svg'; im.alt = ''; im.draggable = false; im.onerror = () => letra(ic, a);
  ic.replaceChildren(im);
}
function pintaAbas(s) {
  const fila = $('abas'), vivos = new Set(s.abas.map((a) => a.id));
  for (const [id, n] of nos) if (!vivos.has(id)) { n.remove(); nos.delete(id); }
  s.abas.forEach((a, i) => {
    let n = nos.get(a.id); if (!n) nos.set(a.id, n = noAba(a.id));
    if (fila.children[i] !== n) fila.insertBefore(n, fila.children[i] || null);
    n.classList.toggle('on', a.ativa); n.classList.toggle('dorme', a.dorme); n.setAttribute('aria-selected', a.ativa);
    if (n._t !== a.titulo) { n._t = a.titulo; n.children[1].textContent = a.titulo; n.title = a.titulo; }
    n.dataset.conta = a.conta ? a.conta.trim()[0].toUpperCase() : ''; if (a.conta) n.title = `${a.titulo}\n${a.conta}`;
    n.children[2].toggleAttribute('hidden', !a.som);
    pintaIcone(n, a);
  });
}
$('abas').onmousedown = (e) => { const a = e.target.closest('.aba'); if (a && e.button === 0 && !e.target.closest('.x')) nav.selecionar(+a.dataset.id); if (e.button === 1) e.preventDefault(); };
$('abas').onclick = (e) => { const x = e.target.closest('.x'); if (x) nav.fechar(+x.parentNode.dataset.id); };
$('abas').onauxclick = (e) => { const a = e.target.closest('.aba'); if (a && e.button === 1) nav.fechar(+a.dataset.id); };
$('abas').oncontextmenu = (e) => { const a = e.target.closest('.aba'); if (a) nav.menuAba(+a.dataset.id); };
let arrasta = null;
$('abas').ondragstart = (e) => { arrasta = e.target.closest('.aba'); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => arrasta?.classList.add('arrasta')); };
$('abas').ondragover = (e) => {
  if (!arrasta) return; e.preventDefault();
  const a = e.target.closest('.aba'); if (!a || a === arrasta) return;
  const r = a.getBoundingClientRect(); a.parentNode.insertBefore(arrasta, e.clientX > r.left + r.width / 2 ? a.nextSibling : a);
};
$('abas').ondragend = () => { if (!arrasta) return; arrasta.classList.remove('arrasta'); nav.mover(+arrasta.dataset.id, [...$('abas').children].indexOf(arrasta)); arrasta = null; };
$('mais').onclick = () => nav.nova();

/* ---------- endereço */
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
function pintaEndereco(s) {
  const i = $('endereco');
  const local = s.url.startsWith('euforia:');
  // Com o cursor no endereço, só troca o que o próprio Cronos pôs ali: nunca o que a pessoa já começou a digitar.
  if (document.activeElement !== i || i.value === i._posto) i.value = i._posto = local ? '' : s.url;
  const h = local ? '' : host(s.url), resto = h ? s.url.slice(s.url.indexOf(h) + h.length).replace(/^\/$/, '') : '';
  $('bonito').replaceChildren(...(h ? [Object.assign(document.createElement('b'), { textContent: h }), resto] : []));
  $('iCad').toggleAttribute('hidden', !s.url.startsWith('https:')); $('iLupa').toggleAttribute('hidden', s.url.startsWith('https:'));
  const conta = s.abas.find((a) => a.ativa)?.conta; $('conta').hidden = !conta; $('conta').textContent = conta || ''; $('conta').title = `Aba logada em ${conta}`;
  $('alerta').hidden = !s.alerta; $('alerta').textContent = `Este não é o canal ${s.alerta}. Troque de conta no avatar do Studio.`;
  $('zoom').hidden = s.zoom === 100; $('zoom').textContent = s.zoom + '%';
}
$('endereco').onkeydown = (e) => {
  if (e.key === 'Enter' && e.target.value.trim()) { nav.ir(e.target.value); e.target.blur(); }
  if (e.key === 'Escape') { e.target.value = est.url || ''; e.target.blur(); }
};
$('endereco').onfocus = (e) => setTimeout(() => e.target.select(), 0);
$('endereco').onblur = () => { $('endereco').value = (est.url || '').startsWith('euforia:') ? '' : est.url || ''; };
nav.aoFocarEndereco(() => { $('endereco').focus(); $('endereco').select(); });
$('zoom').onclick = (e) => { e.preventDefault(); nav.zoom(0); };

/* ---------- atalhos */
$('atalhos').innerHTML = ATALHOS.map(([i, n, , u]) => `<button class="at" data-u="${u}">${icone(i)}${n.replace('Google ', '')}</button>`).join('');
$('atalhos').onclick = (e) => { const b = e.target.closest('.at'); if (b) nav.atalho(b.dataset.u); };
function pintaAtalhos(s) {
  const h = host(s.url), erros = /#erros/.test(s.url);
  for (const b of $('atalhos').children) b.classList.toggle('on', b.dataset.u === s.url || !!h && host(b.dataset.u) === h && (h !== 'grupoeuforia.com.br' || (/\/equipe/.test(s.url) && /#erros/.test(b.dataset.u) === erros)));
}

/* ---------- botões */
$('voltar').onclick = () => nav.voltar(); $('avancar').onclick = () => nav.avancar(); $('casa').onclick = () => nav.ir('euforia://inicio');
$('recarregar').onclick = () => (est.carregando ? nav.parar() : nav.recarregar());
$('externo').onclick = () => { if (est.url) nav.externo(est.url); };
$('nova').onclick = () => nav.atualizar();
$('mensagens').onclick = () => nav.painel(); $('fecharPainel').onclick = () => nav.painel(false);

nav.aoEstado((s) => {
  est = s;
  if (!arrasta) pintaAbas(s);
  pintaEndereco(s); pintaAtalhos(s);
  $('voltar').disabled = !s.voltar; $('avancar').disabled = !s.avancar; $('externo').disabled = !/^http/.test(s.url);
  $('iRec').toggleAttribute('hidden', s.carregando); $('iPara').toggleAttribute('hidden', !s.carregando); $('recarregar').title = s.carregando ? 'Parar' : 'Recarregar (F5)';
  $('mensagens').classList.toggle('on', s.painelAberto); $('painel').hidden = !s.painelAberto;
  $('ini').textContent = (s.pessoa || 'E').trim()[0].toUpperCase(); $('ini').title = `${s.pessoa} · Cronos ${s.versao}`;
  $('mais').hidden = !s.configurado;
  const nv = $('nova'); nv.hidden = !s.nova || !s.configurado;
  if (s.nova) { nv.disabled = !!s.nova.reinstalar; nv.textContent = s.nova.reinstalar ? `Versão ${s.nova.versao}: precisa do instalador novo` : 'Atualizar o Cronos'; nv.title = `Versão ${s.nova.versao}. ${s.nova.novidades}${s.nova.reinstalar ? '' : ' Ele fecha, abre de novo e volta com as suas abas.'}`; }
  if ($('boas').hidden === !s.configurado) { $('boas').hidden = s.configurado; if (!s.configurado) $('quem').focus(); }
});

/* ---------- mensagens */
nav.aoAvisos(({ avisos, ligado }) => {
  const n = avisos.filter((a) => !a.lido).length;
  $('badge').hidden = !n; $('badge').textContent = n;
  $('lista').innerHTML = avisos.map((a) => `<article class="m${a.lido ? '' : ' novo'}"><div class="top">${a.urgente ? '<span class="tag urg">Urgente</span>' : ''}${a.cliente ? `<span class="tag">${esc(a.cliente)}</span>` : ''}<span>${esc(a.de || 'Diretoria')}</span><time>${quando(a.criado)}</time></div>
    <h3>${esc(a.titulo)}</h3><p>${esc(a.texto)}</p>${a.lido && !a.link ? '' : `<div class="acoes">${a.lido ? '' : `<button class="b1" data-lido="${esc(a.id)}">Entendi</button>`}${a.link ? `<button class="b2" data-abrir="${esc(a.id)}">Abrir</button>` : ''}</div>`}</article>`).join('')
    || '<div class="vazio">Nenhuma mensagem da diretoria por enquanto. Quando chegar uma, ela aparece grande na tela e fica guardada aqui.</div>';
  $('liga').classList.toggle('fora', !ligado);
  $('liga').lastChild.textContent = ligado ? 'Ligado à diretoria' : 'O Google Drive não está aberto neste PC. Abra o Drive para receber as mensagens.';
});
$('lista').onclick = (e) => { const l = e.target.closest('[data-lido]'), o = e.target.closest('[data-abrir]'); if (l) nav.lido(l.dataset.lido); if (o) nav.abrirAviso(o.dataset.abrir); };

/* ---------- busca na página */
let buscando = '';
const busca = (frente) => { const t = $('achaTxt').value; if (!t) { $('achaN').textContent = ''; buscando = ''; return nav.achar(''); } nav.achar(t, { frente, segue: t === buscando }); buscando = t; };
function fechaAcha() { if ($('acha').hidden) return; $('acha').hidden = true; buscando = ''; $('achaN').textContent = ''; nav.acharFim(); }
nav.aoAchar(() => { $('acha').hidden = false; $('achaTxt').focus(); $('achaTxt').select(); });
nav.aoAchado((r) => { if (!r) { $('acha').hidden = true; buscando = ''; $('achaN').textContent = ''; } else $('achaN').textContent = r.de ? `${r.n} de ${r.de}` : 'nada'; });
$('achaTxt').oninput = () => busca(true);
$('achaTxt').onkeydown = (e) => { if (e.key === 'Enter') busca(!e.shiftKey); if (e.key === 'Escape') fechaAcha(); };
$('achaProx').onclick = () => busca(true); $('achaAnt').onclick = () => busca(false); $('achaX').onclick = fechaAcha;

/* ---------- downloads */
let tBaixa = null;
nav.aoBaixar((d) => {
  clearTimeout(tBaixa);
  const b = $('baixa'); b.hidden = false; b.dataset.id = d.id; b.title = d.estado === 'pronto' ? 'Mostrar na pasta' : d.nome;
  $('bNome').textContent = d.nome; $('bEst').textContent = { baixando: d.pct ? d.pct + '%' : 'baixando', pronto: 'Abrir pasta', falhou: 'não baixou' }[d.estado];
  $('bPct').style.width = d.estado === 'baixando' ? d.pct + '%' : '0';
  if (d.estado !== 'baixando') tBaixa = setTimeout(() => { b.hidden = true; }, 20000);
});
$('baixa').onclick = () => { nav.baixado(+$('baixa').dataset.id); };

/* ---------- primeira abertura */
$('quem').oninput = (e) => { $('aceito').disabled = e.target.value.trim().length < 2; };
$('fBoas').onsubmit = (e) => { e.preventDefault(); const q = $('quem').value.trim(); if (q.length >= 2) nav.configurar(q); };

nav.estado();
