// Tirar o fundo da foto, tudo no próprio navegador (MediaPipe, licença Apache 2.0, grátis).
// Pessoa: modelo "selfie multiclass" (cabelo, pele, roupa). Objeto: "magic touch" (clicar no que fica).
// Os arquivos do modelo vêm do Google (storage.googleapis.com) e o motor do jsDelivr; o navegador guarda em cache.
import { ImageSegmenter, InteractiveSegmenter, FilesetResolver } from '@mediapipe/tasks-vision';

const W = window as any;
const WASM = W.__EUFORIA_WASM__ || 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
const MODELOS = W.__EUFORIA_MODELOS__ || 'https://storage.googleapis.com/mediapipe-models';
const M_PESSOA = MODELOS + '/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
const M_OBJETO = MODELOS + '/interactive_segmenter/magic_touch/float32/latest/magic_touch.tflite';

let fileset: Promise<any> | null = null;
let pessoa: Promise<ImageSegmenter> | null = null;
let objeto: Promise<InteractiveSegmenter> | null = null;

function fs() {
  if (!fileset) fileset = FilesetResolver.forVisionTasks(WASM);
  return fileset;
}

async function criarPessoa(): Promise<ImageSegmenter> {
  const f = await fs();
  for (const delegate of ['GPU', 'CPU'] as const) {
    try {
      return await ImageSegmenter.createFromOptions(f, {
        baseOptions: { modelAssetPath: M_PESSOA, delegate },
        runningMode: 'IMAGE',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    } catch (e) {
      if (delegate === 'CPU') throw e;
    }
  }
  throw new Error('sem segmentador');
}

async function criarObjeto(): Promise<InteractiveSegmenter> {
  const f = await fs();
  for (const delegate of ['GPU', 'CPU'] as const) {
    try {
      return await InteractiveSegmenter.createFromOptions(f, {
        baseOptions: { modelAssetPath: M_OBJETO, delegate },
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    } catch (e) {
      if (delegate === 'CPU') throw e;
    }
  }
  throw new Error('sem segmentador');
}

function carregar(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, erro) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => erro(new Error('não abriu a imagem'));
    i.src = src;
  });
}

function reduzida(img: HTMLImageElement, max = 1024): HTMLCanvasElement {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s);
  c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

// Caixa (média) separável, raio r, em Float32Array w×h.
function caixa(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let soma = 0;
    for (let x = -r; x <= r; x++) soma += src[o + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = soma / (2 * r + 1);
      soma += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let soma = 0;
    for (let y = -r; y <= r; y++) soma += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = soma / (2 * r + 1);
      soma += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

// Filtro guiado (He et al.): a borda da máscara "gruda" nas bordas reais da foto (cabelo, ombro).
function filtroGuiado(I: Float32Array, p: Float32Array, w: number, h: number, r: number, eps: number): Float32Array {
  const n = w * h;
  const Ip = new Float32Array(n), II = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    Ip[i] = I[i] * p[i];
    II[i] = I[i] * I[i];
  }
  const mI = caixa(I, w, h, r), mp = caixa(p, w, h, r), mIp = caixa(Ip, w, h, r), mII = caixa(II, w, h, r);
  const a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = mII[i] - mI[i] * mI[i];
    const c = mIp[i] - mI[i] * mp[i];
    a[i] = c / (v + eps);
    b[i] = mp[i] - a[i] * mI[i];
  }
  const ma = caixa(a, w, h, r), mb = caixa(b, w, h, r);
  const q = new Float32Array(n);
  for (let i = 0; i < n; i++) q[i] = ma[i] * I[i] + mb[i];
  return q;
}

// Converte a confiança (0..1, tamanho reduzido) numa máscara do tamanho original, com a borda refinada.
function mascaraDe(conf: Float32Array, w: number, h: number, img: HTMLImageElement, inverter: boolean): string {
  const natW = img.naturalWidth, natH = img.naturalHeight;
  // 1) confiança em canvas pequeno
  const peq = document.createElement('canvas');
  peq.width = w;
  peq.height = h;
  const px = peq.getContext('2d')!;
  const d = px.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const b = Math.round((inverter ? 1 - conf[i] : conf[i]) * 255);
    d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = b;
    d.data[i * 4 + 3] = 255;
  }
  px.putImageData(d, 0, 0);
  // 2) refina num tamanho de trabalho (até 1600 px) guiado pela própria foto
  const s = Math.min(1, 1600 / Math.max(natW, natH));
  const tw = Math.round(natW * s), th = Math.round(natH * s);
  const c = document.createElement('canvas');
  c.width = tw;
  c.height = th;
  const cx = c.getContext('2d', { willReadFrequently: true })!;
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(peq, 0, 0, tw, th);
  const md = cx.getImageData(0, 0, tw, th).data;
  cx.drawImage(img, 0, 0, tw, th);
  const fd = cx.getImageData(0, 0, tw, th).data;
  const n = tw * th;
  const P = new Float32Array(n), I = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    P[i] = md[i * 4] / 255;
    I[i] = (0.299 * fd[i * 4] + 0.587 * fd[i * 4 + 1] + 0.114 * fd[i * 4 + 2]) / 255;
  }
  const r = Math.max(4, Math.round(Math.max(tw, th) / 160));
  const Q = filtroGuiado(I, P, tw, th, r, 0.0008);
  const out = cx.createImageData(tw, th);
  for (let i = 0; i < n; i++) {
    let v = Math.min(1, Math.max(0, (Q[i] - 0.18) / 0.64));
    v = v * v * (3 - 2 * v);
    const b = Math.round(v * 255);
    out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = b;
    out.data[i * 4 + 3] = 255;
  }
  cx.putImageData(out, 0, 0);
  // 3) volta ao tamanho original
  const g = document.createElement('canvas');
  g.width = natW;
  g.height = natH;
  const gx = g.getContext('2d')!;
  gx.imageSmoothingQuality = 'high';
  gx.drawImage(c, 0, 0, natW, natH);
  return g.toDataURL('image/png');
}

export async function tirarFundoPessoa(src: string): Promise<string> {
  if (!pessoa) pessoa = criarPessoa();
  const seg = await pessoa;
  const img = await carregar(src);
  const peq = reduzida(img);
  const r = seg.segment(peq);
  const fundo = r.confidenceMasks![0];
  const conf = fundo.getAsFloat32Array();
  const m = mascaraDe(conf, fundo.width, fundo.height, img, true);
  r.close();
  return m;
}

// x, y entre 0 e 1 (ponto clicado no objeto que fica)
export async function tirarFundoObjeto(src: string, x: number, y: number): Promise<string> {
  if (!objeto) objeto = criarObjeto();
  const seg = await objeto;
  const img = await carregar(src);
  const peq = reduzida(img);
  const r = seg.segment(peq, { keypoint: { x, y } });
  const m0 = r.confidenceMasks![0];
  const conf = m0.getAsFloat32Array();
  const m = mascaraDe(conf, m0.width, m0.height, img, false);
  r.close();
  return m;
}

// Foto já sem fundo, como PNG (para o "Tirar fundo rápido" da tela inicial).
export async function pngSemFundo(src: string, mascara: string): Promise<Blob> {
  const [img, m] = await Promise.all([carregar(src), carregar(mascara)]);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const x = c.getContext('2d')!;
  x.drawImage(m, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i];
  x.putImageData(d, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.drawImage(img, 0, 0);
  // corta as sobras transparentes em volta
  const dd = x.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let yy = 0; yy < c.height; yy += 2)
    for (let xx = 0; xx < c.width; xx += 2)
      if (dd[(yy * c.width + xx) * 4 + 3] > 10) {
        if (xx < x0) x0 = xx;
        if (yy < y0) y0 = yy;
        if (xx > x1) x1 = xx;
        if (yy > y1) y1 = yy;
      }
  let saida = c;
  if (x1 > x0 && y1 > y0) {
    saida = document.createElement('canvas');
    saida.width = x1 - x0 + 2;
    saida.height = y1 - y0 + 2;
    saida.getContext('2d')!.drawImage(c, x0, y0, saida.width, saida.height, 0, 0, saida.width, saida.height);
  }
  return new Promise((ok) => saida.toBlob((b) => ok(b!), 'image/png'));
}

// Pincel para ajustar o recorte à mão: pinta na máscara (apagar = preto, restaurar = branco).
export function abrirMascaraParaPintar(mascara: string | null | undefined, natW: number, natH: number): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = natW;
  c.height = natH;
  const x = c.getContext('2d')!;
  if (!mascara) {
    x.fillStyle = '#fff';
    x.fillRect(0, 0, natW, natH);
    return Promise.resolve(c);
  }
  return carregar(mascara).then((m) => {
    x.drawImage(m, 0, 0, natW, natH);
    return c;
  });
}
