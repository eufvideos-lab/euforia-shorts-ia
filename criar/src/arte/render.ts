// Desenha uma página (ou um elemento) num canvas. O mesmo código serve para a tela do editor,
// para exportar em PNG/JPG e para o editor de vídeo (textos e imagens por cima do vídeo).
import type { Elemento, Fundo, Imagem, Pagina, Texto, Forma, Sombra } from './modelo';

const cacheImg = new Map<string, HTMLImageElement>();
let aoCarregar: (() => void) | null = null;
export function quandoCarregarImagem(fn: () => void) {
  aoCarregar = fn;
}

export function imagemDe(src: string): HTMLImageElement | null {
  if (!src) return null;
  let im = cacheImg.get(src);
  if (!im) {
    im = new Image();
    im.decoding = 'async';
    im.onload = () => aoCarregar && aoCarregar();
    im.src = src;
    cacheImg.set(src, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

export function esperarImagens(srcs: string[]): Promise<void> {
  return Promise.all(
    srcs.filter(Boolean).map(
      (s) =>
        new Promise<void>((ok) => {
          const im = imagemDe(s);
          if (im) return ok();
          const el = cacheImg.get(s)!;
          el.addEventListener('load', () => ok(), { once: true });
          el.addEventListener('error', () => ok(), { once: true });
        }),
    ),
  ).then(() => undefined);
}

export function srcsDaPagina(p: Pagina): string[] {
  const s: string[] = [];
  for (const e of p.elementos) if (e.tipo === 'imagem') s.push(e.src, e.mascara || '');
  return s;
}

function aplicarSombra(ctx: CanvasRenderingContext2D, s: Sombra) {
  if (!s) return;
  ctx.shadowColor = s.cor;
  ctx.shadowBlur = s.blur;
  ctx.shadowOffsetX = s.x;
  ctx.shadowOffsetY = s.y;
}

function caminhoArredondado(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rr);
}

export function desenharFundo(ctx: CanvasRenderingContext2D, f: Fundo, w: number, h: number) {
  if (f.tipo === 'cor') {
    ctx.fillStyle = f.cor;
  } else {
    const a = (f.angulo * Math.PI) / 180;
    const cx = w / 2, cy = h / 2;
    const d = (Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a))) / 2;
    const g = ctx.createLinearGradient(cx - Math.sin(a) * d, cy - Math.cos(a) * d, cx + Math.sin(a) * d, cy + Math.cos(a) * d);
    g.addColorStop(0, f.de);
    g.addColorStop(1, f.para);
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, w, h);
}

// ---------- texto ----------
export type Linha = { texto: string; largura: number };

function fonteCss(t: Texto, tamanho = t.tamanho) {
  return `${t.italico ? 'italic ' : ''}${t.peso} ${tamanho}px "${t.fonte}", "Archivo", sans-serif`;
}

const medidor = document.createElement('canvas').getContext('2d')!;

export function quebrarLinhas(t: Texto, largura = t.w): Linha[] {
  const ctx = medidor;
  ctx.font = fonteCss(t);
  (ctx as any).letterSpacing = `${t.espacamento}px`;
  const txt = t.maiusculas ? t.texto.toLocaleUpperCase('pt-BR') : t.texto;
  const out: Linha[] = [];
  const pad = t.fundo ? t.fundo.pad * 2 : 0;
  const max = Math.max(10, largura - pad);
  for (const par of txt.split('\n')) {
    const palavras = par.split(/(\s+)/);
    let atual = '';
    for (const p of palavras) {
      const teste = atual + p;
      if (ctx.measureText(teste.trimEnd()).width > max && atual.trim()) {
        out.push({ texto: atual.trimEnd(), largura: ctx.measureText(atual.trimEnd()).width });
        atual = p.trimStart();
      } else atual = teste;
    }
    out.push({ texto: atual.trimEnd(), largura: ctx.measureText(atual.trimEnd()).width });
  }
  return out;
}

export function alturaTexto(t: Texto): number {
  const n = quebrarLinhas(t).length;
  const pad = t.fundo ? t.fundo.pad * 2 : 0;
  return Math.ceil(n * t.tamanho * t.alturaLinha + pad + t.tamanho * 0.15);
}

// maior tamanho de letra (até tamMax) em que cada palavra cabe na largura e o texto todo cabe em hMax
export function tamanhoQueCabe(t: Texto): number {
  if (!t.caixa) return t.tamanho;
  const { tamMax, hMax } = t.caixa;
  const cabe = (tam: number) => {
    const n: Texto = { ...t, tamanho: tam };
    const largura = t.w - (t.fundo ? t.fundo.pad * 2 : 0);
    if (quebrarLinhas(n).some((l) => l.largura > largura + 0.5)) return false;
    return alturaTexto(n) <= hMax + 1;
  };
  if (cabe(tamMax)) return tamMax;
  let lo = Math.min(16, tamMax), hi = tamMax;
  for (let i = 0; i < 14 && hi - lo > 0.5; i++) {
    const m = (lo + hi) / 2;
    if (cabe(m)) lo = m; else hi = m;
  }
  return Math.floor(lo);
}

export function normaliza(s: string) {
  return s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
}

function desenharTexto(ctx: CanvasRenderingContext2D, t: Texto) {
  const linhas = quebrarLinhas(t);
  ctx.font = fonteCss(t);
  (ctx as any).letterSpacing = `${t.espacamento}px`;
  ctx.textBaseline = 'alphabetic';
  const lh = t.tamanho * t.alturaLinha;
  const pad = t.fundo ? t.fundo.pad : 0;
  const destaques = new Set(
    (t.destaque?.palavras || '')
      .split(/[\s,]+/)
      .map(normaliza)
      .filter(Boolean),
  );
  const asc = t.tamanho * 0.8;
  linhas.forEach((l, i) => {
    const y = pad + i * lh + (lh - t.tamanho) / 2 + asc + t.tamanho * 0.05;
    let x0 = pad;
    if (t.alinhamento === 'center') x0 = (t.w - l.largura) / 2;
    if (t.alinhamento === 'right') x0 = t.w - pad - l.largura;
    // na animação do card, a tarja cresce junto com as palavras
    const larguraTarja = t.fundo && animPalavras?.tarja ? larguraVisivel(ctx, l.texto) : l.largura;
    if (t.fundo && l.texto && larguraTarja > 0) {
      ctx.save();
      ctx.fillStyle = t.fundo.cor;
      caminhoArredondado(ctx, x0 - pad, y - asc - pad * 0.6 - t.tamanho * 0.05, larguraTarja + pad * 2, t.tamanho + pad * 1.2, t.fundo.raio);
      ctx.fill();
      ctx.restore();
    }
    // palavra por palavra quando há destaque ou animação; senão a linha inteira
    const anim = animPalavras;
    const partes = destaques.size || anim ? l.texto.split(/(\s+)/) : [l.texto];
    let x = x0;
    for (const p of partes) {
      const w = ctx.measureText(p).width;
      const cor = destaques.size && destaques.has(normaliza(p)) ? t.destaque!.cor : t.cor;
      let restaurar = false;
      if (anim && p.trim()) {
        const est = anim.estado(contaPalavra++, normaliza(p));
        if (est.alfa <= 0) {
          x += w;
          continue;
        }
        ctx.save();
        restaurar = true;
        ctx.globalAlpha *= est.alfa;
        if (est.letras != null && est.letras < 1) {
          // digitando: mostra só as primeiras letras da palavra
          const parte = ctx.measureText(p.slice(0, Math.ceil(p.length * est.letras))).width;
          ctx.beginPath();
          ctx.rect(x - t.tamanho * 0.1, y - t.tamanho * 1.3, parte + t.tamanho * 0.1, t.tamanho * 2);
          ctx.clip();
        }
        if (est.k !== 1) {
          const cx = x + w / 2, cy = y - t.tamanho * 0.32;
          ctx.translate(cx, cy);
          ctx.scale(est.k, est.k);
          ctx.translate(-cx, -cy);
        }
        if (est.circulo > 0) {
          // círculo desenhado à mão em volta da palavra (como o cartão da máquina)
          ctx.save();
          ctx.strokeStyle = anim.corCirculo;
          ctx.lineWidth = Math.max(3, t.tamanho * 0.06);
          ctx.lineCap = 'round';
          ctx.beginPath();
          const rx = w * 0.64, ry = t.tamanho * 0.78, cx = x + w / 2, cy = y - t.tamanho * 0.32;
          const passos = Math.max(2, Math.round(60 * est.circulo));
          for (let k = 0; k <= passos; k++) {
            const a = -Math.PI * 0.9 + (k / 60) * Math.PI * 2.15;
            const tremor = 1 + 0.04 * Math.sin(a * 3);
            const px = cx + Math.cos(a) * rx * tremor, py = cy + Math.sin(a) * ry * tremor;
            k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        }
      }
      if (t.contorno && t.contorno.largura > 0) {
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeStyle = t.contorno.cor;
        ctx.lineWidth = t.contorno.largura * 2;
        aplicarSombra(ctx, t.sombra);
        ctx.strokeText(p, x, y);
        ctx.restore();
        ctx.fillStyle = cor;
        ctx.fillText(p, x, y);
      } else {
        ctx.save();
        aplicarSombra(ctx, t.sombra);
        ctx.fillStyle = cor;
        ctx.fillText(p, x, y);
        ctx.restore();
      }
      if (restaurar) ctx.restore();
      x += w;
    }
  });
}

// animação palavra por palavra (legenda e cartões da máquina): quem desenha diz o estado de cada palavra
export type EstadoPalavra = { alfa: number; k: number; circulo: number; letras?: number };
let animPalavras: { estado: (i: number, palavra: string) => EstadoPalavra; corCirculo: string; tarja?: boolean } | null = null;
let contaPalavra = 0;
export function comPalavras(anim: typeof animPalavras, fn: () => void) {
  animPalavras = anim;
  contaPalavra = 0;
  try {
    fn();
  } finally {
    animPalavras = null;
  }
}
function larguraVisivel(ctx: CanvasRenderingContext2D, linha: string): number {
  let i = contaPalavra, x = 0, ate = 0;
  for (const p of linha.split(/(\s+)/)) {
    const w = ctx.measureText(p).width;
    if (p.trim()) {
      const est = animPalavras!.estado(i++, normaliza(p));
      if (est.alfa > 0) ate = x + w * Math.min(est.alfa, est.letras ?? 1);
    }
    x += w;
  }
  return ate;
}
export function contarPalavras(texto: string) {
  return texto.split(/\s+/).filter(Boolean).length;
}

// ---------- imagem ----------
const cacheComposto = new Map<string, HTMLCanvasElement>();

function filtroCss(f: Imagem['filtros']) {
  const p: string[] = [];
  if (f.brilho !== 100) p.push(`brightness(${f.brilho}%)`);
  if (f.contraste !== 100) p.push(`contrast(${f.contraste}%)`);
  if (f.saturacao !== 100) p.push(`saturate(${f.saturacao}%)`);
  if (f.pb) p.push(`grayscale(${f.pb}%)`);
  if (f.desfoque) p.push(`blur(${f.desfoque}px)`);
  return p.join(' ') || 'none';
}

// Foto + máscara (fundo tirado) num canvas pronto, guardado em cache.
export function fotoComMascara(img: Imagem): CanvasImageSource | null {
  const base = imagemDe(img.src);
  if (!base) return null;
  if (!img.mascara) return base;
  const m = imagemDe(img.mascara);
  if (!m) return null;
  const af = img.afinar || 0;
  const chave = img.src.length + ':' + img.src.slice(-40) + '|' + img.mascara.length + img.mascara.slice(-60) + '|' + af;
  let c = cacheComposto.get(chave);
  if (!c) {
    c = document.createElement('canvas');
    c.width = img.natW;
    c.height = img.natH;
    const x = c.getContext('2d')!;
    x.drawImage(m, 0, 0, img.natW, img.natH);
    // máscara em tons de cinza → alfa
    const d = x.getImageData(0, 0, img.natW, img.natH);
    const px = d.data;
    if (af > 0) {
      const k = 255 / (255 - af * 255);
      for (let i = 0; i < px.length; i += 4) px[i + 3] = Math.max(0, Math.min(255, (px[i] - af * 255) * k));
    } else for (let i = 0; i < px.length; i += 4) px[i + 3] = px[i];
    x.putImageData(d, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.drawImage(base, 0, 0, img.natW, img.natH);
    if (cacheComposto.size > 30) cacheComposto.clear();
    cacheComposto.set(chave, c);
  }
  return c;
}

export function limparCacheMascara() {
  cacheComposto.clear();
}

// quadros dos vídeos do card no instante que está sendo desenhado (id do elemento → quadro)
let quadrosVideo: Map<string, CanvasImageSource> | null = null;
export function comQuadros(q: Map<string, CanvasImageSource> | null, fn: () => void) {
  quadrosVideo = q;
  try {
    fn();
  } finally {
    quadrosVideo = null;
  }
}

function desenharImagem(ctx: CanvasRenderingContext2D, im: Imagem, rascunho: boolean) {
  const fonte = (im.video && quadrosVideo?.get(im.id)) || fotoComMascara(im);
  if (!im.src || !fonte) {
    // espaço reservado para foto
    ctx.save();
    ctx.fillStyle = 'rgba(255,101,24,0.12)';
    caminhoArredondado(ctx, 0, 0, im.w, im.h, im.raio);
    ctx.fill();
    if (rascunho) {
      ctx.strokeStyle = 'rgba(255,101,24,0.7)';
      ctx.setLineDash([16, 12]);
      ctx.lineWidth = Math.max(3, im.w / 200);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#C2410C';
      ctx.font = `700 ${Math.max(18, Math.min(im.w, im.h) / 12)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(im.src ? 'Carregando…' : /^Vídeo/.test(im.nome || '') ? 'Solte o vídeo aqui' : 'Solte a foto aqui', im.w / 2, im.h / 2);
    }
    ctx.restore();
    return;
  }
  ctx.save();
  if (im.sombra) {
    // sombra desenhada pela própria forma da foto
    aplicarSombra(ctx, im.sombra);
  }
  if (im.raio > 0) {
    caminhoArredondado(ctx, 0, 0, im.w, im.h, im.raio);
    if (im.sombra) {
      ctx.fillStyle = 'rgba(0,0,0,1)';
      ctx.fill();
      ctx.shadowColor = 'transparent';
    }
    ctx.clip();
  }
  ctx.filter = filtroCss(im.filtros);
  ctx.translate(im.espelharX ? im.w : 0, im.espelharY ? im.h : 0);
  ctx.scale(im.espelharX ? -1 : 1, im.espelharY ? -1 : 1);
  const c = im.corte;
  ctx.drawImage(fonte, c.x, c.y, c.w, c.h, 0, 0, im.w, im.h);
  ctx.restore();
  if (im.borda && im.borda.largura > 0) {
    ctx.save();
    ctx.strokeStyle = im.borda.cor;
    ctx.lineWidth = im.borda.largura;
    const b = im.borda.largura / 2;
    caminhoArredondado(ctx, b, b, im.w - im.borda.largura, im.h - im.borda.largura, Math.max(0, im.raio - b));
    ctx.stroke();
    ctx.restore();
  }
}

// ---------- formas ----------
function desenharForma(ctx: CanvasRenderingContext2D, f: Forma) {
  ctx.save();
  aplicarSombra(ctx, f.sombra);
  let fill: string | CanvasGradient = f.cor;
  if (f.cor2) {
    const g = ctx.createLinearGradient(0, 0, 0, f.h);
    g.addColorStop(0, f.cor);
    g.addColorStop(1, f.cor2);
    fill = g;
  }
  ctx.fillStyle = fill;
  ctx.beginPath();
  const { w, h } = f;
  switch (f.forma) {
    case 'retangulo':
      ctx.roundRect(0, 0, w, h, Math.min(f.raio, w / 2, h / 2));
      break;
    case 'circulo':
      ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      break;
    case 'triangulo':
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      break;
    case 'linha':
      ctx.roundRect(0, 0, w, h, h / 2);
      break;
    case 'seta': {
      const cab = Math.min(w * 0.4, h * 2.2);
      const t = h * 0.36;
      ctx.moveTo(0, h / 2 - t);
      ctx.lineTo(w - cab, h / 2 - t);
      ctx.lineTo(w - cab, 0);
      ctx.lineTo(w, h / 2);
      ctx.lineTo(w - cab, h);
      ctx.lineTo(w - cab, h / 2 + t);
      ctx.lineTo(0, h / 2 + t);
      ctx.closePath();
      break;
    }
    case 'estrela': {
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 0.5 : 0.21;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = w / 2 + Math.cos(a) * w * r;
        const py = h / 2 + Math.sin(a) * h * r * 1.05 + h * 0.03;
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.closePath();
      break;
    }
  }
  ctx.fill();
  ctx.restore();
  if (f.borda && f.borda.largura > 0) {
    ctx.save();
    ctx.strokeStyle = f.borda.cor;
    ctx.lineWidth = f.borda.largura;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }
}

export function desenharElemento(ctx: CanvasRenderingContext2D, e: Elemento, rascunho = false) {
  if (e.oculto) return;
  ctx.save();
  ctx.globalAlpha *= e.opacidade;
  ctx.translate(e.x + e.w / 2, e.y + e.h / 2);
  if (e.rot) ctx.rotate((e.rot * Math.PI) / 180);
  ctx.translate(-e.w / 2, -e.h / 2);
  if (e.tipo === 'texto') desenharTexto(ctx, e);
  else if (e.tipo === 'imagem') desenharImagem(ctx, e, rascunho);
  else desenharForma(ctx, e);
  ctx.restore();
}

export function desenharPagina(ctx: CanvasRenderingContext2D, p: Pagina, w: number, h: number, opts: { rascunho?: boolean; pular?: string } = {}) {
  ctx.save();
  desenharFundo(ctx, p.fundo, w, h);
  for (const e of p.elementos) if (e.id !== opts.pular) desenharElemento(ctx, e, opts.rascunho);
  ctx.restore();
}

export async function renderizarPagina(p: Pagina, w: number, h: number, escala = 1): Promise<HTMLCanvasElement> {
  await esperarImagens(srcsDaPagina(p));
  await document.fonts.ready;
  const c = document.createElement('canvas');
  c.width = Math.round(w * escala);
  c.height = Math.round(h * escala);
  const ctx = c.getContext('2d')!;
  ctx.scale(escala, escala);
  // garante que a máscara composta já existe
  for (const e of p.elementos) if (e.tipo === 'imagem') fotoComMascara(e);
  desenharPagina(ctx, p, w, h);
  return c;
}

// carrega as fontes usadas antes de desenhar (o navegador só baixa quando alguém pede)
export async function carregarFontesDe(paginas: Pagina[]) {
  const pedidos = new Set<string>();
  for (const p of paginas)
    for (const e of p.elementos) if (e.tipo === 'texto') pedidos.add(`${e.italico ? 'italic ' : ''}${e.peso} 40px "${e.fonte}"`);
  await Promise.all([...pedidos].map((f) => document.fonts.load(f).catch(() => null)));
}
