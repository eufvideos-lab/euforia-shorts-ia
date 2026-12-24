// Legenda automática: Whisper aberto rodando no próprio PC (transformers.js), sem custo por uso.
// O modelo baixa uma vez (~250 MB no "caprichado") e fica guardado no cache do navegador.
// Roda num worker para a tela não travar enquanto transcreve.

export type Palavra = { texto: string; t0: number; t1: number };
export type Qualidade = 'rapida' | 'caprichada';

const VERSAO = '4.3.2';
const MODELOS: Record<Qualidade, string> = {
  rapida: 'onnx-community/whisper-base_timestamped',
  caprichada: 'onnx-community/whisper-small_timestamped',
};

const CODIGO_WORKER = `
let asr = null, chave = '';
self.onmessage = async (ev) => {
  const { pcm, modelo, versao } = ev.data;
  try {
    const T = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@' + versao);
    T.env.allowLocalModels = false;
    if (!asr || chave !== modelo) {
      const arquivos = {};
      const progresso = (p) => {
        if (p.status === 'progress' && p.total) {
          arquivos[p.file] = [p.loaded, p.total];
          let a = 0, b = 0;
          for (const k in arquivos) { a += arquivos[k][0]; b += arquivos[k][1]; }
          self.postMessage({ tipo: 'baixando', f: b ? a / b : 0 });
        }
      };
      let dispositivo = 'wasm';
      try { if (self.navigator.gpu && (await self.navigator.gpu.requestAdapter())) dispositivo = 'webgpu'; } catch {}
      try {
        asr = await T.pipeline('automatic-speech-recognition', modelo, { dtype: dispositivo === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8', device: dispositivo, progress_callback: progresso });
      } catch (e) {
        if (dispositivo === 'wasm') throw e;
        asr = await T.pipeline('automatic-speech-recognition', modelo, { dtype: 'q8', device: 'wasm', progress_callback: progresso });
      }
      chave = modelo;
    }
    // em pedaços de 30 s, para mostrar o andamento e não estourar a memória em vídeo longo
    const taxa = 16000, passo = 30 * taxa, palavras = [];
    for (let ini = 0; ini < pcm.length; ini += passo) {
      self.postMessage({ tipo: 'ouvindo', f: ini / pcm.length });
      const pedaco = pcm.subarray(ini, Math.min(pcm.length, ini + passo));
      let pico = 0;
      for (let i = 0; i < pedaco.length; i += 160) pico = Math.max(pico, Math.abs(pedaco[i]));
      if (pico < 0.01) continue; // silêncio
      const r = await asr(pedaco, { language: 'portuguese', task: 'transcribe', return_timestamps: 'word' });
      const base = ini / taxa;
      for (const c of r.chunks || []) {
        const [a, b] = c.timestamp || [];
        if (a == null) continue;
        palavras.push({ texto: String(c.text).trim(), t0: base + a, t1: base + (b ?? a + 0.3) });
      }
    }
    self.postMessage({ tipo: 'pronto', palavras });
  } catch (e) {
    self.postMessage({ tipo: 'erro', msg: String((e && e.message) || e) });
  }
};
`;

let worker: Worker | null = null;

export function transcrever(audio: AudioBuffer, qualidade: Qualidade, aoProgresso: (fase: string, f: number) => void): Promise<Palavra[]> {
  // mono 16 kHz, o que o Whisper espera
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const d = audio.getChannelData(c);
    for (let i = 0; i < d.length; i++) mono[i] += d[i] / audio.numberOfChannels;
  }
  if (!worker) worker = new Worker(URL.createObjectURL(new Blob([CODIGO_WORKER], { type: 'text/javascript' })), { type: 'module' });
  const w = worker;
  return new Promise((ok, falha) => {
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.tipo === 'baixando') aoProgresso('Baixando o modelo (só na 1ª vez)', m.f);
      else if (m.tipo === 'ouvindo') aoProgresso('Ouvindo o áudio', m.f);
      else if (m.tipo === 'pronto') ok(m.palavras.filter((p: Palavra) => p.texto));
      else if (m.tipo === 'erro') falha(new Error(m.msg));
    };
    w.onerror = (e) => falha(new Error(e.message || 'erro no transcritor'));
    w.postMessage({ pcm: mono, modelo: MODELOS[qualidade], versao: VERSAO }, [mono.buffer]);
  });
}

export function pararTranscricao() {
  worker?.terminate();
  worker = null;
}

// Junta as palavras em blocos curtos de legenda, como a máquina faz:
// quebra em pausa, em fim de frase e no máximo de palavras/letras por bloco.
export function emBlocos(pal: Palavra[], maxPalavras = 4, maxLetras = 22): { texto: string; t0: number; t1: number; tempos: number[] }[] {
  const out: { texto: string; t0: number; t1: number; tempos: number[] }[] = [];
  let atual: Palavra[] = [];
  const fechar = () => {
    if (!atual.length) return;
    const t0 = atual[0].t0;
    out.push({ texto: atual.map((p) => p.texto.replace(/[.,;:…]+$/, '')).join(' '), t0, t1: atual[atual.length - 1].t1, tempos: atual.map((p) => Math.max(0, p.t0 - t0)) });
    atual = [];
  };
  for (const w of pal) {
    const prev = atual[atual.length - 1];
    const letras = atual.reduce((s, p) => s + p.texto.length + 1, 0) + w.texto.length;
    if (prev && (w.t0 - prev.t1 > 0.45 || atual.length >= maxPalavras || letras > maxLetras)) fechar();
    atual.push(w);
    if (/[.?!…]$/.test(w.texto)) fechar();
  }
  fechar();
  // cada bloco fica até o próximo começar (sem piscar), no máximo 0,6 s depois da última palavra
  for (let i = 0; i < out.length; i++) {
    const prox = out[i + 1]?.t0 ?? Infinity;
    out[i].t1 = Math.min(prox, out[i].t1 + 0.6);
  }
  return out;
}

// Regra da Euforia: nenhum palavrão em peça nenhuma (mesma lista da máquina, pipeline/palavroes.py).
const PALAVROES = new Set(`porra porras porrada porradas porrinha caralho caralhos caraio carai krl crl cacete cacetes cacetada
merda merdas merdinha bosta bostas bostinha foda fodas fodase fodasse foder fode fodeu fodi fodido fodida fodidos fodidas fodendo fodao fodona
fuder fudeu fudido fudida fudidos fudendo puta putas puto putos putinha putaria putarias putona pqp fdp vsf tnc
cu cus cuzao cuzinho buceta bucetas boceta xoxota xereca piroca pirocas punheta punheteiro boquete
arrombado arrombada arrombados corno cornos escroto escrota viado viados cagar cagada cagadas cagado cagando cagou caguei cagao
desgracado desgracada desgracados fuck fucking fucked motherfucker shit bullshit bitch asshole`.split(/\s+/));
const normal = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

export function palavroesEm(pal: Palavra[]): Palavra[] {
  return pal.filter((p) => PALAVROES.has(normal(p.texto)));
}
