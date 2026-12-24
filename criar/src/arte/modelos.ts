// Modelos prontos com a marca Euforia (a equipe troca foto e texto). Modelos salvos pela equipe ficam no navegador.
import { COR } from '../marca';
import { novoId } from '../armazem';
import { BLOCOS, CoresBloco } from './blocos';
import { Arte, Pagina, novaForma, novaImagem, novoTexto, novaPagina, clonar } from './modelo';

export type ModeloPronto = { id: string; nome: string; formato: string; criar: () => Arte };

function arte(nome: string, w: number, h: number, paginas: Pagina[]): Arte {
  return { id: novoId('a'), tipo: 'arte', nome, largura: w, altura: h, paginas, atualizado: Date.now() };
}

function foto(x: number, y: number, w: number, h: number, extra: any = {}) {
  return novaImagem('', w, h, { x, y, w, h, nome: 'Foto', ...extra });
}

function pag(cor: string, elementos: any[]): Pagina {
  const p = novaPagina(cor);
  p.elementos = elementos;
  return p;
}

const bloco = (id: string, c: CoresBloco) => BLOCOS.find((b) => b.id === id)!.montar(c);

const BASE: ModeloPronto[] = [
  {
    id: 'thumb-escura',
    nome: 'Thumb escura com foto à direita',
    formato: 'thumb',
    criar: () =>
      arte('Thumb', 1920, 1080, [
        pag(COR.preto, [
          foto(940, 0, 980, 1080),
          novaForma('retangulo', { x: 0, y: 0, w: 1120, h: 1080, cor: COR.preto, cor2: null, opacidade: 0.0, nome: 'Sombra' }),
          novaForma('retangulo', { x: 90, y: 150, w: 380, h: 74, cor: COR.laranja, raio: 10, nome: 'Etiqueta' }),
          novoTexto({ x: 90, y: 160, w: 380, h: 60, texto: 'NOVO VÍDEO', fonte: 'Archivo', peso: 900, tamanho: 46, cor: COR.preto, alinhamento: 'center', nome: 'Etiqueta (texto)' }),
          novoTexto({
            x: 90, y: 270, w: 980, h: 560, texto: 'O TÍTULO DO VÍDEO EM CAIXA ALTA', fonte: 'Archivo Black', peso: 400, tamanho: 150,
            cor: COR.offwhite, alturaLinha: 1.0, maiusculas: true, destaque: { palavras: 'caixa alta', cor: COR.laranja },
            sombra: { cor: 'rgba(0,0,0,0.6)', blur: 30, x: 0, y: 8 }, nome: 'Título',
          }),
        ]),
      ]),
  },
  {
    id: 'thumb-clara',
    nome: 'Thumb clara com tarja laranja',
    formato: 'thumb',
    criar: () =>
      arte('Thumb', 1920, 1080, [
        pag(COR.offwhite, [
          foto(0, 0, 900, 1080),
          novoTexto({
            x: 960, y: 250, w: 880, h: 600, texto: 'FRASE FORTE\nDO VÍDEO', fonte: 'Archivo', peso: 900, tamanho: 140,
            cor: COR.preto, alturaLinha: 1.15, maiusculas: true, fundo: { cor: COR.laranja, pad: 22, raio: 12 }, nome: 'Título',
          }),
          novoTexto({ x: 965, y: 760, w: 860, h: 120, texto: 'COM O SUBTÍTULO AQUI', fonte: 'Archivo', peso: 800, tamanho: 90, cor: COR.brasa, nome: 'Subtítulo' }),
        ]),
      ]),
  },
  {
    id: 'capa-short',
    nome: 'Capa de Short com foto inteira',
    formato: 'capa-short',
    criar: () =>
      arte('Capa de Short', 1080, 1920, [
        pag(COR.preto, [
          foto(0, 0, 1080, 1920),
          novaForma('retangulo', { x: 0, y: 1000, w: 1080, h: 920, cor: 'rgba(5,5,5,0)', cor2: 'rgba(5,5,5,0.92)', nome: 'Degradê' }),
          novoTexto({
            x: 80, y: 1260, w: 920, h: 420, texto: 'O GANCHO DO SHORT AQUI', fonte: 'Archivo Black', peso: 400, tamanho: 120,
            cor: COR.offwhite, alinhamento: 'center', alturaLinha: 1.05, maiusculas: true, destaque: { palavras: 'gancho', cor: COR.laranja }, nome: 'Título',
          }),
        ]),
      ]),
  },
  {
    id: 'carrossel',
    nome: 'Carrossel de 5 cards',
    formato: 'carrossel',
    criar: () => {
      const capa = pag(COR.preto, [
        foto(0, 0, 1080, 1350),
        novaForma('retangulo', { x: 0, y: 600, w: 1080, h: 750, cor: 'rgba(5,5,5,0)', cor2: 'rgba(5,5,5,0.95)', nome: 'Degradê' }),
        novoTexto({ x: 80, y: 860, w: 920, h: 300, texto: 'TÍTULO DO CARROSSEL QUE PRENDE', fonte: 'Archivo Black', peso: 400, tamanho: 92, cor: COR.offwhite, maiusculas: true, alturaLinha: 1.05, destaque: { palavras: 'prende', cor: COR.laranja }, nome: 'Título' }),
        novoTexto({ x: 80, y: 1210, w: 920, h: 70, texto: 'Arraste para o lado →', fonte: 'Inter', peso: 600, tamanho: 44, cor: COR.offwhite, opacidade: 0.85, nome: 'Arraste' }),
      ]);
      const interno = (n: number) =>
        pag(COR.offwhite, [
          novoTexto({ x: 90, y: 110, w: 300, h: 200, texto: String(n).padStart(2, '0'), fonte: 'Archivo Black', peso: 400, tamanho: 180, cor: COR.laranja, nome: 'Número' }),
          novoTexto({ x: 90, y: 380, w: 900, h: 260, texto: 'Ponto principal deste card', fonte: 'Archivo', peso: 900, tamanho: 80, cor: COR.preto, alturaLinha: 1.08, nome: 'Título' }),
          novoTexto({ x: 90, y: 700, w: 900, h: 400, texto: 'Explique em duas ou três linhas, com letra grande para ler no celular.', fonte: 'Inter', peso: 500, tamanho: 48, cor: '#3A3A3A', alturaLinha: 1.3, nome: 'Texto' }),
          novaForma('linha', { x: 90, y: 1220, w: 160, h: 14, cor: COR.laranja, nome: 'Detalhe' }),
        ]);
      const cta = pag(COR.laranja, [
        novoTexto({ x: 90, y: 420, w: 900, h: 300, texto: 'Gostou? Salve e mande para quem precisa ver isso.', fonte: 'Archivo', peso: 900, tamanho: 84, cor: COR.preto, alinhamento: 'center', alturaLinha: 1.1, nome: 'Chamada' }),
        novoTexto({ x: 90, y: 860, w: 900, h: 140, texto: 'Vídeo completo no canal do YouTube', fonte: 'Inter', peso: 700, tamanho: 52, cor: COR.preto, alinhamento: 'center', nome: 'Canal' }),
        novoTexto({ x: 90, y: 980, w: 900, h: 80, texto: '@seucanal', fonte: 'Inter', peso: 800, tamanho: 56, cor: COR.offwhite, alinhamento: 'center', nome: '@' }),
      ]);
      return arte('Carrossel', 1080, 1350, [capa, interno(1), interno(2), interno(3), cta]);
    },
  },
  {
    id: 'carrossel-passos',
    nome: 'Carrossel de conteúdo (claro e escuro)',
    formato: 'carrossel',
    criar: () => {
      const claro = { cor: COR.brasa, texto: COR.preto, fundo: COR.offwhite }, escuro = { cor: COR.laranja, texto: COR.offwhite, fundo: COR.preto };
      const total = 7;
      const card = (n: number, c: CoresBloco, id: string) => {
        const els = [...bloco('topo', c), ...bloco(id, c), ...(n < total ? bloco('rodape', c) : [])];
        const p = els.find((e: any) => e.nome === 'Página') as any;
        p.texto = `0${n} / 0${total}`;
        const num = els.find((e: any) => e.nome === 'Número') as any;
        if (num) num.texto = '0' + (n - 2);
        return pag(c.fundo, els);
      };
      const capa = pag(COR.preto, [
        foto(0, 0, 1080, 780),
        novaForma('retangulo', { x: 0, y: 480, w: 1080, h: 300, cor: 'rgba(5,5,5,0)', cor2: 'rgba(5,5,5,1)', nome: 'Degradê' }),
        novoTexto({ x: 90, y: 800, w: 900, h: 60, texto: 'ASSUNTO', fonte: 'Archivo', peso: 800, tamanho: 44, espacamento: 3, cor: COR.laranja, nome: 'Assunto' }),
        novoTexto({ x: 90, y: 868, w: 900, h: 290, texto: 'O título que faz a pessoa arrastar', fonte: 'Archivo', peso: 900, tamanho: 88, cor: COR.offwhite, alturaLinha: 1.06, destaque: { palavras: 'arrastar', cor: COR.laranja }, nome: 'Título' }),
        ...bloco('rodape', escuro),
      ]);
      return arte('Carrossel', 1080, 1350, [capa, card(2, claro, 'titulo'), card(3, escuro, 'numeral'), card(4, claro, 'numeral'), card(5, escuro, 'citacao'), card(6, claro, 'passos'), card(7, escuro, 'botao')]);
    },
  },
  {
    id: 'carrossel-mito',
    nome: 'Carrossel mito ou verdade',
    formato: 'carrossel',
    criar: () => {
      const claro = { cor: COR.brasa, texto: COR.preto, fundo: COR.offwhite }, escuro = { cor: COR.laranja, texto: COR.offwhite, fundo: COR.preto };
      return arte('Carrossel', 1080, 1350, [pag(COR.preto, [...bloco('impacto', escuro), ...bloco('rodape', escuro)]), ...[1, 2, 3].map(() => pag(COR.offwhite, [...bloco('mito-verdade', claro), ...bloco('rodape', claro)])), pag(COR.preto, bloco('botao', escuro))]);
    },
  },
  {
    id: 'story',
    nome: 'Story com frase',
    formato: 'story',
    criar: () =>
      arte('Story', 1080, 1920, [
        pag(COR.preto, [
          novaForma('circulo', { x: 640, y: -200, w: 700, h: 700, cor: COR.laranja, opacidade: 0.9, nome: 'Círculo' }),
          novoTexto({ x: 90, y: 760, w: 900, h: 400, texto: 'Uma frase que faz a pessoa parar.', fonte: 'Archivo', peso: 900, tamanho: 104, cor: COR.offwhite, alturaLinha: 1.05, nome: 'Frase' }),
          novoTexto({ x: 90, y: 1600, w: 900, h: 80, texto: 'Link no perfil', fonte: 'Inter', peso: 700, tamanho: 48, cor: COR.laranja, nome: 'Rodapé' }),
        ]),
      ]),
  },
  {
    id: 'banner',
    nome: 'Banner do canal (área segura no meio)',
    formato: 'banner',
    criar: () =>
      arte('Banner do canal', 2560, 1440, [
        pag(COR.preto, [
          foto(1500, 508, 520, 423, { nome: 'Foto (área segura)' }),
          novoTexto({ x: 560, y: 560, w: 940, h: 200, texto: 'NOME DO CANAL', fonte: 'Archivo Black', peso: 400, tamanho: 110, cor: COR.offwhite, nome: 'Nome' }),
          novoTexto({ x: 560, y: 720, w: 940, h: 120, texto: 'Vídeo novo toda semana', fonte: 'Inter', peso: 700, tamanho: 56, cor: COR.laranja, nome: 'Frase' }),
        ]),
      ]),
  },
];

// títulos e frases dos modelos diminuem a letra sozinhos quando o texto novo é maior
const CABE = /^(Título|Frase|Chamada|Nome|Subtítulo|Canal)$/;
export const MODELOS: ModeloPronto[] = BASE.map((m) => ({
  ...m,
  criar: () => {
    const a = m.criar();
    for (const p of a.paginas)
      for (const e of p.elementos as any[])
        if (e.tipo === 'texto' && CABE.test(e.nome || '')) e.caixa = { tamMax: e.tamanho, hMax: e.h };
    return a;
  },
}));

export function deModeloSalvo(a: Arte): Arte {
  const n = clonar(a);
  n.id = novoId('a');
  n.atualizado = Date.now();
  for (const p of n.paginas) {
    p.id = novoId('p');
    for (const e of p.elementos) e.id = novoId('e');
  }
  return n;
}
