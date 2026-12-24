// Modelos prontos com a marca Euforia (a equipe troca foto e texto). Modelos salvos pela equipe ficam no navegador.
import { COR } from '../marca';
import { novoId } from '../armazem';
import { BLOCOS, CoresBloco, perfil, peca } from './blocos';
import { MODELOS_ANIMADOS } from './modelos-animados';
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
  ...MODELOS_ANIMADOS,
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
  // ---------- formatos que mais se repetem nas thumbs com milhões de views ----------
  {
    id: 'thumb-de-ate',
    nome: 'Thumb: de um número ao outro',
    formato: 'thumb',
    criar: () =>
      arte('Thumb', 1920, 1080, [
        pag('#101014', [
          peca('luz-suave', 460, 40, 1000, COR.laranja, '#FFFFFF', { opacidade: 0.75 }),
          foto(560, 180, 800, 900, { nome: 'Foto recortada' }),
          peca('vir-arco', 420, 10, 1080, '#E5322D', '#FFFFFF'),
          novoTexto({ x: 50, y: 450, w: 560, h: 220, texto: 'R$ 0', fonte: 'Archivo Black', peso: 400, tamanho: 190, cor: '#FFFFFF', alinhamento: 'center', sombra: { cor: 'rgba(0,0,0,0.7)', blur: 24, x: 0, y: 8 }, nome: 'Começo' }),
          novoTexto({ x: 1290, y: 450, w: 600, h: 220, texto: 'R$ 10 mil', fonte: 'Archivo Black', peso: 400, tamanho: 112, cor: '#FAC800', alinhamento: 'center', sombra: { cor: 'rgba(0,0,0,0.7)', blur: 24, x: 0, y: 8 }, nome: 'Chegada' }),
        ]),
      ]),
  },
  {
    id: 'thumb-dias',
    nome: 'Thumb: dia 1 x dia 30',
    formato: 'thumb',
    criar: () =>
      arte('Thumb', 1920, 1080, [
        pag(COR.preto, [
          foto(0, 0, 952, 1080, { nome: 'Foto do começo' }),
          foto(968, 0, 952, 1080, { nome: 'Foto do resultado' }),
          novaForma('retangulo', { x: 950, y: 0, w: 20, h: 1080, cor: '#FFFFFF', nome: 'Divisão' }),
          peca('vir-dia-1', 60, 50, 480, '#E5322D', '#FFFFFF'),
          peca('vir-dia-30', 1320, 50, 540, '#22B35E', '#FFFFFF'),
          peca('vir-arco', 640, 760, 640, '#FAC800', COR.preto),
        ]),
      ]),
  },
  {
    id: 'thumb-podcast',
    nome: 'Thumb: frase do convidado (podcast)',
    formato: 'thumb',
    criar: () =>
      arte('Thumb', 1920, 1080, [
        pag(COR.preto, [
          foto(0, 0, 640, 1080, { nome: 'Foto do convidado' }),
          foto(1280, 0, 640, 1080, { nome: 'Foto de quem entrevista' }),
          novoTexto({ x: 560, y: 290, w: 800, h: 150, texto: '“A frase que', fonte: 'Archivo', peso: 900, tamanho: 104, cor: '#FFFFFF', alinhamento: 'center', sombra: { cor: 'rgba(0,0,0,0.9)', blur: 30, x: 0, y: 4 }, nome: 'Frase' }),
          novoTexto({ x: 560, y: 440, w: 800, h: 150, texto: 'mudou tudo”', fonte: 'Archivo', peso: 900, tamanho: 104, cor: COR.preto, alinhamento: 'center', fundo: { cor: '#FAC800', pad: 20, raio: 10 }, nome: 'Frase em destaque' }),
          peca('vir-mic', 850, 690, 220, '#26262B', COR.laranja),
        ]),
      ]),
  },
  {
    id: 'thumb-aviso',
    nome: 'Thumb: aviso no celular',
    formato: 'thumb',
    criar: () =>
      arte('Thumb', 1920, 1080, [
        pag('#0E2A47', [
          peca('luz-suave', 1000, -60, 1100, '#3BA7FF', '#FFFFFF', { opacidade: 0.7 }),
          foto(1080, 60, 840, 1020, { nome: 'Foto recortada' }),
          novoTexto({ x: 90, y: 130, w: 1000, h: 380, texto: 'O AVISO QUE MUDOU MEU DIA', fonte: 'Archivo Black', peso: 400, tamanho: 140, cor: '#FFFFFF', alturaLinha: 1.02, destaque: { palavras: 'mudou', cor: '#FAC800' }, nome: 'Título' }),
          peca('vir-aviso', 60, 660, 1060, '#22B35E', '#FFFFFF', { rot: -3 }),
          novoTexto({ x: 268, y: 718, w: 800, h: 70, texto: 'Nome do aplicativo', fonte: 'Inter', peso: 800, tamanho: 56, cor: COR.preto, rot: -3, nome: 'Aplicativo' }),
          novoTexto({ x: 270, y: 786, w: 800, h: 70, texto: 'Você recebeu uma mensagem', fonte: 'Inter', peso: 500, tamanho: 50, cor: COR.preto, rot: -3, nome: 'Aviso' }),
        ]),
      ]),
  },
  // ---------- formatos dos carrosséis mais curtidos ----------
  ...(
    [
      ['claro', 'Carrossel: post de perfil (claro)', '#FFFFFF', COR.preto],
      ['escuro', 'Carrossel: post de perfil (escuro)', COR.preto, '#FFFFFF'],
    ] as const
  ).map(([id, nome, fundo, texto]) => ({
    id: 'carrossel-perfil-' + id,
    nome,
    formato: 'carrossel',
    criar: () => {
      const frase = (t: string, y = 330, o: any = {}) => novoTexto({ x: 90, y, w: 900, h: 520, texto: t, fonte: 'Inter', peso: 500, tamanho: 70, cor: texto, alturaLinha: 1.28, nome: 'Frase', ...o });
      const card = (els: any[], seta = true) => pag(fundo, [...perfil(90, 130, texto), ...els, ...(seta ? [peca('cv-seta-canto', 860, 1200, 130, texto, texto)] : [])]);
      return arte('Carrossel', 1080, 1350, [
        card([frase('A frase que a pessoa lê e pensa: “isso sou eu”.\n\nDuas ou três linhas bastam.')]),
        card([frase('O exemplo do dia a dia que prova a ideia.'), foto(90, 640, 435, 500, { raio: 24 }), foto(555, 640, 435, 500, { raio: 24 })]),
        card([frase('O que muda quando ela entende isso.\n\nUma ideia por card.')]),
        card([frase('Mande para quem precisa ler isso hoje.', 330, { h: 300 }), novoTexto({ x: 90, y: 720, w: 900, h: 70, texto: 'Vídeo completo no canal do YouTube', fonte: 'Inter', peso: 800, tamanho: 48, cor: texto, nome: 'Canal' }), peca('rd-app-youtube', 90, 840, 150, '#FF0000', '#FFFFFF')], false),
      ]);
    },
  })),
  {
    id: 'carrossel-noticia',
    nome: 'Carrossel: notícia com foto em cima',
    formato: 'carrossel',
    criar: () => {
      const topo = (cor: string, n: number) => [
        novoTexto({ x: 70, y: 50, w: 600, h: 56, texto: '@seucanal', fonte: 'Inter', peso: 700, tamanho: 44, cor, nome: '@' }),
        novoTexto({ x: 710, y: 50, w: 300, h: 56, texto: `0${n} / 05`, fonte: 'Inter', peso: 700, tamanho: 44, cor, alinhamento: 'right', nome: 'Página' }),
      ];
      const interno = (n: number) => pag(COR.offwhite, [
        ...topo('#6B6B6B', n),
        novoTexto({ x: 70, y: 160, w: 940, h: 200, texto: 'O fato principal deste card em até três linhas', fonte: 'Archivo', peso: 900, tamanho: 64, cor: COR.preto, alturaLinha: 1.1, nome: 'Título' }),
        novaForma('retangulo', { x: 70, y: 400, w: 940, h: 4, cor: COR.preto, nome: 'Linha' }),
        novoTexto({ x: 70, y: 436, w: 940, h: 240, texto: 'O contexto em poucas linhas: o que aconteceu, com quem, e por que isso importa para quem está lendo.', fonte: 'Inter', peso: 500, tamanho: 46, cor: '#4A4A4A', alturaLinha: 1.32, nome: 'Texto' }),
        foto(0, 720, 1080, 630),
      ]);
      return arte('Carrossel', 1080, 1350, [
        pag(COR.preto, [
          foto(0, 0, 1080, 840),
          novaForma('retangulo', { x: 0, y: 560, w: 1080, h: 282, cor: 'rgba(5,5,5,0)', cor2: 'rgba(5,5,5,1)', nome: 'Degradê' }),
          peca('cv-barra-assunto', 70, 816, 330, COR.laranja, '#FFFFFF'),
          novoTexto({ x: 70, y: 834, w: 330, h: 56, texto: 'ASSUNTO', fonte: 'Archivo', peso: 800, tamanho: 44, cor: COR.preto, alinhamento: 'center', nome: 'Assunto' }),
          novoTexto({ x: 70, y: 936, w: 940, h: 250, texto: 'Por que tanta gente está falando disso (e o que muda para você)', fonte: 'Archivo', peso: 900, tamanho: 72, cor: '#FFFFFF', alturaLinha: 1.08, destaque: { palavras: 'falando disso', cor: COR.laranja }, nome: 'Título' }),
          foto(70, 1224, 72, 72, { raio: 36, nome: 'Foto do perfil' }),
          novoTexto({ x: 162, y: 1234, w: 500, h: 56, texto: '@seucanal', fonte: 'Inter', peso: 700, tamanho: 44, cor: '#FFFFFF', nome: '@' }),
        ]),
        interno(2), interno(3), interno(4),
        pag(COR.preto, bloco('redes', { cor: COR.laranja, texto: COR.offwhite, fundo: COR.preto })),
      ]);
    },
  },
  {
    id: 'carrossel-mosaico',
    nome: 'Card de mosaico com frase no meio',
    formato: 'carrossel',
    criar: () =>
      arte('Mosaico', 1080, 1350, [
        pag('#FFFFFF', [
          ...Array.from({ length: 9 }, (_, i) => i).filter((i) => i !== 4).map((i) => foto((i % 3) * 360, Math.floor(i / 3) * 450, 360, 450)),
          novoTexto({ x: 375, y: 545, w: 330, h: 260, texto: 'a frase curta que todo mundo entende', fonte: 'Inter', peso: 500, tamanho: 50, cor: COR.preto, alinhamento: 'center', alturaLinha: 1.25, nome: 'Frase' }),
        ]),
      ]),
  },
  {
    id: 'carrossel-caixas',
    nome: 'Capa com título em caixas soltas',
    formato: 'carrossel',
    criar: () => {
      const caixa = (x: number, y: number, w: number, h: number, t: string, al = 'left') => [
        novaForma('retangulo', { x, y, w, h, cor: '#D6D2C8', nome: 'Caixa' }),
        novoTexto({ x: x + 30, y: y + 26, w: w - 60, h: h - 50, texto: t, fonte: 'Archivo', peso: 900, tamanho: 92, cor: COR.preto, alinhamento: al as any, alturaLinha: 1.02, maiusculas: true, nome: 'Título' }),
      ];
      return arte('Carrossel', 1080, 1350, [
        pag(COR.laranja, [...caixa(60, 90, 760, 370, 'A primeira parte do título'), ...caixa(300, 500, 720, 270, 'a virada da ideia', 'right'), ...caixa(60, 810, 900, 370, 'e a promessa que faz arrastar'), peca('cv-seta-canto', 860, 1225, 150, COR.preto, COR.preto)]),
      ]);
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
