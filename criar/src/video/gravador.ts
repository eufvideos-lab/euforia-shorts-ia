// Grava quadros de um canvas em MP4 (H.264 + AAC) ou, se o PC não tiver, WebM. Usado pelo Euforia Cut e pelo card animado do Elfig.
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Alvo } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmAlvo } from 'webm-muxer';
import { BLOCO_SOM, Som } from './som';

export type Gravado = { blob: Blob; ext: string; semAudio: boolean; somOpus: boolean };
export type Gravador = {
  quadro: (c: HTMLCanvasElement, f: number) => Promise<void>;
  terminar: () => Promise<Gravado>;
  cancelar: () => void;
};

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

export async function criarGravador(W: number, H: number, fps: number, audio: Som | null, mudo = false, aoSom?: (f: number) => void): Promise<Gravador> {
  if (typeof VideoEncoder === 'undefined') throw new Error('Este navegador não exporta vídeo. Use o Google Chrome atualizado.');
  const formato = await escolherFormato(W, H, fps);
  const taxa = audio?.taxa || 48000;
  let codAudio = audio ? await escolherAudio(formato.tipo, taxa) : null;
  // trilha muda só ajuda quando é AAC; em Opus ela pode fazer o aplicativo recusar o MP4
  if (mudo && codAudio?.mux !== 'aac') codAudio = null;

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
    for (let t = 0; t < audio.duracao && !erro; t += BLOCO_SOM) {
      const b = await audio.bloco(t, Math.min(BLOCO_SOM, audio.duracao - t));
      const L = b.getChannelData(0), R = b.numberOfChannels > 1 ? b.getChannelData(1) : L;
      for (let i = 0; i < b.length; i += taxa) {
        const n = Math.min(taxa, b.length - i);
        const dados = new Float32Array(n * 2);
        dados.set(L.subarray(i, i + n), 0);
        dados.set(R.subarray(i, i + n), n);
        const ad = new AudioData({ format: 'f32-planar', sampleRate: taxa, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((t + i / taxa) * 1e6), data: dados });
        ae.encode(ad);
        ad.close();
      }
      aoSom?.(Math.min(1, (t + BLOCO_SOM) / audio.duracao));
    }
    await ae.flush();
    ae.close();
  }

  return {
    async quadro(canvas, f) {
      if (erro) throw erro;
      const vf = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / fps), duration: Math.round(1e6 / fps) });
      ve.encode(vf, { keyFrame: f % (fps * 2) === 0 });
      vf.close();
      while (ve.encodeQueueSize > 8 && !erro) await new Promise((r) => setTimeout(r, 4));
    },
    async terminar() {
      if (erro) throw erro;
      await ve.flush();
      ve.close();
      if (erro) throw erro;
      muxer.finalize();
      return { blob: new Blob([muxer.target.buffer as ArrayBuffer], { type: formato.tipo === 'mp4' ? 'video/mp4' : 'video/webm' }), ext: formato.tipo, semAudio: !!audio && !mudo && !codAudio, somOpus: formato.tipo === 'mp4' && codAudio?.mux === 'opus' };
    },
    cancelar() {
      if (ve.state !== 'closed') ve.close();
    },
  };
}
