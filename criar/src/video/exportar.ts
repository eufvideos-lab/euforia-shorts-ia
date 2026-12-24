// Exporta o vídeo no próprio navegador (WebCodecs): MP4 H.264 + AAC quando o PC tem, senão WebM.
// Usa a placa de vídeo do computador quando existe; não precisa de servidor.
import { criarGravador } from './gravador';
import { ProjetoVideo, duracaoTotal, clipeEm, durClipe, inicios } from './modelo';
import { desenharQuadro, buscar, brollEm, Fontes } from './motor';
import { esperarImagens } from '../arte/render';
import { LeitorQuadros } from './leitor';

type Progresso = (fracao: number, texto: string) => void;

const cacheAudio = new Map<string, AudioBuffer | null>();

async function decodificar(url: string, ac: BaseAudioContext): Promise<AudioBuffer | null> {
  if (cacheAudio.has(url)) return cacheAudio.get(url)!;
  try {
    const buf = await (await fetch(url)).arrayBuffer();
    const a = await ac.decodeAudioData(buf);
    cacheAudio.set(url, a);
    return a;
  } catch {
    cacheAudio.set(url, null);
    return null;
  }
}

export async function mixarAudio(p: ProjetoVideo, urls: Map<string, string>, taxa = 48000): Promise<AudioBuffer | null> {
  const dur = duracaoTotal(p);
  if (dur <= 0) return null;
  const off = new OfflineAudioContext(2, Math.ceil(dur * taxa), taxa);
  let algum = false;
  const ini = inicios(p);
  for (let i = 0; i < p.principal.length; i++) {
    const c = p.principal[i];
    const m = p.midias.find((x) => x.id === c.midia);
    if (!m || m.tipo !== 'video' || c.volume <= 0) continue;
    const ab = await decodificar(urls.get(m.id)!, off);
    if (!ab) continue;
    const s = off.createBufferSource();
    s.buffer = ab;
    const g = off.createGain();
    g.gain.value = c.volume;
    s.connect(g).connect(off.destination);
    s.start(ini[i], c.ini, durClipe(c));
    algum = true;
  }
  for (const a of p.audios) {
    const ab = await decodificar(urls.get(a.midia)!, off);
    if (!ab || a.volume <= 0) continue;
    const s = off.createBufferSource();
    s.buffer = ab;
    const g = off.createGain();
    const d = a.fim - a.ini;
    g.gain.setValueAtTime(a.fadeIn > 0 ? 0 : a.volume, a.t0);
    if (a.fadeIn > 0) g.gain.linearRampToValueAtTime(a.volume, a.t0 + a.fadeIn);
    if (a.fadeOut > 0) {
      g.gain.setValueAtTime(a.volume, Math.max(a.t0, a.t0 + d - a.fadeOut));
      g.gain.linearRampToValueAtTime(0, a.t0 + d);
    }
    s.connect(g).connect(off.destination);
    s.start(a.t0, a.ini, d);
    algum = true;
  }
  if (!algum) return null;
  return off.startRendering();
}

export async function exportarVideo(p: ProjetoVideo, urls: Map<string, string>, aoProgresso: Progresso, cancelado: () => boolean): Promise<{ blob: Blob; ext: string; semAudio: boolean }> {
  if (typeof VideoEncoder === 'undefined') throw new Error('Este navegador não exporta vídeo. Use o Google Chrome atualizado.');
  const W = p.largura % 2 ? p.largura + 1 : p.largura;
  const H = p.altura % 2 ? p.altura + 1 : p.altura;
  const fps = p.fps || 30;
  const dur = duracaoTotal(p);
  if (dur <= 0) throw new Error('A linha do tempo está vazia.');
  const total = Math.max(1, Math.round(dur * fps));

  aoProgresso(0, 'Juntando o áudio…');
  const audio = await mixarAudio(p, urls);
  const g = await criarGravador(W, H, fps, audio);

  // fontes próprias da exportação (não mexe na prévia)
  const fontes: Fontes = { videos: new Map(), imagens: new Map(), quadros: new Map() };
  const leitores = new Map<string, LeitorQuadros>();
  const usadas = new Set(p.principal.map((c) => c.midia));
  // B-roll ganha leitor próprio (mesmo que o vídeo também esteja na linha principal)
  const comBroll = new Set(p.extras.filter((e) => e.broll).map((e) => e.broll!.midia));
  for (const id of comBroll) {
    const m = p.midias.find((x) => x.id === id);
    const url = urls.get(id);
    if (!m || !url) continue;
    if (m.tipo === 'imagem') {
      if (!usadas.has(id)) usadas.add(id); // imagem entra pelo caminho normal abaixo
      continue;
    }
    try {
      const l = new LeitorQuadros(await (await fetch(url)).blob());
      await l.abrir();
      leitores.set('broll:' + id, l);
    } catch (e) {
      console.info('[exportar] b-roll pelo caminho lento', m.nome, e);
      const v = document.createElement('video');
      v.muted = true;
      v.preload = 'auto';
      v.src = url;
      await new Promise((ok) => { v.onloadeddata = ok; v.onerror = ok; setTimeout(ok, 8000); });
      fontes.videos.set('brollv:' + id, v);
    }
  }
  for (const m of p.midias) {
    const url = urls.get(m.id);
    if (!url || !usadas.has(m.id)) continue;
    if (m.tipo === 'video') {
      // caminho rápido (MP4/MOV): decodifica em sequência
      try {
        aoProgresso(0, 'Abrindo ' + m.nome + '…');
        const l = new LeitorQuadros(await (await fetch(url)).blob());
        await l.abrir();
        leitores.set(m.id, l);
        continue;
      } catch (e) {
        console.info('[exportar] caminho lento para', m.nome, e);
      }
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.src = url;
      await new Promise((ok) => {
        v.onloadeddata = ok;
        v.onerror = ok;
        setTimeout(ok, 8000);
      });
      fontes.videos.set(m.id, v);
    } else if (m.tipo === 'imagem') {
      const i = new Image();
      i.src = url;
      await i.decode().catch(() => null);
      fontes.imagens.set(m.id, i);
    }
  }
  const srcs: string[] = [];
  for (const e of p.extras) if (e.el.tipo === 'imagem') srcs.push(e.el.src, e.el.mascara || '');
  await esperarImagens(srcs);
  await document.fonts.ready;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const t0 = performance.now();
  const med = { busca: 0, desenho: 0, codif: 0 };
  for (let f = 0; f < total; f++) {
    let tm = performance.now();
    if (cancelado()) {
      g.cancelar();
      for (const l of leitores.values()) l.fechar();
      throw new Error('cancelado');
    }
    const t = f / fps;
    const a = clipeEm(p, t);
    if (a) {
      const m = p.midias.find((x) => x.id === a.clipe.midia);
      const l = m ? leitores.get(m.id) : null;
      fontes.quadros!.clear();
      if (l) {
        const q = await l.quadroEm(a.local);
        if (q) fontes.quadros!.set(m!.id, l.paraDesenho(q));
      } else {
        const v = m && m.tipo === 'video' ? fontes.videos.get(m.id) : null;
        if (v) await buscar(v, Math.min(a.local, (v.duration || a.local) - 0.001));
      }
    }
    const br = brollEm(p, t);
    for (const k of [...fontes.videos.keys()]) if (k.startsWith('broll:')) fontes.videos.delete(k);
    if (br && br.broll) {
      const local = br.broll.ini + (t - br.t0);
      const lb = leitores.get('broll:' + br.broll.midia);
      if (lb) {
        const q = await lb.quadroEm(local);
        if (q) fontes.quadros!.set('broll:' + br.id, lb.paraDesenho(q));
      } else {
        const v = fontes.videos.get('brollv:' + br.broll.midia);
        if (v) {
          await buscar(v, Math.min(local, (v.duration || local) - 0.001));
          fontes.videos.set('broll:' + br.id, v);
        }
      }
    }
    med.busca += performance.now() - tm;
    tm = performance.now();
    desenharQuadro(ctx, p, t, fontes);
    med.desenho += performance.now() - tm;
    tm = performance.now();
    await g.quadro(canvas, f);
    med.codif += performance.now() - tm;
    if (f % 5 === 0) {
      const passou = (performance.now() - t0) / 1000;
      const falta = (passou / (f + 1)) * (total - f - 1);
      aoProgresso(f / total, `Gerando o vídeo… ${Math.round((f / total) * 100)}% (falta ~${falta < 60 ? Math.ceil(falta) + ' s' : Math.ceil(falta / 60) + ' min'})`);
    }
  }
  const saida = await g.terminar();
  console.info('[exportar] ms por quadro', { busca: med.busca / total, desenho: med.desenho / total, codificar: med.codif / total, total: (performance.now() - t0) / total });
  for (const l of leitores.values()) l.fechar();
  for (const v of fontes.videos.values()) {
    v.removeAttribute('src');
    v.load();
  }
  aoProgresso(1, 'Pronto');
  return saida;
}
