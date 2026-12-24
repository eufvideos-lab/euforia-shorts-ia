// Card animado: calcula como cada elemento está no segundo t e desenha a página nesse instante.
// O fim da animação é sempre a arte parada: o PNG e o último quadro do vídeo são a mesma peça.
import type { Anim, Arte, Elemento, Imagem, Pagina } from './modelo';
import { comPalavras, comQuadros, contarPalavras, desenharElemento, desenharFundo } from './render';

export const DUR_PADRAO = 5;
export const DUR_MIN = 3; // o Instagram pede de 3 a 60 s por card em vídeo
export const DUR_MAX = 60;

export const ENTRADAS: { id: string; nome: string; soTexto?: boolean; dur: number }[] = [
  { id: 'aparecer', nome: 'Aparecer', dur: 0.6 },
  { id: 'subir', nome: 'Subir', dur: 0.7 },
  { id: 'descer', nome: 'Descer', dur: 0.7 },
  { id: 'esquerda', nome: 'Da esquerda', dur: 0.7 },
  { id: 'direita', nome: 'Da direita', dur: 0.7 },
  { id: 'crescer', nome: 'Pular', dur: 0.6 },
  { id: 'carimbo', nome: 'Carimbo', dur: 0.4 },
  { id: 'girar', nome: 'Girar', dur: 0.8 },
  { id: 'revelar', nome: 'Revelar de lado', dur: 0.8 },
  { id: 'revelar-cima', nome: 'Revelar de baixo', dur: 0.8 },
  { id: 'palavras', nome: 'Palavra por palavra', soTexto: true, dur: 1.6 },
  { id: 'digitar', nome: 'Digitando', soTexto: true, dur: 2 },
  { id: 'contar', nome: 'Número subindo', soTexto: true, dur: 1.6 },
];
export const SEMPRES: { id: string; nome: string }[] = [
  { id: 'zoom', nome: 'Zoom lento' },
  { id: 'flutuar', nome: 'Flutuar' },
  { id: 'pulsar', nome: 'Pulsar' },
  { id: 'balancar', nome: 'Balançar' },
  { id: 'empurrar', nome: 'Apontar para o lado' },
  { id: 'rodar', nome: 'Rodar' },
];

const sair = (x: number) => 1 - Math.pow(1 - x, 3); // começa rápido e freia
const pular = (x: number) => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2); // passa um pouco e volta
const NUMERO = /\d[\d.]*(?:,\d+)?/;

export const temNumero = (s: string) => NUMERO.test(s);
export const paginaAnimada = (p: Pagina) => p.elementos.some((e) => !e.oculto && (e.anim?.entrada || e.anim?.sempre || (e as Imagem).video));
export const duracaoDe = (p: Pagina) => Math.max(DUR_MIN, Math.min(DUR_MAX, p.dur || DUR_PADRAO));

// "R$ 10.000" com p = 0,5 vira "R$ 5.000": mantém pontos, vírgula e casas do número final
export function numeroEm(texto: string, p: number): string {
  return texto.replace(NUMERO, (m) => {
    const [int, dec] = m.replace(/\.$/, '').split(',');
    const casas = dec ? dec.length : 0;
    const v = parseFloat(int.replace(/\./g, '') + (dec ? '.' + dec : '')) * p;
    const s = v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: int.includes('.') });
    return s.padStart(/^0\d/.test(int) ? int.length : 0, '0') + (/\.$/.test(m) ? '.' : '');
  });
}

function desenharAnimado(ctx: CanvasRenderingContext2D, e: Elemento, t: number, dur: number, W: number, H: number, rascunho: boolean) {
  const a = e.anim;
  if (!a || (!a.entrada && !a.sempre)) return desenharElemento(ctx, e, rascunho);
  const d = Math.max(0.05, a.dur);
  const x = a.entrada ? (t - a.atraso) / d : 1; // 0 = vai começar, 1 = chegou
  if (x <= 0) return;
  const chegando = x < 1;
  const s = sair(Math.min(1, x));
  let alfa = 1, dx = 0, dy = 0, k = 1, giro = 0;
  let corte: 'lado' | 'baixo' | null = null;
  let el = e;
  const passo = Math.min(W, H) * 0.12;
  if (chegando) {
    const some = Math.min(1, x * 2.5);
    switch (a.entrada) {
      case 'aparecer': alfa = s; break;
      case 'subir': alfa = some; dy = passo * (1 - s); break;
      case 'descer': alfa = some; dy = -passo * (1 - s); break;
      case 'esquerda': alfa = some; dx = -passo * 1.6 * (1 - s); break;
      case 'direita': alfa = some; dx = passo * 1.6 * (1 - s); break;
      case 'crescer': alfa = some; k = Math.max(0.01, pular(x)); break;
      case 'carimbo': alfa = some; k = 1 + 1.4 * Math.pow(1 - x, 2); break;
      case 'girar': alfa = some; k = 0.4 + 0.6 * s; giro = -120 * (1 - s); break;
      case 'revelar': corte = 'lado'; break;
      case 'revelar-cima': corte = 'baixo'; break;
      case 'contar': if (e.tipo === 'texto') el = { ...e, texto: numeroEm(e.texto, s) }; alfa = some; break;
    }
  }
  // movimento contínuo: começa do zero quando o elemento termina de entrar
  const tc = t - (a.entrada ? a.atraso + d : 0);
  if (a.sempre && tc > 0) {
    const onda = (periodo: number) => Math.sin((2 * Math.PI * tc) / periodo);
    if (a.sempre === 'zoom') {
      const z = 1 + 0.14 * Math.min(1, tc / Math.max(1, dur - (t - tc)));
      if (el.tipo === 'imagem' && !el.vetor && el.src) {
        // a foto se aproxima dentro da própria moldura
        const c = el.corte;
        el = { ...el, corte: { x: c.x + (c.w - c.w / z) / 2, y: c.y + (c.h - c.h / z) / 2, w: c.w / z, h: c.h / z } };
      } else if (el.tipo !== 'imagem' || el.src) k *= z;
    }
    if (a.sempre === 'flutuar') dy += onda(3) * Math.min(W, H) * 0.012;
    if (a.sempre === 'pulsar') k *= 1 + 0.03 * (1 - Math.cos((2 * Math.PI * tc) / 1.2));
    if (a.sempre === 'balancar') giro += onda(1.6) * 4;
    if (a.sempre === 'empurrar') dx += Math.abs(Math.sin((Math.PI * tc) / 0.9)) * Math.min(W, H) * 0.02;
    if (a.sempre === 'rodar') giro += (tc * 360) / 8;
  }

  ctx.save();
  ctx.globalAlpha *= alfa;
  const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
  ctx.translate(cx + dx, cy + dy);
  ctx.rotate((giro * Math.PI) / 180);
  ctx.scale(k, k);
  if (corte) {
    const f = Math.max(40, Math.min(e.w, e.h) * 0.15); // folga para sombra e contorno
    const w = e.w + f * 2, h = e.h + f * 2;
    ctx.rotate((e.rot * Math.PI) / 180);
    ctx.beginPath();
    if (corte === 'lado') ctx.rect(-w / 2, -h / 2, w * s, h);
    else ctx.rect(-w / 2, h / 2 - h * s, w, h * s);
    ctx.clip();
    ctx.rotate((-e.rot * Math.PI) / 180);
  }
  ctx.translate(-cx, -cy);
  if (chegando && e.tipo === 'texto' && (a.entrada === 'palavras' || a.entrada === 'digitar')) {
    const digitando = a.entrada === 'digitar';
    const palavras = e.texto.split(/\s+/).filter(Boolean);
    const n = Math.max(1, contarPalavras(e.texto));
    const letras = palavras.join('').length || 1;
    const antes: number[] = [];
    palavras.reduce((soma, p) => (antes.push(soma), soma + p.length), 0);
    comPalavras(
      {
        corCirculo: '#000',
        tarja: true,
        estado: (i) => {
          if (digitando) {
            const l = (x * letras - (antes[i] ?? 0)) / Math.max(1, palavras[i]?.length || 1);
            return { alfa: l > 0 ? 1 : 0, k: 1, circulo: 0, letras: Math.min(1, l) };
          }
          const q = Math.min(1, (x * (n + 1) - i) / 1.4);
          return { alfa: Math.max(0, Math.min(1, q * 2)), k: q <= 0 ? 1 : Math.max(0.01, 0.75 + 0.25 * pular(q)), circulo: 0 };
        },
      },
      () => desenharElemento(ctx, el, rascunho),
    );
  } else desenharElemento(ctx, el, rascunho);
  ctx.restore();
}

export function desenharPaginaEm(ctx: CanvasRenderingContext2D, p: Pagina, W: number, H: number, t: number, quadros: Map<string, CanvasImageSource> | null = null, rascunho = false) {
  ctx.save();
  desenharFundo(ctx, p.fundo, W, H);
  comQuadros(quadros, () => {
    for (const e of p.elementos) if (!e.oculto) desenharAnimado(ctx, e, t, duracaoDe(p), W, H, rascunho);
  });
  ctx.restore();
}

// instante do vídeo do card no segundo t da página (o trecho repete quando a página dura mais)
export const tempoDoVideo = (im: Imagem, t: number) => im.video!.ini + (im.video!.dur > 0 ? t % im.video!.dur : 0);

// ---------- animar sozinho ----------
export type Estilo = 'suave' | 'impacto' | 'escrito' | 'revelar';
export const ESTILOS: { id: Estilo; nome: string; dica: string }[] = [
  { id: 'suave', nome: 'Suave', dica: 'Tudo sobe com leveza, uma coisa por vez' },
  { id: 'impacto', nome: 'Impacto', dica: 'Título palavra por palavra e peças pulando' },
  { id: 'escrito', nome: 'Escrito na hora', dica: 'O texto vai sendo digitado' },
  { id: 'revelar', nome: 'Revelar', dica: 'As peças aparecem como cortina' },
];

const dentro = (a: Elemento, b: Elemento) => {
  // quanto de "a" está dentro de "b"
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / (a.w * a.h) : 0;
};

export function animarPagina(p: Pagina, estilo: Estilo, W: number, H: number, capa: boolean): Pagina {
  const area = (e: Elemento) => (Math.min(W, e.x + e.w) - Math.max(0, e.x)) * (Math.min(H, e.y + e.h) - Math.max(0, e.y));
  const doFundo = (e: Elemento) => area(e) > W * H * 0.45 || /degrad|sombra|divis/i.test(e.nome || '');
  const seta = (e: Elemento) => /seta|arrast/i.test(e.nome || '');
  const an = new Map<string, Anim | null>();
  // quem está em cima de uma caixa entra junto com ela
  const caixaDe = (e: Elemento, i: number) => p.elementos.find((c, j) => j < i && c !== e && c.tipo !== 'texto' && !doFundo(c) && area(c) > area(e) && dentro(e, c) > 0.8);
  const soltos = p.elementos.filter((e, i) => !doFundo(e) && !caixaDe(e, i)).sort((a, b) => (Math.abs(a.y - b.y) > H * 0.04 ? a.y - b.y : a.x - b.x));
  let t = 0.2;
  let fim = 0;
  const entrada = (e: Elemento): { entrada: string; dur: number } => {
    if (e.tipo === 'texto') {
      const n = contarPalavras(e.texto), numero = /^\D{0,4}\d[\d.,]*\D{0,8}$/.test(e.texto.trim());
      if (numero && e.tamanho >= 100) return { entrada: 'contar', dur: 1.4 };
      if (estilo === 'impacto' && n > 1 && e.tamanho >= 56) return { entrada: 'palavras', dur: Math.min(2.5, 0.3 + n * 0.16) };
      if (estilo === 'escrito' && n > 1) return { entrada: 'digitar', dur: Math.min(4, 0.3 + e.texto.length * 0.035) };
    }
    const id = { suave: 'subir', impacto: e.tipo === 'texto' ? 'subir' : 'crescer', escrito: 'aparecer', revelar: e.tipo === 'texto' ? 'revelar-cima' : 'revelar' }[estilo];
    return { entrada: id, dur: ENTRADAS.find((x) => x.id === id)!.dur };
  };
  for (const e of soltos) {
    if (capa) {
      // capa: o primeiro quadro é a miniatura no perfil, então o texto já nasce no lugar
      an.set(e.id, seta(e) ? { entrada: '', atraso: 0, dur: 0.6, sempre: 'empurrar' } : null);
      continue;
    }
    const n = entrada(e);
    an.set(e.id, { ...n, atraso: Math.round(t * 100) / 100, sempre: seta(e) ? 'empurrar' : '' });
    fim = Math.max(fim, t + n.dur);
    t += ['palavras', 'digitar', 'contar'].includes(n.entrada) ? n.dur * 0.8 : 0.3;
  }
  p.elementos.forEach((e, i) => {
    if (an.has(e.id)) return;
    const c = !doFundo(e) && caixaDe(e, i);
    if (c) {
      const pai = an.get(c.id);
      an.set(e.id, pai ? { ...pai, sempre: '' } : null);
    } else an.set(e.id, e.tipo === 'imagem' && !e.vetor && !e.video && !e.mascara ? { entrada: '', atraso: 0, dur: 0.6, sempre: 'zoom' } : null);
  });
  // tempo de ler: cerca de 4 palavras por segundo
  const palavras = p.elementos.reduce((s, e) => s + (e.tipo === 'texto' && !e.oculto ? contarPalavras(e.texto) : 0), 0);
  const videos = p.elementos.filter((e) => (e as Imagem).video).map((e) => (e as Imagem).video!.dur);
  const dur = Math.max(DUR_PADRAO, Math.ceil(fim + 1.5), Math.ceil(palavras / 4 + 1.5), ...videos);
  return { ...p, dur: Math.min(videos.length ? DUR_MAX : 20, dur), elementos: p.elementos.map((e) => ({ ...e, anim: an.get(e.id) || null })) as Elemento[] };
}

export function animarArte(a: Arte, estilo: Estilo): Arte {
  return { ...a, paginas: a.paginas.map((p, i) => animarPagina(p, estilo, a.largura, a.altura, i === 0 && a.paginas.length > 1)) };
}

export const semAnimacao = (p: Pagina): Pagina => ({ ...p, elementos: p.elementos.map((e) => ({ ...e, anim: null })) as Elemento[] });
