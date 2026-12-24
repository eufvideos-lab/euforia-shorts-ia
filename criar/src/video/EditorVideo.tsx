import { LogoCut, useIconeDaAba } from '../logos';
import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ProjetoVideo, Midia, Clipe, Extra, FaixaAudio, durClipe, velDe, inicios, duracaoTotal, clipeEm, fmtTempo, lerSrt, nomeDoVideo } from './modelo';
import { desenharQuadro, buscar, brollEm, Fontes } from './motor';
import { exportarVideo } from './exportar';
import { acompanhar, dividirExtra, removerTrechos } from './cortes';
import { somDoProjeto, somMono, volumeDe, ondaDe, esquecerSom } from './som';
import { Faixas, larguraDaLinha, ALT_EXTRA, ALT_AUDIO } from './Faixas';
import { PainelCortes, ListaLegendas } from './PainelCortes';
import { buscarNoBanco, baixarDoBanco, ItemBanco } from '../banco';
import { transcrever, transcrevendo, pararTranscricao, emBlocos, palavroesEm, Qualidade } from './transcrever';
import { novoTexto, novaImagem, Texto, Imagem } from '../arte/modelo';
import { alturaTexto, carregarFontesDe, quandoCarregarImagem } from '../arte/render';
import { tirarFundoPessoa } from '../arte/recorte';
import { COR, FONTES } from '../marca';
import { jaGuardou, semTrocar, telaAtual } from '../atualizar';
import { guardar, ler, novoId, baixar, nomeArquivo, todos } from '../armazem';
import { Num, Deslizar, Cor, Alternar, Icone, avisar, escolherArquivos, prepararFoto } from '../ui';

type SelV = { tipo: 'clipe' | 'extra' | 'audio'; id: string } | null;

type ArrastoTL =
  | { tipo: 'extra' | 'audio'; modo: 'mover' | 'esq' | 'dir'; id: string; x0: number; y0: number; orig: any; moveu: boolean }
  | { tipo: 'clipe'; modo: 'mover' | 'esq' | 'dir'; id: string; x0: number; orig: Clipe; antes: ProjetoVideo; alvo?: number; moveu: boolean }
  | { tipo: 'agulha' };

// função que não muda de identidade mas sempre roda a versão mais nova (para os painéis memorizados)
function useEstavel<F extends (...a: any[]) => any>(f: F): F {
  const r = useRef(f);
  r.current = f;
  return useCallback(((...a: any[]) => r.current(...a)) as F, []);
}

export default function EditorVideo({ inicial, aoSair, onde = 0 }: { inicial: ProjetoVideo; aoSair: () => void; onde?: number }) {
  useIconeDaAba('cut');
  const [p, setPCru] = useState<ProjetoVideo>(() => ({ fps: 30, fundo: '#000000', midias: [], principal: [], extras: [], audios: [], ...inicial }));
  const [tempo, setTempo] = useState(0);
  const [tocando, setTocando] = useState(false);
  const [sel, setSel] = useState<SelV>(null);
  const [aba, setAba] = useState('midia');
  const [pxs, setPxs] = useState(60);
  const [salvo, setSalvo] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [exportando, setExportando] = useState<{ f: number; txt: string } | null>(null);
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const [escalaPrevia, setEscalaPrevia] = useState(0.3);
  
  const pRef = useRef(p);
  pRef.current = p;
  const tempoRef = useRef(0);
  const desfazer = useRef<ProjetoVideo[]>([]);
  const refazer = useRef<ProjetoVideo[]>([]);
  const ultimo = useRef({ t: 0, chave: '' });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previaRef = useRef<HTMLDivElement>(null);
  const tlRef = useRef<HTMLDivElement>(null);
  const fontes = useRef<Fontes>({ videos: new Map(), imagens: new Map() });
  const audiosEl = useRef<Map<string, HTMLAudioElement>>(new Map());
  const relogio = useRef({ base: 0, inicio: 0 });
  const raf = useRef(0);
  const cancelar = useRef(false);
  const arrastoTL = useRef<ArrastoTL | null>(null);
  const [fantasma, setFantasma] = useState<number | null>(null);
  const [pausas, setPausas] = useState<[number, number][] | null>(null);
  // a mudança que mexe no tamanho do vídeo apaga as marcas de pausa, que já não valem
  useEffect(() => setPausas(null), [p.principal]);

  const dur = duracaoTotal(p);

  // ---------- histórico ----------
  const setP = useCallback((n: ProjetoVideo, chave = '') => {
    const agora = Date.now();
    if (!(chave && chave === ultimo.current.chave && agora - ultimo.current.t < 800)) {
      desfazer.current.push(pRef.current);
      if (desfazer.current.length > 80) desfazer.current.shift();
      refazer.current = [];
    }
    ultimo.current = { t: agora, chave };
    pRef.current = n;
    setPCru(n);
    setSalvo(false);
  }, []);
  const setPSem = (n: ProjetoVideo) => {
    pRef.current = n;
    setPCru(n);
    setSalvo(false);
  };
  const voltarPasso = () => {
    const a = desfazer.current.pop();
    if (!a) return;
    refazer.current.push(pRef.current);
    pRef.current = a;
    setPCru(a);
    setSalvo(false);
  };
  const avancarPasso = () => {
    const a = refazer.current.pop();
    if (!a) return;
    desfazer.current.push(pRef.current);
    pRef.current = a;
    setPCru(a);
    setSalvo(false);
  };

  const mudarClipe = (id: string, patch: Partial<Clipe>, chave = '', sem = false) => {
    let n: ProjetoVideo = { ...pRef.current, principal: pRef.current.principal.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
    if (patch.ini != null || patch.fim != null || patch.vel != null) n = acompanhar(pRef.current, n);
    sem ? setPSem(n) : setP(n, chave);
  };
  const mudarExtra = (id: string, patch: Partial<Extra> | ((e: Extra) => Partial<Extra>), chave = '', sem = false) => {
    const n = {
      ...pRef.current,
      extras: pRef.current.extras.map((e) => {
        if (e.id !== id) return e;
        const pt = typeof patch === 'function' ? patch(e) : patch;
        const ne: Extra = { ...e, ...pt };
        if (ne.el.tipo === 'texto') ne.el = { ...ne.el, h: alturaTexto(ne.el as Texto) };
        return ne;
      }),
    };
    sem ? setPSem(n) : setP(n, chave);
  };
  const mudarEl = (id: string, patch: any, chave = '', sem = false) => mudarExtra(id, (e) => ({ el: { ...e.el, ...patch } as any }), chave, sem);
  const mudarAudio = (id: string, patch: Partial<FaixaAudio>, chave = '', sem = false) => {
    const n = { ...pRef.current, audios: pRef.current.audios.map((a) => (a.id === id ? { ...a, ...patch } : a)) };
    sem ? setPSem(n) : setP(n, chave);
  };

  // ---------- mídias: abrir do navegador ----------
  const prepararFonte = useCallback(async (m: Midia, url: string) => {
    if (m.tipo === 'video') {
      if (fontes.current.videos.has(m.id)) return;
      const v = document.createElement('video');
      v.preload = 'auto';
      v.playsInline = true;
      v.src = url;
      v.addEventListener('loadeddata', () => desenhar());
      v.addEventListener('seeked', () => !tocandoRef.current && desenhar());
      fontes.current.videos.set(m.id, v);
    } else if (m.tipo === 'imagem') {
      if (fontes.current.imagens.has(m.id)) return;
      const i = new Image();
      i.onload = () => desenhar();
      i.src = url;
      fontes.current.imagens.set(m.id, i);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const mapa = new Map<string, string>();
      for (const m of pRef.current.midias) {
        const b = await ler<Blob>('arquivos', 'midia:' + m.id);
        if (!b) continue;
        const u = URL.createObjectURL(b);
        mapa.set(m.id, u);
        prepararFonte(m, u);
      }
      setUrls(mapa);
      setTimeout(() => irPara(onde), 300);
    })();
    quandoCarregarImagem(() => desenhar());
    return () => {
      cancelAnimationFrame(raf.current);
      for (const v of fontes.current.videos.values()) v.pause();
      for (const a of audiosEl.current.values()) a.pause();
      for (const v of reservas.current.values()) v.removeAttribute('src');
      somAlto.current?.ctx.close();
      esquecerSom();
    };
  }, []);

  // sair com algo por salvar ou no meio da exportação: o navegador pergunta antes
  useEffect(() => {
    if (salvo && !exportando) return;
    const f = (e: BeforeUnloadEvent) => { if (!jaGuardou()) e.preventDefault(); };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, [salvo, !!exportando]);

  const importar = async (arqs: File[]) => {
    const novas: Midia[] = [];
    const mapa = new Map(urls);
    const leves = new Set<string>();
    for (const f of arqs) {
      const tipo: Midia['tipo'] | null = f.type.startsWith('video/') ? 'video' : f.type.startsWith('audio/') ? 'audio' : f.type.startsWith('image/') ? 'imagem' : /\.(mp4|mov|webm|mkv)$/i.test(f.name) ? 'video' : /\.(mp3|wav|m4a|aac|ogg)$/i.test(f.name) ? 'audio' : null;
      if (!tipo) {
        avisar(`"${f.name}" não é vídeo, áudio nem imagem.`, 4000);
        continue;
      }
      setOcupado(`Abrindo ${f.name}…`);
      const id = novoId('m');
      let blob: Blob = f;
      let w = 0, h = 0, duracao = 0, capa: string | undefined;
      try {
        if (tipo === 'imagem') {
          const ft = await prepararFoto(f, 3840);
          blob = await (await fetch(ft.src)).blob();
          w = ft.w;
          h = ft.h;
          capa = await miniatura(ft.src, 120);
        } else {
          const u = URL.createObjectURL(f);
          const el = document.createElement(tipo === 'video' ? 'video' : 'audio') as HTMLVideoElement;
          el.preload = 'metadata';
          el.muted = true;
          el.src = u;
          await new Promise<void>((ok, erro) => {
            el.onloadedmetadata = () => ok();
            el.onerror = () => erro(new Error(tipo === 'video' ? 'este PC não abre esse formato de vídeo (comum em vídeo de iPhone, HEVC). Abra no Chrome atualizado ou peça o vídeo em MP4 "mais compatível".' : 'este formato de áudio não abre aqui (use MP3, M4A ou WAV).'));
          });
          duracao = el.duration;
          w = el.videoWidth || 0;
          h = el.videoHeight || 0;
          URL.revokeObjectURL(u);
          if (tipo === 'video' && !w) throw new Error('este PC não abre esse formato de vídeo (comum em vídeo de iPhone, HEVC). Abra no Chrome atualizado ou peça o vídeo em MP4 "mais compatível".');
        }
      } catch (e: any) {
        avisar(`${f.name}: ${e.message}`, 6000);
        continue;
      }
      try {
        await guardar('arquivos', 'midia:' + id, blob);
      } catch {
        avisar(`Não coube no navegador: ${f.name}. Libere espaço no computador ou apague projetos antigos na tela inicial.`, 9000);
        continue;
      }
      if (/\.(mp4|mov|m4a|m4v)$/i.test(f.name)) leves.add(id);
      const url = URL.createObjectURL(blob);
      mapa.set(id, url);
      const m: Midia = { id, nome: f.name.replace(/\.[^.]+$/, ''), tipo, duracao, w, h, capa };
      prepararFonte(m, url);
      novas.push(m);
    }
    setOcupado(null);
    setUrls(mapa);
    if (!novas.length) return;
    let n = { ...pRef.current, midias: [...pRef.current.midias, ...novas] };
    // linha do tempo vazia: já põe tudo nela. Com vídeo já montado, vídeos e fotos ficam só na biblioteca
    // (clique para pôr no fim ou "Pôr como B-roll"); música entra no ponto da agulha
    const vazia = !n.principal.length;
    for (const m of novas) if (vazia || m.tipo === 'audio') n = colocarNaLinha(n, m);
    setP(n);
    if (!vazia && novas.some((m) => m.tipo !== 'audio')) avisar('Importado para a biblioteca. Clique para pôr no fim ou use "Pôr como B-roll".', 5000);
    // tira de quadros e onda do áudio (em segundo plano)
    const juntar = (id: string, r: Partial<Midia>) => setPSem({ ...pRef.current, midias: pRef.current.midias.map((x) => (x.id === id ? { ...x, ...r } : x)) });
    (async () => {
      for (const m of novas) if (m.tipo === 'video') {
        const r = await gerarQuadros(m, mapa.get(m.id)!);
        if (r) juntar(m.id, r);
      }
      for (const m of novas) {
        // MP4/MOV/M4A é lido aos pedaços; os outros abrem inteiros na memória, então os muito longos ficam sem onda
        if (m.tipo === 'imagem' || (m.duracao > 1500 && !leves.has(m.id))) continue;
        const v = await volumeDe(mapa.get(m.id)!);
        if (v) juntar(m.id, { onda: ondaDe(v) });
      }
    })();
  };

  const colocarNaLinha = (n: ProjetoVideo, m: Midia): ProjetoVideo => {
    if (m.tipo === 'audio') {
      const t0 = tempoRef.current;
      const linha = linhaLivre(n.audios, t0, t0 + m.duracao);
      return { ...n, audios: [...n.audios, { id: novoId('a'), midia: m.id, t0, ini: 0, fim: m.duracao, volume: 1, linha, fadeIn: 0, fadeOut: 0 }] };
    }
    const c: Clipe = { id: novoId('c'), midia: m.id, ini: 0, fim: m.tipo === 'imagem' ? 4 : m.duracao, volume: 1, ajuste: 'cobrir', zoom: 1, px: 0, py: 0, transicao: 'nenhuma' };
    // vídeo deitado num projeto em pé (ou o contrário): começa com fundo desfocado
    if (m.w && m.h && Math.sign(m.w - m.h) !== Math.sign(n.largura - n.altura)) c.ajuste = 'desfocado';
    return { ...n, principal: [...n.principal, c] };
  };

  const adicionarImagemPorCima = async (m: Midia) => {
    const u = urls.get(m.id);
    if (!u) return;
    const dataUrl = await blobParaDataUrl(await (await fetch(u)).blob());
    const P = pRef.current;
    const s = Math.min((P.largura * 0.5) / m.w, (P.altura * 0.5) / m.h);
    const im = novaImagem(dataUrl, m.w, m.h, { w: m.w * s, h: m.h * s });
    im.x = (P.largura - im.w) / 2;
    im.y = (P.altura - im.h) / 2;
    adicionarExtra('imagem', im, 4);
  };

  const adicionarBroll = (m: Midia) => {
    const P = pRef.current;
    const t0 = tempoRef.current;
    const dur = m.tipo === 'video' ? Math.min(4, Math.max(0.5, m.duracao || 4)) : 3;
    const el = novaImagem('', P.largura, P.altura, { x: 0, y: 0, w: P.largura, h: P.altura, nome: 'B-roll' });
    const e: Extra = { id: novoId('x'), tipo: 'imagem', t0, dur, linha: linhaLivre(P.extras, t0, t0 + dur), el, entrada: 'nenhuma', saida: 'nenhuma', broll: { midia: m.id, ini: 0, modo: 'cheio' } };
    setP({ ...P, extras: [...P.extras, e] });
    setSel({ tipo: 'extra', id: e.id });
    avisar('B-roll colocado no ponto da agulha. Puxe as pontas na linha do tempo para mudar o tempo.');
  };

  const adicionarExtra = (tipo: 'texto' | 'imagem', el: Texto | Imagem, dur = 3, legenda = false, mais: Partial<Extra> = {}) => {
    const P = pRef.current;
    const t0 = tempoRef.current;
    if (el.tipo === 'texto') el.h = alturaTexto(el);
    const e: Extra = { id: novoId('x'), tipo, t0, dur, linha: linhaLivre(P.extras, t0, t0 + dur), el, entrada: legenda ? 'nenhuma' : 'pop', saida: 'nenhuma', legenda, ...mais };
    setP({ ...P, extras: [...P.extras, e] });
    setSel({ tipo: 'extra', id: e.id });
    return e;
  };

  // ---------- desenho e reprodução ----------
  const tocandoRef = useRef(false);
  const desenhar = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const P = pRef.current;
    if (c.width !== P.largura || c.height !== P.altura) {
      c.width = P.largura;
      c.height = P.altura;
    }
    desenharQuadro(c.getContext('2d')!, P, tempoRef.current, fontes.current);
  }, []);

  useLayoutEffect(() => {
    if (!tocandoRef.current) desenhar();
  }, [p, desenhar]);
  useEffect(() => {
    carregarFontesDe(p.extras.map((e) => ({ id: '', fundo: { tipo: 'cor', cor: '' }, elementos: [e.el] }) as any)).then(() => desenhar());
  }, [p.extras]);

  // B-roll: um <video> mudo só dele (pode ser o mesmo arquivo do vídeo principal)
  const videoDoBroll = (e: Extra) => {
    const k = 'broll:' + e.id;
    let v = fontes.current.videos.get(k);
    const m = pRef.current.midias.find((x) => x.id === e.broll?.midia);
    const u = e.broll && urls.get(e.broll.midia);
    if (!v && u && m?.tipo === 'video') {
      v = document.createElement('video');
      v.muted = true;
      v.preload = 'auto';
      v.playsInline = true;
      v.src = u;
      v.addEventListener('seeked', () => !tocandoRef.current && desenhar());
      v.addEventListener('loadeddata', () => !tocandoRef.current && desenhar());
      fontes.current.videos.set(k, v);
    }
    return v || null;
  };

  // Cortes secos no mesmo arquivo: um segundo <video> já espera parado no começo do próximo trecho,
  // senão a prévia engasga a cada pausa cortada.
  const reservas = useRef<Map<string, HTMLVideoElement>>(new Map());
  const prepararProximo = (P: ProjetoVideo, i: number, falta: number) => {
    const atual = P.principal[i], prox = P.principal[i + 1];
    if (!prox || falta > 4) return;
    if (P.midias.find((m) => m.id === prox.midia)?.tipo !== 'video') return;
    let v = fontes.current.videos.get(prox.midia);
    if (prox.midia === atual.midia) {
      if (emenda(atual, prox)) return;
      v = reservas.current.get(prox.midia);
      const u = urls.get(prox.midia);
      if (!v && u) {
        v = document.createElement('video');
        v.preload = 'auto';
        v.playsInline = true;
        v.src = u;
        reservas.current.set(prox.midia, v);
      }
    }
    if (v && v.paused && !v.seeking && v.readyState > 0 && Math.abs(v.currentTime - prox.ini) > 0.01) v.currentTime = prox.ini;
  };

  // volume acima de 100% (nivelar a voz): o <video> sozinho não passa de 100%
  const somAlto = useRef<{ ctx: AudioContext; ganhos: Map<HTMLMediaElement, GainNode> } | null>(null);
  const volumeEm = (el: HTMLMediaElement, vol: number) => {
    el.volume = Math.max(0, Math.min(1, vol));
    el.muted = vol <= 0;
    let g = somAlto.current?.ganhos.get(el);
    if (vol > 1 && !g) {
      if (!somAlto.current) somAlto.current = { ctx: new AudioContext(), ganhos: new Map() };
      const { ctx, ganhos } = somAlto.current;
      g = ctx.createGain();
      ctx.createMediaElementSource(el).connect(g).connect(ctx.destination);
      ganhos.set(el, g);
    }
    if (g) {
      g.gain.value = Math.max(1, vol);
      if (somAlto.current!.ctx.state === 'suspended') somAlto.current!.ctx.resume();
    }
  };

  const pararTudo = () => {
    for (const v of fontes.current.videos.values()) v.pause();
    for (const v of reservas.current.values()) v.pause();
    for (const a of audiosEl.current.values()) a.pause();
  };

  const irPara = async (t: number) => {
    const P = pRef.current;
    t = Math.max(0, Math.min(duracaoTotal(P), t));
    tempoRef.current = t;
    setTempo(t);
    relogio.current = { base: t, inicio: performance.now() };
    if (tocandoRef.current) {
      pararTudo();
      return;
    }
    const a = clipeEm(P, t);
    desenhar();
    const br = brollEm(P, t);
    const vb = br ? videoDoBroll(br) : null;
    if (br && vb) buscar(vb, Math.min(br.broll!.ini + (t - br.t0), (vb.duration || 1e9) - 0.01)).then(() => tempoRef.current === t && desenhar());
    if (a) {
      const m = P.midias.find((x) => x.id === a.clipe.midia);
      const v = m?.tipo === 'video' ? fontes.current.videos.get(m.id) : null;
      if (v) {
        await buscar(v, Math.min(a.local, (v.duration || a.local) - 0.01));
        if (tempoRef.current === t) desenhar();
      }
    }
  };

  const audioDe = (a: FaixaAudio) => {
    let el = audiosEl.current.get(a.id);
    const u = urls.get(a.midia);
    if (!el && u) {
      el = new Audio(u);
      el.preload = 'auto';
      audiosEl.current.set(a.id, el);
    }
    return el;
  };

  const passo = () => {
    const P = pRef.current;
    const D = duracaoTotal(P);
    const agora = performance.now();
    let t = relogio.current.base + (agora - relogio.current.inicio) / 1000;
    const a = clipeEm(P, Math.min(t, D - 0.0001));
    let videoAtual: HTMLVideoElement | null = null;
    if (a) {
      const m = P.midias.find((x) => x.id === a.clipe.midia);
      let v = m?.tipo === 'video' ? fontes.current.videos.get(m.id) : null;
      if (v) {
        const c = a.clipe, vel = velDe(c);
        const res = reservas.current.get(c.midia);
        if (res && res.paused && !res.seeking && Math.abs(res.currentTime - a.local) < 0.12 && Math.abs(v.currentTime - a.local) > 0.12) {
          v.pause();
          fontes.current.videos.set(c.midia, res);
          reservas.current.set(c.midia, v);
          v = res;
        }
        videoAtual = v;
        volumeEm(v, c.volume);
        if (v.playbackRate !== vel) v.playbackRate = vel;
        if (v.paused) {
          if (Math.abs(v.currentTime - a.local) > 0.12) v.currentTime = a.local;
          v.play().catch(() => {});
        } else if (!v.seeking) {
          const tv = a.inicio + (v.currentTime - c.ini) / vel;
          if (Math.abs(tv - t) > 0.35) v.currentTime = a.local;
          else if (tv >= a.inicio && tv < a.inicio + durClipe(c)) {
            t = tv; // o vídeo dita o relógio (fica sincronizado)
            relogio.current = { base: t, inicio: agora };
          }
        }
        const prox = P.principal[a.i + 1];
        if (v.currentTime >= c.fim - 0.02 && !v.seeking) {
          t = a.inicio + durClipe(c) + 0.0001;
          relogio.current = { base: t, inicio: agora };
          if (!prox || !emenda(c, prox)) v.pause();
        }
        prepararProximo(P, a.i, a.inicio + durClipe(c) - t);
      } else prepararProximo(P, a.i, a.inicio + durClipe(a.clipe) - t);
    }
    const br = brollEm(P, Math.min(t, D - 0.0001));
    const vb = br ? videoDoBroll(br) : null;
    if (br && vb) {
      const alvo = br.broll!.ini + (t - br.t0);
      if (vb.paused) {
        vb.currentTime = alvo;
        vb.play().catch(() => {});
      } else if (!vb.seeking && Math.abs(vb.currentTime - alvo) > 0.3) vb.currentTime = alvo;
    }
    for (const v of fontes.current.videos.values()) if (v !== videoAtual && v !== vb && !v.paused) v.pause();
    for (const fa of P.audios) {
      const el = audioDe(fa);
      if (!el) continue;
      const d = fa.fim - fa.ini;
      if (t >= fa.t0 && t < fa.t0 + d) {
        const alvo = fa.ini + (t - fa.t0);
        let vol = fa.volume;
        if (fa.fadeIn > 0) vol *= Math.min(1, (t - fa.t0) / fa.fadeIn);
        if (fa.fadeOut > 0) vol *= Math.min(1, (fa.t0 + d - t) / fa.fadeOut);
        volumeEm(el, vol);
        if (el.paused) {
          el.currentTime = alvo;
          el.play().catch(() => {});
        } else if (Math.abs(el.currentTime - alvo) > 0.3) el.currentTime = alvo;
      } else if (!el.paused) el.pause();
    }
    if (t >= D) {
      t = D;
      tempoRef.current = t;
      setTempo(t);
      parar();
      desenhar();
      return;
    }
    tempoRef.current = t;
    setTempo(t);
    desenhar();
    raf.current = requestAnimationFrame(passo);
  };

  // a linha do tempo acompanha a agulha enquanto toca
  useEffect(() => {
    const el = tlRef.current;
    if (!tocando || !el) return;
    const x = 12 + tempo * pxs - el.scrollLeft;
    if (x > el.clientWidth - 60 || x < 0) el.scrollLeft = Math.max(0, 12 + tempo * pxs - 80);
  }, [tempo, tocando]);

  const tocar = () => {
    if (!pRef.current.principal.length && !pRef.current.audios.length && !pRef.current.extras.length) return;
    if (tempoRef.current >= duracaoTotal(pRef.current) - 0.05) tempoRef.current = 0;
    relogio.current = { base: tempoRef.current, inicio: performance.now() };
    tocandoRef.current = true;
    setTocando(true);
    raf.current = requestAnimationFrame(passo);
  };
  const parar = () => {
    tocandoRef.current = false;
    setTocando(false);
    cancelAnimationFrame(raf.current);
    pararTudo();
  };

  // ---------- salvar ----------
  const livre = useRef(true);
  livre.current = !ocupado && !exportando && !tocando;
  useEffect(() => {
    telaAtual({ id: inicial.id, livre: () => livre.current && !transcrevendo(), onde: () => tempoRef.current, guardar: () => salvarAgora() });
  }, []);
  const salvarAgora = async () => {
    let capa = pRef.current.capa;
    try {
      const c = canvasRef.current!;
      const m = document.createElement('canvas');
      const s = 240 / Math.max(c.width, c.height);
      m.width = Math.round(c.width * s);
      m.height = Math.round(c.height * s);
      m.getContext('2d')!.drawImage(c, 0, 0, m.width, m.height);
      capa = m.toDataURL('image/jpeg', 0.7);
    } catch {}
    const d = pRef.current;
    await guardar('projetos', d.id, { ...d, nome: nomeDoVideo(d), capa, atualizado: Date.now() });
    if (pRef.current === d) setSalvo(true);
  };
  useEffect(() => {
    if (salvo) return;
    const t = setTimeout(salvarAgora, 1000);
    return () => clearTimeout(t);
  }, [p, salvo]);

  // ---------- prévia: tamanho ----------
  useEffect(() => {
    const el = previaRef.current;
    if (!el) return;
    const fit = () => setEscalaPrevia(Math.min((el.clientWidth - 30) / pRef.current.largura, (el.clientHeight - 20) / pRef.current.altura));
    fit();
    const r = new ResizeObserver(fit);
    r.observe(el);
    return () => r.disconnect();
  }, [p.largura, p.altura]);

  // ajusta o zoom da linha do tempo para caber o vídeo
  const ajustarLinha = () => {
    const w = tlRef.current?.clientWidth || 1000;
    setPxs(Math.max(0.3, Math.min(400, (w - 80) / Math.max(5, duracaoTotal(pRef.current)))));
  };
  const jaAjustou = useRef(false);
  useEffect(() => {
    if (!jaAjustou.current && dur > 0) {
      jaAjustou.current = true;
      ajustarLinha();
    }
    // agulha nunca fica depois do fim (ex.: depois de apagar um pedaço grande)
    if (tempoRef.current > dur) irPara(dur > 0 ? Math.max(0, dur - 0.05) : 0);
    // o vídeo ficou bem mais curto que a tela da linha do tempo: aproxima sozinho
    const w = tlRef.current?.clientWidth || 1000;
    if (dur > 0 && dur * pxs < 0.35 * (w - 80) && !tocandoRef.current) ajustarLinha();
  }, [dur]);

  // ---------- cortar, apagar, duplicar ----------
  const dividir = () => {
    const P = pRef.current;
    const t = tempoRef.current;
    if (sel?.tipo === 'extra') {
      const e = P.extras.find((x) => x.id === sel.id);
      if (e && t > e.t0 + 0.05 && t < e.t0 + e.dur - 0.05) {
        const [e1, e2] = dividirExtra(e, t);
        for (const x of [e1, e2]) if (x.el.tipo === 'texto') x.el = { ...x.el, h: alturaTexto(x.el as Texto) };
        setP({ ...P, extras: [...P.extras.map((x) => (x.id === e.id ? e1 : x)), e2] });
        return;
      }
    }
    if (sel?.tipo === 'audio') {
      const a = P.audios.find((x) => x.id === sel.id);
      if (a && t > a.t0 + 0.05 && t < a.t0 + (a.fim - a.ini) - 0.05) {
        const corte = a.ini + (t - a.t0);
        const a2 = { ...a, id: novoId('a'), t0: t, ini: corte };
        setP({ ...P, audios: [...P.audios.map((x) => (x.id === a.id ? { ...x, fim: corte } : x)), a2] });
        return;
      }
    }
    const a = clipeEm(P, t);
    if (!a) return avisar('Ponha a agulha em cima do vídeo para cortar.');
    if (a.local - a.clipe.ini < 0.05 || a.clipe.fim - a.local < 0.05) return;
    const c1 = { ...a.clipe, fim: a.local };
    const c2 = { ...a.clipe, id: novoId('c'), ini: a.local, transicao: 'nenhuma' as const };
    if (P.midias.find((m) => m.id === a.clipe.midia)?.tipo === 'imagem') {
      c1.ini = 0;
      c1.fim = a.local - a.clipe.ini;
      c2.ini = 0;
      c2.fim = a.clipe.fim - a.local;
    }
    const pr = [...P.principal];
    pr.splice(a.i, 1, c1, c2);
    setP({ ...P, principal: pr });
    setSel({ tipo: 'clipe', id: c2.id });
  };

  const apagarSel = () => {
    if (!sel) return;
    const P = pRef.current;
    if (sel.tipo === 'clipe') setP(acompanhar(P, { ...P, principal: P.principal.filter((c) => c.id !== sel.id) }));
    if (sel.tipo === 'extra') setP({ ...P, extras: P.extras.filter((c) => c.id !== sel.id) });
    if (sel.tipo === 'audio') setP({ ...P, audios: P.audios.filter((c) => c.id !== sel.id) });
    setSel(null);
  };

  // Q e W: tira do clipe o que está antes ou depois da agulha
  const aparar = (lado: 'antes' | 'depois') => {
    const P = pRef.current, t = tempoRef.current;
    const a = clipeEm(P, t);
    if (!a) return avisar('Ponha a agulha em cima do vídeo.');
    const fim = a.inicio + durClipe(a.clipe);
    const trecho: [number, number] = lado === 'antes' ? [a.inicio, t] : [t, fim];
    if (trecho[1] - trecho[0] < 0.05) return;
    setP(removerTrechos(P, [trecho]));
    irPara(lado === 'antes' ? a.inicio : Math.max(0, t - 0.03));
  };

  const duplicarSel = () => {
    if (!sel) return;
    const P = pRef.current;
    if (sel.tipo === 'clipe') {
      const i = P.principal.findIndex((c) => c.id === sel.id);
      const pr = [...P.principal];
      pr.splice(i + 1, 0, { ...pr[i], id: novoId('c') });
      setP(acompanhar(P, { ...P, principal: pr }));
    }
    if (sel.tipo === 'extra') {
      const e = P.extras.find((c) => c.id === sel.id)!;
      const n = { ...e, id: novoId('x'), t0: e.t0 + e.dur };
      setP({ ...P, extras: [...P.extras, n] });
      setSel({ tipo: 'extra', id: n.id });
    }
    if (sel.tipo === 'audio') {
      const a = P.audios.find((c) => c.id === sel.id)!;
      const n = { ...a, id: novoId('a'), t0: a.t0 + (a.fim - a.ini) };
      setP({ ...P, audios: [...P.audios, n] });
    }
  };

  // ---------- teclado ----------
  useEffect(() => {
    const k = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const ctrl = ev.ctrlKey || ev.metaKey;
      if (ev.code === 'Space') {
        ev.preventDefault();
        tocandoRef.current ? parar() : tocar();
      } else if (ctrl && ev.key.toLowerCase() === 'z') {
        ev.preventDefault();
        ev.shiftKey ? avancarPasso() : voltarPasso();
      } else if (ctrl && ev.key.toLowerCase() === 'y') {
        ev.preventDefault();
        avancarPasso();
      } else if (ctrl && ev.key.toLowerCase() === 'd') {
        ev.preventDefault();
        duplicarSel();
      } else if (ev.key.toLowerCase() === 's' && !ctrl) {
        ev.preventDefault();
        dividir();
      } else if (ev.key.toLowerCase() === 'q' && !ctrl) {
        aparar('antes');
      } else if (ev.key.toLowerCase() === 'w' && !ctrl) {
        aparar('depois');
      } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
        ev.preventDefault();
        apagarSel();
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        const d = (ev.shiftKey ? 1 : 1 / pRef.current.fps) * (ev.key === 'ArrowLeft' ? -1 : 1);
        irPara(tempoRef.current + d);
      } else if (ev.key === 'Home') irPara(0);
      else if (ev.key === 'End') irPara(duracaoTotal(pRef.current));
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // ---------- exportar ----------
  const exportar = async () => {
    if (!pRef.current.principal.length && !pRef.current.extras.length) return avisar('Coloque algum vídeo ou texto na linha do tempo primeiro.');
    parar();
    cancelar.current = false;
    setExportando({ f: 0, txt: 'Preparando…' });
    try {
      const r = await exportarVideo(pRef.current, urls, (f, txt) => setExportando({ f, txt }), () => cancelar.current);
      baixar(r.blob, `${nomeArquivo(nomeDoVideo(pRef.current))}.${r.ext}`);
      avisar(r.ext === 'mp4' ? 'Vídeo MP4 baixado.' : 'Vídeo baixado em WebM (este navegador não gera MP4).', 5000);
      if (r.semAudio) avisar('Atenção: este navegador não conseguiu gravar o áudio.', 6000);
    } catch (e: any) {
      if (e.message !== 'cancelado') avisar('Erro ao exportar: ' + e.message, 8000);
    } finally {
      setExportando(null);
      irPara(tempoRef.current);
    }
  };

  // ---------- linha do tempo: arrastar ----------
  const xParaTempo = (clientX: number) => {
    const r = tlRef.current!.getBoundingClientRect();
    return (clientX - r.left + tlRef.current!.scrollLeft - 12) / pxs;
  };

  const alvosIma = (ignorar: string) => {
    const P = pRef.current;
    const a: number[] = [0, tempoRef.current];
    let acc = 0;
    for (const c of P.principal) {
      a.push(acc);
      acc += durClipe(c);
      a.push(acc);
    }
    for (const e of P.extras) if (e.id !== ignorar) a.push(e.t0, e.t0 + e.dur);
    for (const x of P.audios) if (x.id !== ignorar) a.push(x.t0, x.t0 + (x.fim - x.ini));
    return a;
  };
  const ima = (t: number, alvos: number[]) => {
    const lim = 8 / pxs;
    let melhor = t, d = lim;
    for (const a of alvos) if (Math.abs(a - t) < d) {
      d = Math.abs(a - t);
      melhor = a;
    }
    return melhor;
  };

  const tlApertar = (ev: React.PointerEvent, tipo: 'extra' | 'audio' | 'clipe', id: string) => {
    ev.stopPropagation();
    if (tocandoRef.current) parar();
    const el = ev.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    const modo = ev.clientX - r.left < 9 ? 'esq' : r.right - ev.clientX < 9 ? 'dir' : 'mover';
    setSel({ tipo, id });
    desfazer.current.push(pRef.current);
    refazer.current = [];
    const P = pRef.current;
    const orig = tipo === 'extra' ? P.extras.find((x) => x.id === id) : tipo === 'audio' ? P.audios.find((x) => x.id === id) : P.principal.find((x) => x.id === id);
    arrastoTL.current = { tipo, modo, id, x0: ev.clientX, y0: ev.clientY, orig, antes: P, moveu: false } as any;
    tlRef.current!.setPointerCapture(ev.pointerId);
  };

  const tlMover = (ev: React.PointerEvent) => {
    const a = arrastoTL.current;
    if (!a) return;
    if (a.tipo === 'agulha') {
      irPara(xParaTempo(ev.clientX));
      return;
    }
    const dt = (ev.clientX - a.x0) / pxs;
    if (!a.moveu && Math.abs(ev.clientX - a.x0) < 3 && Math.abs(ev.clientY - (a as any).y0) < 3) return;
    a.moveu = true;
    const P = pRef.current;
    const alvos = alvosIma(a.id);
    if (a.tipo === 'extra') {
      const o = a.orig as Extra;
      if (a.modo === 'mover') {
        let t0 = Math.max(0, o.t0 + dt);
        const ini = ima(t0, alvos), fim = ima(t0 + o.dur, alvos);
        t0 = ini !== t0 ? ini : fim !== t0 + o.dur ? fim - o.dur : t0;
        const linhas = Math.max(1, ...P.extras.map((e) => e.linha + 1));
        const dy = Math.round((ev.clientY - a.y0) / ALT_EXTRA);
        const linha = Math.max(0, Math.min(linhas, o.linha + dy));
        mudarExtra(a.id, { t0: Math.max(0, t0), linha }, '', true);
      } else if (a.modo === 'esq') {
        let t0 = ima(Math.max(0, Math.min(o.t0 + o.dur - 0.2, o.t0 + dt)), alvos);
        mudarExtra(a.id, { t0, dur: o.t0 + o.dur - t0 }, '', true);
      } else {
        const fim = ima(Math.max(o.t0 + 0.2, o.t0 + o.dur + dt), alvos);
        mudarExtra(a.id, { dur: fim - o.t0 }, '', true);
      }
    } else if (a.tipo === 'audio') {
      const o = a.orig as FaixaAudio;
      const m = P.midias.find((x) => x.id === o.midia);
      const d = o.fim - o.ini;
      if (a.modo === 'mover') {
        let t0 = Math.max(0, o.t0 + dt);
        const ini = ima(t0, alvos);
        t0 = ini !== t0 ? ini : t0;
        const linhas = Math.max(1, ...P.audios.map((e) => e.linha + 1));
        const linha = Math.max(0, Math.min(linhas, o.linha + Math.round((ev.clientY - a.y0) / ALT_AUDIO)));
        mudarAudio(a.id, { t0, linha }, '', true);
      } else if (a.modo === 'esq') {
        const delta = Math.max(-o.ini, Math.min(d - 0.2, dt));
        const t0 = Math.max(0, o.t0 + delta);
        mudarAudio(a.id, { t0, ini: o.ini + (t0 - o.t0) }, '', true);
      } else {
        const fim = Math.max(o.ini + 0.2, Math.min(m?.duracao || 1e9, o.fim + dt));
        mudarAudio(a.id, { fim }, '', true);
      }
    } else {
      const o = a.orig;
      const m = P.midias.find((x) => x.id === o.midia);
      const imagem = m?.tipo === 'imagem';
      // sempre a partir de como estava antes de arrastar, para ida e volta não acumular
      const aparar = (patch: Partial<Clipe>) => setPSem(acompanhar(a.antes, { ...a.antes, midias: P.midias, principal: a.antes.principal.map((c) => (c.id === a.id ? { ...c, ...patch } : c)) }));
      if (a.modo === 'esq') {
        aparar(imagem ? { fim: Math.max(0.2, o.fim - dt) } : { ini: Math.max(0, Math.min(o.fim - 0.1, o.ini + dt * velDe(o))) });
      } else if (a.modo === 'dir') {
        aparar({ fim: Math.max(o.ini + 0.1, Math.min(imagem ? 3600 : m?.duracao || 1e9, o.fim + dt * velDe(o))) });
      } else {
        // reordenar: onde o meio do clipe cair
        const ini = inicios(P);
        const i = P.principal.findIndex((c) => c.id === a.id);
        const meio = ini[i] + durClipe(o) / 2 + dt;
        let alvo = 0;
        for (let k = 0; k < P.principal.length; k++) if (meio > ini[k] + durClipe(P.principal[k]) / 2) alvo = k + (k >= i ? 0 : 1);
        a.alvo = Math.max(0, Math.min(P.principal.length - 1, alvo));
        const xs = a.alvo > i ? ini[a.alvo] + durClipe(P.principal[a.alvo]) : ini[a.alvo];
        setFantasma(xs);
      }
    }
  };

  const tlSoltar = () => {
    const a = arrastoTL.current;
    arrastoTL.current = null;
    setFantasma(null);
    if (!a || a.tipo === 'agulha') return;
    if (!a.moveu) {
      desfazer.current.pop();
      return;
    }
    if (a.tipo === 'clipe' && a.modo === 'mover' && (a as any).alvo != null) {
      const P = pRef.current;
      const pr = [...P.principal];
      const i = pr.findIndex((c) => c.id === a.id);
      const [c] = pr.splice(i, 1);
      pr.splice((a as any).alvo, 0, c);
      setPSem(acompanhar(P, { ...P, principal: pr }));
    }
    if (!tocandoRef.current) irPara(tempoRef.current);
  };

  // ---------- prévia: arrastar texto/imagem ----------
  const extraSel = sel?.tipo === 'extra' ? p.extras.find((e) => e.id === sel.id) : null;
  const clipeSel = sel?.tipo === 'clipe' ? p.principal.find((e) => e.id === sel.id) : null;
  const audioSel = sel?.tipo === 'audio' ? p.audios.find((e) => e.id === sel.id) : null;
  const arrastoPrevia = useRef<any>(null);

  const previaApertar = (ev: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    const x = (ev.clientX - r.left) / escalaPrevia, y = (ev.clientY - r.top) / escalaPrevia;
    const alvo = (ev.target as HTMLElement).dataset;
    if (alvo.alca && extraSel) {
      desfazer.current.push(pRef.current);
      arrastoPrevia.current = { tipo: 'escala', id: extraSel.id, x0: x, y0: y, el: extraSel.el };
      (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
      return;
    }
    const t = tempoRef.current;
    const ativos = pRef.current.extras.filter((e) => t >= e.t0 && t < e.t0 + e.dur).sort((a, b) => a.linha - b.linha);
    const hit = ativos.find((e) => x >= e.el.x && x <= e.el.x + e.el.w && y >= e.el.y && y <= e.el.y + e.el.h);
    if (hit) {
      setSel({ tipo: 'extra', id: hit.id });
      desfazer.current.push(pRef.current);
      arrastoPrevia.current = { tipo: 'mover', id: hit.id, ox: x - hit.el.x, oy: y - hit.el.y, moveu: false };
      (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    } else {
      const a = clipeEm(pRef.current, t);
      setSel(a ? { tipo: 'clipe', id: a.clipe.id } : null);
    }
  };
  const previaMover = (ev: React.PointerEvent) => {
    const a = arrastoPrevia.current;
    if (!a) return;
    const r = canvasRef.current!.getBoundingClientRect();
    const x = (ev.clientX - r.left) / escalaPrevia, y = (ev.clientY - r.top) / escalaPrevia;
    const P = pRef.current;
    if (a.tipo === 'mover') {
      const e = P.extras.find((q) => q.id === a.id)!;
      let nx = x - a.ox, ny = y - a.oy;
      if (Math.abs(nx + e.el.w / 2 - P.largura / 2) < 12 / escalaPrevia) nx = P.largura / 2 - e.el.w / 2;
      a.moveu = true;
      mudarEl(a.id, { x: nx, y: ny }, '', true);
    } else {
      const el = a.el;
      const s = Math.max(0.1, (x - el.x) / el.w);
      if (el.tipo === 'texto') {
        const nw = el.w * s;
        mudarEl(a.id, { w: nw, tamanho: Math.max(8, el.tamanho * s), x: el.x, ...(el.contorno ? { contorno: { ...el.contorno, largura: el.contorno.largura * s } } : {}), ...(el.fundo ? { fundo: { ...el.fundo, pad: el.fundo.pad * s, raio: el.fundo.raio * s } } : {}) }, '', true);
      } else mudarEl(a.id, { w: el.w * s, h: el.h * s }, '', true);
    }
  };
  const previaSoltar = () => {
    const a = arrastoPrevia.current;
    arrastoPrevia.current = null;
    if (a?.tipo === 'mover' && !a.moveu) desfazer.current.pop();
  };

  // ---------- render ----------
  const larguraTL = larguraDaLinha(p, pxs, tlRef.current?.clientWidth || 1000);
  const legAtual = p.extras.find((e) => e.legenda && tempo >= e.t0 && tempo < e.t0 + e.dur)?.id || null;
  const acoes = {
    importar: useEstavel(importar),
    irPara: useEstavel(irPara),
    broll: useEstavel(adicionarBroll),
    porCima: useEstavel(adicionarImagemPorCima),
    adicionarExtra: useEstavel(adicionarExtra),
    colocar: useEstavel((m: Midia) => setP(colocarNaLinha(pRef.current, m))),
    pegarP: useEstavel(() => pRef.current),
    pegarTempo: useEstavel(() => tempoRef.current),
    irNaLegenda: useEstavel((e: Extra) => { if (tocandoRef.current) parar(); irPara(e.t0 + 0.01); setSel({ tipo: 'extra', id: e.id }); }),
    tirarAntes: useEstavel(() => aparar('antes')),
    tirarDepois: useEstavel(() => aparar('depois')),
  };
  const apertar = useEstavel(tlApertar);

  return (
    <div className="editor video">
      <header className="barra">
        <button className="btn-ic" onClick={() => { parar(); aoSair(); }} title="Voltar ao início"><Icone n="voltar" /></button>
        <span className="marca-mini"><LogoCut altura={24} /></span>
        <input className="nome-projeto" value={nomeDoVideo(p)} onChange={(e) => setP({ ...p, nome: e.target.value, nomeManual: true }, 'nome')} />
        <span className="salvo">{salvo ? 'Salvo neste PC' : 'Salvando…'}</span>
        <div className="sep" />
        <button className="btn-ic" onClick={voltarPasso} title="Desfazer (Ctrl+Z)" disabled={!desfazer.current.length}><Icone n="desfazer" /></button>
        <button className="btn-ic" onClick={avancarPasso} title="Refazer (Ctrl+Y)" disabled={!refazer.current.length}><Icone n="refazer" /></button>
        <span className="dim">{p.largura} × {p.altura} · {p.fps} qps</span>
        <div className="flex1" />
        <button className="btn laranja" onClick={exportar}><Icone n="baixar" /> Exportar vídeo</button>
      </header>
      <div className="corpo">
        <nav className="trilho">
          {[['midia', 'Mídia', 'fotos'], ['cortes', 'Cortes', 'tesoura'], ['texto', 'Texto', 'texto'], ['legendas', 'Legendas', 'camadas'], ['audio', 'Áudio', 'musica'], ['formato', 'Formato', 'modelos']].map(([id, nome, ic]) => (
            <button key={id} className={aba === id ? 'ativo' : ''} onClick={() => setAba(id)}><Icone n={ic} /><span>{nome}</span></button>
          ))}
        </nav>
        <aside className="painel-esq">
          <PainelEsqVideo
            aba={aba} p={p} urls={urls} setP={setP} legAtual={aba === 'legendas' ? legAtual : null} pausas={pausas} setPausas={setPausas} {...acoes}
          />
        </aside>
        <main className="centro-video">
          <div className="previa" ref={previaRef} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); importar([...e.dataTransfer.files]); }}>
            <div
              className="tela"
              style={{ width: p.largura * escalaPrevia, height: p.altura * escalaPrevia }}
              onPointerDown={previaApertar}
              onPointerMove={previaMover}
              onPointerUp={previaSoltar}
            >
              <canvas ref={canvasRef} style={{ width: p.largura * escalaPrevia, height: p.altura * escalaPrevia }} />
              {extraSel && tempo >= extraSel.t0 && tempo < extraSel.t0 + extraSel.dur && (
                <div className="selecao" style={{ left: extraSel.el.x * escalaPrevia, top: extraSel.el.y * escalaPrevia, width: extraSel.el.w * escalaPrevia, height: extraSel.el.h * escalaPrevia }}>
                  <div className="alca canto" data-alca="1" style={{ left: '100%', top: '100%', cursor: 'nwse-resize' }} />
                </div>
              )}
              {!p.principal.length && !p.extras.length && (
                <div className="vazio-previa">
                  <p>Arraste vídeos, fotos ou músicas para cá</p>
                  <button className="btn laranja" onClick={async () => importar(await escolherArquivos('video/*,audio/*,image/*'))}>Importar mídia</button>
                </div>
              )}
            </div>
          </div>
          <div className="controles">
            <button className="btn-ic" onClick={() => irPara(0)} title="Início (Home)">⏮</button>
            <button className="play" onClick={() => (tocando ? parar() : tocar())} title="Tocar / pausar (Espaço)"><Icone n={tocando ? 'pausa' : 'play'} /></button>
            <span className="tempo"><b>{fmtTempo(tempo, true)}</b> / {fmtTempo(dur, true)}</span>
            <div className="flex1" />
            <button className="btn" onClick={dividir} title="Cortar na agulha (S)"><Icone n="tesoura" /> Cortar</button>
            <button className="btn" onClick={duplicarSel} disabled={!sel} title="Duplicar (Ctrl+D)"><Icone n="copiar" /></button>
            <button className="btn" onClick={apagarSel} disabled={!sel} title="Apagar (Delete)"><Icone n="lixo" /></button>
            <div className="sep" />
            <span className="dim">Zoom</span>
            <input type="range" min={Math.log(0.3)} max={Math.log(400)} step={0.01} value={Math.log(pxs)} onChange={(e) => setPxs(Math.exp(Number(e.target.value)))} className="zoom-tl" />
            <button className="btn" onClick={ajustarLinha}>Ajustar</button>
          </div>
        </main>
        <aside className="painel-dir">
          <PropsVideo
            p={p} sel={sel} extra={extraSel} clipe={clipeSel} audio={audioSel}
            mudarClipe={mudarClipe} mudarExtra={mudarExtra} mudarEl={mudarEl} mudarAudio={mudarAudio}
            setP={setP} setOcupado={setOcupado}
          />
        </aside>
      </div>
      <div
        className="linha-tempo"
        ref={tlRef}
        onPointerMove={tlMover}
        onPointerUp={tlSoltar}
        onPointerDown={(e) => {
          if (tocandoRef.current) parar();
          arrastoTL.current = { tipo: 'agulha' };
          tlRef.current!.setPointerCapture(e.pointerId);
          irPara(xParaTempo(e.clientX));
          setSel(null);
        }}
        onWheel={(e) => {
          if (e.ctrlKey) {
            e.preventDefault();
            setPxs((z) => Math.max(0.3, Math.min(400, z * (e.deltaY < 0 ? 1.15 : 0.87))));
          }
        }}
      >
        <div className="tl-conteudo" style={{ width: larguraTL + 24 }}>
          <Faixas p={p} pxs={pxs} largura={larguraTL} selId={sel?.id} fantasma={fantasma} pausas={pausas} apertar={apertar} />
          <div className="agulha" style={{ left: 12 + tempo * pxs }}>
            <i />
          </div>
        </div>
      </div>
      {(ocupado || exportando) && (
        <div className="ocupado tela-cheia">
          {exportando ? (
            <div className="caixa-export">
              <b>Exportando o vídeo</b>
              <div className="barra-prog"><i style={{ width: `${exportando.f * 100}%` }} /></div>
              <span>{exportando.txt}</span>
              <span className="dica">Pode deixar esta aba aberta; não feche até terminar.</span>
              <button className="btn" onClick={() => (cancelar.current = true)}>Cancelar</button>
            </div>
          ) : (
            <>
              <div className="gira" />
              {ocupado}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// o próximo clipe continua exatamente de onde este para (corte sem tirar nada): segue tocando direto
const emenda = (a: Clipe, b: Clipe) => a.midia === b.midia && Math.abs(b.ini - a.fim) < 0.03 && velDe(a) === velDe(b);

function linhaLivre(itens: { t0: number; linha: number; dur?: number; ini?: number; fim?: number }[], t0: number, t1: number) {
  for (let l = 0; l < 50; l++) {
    const ocupada = itens.some((i) => {
      if (i.linha !== l) return false;
      const fim = i.t0 + (i.dur != null ? i.dur : (i.fim || 0) - (i.ini || 0));
      return i.t0 < t1 && fim > t0;
    });
    if (!ocupada) return l;
  }
  return 0;
}

async function miniatura(src: string, alt: number): Promise<string> {
  const i = new Image();
  i.src = src;
  await i.decode();
  const c = document.createElement('canvas');
  c.height = alt;
  c.width = Math.round((i.naturalWidth / i.naturalHeight) * alt);
  c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}

function blobParaDataUrl(b: Blob): Promise<string> {
  return new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.readAsDataURL(b);
  });
}

async function gerarQuadros(m: Midia, url: string): Promise<Partial<Midia> | null> {
  try {
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'auto';
    v.src = url;
    await new Promise((ok, erro) => {
      v.onloadeddata = ok;
      v.onerror = erro;
    });
    const n = Math.max(1, Math.min(24, Math.ceil(m.duracao / 5)));
    const c = document.createElement('canvas');
    c.height = 60;
    c.width = Math.round((m.w / m.h) * 60);
    const x = c.getContext('2d')!;
    const quadros: string[] = [];
    for (let i = 0; i < n; i++) {
      await buscar(v, Math.min(m.duracao - 0.05, (i + 0.5) * (m.duracao / n)));
      x.drawImage(v, 0, 0, c.width, c.height);
      quadros.push(c.toDataURL('image/jpeg', 0.6));
    }
    v.removeAttribute('src');
    v.load();
    return { quadros, capa: quadros[0] };
  } catch {
    return null;
  }
}

// ======================= painel esquerdo =======================
const PainelEsqVideo = memo(function PainelEsqVideo({ aba, p, pegarP, urls, importar, colocar, porCima, broll, adicionarExtra, setP, pegarTempo, irPara, irNaLegenda, legAtual, pausas, setPausas, tirarAntes, tirarDepois }: any) {
  const [estiloLeg, setEstiloLeg] = useState(0);
  const [txtLeg, setTxtLeg] = useState('');
  const [qualidade, setQualidade] = useState<Qualidade>('caprichada');
  const [auto, setAuto] = useState<{ fase: string; f: number } | null>(null);
  const [banco, setBanco] = useState<{ tipo: 'video' | 'foto'; q: string; pagina: number; itens: ItemBanco[]; total: number; carregando: boolean; erro?: string }>({ tipo: 'video', q: '', pagina: 0, itens: [], total: 0, carregando: false });
  const [baixando, setBaixando] = useState<number | null>(null);
  const buscarBanco = async (q: string, pagina = 1, tipo = banco.tipo) => {
    if (!q.trim()) return;
    setBanco((b) => ({ ...b, q, tipo, carregando: true, erro: undefined, ...(pagina === 1 ? { itens: [] } : {}) }));
    try {
      const r = await buscarNoBanco(tipo, q.trim(), pagina);
      setBanco((b) => ({ ...b, q, tipo, pagina, total: r.total, itens: pagina === 1 ? r.itens : [...b.itens, ...r.itens], carregando: false }));
    } catch (e: any) {
      setBanco((b) => ({ ...b, carregando: false, erro: 'Não consegui buscar: ' + e.message }));
    }
  };
  const usarDoBanco = async (it: ItemBanco) => {
    setBaixando(it.id);
    try {
      // vídeo em 1080 quando o projeto é grande, senão o médio (mais leve)
      const url = it.tipo === 'video' ? (Math.max(W, H) >= 1600 ? it.grande : it.medio || it.grande) : it.grande;
      const blob = await semTrocar(baixarDoBanco(url));
      const ext = it.tipo === 'video' ? 'mp4' : 'jpg';
      const nome = (it.tags.split(',')[0] || 'banco').trim().replace(/\s+/g, '-') + '-' + it.id + '.' + ext;
      await importar([new File([blob], nome, { type: it.tipo === 'video' ? 'video/mp4' : 'image/jpeg' })]);
    } catch (e: any) {
      avisar(e.message, 5000);
    } finally {
      setBaixando(null);
    }
  };
  const W = p.largura, H = p.altura, base = Math.min(W, H);
  const vertical = H > W;

  const sombraMaq = { cor: 'rgba(0,0,0,0.65)', blur: Math.round(base / 77), x: 0, y: Math.round(base / 270) };
  const estilosLegenda: { nome: string; el: any; palavras?: 'pop' | null; y?: number }[] = [
    { nome: 'Máquina · viral', palavras: 'pop', y: 0.62, el: { fonte: 'Montserrat', peso: 800, cor: '#FFFFFF', maiusculas: false, sombra: sombraMaq, destaque: { palavras: '', cor: '#FAC800' }, tam: base / 16.4 } },
    { nome: 'Máquina · institucional', y: 0.69, el: { fonte: 'Poppins', peso: 700, cor: '#FFFFFF', maiusculas: false, sombra: { cor: 'rgba(0,0,0,0.45)', blur: Math.round(base / 108), x: 0, y: Math.round(base / 540) }, tam: base / 18.6 } },
    { nome: 'Branca com contorno', el: { fonte: 'Montserrat', peso: 900, cor: '#FFFFFF', maiusculas: true, contorno: { cor: '#000000', largura: base / 90 } } },
    { nome: 'Tarja laranja', el: { fonte: 'Archivo', peso: 900, cor: COR.preto, maiusculas: true, fundo: { cor: COR.laranja, pad: base / 70, raio: base / 120 } } },
    { nome: 'Amarela (destaque)', el: { fonte: 'Archivo Black', peso: 400, cor: '#FFE14D', maiusculas: true, contorno: { cor: '#000000', largura: base / 100 }, sombra: { cor: 'rgba(0,0,0,.7)', blur: 12, x: 0, y: 4 } } },
    { nome: 'Caixa preta', el: { fonte: 'Inter', peso: 700, cor: '#FFFFFF', fundo: { cor: 'rgba(0,0,0,0.75)', pad: base / 70, raio: base / 80 } } },
  ];
  const novaLegenda = (texto: string, t0?: number, dur = 2) => {
    const { tam: tamEst, ...est } = estilosLegenda[estiloLeg].el as any;
    const tam = Math.round(tamEst ? (vertical ? tamEst : tamEst * 0.75) : base / (vertical ? 13 : 20));
    const el = novoTexto({ texto, x: W * 0.08, w: W * 0.84, alinhamento: 'center', tamanho: tam, alturaLinha: 1.1, ...est });
    el.h = alturaTexto(el);
    el.y = H * (vertical ? estilosLegenda[estiloLeg].y || 0.68 : 0.8) - el.h / 2;
    return el;
  };

  const gerarAutomatica = async () => {
    const p0 = pegarP();
    if (!p0.principal.length) return avisar('Coloque o vídeo na linha do tempo primeiro.');
    try {
      setAuto({ fase: 'Separando o áudio', f: 0 });
      // só a fala: sem a música, que atrapalha o Whisper
      const som = (await somDoProjeto({ ...p0, audios: [] }, urls, 16000, 1)) || (await somDoProjeto(p0, urls, 16000, 1));
      const audio = som && (await somMono(som, (f) => setAuto({ fase: 'Separando o áudio', f })));
      if (!audio) { setAuto(null); return avisar('Esse vídeo não tem áudio para transcrever.'); }
      const t = performance.now();
      const pal = await transcrever(audio, qualidade, (fase, f) => setAuto({ fase, f }));
      setAuto(null);
      if (!pal.length) return avisar('Não ouvi fala nesse vídeo.');
      const blocos = emBlocos(pal);
      const atual = pegarP();
      const est = estilosLegenda[estiloLeg];
      const novas: Extra[] = blocos.map((b) => ({ id: novoId('x'), tipo: 'texto', t0: b.t0, dur: Math.max(0.3, b.t1 - b.t0), linha: 0, el: novaLegenda(b.texto), entrada: 'nenhuma', saida: 'nenhuma', legenda: true, palavras: est.palavras || null, tempos: b.tempos }));
      const velhas = atual.extras.filter((e: Extra) => e.legenda).length;
      setP({ ...atual, extras: [...atual.extras.filter((e: Extra) => !e.legenda).map((e: Extra) => (e.linha === 0 ? { ...e, linha: e.linha + 1 } : e)), ...novas] });
      const ruins = palavroesEm(pal);
      const seg = Math.round((performance.now() - t) / 1000);
      avisar(`${novas.length} legendas em ${seg} s${velhas ? ` (troquei as ${velhas} que tinha; Ctrl+Z desfaz)` : ''}.` + (ruins.length ? ` Atenção: palavrão em ${ruins.map((r) => fmtTempo(r.t0)).join(', ')}. Corte esse trecho.` : ''), 9000);
    } catch (e: any) {
      setAuto(null);
      avisar('Não consegui transcrever: ' + (e?.message || e) + '. Confira a internet na 1ª vez (o modelo baixa uma vez só).', 8000);
    }
  };

  if (aba === 'cortes') return <PainelCortes {...{ p, pegarP, setP, urls, pausas, setPausas, tirarAntes, tirarDepois }} />;

  if (aba === 'midia' || aba === 'audio') {
    const lista = p.midias.filter((m: Midia) => (aba === 'audio' ? m.tipo === 'audio' : m.tipo !== 'audio'));
    return (
      <div className="pe">
        <button className="btn laranja largo" onClick={async () => importar(await escolherArquivos(aba === 'audio' ? 'audio/*' : 'video/*,image/*,audio/*'))}>
          {aba === 'audio' ? 'Importar música / áudio' : 'Importar vídeos e fotos'}
        </button>
        <p className="dica">{aba === 'audio' ? 'A música entra no ponto da agulha. Arraste na linha do tempo para mudar.' : 'Clique numa mídia para colocar no fim do vídeo, ou em "Pôr como B-roll" para cobrir um trecho. Também dá para arrastar arquivos para a prévia.'}</p>
        <div className="lista-midia">
          {lista.map((m: Midia) => (
            <div key={m.id} className="midia">
              <div className="mini-m" onClick={() => colocar(m)} title="Adicionar à linha do tempo">
                {m.capa ? <img src={m.capa} /> : <span>{m.tipo === 'audio' ? '♪' : '▶'}</span>}
                {m.duracao > 0 && <i>{fmtTempo(m.duracao)}</i>}
              </div>
              <b>{m.nome}</b>
              {m.tipo === 'imagem' && <button className="link" onClick={() => porCima(m)}>Pôr por cima do vídeo</button>}
              {m.tipo !== 'audio' && <button className="link" onClick={() => broll(m)}>Pôr como B-roll</button>}
            </div>
          ))}
        </div>
        {!lista.length && <p className="dica">Nada importado ainda.</p>}
        {aba === 'midia' && (
          <>
            <h3>Banco grátis de vídeos e fotos</h3>
            <div className="seg">
              <button className={banco.tipo === 'video' ? 'ativo' : ''} onClick={() => (banco.q ? buscarBanco(banco.q, 1, 'video') : setBanco({ ...banco, tipo: 'video' }))}>Vídeos</button>
              <button className={banco.tipo === 'foto' ? 'ativo' : ''} onClick={() => (banco.q ? buscarBanco(banco.q, 1, 'foto') : setBanco({ ...banco, tipo: 'foto' }))}>Fotos</button>
            </div>
            <form className="busca-banco" onSubmit={(e) => { e.preventDefault(); buscarBanco(banco.q); }}>
              <input placeholder="Ex.: dinheiro, hospital, cidade" value={banco.q} onChange={(e) => setBanco({ ...banco, q: e.target.value })} />
              <button className="btn">Buscar</button>
            </form>
            {banco.erro && <p className="dica erro">{banco.erro}</p>}
            {banco.carregando && !banco.itens.length && <p className="dica">Buscando…</p>}
            <div className="grade-banco">
              {banco.itens.map((it) => (
                <div key={it.id} className={'item-banco' + (baixando === it.id ? ' baixando' : '')} title={it.tags + (it.dur ? ' · ' + it.dur + ' s' : '')} onClick={() => baixando == null && usarDoBanco(it)}>
                  {it.tipo === 'video' && it.previa ? (
                    <video src={it.previa} poster={it.mini} muted loop playsInline preload="none" onMouseEnter={(e) => e.currentTarget.play().catch(() => {})} onMouseLeave={(e) => e.currentTarget.pause()} />
                  ) : (
                    <img src={it.mini} loading="lazy" />
                  )}
                  {it.dur ? <i>{fmtTempo(it.dur)}</i> : null}
                  {baixando === it.id && <span>Baixando…</span>}
                </div>
              ))}
            </div>
            {banco.itens.length > 0 && banco.itens.length < Math.min(banco.total, 300) && (
              <button className="btn largo" disabled={banco.carregando} onClick={() => buscarBanco(banco.q, banco.pagina + 1)}>{banco.carregando ? 'Buscando…' : 'Ver mais'}</button>
            )}
            {banco.itens.length > 0 && <p className="dica">Do Pixabay, uso livre. Clique para trazer para a biblioteca e depois "Pôr como B-roll".</p>}
          </>
        )}
      </div>
    );
  }

  if (aba === 'texto') {
    const add = (o: any, dur = 3, mais: Partial<Extra> = {}) => {
      const el = novoTexto({ x: W * 0.08, w: W * 0.84, alinhamento: 'center', ...o });
      el.h = alturaTexto(el);
      el.y = o.y != null ? o.y : (H - el.h) / 2;
      adicionarExtra('texto', el, dur, false, mais);
    };
    // cartão de tela cheia da máquina: fundo de cor, cortina diagonal, palavras uma a uma
    const cartao = (fundo: string, cor: string, fonte: string, peso: number, texto: string, circulo?: string, citacao = false) => {
      const n = texto.split(/\s+/).length;
      const tam = Math.round(base * (citacao ? 0.05 : n > 18 ? 0.043 : n > 8 ? 0.054 : 0.078));
      add({ texto, fonte, peso, tamanho: tam, alturaLinha: 1.22, cor, italico: citacao, x: W * 0.1, w: W * 0.8, destaque: fundo === COR.preto ? { palavras: circulo || '', cor: COR.laranja } : null }, 4, {
        cartao: { fundo, circulo: circulo && fundo !== COR.preto ? circulo : undefined, corCirculo: fundo === '#D0CABE' ? COR.brasa : COR.preto },
        palavras: 'aparecer',
        entrada: 'cortina',
        saida: 'cortina',
      });
    };
    return (
      <div className="pe">
        <p className="dica">O texto entra no ponto da agulha, com 3 s. Arraste as pontas na linha do tempo para mudar.</p>
        <h3>Da máquina</h3>
        <button className="combo maq gancho" onClick={() => add({ texto: 'O GANCHO DO VÍDEO AQUI', fonte: 'Montserrat', peso: 900, tamanho: Math.round(base / 10), alturaLinha: 0.98, espacamento: -2, cor: '#FFFFFF', maiusculas: true, sombra: sombraMaq, destaque: { palavras: 'gancho', cor: '#FAC800' }, x: W * 0.1, w: W * 0.8, y: H * 0.55 }, 2.5, { palavras: 'pop', entrada: 'nenhuma' })}>
          <span>O <b>GANCHO</b><br />DO VÍDEO</span>
        </button>
        <button className="combo maq cartao-inst" onClick={() => cartao('#D0CABE', '#102838', 'Poppins', 600, 'A frase-chave do vídeo aparece aqui palavra por palavra')}>
          <span>Cartão tela cheia (institucional)</span>
        </button>
        <button className="combo maq cartao-escuro" onClick={() => cartao(COR.preto, COR.offwhite, 'Archivo', 900, 'A FRASE QUE FICA NA CABEÇA', 'fica')}>
          <span>Cartão escuro <b>Euforia</b></span>
        </button>
        <button className="combo maq cartao-laranja" onClick={() => cartao(COR.laranja, COR.preto, 'Archivo', 900, 'UMA VERDADE FORTE EM POUCAS PALAVRAS')}>
          <span>Cartão laranja</span>
        </button>
        <button className="combo maq cartao-inst circulo" onClick={() => cartao('#D0CABE', '#102838', 'Poppins', 600, 'O segredo está na constância', 'constância')}>
          <span>Cartão com <u>círculo</u> na palavra</span>
        </button>
        <button className="combo maq citacao" onClick={() => cartao('#D0CABE', '#102838', 'Poppins', 500, '“Uma citação marcante que resume a ideia.”\n— NOME DO AUTOR', undefined, true)}>
          <span>“Citação com autor”<em>— AUTOR</em></span>
        </button>
        <h3>Textos</h3>
        <button className="combo c3" onClick={() => add({ texto: 'TÍTULO DO VÍDEO', fonte: 'Archivo Black', peso: 400, tamanho: Math.round(base / 9), cor: COR.offwhite, maiusculas: true, destaque: { palavras: 'vídeo', cor: COR.laranja }, sombra: { cor: 'rgba(0,0,0,.7)', blur: 20, x: 0, y: 6 }, y: H * 0.15 })}>
          <span>TÍTULO DO <b>VÍDEO</b></span>
        </button>
        <button className="combo c1" onClick={() => add({ texto: 'CHAMADA COM TARJA', fonte: 'Archivo', peso: 900, tamanho: Math.round(base / 14), cor: COR.preto, maiusculas: true, fundo: { cor: COR.laranja, pad: base / 60, raio: base / 100 } })}>
          <span>CHAMADA COM TARJA</span>
        </button>
        <button className="combo c2" onClick={() => add({ texto: 'TEXTO COM CONTORNO', fonte: 'Montserrat', peso: 900, tamanho: Math.round(base / 12), cor: '#FFFFFF', maiusculas: true, contorno: { cor: '#000', largura: base / 100 } })}>
          <span>TEXTO COM CONTORNO</span>
        </button>
        <button className="combo c4" onClick={() => add({ texto: 'Nome da pessoa\nCargo ou especialidade', fonte: 'Inter', peso: 700, tamanho: Math.round(base / 22), cor: '#FFFFFF', alinhamento: 'left', fundo: { cor: 'rgba(5,5,5,0.8)', pad: base / 50, raio: base / 80 }, x: W * 0.06, w: W * 0.6, y: H * 0.78 }, 4)}>
          <span style={{ fontFamily: 'Inter', fontStyle: 'normal', fontSize: 14, color: '#111' }}>Nome e cargo (rodapé)</span>
        </button>
        <button className="combo c5" onClick={() => add({ texto: 'Siga para mais', fonte: 'Caveat', peso: 700, tamanho: Math.round(base / 9), cor: COR.laranja })}>
          <span>Siga para mais</span>
        </button>
      </div>
    );
  }

  if (aba === 'legendas') {
    return (
      <div className="pe">
        <ListaLegendas p={p} pegarP={pegarP} setP={setP} legAtual={legAtual} ir={irNaLegenda} />
        <h3>Estilo das legendas</h3>
        <div className="estilos-leg">
          {estilosLegenda.map((e, i) => (
            <button key={i} className={'leg-' + i + (estiloLeg === i ? ' ativo' : '')} onClick={() => setEstiloLeg(i)}>
              <span>{i === 0 ? <>LEGENDA <b>AQUI</b></> : i === 1 ? 'Legenda aqui' : 'LEGENDA'}</span>
              <i>{e.nome}</i>
            </button>
          ))}
        </div>
        <button
          className="btn largo"
          onClick={() => {
            const { tam, ...est } = estilosLegenda[estiloLeg].el as any;
            setP({
              ...p,
              extras: p.extras.map((e: Extra) => {
                if (!e.legenda || e.el.tipo !== 'texto') return e;
                const el: any = { ...e.el, contorno: null, fundo: null, sombra: null, destaque: (e.el as any).destaque, ...est };
                if (est.destaque && (e.el as any).destaque?.palavras) el.destaque = { ...est.destaque, palavras: (e.el as any).destaque.palavras };
                if (tam) el.tamanho = Math.round(vertical ? tam : tam * 0.75);
                el.h = alturaTexto(el);
                if (estilosLegenda[estiloLeg].y && vertical) el.y = H * estilosLegenda[estiloLeg].y! - el.h / 2;
                return { ...e, el, palavras: estilosLegenda[estiloLeg].palavras || null };
              }),
            });
            avisar('Estilo aplicado em todas as legendas.');
          }}
        >
          Aplicar este estilo em todas
        </button>
        <h3>Legenda automática</h3>
        <p className="dica">O próprio PC ouve o vídeo e escreve a legenda palavra a palavra, no estilo escolhido acima. Grátis, sem internet depois da 1ª vez. Confira os nomes próprios.</p>
        <div className="seg">
          <button className={qualidade === 'caprichada' ? 'ativo' : ''} onClick={() => setQualidade('caprichada')}>Caprichada</button>
          <button className={qualidade === 'rapida' ? 'ativo' : ''} onClick={() => setQualidade('rapida')}>Rápida</button>
        </div>
        {auto ? (
          <div className="auto-leg">
            <div className="barra-prog"><i style={{ width: Math.round(auto.f * 100) + '%' }} /></div>
            <span>{auto.fase} · {Math.round(auto.f * 100)}%</span>
            <button className="btn" onClick={() => { pararTranscricao(); setAuto(null); }}>Parar</button>
          </div>
        ) : (
          <button className="btn laranja largo" onClick={gerarAutomatica}>Gerar legenda automática</button>
        )}
        <h3>Escrever enquanto assiste</h3>
        <p className="dica">Pare o vídeo no ponto, escreva a frase e aperte Enter. A legenda entra com 2 s e a agulha anda junto.</p>
        <input
          className="campo-leg"
          placeholder="Frase da legenda + Enter"
          value={txtLeg}
          onChange={(e) => setTxtLeg(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && txtLeg.trim()) {
              adicionarExtra('texto', novaLegenda(txtLeg.trim()), 2, true, { palavras: estilosLegenda[estiloLeg].palavras || null });
              setTxtLeg('');
              irPara(pegarTempo() + 2);
            }
          }}
        />
        <h3>Arquivo de legenda</h3>
        <button
          className="btn largo"
          onClick={async () => {
            const [f] = await escolherArquivos('.srt,.vtt,text/plain', false);
            if (!f) return;
            const itens = lerSrt(await f.text());
            if (!itens.length) return avisar('Não achei legendas nesse arquivo.');
            const novas: Extra[] = itens.map((it) => ({ id: novoId('x'), tipo: 'texto', t0: it.t0, dur: Math.max(0.3, it.t1 - it.t0), linha: 0, el: novaLegenda(it.texto), entrada: 'nenhuma', saida: 'nenhuma', legenda: true, palavras: estilosLegenda[estiloLeg].palavras || null }));
            setP({ ...p, extras: [...p.extras.map((e: Extra) => (e.linha === 0 ? { ...e, linha: e.linha + 1 } : e)), ...novas] });
            avisar(`${novas.length} legendas importadas.`);
          }}
        >
          Importar legenda (.srt)
        </button>
      </div>
    );
  }

  // formato
  const FMTS = [
    { nome: 'Short / Reels / TikTok', w: 1080, h: 1920 },
    { nome: 'YouTube', w: 1920, h: 1080 },
    { nome: 'Quadrado', w: 1080, h: 1080 },
    { nome: 'Feed 4:5', w: 1080, h: 1350 },
  ];
  return (
    <div className="pe">
      <h3>Formato do vídeo</h3>
      <div className="formatos-mini">
        {FMTS.map((f) => (
          <button
            key={f.nome}
            disabled={f.w === p.largura && f.h === p.altura}
            onClick={() => {
              const sx = f.w / p.largura, sy = f.h / p.altura;
              setP({ ...p, largura: f.w, altura: f.h, extras: p.extras.map((e: Extra) => ({ ...e, el: { ...e.el, x: e.el.x * sx + (e.el.w * sx - e.el.w) / 2, y: e.el.y * sy } })) });
            }}
          >
            {f.nome}
            <i>{f.w}×{f.h}</i>
          </button>
        ))}
      </div>
      <h3>Cor de fundo</h3>
      <Cor valor={p.fundo} aoMudar={(c) => setP({ ...p, fundo: c }, 'fundo')} />
      <h3>Quadros por segundo</h3>
      <div className="linha botoes">
        {[24, 30, 60].map((f) => (
          <button key={f} className={p.fps === f ? 'ativo' : ''} onClick={() => setP({ ...p, fps: f })}>{f}</button>
        ))}
      </div>
      <h3>Atalhos</h3>
      <ul className="atalhos">
        <li><b>Espaço</b> tocar / pausar</li>
        <li><b>S</b> cortar na agulha</li>
        <li><b>Q</b> tirar antes da agulha · <b>W</b> tirar depois</li>
        <li><b>Delete</b> apagar · <b>Ctrl+D</b> duplicar</li>
        <li><b>← →</b> 1 quadro · <b>Shift</b> 1 segundo</li>
        <li><b>Ctrl + rodinha</b> zoom da linha do tempo</li>
        <li>Arraste a <b>ponta</b> do clipe para aparar</li>
      </ul>
    </div>
  );
});

// ======================= propriedades =======================
function PropsVideo({ p, sel, extra, clipe, audio, mudarClipe, mudarExtra, mudarEl, mudarAudio, setP, setOcupado }: any) {
  const [fontesEnviadas, setFontesEnviadas] = useState<string[]>([]);
  useEffect(() => {
    todos('fontes').then((f) => setFontesEnviadas(f.map((x) => x.chave)));
  }, [sel?.id]);

  if (clipe) {
    const c = clipe as Clipe;
    const m: Midia = p.midias.find((x: Midia) => x.id === c.midia);
    const imagem = m?.tipo === 'imagem';
    const i = p.principal.findIndex((x: Clipe) => x.id === c.id);
    return (
      <div className="pd">
        <h3>{imagem ? 'Foto no vídeo' : 'Clipe de vídeo'}</h3>
        <p className="dica">{m?.nome}</p>
        {imagem ? (
          <label className="linha">Duração <Num valor={c.fim - c.ini} min={0.2} passo={0.1} sufixo="s" aoMudar={(n) => mudarClipe(c.id, { ini: 0, fim: n })} /></label>
        ) : (
          <div className="linha grade2">
            <label>Começa em <Num valor={c.ini} min={0} max={c.fim - 0.1} passo={0.1} sufixo="s" aoMudar={(n) => mudarClipe(c.id, { ini: n })} /></label>
            <label>Termina em <Num valor={c.fim} min={c.ini + 0.1} max={m?.duracao} passo={0.1} sufixo="s" aoMudar={(n) => mudarClipe(c.id, { fim: n })} /></label>
          </div>
        )}
        {!imagem && (
          <>
            <h3>Som</h3>
            <Deslizar rotulo="Volume" valor={Math.round(c.volume * 100)} min={0} max={200} sufixo="%" aoMudar={(n) => mudarClipe(c.id, { volume: n / 100 }, 'vol')} />
            <button className="link" onClick={() => mudarClipe(c.id, { volume: c.volume > 0 ? 0 : 1 })}>{c.volume > 0 ? 'Tirar o som deste clipe' : 'Voltar o som'}</button>
          </>
        )}
        {!imagem && (
          <>
            <h3>Velocidade</h3>
            <div className="linha botoes">
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((v) => (
                <button key={v} className={velDe(c) === v ? 'ativo' : ''} onClick={() => mudarClipe(c.id, { vel: v })}>{String(v).replace('.', ',')}x</button>
              ))}
            </div>
            <p className="dica">A voz mantém o tom. {p.principal.length > 1 && <button className="link" onClick={() => setP(acompanhar(p, { ...p, principal: p.principal.map((x: Clipe) => (p.midias.find((q: Midia) => q.id === x.midia)?.tipo === 'video' ? { ...x, vel: c.vel } : x)) }))}>Usar em todos os clipes</button>}</p>
          </>
        )}
        <h3>Enquadrar</h3>
        <div className="linha botoes">
          {[['cobrir', 'Preencher'], ['caber', 'Inteiro'], ['desfocado', 'Inteiro + fundo desfocado']].map(([k, n]) => (
            <button key={k} className={c.ajuste === k ? 'ativo' : ''} onClick={() => mudarClipe(c.id, { ajuste: k as any })}>{n}</button>
          ))}
        </div>
        <Deslizar rotulo="Zoom" valor={Math.round(c.zoom * 100)} min={50} max={300} sufixo="%" aoMudar={(n) => mudarClipe(c.id, { zoom: n / 100 }, 'zoom')} />
        <Deslizar rotulo="Lado" valor={Math.round(c.px * 100)} min={-100} max={100} aoMudar={(n) => mudarClipe(c.id, { px: n / 100 }, 'px')} />
        <Deslizar rotulo="Altura" valor={Math.round(c.py * 100)} min={-100} max={100} aoMudar={(n) => mudarClipe(c.id, { py: n / 100 }, 'py')} />
        <Alternar ligado={!!c.zoomLento} rotulo="Zoom lento (movimento)" aoMudar={(b) => mudarClipe(c.id, { zoomLento: b })} />
        {i > 0 && <Alternar ligado={c.transicao === 'esmaecer'} rotulo="Transição suave na entrada" aoMudar={(b) => mudarClipe(c.id, { transicao: b ? 'esmaecer' : 'nenhuma' })} />}
        <button className="link" onClick={() => setP({ ...p, principal: p.principal.map((x: Clipe) => ({ ...x, ajuste: c.ajuste, zoom: c.zoom, px: c.px, py: c.py })) })}>Usar este enquadramento em todos os clipes</button>
      </div>
    );
  }

  if (audio) {
    const a = audio as FaixaAudio;
    const m: Midia = p.midias.find((x: Midia) => x.id === a.midia);
    return (
      <div className="pd">
        <h3>Áudio</h3>
        <p className="dica">{m?.nome}</p>
        <Deslizar rotulo="Volume" valor={Math.round(a.volume * 100)} min={0} max={100} sufixo="%" aoMudar={(n) => mudarAudio(a.id, { volume: n / 100 }, 'avol')} />
        <Deslizar rotulo="Entrada suave" valor={a.fadeIn} min={0} max={5} passo={0.1} sufixo="s" aoMudar={(n) => mudarAudio(a.id, { fadeIn: n }, 'fi')} />
        <Deslizar rotulo="Saída suave" valor={a.fadeOut} min={0} max={5} passo={0.1} sufixo="s" aoMudar={(n) => mudarAudio(a.id, { fadeOut: n }, 'fo')} />
        <div className="linha grade2">
          <label>Entra em <Num valor={a.t0} min={0} passo={0.1} sufixo="s" aoMudar={(n) => mudarAudio(a.id, { t0: n })} /></label>
          <label>Duração <Num valor={a.fim - a.ini} min={0.2} max={(m?.duracao || 1e9) - a.ini} passo={0.1} sufixo="s" aoMudar={(n) => mudarAudio(a.id, { fim: a.ini + n })} /></label>
        </div>
        <button className="link" onClick={() => mudarAudio(a.id, { fim: Math.min(m?.duracao || a.fim, a.ini + Math.max(0.2, duracaoTotal({ ...p, audios: [] }) - a.t0)) })}>Cortar a música no fim do vídeo</button>
        <p className="dica">Dica: música de fundo com fala fica boa entre 10% e 20%.</p>
      </div>
    );
  }

  if (extra) {
    const e = extra as Extra;
    const W = p.largura, H = p.altura;
    const tempo = (
      <>
        <h3>Animação</h3>
        <div className="linha">
          <label>Entrada</label>
          <select value={e.entrada} onChange={(ev) => mudarExtra(e.id, { entrada: ev.target.value as any })}>
            <option value="nenhuma">Nenhuma</option>
            <option value="pop">Pular (pop)</option>
            <option value="surgir">Aparecer</option>
            <option value="subir">Subir</option>
            <option value="descer">Descer</option>
            <option value="deslizar">Entrar do lado</option>
            <option value="cortina">Cortina (cartão)</option>
          </select>
          <label>Saída</label>
          <select value={e.saida} onChange={(ev) => mudarExtra(e.id, { saida: ev.target.value as any })}>
            <option value="nenhuma">Nenhuma</option>
            <option value="sumir">Sumir</option>
            <option value="subir">Subir</option>
            <option value="descer">Descer</option>
            <option value="deslizar">Sair pelo lado</option>
            <option value="encolher">Encolher</option>
            <option value="cortina">Cortina (cartão)</option>
          </select>
        </div>
        {e.el.tipo === 'texto' && (
          <div className="linha">
            <label>Palavras</label>
            <select value={e.palavras || ''} onChange={(ev) => mudarExtra(e.id, { palavras: (ev.target.value || null) as any })}>
              <option value="">Todas juntas</option>
              <option value="pop">Uma a uma, pulando (máquina)</option>
              <option value="aparecer">Uma a uma, aparecendo</option>
            </select>
          </div>
        )}
        {e.cartao && (
          <>
            <h3>Cartão de tela cheia</h3>
            <div className="linha">
              <label>Fundo</label>
              <Cor valor={e.cartao.fundo} aoMudar={(c: string) => mudarExtra(e.id, { cartao: { ...e.cartao!, fundo: c } }, 'cfundo')} />
              <button className="link" onClick={() => mudarExtra(e.id, { cartao: null, entrada: 'pop', saida: 'nenhuma' })}>Tirar o fundo</button>
            </div>
            <div className="linha">
              <label>Círculo em</label>
              <input className="campo" placeholder="palavra" value={e.cartao.circulo || ''} onChange={(ev) => mudarExtra(e.id, { cartao: { ...e.cartao!, circulo: ev.target.value } }, 'ccirc')} />
            </div>
          </>
        )}
        <div className="linha grade2">
          <label>Entra em <Num valor={e.t0} min={0} passo={0.1} sufixo="s" aoMudar={(n) => mudarExtra(e.id, { t0: n })} /></label>
          <label>Duração <Num valor={e.dur} min={0.2} passo={0.1} sufixo="s" aoMudar={(n) => mudarExtra(e.id, { dur: n })} /></label>
        </div>
        <h3>Posição</h3>
        <div className="linha botoes">
          <button onClick={() => mudarEl(e.id, { y: H * 0.1, x: (W - e.el.w) / 2 })}>Topo</button>
          <button onClick={() => mudarEl(e.id, { y: (H - e.el.h) / 2, x: (W - e.el.w) / 2 })}>Meio</button>
          <button onClick={() => mudarEl(e.id, { y: H * (H > W ? 0.68 : 0.8) - e.el.h / 2, x: (W - e.el.w) / 2 })}>Embaixo</button>
        </div>
        <p className="dica">Arraste na prévia para mover; a bolinha do canto muda o tamanho.</p>
      </>
    );
    if (e.broll) {
      const b = e.broll;
      const mb = p.midias.find((m: Midia) => m.id === b.midia);
      return (
        <div className="pd">
          <h3>B-roll</h3>
          <p className="dica">{mb?.nome}. O som fica com quem fala; o B-roll entra mudo, como na máquina.</p>
          <div className="linha botoes">
            <button className={b.modo === 'cheio' ? 'ativo' : ''} onClick={() => mudarExtra(e.id, { broll: { ...b, modo: 'cheio' } })}>Tela cheia</button>
            <button className={b.modo === 'dividido' ? 'ativo' : ''} onClick={() => mudarExtra(e.id, { broll: { ...b, modo: 'dividido' } })}>Tela dividida</button>
          </div>
          <div className="linha grade2">
            <label>Entra em <Num valor={e.t0} min={0} passo={0.1} sufixo="s" aoMudar={(n) => mudarExtra(e.id, { t0: n })} /></label>
            <label>Duração <Num valor={e.dur} min={0.3} passo={0.1} sufixo="s" aoMudar={(n) => mudarExtra(e.id, { dur: n })} /></label>
          </div>
          {mb?.tipo === 'video' && (
            <Deslizar rotulo="Trecho do B-roll" valor={Math.round(b.ini * 10) / 10} min={0} max={Math.max(0, (mb.duracao || 0) - e.dur)} passo={0.1} aoMudar={(n) => mudarExtra(e.id, { broll: { ...b, ini: n } }, 'bini')} />
          )}
          <p className="dica">Tela dividida: quem fala sobe para a metade de cima e o B-roll fica embaixo.</p>
        </div>
      );
    }
    if (e.el.tipo === 'imagem') {
      const im = e.el as Imagem;
      return (
        <div className="pd">
          <h3>Imagem por cima</h3>
          <button
            className="btn laranja largo"
            onClick={async () => {
              setOcupado('Tirando o fundo…');
              try {
                const mascara = await tirarFundoPessoa(im.src);
                mudarEl(e.id, { mascara });
              } catch (er: any) {
                avisar('Não deu: ' + er.message, 5000);
              } finally {
                setOcupado(null);
              }
            }}
          >
            <Icone n="varinha" /> Tirar fundo
          </button>
          {im.mascara && <button className="link" onClick={() => mudarEl(e.id, { mascara: null })}>Voltar o fundo</button>}
          <Deslizar rotulo="Canto" valor={im.raio} min={0} max={Math.round(Math.min(im.w, im.h) / 2)} aoMudar={(n) => mudarEl(e.id, { raio: n }, 'raio')} />
          <Deslizar rotulo="Transparência" valor={Math.round(im.opacidade * 100)} min={0} max={100} sufixo="%" aoMudar={(n) => mudarEl(e.id, { opacidade: n / 100 }, 'op')} />
          {tempo}
        </div>
      );
    }
    const t = e.el as Texto;
    const fonte = FONTES.find((f) => f.nome === t.fonte);
    return (
      <div className="pd">
        <h3>{e.legenda ? 'Legenda' : 'Texto'}</h3>
        <textarea className="txt" rows={3} value={t.texto} onChange={(ev) => mudarEl(e.id, { texto: ev.target.value }, 'txt')} />
        <div className="linha">
          <select value={t.fonte} style={{ fontFamily: `"${t.fonte}"` }} onChange={(ev) => {
            const f = FONTES.find((x) => x.nome === ev.target.value);
            mudarEl(e.id, { fonte: ev.target.value, peso: f ? (f.pesos.includes(t.peso) ? t.peso : f.pesos[f.pesos.length - 1]) : 400 });
          }}>
            {fontesEnviadas.length > 0 && <optgroup label="Enviadas">{fontesEnviadas.map((f) => <option key={f}>{f}</option>)}</optgroup>}
            {FONTES.map((f) => <option key={f.nome} value={f.nome}>{f.nome}</option>)}
          </select>
        </div>
        <div className="linha">
          <select value={t.peso} onChange={(ev) => mudarEl(e.id, { peso: Number(ev.target.value) })}>
            {(fonte?.pesos || [400, 700]).map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
          <label>Tam. <Num valor={t.tamanho} min={8} aoMudar={(n) => mudarEl(e.id, { tamanho: n })} /></label>
          <Cor valor={t.cor} aoMudar={(c) => mudarEl(e.id, { cor: c }, 'cor')} />
        </div>
        <div className="linha botoes">
          {(['left', 'center', 'right'] as const).map((a) => (
            <button key={a} className={t.alinhamento === a ? 'ativo' : ''} onClick={() => mudarEl(e.id, { alinhamento: a })}>{a === 'left' ? 'Esq.' : a === 'center' ? 'Centro' : 'Dir.'}</button>
          ))}
          <button className={t.maiusculas ? 'ativo' : ''} onClick={() => mudarEl(e.id, { maiusculas: !t.maiusculas })}>AA</button>
        </div>
        <Alternar ligado={!!t.destaque} rotulo="Palavras em destaque" aoMudar={(b) => mudarEl(e.id, { destaque: b ? { palavras: t.texto.split(/\s+/).slice(-1)[0] || '', cor: COR.laranja } : null })} />
        {t.destaque && (
          <div className="linha">
            <input className="campo" value={t.destaque.palavras} onChange={(ev) => mudarEl(e.id, { destaque: { ...t.destaque, palavras: ev.target.value } }, 'dq')} />
            <Cor valor={t.destaque.cor} aoMudar={(c) => mudarEl(e.id, { destaque: { ...t.destaque, cor: c } }, 'dqc')} />
          </div>
        )}
        <Alternar ligado={!!t.fundo} rotulo="Tarja atrás" aoMudar={(b) => mudarEl(e.id, { fundo: b ? { cor: COR.laranja, pad: Math.round(t.tamanho * 0.2), raio: Math.round(t.tamanho * 0.12) } : null })} />
        {t.fundo && <div className="linha"><Cor valor={t.fundo.cor} aoMudar={(c) => mudarEl(e.id, { fundo: { ...t.fundo, cor: c } }, 'fc')} /></div>}
        <Alternar ligado={!!t.contorno} rotulo="Contorno" aoMudar={(b) => mudarEl(e.id, { contorno: b ? { cor: '#000000', largura: Math.max(2, Math.round(t.tamanho / 12)) } : null })} />
        {t.contorno && (
          <div className="linha">
            <Cor valor={t.contorno.cor} aoMudar={(c) => mudarEl(e.id, { contorno: { ...t.contorno, cor: c } }, 'cc')} />
            <label>Grossura <Num valor={t.contorno.largura} min={1} aoMudar={(n) => mudarEl(e.id, { contorno: { ...t.contorno, largura: n } })} /></label>
          </div>
        )}
        <Alternar ligado={!!t.sombra} rotulo="Sombra" aoMudar={(b) => mudarEl(e.id, { sombra: b ? { cor: 'rgba(0,0,0,0.7)', blur: 18, x: 0, y: 6 } : null })} />
        {tempo}
      </div>
    );
  }

  return (
    <div className="pd">
      <h3>Como usar</h3>
      <ol className="passos">
        <li>Importe os vídeos (ficam em fila na linha do tempo).</li>
        <li>Pare a agulha e aperte <b>S</b> para cortar. Selecione o pedaço ruim e aperte <b>Delete</b>.</li>
        <li>Na aba <b>Cortes</b>, tire as pausas de uma vez.</li>
          <li>Puxe as pontas de um clipe para aparar o começo ou o fim.</li>
        <li>Na aba <b>Texto</b> ou <b>Legendas</b>, ponha os textos. Arraste na prévia para posicionar.</li>
        <li>Na aba <b>Áudio</b>, ponha a música e baixe o volume dela.</li>
        <li>Clique em <b>Exportar vídeo</b>. Sai em MP4 1080p.</li>
      </ol>
      <p className="dica">Tudo fica salvo neste computador, inclusive os vídeos importados.</p>
    </div>
  );
}
