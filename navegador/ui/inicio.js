// Página de início do Euforia Cronos.
const $ = (i) => document.getElementById(i);
$('grade').innerHTML = ATALHOS.map(([i, n, s, u]) => `<button class="t" data-u="${u}">${icone(i)}<b>${n}</b><span>${s}</span></button>`).join('');
$('grade').onclick = (e) => { const b = e.target.closest('.t'); if (b) inicio.atalho(b.dataset.u); };
$('q').onkeydown = (e) => { if (e.key === 'Enter' && e.target.value.trim()) inicio.ir(e.target.value); };
async function pinta() {
  const d = new Date(), h = d.getHours(), x = await inicio.dados();
  const dia = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); $('dia').textContent = dia[0].toUpperCase() + dia.slice(1);
  const nome = (x.pessoa || '').split(' ')[0];
  $('ola').textContent = `${h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}${nome ? ', ' + nome : ''}`;
  $('qtd').hidden = !x.naoLidos.length; $('qtd').textContent = x.naoLidos.length;
  $('msgs').innerHTML = x.naoLidos.map((a) => `<article class="m"><div class="top">${a.urgente ? '<span class="tag urg">Urgente</span>' : ''}${a.cliente ? `<span class="tag">${esc(a.cliente)}</span>` : ''}<time>${quando(a.criado)}</time></div>
    <h3>${esc(a.titulo)}</h3><p>${esc(a.texto)}</p><div><button class="b1" data-lido="${esc(a.id)}">Entendi</button>${a.link ? `<button class="b2" data-abrir="${esc(a.id)}">Abrir</button>` : ''}</div></article>`).join('')
    || `<p class="ok">${x.ligado ? 'Nada novo por aqui.' : 'O Google Drive não está aberto neste PC. Abra o Drive para receber as mensagens.'}</p>`;
}
$('msgs').onclick = (e) => { const l = e.target.closest('[data-lido]'), o = e.target.closest('[data-abrir]'); if (l) inicio.lido(l.dataset.lido); if (o) inicio.abrirAviso(o.dataset.abrir); };
inicio.aoMudar(pinta); pinta(); setInterval(pinta, 10 * 60000);
