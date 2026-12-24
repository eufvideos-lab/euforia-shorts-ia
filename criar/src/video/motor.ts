// Monta cada quadro do vídeo (clipe principal + textos/imagens por cima). Usado na prévia e na exportação.
import { desenharElemento, fotoComMascara } from '../arte/render';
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

function desenharExtra(ctx: CanvasRenderingContext2D, e: Extra, t: number) {
  const local = t - e.t0;
  const pe = e.entrada === 'nenhuma' ? 1 : Math.min(1, local / 0.35);
  const ps = e.saida === 'nenhuma' ? 1 : Math.min(1, (e.t0 + e.dur - t) / 0.3);
  const ease = (x: number) => 1 - Math.pow(1 - x, 3);
  ctx.save();
  let alfa = Math.min(1, ps);
  const el = e.el;
  const cx = el.x + el.w / 2, cy = el.y + el.h / 2;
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
  if (e.entrada === 'deslizar') {
    alfa *= ease(pe);
    ctx.translate(-(1 - ease(pe)) * el.w * 0.3, 0);
  }
  ctx.globalAlpha = Math.max(0, alfa);
  desenharElemento(ctx, el);
  ctx.restore();
}

export function desenharQuadro(ctx: CanvasRenderingContext2D, p: ProjetoVideo, t: number, f: Fontes) {
  const W = p.largura, H = p.altura;
  ctx.save();
  ctx.fillStyle = p.fundo || '#000';
  ctx.fillRect(0, 0, W, H);
  const a = clipeEm(p, t);
  if (a) {
    const m = p.midias.find((x) => x.id === a.clipe.midia);
    if (m) {
      const pronto = f.quadros?.get(m.id);
      const fonte = pronto || (m.tipo === 'video' ? f.videos.get(m.id) : f.imagens.get(m.id));
      if (fonte && (pronto || m.tipo !== 'video' || (fonte as HTMLVideoElement).readyState >= 2)) {
        const prog = (t - a.inicio) / durClipe(a.clipe);
        desenharMidia(ctx, fonte, m, a.clipe, W, H, prog);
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
  const ativos = p.extras.filter((e) => t >= e.t0 && t < e.t0 + e.dur).sort((x, y) => y.linha - x.linha);
  for (const e of ativos) {
    if (e.el.tipo === 'imagem') fotoComMascara(e.el);
    desenharExtra(ctx, e, t);
  }
  ctx.restore();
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
