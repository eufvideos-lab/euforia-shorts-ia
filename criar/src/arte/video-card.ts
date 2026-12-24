// Vídeo dentro do card do Elfig: guarda o arquivo no PC, tira a imagem de capa e grava os cards em MP4.
import { apagar, guardar, ler, lerComoDataURL, novoId } from '../armazem';
import { buscar } from '../video/motor';
import { LeitorQuadros } from '../video/leitor';
import { FonteAudio, fonteDe, Som } from '../video/som';
import { criarGravador, Gravado } from '../video/gravador';
import { desenharPaginaEm, duracaoDe, tempoDoVideo } from './animacao';
import { carregarFontesDe, esperarImagens, fotoComMascara, srcsDaPagina } from './render';
import type { Arte, Imagem, Pagina } from './modelo';

export type VideoGuardado = { blob: Blob; nome: string; w: number; h: number; dur: number; mini: string; t: number };
const FPS = 30;

const urls = new Map<string, string>();
export async function urlDoVideo(chave: string): Promise<string> {
  let u = urls.get(chave);
  if (!u) {
    const v = await ler<VideoGuardado>('arquivos', chave);
    if (!v) throw new Error('o vídeo deste card não está neste PC. Coloque o vídeo de novo.');
    u = URL.createObjectURL(v.blob);
    urls.set(chave, u);
  }
  return u;
}

export async function abrirVideo(url: string): Promise<HTMLVideoElement> {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = url;
  await new Promise<void>((ok, erro) => {
    v.onloadeddata = () => ok();
    v.onerror = () => erro(new Error('o navegador não abre esse vídeo. Use MP4 em H.264 (no iPhone: Ajustes, Câmera, Formatos, Mais Compatível).'));
    setTimeout(() => erro(new Error('o vídeo demorou demais para abrir.')), 20000);
  });
  return v;
}

export async function capaEm(chaveOuUrl: string, t: number, max = 1920): Promise<string> {
  const v = await abrirVideo(chaveOuUrl.startsWith('blob:') ? chaveOuUrl : await urlDoVideo(chaveOuUrl));
  await buscar(v, Math.min(t, Math.max(0, v.duration - 0.05)));
  const k = Math.min(1, max / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(v.videoWidth * k);
  c.height = Math.round(v.videoHeight * k);
  c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
  v.removeAttribute('src');
  v.load();
  return c.toDataURL('image/jpeg', 0.88);
}

// Muito vídeo abre com um instante preto. Como o primeiro quadro vira a miniatura do post, começa no primeiro ponto com imagem.
async function primeiraImagem(v: HTMLVideoElement): Promise<number> {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  for (const t of [0, 0.3, 0.7, 1.2, 2]) {
    if (t > v.duration / 2) break;
    await buscar(v, t);
    x.drawImage(v, 0, 0, 16, 16);
    const px = x.getImageData(0, 0, 16, 16).data;
    let soma = 0;
    for (let i = 0; i < px.length; i += 4) soma += px[i] + px[i + 1] + px[i + 2];
    if (soma / (256 * 3) > 14) return t;
  }
  return 0;
}

const TRECHO = 15; // vídeo comprido entra com 15 s; a pessoa aumenta se quiser

// guarda o vídeo neste PC e devolve o que o elemento precisa
export async function prepararVideo(arquivo: Blob, nome: string, jaGuardado?: string): Promise<{ src: string; w: number; h: number; video: NonNullable<Imagem['video']> }> {
  const u = URL.createObjectURL(arquivo);
  try {
    const v = await abrirVideo(u);
    const w = v.videoWidth, h = v.videoHeight, dur = v.duration;
    const ini = w && dur > 0 ? await primeiraImagem(v) : 0;
    v.removeAttribute('src');
    v.load();
    if (!w || !h || !isFinite(dur) || dur <= 0) throw new Error('esse arquivo não tem imagem de vídeo.');
    const src = await capaEm(u, ini);
    const chave = jaGuardado || 'video:' + novoId();
    if (!jaGuardado) await guardar('arquivos', chave, { blob: arquivo, nome, w, h, dur, mini: await capaEm(u, Math.min(1, dur / 2), 320), t: Date.now() } as VideoGuardado);
    return { src, w, h, video: { chave, nome, total: dur, ini, dur: Math.min(dur - ini, TRECHO), som: false } };
  } finally {
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  }
}
export const apagarVideo = (chave: string) => apagar('arquivos', chave);

// ---------- levar os vídeos junto com o projeto ----------
const chavesDe = (d: Arte) => [...new Set(d.paginas.flatMap((p) => p.elementos.map((e) => (e as Imagem).video?.chave || '')).filter(Boolean))];
export async function empacotarVideos(d: Arte): Promise<Record<string, any>> {
  const saida: Record<string, any> = {};
  for (const c of chavesDe(d)) {
    const v = await ler<VideoGuardado>('arquivos', c);
    if (v) saida[c] = { ...v, blob: await lerComoDataURL(v.blob) };
  }
  return saida;
}
export async function desempacotarVideos(videos?: Record<string, any>) {
  for (const [c, v] of Object.entries(videos || {})) {
    if (!c.startsWith('video:') || (await ler('arquivos', c))) continue;
    await guardar('arquivos', c, { ...v, blob: await (await fetch(v.blob)).blob() });
  }
}

// ---------- gravar ----------
type Progresso = (fracao: number, texto: string) => void;

async function somDasPaginas(paginas: Pagina[]): Promise<Som> {
  const taxa = 48000;
  const duracao = paginas.reduce((s, p) => s + duracaoDe(p), 0);
  const pecas: { t0: number; ini: number; dur: number; f: FonteAudio }[] = [];
  let t0 = 0;
  for (const p of paginas) {
    const dur = duracaoDe(p);
    for (const e of p.elementos) {
      const v = (e as Imagem).video;
      const f = v?.som && !e.oculto && v.dur > 0 ? await fonteDe(await urlDoVideo(v.chave)) : null;
      if (v && f) for (let t = 0; t < dur - 0.01; t += v.dur) pecas.push({ t0: t0 + t, ini: v.ini, dur: Math.min(v.dur, dur - t), f });
    }
    t0 += dur;
  }
  return {
    taxa,
    duracao,
    // sem som nenhum, a trilha sai muda: alguns aplicativos recusam vídeo sem trilha de áudio
    async bloco(de, dur) {
      const off = new OfflineAudioContext(2, Math.max(1, Math.round(dur * taxa)), taxa);
      for (const q of pecas) {
        const a = Math.max(de, q.t0), b = Math.min(de + dur, q.t0 + q.dur);
        const ab = b - a > 0.001 ? await q.f.trecho(q.ini + a - q.t0, b - a) : null;
        if (!ab) continue;
        const s = off.createBufferSource();
        s.buffer = ab;
        s.connect(off.destination);
        s.start(a - de);
      }
      return off.startRendering();
    },
  };
}

// Grava uma ou mais páginas num vídeo só.
export async function gravarPaginas(d: Arte, paginas: Pagina[], aoProgresso: Progresso, cancelado: () => boolean): Promise<Gravado> {
  await carregarFontesDe(paginas);
  await document.fonts.ready;
  for (const p of paginas) await esperarImagens(srcsDaPagina(p));
  // o H.264 comum vai até 1920×1080 (ou 1080×1920): banner grande é reduzido
  const k = Math.min(1, 1920 / Math.max(d.largura, d.altura), Math.sqrt((1920 * 1080) / (d.largura * d.altura)));
  const par = (n: number) => 2 * Math.round((n * k) / 2);
  const W = par(d.largura), H = par(d.altura);
  const g = await criarGravador(W, H, FPS, await somDasPaginas(paginas), !paginas.some((p) => p.elementos.some((e) => !e.oculto && (e as Imagem).video?.som)));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const total = paginas.reduce((s, p) => s + Math.round(duracaoDe(p) * FPS), 0);
  let feito = 0;
  const abertos: { fechar: () => void }[] = [];
  try {
    for (const p of paginas) {
      const fontes = new Map<string, (t: number) => Promise<CanvasImageSource | null>>();
      for (const e of p.elementos) {
        if (e.tipo === 'imagem') fotoComMascara(e);
        const im = e as Imagem;
        if (!im.video || e.oculto) continue;
        const guardado = await ler<VideoGuardado>('arquivos', im.video.chave);
        if (!guardado) throw new Error('o vídeo "' + im.video.nome + '" não está neste PC. Coloque de novo.');
        try {
          const l = new LeitorQuadros(guardado.blob);
          await l.abrir();
          abertos.push(l);
          fontes.set(e.id, async (t) => {
            const q = await l.quadroEm(t);
            return q && l.paraDesenho(q);
          });
        } catch {
          // formato que o caminho rápido não lê: vai quadro a quadro pelo player
          const v = await abrirVideo(await urlDoVideo(im.video.chave));
          abertos.push({ fechar: () => { v.removeAttribute('src'); v.load(); } });
          fontes.set(e.id, async (t) => {
            await buscar(v, Math.min(t, v.duration - 0.001));
            return v;
          });
        }
      }
      const n = Math.round(duracaoDe(p) * FPS);
      const quadros = new Map<string, CanvasImageSource>();
      for (let f = 0; f < n; f++, feito++) {
        if (cancelado()) throw new Error('cancelado');
        const t = f / FPS;
        for (const [id, pegar] of fontes) {
          const q = await pegar(tempoDoVideo(p.elementos.find((e) => e.id === id) as Imagem, t));
          if (q) quadros.set(id, q);
        }
        ctx.setTransform(W / d.largura, 0, 0, H / d.altura, 0, 0);
        desenharPaginaEm(ctx, p, d.largura, d.altura, t, quadros);
        await g.quadro(canvas, feito);
        if (feito % 10 === 0) {
          aoProgresso(feito / total, `Gravando o vídeo… ${Math.round((feito / total) * 100)}%`);
          await new Promise((r) => setTimeout(r));
        }
      }
    }
    return await g.terminar();
  } catch (e) {
    g.cancelar();
    throw e;
  } finally {
    for (const a of abertos) a.fechar();
  }
}

// ---------- tocar na tela ----------
export async function tocadores(p: Pagina): Promise<Map<string, HTMLVideoElement>> {
  const m = new Map<string, HTMLVideoElement>();
  for (const e of p.elementos) {
    const im = e as Imagem;
    if (!im.video || e.oculto) continue;
    const v = await abrirVideo(await urlDoVideo(im.video.chave));
    v.muted = !im.video.som;
    m.set(e.id, v);
  }
  return m;
}
