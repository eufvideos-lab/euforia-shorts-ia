// Contas para mexer em vários elementos de uma vez: caixa em volta, escala, alinhar, distribuir e grupos.
import { novoId } from '../armazem';
import { clonar, Elemento } from './modelo';
import { alturaTexto } from './render';

export type Caixa = { x: number; y: number; w: number; h: number };

// caixa reta em volta do elemento, já contando o giro
export function caixaDoEl(e: Elemento): Caixa {
  if (!e.rot) return { x: e.x, y: e.y, w: e.w, h: e.h };
  const a = (e.rot * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const w = e.w * c + e.h * s, h = e.w * s + e.h * c;
  return { x: e.x + (e.w - w) / 2, y: e.y + (e.h - h) / 2, w, h };
}

export function caixaDe(els: Elemento[]): Caixa {
  const cs = els.map(caixaDoEl);
  const x = Math.min(...cs.map((c) => c.x)), y = Math.min(...cs.map((c) => c.y));
  return { x, y, w: Math.max(...cs.map((c) => c.x + c.w)) - x, h: Math.max(...cs.map((c) => c.y + c.h)) - y };
}

// aumenta ou diminui o elemento inteiro (letra, contorno, tarja, canto, borda) em volta de um ponto e soma um deslocamento
export function escalarEl<T extends Elemento>(e: T, s: number, px: number, py: number, dx = 0, dy = 0): T {
  const n: any = { ...e, x: px + (e.x - px) * s + dx, y: py + (e.y - py) * s + dy, w: e.w * s, h: e.h * s };
  if (n.sombra) n.sombra = { ...n.sombra, blur: n.sombra.blur * s, x: n.sombra.x * s, y: n.sombra.y * s };
  if (n.borda) n.borda = { ...n.borda, largura: n.borda.largura * s };
  if (n.raio && n.raio < 9999) n.raio *= s;
  if (n.tipo === 'texto') {
    n.tamanho *= s;
    n.espacamento *= s;
    if (n.contorno) n.contorno = { ...n.contorno, largura: n.contorno.largura * s };
    if (n.fundo) n.fundo = { ...n.fundo, pad: n.fundo.pad * s, raio: n.fundo.raio * s };
    if (n.caixa) n.caixa = { tamMax: n.caixa.tamMax * s, hMax: n.caixa.hMax * s };
    n.h = alturaTexto(n);
  }
  return n;
}

// clicar em uma peça do grupo pega o grupo todo
export function comGrupo(els: Elemento[], ids: string[]): string[] {
  const grupos = new Set(els.filter((e) => ids.includes(e.id) && e.grupo).map((e) => e.grupo));
  return els.filter((e) => ids.includes(e.id) || (e.grupo && grupos.has(e.grupo))).map((e) => e.id);
}

// cópias com id novo; os grupos continuam separados dos originais
export function copiar(els: Elemento[], dx = 0, dy = 0): Elemento[] {
  const g = new Map<string, string>();
  return els.map((e) => {
    if (e.grupo && !g.has(e.grupo)) g.set(e.grupo, novoId('g'));
    return { ...clonar(e), id: novoId('e'), x: e.x + dx, y: e.y + dy, ...(e.grupo ? { grupo: g.get(e.grupo) } : {}) };
  });
}

// peças do mesmo grupo se movem como um bloco só ao alinhar e distribuir
function blocosDe(els: Elemento[]): Elemento[][] {
  const m = new Map<string, Elemento[]>();
  for (const e of els) {
    const k = e.grupo || e.id;
    m.set(k, [...(m.get(k) || []), e]);
  }
  return [...m.values()];
}

export type Lado = 'esq' | 'cx' | 'dir' | 'topo' | 'cy' | 'base';

// devolve o deslocamento de cada elemento
export function alinhar(els: Elemento[], lado: Lado, area: Caixa): Map<string, [number, number]> {
  const o = new Map<string, [number, number]>();
  for (const b of blocosDe(els)) {
    const c = caixaDe(b);
    let dx = 0, dy = 0;
    if (lado === 'esq') dx = area.x - c.x;
    if (lado === 'cx') dx = area.x + (area.w - c.w) / 2 - c.x;
    if (lado === 'dir') dx = area.x + area.w - c.w - c.x;
    if (lado === 'topo') dy = area.y - c.y;
    if (lado === 'cy') dy = area.y + (area.h - c.h) / 2 - c.y;
    if (lado === 'base') dy = area.y + area.h - c.h - c.y;
    for (const e of b) o.set(e.id, [dx, dy]);
  }
  return o;
}

export const quantosBlocos = (els: Elemento[]) => blocosDe(els).length;

// deixa o mesmo espaço entre as peças
export function distribuir(els: Elemento[], eixo: 'x' | 'y'): Map<string, [number, number]> {
  const t = eixo === 'x' ? 'w' : 'h';
  const bs = blocosDe(els).map((b) => ({ b, c: caixaDe(b) })).sort((p, q) => p.c[eixo] + p.c[t] / 2 - q.c[eixo] - q.c[t] / 2);
  const o = new Map<string, [number, number]>();
  if (bs.length < 3) return o;
  const fim = Math.max(...bs.map((k) => k.c[eixo] + k.c[t]));
  const vao = (fim - bs[0].c[eixo] - bs.reduce((s, k) => s + k.c[t], 0)) / (bs.length - 1);
  let pos = bs[0].c[eixo];
  for (const { b, c } of bs) {
    const d = pos - c[eixo];
    for (const e of b) o.set(e.id, eixo === 'x' ? [d, 0] : [0, d]);
    pos += c[t] + vao;
  }
  return o;
}
