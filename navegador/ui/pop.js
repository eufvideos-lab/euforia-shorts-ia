// Pilha de pop-ups: até 3, cada um some em 7 s (o tempo para enquanto o mouse está em cima).
const l = document.getElementById('l'), FICA = 7000;
const el = (t, c, x) => Object.assign(document.createElement(t), { className: c || '', textContent: x || '' });
const mede = () => nav.popAltura(l.childElementCount ? l.offsetHeight : 0);
function tira(n) { clearInterval(n._t); n.remove(); mede(); }
nav.aoPop((d) => {
  for (const n of [...l.children]) if (n._k === d.chave) tira(n);
  while (l.childElementCount >= 3) tira(l.firstChild);
  const n = el('div', 'p'), letra = () => el('div', 'f', (d.titulo || d.site).trim()[0].toUpperCase());
  let foto = letra();
  if (d.icone) { foto = Object.assign(new Image(), { className: 'f', src: d.icone, alt: '' }); foto.onerror = () => foto.replaceWith(letra()); }
  const x = el('button'); x.title = 'Fechar'; x.setAttribute('aria-label', 'Fechar'); x.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  n.append(foto, el('small', '', d.site), el('b', '', d.titulo), el('span', 't', d.texto), x);
  n._k = d.chave; let resta = FICA;
  n._t = setInterval(() => { if (!n.matches(':hover') && (resta -= 250) <= 0) tira(n); }, 250);
  x.onclick = (e) => { e.stopPropagation(); tira(n); };
  n.onclick = () => { nav.popAbrir(d.chave); tira(n); };
  l.append(n); mede();
});
nav.aoPopTirar((k) => { for (const n of [...l.children]) if (n._k === k) tira(n); });
