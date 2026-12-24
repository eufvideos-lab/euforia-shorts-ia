// Cor lisa ou degradê nos elementos do banco. O degradê é guardado como texto: "deg:ângulo:#cor1:#cor2[:#cor3…]".
export type Degrade = { ang: number; cores: string[] };

export const ehDegrade = (v?: string | null): v is string => !!v && v.startsWith('deg:');
export const fazerDegrade = (ang: number, cores: string[]) => `deg:${ang}:${cores.join(':')}`;
export function lerDegrade(v: string): Degrade {
  const [, ang, ...cores] = v.split(':');
  return { ang: Number(ang) || 0, cores: cores.length > 1 ? cores : [cores[0] || '#000000', cores[0] || '#000000'] };
}
export const corLisa = (v: string) => (ehDegrade(v) ? lerDegrade(v).cores[0] : v);
export function cssDaCor(v: string) {
  if (!ehDegrade(v)) return v;
  const g = lerDegrade(v);
  return `linear-gradient(${g.ang}deg, ${g.cores.join(', ')})`;
}

type M = [number, number, number, number, number, number];
const vezes = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
function inversa([a, b, c, d, e, f]: M): M {
  const k = a * d - b * c || 1e-9;
  return [d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k];
}
function lerTransform(t: string): M {
  let m: M = [1, 0, 0, 1, 0, 0];
  for (const [, nome, args] of t.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const n = args.trim().split(/[\s,]+/).map(Number);
    const g = ((n[0] || 0) * Math.PI) / 180;
    if (nome === 'translate') m = vezes(m, [1, 0, 0, 1, n[0], n[1] || 0]);
    else if (nome === 'scale') m = vezes(m, [n[0], 0, 0, n[1] ?? n[0], 0, 0]);
    else if (nome === 'matrix') m = vezes(m, n as M);
    else if (nome === 'skewX') m = vezes(m, [1, 0, Math.tan(g), 1, 0, 0]);
    else if (nome === 'skewY') m = vezes(m, [1, Math.tan(g), 0, 1, 0, 0]);
    else if (nome === 'rotate') m = vezes(vezes(vezes(m, [1, 0, 0, 1, n[1] || 0, n[2] || 0]), [Math.cos(g), Math.sin(g), -Math.sin(g), Math.cos(g), 0, 0]), [1, 0, 0, 1, -(n[1] || 0), -(n[2] || 0)]);
  }
  return m;
}

function corEm(cores: string[], t: number) {
  const p = Math.min(Math.max(t, 0), 1) * (cores.length - 1), i = Math.min(Math.floor(p), cores.length - 2), k = p - i;
  const rgb = (h: string) => [1, 3, 5].map((j) => parseInt(h.slice(j, j + 2), 16) || 0);
  const a = rgb(cores[i]), b = rgb(cores[i + 1]);
  return '#' + a.map((x, j) => Math.round(x + (b[j] - x) * k).toString(16).padStart(2, '0')).join('');
}

const FORMAS = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line']);

// Pinta o desenho: {c} e {c2} viram a cor lisa ou um degradê que atravessa o elemento inteiro, mesmo em peças giradas ou ampliadas.
export function pintar(corpo: string, w: number, h: number, c: string, c2: string) {
  const lisas = !ehDegrade(c) && !ehDegrade(c2);
  const abre = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 2}" height="${h * 2}">`;
  if (lisas) return abre + corpo.replace(/\{c\}/g, c).replace(/\{c2\}/g, c2) + '</svg>';

  const marcas: [string, string][] = [['#01fe02', c], ['#02fe01', c2]];
  const doc = new DOMParser().parseFromString(abre + corpo.replace(/\{c\}/g, marcas[0][0]).replace(/\{c2\}/g, marcas[1][0]) + '</svg>', 'image/svg+xml');
  const raiz = doc.documentElement;
  if (doc.querySelector('parsererror')) return abre + corpo.replace(/\{c\}/g, corLisa(c)).replace(/\{c2\}/g, corLisa(c2)) + '</svg>';
  const ns = 'http://www.w3.org/2000/svg';
  const defs = doc.createElementNS(ns, 'defs');
  const feitos = new Map<string, string>();
  const tinta = (qual: number, m: M) => {
    const v = marcas[qual][1];
    if (!ehDegrade(v)) return v;
    const inv = inversa(m).map((x) => +x.toFixed(5)).join(' ');
    const k = qual + inv;
    let id = feitos.get(k);
    if (!id) {
      feitos.set(k, (id = 'dgr' + feitos.size));
      const { ang, cores } = lerDegrade(v);
      const a = (ang * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), r = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
      const g = doc.createElementNS(ns, 'linearGradient');
      const at: Record<string, any> = { id, gradientUnits: 'userSpaceOnUse', x1: w / 2 - dx * r, y1: h / 2 - dy * r, x2: w / 2 + dx * r, y2: h / 2 + dy * r, gradientTransform: `matrix(${inv})` };
      for (const n in at) g.setAttribute(n, String(at[n]));
      cores.forEach((cor, i) => {
        const s = doc.createElementNS(ns, 'stop');
        s.setAttribute('offset', String(i / (cores.length - 1)));
        s.setAttribute('stop-color', cor);
        g.appendChild(s);
      });
      defs.appendChild(g);
    }
    return `url(#${id})`;
  };
  const andar = (el: Element, m: M, fill: string, stroke: string, solto: boolean) => {
    const t = el.getAttribute('transform');
    if (t) m = vezes(m, lerTransform(t));
    const nome = el.localName;
    solto = solto || nome === 'pattern' || nome === 'mask' || nome === 'clipPath';
    fill = el.getAttribute('fill') || fill;
    stroke = el.getAttribute('stroke') || stroke;
    for (const at of ['fill', 'stroke'] as const) {
      const v = at === 'fill' ? fill : stroke, q = marcas.findIndex((x) => x[0] === v);
      if (q < 0) continue;
      if (solto) el.setAttribute(at, corLisa(marcas[q][1]));
      else if (FORMAS.has(nome)) el.setAttribute(at, tinta(q, m));
    }
    for (const at of ['stop-color', 'flood-color', 'color']) {
      const q = marcas.findIndex((x) => x[0] === el.getAttribute(at));
      if (q < 0) continue;
      const v = marcas[q][1];
      // luz e sombra coloridas também passam de uma cor para a outra
      const o = parseFloat(el.getAttribute('offset') || '0');
      el.setAttribute(at, ehDegrade(v) && at === 'stop-color' ? corEm(lerDegrade(v).cores, o) : corLisa(v));
    }
    for (const f of [...el.children]) andar(f, m, fill, stroke, solto);
  };
  andar(raiz, [1, 0, 0, 1, 0, 0], '', '', false);
  raiz.insertBefore(defs, raiz.firstChild);
  return new XMLSerializer().serializeToString(raiz);
}

// Pares de cor (principal + apoio) e degradês prontos, para trocar com um clique.
export const COMBINACOES: [string, string, string][] = [
  ['Euforia', '#FF6518', '#FFFFFF'], ['Euforia escuro', '#050505', '#FF6518'], ['Amarelo e preto', '#FAC800', '#050505'], ['Vermelho e branco', '#E5322D', '#FFFFFF'],
  ['Azul e branco', '#1E6BFF', '#FFFFFF'], ['Verde e branco', '#16A34A', '#FFFFFF'], ['Roxo e branco', '#7C3AED', '#FFFFFF'], ['Rosa e branco', '#EC4899', '#FFFFFF'],
  ['Azul-marinho e dourado', '#14213D', '#E9C46A'], ['Verde-escuro e creme', '#1F4D3A', '#F6EFDD'], ['Vinho e rosé', '#6D1A36', '#F7D9D0'], ['Branco e preto', '#FFFFFF', '#050505'],
];
export const DEGRADES: [string, string][] = [
  ['Laranja Euforia', 'deg:135:#FFA15C:#C2410C'], ['Pôr do sol', 'deg:135:#FFD166:#EF476F'], ['Dourado', 'deg:160:#FFF1B8:#C08A2D:#F6DC8B:#8A5A12'], ['Prata', 'deg:160:#FFFFFF:#8B95A3:#F4F7FA:#4C5563'],
  ['Instagram', 'deg:45:#FEC053:#F2203E:#B729A8:#5342D6'], ['Roxo e rosa', 'deg:135:#7C3AED:#EC4899'], ['Azul elétrico', 'deg:135:#22D3EE:#1E40FF'], ['Verde-limão', 'deg:135:#D9F99D:#16A34A'],
  ['Fogo', 'deg:180:#FACC15:#F97316:#B91C1C'], ['Oceano', 'deg:135:#5EEAD4:#0F4C81'], ['Rosé', 'deg:135:#FAD9CF:#B76E79'], ['Noite', 'deg:180:#4B5563:#050505'],
];
