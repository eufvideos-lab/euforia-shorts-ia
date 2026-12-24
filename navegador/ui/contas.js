// Tela de contas: entrar uma vez em cada uma e abrir o Studio de cada canal pela conta certa.
const $ = (i) => document.getElementById(i);
const IC = { google: 'yt', tiktok: 'tt', instagram: 'ig', linkedin: 'li' };
const sem = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let contas = [];
function pinta() {
  const total = contas.reduce((n, c) => n + 1 + c.canais.length, 0), q = $('q').hidden ? '' : sem($('q').value.trim());
  $('q').hidden = total < 6 && !q;
  $('l').innerHTML = contas.map((c) => {
    const da = sem(c.nome).includes(q), ks = c.canais.filter((k) => !q || da || sem(k.nome).includes(q));
    if (q && !da && !ks.length) return '';
    return `<section class="c${c.logada ? ' on' : ''}" data-id="${c.id}"><header>${icone(IC[c.servico])}<div><input class="nome" value="${esc(c.nome)}" maxlength="60" aria-label="Nome da conta"><small><i></i>${c.logada ? 'Conectada' : 'Falta entrar'}</small></div>
      <button class="sai">${c.logada ? 'Sair da conta' : 'Tirar'}</button><button class="${c.logada ? 'b2' : 'b1'} abre">${c.logada ? 'Abrir' : 'Entrar'}</button></header>
      ${ks.length ? `<div class="k">${ks.map((k) => `<div data-k="${esc(k.id)}"><button class="ir" title="Abrir o YouTube Studio de ${esc(k.nome)}">${esc(k.nome)}</button><button class="x" title="Tirar da lista" aria-label="Tirar da lista"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`).join('')}</div>` : c.servico === 'google' && c.logada ? '<div class="dica">Abra um canal no YouTube Studio por esta conta e ele entra na lista sozinho.</div>' : ''}</section>`;
  }).join('') || `<div class="vazio">${q ? 'Nada com esse nome.' : 'Nenhuma conta ainda. Comece pela conta do Google que tem acesso aos canais.'}</div>`;
}
async function ler() { if (document.activeElement?.classList.contains('nome')) return; contas = await inicio.contas(); pinta(); }
$('q').oninput = pinta;
$('f').onsubmit = (e) => { e.preventDefault(); const n = $('n').value.trim(); if (n.length < 2) return $('n').focus(); $('n').value = ''; inicio.contaCriar(n, $('s').value); };
$('l').onclick = (e) => {
  const c = e.target.closest('.c'), k = e.target.closest('[data-k]'); if (!c) return;
  if (e.target.closest('.x')) inicio.contaEsquecer(c.dataset.id, k.dataset.k);
  else if (k) inicio.contaAbrir(c.dataset.id, k.dataset.k);
  else if (e.target.closest('.abre')) inicio.contaAbrir(c.dataset.id);
  else if (e.target.closest('.sai')) inicio.contaRemover(c.dataset.id);
};
$('l').addEventListener('change', (e) => { if (e.target.classList.contains('nome')) { inicio.contaRenomear(e.target.closest('.c').dataset.id, e.target.value); e.target.blur(); ler(); } });
$('l').onkeydown = (e) => { if (e.key === 'Enter' && e.target.classList.contains('nome')) e.target.blur(); };
inicio.aoContas(ler); ler();
