// Leitor rápido de quadros para exportar: lê o MP4/MOV direto (mp4box) e decodifica com WebCodecs,
// em sequência, sem "pular" o vídeo quadro a quadro (que é lento). Se o arquivo não servir, a exportação
// usa o caminho antigo (buscar no <video>).
import { createFile, DataStream, MP4BoxBuffer } from 'mp4box';

type Amostra = { offset: number; size: number; cts: number; dts: number; dur: number; sync: boolean };

export class LeitorQuadros {
  private amostras: Amostra[] = [];
  private config!: VideoDecoderConfig;
  private dec: VideoDecoder | null = null;
  private quadros: VideoFrame[] = [];
  girar: 0 | 90 | 180 | 270 = 0;
  private tela: OffscreenCanvas | null = null;

  // o quadro pronto para desenhar, já em pé (gira quando o vídeo é de celular)
  paraDesenho(q: VideoFrame): CanvasImageSource {
    if (!this.girar) return q;
    const w = q.displayWidth, h = q.displayHeight;
    const lado = this.girar === 180 ? [w, h] : [h, w];
    if (!this.tela || this.tela.width !== lado[0] || this.tela.height !== lado[1]) this.tela = new OffscreenCanvas(lado[0], lado[1]);
    const c = this.tela.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.translate(lado[0] / 2, lado[1] / 2);
    c.rotate((this.girar * Math.PI) / 180);
    c.drawImage(q, -w / 2, -h / 2, w, h);
    return this.tela;
  }
  private prox = 0; // próxima amostra (ordem de decodificação) a enviar
  private ultimoPedido = -1;
  private janela: { ini: number; buf: ArrayBuffer } | null = null;
  private espera: (() => void) | null = null;
  private terminou = false;
  private erro: any = null;
  largura = 0;
  altura = 0;

  constructor(private arquivo: Blob) {}

  async abrir() {
    if (typeof VideoDecoder === 'undefined') throw new Error('sem WebCodecs');
    const mp4 = createFile();
    let info: any = null;
    mp4.onReady = (i: any) => (info = i);
    mp4.onError = (e: any) => (this.erro = e);
    let pos = 0;
    const tam = this.arquivo.size;
    const BLOCO = 4 * 1024 * 1024;
    while (!info && pos < tam && !this.erro) {
      const ab = (await this.arquivo.slice(pos, pos + BLOCO).arrayBuffer()) as MP4BoxBuffer;
      ab.fileStart = pos;
      const pede = mp4.appendBuffer(ab, pos + BLOCO >= tam);
      pos = pede > pos ? pede : pos + BLOCO;
    }
    if (!info) throw new Error('não achei o índice do MP4');
    if (info.isFragmented) {
      // MP4 fragmentado (OBS, alguns gravadores): lê o resto do arquivo para montar o índice de todos os quadros
      if (tam > 1.5 * 1024 * 1024 * 1024) throw new Error('MP4 fragmentado muito grande (usa o caminho antigo)');
      while (pos < tam && !this.erro) {
        const ab = (await this.arquivo.slice(pos, pos + BLOCO).arrayBuffer()) as MP4BoxBuffer;
        ab.fileStart = pos;
        const pede = mp4.appendBuffer(ab, pos + BLOCO >= tam);
        pos = pede > pos ? pede : pos + BLOCO;
      }
      mp4.flush();
    }
    const tv = info.videoTracks?.[0];
    if (!tv) throw new Error('sem trilha de vídeo');
    const m = tv.matrix ? Array.from(tv.matrix as ArrayLike<number>) : null;
    if (m && (m[1] !== 0 || m[3] !== 0 || m[0] < 0 || m[4] < 0)) {
      // vídeo de celular gravado em pé: a trilha vem deitada e a matriz manda girar
      const ang = Math.round((Math.atan2(m[1], m[0]) * 180) / Math.PI);
      const det = m[0] * m[4] - m[1] * m[3];
      const g = ((ang % 360) + 360) % 360;
      if (det <= 0 || ![90, 180, 270].includes(g)) throw new Error('vídeo espelhado (usa o caminho antigo)');
      this.girar = g as 90 | 180 | 270;
    }
    const trak: any = mp4.getTrackById(tv.id);
    const entry = trak.mdia.minf.stbl.stsd.entries[0];
    const caixa = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
    let descricao: Uint8Array | undefined;
    if (caixa) {
      const ds = new DataStream(undefined, 0, (DataStream as any).BIG_ENDIAN);
      caixa.write(ds);
      descricao = new Uint8Array(ds.buffer, 8);
    }
    this.largura = tv.video?.width || tv.track_width;
    this.altura = tv.video?.height || tv.track_height;
    this.config = { codec: tv.codec, codedWidth: this.largura, codedHeight: this.altura, description: descricao, hardwareAcceleration: 'prefer-hardware' } as any;
    let ok = await VideoDecoder.isConfigSupported(this.config).catch(() => ({ supported: false }) as any);
    if (!ok.supported) {
      (this.config as any).hardwareAcceleration = 'no-preference';
      ok = await VideoDecoder.isConfigSupported(this.config).catch(() => ({ supported: false }) as any);
    }
    if (!ok.supported) throw new Error('codec não suportado: ' + tv.codec);
    const lista = mp4.getTrackSamplesInfo(tv.id);
    // lista de edição (edts/elst): celulares e x264 com B-frames começam a mídia um pouco depois do zero
    let inicio = 0;
    const ed = trak.edts?.elst?.entries?.find((e: any) => e.media_time >= 0);
    if (ed) inicio = ed.media_time / (tv.timescale || 1);
    this.amostras = lista.map((s: any) => ({ offset: s.offset, size: s.size, cts: s.cts / s.timescale - inicio, dts: s.dts / s.timescale - inicio, dur: s.duration / s.timescale, sync: s.is_sync }));
    if (!this.amostras.length) throw new Error('vídeo sem quadros');
    // MP4 fragmentado (OBS, alguns gravadores): o índice não tem todos os quadros → caminho antigo
    const ultimo = Math.max(...this.amostras.slice(-50).map((a) => a.cts));
    const duracao = (tv.duration || info.duration) / (tv.timescale || info.timescale);
    if (duracao > 0 && ultimo < duracao - 1.5) throw new Error('MP4 fragmentado (usa o caminho antigo)');
  }

  private novoDecoder() {
    this.fecharQuadros();
    if (this.dec && this.dec.state !== 'closed') this.dec.close();
    this.terminou = false;
    this.dec = new VideoDecoder({
      output: (f) => {
        this.quadros.push(f);
        this.quadros.sort((a, b) => a.timestamp - b.timestamp);
        this.acordar();
      },
      error: (e) => {
        this.erro = e;
        this.acordar();
      },
    });
    this.dec.configure(this.config);
    this.dec.addEventListener('dequeue', () => this.acordar());
  }

  private acordar() {
    const e = this.espera;
    this.espera = null;
    e && e();
  }

  private esperar(ms = 50) {
    return new Promise<void>((ok) => {
      this.espera = ok;
      setTimeout(() => {
        if (this.espera === ok) this.espera = null;
        ok();
      }, ms);
    });
  }

  private async bytes(a: Amostra): Promise<Uint8Array> {
    const j = this.janela;
    if (j && a.offset >= j.ini && a.offset + a.size <= j.ini + j.buf.byteLength) return new Uint8Array(j.buf, a.offset - j.ini, a.size);
    const tam = Math.max(a.size, 8 * 1024 * 1024);
    const buf = await this.arquivo.slice(a.offset, a.offset + tam).arrayBuffer();
    this.janela = { ini: a.offset, buf };
    return new Uint8Array(buf, 0, a.size);
  }

  private reiniciarEm(t: number) {
    // começa no quadro-chave anterior ao tempo pedido
    let k = 0;
    for (let i = 0; i < this.amostras.length; i++) if (this.amostras[i].sync && this.amostras[i].cts <= t + 1e-4) k = i;
    this.novoDecoder();
    this.prox = k;
  }

  private fecharQuadros() {
    for (const f of this.quadros) f.close();
    this.quadros = [];
  }

  // Quadro que aparece no tempo t (segundos). Não feche o quadro devolvido: o leitor cuida disso.
  async quadroEm(t: number): Promise<VideoFrame | null> {
    if (this.erro) throw this.erro;
    const tUs = t * 1e6;
    const atrasado = t < this.ultimoPedido - 1e-4;
    const primeiro = this.quadros[0];
    const longe = !this.dec || atrasado || (primeiro && primeiro.timestamp > tUs + 1) || (!primeiro && this.prox < this.amostras.length && this.amostras[this.prox].dts > t + 2.5);
    if (longe) this.reiniciarEm(t);
    this.ultimoPedido = t;
    for (let volta = 0; volta < 100000; volta++) {
      if (this.erro) throw this.erro;
      // descarta o que já passou
      while (this.quadros.length >= 2 && this.quadros[1].timestamp <= tUs + 1) this.quadros.shift()!.close();
      const q = this.quadros;
      if (q.length >= 2 && q[0].timestamp <= tUs + 1 && q[1].timestamp > tUs + 1) return q[0];
      if (this.terminou && q.length) return q[q.length - 1].timestamp <= tUs + 1 ? q[q.length - 1] : q[0];
      if (this.terminou) return null;
      if (this.prox < this.amostras.length) {
        if (this.dec!.decodeQueueSize > 12) {
          await this.esperar();
          continue;
        }
        const a = this.amostras[this.prox++];
        const dados = await this.bytes(a);
        this.dec!.decode(new EncodedVideoChunk({ type: a.sync ? 'key' : 'delta', timestamp: Math.round(a.cts * 1e6), duration: Math.round(a.dur * 1e6), data: dados }));
        if (this.quadros.length > 40) await this.esperar(1);
      } else {
        await this.dec!.flush().catch((e) => (this.erro = e));
        this.terminou = true;
      }
      if (volta % 4 === 3) await this.esperar(0);
    }
    return this.quadros[0] || null;
  }

  fechar() {
    this.fecharQuadros();
    if (this.dec && this.dec.state !== 'closed') this.dec.close();
    this.janela = null;
  }
}
