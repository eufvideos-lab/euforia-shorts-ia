// Exporta o vídeo no próprio navegador (WebCodecs): MP4 H.264 + AAC quando o PC tem, senão WebM.
// Usa a placa de vídeo do computador quando existe; não precisa de servidor.
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Alvo } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmAlvo } from 'webm-muxer';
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

async function escolherFormato(W: number, H: number, fps: number) {
  const bitrate = Math.round(W * H * fps * 0.17); // ~10 Mbps em 1080p30
  const opcoes = [
    { tipo: 'mp4', codec: 'avc1.640028', avc: { format: 'avc' } },
    { tipo: 'mp4', codec: 'avc1.4d0028', avc: { format: 'avc' } },
    { tipo: 'mp4', codec: 'avc1.42003e', avc: { format: 'avc' } },
    { tipo: 'webm', codec: 'vp09.00.40.08' },
    { tipo: 'webm', codec: 'vp8' },
  ];
  for (const o of opcoes) {
    for (const hw of ['prefer-hardware', 'no-preference'] as const) {
      const cfg: any = { codec: o.codec, width: W, height: H, bitrate, framerate: fps, hardwareAcceleration: hw, ...(o.avc ? { avc: o.avc } : {}) };
      try {
        const s = await VideoEncoder.isConfigSupported(cfg);
        if (s.supported) return { tipo: o.tipo as 'mp4' | 'webm', cfg };
      } catch {}
    }
  }
  throw new Error('Este navegador não consegue gerar vídeo. Use o Google Chrome atualizado.');
}

async function escolherAudio(tipo: 'mp4' | 'webm', taxa: number) {
  const lista = tipo === 'mp4' ? [{ codec: 'mp4a.40.2', mux: 'aac' }, { codec: 'opus', mux: 'opus' }] : [{ codec: 'opus', mux: 'A_OPUS' }];
  for (const l of lista) {
    try {
      const s = await AudioEncoder.isConfigSupported({ codec: l.codec, sampleRate: taxa, numberOfChannels: 2, bitrate: 192000 });
      if (s.supported) return l;
    } catch {}
  }
  return null;
}

export async function exportarVideo(p: ProjetoVideo, urls: Map<string, string>, aoProgresso: Progresso, cancelado: () => boolean): Promise<{ blob: Blob; ext: string; semAudio: boolean }> {
  if (typeof VideoEncoder === 'undefined') throw new Error('Este navegador não exporta vídeo. Use o Google Chrome atualizado.');
  const W = p.largura % 2 ? p.largura + 1 : p.largura;
  const H = p.altura % 2 ? p.altura + 1 : p.altura;
  const fps = p.fps || 30;
  const dur = duracaoTotal(p);
  if (dur <= 0) throw new Error('A linha do tempo está vazia.');
  const total = Math.max(1, Math.round(dur * fps));

  aoProgresso(0, 'Preparando…');
  const formato = await escolherFormato(W, H, fps);
  const taxa = 48000;
  aoProgresso(0, 'Juntando o áudio…');
  const audio = await mixarAudio(p, urls, taxa);
  const codAudio = audio ? await escolherAudio(formato.tipo, taxa) : null;

  let muxer: any;
  if (formato.tipo === 'mp4') {
    muxer = new Mp4Muxer({
      target: new Mp4Alvo(),
      video: { codec: 'avc', width: W, height: H, frameRate: fps },
      ...(codAudio ? { audio: { codec: codAudio.mux as any, numberOfChannels: 2, sampleRate: taxa } } : {}),
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
  } else {
    muxer = new WebmMuxer({
      target: new WebmAlvo(),
      video: { codec: formato.cfg.codec.startsWith('vp09') ? 'V_VP9' : 'V_VP8', width: W, height: H, frameRate: fps },
      ...(codAudio ? { audio: { codec: 'A_OPUS', numberOfChannels: 2, sampleRate: taxa } } : {}),
      firstTimestampBehavior: 'offset',
    });
  }

  let erro: any = null;
  const ve = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => (erro = e) });
  ve.configure(formato.cfg);

  // áudio primeiro (rápido)
  if (audio && codAudio) {
    const ae = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => (erro = e) });
    ae.configure({ codec: codAudio.codec, sampleRate: taxa, numberOfChannels: 2, bitrate: 192000 });
    const L = audio.getChannelData(0), R = audio.numberOfChannels > 1 ? audio.getChannelData(1) : audio.getChannelData(0);
    const bloco = taxa; // 1 s
    for (let i = 0; i < audio.length; i += bloco) {
      const n = Math.min(bloco, audio.length - i);
      const dados = new Float32Array(n * 2);
      dados.set(L.subarray(i, i + n), 0);
      dados.set(R.subarray(i, i + n), n);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: taxa, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / taxa) * 1e6), data: dados });
      ae.encode(ad);
      ad.close();
    }
    await ae.flush();
    ae.close();
  }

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
      ve.close();
      for (const l of leitores.values()) l.fechar();
      throw new Error('cancelado');
    }
    if (erro) throw erro;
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
    const vf = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / fps), duration: Math.round(1e6 / fps) });
    ve.encode(vf, { keyFrame: f % (fps * 2) === 0 });
    vf.close();
    while (ve.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 4));
    med.codif += performance.now() - tm;
    if (f % 5 === 0) {
      const passou = (performance.now() - t0) / 1000;
      const falta = (passou / (f + 1)) * (total - f - 1);
      aoProgresso(f / total, `Gerando o vídeo… ${Math.round((f / total) * 100)}% (falta ~${falta < 60 ? Math.ceil(falta) + ' s' : Math.ceil(falta / 60) + ' min'})`);
    }
  }
  await ve.flush();
  ve.close();
  if (erro) throw erro;
  console.info('[exportar] ms por quadro', { busca: med.busca / total, desenho: med.desenho / total, codificar: med.codif / total, total: (performance.now() - t0) / total });
  muxer.finalize();
  const buf = muxer.target.buffer as ArrayBuffer;
  for (const l of leitores.values()) l.fechar();
  for (const v of fontes.videos.values()) {
    v.removeAttribute('src');
    v.load();
  }
  aoProgresso(1, 'Pronto');
  return { blob: new Blob([buf], { type: formato.tipo === 'mp4' ? 'video/mp4' : 'video/webm' }), ext: formato.tipo, semAudio: !!audio && !codAudio };
}
