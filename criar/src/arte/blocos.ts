// Blocos prontos de card: as composições que se repetem nos carrosséis dos clientes, já montadas e com o texto editável.
// Desenhados no espaço do card 1080x1350 e ajustados ao tamanho da página. Texto de leitura nunca abaixo de 44 px.
import { COR } from '../marca';
import { Elemento, novaForma, novaImagem, novoTexto } from './modelo';
import { ELEMENTOS, svgDoElemento, svgParaSrc } from './elementos';

export type CoresBloco = { cor: string; texto: string; fundo: string };
export type Bloco = { id: string; nome: string; montar: (c: CoresBloco) => Elemento[] };

const claroOuEscuro = (hex: string) => {
  const m = /^#?([0-9a-f]{6})/i.exec(hex || '');
  if (!m) return true;
  const n = parseInt(m[1], 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.55;
};
export const textoPara = (fundo: string) => (claroOuEscuro(fundo) ? COR.preto : COR.offwhite);

const titulo = (y: number, texto: string, cor: string, o: any = {}) =>
  novoTexto({ x: 90, y, w: 900, h: 200, texto, fonte: 'Archivo', peso: 900, tamanho: 84, cor, alturaLinha: 1.08, nome: 'Título', ...o });
const corpo = (y: number, texto: string, cor: string, o: any = {}) =>
  novoTexto({ x: 90, y, w: 900, h: 200, texto, fonte: 'Inter', peso: 500, tamanho: 48, cor, alturaLinha: 1.32, nome: 'Texto', ...o });
const forma = (x: number, y: number, w: number, h: number, cor: string, o: any = {}) => novaForma('retangulo', { x, y, w, h, cor, ...o });
export function peca(id: string, x: number, y: number, w: number, c: string, c2: string, o: any = {}) {
  const e = ELEMENTOS.find((k) => k.id === id)!;
  return novaImagem(svgParaSrc(svgDoElemento(e, c, c2)), e.w * 2, e.h * 2, { x, y, w, h: (w * e.h) / e.w, nome: e.nome, vetor: { id, c, c2 }, ...o });
}

const passo = (n: number, y: number, t: string, s: string, c: CoresBloco) => [
  peca('num-bola-' + n, 90, y, 84, c.cor, textoPara(c.cor)),
  novoTexto({ x: 206, y: y - 2, w: 784, h: 60, texto: t, fonte: 'Archivo', peso: 800, tamanho: 52, cor: c.texto, nome: 'Passo ' + n }),
  novoTexto({ x: 206, y: y + 62, w: 784, h: 60, texto: s, fonte: 'Inter', peso: 500, tamanho: 44, cor: c.texto, opacidade: 0.8, alturaLinha: 1.25, nome: 'Explicação ' + n }),
];

// cabeçalho dos posts de perfil: foto redonda, nome, verificado e @
export const perfil = (x: number, y: number, texto: string) => [
  novaImagem('', 132, 132, { x, y, w: 132, h: 132, raio: 66, nome: 'Foto do perfil' }),
  novoTexto({ x: x + 160, y: y + 10, w: 440, h: 60, texto: 'Nome do cliente', fonte: 'Inter', peso: 800, tamanho: 48, cor: texto, nome: 'Perfil' }),
  peca('cv-verificado', x + 566, y + 12, 52, '#1D9BF0', '#FFFFFF'),
  novoTexto({ x: x + 160, y: y + 72, w: 600, h: 56, texto: '@seucanal', fonte: 'Inter', peso: 500, tamanho: 44, cor: texto, opacidade: 0.6, nome: '@' }),
];

export const BLOCOS: Bloco[] = [
  { id: 'perfil', nome: 'Post de perfil com verificado', montar: (c) => [
    ...perfil(90, 330, c.texto),
    novoTexto({ x: 90, y: 510, w: 900, h: 420, texto: 'Uma ideia só, escrita do jeito que a pessoa fala. Sem enfeite e fácil de mandar para alguém.', fonte: 'Inter', peso: 500, tamanho: 66, cor: c.texto, alturaLinha: 1.28, nome: 'Texto' }),
  ] },
  { id: 'aviso', nome: 'Aviso no celular', montar: (c) => [
    peca('vir-aviso', 60, 540, 960, '#22B35E', '#FFFFFF'),
    novoTexto({ x: 246, y: 592, w: 700, h: 56, texto: 'Nome do aplicativo', fonte: 'Inter', peso: 800, tamanho: 44, cor: COR.preto, nome: 'Aplicativo' }),
    novoTexto({ x: 246, y: 650, w: 700, h: 56, texto: 'Você recebeu uma mensagem', fonte: 'Inter', peso: 500, tamanho: 44, cor: COR.preto, nome: 'Aviso' }),
  ] },
  { id: 'resposta-ia', nome: 'Resposta da IA', montar: () => [
    peca('vir-resposta-ia', 60, 520, 960, '#10A37F', '#3A3B45'),
    novoTexto({ x: 256, y: 584, w: 700, h: 110, texto: 'A resposta curta que surpreende.', fonte: 'Inter', peso: 500, tamanho: 46, cor: '#FFFFFF', nome: 'Resposta' }),
  ] },
  { id: 'zero-milhao', nome: 'De um número ao outro, com seta', montar: (c) => [
    peca('vir-arco', 190, 400, 700, '#E5322D', '#FFFFFF'),
    novoTexto({ x: 60, y: 690, w: 440, h: 130, texto: 'ANTES', fonte: 'Archivo Black', peso: 400, tamanho: 112, cor: c.texto, alinhamento: 'center', nome: 'Começo' }),
    novoTexto({ x: 580, y: 690, w: 440, h: 130, texto: 'HOJE', fonte: 'Archivo Black', peso: 400, tamanho: 112, cor: c.cor, alinhamento: 'center', nome: 'Chegada' }),
  ] },
  { id: 'redes', nome: 'Final: canal e redes', montar: (c) => [
    titulo(380, 'O vídeo completo está no canal', c.texto, { alinhamento: 'center', destaque: { palavras: 'canal', cor: c.cor } }),
    peca('rd-app-youtube', 300, 690, 200, '#FF0000', '#FFFFFF'), peca('rd-app-instagram', 580, 690, 200, 'deg:45:#FEC053:#F2203E:#B729A8:#5342D6', '#FFFFFF'),
    novoTexto({ x: 90, y: 930, w: 900, h: 80, texto: '@seucanal', fonte: 'Inter', peso: 800, tamanho: 56, cor: c.texto, alinhamento: 'center', nome: '@' }),
  ] },
  { id: 'topo', nome: 'Topo: assunto e página', montar: (c) => [
    novoTexto({ x: 90, y: 84, w: 640, h: 60, texto: 'ASSUNTO', fonte: 'Archivo', peso: 800, tamanho: 44, espacamento: 3, cor: c.cor, nome: 'Assunto' }),
    novoTexto({ x: 730, y: 84, w: 260, h: 60, texto: '02 / 08', fonte: 'Inter', peso: 600, tamanho: 44, cor: c.texto, opacidade: 0.75, alinhamento: 'right', nome: 'Página' }),
  ] },
  { id: 'rodape', nome: 'Rodapé: nome e arraste', montar: (c) => [
    novoTexto({ x: 90, y: 1206, w: 510, h: 60, texto: 'Nome do cliente', fonte: 'Archivo', peso: 800, tamanho: 44, cor: c.texto, nome: 'Assinatura' }),
    peca('car-arraste', 618, 1198, 372, c.cor, c.texto),
  ] },
  { id: 'titulo', nome: 'Título com destaque e traço', montar: (c) => [
    peca('car-traco', 90, 420, 130, c.cor, c.texto),
    titulo(466, 'O título com a palavra em destaque', c.texto, { destaque: { palavras: 'destaque', cor: c.cor } }),
    corpo(780, 'Explique em duas ou três linhas curtas, com letra boa de ler no celular.', c.texto, { opacidade: 0.85 }),
  ] },
  { id: 'numeral', nome: 'Número grande e texto', montar: (c) => [
    novoTexto({ x: 90, y: 290, w: 500, h: 260, texto: '01', fonte: 'Archivo Black', peso: 400, tamanho: 220, cor: c.cor, nome: 'Número' }),
    titulo(560, 'O ponto principal deste card', c.texto, { tamanho: 78 }),
    corpo(780, 'Explique em duas ou três linhas curtas, com letra boa de ler no celular.', c.texto, { opacidade: 0.85 }),
  ] },
  { id: 'passos', nome: 'Lista de 3 passos', montar: (c) => [
    titulo(230, 'O que fazer hoje', c.texto, { tamanho: 78, destaque: { palavras: 'hoje', cor: c.cor } }),
    ...passo(1, 420, 'Primeiro passo', 'O que fazer, em uma linha curta.', c), ...passo(2, 660, 'Segundo passo', 'O que fazer, em uma linha curta.', c), ...passo(3, 900, 'Terceiro passo', 'O que fazer, em uma linha curta.', c),
  ] },
  { id: 'mito-verdade', nome: 'Mito e verdade', montar: () => [
    peca('cartao-mito', 90, 330, 900, '#E5322D', '#FFFFFF'),
    novoTexto({ x: 140, y: 424, w: 800, h: 130, texto: 'O que muita gente acredita sobre o assunto.', fonte: 'Inter', peso: 600, tamanho: 46, cor: COR.preto, alturaLinha: 1.25, nome: 'Mito' }),
    peca('cartao-verdade', 90, 620, 900, '#22B35E', '#FFFFFF'),
    novoTexto({ x: 140, y: 714, w: 800, h: 130, texto: 'O que acontece de verdade, em duas linhas.', fonte: 'Inter', peso: 600, tamanho: 46, cor: COR.preto, alturaLinha: 1.25, nome: 'Verdade' }),
  ] },
  { id: 'citacao', nome: 'Citação com barra', montar: (c) => [
    forma(90, 430, 14, 400, c.cor, { raio: 7, nome: 'Barra' }),
    novoTexto({ x: 146, y: 430, w: 844, h: 330, texto: '“A frase forte que a pessoa disse no vídeo, do jeito que ela falou.”', fonte: 'Archivo', peso: 800, italico: true, tamanho: 70, cor: c.texto, alturaLinha: 1.15, nome: 'Citação' }),
    novoTexto({ x: 146, y: 776, w: 844, h: 60, texto: 'Nome de quem falou', fonte: 'Inter', peso: 600, tamanho: 44, cor: c.cor, nome: 'Autor' }),
  ] },
  { id: 'impacto', nome: 'Frase de impacto', montar: (c) => [
    novoTexto({ x: 90, y: 400, w: 900, h: 520, texto: 'UMA FRASE QUE FAZ A PESSOA PARAR', fonte: 'Archivo Black', peso: 400, tamanho: 118, cor: c.texto, alturaLinha: 1.05, destaque: { palavras: 'parar', cor: c.cor }, nome: 'Frase' }),
  ] },
  { id: 'botao', nome: 'Final: pergunta e botão do canal', montar: (c) => [
    titulo(340, 'Qual destes você já viveu?', c.texto, { destaque: { palavras: 'viveu?', cor: c.cor } }),
    peca('car-botao', 90, 610, 760, c.cor, textoPara(c.cor)),
    novoTexto({ x: 262, y: 642, w: 560, h: 60, texto: 'Assista no YouTube', fonte: 'Archivo', peso: 800, tamanho: 50, cor: textoPara(c.cor), nome: 'Botão' }),
    novoTexto({ x: 262, y: 706, w: 560, h: 60, texto: 'Canal · link na bio', fonte: 'Inter', peso: 600, tamanho: 44, cor: textoPara(c.cor), nome: 'Canal' }),
    corpo(850, 'Conte nos comentários e salve este post.', c.texto, { opacidade: 0.85 }),
  ] },
  { id: 'antes-depois', nome: 'Antes e depois', montar: (c) => [
    peca('cartao-antes-depois', 90, 400, 900, c.cor, '#4A4A52'),
    novoTexto({ x: 120, y: 520, w: 370, h: 200, texto: 'Como era', fonte: 'Archivo', peso: 800, tamanho: 50, cor: '#FFFFFF', alinhamento: 'center', nome: 'Antes' }),
    novoTexto({ x: 600, y: 520, w: 360, h: 200, texto: 'Como ficou', fonte: 'Archivo', peso: 800, tamanho: 50, cor: textoPara(c.cor), alinhamento: 'center', nome: 'Depois' }),
  ] },
  { id: 'dado', nome: 'Dado em destaque', montar: (c) => [
    peca('gr-rosca-75', 320, 260, 440, c.cor, '#8A8F98'),
    titulo(770, 'O dado que sustenta a ideia', c.texto, { tamanho: 72, alinhamento: 'center' }),
    novoTexto({ x: 90, y: 970, w: 900, h: 60, texto: 'Fonte: escreva a fonte aqui', fonte: 'Inter', peso: 500, tamanho: 44, cor: c.texto, opacidade: 0.7, alinhamento: 'center', nome: 'Fonte' }),
  ] },
  { id: 'recorte', nome: 'Título em papel rasgado', montar: (c) => [
    peca('papel-rasgado-titulo', 60, 470, 960, c.cor, '#FFFFFF'),
    novoTexto({ x: 120, y: 542, w: 840, h: 100, texto: 'TÍTULO NO PAPEL', fonte: 'Archivo Black', peso: 400, tamanho: 80, cor: textoPara(c.cor), alinhamento: 'center', nome: 'Título' }),
    peca('fita-lisa', 60, 430, 210, '#E9D8A6', '#FFFFFF', { rot: -24 }), peca('fita-lisa', 810, 640, 210, '#E9D8A6', '#FFFFFF', { rot: -18 }),
  ] },
];

// ajusta o bloco ao tamanho da página (thumb, story, quadrado…), sempre centralizado
export function encaixarBloco(els: Elemento[], W: number, H: number): Elemento[] {
  const k = Math.min(W / 1080, H / 1350), dx = (W - 1080 * k) / 2, dy = (H - 1350 * k) / 2;
  if (k === 1 && !dx && !dy) return els;
  return els.map((e: any) => ({
    ...e, x: e.x * k + dx, y: e.y * k + dy, w: e.w * k, h: e.h * k,
    ...(e.tamanho ? { tamanho: e.tamanho * k, espacamento: (e.espacamento || 0) * k } : {}), ...(e.raio ? { raio: e.raio * k } : {}),
  }));
}
