// Monta cada quadro do vídeo (clipe principal + textos/imagens por cima). Usado na prévia e na exportação.
import { desenharElemento, fotoComMascara, comPalavras, contarPalavras } from '../arte/render';
import type { Texto } from '../arte/modelo';
import { ProjetoVideo, Clipe, Midia, Extra, clipeEm, durClipe } from './modelo';

export type Fontes = {
  videos: Map<string, HTMLVideoElement>;
  imagens: Map<string, HTMLImageElement>;
  quadros?: Map<string, CanvasImageSource>; // na exportação: o quadro já decodificado de cada vídeo
};

const borrao = document.createElement('canvas');
const borrao2 = document.createElement('canvas');

function desenharMidia(ctx: CanvasRenderingContext2D, fonte: CanvasImageSource, m: Midia, c: Clipe, W: number, H: number, progresso: number) {
  const sw = m.w || W, sh = m.h || H;
  let z = c.zoom || 1;
  if (c.zoomLento) z *= 1 + 0.1 * progresso;
  if (c.ajuste === 'desfocado') {
    // fundo desfocado: desenha a imagem cobrindo a tela, reduz muito e amplia de novo (rápido, sem filtro de blur)
    const s = Math.max(W / sw, H / sh);
    ctx.drawImage(fonte, (W - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s);
    const bw = Math.max(2, Math.round(W / 24)), bh = Math.max(2, Math.round(H / 24));
    if (borrao.width !== bw || borrao.height !== bh) {
      borrao.width = bw;
      borrao.height = bh;
      borrao2.width = bw * 4;
      borrao2.height = bh * 4;
    }
    const b2 = borrao2.getContext('2d')!;
    b2.imageSmoothingQuality = 'high';
    b2.drawImage(ctx.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height, 0, 0, bw * 4, bh * 4);
    const b = borrao.getContext('2d')!;
    b.imageSmoothingQuality = 'high';
    b.drawImage(borrao2, 0, 0, bw, bh);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(borrao, 1, 1, bw - 2, bh - 2, -W * 0.03, -H * 0.03, W * 1.06, H * 1.06);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  const s = (c.ajuste === 'cobrir' ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh)) * z;
  const dw = sw * s, dh = sh * s;
  const x = (W - dw) / 2 + (c.px || 0) * (W / 2);
  const y = (H - dh) / 2 + (c.py || 0) * (H / 2);
  ctx.drawImage(fonte, x, y, dw, dh);
}

const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

// cortina diagonal da máquina (cartão institucional): entra da direita, sai continuando para a esquerda
function cortina(ctx: CanvasRenderingContext2D, W: number, H: number, entra: number, sai: number) {
  ctx.beginPath();
  if (sai > 0) {
    const d = (1.3 - sai * 1.6) * W;
    ctx.moveTo(-0.3 * W, 0);
    ctx.lineTo(d, 0);
    ctx.lineTo(d - 0.3 * W, H);
    ctx.lineTo(-0.3 * W, H);
  } else {
    const e = (1.3 - entra * 1.6) * W;
    ctx.moveTo(e, 0);
    ctx.lineTo(1.3 * W, 0);
    ctx.lineTo(1.3 * W, H);
    ctx.lineTo(e - 0.3 * W, H);
  }
  ctx.closePath();
  ctx.clip();
}

// em que momento (s desde t0) cada palavra aparece
export function temposDasPalavras(e: Extra): number[] {
  const n = e.el.tipo === 'texto' ? contarPalavras((e.el as Texto).texto) : 0;
  if (e.tempos && e.tempos.length >= n) return e.tempos;
  // sem tempos da fala: espalha as palavras na primeira parte do tempo do texto
  const janela = e.dur * (e.cartao ? 0.6 : 0.85);
  return Array.from({ length: n }, (_, i) => (i / Math.max(1, n)) * janela + (e.cartao ? 0.3 : 0));
}

function desenharExtra(ctx: CanvasRenderingContext2D, e: Extra, t: number, W: number, H: number, fimVideo: number) {
  const local = t - e.t0;
  const TE = e.entrada === 'cortina' ? 0.3 : 0.35, TS = e.saida === 'cortina' ? 0.3 : 0.3;
  const ultimo = e.t0 + e.dur >= fimVideo - 0.01; // o que fecha o vídeo não sai
  const pe = e.entrada === 'nenhuma' ? 1 : Math.min(1, local / TE);
  const saida = ultimo ? 'nenhuma' : e.saida;
  const ps = saida === 'nenhuma' ? 1 : Math.min(1, (e.t0 + e.dur - t) / TS); // 1 = ainda não saindo
  ctx.save();
  let alfa = 1;
  const el = e.el;
  const cx = el.x + el.w / 2, cy = el.y + el.h / 2;
  if (e.entrada === 'cortina' || saida === 'cortina') cortina(ctx, W, H, e.entrada === 'cortina' ? ease(pe) : 1, saida === 'cortina' ? 1 - ps : 0);
  if (e.entrada === 'surgir') alfa *= ease(pe);
  if (e.entrada === 'pop') {
    const k = pe < 1 ? 0.6 + 0.5 * ease(pe) - 0.1 * Math.sin(pe * Math.PI) : 1;
    alfa *= Math.min(1, pe * 2);
    ctx.translate(cx, cy);
    ctx.scale(k, k);
    ctx.translate(-cx, -cy);
  }
  if (e.entrada === 'subir') {
    alfa *= ease(pe);
    ctx.translate(0, (1 - ease(pe)) * el.h * 0.6);
  }
  if (e.entrada === 'descer') {
    alfa *= ease(pe);
    ctx.translate(0, -(1 - ease(pe)) * el.h * 0.6);
  }
  if (e.entrada === 'deslizar') {
    alfa *= ease(pe);
    ctx.translate(-(1 - ease(pe)) * el.w * 0.3, 0);
  }
  const q = 1 - ease(ps); // 0 → 1 durante a saída
  if (ps < 1) {
    if (saida === 'sumir') alfa *= ps;
    if (saida === 'subir') { alfa *= 1 - q; ctx.translate(0, -q * el.h * 0.6); }
    if (saida === 'descer') { alfa *= 1 - q; ctx.translate(0, q * el.h * 0.6); }
    if (saida === 'deslizar') { alfa *= 1 - q; ctx.translate(q * el.w * 0.3, 0); }
    if (saida === 'encolher') {
      alfa *= 1 - q;
      const k = 1 - 0.4 * q;
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.translate(-cx, -cy);
    }
  }
  ctx.globalAlpha = Math.max(0, alfa);
  if (e.cartao) {
    ctx.fillStyle = e.cartao.fundo;
    ctx.fillRect(-W * 0.2, -H * 0.2, W * 1.4, H * 1.4);
  }
  if (el.tipo === 'texto' && e.palavras) {
    const ts = temposDasPalavras(e);
    const circ = e.cartao?.circulo ? e.cartao.circulo.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '') : '';
    comPalavras(
      {
        corCirculo: e.cartao?.corCirculo || '#FF6518',
        estado: (i, pal) => {
          const d = local - (ts[i] ?? 0);
          if (d < 0) return { alfa: 0, k: 1, circulo: 0 };
          const k = e.palavras === 'pop' ? 0.8 + 0.2 * ease(d / 0.2) + 0.04 * Math.sin(Math.min(1, d / 0.2) * Math.PI) : 1;
          return { alfa: e.palavras === 'aparecer' ? Math.min(1, d / 0.12) : 1, k, circulo: circ && pal === circ ? Math.min(1, d / 0.4) : 0 };
        },
      },
      () => desenharElemento(ctx, el),
    );
  } else desenharElemento(ctx, el);
  ctx.restore();
}

// B-roll ativo neste instante (o de cima, se houver mais de um)
export function brollEm(p: ProjetoVideo, t: number): Extra | undefined {
  return p.extras.filter((e) => e.broll && t >= e.t0 && t < e.t0 + e.dur).sort((a, b) => a.linha - b.linha)[0];
}

function desenharBroll(ctx: CanvasRenderingContext2D, p: ProjetoVideo, e: Extra, t: number, f: Fontes) {
  const b = e.broll!;
  const m = p.midias.find((x) => x.id === b.midia);
  if (!m) return;
  const W = p.largura, H = p.altura;
  const fonte = f.quadros?.get('broll:' + e.id) || (m.tipo === 'video' ? f.videos.get('broll:' + e.id) || f.videos.get(m.id) : f.imagens.get(m.id));
  if (!fonte) return;
  if (fonte instanceof HTMLVideoElement && fonte.readyState < 2) return;
  const local = t - e.t0;
  const dividido = b.modo === 'dividido';
  const y0 = dividido ? H / 2 : 0, hh = dividido ? H / 2 : H;
  // entra com corte seco e um leve "pop" (1,12 → 1); na tela cheia ainda vai aproximando devagar
  const pop = 1.12 - 0.12 * ease(local / 0.23);
  const lento = dividido ? 1 : 1.04 - 0.04 * Math.min(1, local / Math.max(0.1, e.dur));
  const sw = m.w || W, sh = m.h || H;
  const s = Math.max(W / sw, hh / sh) * pop * lento;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y0, W, hh);
  ctx.clip();
  ctx.drawImage(fonte, (W - sw * s) / 2, y0 + (hh - sh * s) / 2, sw * s, sh * s);
  ctx.restore();
  if (dividido) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, H / 2 - 2, W, 4);
  }
}

export function desenharQuadro(ctx: CanvasRenderingContext2D, p: ProjetoVideo, t: number, f: Fontes) {
  const W = p.largura, H = p.altura;
  ctx.save();
  ctx.fillStyle = p.fundo || '#000';
  ctx.fillRect(0, 0, W, H);
  const br = brollEm(p, t);
  const dividido = br?.broll?.modo === 'dividido';
  const a = clipeEm(p, t);
  if (a && !(br && !dividido)) {
    const m = p.midias.find((x) => x.id === a.clipe.midia);
    if (m) {
      const pronto = f.quadros?.get(m.id);
      const fonte = pronto || (m.tipo === 'video' ? f.videos.get(m.id) : f.imagens.get(m.id));
      if (fonte && (pronto || m.tipo !== 'video' || (fonte as HTMLVideoElement).readyState >= 2)) {
        const prog = (t - a.inicio) / durClipe(a.clipe);
        if (dividido) {
          // tela dividida: quem fala sobe para a metade de cima
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, W, H / 2);
          ctx.clip();
          desenharMidia(ctx, fonte, m, { ...a.clipe, ajuste: 'cobrir' }, W, H / 2, prog);
          ctx.restore();
        } else desenharMidia(ctx, fonte, m, a.clipe, W, H, prog);
      }
      if (a.i > 0 && a.clipe.transicao === 'esmaecer') {
        const d = t - a.inicio;
        if (d < 0.4) {
          ctx.fillStyle = `rgba(0,0,0,${1 - d / 0.4})`;
          ctx.fillRect(0, 0, W, H);
        }
      }
    }
  }
  if (br) desenharBroll(ctx, p, br, t, f);
  const fim = Math.max(durTotal(p), ...p.extras.map((e) => e.t0 + e.dur));
  const ativos = p.extras.filter((e) => !e.broll && t >= e.t0 && t < e.t0 + e.dur).sort((x, y) => y.linha - x.linha);
  // cartão de tela cheia esconde a legenda de baixo (como na máquina)
  const temCartao = ativos.some((e) => e.cartao && t >= e.t0 + 0.25);
  for (const e of ativos) {
    if (temCartao && e.legenda) continue;
    if (e.el.tipo === 'imagem') fotoComMascara(e.el);
    desenharExtra(ctx, e, t, W, H, fim);
  }
  ctx.restore();
}

function durTotal(p: ProjetoVideo) {
  let s = 0;
  for (const c of p.principal) s += durClipe(c);
  return s;
}

// Leva o <video> do clipe ao ponto certo (para a prévia parada e para exportar quadro a quadro).
export function buscar(v: HTMLVideoElement, tempo: number): Promise<void> {
  return new Promise((ok) => {
    if (Math.abs(v.currentTime - tempo) < 0.001 && v.readyState >= 2) return ok();
    let feito = false;
    const fim = () => {
      if (feito) return;
      feito = true;
      v.removeEventListener('seeked', fim);
      ok();
    };
    v.addEventListener('seeked', fim);
    v.currentTime = tempo;
    setTimeout(fim, 3000);
  });
}
