import { COR } from '../marca';
import { novoId } from '../armazem';

export type Sombra = { cor: string; blur: number; x: number; y: number } | null;

// Animação do elemento: como ele entra (uma vez) e como se mexe depois (sem parar). Sem isso, fica parado.
export type Anim = {
  entrada: string; // '' = já aparece no lugar
  atraso: number; // s
  dur: number; // s
  sempre: string; // '' = para depois de entrar
};

type Base = {
  id: string;
  anim?: Anim | null;
  nome?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number; // graus
  opacidade: number; // 0..1
  travado?: boolean;
  oculto?: boolean;
  grupo?: string; // peças com o mesmo grupo são pegas juntas
};

export type Texto = Base & {
  tipo: 'texto';
  texto: string;
  fonte: string;
  peso: number;
  italico: boolean;
  tamanho: number;
  cor: string;
  alinhamento: 'left' | 'center' | 'right';
  alturaLinha: number;
  espacamento: number; // px entre letras
  maiusculas: boolean;
  contorno: { cor: string; largura: number } | null;
  sombra: Sombra;
  fundo: { cor: string; pad: number; raio: number } | null; // tarja atrás de cada linha
  destaque?: { palavras: string; cor: string } | null; // palavras pintadas de outra cor
  caixa?: { tamMax: number; hMax: number } | null; // diminui a letra sozinho para o texto caber
};

export type Imagem = Base & {
  tipo: 'imagem';
  src: string; // dataURL ('' = espaço para foto)
  natW: number;
  natH: number;
  corte: { x: number; y: number; w: number; h: number }; // em px da imagem original
  mascara?: string | null; // dataURL em tons de cinza (branco = fica), mesmo tamanho do original
  afinar?: number; // 0..0.7: come a borda do recorte (tira o halo do fundo)
  filtros: { brilho: number; contraste: number; saturacao: number; desfoque: number; pb: number };
  espelharX: boolean;
  espelharY: boolean;
  raio: number; // canto arredondado (px). 9999 = círculo
  borda: { cor: string; largura: number } | null;
  sombra: Sombra;
  // vídeo dentro do card: src é a imagem de capa (vale para PNG e PDF); o arquivo fica em 'arquivos' com esta chave
  video?: { chave: string; nome: string; total: number; ini: number; dur: number; som: boolean } | null;
  vetor?: { id: string; c: string; c2: string } | null; // elemento do banco: redesenha ao trocar a cor
};

export type Forma = Base & {
  tipo: 'forma';
  forma: 'retangulo' | 'circulo' | 'triangulo' | 'linha' | 'seta' | 'estrela';
  cor: string;
  cor2?: string | null; // gradiente
  borda: { cor: string; largura: number } | null;
  raio: number;
  sombra: Sombra;
};

export type Elemento = Texto | Imagem | Forma;

export type Fundo = { tipo: 'cor'; cor: string } | { tipo: 'gradiente'; de: string; para: string; angulo: number };

export type Pagina = { id: string; fundo: Fundo; elementos: Elemento[]; dur?: number }; // dur = segundos do card animado

export type Arte = {
  id: string;
  tipo: 'arte';
  nome: string;
  largura: number;
  altura: number;
  paginas: Pagina[];
  atualizado: number;
  capa?: string;
  nomeManual?: boolean; // a pessoa digitou o nome; senão o nome sai do título da arte
};

export function novaPagina(cor = COR.offwhite): Pagina {
  return { id: novoId('p'), fundo: { tipo: 'cor', cor }, elementos: [] };
}

export function novaArte(nome: string, w: number, h: number): Arte {
  return { id: novoId('a'), tipo: 'arte', nome, largura: w, altura: h, paginas: [novaPagina()], atualizado: Date.now() };
}

export function novoTexto(over: Partial<Texto> = {}): Texto {
  return {
    id: novoId('e'),
    tipo: 'texto',
    x: 100, y: 100, w: 800, h: 120, rot: 0, opacidade: 1,
    texto: 'Seu texto aqui',
    fonte: 'Archivo', peso: 800, italico: false, tamanho: 96,
    cor: COR.preto, alinhamento: 'left', alturaLinha: 1.1, espacamento: 0, maiusculas: false,
    contorno: null, sombra: null, fundo: null, destaque: null,
    ...over,
  };
}

export function novaImagem(src: string, natW: number, natH: number, over: Partial<Imagem> = {}): Imagem {
  return {
    id: novoId('e'),
    tipo: 'imagem',
    x: 0, y: 0, w: natW, h: natH, rot: 0, opacidade: 1,
    src, natW, natH, corte: { x: 0, y: 0, w: natW, h: natH }, mascara: null,
    filtros: { brilho: 100, contraste: 100, saturacao: 100, desfoque: 0, pb: 0 },
    espelharX: false, espelharY: false, raio: 0, borda: null, sombra: null,
    ...over,
  };
}

export function novaForma(forma: Forma['forma'], over: Partial<Forma> = {}): Forma {
  return {
    id: novoId('e'),
    tipo: 'forma',
    x: 100, y: 100, w: 400, h: forma === 'linha' || forma === 'seta' ? 24 : 400, rot: 0, opacidade: 1,
    forma, cor: COR.laranja, cor2: null, borda: null, raio: 0, sombra: null,
    ...over,
  };
}

export function clonar<T>(o: T): T {
  return JSON.parse(JSON.stringify(o));
}

// Coloca a foto preenchendo a caixa (como "cover"), cortando o que sobra no meio.
export function encaixarCobrir(img: Imagem, w: number, h: number) {
  const r = w / h;
  const rn = img.natW / img.natH;
  if (rn > r) {
    const cw = img.natH * r;
    img.corte = { x: (img.natW - cw) / 2, y: 0, w: cw, h: img.natH };
  } else {
    const ch = img.natW / r;
    img.corte = { x: 0, y: Math.max(0, (img.natH - ch) * 0.3), w: img.natW, h: ch };
  }
  img.w = w;
  img.h = h;
}

// nome do projeto: o que a pessoa digitou, ou "Formato · começo do maior texto da 1ª página"
export function nomeDaArte(a: Arte): string {
  if (a.nomeManual) return a.nome;
  const base = a.nome.split(' · ')[0];
  const textos = (a.paginas[0]?.elementos || []).filter((e): e is Texto => e.tipo === 'texto' && !!e.texto.trim());
  if (!textos.length) return base;
  const t = textos.reduce((m, e) => (e.tamanho > m.tamanho ? e : m));
  const palavras = t.texto.replace(/\s+/g, ' ').trim().split(' ');
  const curto = palavras.slice(0, 6).join(' ') + (palavras.length > 6 ? '…' : '');
  return `${base} · ${t.maiusculas ? curto.toLocaleUpperCase('pt-BR') : curto}`;
}
