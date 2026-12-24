import { novoId } from '../armazem';
import type { Texto, Imagem } from '../arte/modelo';

export type Midia = {
  id: string;
  nome: string;
  tipo: 'video' | 'audio' | 'imagem';
  duracao: number; // s (imagem: 0)
  w: number;
  h: number;
  capa?: string; // quadro pequeno (dataURL)
  quadros?: string[]; // tira de quadros para a linha do tempo
  onda?: number[]; // picos de áudio 0..1
};

export type Clipe = {
  id: string;
  midia: string;
  ini: number; // s dentro da mídia
  fim: number;
  volume: number; // 0..2
  ajuste: 'cobrir' | 'caber' | 'desfocado';
  zoom: number; // 1 = normal
  px: number; // deslocamento -1..1
  py: number;
  vel?: number; // velocidade (1 = normal)
  zoomLento?: boolean; // efeito "Ken Burns"
  transicao?: 'nenhuma' | 'esmaecer'; // na entrada deste clipe
};

export type Extra = {
  id: string;
  tipo: 'texto' | 'imagem';
  t0: number;
  dur: number;
  linha: number;
  el: Texto | Imagem;
  entrada: 'nenhuma' | 'surgir' | 'pop' | 'subir' | 'descer' | 'deslizar' | 'cortina';
  saida: 'nenhuma' | 'sumir' | 'subir' | 'descer' | 'deslizar' | 'encolher' | 'cortina';
  legenda?: boolean;
  // palavra por palavra (como a máquina): 'pop' cresce de 80% a 100%, 'aparecer' só surge
  palavras?: 'pop' | 'aparecer' | null;
  tempos?: number[] | null; // início de cada palavra (s desde t0), vindo da legenda automática
  // cartão de tela cheia (fundo de cor por trás do texto, entra com cortina diagonal)
  cartao?: { fundo: string; circulo?: string; corCirculo?: string } | null;
  // B-roll: vídeo por cima do principal
  broll?: { midia: string; ini: number; modo: 'cheio' | 'dividido' } | null;
};

export type FaixaAudio = {
  id: string;
  midia: string;
  t0: number;
  ini: number;
  fim: number;
  volume: number;
  linha: number;
  fadeIn: number;
  fadeOut: number;
};

export type ProjetoVideo = {
  id: string;
  tipo: 'video';
  nome: string;
  largura: number;
  altura: number;
  fps: number;
  fundo: string;
  midias: Midia[];
  principal: Clipe[];
  extras: Extra[];
  audios: FaixaAudio[];
  solto?: boolean; // textos e B-roll não acompanham os cortes do vídeo
  atualizado: number;
  capa?: string;
  nomeManual?: boolean;
};

export function novoProjetoVideo(nome: string, w: number, h: number): ProjetoVideo {
  return { id: novoId('v'), tipo: 'video', nome, largura: w, altura: h, fps: 30, fundo: '#000000', midias: [], principal: [], extras: [], audios: [], atualizado: Date.now() };
}

export const velDe = (c: Clipe) => c.vel || 1;
// quanto o clipe ocupa na linha do tempo
export const durClipe = (c: Clipe) => Math.max(0.05, (c.fim - c.ini) / velDe(c));

export function inicios(p: ProjetoVideo): number[] {
  const r: number[] = [];
  let t = 0;
  for (const c of p.principal) {
    r.push(t);
    t += durClipe(c);
  }
  return r;
}

export function duracaoTotal(p: ProjetoVideo): number {
  let t = p.principal.reduce((s, c) => s + durClipe(c), 0);
  for (const e of p.extras) t = Math.max(t, e.t0 + e.dur);
  for (const a of p.audios) t = Math.max(t, a.t0 + (a.fim - a.ini));
  return t;
}

export function clipeEm(p: ProjetoVideo, t: number): { clipe: Clipe; i: number; inicio: number; local: number } | null {
  let acc = 0;
  for (let i = 0; i < p.principal.length; i++) {
    const c = p.principal[i];
    const d = durClipe(c);
    if (t < acc + d || i === p.principal.length - 1) {
      if (t > acc + d) return null;
      return { clipe: c, i, inicio: acc, local: c.ini + Math.max(0, t - acc) * velDe(c) };
    }
    acc += d;
  }
  return null;
}

export function fmtTempo(s: number, casas = false) {
  s = Math.max(0, s);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${String(m).padStart(2, '0')}:${casas ? r.toFixed(1).padStart(4, '0') : String(Math.floor(r)).padStart(2, '0')}`;
}

// .srt → lista de legendas
export function lerSrt(txt: string): { t0: number; t1: number; texto: string }[] {
  const t = (s: string) => {
    const m = s.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000 : 0;
  };
  return txt
    .replace(/\r/g, '')
    .split(/\n\s*\n/)
    .map((b) => {
      const l = b.trim().split('\n');
      const i = l.findIndex((x) => x.includes('-->'));
      if (i < 0) return null;
      const [a, z] = l[i].split('-->');
      return { t0: t(a), t1: t(z), texto: l.slice(i + 1).join('\n').replace(/<[^>]+>/g, '') };
    })
    .filter(Boolean) as any;
}

// nome do projeto: o digitado, ou "Formato · 1º título (ou nome do 1º vídeo)"
export function nomeDoVideo(p: ProjetoVideo): string {
  if (p.nomeManual) return p.nome;
  const base = p.nome.split(' · ')[0];
  const tit = p.extras.find((e) => e.tipo === 'texto' && !e.legenda && (e.el as any).texto?.trim());
  let resto = tit ? String((tit.el as any).texto) : '';
  if (!resto) {
    const c = p.principal[0];
    resto = (c && p.midias.find((m) => m.id === c.midia)?.nome) || '';
  }
  resto = resto.replace(/\s+/g, ' ').trim();
  const pal = resto.split(' ');
  if (pal.length > 6) resto = pal.slice(0, 6).join(' ') + '…';
  return resto ? `${base} · ${resto}` : base;
}

export function fazerSrt(p: ProjetoVideo): string {
  const f = (s: number) => {
    const ms = Math.round(s * 1000);
    const d = (n: number, k = 2) => String(n).padStart(k, '0');
    return `${d(Math.floor(ms / 3600000))}:${d(Math.floor(ms / 60000) % 60)}:${d(Math.floor(ms / 1000) % 60)},${d(ms % 1000, 3)}`;
  };
  return p.extras
    .filter((e) => e.legenda && e.el.tipo === 'texto')
    .sort((a, b) => a.t0 - b.t0)
    .map((e, i) => `${i + 1}\n${f(e.t0)} --> ${f(e.t0 + e.dur)}\n${(e.el as Texto).texto}\n`)
    .join('\n');
}
