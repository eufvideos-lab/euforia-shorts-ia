// Confere a arte antes de baixar: as mesmas travas da revisão da Euforia (letra pequena, foto esquecida,
// texto de exemplo, sem chamada para o canal, rede que não usamos, palavrão), para o erro não chegar no cliente.
import type { Arte, Imagem, Pagina, Texto } from './modelo';
import { quebrarLinhas, renderizarPagina, carregarFontesDe } from './render';
import { MODELOS } from './modelos';
import { BLOCOS } from './blocos';
import { palavroesEm } from '../video/transcrever';
import { COR } from '../marca';

export type Achado = { pi: number; id?: string; grave: boolean; texto: string };

const limpa = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9@ ]+/g, ' ').replace(/\s+/g, ' ').trim();

// textos que vêm nos modelos e blocos; chamadas de verdade ("salve este post") podem ficar como estão
const CHAMADA = /arrast|salv|compartilh|sig|coment|link na bio|inscrev|passo|continua/;
let exemplos: Set<string> | null = null;
function textosDeExemplo() {
  if (!exemplos) {
    const cores = { cor: COR.laranja, texto: COR.preto, fundo: COR.offwhite };
    const els = [...MODELOS.flatMap((m) => m.criar().paginas.flatMap((p) => p.elementos)), ...BLOCOS.flatMap((b) => b.montar(cores))];
    exemplos = new Set(els.filter((e) => e.tipo === 'texto').map((e) => limpa((e as Texto).texto)).filter((t) => /[a-z]{3}/.test(t) && !CHAMADA.test(t)));
    for (const t of ['titulo', 'subtitulo', 'texto do corpo curto e direto', 'seu texto aqui', 'frase com tarja', 'legenda de video', 'palavra em destaque', 'frase elegante', 'escrita a mao']) exemplos.add(t);
  }
  return exemplos;
}

const luz = (r: number, g: number, b: number) => {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const rgb = (c: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255] as const;
};

// onde a letra está de verdade dentro da caixa do texto
function tinta(t: Texto) {
  const w = Math.min(t.w, Math.max(...quebrarLinhas(t).map((l) => l.largura)));
  return { x: t.alinhamento === 'left' ? t.x : t.alinhamento === 'right' ? t.x + t.w - w : t.x + (t.w - w) / 2, y: t.y, w, h: t.h };
}

async function pagina(p: Pagina, pi: number, d: Arte, out: Achado[]) {
  const { largura: W, altura: H } = d;
  const thumb = W === 1920 && H === 1080;
  const social = !thumb && W < 2000 && !(W === 1240 && H === 1754) && W / H < 1.2;
  const vivos = p.elementos.filter((e) => !e.oculto && e.opacidade > 0.05);
  const textos = vivos.filter((e): e is Texto => e.tipo === 'texto' && !!e.texto.trim());
  const curto = (t: Texto) => `"${t.texto.replace(/\s+/g, ' ').slice(0, 28)}${t.texto.length > 28 ? '…' : ''}"`;
  let fundo: CanvasRenderingContext2D | null = null;
  const k = 200 / Math.max(W, H);
  if (textos.length) fundo = (await renderizarPagina({ ...p, elementos: p.elementos.filter((e) => e.tipo !== 'texto') }, W, H, k)).getContext('2d');

  for (const t of textos) {
    const b = tinta(t);
    if (textosDeExemplo().has(limpa(t.texto))) out.push({ pi, id: t.id, grave: true, texto: `Texto de exemplo sem trocar: ${curto(t)}` });
    if (/linked\s*in/i.test(t.texto)) out.push({ pi, id: t.id, grave: true, texto: 'Fala em LinkedIn, que não usamos' });
    const feio = palavroesEm(t.texto.split(/\s+/).map((texto) => ({ texto, t0: 0, t1: 0 })));
    if (feio.length) out.push({ pi, id: t.id, grave: true, texto: `Palavrão: "${feio[0].texto}"` });
    if (!t.rot && (b.x < -W * 0.01 || b.y < -H * 0.01 || b.x + b.w > W * 1.01 || b.y + b.h - t.tamanho * 0.3 > H * 1.01)) out.push({ pi, id: t.id, grave: true, texto: `Texto saindo da página: ${curto(t)}` });
    const palavras = t.texto.trim().split(/\s+/).length;
    const tam = Math.round(t.tamanho);
    if (thumb && tam < 90) out.push({ pi, id: t.id, grave: true, texto: `Letra pequena para thumb (${tam}, o mínimo é 90): ${curto(t)}` });
    else if (social && palavras > 4 && t.tamanho * (1080 / W) < 43.5) out.push({ pi, id: t.id, grave: true, texto: `Letra pequena (${tam}, o mínimo é ${Math.round((44 * W) / 1080)}): ${curto(t)}` });
    // letra que some no fundo: só vale sem tarja, contorno ou sombra
    const cor = rgb(t.cor);
    if (fundo && cor && !t.fundo && !t.contorno && !t.sombra && t.opacidade > 0.5) {
      const x = Math.max(0, Math.floor(b.x * k)), y = Math.max(0, Math.floor(b.y * k));
      const w = Math.min(fundo.canvas.width - x, Math.ceil(b.w * k)), h = Math.min(fundo.canvas.height - y, Math.ceil(b.h * k));
      if (w > 0 && h > 0) {
        const px = fundo.getImageData(x, y, w, h).data, l = luz(...cor);
        let ruins = 0;
        for (let i = 0; i < px.length; i += 4) {
          const f = luz(px[i], px[i + 1], px[i + 2]);
          if ((Math.max(l, f) + 0.05) / (Math.min(l, f) + 0.05) < 1.8) ruins++;
        }
        if (ruins > (px.length / 4) * 0.4) out.push({ pi, id: t.id, grave: false, texto: `Pouco contraste com o fundo: ${curto(t)}` });
      }
    }
  }
  for (const e of vivos) {
    if (e.tipo !== 'imagem') continue;
    const im = e as Imagem;
    if (!im.src) out.push({ pi, id: e.id, grave: true, texto: 'Espaço de foto vazio' });
    else if (im.vetor && /linkedin/i.test(im.vetor.id)) out.push({ pi, id: e.id, grave: true, texto: 'Ícone do LinkedIn, que não usamos' });
    else if (!im.vetor && !im.video && !/^data:image\/svg/.test(im.src) && im.corte.w / im.w < 0.6) out.push({ pi, id: e.id, grave: false, texto: 'Foto pequena para este tamanho, pode sair borrada' });
  }
  if (!vivos.length) out.push({ pi, grave: false, texto: 'Página vazia' });
}

export async function conferir(d: Arte): Promise<Achado[]> {
  await carregarFontesDe(d.paginas);
  const out: Achado[] = [];
  for (let i = 0; i < d.paginas.length; i++) await pagina(d.paginas[i], i, d, out);
  const n = d.paginas.length;
  if (n > 2 && d.largura / d.altura < 1.2 && !(d.largura === 1240 && d.altura === 1754)) {
    const fim = d.paginas[n - 1].elementos.filter((e) => e.tipo === 'texto' && !e.oculto).map((e) => (e as Texto).texto).join(' ');
    if (!/canal|youtube|inscrev/i.test(fim)) out.push({ pi: n - 1, grave: true, texto: 'O último card não chama para o canal do cliente no YouTube' });
  }
  return out;
}
