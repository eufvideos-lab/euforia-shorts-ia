// Aviso grande da diretoria: toma a tela até a pessoa clicar em "Entendi".
const $ = (i) => document.getElementById(i);
let av = {};
function toca() {
  try {
    const c = new AudioContext();
    for (const [f, t] of [[880, 0], [1175, 0.18], [880, 0.36]]) {
      const o = c.createOscillator(), g = c.createGain(), i = c.currentTime + t;
      o.frequency.value = f; g.gain.setValueAtTime(0.0001, i); g.gain.exponentialRampToValueAtTime(0.25, i + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, i + 0.16);
      o.connect(g).connect(c.destination); o.start(i); o.stop(i + 0.2);
    }
    setTimeout(() => c.close(), 1000);
  } catch {}
}
nav.aoAviso((a) => {
  const novo = a.id !== av.id; av = a;
  $('titulo').textContent = a.titulo || 'Aviso'; $('titulo').classList.toggle('longo', (a.titulo || '').length > 44);
  $('texto').textContent = a.texto || ''; $('de').textContent = `${a.de || 'Diretoria'}, ${quando(a.criado)}`;
  $('tags').innerHTML = (a.urgente ? '<span class="tag urg">Urgente</span>' : '') + (a.cliente ? `<span class="tag">${esc(a.cliente)}</span>` : '');
  $('tags').hidden = !a.urgente && !a.cliente;
  $('abrir').hidden = !a.link;
  $('resto').textContent = a.restam ? (a.restam === 1 ? 'Tem mais 1 aviso depois deste' : `Tem mais ${a.restam} avisos depois deste`) : '';
  if (novo) { $('m').classList.remove('entra'); void $('m').offsetWidth; $('m').classList.add('entra'); toca(); }
  $('ok').disabled = false; $('ok').focus({ focusVisible: false });
});
$('ok').onclick = () => { $('ok').disabled = true; nav.lido(av.id); };
$('abrir').onclick = () => nav.abrirAviso(av.id);
