// Carrosséis que já vêm animados. Na capa o texto nasce no lugar (o primeiro quadro é a miniatura no perfil).
import { COR } from '../marca';
import { novoId } from '../armazem';
import { animarPagina, Estilo } from './animacao';
import { peca } from './blocos';
import { Anim, Arte, novaForma, novaImagem, novaPagina, novoTexto, Pagina } from './modelo';
import type { ModeloPronto } from './modelos';

const W = 1080, H = 1350;
const AMARELO = '#FAC800';
const cartao = (cor: string, elementos: any[], dur?: number): Pagina => ({ ...novaPagina(cor), elementos, ...(dur ? { dur } : {}) });
const espaco = (nome: string, x: number, y: number, w: number, h: number, o: any = {}) => novaImagem('', w, h, { x, y, w, h, nome, ...o });
const com = (e: any, entrada: string, atraso: number, dur: number, sempre = '') => ({ ...e, anim: { entrada, atraso, dur, sempre } as Anim });
const titulo = (y: number, h: number, texto: string, cor: string, o: any = {}) => novoTexto({ x: 80, y, w: 920, h, texto, fonte: 'Archivo', peso: 900, tamanho: 92, cor, alturaLinha: 1.06, nome: 'Título', ...o });
const corpo = (y: number, h: number, texto: string, cor: string, o: any = {}) => novoTexto({ x: 80, y, w: 920, h, texto, fonte: 'Inter', peso: 500, tamanho: 50, cor, alturaLinha: 1.32, nome: 'Texto', ...o });
const arraste = (cor: string) => com(peca('cv-seta-canto', 850, 1190, 150, cor, cor), '', 0, 0.6, 'empurrar');
const animar = (p: Pagina, estilo: Estilo) => animarPagina(p, estilo, W, H, false);
const montar = (paginas: Pagina[]): Arte => ({ id: novoId('a'), tipo: 'arte', nome: 'Carrossel animado', largura: W, altura: H, paginas, atualizado: Date.now() });
const final = (fundo: string, cor: string) =>
  animar(
    cartao(fundo, [
      titulo(260, 320, 'Gostou? Salve e mande para quem precisa ver', cor, { alinhamento: 'center', tamanho: 84 }),
      peca('rd-app-youtube', 440, 640, 200, '#FF0000', '#FFFFFF'),
      corpo(900, 80, 'Vídeo completo no canal', cor, { alinhamento: 'center', peso: 700, tamanho: 56, nome: 'Canal' }),
      corpo(990, 80, '@seucanal', cor, { alinhamento: 'center', peso: 800, tamanho: 56, nome: '@' }),
    ]),
    'suave',
  );
const sombraTitulo = { cor: 'rgba(0,0,0,0.6)', blur: 26, x: 0, y: 6 };

// balão de conversa: a caixa e o texto entram juntos
const balao = (lado: 'e' | 'd', y: number, w: number, h: number, texto: string, atraso: number) => {
  const x = lado === 'e' ? 70 : W - 70 - w;
  const cor = lado === 'e' ? '#FFFFFF' : '#D8F5C8';
  return [
    com(novaForma('retangulo', { x, y, w, h, cor, raio: 40, nome: 'Balão' }), 'crescer', atraso, 0.5),
    com(novoTexto({ x: x + 40, y: y + 34, w: w - 80, h: h - 60, texto, fonte: 'Inter', peso: 500, tamanho: 48, cor: COR.preto, alturaLinha: 1.25, nome: 'Mensagem' }), 'aparecer', atraso + 0.2, 0.3),
  ];
};

const item = (y: number, texto: string, atraso: number) => [
  com(peca('check-circulo', 80, y, 100, COR.laranja, '#FFFFFF'), 'crescer', atraso, 0.5),
  com(novoTexto({ x: 220, y: y + 16, w: 780, h: 70, texto, fonte: 'Archivo', peso: 800, tamanho: 58, cor: COR.offwhite, nome: 'Item' }), 'direita', atraso + 0.15, 0.5),
];

const numero = (n: string, legenda: string, fundo: string, cor: string, texto: string): Pagina =>
  cartao(fundo, [
    com(novaForma('retangulo', { x: 80, y: 330, w: 160, h: 14, cor, nome: 'Detalhe' }), 'revelar', 0.2, 0.5),
    com(novoTexto({ x: 80, y: 390, w: 920, h: 290, texto: n, fonte: 'Archivo Black', peso: 400, tamanho: 250, cor, nome: 'Número' }), 'contar', 0.4, 1.6),
    com(corpo(740, 260, legenda, texto, { peso: 700, tamanho: 60 }), 'subir', 1.8, 0.7),
    arraste(texto),
  ], 6);

export const MODELOS_ANIMADOS: ModeloPronto[] = [
  {
    id: 'animado-video',
    nome: 'Animado: capa em vídeo e trechos',
    formato: 'carrossel',
    criar: () =>
      montar([
        cartao(COR.preto, [
          espaco('Vídeo da capa', 0, 0, W, H),
          novaForma('retangulo', { x: 0, y: 620, w: W, h: 730, cor: 'rgba(5,5,5,0)', cor2: 'rgba(5,5,5,0.95)', nome: 'Degradê' }),
          titulo(850, 310, 'A frase do vídeo que faz a pessoa parar', '#FFFFFF', { fonte: 'Archivo Black', peso: 400, maiusculas: true, tamanho: 88, destaque: { palavras: 'parar', cor: AMARELO }, sombra: sombraTitulo }),
          arraste('#FFFFFF'),
        ]),
        ...[1, 2].map((n) =>
          cartao(COR.offwhite, [
            espaco('Vídeo ' + n, 80, 80, 920, 760, { raio: 36 }),
            com(titulo(890, 190, 'O ponto principal deste trecho', COR.preto, { tamanho: 76 }), 'palavras', 0.3, 1.2),
            com(corpo(1090, 140, 'Uma linha que explica o que a pessoa está vendo.', COR.preto, { opacidade: 0.8, w: 740 }), 'subir', 1.4, 0.7),
            arraste(COR.laranja),
          ]),
        ),
        final(COR.laranja, COR.preto),
      ]),
  },
  {
    id: 'animado-numeros',
    nome: 'Animado: números que sobem',
    formato: 'carrossel',
    criar: () =>
      montar([
        cartao(COR.preto, [
          com(novaForma('circulo', { x: 640, y: -220, w: 700, h: 700, cor: COR.laranja, cor2: COR.brasa, nome: 'Círculo' }), '', 0, 0.6, 'flutuar'),
          titulo(620, 420, 'Os 3 números que explicam o assunto', COR.offwhite, { tamanho: 116, destaque: { palavras: '3 números', cor: COR.laranja } }),
          arraste(COR.offwhite),
        ]),
        numero('87%', 'O que esse número mostra, em uma frase curta.', COR.offwhite, COR.brasa, COR.preto),
        numero('3,5x', 'O que muda na vida de quem entende isso.', COR.preto, COR.laranja, COR.offwhite),
        numero('120', 'O dado que fecha a ideia. Troque pelos números reais, com a fonte.', COR.offwhite, COR.brasa, COR.preto),
        final(COR.laranja, COR.preto),
      ]),
  },
  {
    id: 'animado-conversa',
    nome: 'Animado: conversa no celular',
    formato: 'carrossel',
    criar: () =>
      montar([
        cartao('#0B141A', [
          titulo(200, 330, 'A mensagem que todo mundo já recebeu', '#FFFFFF', { tamanho: 104, destaque: { palavras: 'mensagem', cor: '#25D366' } }),
          novaForma('retangulo', { x: 80, y: 690, w: 760, h: 220, cor: '#FFFFFF', raio: 44, nome: 'Balão' }),
          novoTexto({ x: 126, y: 730, w: 680, h: 150, texto: 'Oi, posso te fazer uma pergunta?', fonte: 'Inter', peso: 500, tamanho: 54, cor: COR.preto, alturaLinha: 1.25, nome: 'Mensagem' }),
          arraste('#FFFFFF'),
        ]),
        cartao('#0B141A', [
          ...balao('e', 150, 760, 190, 'A dúvida, do jeito que a pessoa escreve.', 0.3),
          ...balao('d', 390, 700, 130, 'A primeira resposta.', 1.6),
          ...balao('e', 570, 780, 190, 'A objeção que sempre vem depois.', 2.9),
          ...balao('d', 810, 800, 250, 'A resposta que muda o jeito de ver o problema, em até três linhas.', 4.3),
          arraste('#FFFFFF'),
        ], 9),
        animar(cartao(COR.offwhite, [titulo(330, 330, 'O que essa conversa ensina', COR.preto, { tamanho: 104 }), corpo(720, 280, 'A lição em duas ou três linhas curtas, para a pessoa salvar.', COR.preto, { tamanho: 56 }), arraste(COR.laranja)]), 'impacto'),
        final('#25D366', COR.preto),
      ]),
  },
  {
    id: 'animado-antes-depois',
    nome: 'Animado: antes e depois',
    formato: 'carrossel',
    criar: () => {
      const etiqueta = (y: number, texto: string, cor: string, corTexto: string, atraso: number) =>
        com(novoTexto({ x: 60, y, w: 500, h: 100, texto, fonte: 'Archivo Black', peso: 400, tamanho: 68, cor: corTexto, fundo: { cor, pad: 18, raio: 14 }, nome: 'Etiqueta' }), 'carimbo', atraso, 0.35);
      return montar([
        cartao(COR.preto, [
          com(espaco('Foto da capa', 0, 0, W, H), '', 0, 0.6, 'zoom'),
          novaForma('retangulo', { x: 0, y: 620, w: W, h: 730, cor: 'rgba(5,5,5,0)', cor2: 'rgba(5,5,5,0.95)', nome: 'Degradê' }),
          titulo(850, 310, 'O antes e o depois que ninguém mostra', '#FFFFFF', { fonte: 'Archivo Black', peso: 400, maiusculas: true, tamanho: 88, destaque: { palavras: 'depois', cor: AMARELO }, sombra: sombraTitulo }),
          arraste('#FFFFFF'),
        ]),
        cartao(COR.preto, [
          com(espaco('Foto do antes', 0, 0, W, 667), 'aparecer', 0, 0.4, 'zoom'),
          com(espaco('Foto do depois', 0, 683, W, 667), 'revelar', 1.6, 0.9, 'zoom'),
          etiqueta(540, 'ANTES', '#FFFFFF', COR.preto, 0.6),
          etiqueta(1220, 'DEPOIS', AMARELO, COR.preto, 2.6),
        ], 6),
        animar(cartao(COR.offwhite, [titulo(330, 330, 'O que fez a diferença', COR.preto, { tamanho: 104 }), corpo(720, 280, 'O que mudou entre uma foto e a outra, em duas ou três linhas curtas.', COR.preto, { tamanho: 56 }), arraste(COR.laranja)]), 'impacto'),
        final(AMARELO, COR.preto),
      ]);
    },
  },
  {
    id: 'animado-lista',
    nome: 'Animado: lista que vai marcando',
    formato: 'carrossel',
    criar: () =>
      montar([
        cartao(COR.laranja, [
          titulo(330, 560, '5 sinais de que isso está acontecendo com você', COR.preto, { tamanho: 128, alturaLinha: 1.02 }),
          arraste(COR.preto),
        ]),
        cartao(COR.preto, [
          com(titulo(130, 220, 'Marque quantos você tem', COR.offwhite, { destaque: { palavras: 'quantos', cor: COR.laranja } }), 'palavras', 0.2, 1),
          ...['Primeiro sinal', 'Segundo sinal', 'Terceiro sinal', 'Quarto sinal', 'Quinto sinal'].flatMap((t, i) => item(440 + i * 150, t, 1.2 + i * 0.8)),
        ], 8),
        animar(cartao(COR.offwhite, [titulo(330, 330, 'O primeiro passo para mudar isso', COR.preto, { tamanho: 100 }), corpo(720, 280, 'Uma ação que dá para fazer hoje, em duas ou três linhas.', COR.preto, { tamanho: 56 }), arraste(COR.laranja)]), 'escrito'),
        final(COR.laranja, COR.preto),
      ]),
  },
];
