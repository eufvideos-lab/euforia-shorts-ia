// Som do projeto em blocos: lê só o pedaço que precisa de cada arquivo, então podcast de horas não estoura a memória.
import { createFile, MP4BoxBuffer } from 'mp4box';
import type { ProjetoVideo } from './modelo';
import { durClipe, duracaoTotal, inicios, velDe } from './modelo';
import { PASSO_VOLUME } from './cortes';

export interface FonteAudio {
  duracao: number;
  trecho(de: number, dur: number): Promise<AudioBuffer | null>;
}

type Amostra = { offset: number; size: number; t: number; dur: number };

// MP4/MOV: acha o áudio AAC pelo índice do arquivo e decodifica só o trecho pedido.
class AudioMp4 implements FonteAudio {
  duracao = 0;
  private amostras: Amostra[] = [];
  private config!: AudioDecoderConfig;
  private janela: { ini: number; buf: ArrayBuffer } | null = null;
  constructor(private arquivo: Blob) {}

  async abrir() {
    if (typeof AudioDecoder === 'undefined') throw new Error('sem AudioDecoder');
    const mp4 = createFile();
    let info: any = null;
    let erro: any = null;
    mp4.onReady = (i: any) => (info = i);
    mp4.onError = (e: any) => (erro = e);
    const BLOCO = 4 * 1024 * 1024;
    for (let pos = 0; !info && !erro && pos < this.arquivo.size; ) {
      const ab = (await this.arquivo.slice(pos, pos + BLOCO).arrayBuffer()) as MP4BoxBuffer;
      ab.fileStart = pos;
      const pede = mp4.appendBuffer(ab, pos + BLOCO >= this.arquivo.size);
      pos = pede > pos ? pede : pos + BLOCO;
    }
    const ta = info?.audioTracks?.[0];
    if (!ta || info.isFragmented) throw new Error('sem trilha de áudio no índice');
    const trak: any = mp4.getTrackById(ta.id);
    const entrada = trak.mdia.minf.stbl.stsd.entries[0];
    const asc = entrada.esds?.esd?.findDescriptor?.(4)?.findDescriptor?.(5)?.data;
    this.config = { codec: ta.codec, sampleRate: ta.audio.sample_rate, numberOfChannels: ta.audio.channel_count, ...(asc ? { description: new Uint8Array(asc) } : {}) };
    if (!(await AudioDecoder.isConfigSupported(this.config)).supported) throw new Error('áudio não suportado: ' + ta.codec);
    let inicio = 0;
    const ed = trak.edts?.elst?.entries?.find((e: any) => e.media_time >= 0);
    if (ed) inicio = ed.media_time / ta.timescale;
    this.amostras = mp4.getTrackSamplesInfo(ta.id).map((s: any) => ({ offset: s.offset, size: s.size, t: s.cts / s.timescale - inicio, dur: s.duration / s.timescale }));
    const u = this.amostras[this.amostras.length - 1];
    if (!u) throw new Error('trilha de áudio vazia');
    this.duracao = u.t + u.dur;
  }

  private async bytes(a: Amostra) {
    const j = this.janela;
    if (j && a.offset >= j.ini && a.offset + a.size <= j.ini + j.buf.byteLength) return new Uint8Array(j.buf, a.offset - j.ini, a.size);
    const buf = await this.arquivo.slice(a.offset, a.offset + Math.max(a.size, 8 * 1024 * 1024)).arrayBuffer();
    this.janela = { ini: a.offset, buf };
    return new Uint8Array(buf, 0, a.size);
  }

  async trecho(de: number, dur: number) {
    const ate = Math.min(this.duracao, de + dur);
    if (ate <= de) return null;
    let i = 0, f = this.amostras.length;
    while (i < f) {
      const m = (i + f) >> 1;
      this.amostras[m].t + this.amostras[m].dur <= de ? (i = m + 1) : (f = m);
    }
    i = Math.max(0, i - 2); // o AAC precisa dos quadros anteriores para começar limpo
    let saida: AudioBuffer | null = null;
    let erro: any = null;
    const dec = new AudioDecoder({
      error: (e) => (erro = e),
      output: (d) => {
        const taxa = d.sampleRate;
        if (!saida) saida = new AudioBuffer({ length: Math.max(1, Math.ceil((ate - de) * taxa)), sampleRate: taxa, numberOfChannels: Math.min(2, d.numberOfChannels) });
        const pos = Math.round((d.timestamp / 1e6 - de) * taxa);
        const tmp = new Float32Array(d.numberOfFrames);
        for (let c = 0; c < saida.numberOfChannels; c++) {
          d.copyTo(tmp, { planeIndex: c, format: 'f32-planar' });
          const corte = Math.max(0, -pos), n = Math.min(tmp.length - corte, saida.length - Math.max(0, pos));
          if (n > 0) saida.copyToChannel(tmp.subarray(corte, corte + n), c, Math.max(0, pos));
        }
        d.close();
      },
    });
    dec.configure(this.config);
    for (; i < this.amostras.length && this.amostras[i].t < ate; i++) {
      const a = this.amostras[i];
      dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(a.t * 1e6), duration: Math.round(a.dur * 1e6), data: await this.bytes(a) }));
      while (dec.decodeQueueSize > 200 && !erro) await new Promise((r) => setTimeout(r, 2));
    }
    await dec.flush().catch((e) => (erro = erro || e));
    if (dec.state !== 'closed') dec.close();
    if (erro) throw erro;
    return saida;
  }
}

// Outros formatos (MP3, WAV, M4A diferente): decodifica inteiro.
class AudioInteiro implements FonteAudio {
  constructor(private ab: AudioBuffer) {}
  get duracao() {
    return this.ab.duration;
  }
  async trecho(de: number, dur: number) {
    const { sampleRate: taxa, numberOfChannels: n } = this.ab;
    const i = Math.round(de * taxa), tam = Math.min(this.ab.length - i, Math.round(dur * taxa));
    if (tam <= 0) return null;
    const o = new AudioBuffer({ length: tam, sampleRate: taxa, numberOfChannels: Math.min(2, n) });
    for (let c = 0; c < o.numberOfChannels; c++) o.copyToChannel(this.ab.getChannelData(c).subarray(i, i + tam), c);
    return o;
  }
}

const abertas = new Map<string, Promise<FonteAudio | null>>();
export function fonteDe(url: string): Promise<FonteAudio | null> {
  let f = abertas.get(url);
  if (!f) {
    f = (async () => {
      const blob = await (await fetch(url)).blob();
      try {
        const m = new AudioMp4(blob);
        await m.abrir();
        await m.trecho(0, 0.1);
        return m;
      } catch {
        try {
          return new AudioInteiro(await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await blob.arrayBuffer()));
        } catch {
          return null; // sem som
        }
      }
    })();
    abertas.set(url, f);
  }
  return f;
}

// Muda a velocidade sem mudar o tom da voz (WSOLA): cola janelas de 40 ms escolhendo o ponto que encaixa melhor.
export function esticar(ab: AudioBuffer, vel: number): AudioBuffer {
  if (Math.abs(vel - 1) < 0.001) return ab;
  const taxa = ab.sampleRate, H = Math.round(taxa * 0.02), N = H * 2, D = Math.round(taxa * 0.012);
  const total = Math.max(1, Math.round(ab.length / vel));
  const o = new AudioBuffer({ length: total, sampleRate: taxa, numberOfChannels: ab.numberOfChannels });
  const canais = Array.from({ length: ab.numberOfChannels }, (_, c) => ab.getChannelData(c));
  const saidas = canais.map((_, c) => o.getChannelData(c));
  const guia = canais[0];
  const jan = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  let natural = -1; // onde a janela anterior continuaria
  for (let k = 0; ; k++) {
    const s = k * H - H;
    if (s >= total) break;
    let pos = Math.round(Math.max(0, s) * vel);
    if (natural >= 0) {
      let melhor = -Infinity, alvo = pos;
      for (let d = -D; d <= D; d += 4) {
        const q = pos + d;
        if (q < 0 || q + H >= guia.length || natural + H >= guia.length) continue;
        let soma = 0, e = 1e-6;
        for (let i = 0; i < H; i += 6) {
          soma += guia[natural + i] * guia[q + i];
          e += guia[q + i] * guia[q + i];
        }
        const nota = soma / Math.sqrt(e);
        if (nota > melhor) {
          melhor = nota;
          alvo = q;
        }
      }
      pos = alvo;
    }
    for (let c = 0; c < canais.length; c++) {
      const de = canais[c], para = saidas[c];
      for (let i = 0; i < N; i++) {
        const y = s + i;
        if (y >= 0 && y < total && pos + i < de.length) para[y] += de[pos + i] * jan[i];
      }
    }
    natural = pos + H;
  }
  return o;
}

export interface Som {
  taxa: number;
  duracao: number;
  bloco(de: number, dur: number): Promise<AudioBuffer>;
}

export const BLOCO_SOM = 20; // s

// O som do projeto pronto (fala, volumes, velocidade e música), pedido bloco a bloco. null = projeto sem som.
export async function somDoProjeto(p: ProjetoVideo, urls: Map<string, string>, taxa = 48000, canais = 2): Promise<Som | null> {
  const duracao = duracaoTotal(p);
  if (duracao <= 0) return null;
  type Peca = { t0: number; dur: number; tocar: (off: OfflineAudioContext, de: number, a: number, b: number) => Promise<void> };
  const pecas: Peca[] = [];
  const ini = inicios(p);
  const E = 0.012; // emenda curta entre blocos e entre cortes, para não estalar
  for (let i = 0; i < p.principal.length; i++) {
    const c = p.principal[i];
    const m = p.midias.find((x) => x.id === c.midia);
    const u = m && urls.get(m.id);
    if (!m || !u || m.tipo !== 'video' || c.volume <= 0) continue;
    const f = await fonteDe(u);
    if (!f) continue;
    const v = velDe(c), t0 = ini[i], dur = durClipe(c);
    pecas.push({ t0, dur, tocar: async (off, de, a, b) => {
      // pega um tico a mais dos dois lados quando o clipe continua no outro bloco
      const segueA = a > t0 + 0.001, segueB = b < t0 + dur - 0.001;
      // com a velocidade mudada os blocos não casam na amostra exata: a emenda é um respiro de 3 ms
      const ea = segueA && v === 1 ? E : 0, eb = segueB && v === 1 ? E : 0;
      const Fa = segueA ? 0.003 : E, Fb = segueB ? 0.003 : E;
      const bruto = await f.trecho(c.ini + (a - ea - t0) * v, (b - a + ea + eb) * v);
      if (!bruto) return;
      const s = off.createBufferSource(), g = off.createGain();
      s.buffer = esticar(bruto, v);
      const x = a - de, y = b - de;
      if (ea) {
        g.gain.setValueAtTime(c.volume, 0);
      } else {
        g.gain.setValueAtTime(0, x);
        g.gain.linearRampToValueAtTime(c.volume, x + Fa);
      }
      if (!eb) {
        g.gain.setValueAtTime(c.volume, Math.max(x + Fa, y - Fb));
        g.gain.linearRampToValueAtTime(0, y);
      }
      s.connect(g).connect(off.destination);
      ea ? s.start(0, ea) : s.start(x);
    } });
  }
  for (const a of p.audios) {
    const u = urls.get(a.midia);
    const f = u && a.volume > 0 ? await fonteDe(u) : null;
    if (!f) continue;
    const dur = a.fim - a.ini;
    pecas.push({ t0: a.t0, dur, tocar: async (off, de, x, y) => {
      const bruto = await f.trecho(a.ini + (x - a.t0), y - x);
      if (!bruto) return;
      const s = off.createBufferSource(), g = off.createGain();
      s.buffer = bruto;
      const vol = (t: number) => a.volume * (a.fadeIn > 0 ? Math.min(1, Math.max(0, (t - a.t0) / a.fadeIn)) : 1) * (a.fadeOut > 0 ? Math.min(1, Math.max(0, (a.t0 + dur - t) / a.fadeOut)) : 1);
      g.gain.setValueAtTime(vol(x), x - de);
      // pontos onde a entrada ou a saída suave muda de rumo
      for (const t of [a.t0 + a.fadeIn, a.t0 + dur - a.fadeOut, y].sort((m, n) => m - n)) if (t > x + 0.001 && t <= y) g.gain.linearRampToValueAtTime(vol(t), t - de);
      s.connect(g).connect(off.destination);
      s.start(x - de);
    } });
  }
  if (!pecas.length) return null;
  return {
    taxa,
    duracao,
    async bloco(de, dur) {
      const off = new OfflineAudioContext(canais, Math.max(1, Math.round(dur * taxa)), taxa);
      for (const q of pecas) {
        const a = Math.max(de, q.t0), b = Math.min(de + dur, q.t0 + q.dur);
        if (b - a > 0.001) await q.tocar(off, de, a, b);
      }
      return off.startRendering();
    },
  };
}

// o som inteiro em mono, para a legenda automática
export async function somMono(s: Som, aoProgresso?: (f: number) => void): Promise<Float32Array> {
  const o = new Float32Array(Math.ceil(s.duracao * s.taxa));
  for (let t = 0; t < s.duracao; t += BLOCO_SOM) {
    const b = await s.bloco(t, Math.min(BLOCO_SOM, s.duracao - t));
    const i = Math.round(t * s.taxa);
    o.set(b.getChannelData(0).subarray(0, o.length - i), i);
    aoProgresso?.(Math.min(1, (t + BLOCO_SOM) / s.duracao));
  }
  return o;
}

// Volume do arquivo a cada 20 ms (para o desenho da onda, achar pausas e nivelar o som).
const volumes = new Map<string, Promise<Float32Array | null>>();
export function volumeDe(url: string): Promise<Float32Array | null> {
  let v = volumes.get(url);
  if (!v) {
    v = (async () => {
      const f = await fonteDe(url);
      if (!f) return null;
      const o = new Float32Array(Math.ceil(f.duracao / PASSO_VOLUME));
      for (let t = 0; t < f.duracao; t += BLOCO_SOM) {
        const b = await f.trecho(t, BLOCO_SOM).catch(() => null);
        if (!b) continue;
        const d = b.getChannelData(0), passo = b.sampleRate * PASSO_VOLUME, i0 = Math.round(t / PASSO_VOLUME);
        for (let k = 0; k * passo < d.length && i0 + k < o.length; k++) {
          let soma = 0, n = 0;
          for (let j = Math.round(k * passo); j < Math.min(d.length, (k + 1) * passo); j += 4, n++) soma += d[j] * d[j];
          o[i0 + k] = Math.sqrt(soma / Math.max(1, n));
        }
        await new Promise((r) => setTimeout(r)); // deixa a tela respirar
      }
      return o;
    })();
    volumes.set(url, v);
  }
  return v;
}

export function ondaDe(vol: Float32Array): number[] {
  const n = Math.min(4000, Math.max(50, Math.round(vol.length / 5)));
  const o = Array.from({ length: n }, (_, i) => {
    let m = 0;
    for (let j = Math.floor((i * vol.length) / n); j < ((i + 1) * vol.length) / n; j++) m = Math.max(m, vol[j] || 0);
    return m;
  });
  const max = Math.max(0.001, ...o);
  return o.map((v) => Math.round((v / max) * 100) / 100);
}

// Quanto aumentar ou baixar este trecho para a fala ficar no volume padrão (-16 dB de média nas partes faladas, sem estourar nos picos).
export function ganhoParaNivelar(vol: Float32Array, ini: number, fim: number): number {
  const parte = vol.subarray(Math.floor(ini / PASSO_VOLUME), Math.ceil(fim / PASSO_VOLUME));
  const ord = Float32Array.from(parte).sort();
  const alto = ord[Math.floor(ord.length * 0.95)] || 0;
  if (alto < 0.001) return 1;
  const falas = ord.filter((v) => v > alto * 0.2);
  const rms = Math.sqrt(falas.reduce((s, v) => s + v * v, 0) / falas.length);
  return Math.max(0.2, Math.min(2, 0.16 / rms, 0.4 / ord[ord.length - 1]));
}

// ao sair do editor: solta os arquivos e os sons abertos
export function esquecerSom() {
  abertas.clear();
  volumes.clear();
}
