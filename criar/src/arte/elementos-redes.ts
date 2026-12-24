// Ícones das redes sociais em quatro formatos. A cor nasce a oficial e pode ser trocada como em qualquer elemento.
import { ElementoBanco, L, W, B, P } from './elementos-base';
import { REDES } from './redes-dados';

const simbolo = (d: string, cor: string, lado: number) => {
  const m = (200 - lado) / 2;
  return `<g transform="translate(${m} ${m}) scale(${(lado / 24).toFixed(3)})"><path d="${d}" fill="${cor}"/></g>`;
};
const escura = (c: string) => c === '#000000' || c === '#181717' || c === '#36465D';
const S = 'Redes sociais';

const formato = (pre: string, nome: string, faz: (r: (typeof REDES)[number]) => [string, string, string]): ElementoBanco[] =>
  REDES.map((r) => {
    const [svg, c, c2] = faz(r);
    return { id: `${pre}-${r[0]}`, nome: r[1] + nome, cat: S, w: 200, h: 200, c, c2, svg };
  });

export const REDES_SOCIAIS: ElementoBanco[] = [
  ...formato('rd-app', ' (app)', ([, , cor, s, d]) => [`<rect x="4" y="4" width="192" height="192" rx="46" fill="{c}"/>` + simbolo(d, '{c2}', 116), cor, s]),
  ...formato('rd-bola', ' (no círculo)', ([, , cor, s, d]) => [`<circle cx="100" cy="100" r="96" fill="{c}"/>` + simbolo(d, '{c2}', 104), cor, s]),
  ...formato('rd-so', ' (só o símbolo)', ([, , cor, , d]) => [simbolo(d, '{c}', 184), escura(cor) ? W : cor, L]),
  ...formato('rd-aro', ' (contorno)', ([, , , , d]) => [`<circle cx="100" cy="100" r="92" fill="none" stroke="{c}" stroke-width="8"/>` + simbolo(d, '{c2}', 100), W, W]),
];

const linha = (ids: string[], fundo: (x: number) => string, cor: string, lado: number) =>
  ids.map((id, i) => {
    const r = REDES.find((k) => k[0] === id)!, x = 20 + i * 200;
    return fundo(x) + `<g transform="translate(${x + (160 - lado) / 2} ${20 + (160 - lado) / 2}) scale(${(lado / 24).toFixed(3)})"><path d="${r[4]}" fill="${cor}"/></g>`;
  }).join('');
const kit = (id: string, nome: string, ids: string[]): ElementoBanco[] => [
  { id: 'rdk-' + id, nome: `Barra: ${nome} (círculos)`, cat: S, w: ids.length * 200, h: 200, c: L, c2: W, svg: linha(ids, (x) => `<circle cx="${x + 80}" cy="100" r="80" fill="{c}"/>`, '{c2}', 86) },
  { id: 'rdl-' + id, nome: `Barra: ${nome} (só símbolos)`, cat: S, w: ids.length * 200, h: 200, c: B, c2: P, svg: linha(ids, () => '', '{c}', 130) },
];
export const BARRAS_REDES: ElementoBanco[] = [
  ...kit('yt-ig', 'YouTube e Instagram', ['youtube', 'instagram']),
  ...kit('yt-ig-tt', 'YouTube, Instagram e TikTok', ['youtube', 'instagram', 'tiktok']),
  ...kit('cinco', 'YouTube, Instagram, TikTok, Facebook e WhatsApp', ['youtube', 'instagram', 'tiktok', 'facebook', 'whatsapp']),
];
