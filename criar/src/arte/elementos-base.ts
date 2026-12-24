// Peças comuns do banco de elementos: tipo, cores e ajudantes de desenho.
import { GLIFOS } from './letras';

// Cada elemento é um SVG com {c} (cor principal) e {c2} (cor de apoio), trocáveis no editor.
// `cheio`: entra cobrindo a página inteira (texturas cortam o que sobra; molduras e sombras esticam).
export type ElementoBanco = { id: string; nome: string; cat: string; w: number; h: number; c: string; c2: string; svg: string; cheio?: 'cobrir' | 'esticar' };

export const L = '#FF6518', P = '#050505', B = '#F2EFEA', W = '#FFFFFF', A = '#FAC800', VERDE = '#22B35E', VERMELHO = '#E5322D';

// traço "feito à mão": linha grossa, ponta redonda
export const mao = (d: string, larg = 10, cor = '{c}') => `<path d="${d}" fill="none" stroke="${cor}" stroke-width="${larg}" stroke-linecap="round" stroke-linejoin="round"/>`;

// texto em curvas: o desenho não depende de fonte instalada
export function larguraTexto(t: string, tam: number, esp = 0) {
  return [...t].reduce((s, ch) => s + (GLIFOS[ch][0] * tam) / 100 + esp, -esp);
}
export function letras(t: string, cx: number, base: number, tam: number, cor = '{c2}', esp = 0, extra = '') {
  let x = cx - larguraTexto(t, tam, esp) / 2;
  const k = tam / 100;
  const g = [...t].map((ch) => {
    const [a, d] = GLIFOS[ch];
    const s = d ? `<path transform="translate(${x.toFixed(1)} ${base}) scale(${k})" d="${d}"/>` : '';
    x += a * k + esp;
    return s;
  });
  return `<g fill="${cor}" ${extra}>${g.join('')}</g>`;
}
// texto em volta de um círculo (selos)
export function letrasNoArco(t: string, cx: number, cy: number, r: number, tam: number, cor = '{c2}') {
  const total = larguraTexto(t, tam);
  const k = tam / 100;
  let x = 0;
  const g = [...t].map((ch) => {
    const [a, d] = GLIFOS[ch];
    const ang = ((x + (a * k) / 2) / total) * 360;
    x += a * k;
    return d ? `<path transform="rotate(${ang.toFixed(2)} ${cx} ${cy}) translate(${(cx - (a * k) / 2).toFixed(1)} ${cy - r}) scale(${k})" d="${d}"/>` : '';
  });
  return `<g fill="${cor}">${g.join('')}</g>`;
}

// sorteio fixo: o mesmo elemento sai sempre igual
export function sorteio(semente: number) {
  let s = semente;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

export const sombra = (id = 's', dy = 6, blur = 8, op = 0.35) => `<filter id="${id}" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="${dy}" stdDeviation="${blur}" flood-color="#000" flood-opacity="${op}"/></filter>`;
export const brilho = (id = 'n', d = 10) => `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${d}"/></filter>`;

export function estrela(cx: number, cy: number, r1: number, r2: number, n: number, giro = -90) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1, a = ((i * 180) / n + giro) * (Math.PI / 180);
    d += (i ? 'L' : 'M') + (cx + r * Math.cos(a)).toFixed(1) + ' ' + (cy + r * Math.sin(a)).toFixed(1) + ' ';
  }
  return d + 'Z';
}

// contorno de papel rasgado; `lados` = quais bordas são rasgadas (c cima, d direita, b baixo, e esquerda)
export function papel(x: number, y: number, w: number, h: number, lados: string, semente: number, forca = 9) {
  const r = sorteio(semente), p: [number, number][] = [];
  const passo = 13;
  let onda = 0;
  const des = () => { onda = onda * 0.7 + (r() - 0.5) * forca; return onda + (r() - 0.5) * forca * 0.6; };
  const linha = (n: number, f: (t: number, v: number) => [number, number], rasga: boolean) => {
    onda = 0;
    if (!rasga) { p.push(f(0, 0)); return; }
    for (let i = 0; i < n; i++) p.push(f(i / n, i ? des() : 0));
  };
  linha(Math.round(w / passo), (t, v) => [x + w * t, y + v], lados.includes('c'));
  linha(Math.round(h / passo), (t, v) => [x + w + v, y + h * t], lados.includes('d'));
  linha(Math.round(w / passo), (t, v) => [x + w - w * t, y + h + v], lados.includes('b'));
  linha(Math.round(h / passo), (t, v) => [x + v, y + h - h * t], lados.includes('e'));
  return 'M' + p.map(([a, b]) => a.toFixed(1) + ' ' + b.toFixed(1)).join(' L') + ' Z';
}
