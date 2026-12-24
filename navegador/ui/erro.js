// Tela para quando um site não abre (sem internet, endereço errado, site fora do ar, página que caiu).
const q = new URLSearchParams(location.search), u = q.get('u') || '', c = q.get('c') || '';
let h = u; try { h = new URL(u).hostname; } catch {}
const semNet = !navigator.onLine || ['-106', '-21'].includes(c);
const [t, x] = semNet ? ['Sem internet', 'Confira o Wi-Fi ou o cabo. A página volta sozinha quando a internet voltar.']
  : c === 'caiu' ? ['Esta página travou e fechou', 'O resto do Cronos continua normal. Se estava enviando um arquivo aqui, confira no site se ele chegou.']
  : c === '-105' ? ['Endereço não encontrado', 'Não existe um site em {h}. Confira se o endereço está escrito certo.']
  : /^-2\d\d$/.test(c) ? ['Conexão não segura', 'O certificado de {h} está com problema, e por segurança o Cronos não abriu. Confira a data e a hora do PC e tente de novo.']
  : ['O site não respondeu', '{h} pode estar fora do ar ou lento. Espere um pouco e tente de novo.'];
document.getElementById('t').textContent = t;
const [a, b] = x.split('{h}'), p = document.getElementById('x'); p.textContent = a;
if (b !== undefined) p.append(Object.assign(document.createElement('b'), { textContent: h }), b);
document.getElementById('c').textContent = c && c !== 'caiu' ? `Código ${c}` : '';
const de = () => inicio.ir(u);
document.getElementById('de').onclick = de; document.getElementById('de').focus({ focusVisible: false });
if (semNet) addEventListener('online', de);
