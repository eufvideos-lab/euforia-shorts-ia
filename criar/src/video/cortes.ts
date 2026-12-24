// Cortes que mantêm tudo no lugar: quando o vídeo principal muda (cortar, aparar, reordenar, acelerar),
// textos, legendas e B-roll andam junto com o trecho de vídeo em que estavam.
import { novoId } from '../armazem';
import type { Texto } from '../arte/modelo';
import { Clipe, Extra, ProjetoVideo, clipeEm, durClipe, inicios, velDe } from './modelo';

type Lugar = { t: number; vivo: boolean }; // vivo = o instante ainda existe no vídeo novo
type Mapa = (t: number) => Lugar;

const durPrincipal = (p: ProjetoVideo) => p.principal.reduce((s, c) => s + durClipe(c), 0);

function aplicarMapa(antes: ProjetoVideo, depois: ProjetoVideo, mapa: Mapa): ProjetoVideo {
  const extras: Extra[] = [];
  for (const e of antes.extras) {
    const a = mapa(e.t0), b = mapa(Math.max(e.t0, e.t0 + e.dur - 0.001));
    if (!a.vivo && !b.vivo && Math.abs(a.t - b.t) < 0.05) continue; // o trecho inteiro saiu
    let dur = b.t - a.t + (b.vivo ? 0.001 : 0);
    if (dur <= 0 || (e.dur > 0 && dur > e.dur * 4)) dur = e.dur; // atravessava clipes que trocaram de ordem
    if (dur < 0.08) continue;
    const n: Extra = { ...e, t0: a.t, dur };
    if (e.broll && !a.vivo) {
      // perdeu o começo: o B-roll segue do ponto em que a parte que ficou estava
      let corte = 0;
      while (corte < e.dur && !mapa(e.t0 + corte).vivo) corte += 0.02;
      n.broll = { ...e.broll, ini: e.broll.ini + corte };
    }
    if (e.tempos && e.el.tipo === 'texto') {
      // legenda da fala: as palavras cortadas somem do texto
      const palavras = e.el.texto.split(/\s+/).filter(Boolean);
      if (palavras.length === e.tempos.length) {
        const fica = e.tempos.map((t) => mapa(e.t0 + t + 0.03));
        if (!fica.some((f) => f.vivo)) continue;
        if (fica.some((f) => !f.vivo)) n.el = { ...e.el, texto: palavras.filter((_, i) => fica[i].vivo).join(' ') } as Texto;
        n.tempos = fica.filter((f) => f.vivo).map((f) => Math.max(0, f.t - 0.03 - a.t));
      }
    }
    extras.push(n);
  }
  // música não é picotada: só muda de lugar se começava depois do corte, e não passa do novo fim
  const fimAntes = durPrincipal(antes), fimAgora = durPrincipal(depois);
  const audios = antes.audios
    .map((x) => {
      const t0 = x.t0 < 0.05 ? x.t0 : mapa(x.t0).t;
      const passava = x.t0 + (x.fim - x.ini) > fimAntes + 0.05;
      return { ...x, t0, fim: passava || !depois.principal.length ? x.fim : Math.min(x.fim, x.ini + Math.max(0, fimAgora - t0)) };
    })
    .filter((x) => x.fim - x.ini > 0.05);
  return { ...depois, extras, audios };
}

// "depois" já tem a linha principal nova; traz os textos, o B-roll e a música junto.
export function acompanhar(antes: ProjetoVideo, depois: ProjetoVideo): ProjetoVideo {
  if (antes.solto) return depois;
  const iniD = inicios(depois), D0 = durPrincipal(antes), D1 = durPrincipal(depois);
  const mapa: Mapa = (t) => {
    if (t >= D0) return { t: D1 + (t - D0), vivo: true };
    const a = clipeEm(antes, t)!;
    // o clipe saiu: vale o começo do próximo que ficou
    for (let k = a.i; k < antes.principal.length; k++) {
      const j = depois.principal.findIndex((c) => c.id === antes.principal[k].id);
      if (j < 0) continue;
      if (k > a.i) return { t: iniD[j], vivo: false };
      const c = depois.principal[j];
      const dentro = Math.max(c.ini, Math.min(c.fim, a.local));
      return { t: iniD[j] + (dentro - c.ini) / velDe(c), vivo: a.local >= c.ini - 1e-6 && a.local < c.fim };
    }
    return { t: D1, vivo: false };
  };
  return aplicarMapa(antes, depois, mapa);
}

// Tira do vídeo pronto os trechos [de, até] (segundos da linha do tempo) e fecha o buraco.
export function removerTrechos(p: ProjetoVideo, trechos: [number, number][]): ProjetoVideo {
  const D = durPrincipal(p);
  const lista: [number, number][] = [];
  for (const [a, b] of trechos.map(([a, b]) => [Math.max(0, a), Math.min(D, b)] as [number, number]).filter(([a, b]) => b - a > 0.02).sort((x, y) => x[0] - y[0])) {
    const u = lista[lista.length - 1];
    if (u && a <= u[1] + 0.02) u[1] = Math.max(u[1], b);
    else lista.push([a, b]);
  }
  if (!lista.length) return p;
  const ini = inicios(p);
  const principal: Clipe[] = [];
  p.principal.forEach((c, i) => {
    const t0 = ini[i], t1 = t0 + durClipe(c), v = velDe(c);
    let de = t0, primeiro = true;
    const por = (a: number, b: number) => {
      if (b - a < 0.04) return;
      principal.push({ ...c, id: primeiro ? c.id : novoId('c'), ini: c.ini + (a - t0) * v, fim: c.ini + (b - t0) * v, transicao: primeiro ? c.transicao : 'nenhuma' });
      primeiro = false;
    };
    for (const [a, b] of lista) {
      if (b <= t0 || a >= t1) continue;
      por(de, Math.min(a, t1));
      de = Math.max(de, b);
    }
    por(de, t1);
  });
  const mapa: Mapa = (t) => {
    let fora = 0;
    for (const [a, b] of lista) {
      if (t < a) break;
      if (t < b) return { t: a - fora, vivo: false };
      fora += b - a;
    }
    return { t: t - fora, vivo: true };
  };
  const depois = { ...p, principal };
  return p.solto ? depois : aplicarMapa(p, depois, mapa);
}

// Divide um texto ou B-roll na agulha sem repetir nada na segunda metade.
export function dividirExtra(e: Extra, t: number): [Extra, Extra] {
  const d = t - e.t0;
  const a: Extra = { ...e, dur: d }, b: Extra = { ...e, id: novoId('x'), t0: t, dur: e.dur - d };
  if (e.broll) b.broll = { ...e.broll, ini: e.broll.ini + d };
  if (e.legenda && e.el.tipo === 'texto') {
    const palavras = e.el.texto.split(/\s+/).filter(Boolean);
    const tempos = e.tempos?.length === palavras.length ? e.tempos : null;
    const n = tempos ? tempos.filter((x) => x < d).length : Math.round((palavras.length * d) / e.dur);
    if (n > 0 && n < palavras.length) {
      a.el = { ...e.el, texto: palavras.slice(0, n).join(' ') };
      b.el = { ...e.el, texto: palavras.slice(n).join(' ') };
      a.tempos = tempos && tempos.slice(0, n);
      b.tempos = tempos && tempos.slice(n).map((x) => x - d);
    }
  }
  return [a, b];
}

// ---------- pausas ----------
export const PASSO_VOLUME = 0.02; // s por ponto do volume

// Volume da mídia (0..1 a cada 20 ms) → pausas [de, até] em segundos da mídia.
export function acharPausas(vol: Float32Array, minimo: number, folga = 0.12): [number, number][] {
  if (vol.length < 25) return [];
  const db = Float32Array.from(vol, (v) => 20 * Math.log10(Math.max(v, 1e-5)));
  const ord = Float32Array.from(db).sort();
  const p = (q: number) => ord[Math.min(ord.length - 1, Math.floor(ord.length * q))];
  const fala = p(0.9), chao = p(0.05);
  if (fala - chao < 10) return []; // som constante (música alta ou só silêncio): não dá para separar
  const limite = Math.min(fala - 16, Math.max(chao + 0.3 * (fala - chao), fala - 34));
  const saida: [number, number][] = [];
  let ini = -1;
  for (let i = 0; i <= db.length; i++) {
    // um estalo de até 60 ms no meio não quebra a pausa
    const quieto = i < db.length && (db[i] < limite || (ini >= 0 && i + 3 < db.length && db[i + 3] < limite && db[i + 2] < limite && db[i + 1] < limite));
    if (quieto) {
      if (ini < 0) ini = i;
    } else if (ini >= 0) {
      const a = ini * PASSO_VOLUME, b = i * PASSO_VOLUME;
      if (b - a >= minimo) saida.push([ini === 0 ? 0 : a + folga, i >= db.length ? b : b - folga]);
      ini = -1;
    }
  }
  return saida.filter(([a, b]) => b - a > 0.1);
}

// Pausas de cada mídia levadas para a linha do tempo do projeto.
export function pausasNaLinha(p: ProjetoVideo, porMidia: Map<string, [number, number][]>): [number, number][] {
  const ini = inicios(p);
  const saida: [number, number][] = [];
  p.principal.forEach((c, i) => {
    for (const [a, b] of porMidia.get(c.midia) || []) {
      const x = Math.max(a, c.ini), y = Math.min(b, c.fim);
      if (y - x > 0.1) saida.push([ini[i] + (x - c.ini) / velDe(c), ini[i] + (y - c.ini) / velDe(c)]);
    }
  });
  return saida;
}

