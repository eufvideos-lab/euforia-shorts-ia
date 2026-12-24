import { LogoElfig, useIconeDaAba } from '../logos';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import { arteParaPptx } from './pptx';
import { Arte, Elemento, Imagem, Pagina, Texto, Forma, novaForma, novaImagem, novoTexto, novaPagina, encaixarCobrir, clonar, nomeDaArte } from './modelo';
import { desenharPagina, quandoCarregarImagem, alturaTexto, tamanhoQueCabe, renderizarPagina, carregarFontesDe, imagemDe, fotoComMascara, esperarImagens, srcsDaPagina } from './render';
import { tirarFundoPessoa, tirarFundoObjeto, abrirMascaraParaPintar } from './recorte';
import { MODELOS, deModeloSalvo } from './modelos';
import { CoresElemento } from './CoresElemento';
import { corLisa } from './pintura';
import { COR, FONTES, FORMATOS } from '../marca';
import { guardar, todos, apagar, baixar, nomeArquivo, novoId, adicionarFonte } from '../armazem';
import { Num, Deslizar, Cor, Alternar, Icone, avisar, escolherArquivos, prepararFoto, recarregarCoresMarca } from '../ui';
import { pdfDeCanvases } from '../pdf';
import { BLOCOS, encaixarBloco, textoPara } from './blocos';
import { ELEMENTOS, CATEGORIAS, svgDoElemento, svgParaSrc, miniatura } from './elementos';
import { DUR_MIN, desenharPaginaEm, duracaoDe, paginaAnimada, tempoDoVideo } from './animacao';
import { empacotarVideos, gravarPaginas, prepararVideo, tocadores } from './video-card';
import { AnimacaoEl, PainelAnimar, VideoEl } from './PainelAnimar';
import { buscarNoBanco, baixarDoBanco, ItemBanco } from '../banco';
import { Caixa, caixaDe, comGrupo, copiar, escalarEl } from './grupos';
import { PainelVarios } from './PainelVarios';
import { GuiasFormato, faixasDoFormato } from './GuiasFormato';
import { Achado, conferir } from './conferir';
import { jaGuardou, semTrocar, telaAtual } from '../atualizar';

type Arrasto =
  | { tipo: 'mover'; id: string; ox: number; oy: number; els0: Elemento[]; c0: Caixa; moveu: boolean }
  | { tipo: 'laco'; id: string | null; x0: number; y0: number; antes: string[]; moveu: boolean }
  | { tipo: 'escala'; id: string; dx: number; dy: number; els0: Elemento[]; c0: Caixa }
  | { tipo: 'redim'; id: string; dx: number; dy: number; e0: Elemento; px: number; py: number }
  | { tipo: 'girar'; id: string; cx: number; cy: number }
  | { tipo: 'pan-corte'; id: string; px: number; py: number; c0: Imagem['corte'] }
  | { tipo: 'pincel'; id: string };

type Modo = 'normal' | 'cortar' | 'pincel' | 'objeto';

const ABAS = [
  { id: 'modelos', nome: 'Modelos', ic: 'modelos' },
  { id: 'texto', nome: 'Texto', ic: 'texto' },
  { id: 'fotos', nome: 'Fotos', ic: 'fotos' },
  { id: 'elementos', nome: 'Elementos', ic: 'elementos' },
  { id: 'animar', nome: 'Animar', ic: 'play' },
  { id: 'formas', nome: 'Formas', ic: 'formas' },
  { id: 'marca', nome: 'Marca', ic: 'marca' },
  { id: 'camadas', nome: 'Camadas', ic: 'camadas' },
];

function rotacionar(x: number, y: number, graus: number) {
  const a = (graus * Math.PI) / 180;
  return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
}

function paraLocal(e: Elemento, px: number, py: number) {
  const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
  const r = rotacionar(px - cx, py - cy, -e.rot);
  return { x: r.x + e.w / 2, y: r.y + e.h / 2 };
}

// Ctrl+C de peças: elas ficam aqui e a marca vai para a área de transferência do computador,
// para o Ctrl+V saber se o último Ctrl+C foi de peças ou de outra coisa.
let areaTransferencia: { els: Elemento[]; marca: string; pagina: string } | null = null;

function nomeFormato(w: number, h: number) {
  const f = FORMATOS.find((x) => x.w === w && x.h === h);
  return f ? f.nome : `${w}×${h}`;
}

// o que está tocando na tela agora
type Tocando = { inicio: number; uma: boolean; videos: Map<string, HTMLVideoElement> };

export default function EditorArte({ inicial, aoSair, onde = 0 }: { inicial: Arte; aoSair: () => void; onde?: number }) {
  useIconeDaAba('elfig');
  const [doc, setDocCru] = useState<Arte>(inicial);
  const [pi, setPi] = useState(Math.min(onde, inicial.paginas.length - 1));
  const [sels, setSels] = useState<string[]>([]);
  const sel = sels.length === 1 ? sels[0] : null; // uma peça só: painel completo
  const setSel = useCallback((id: string | null) => setSels(id ? [id] : []), []);
  const [laco, setLaco] = useState<Caixa | null>(null);
  const [verGuias, setVerGuias] = useState(() => localStorage.getItem('elfig-guias') === '1');
  const [achados, setAchados] = useState<Achado[] | null>(null);
  const [aba, setAba] = useState('modelos');
  const [zoom, setZoom] = useState(0.4);
  const [modo, setModo] = useState<Modo>('normal');
  const [editandoTexto, setEditandoTexto] = useState<string | null>(null);
  const [guias, setGuias] = useState<{ v: number[]; h: number[] }>({ v: [], h: [] });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(true);
  const [pincel, setPincel] = useState({ tamanho: 60, apagar: true });
  const [cursorPincel, setCursorPincel] = useState<{ x: number; y: number } | null>(null);
  const [menuBaixar, setMenuBaixar] = useState(false);
  const [, forcar] = useState(0);

  const desfazer = useRef<Arte[]>([]);
  const refazer = useRef<Arte[]>([]);
  const ultimoPasso = useRef({ t: 0, chave: '' });
  const docRef = useRef(doc);
  docRef.current = doc;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const palcoRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const arrasto = useRef<Arrasto | null>(null);
  const mascaraPintura = useRef<HTMLCanvasElement | null>(null);

  const pagina = doc.paginas[Math.min(pi, doc.paginas.length - 1)];
  const elSel = pagina.elementos.find((e) => e.id === sel) || null;
  const elsSel = pagina.elementos.filter((e) => sels.includes(e.id));

  // ---------- histórico ----------
  const setDoc = useCallback((novo: Arte, chave = '') => {
    const agora = Date.now();
    const u = ultimoPasso.current;
    if (!(chave && chave === u.chave && agora - u.t < 800)) {
      desfazer.current.push(docRef.current);
      if (desfazer.current.length > 80) desfazer.current.shift();
      refazer.current = [];
    }
    ultimoPasso.current = { t: agora, chave };
    docRef.current = novo;
    setDocCru(novo);
    setSalvo(false);
  }, []);
  const setDocSemHistorico = useCallback((novo: Arte) => {
    docRef.current = novo;
    setDocCru(novo);
    setSalvo(false);
  }, []);
  const voltarPasso = () => {
    const a = desfazer.current.pop();
    if (!a) return;
    refazer.current.push(docRef.current);
    docRef.current = a;
    setDocCru(a);
    setSalvo(false);
  };
  const avancarPasso = () => {
    const a = refazer.current.pop();
    if (!a) return;
    desfazer.current.push(docRef.current);
    docRef.current = a;
    setDocCru(a);
    setSalvo(false);
  };

  const comPagina = (d: Arte, fn: (p: Pagina) => Pagina): Arte => ({ ...d, paginas: d.paginas.map((p, i) => (i === pi ? fn(p) : p)) });
  const mudarEl = (id: string, patch: Partial<Elemento> | ((e: any) => Partial<Elemento>), chave = '', semHist = false) => {
    const d = comPagina(docRef.current, (p) => ({
      ...p,
      elementos: p.elementos.map((e) => {
        if (e.id !== id) return e;
        const pt = typeof patch === 'function' ? patch(e) : patch;
        const n: any = { ...e, ...pt };
        if (n.tipo === 'texto') {
          if (n.caixa) {
            if ('tamanho' in pt && !('texto' in pt)) n.caixa = { ...n.caixa, tamMax: n.tamanho }; // a pessoa escolheu o tamanho
            if ('w' in pt && 'tamanho' in pt) n.caixa = { ...n.caixa, hMax: n.caixa.hMax * (n.tamanho / (e as Texto).tamanho) };
            if (!('tamanho' in pt) || 'texto' in pt) n.tamanho = tamanhoQueCabe(n);
          }
          n.h = alturaTexto(n);
        }
        return n;
      }),
    }));
    semHist ? setDocSemHistorico(d) : setDoc(d, chave);
  };
  const mudarEls = (ids: string[], fn: (e: any) => any, chave = '', semHist = false) => {
    const d = comPagina(docRef.current, (p) => ({
      ...p,
      elementos: p.elementos.map((e) => (ids.includes(e.id) ? { ...e, ...fn(e) } : e)),
    }));
    semHist ? setDocSemHistorico(d) : setDoc(d, chave);
  };
  const deslocar = (m: Map<string, [number, number]>) => mudarEls([...m.keys()], (e) => ({ x: e.x + m.get(e.id)![0], y: e.y + m.get(e.id)![1] }));
  const mudarSel = (patch: any, chave = '') => sel && mudarEl(sel, patch, chave);
  const adicionar = (novos: Elemento | Elemento[]) => {
    const es = Array.isArray(novos) ? novos : [novos];
    for (const e of es) if (e.tipo === 'texto') e.h = alturaTexto(e);
    setDoc(comPagina(docRef.current, (p) => ({ ...p, elementos: [...p.elementos, ...es] })));
    setSels(es.map((e) => e.id));
  };
  const remover = (ids: string | string[]) => {
    setDoc(comPagina(docRef.current, (p) => ({ ...p, elementos: p.elementos.filter((e) => !ids.includes(e.id)) })));
    setSels([]);
  };
  const duplicar = () => elsSel.length && adicionar(copiar(elsSel, 30, 30));
  const agrupar = () => {
    if (elsSel.length < 2) return;
    const grupo = novoId('g');
    // o grupo fica junto também nas camadas, na altura da peça mais de cima
    setDoc(comPagina(docRef.current, (p) => {
      const topo = Math.max(...p.elementos.map((e, i) => (sels.includes(e.id) ? i : -1)));
      const dentro = p.elementos.filter((e) => sels.includes(e.id)).map((e) => ({ ...e, grupo }));
      return { ...p, elementos: [...p.elementos.slice(0, topo + 1).filter((e) => !sels.includes(e.id)), ...dentro, ...p.elementos.slice(topo + 1)] };
    }));
  };
  const desagrupar = () => elsSel.some((e) => e.grupo) && mudarEls(sels, () => ({ grupo: undefined }));
  const ordem = (ids: string | string[], para: 'frente' | 'tras' | 'subir' | 'descer') => {
    setDoc(
      comPagina(docRef.current, (p) => {
        const quais = p.elementos.filter((e) => ids.includes(e.id));
        const resto = p.elementos.filter((e) => !ids.includes(e.id));
        // quantas peças de fora ficam embaixo
        const i = p.elementos.filter((e, k) => !ids.includes(e.id) && k < p.elementos.indexOf(quais[0])).length;
        const j = para === 'frente' ? resto.length : para === 'tras' ? 0 : para === 'subir' ? Math.min(resto.length, i + 1) : Math.max(0, i - 1);
        resto.splice(j, 0, ...quais);
        return { ...p, elementos: resto };
      }),
    );
  };

  // ---------- tocar a animação na tela ----------
  const [tocando, setTocando] = useState(false);
  const tocaRef = useRef<Tocando | null>(null);
  const pedidoToque = useRef(0);
  const [segundo, setSegundo] = useState(0);
  const parar = useCallback(() => {
    pedidoToque.current++;
    tocaRef.current?.videos.forEach((v) => {
      v.pause();
      v.removeAttribute('src');
      v.load();
    });
    tocaRef.current = null;
    setTocando(false);
  }, []);
  // uma = passa uma vez e para (prévia ao escolher uma animação)
  const tocar = useCallback(async (uma = false) => {
    parar();
    const n = pedidoToque.current;
    await new Promise((ok) => setTimeout(ok)); // espera a mudança que acabou de ser feita
    const d = docRef.current;
    const p = d.paginas[Math.min(piRef.current, d.paginas.length - 1)];
    if (!paginaAnimada(p)) {
      if (!uma) avisar('Esta página ainda não tem animação. Escolha um estilo na aba Animar.', 4000);
      return;
    }
    let videos = new Map<string, HTMLVideoElement>();
    try {
      videos = await tocadores(p);
    } catch (e: any) {
      avisar(e.message, 5000);
    }
    if (n !== pedidoToque.current) return;
    setEditandoTexto(null);
    setModo('normal');
    tocaRef.current = { inicio: performance.now(), uma, videos };
    setTocando(true);
  }, [parar]);
  const piRef = useRef(pi);
  piRef.current = pi;
  useEffect(() => parar, [pi, parar]);

  // ---------- desenho ----------
  const desenhar = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const d = docRef.current;
    const p = d.paginas[Math.min(pi, d.paginas.length - 1)];
    const dpr = window.devicePixelRatio || 1;
    const W = Math.round(d.largura * zoom * dpr), H = Math.round(d.altura * zoom * dpr);
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.scale(zoom * dpr, zoom * dpr);
    const toca = tocaRef.current;
    if (!toca) return desenharPagina(ctx, p, d.largura, d.altura, { rascunho: true, pular: editandoTexto || undefined });
    const dur = duracaoDe(p);
    const passou = (performance.now() - toca.inicio) / 1000;
    if (toca.uma && passou >= dur) return parar();
    const t = passou % dur;
    for (const e of p.elementos) {
      const v = toca.videos.get(e.id);
      if (!v || e.tipo !== 'imagem' || !e.video) continue;
      const alvo = tempoDoVideo(e, t);
      if (Math.abs(v.currentTime - alvo) > 0.35 && !v.seeking) v.currentTime = alvo;
      if (v.paused) v.play().catch(() => null);
    }
    desenharPaginaEm(ctx, p, d.largura, d.altura, t, toca.videos, true);
    setSegundo(Math.floor(t * 10) / 10);
  }, [pi, zoom, editandoTexto, parar]);

  useEffect(() => {
    if (!tocando) return desenhar();
    let q = 0;
    const roda = () => {
      desenhar();
      if (tocaRef.current) q = requestAnimationFrame(roda);
    };
    q = requestAnimationFrame(roda);
    return () => cancelAnimationFrame(q);
  }, [tocando, desenhar]);

  useEffect(() => {
    quandoCarregarImagem(() => requestAnimationFrame(desenhar));
    document.fonts.addEventListener?.('loadingdone', () => requestAnimationFrame(desenhar));
  }, [desenhar]);
  useLayoutEffect(() => {
    desenhar();
  }, [doc, desenhar]);
  useEffect(() => {
    carregarFontesDe(doc.paginas).then(() => {
      // altura dos textos depende da fonte carregada
      desenhar();
    });
  }, [doc.paginas]);

  // ---------- zoom para caber ----------
  const ajustarZoom = useCallback(() => {
    const a = areaRef.current;
    if (!a) return;
    const z = Math.min((a.clientWidth - 80) / docRef.current.largura, (a.clientHeight - 80) / docRef.current.altura);
    setZoom(Math.max(0.05, Math.min(2, z)));
  }, []);
  useEffect(() => {
    ajustarZoom();
    const r = new ResizeObserver(ajustarZoom);
    areaRef.current && r.observe(areaRef.current);
    return () => r.disconnect();
  }, [ajustarZoom, doc.largura, doc.altura]);

  // ---------- salvar sozinho ----------
  const livre = useRef(true);
  livre.current = !ocupado && !tocando && modo === 'normal' && !editandoTexto;
  useEffect(() => {
    telaAtual({ id: inicial.id, livre: () => livre.current, onde: () => piRef.current, guardar: () => salvarAgora() });
  }, []);
  const salvarAgora = async () => {
    const d = docRef.current;
    let capa = d.capa;
    try {
      const c = await renderizarPagina(d.paginas[0], d.largura, d.altura, 360 / Math.max(d.largura, d.altura));
      capa = c.toDataURL('image/jpeg', 0.7);
    } catch {}
    await guardar('projetos', d.id, { ...d, nome: nomeDaArte(d), capa, atualizado: Date.now() });
    if (docRef.current === d) setSalvo(true);
  };
  useEffect(() => {
    if (salvo) return;
    const t = setTimeout(salvarAgora, 900);
    return () => clearTimeout(t);
  }, [doc, salvo]);

  // sair com algo por salvar: o navegador pergunta antes
  useEffect(() => {
    if (salvo) return;
    const f = (e: BeforeUnloadEvent) => { if (!jaGuardou()) e.preventDefault(); };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, [salvo]);

  // ---------- coordenadas ----------
  const pontoDoc = (ev: { clientX: number; clientY: number }) => {
    const r = palcoRef.current!.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / zoom, y: (ev.clientY - r.top) / zoom };
  };
  const acertar = (pt: { x: number; y: number }) => {
    for (let i = pagina.elementos.length - 1; i >= 0; i--) {
      const e = pagina.elementos[i];
      if (e.oculto) continue;
      const l = paraLocal(e, pt.x, pt.y);
      if (l.x >= 0 && l.y >= 0 && l.x <= e.w && l.y <= e.h) return e;
    }
    return null;
  };

  // ---------- pincel do recorte ----------
  const pintar = (pt: { x: number; y: number }) => {
    const e = elSel as Imagem;
    const m = mascaraPintura.current;
    if (!e || !m) return;
    const l = paraLocal(e, pt.x, pt.y);
    let u = l.x / e.w, v = l.y / e.h;
    if (e.espelharX) u = 1 - u;
    if (e.espelharY) v = 1 - v;
    const nx = e.corte.x + u * e.corte.w, ny = e.corte.y + v * e.corte.h;
    const r = (pincel.tamanho / 2) * (e.corte.w / e.w);
    const x = m.getContext('2d')!;
    const g = x.createRadialGradient(nx, ny, r * 0.55, nx, ny, r);
    const cor = pincel.apagar ? '0,0,0' : '255,255,255';
    g.addColorStop(0, `rgba(${cor},1)`);
    g.addColorStop(1, `rgba(${cor},0)`);
    x.fillStyle = g;
    x.beginPath();
    x.arc(nx, ny, r, 0, Math.PI * 2);
    x.fill();
  };
  const tPreviaPincel = useRef(0);
  const previaPincel = () => {
    const agora = performance.now();
    if (agora - tPreviaPincel.current < 120 || !mascaraPintura.current || !sel) return;
    tPreviaPincel.current = agora;
    const url = mascaraPintura.current.toDataURL('image/png');
    mudarEl(sel, { mascara: url } as any, '', true);
  };

  // ---------- eventos do palco ----------
  const aoApertar = (ev: React.PointerEvent) => {
    if (ev.button !== 0) return;
    const pt = pontoDoc(ev);
    const alvo = (ev.target as HTMLElement).dataset;
    if (editandoTexto) {
      setEditandoTexto(null);
    }
    if (modo === 'pincel' && elSel) {
      desfazer.current.push(docRef.current);
      arrasto.current = { tipo: 'pincel', id: elSel.id };
      pintar(pt);
      previaPincel();
      (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
      return;
    }
    if (modo === 'objeto' && elSel && elSel.tipo === 'imagem') {
      const l = paraLocal(elSel, pt.x, pt.y);
      let u = l.x / elSel.w, v = l.y / elSel.h;
      if (u < 0 || v < 0 || u > 1 || v > 1) return;
      if (elSel.espelharX) u = 1 - u;
      if (elSel.espelharY) v = 1 - v;
      const nx = (elSel.corte.x + u * elSel.corte.w) / elSel.natW, ny = (elSel.corte.y + v * elSel.corte.h) / elSel.natH;
      const id = elSel.id, src = elSel.src;
      setOcupado('Separando o objeto…');
      tirarFundoObjeto(src, nx, ny)
        .then((m) => {
          mudarEl(id, { mascara: m } as any);
          setModo('normal');
          avisar('Pronto. Se sobrou algo, use o Pincel.');
        })
        .catch((e) => avisar('Não deu para separar: ' + e.message, 5000))
        .finally(() => setOcupado(null));
      return;
    }
    if (alvo.alca && elSel) {
      const [dx, dy] = alvo.alca.split(',').map(Number);
      desfazer.current.push(docRef.current);
      refazer.current = [];
      arrasto.current = { tipo: 'redim', id: elSel.id, dx, dy, e0: elSel, px: pt.x, py: pt.y };
      (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
      return;
    }
    if (alvo.girar && elSel) {
      desfazer.current.push(docRef.current);
      refazer.current = [];
      arrasto.current = { tipo: 'girar', id: elSel.id, cx: elSel.x + elSel.w / 2, cy: elSel.y + elSel.h / 2 };
      (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
      return;
    }
    if (modo === 'cortar' && elSel && elSel.tipo === 'imagem') {
      desfazer.current.push(docRef.current);
      arrasto.current = { tipo: 'pan-corte', id: elSel.id, px: pt.x, py: pt.y, c0: elSel.corte };
      (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
      return;
    }
    if (alvo.escala && elsSel.length > 1) {
      const [dx, dy] = alvo.escala.split(',').map(Number);
      desfazer.current.push(docRef.current);
      refazer.current = [];
      const els0 = elsSel.filter((q) => !q.travado);
      if (!els0.length) return;
      arrasto.current = { tipo: 'escala', id: els0[0].id, dx, dy, els0, c0: caixaDe(els0) };
      (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
      return;
    }
    const e = acertar(pt);
    if (modo !== 'normal' && e?.id !== sel) setModo('normal');
    const somar = ev.shiftKey || ev.ctrlKey || ev.metaKey;
    if (!e || e.travado) {
      // no vazio (ou no fundo travado): puxar faz o laço, clicar seleciona ou solta
      if (!somar) setSel(e?.id || null);
      arrasto.current = { tipo: 'laco', id: null, x0: pt.x, y0: pt.y, antes: somar ? sels : [], moveu: false };
      (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
      return;
    }
    if (somar) {
      const g = comGrupo(pagina.elementos, [e.id]);
      setSels(sels.includes(e.id) ? sels.filter((x) => !g.includes(x)) : [...sels, ...g.filter((x) => !sels.includes(x))]);
      return;
    }
    // peça já escolhida sozinha dentro do grupo (dois cliques) continua sozinha; as irmãs também entram uma a uma
    const irma = elSel?.grupo && elSel.grupo === e.grupo;
    const quais = sels.includes(e.id) ? sels : irma ? [e.id] : comGrupo(pagina.elementos, [e.id]);
    setSels(quais);
    desfazer.current.push(docRef.current);
    refazer.current = [];
    const els0 = pagina.elementos.filter((q) => quais.includes(q.id) && !q.travado);
    const c0 = els0.length === 1 ? { x: e.x, y: e.y, w: e.w, h: e.h } : caixaDe(els0);
    arrasto.current = { tipo: 'mover', id: e.id, ox: pt.x - c0.x, oy: pt.y - c0.y, els0, c0, moveu: false };
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
  };

  const aoMover = (ev: React.PointerEvent) => {
    const pt = pontoDoc(ev);
    if (modo === 'pincel') setCursorPincel(pt);
    const a = arrasto.current;
    if (!a) return;
    const d = docRef.current;
    if (a.tipo === 'laco') {
      if (!a.moveu && Math.hypot(pt.x - a.x0, pt.y - a.y0) < 4 / zoom) return;
      a.moveu = true;
      const q = { x: Math.min(a.x0, pt.x), y: Math.min(a.y0, pt.y), w: Math.abs(pt.x - a.x0), h: Math.abs(pt.y - a.y0) };
      setLaco(q);
      const dentro = d.paginas[pi].elementos.filter((o) => {
        const c = caixaDe([o]);
        if (o.oculto || o.travado || c.x > q.x + q.w || c.y > q.y + q.h || c.x + c.w < q.x || c.y + c.h < q.y) return false;
        // fundo e foto de página inteira só entram se o laço cobrir quase tudo
        return !(c.w >= d.largura * 0.95 && c.h >= d.altura * 0.95) || (q.w > d.largura * 0.9 && q.h > d.altura * 0.9);
      });
      setSels([...new Set([...a.antes, ...comGrupo(d.paginas[pi].elementos, dentro.map((o) => o.id))])]);
      return;
    }
    const e = d.paginas[pi].elementos.find((x) => x.id === a.id);
    if (!e) return;
    if (a.tipo === 'escala') {
      const { c0 } = a;
      const nw = c0.w + a.dx * (pt.x - (a.dx > 0 ? c0.x + c0.w : c0.x)), nh = c0.h + a.dy * (pt.y - (a.dy > 0 ? c0.y + c0.h : c0.y));
      const k = Math.max(0.03, Math.max(nw / c0.w, nh / c0.h));
      const px = a.dx > 0 ? c0.x : c0.x + c0.w, py = a.dy > 0 ? c0.y : c0.y + c0.h;
      mudarEls(a.els0.map((q) => q.id), (q) => escalarEl(a.els0.find((z) => z.id === q.id)!, k, px, py), '', true);
      return;
    }
    if (a.tipo === 'pincel') {
      pintar(pt);
      previaPincel();
      return;
    }
    if (a.tipo === 'mover') {
      let nx = pt.x - a.ox, ny = pt.y - a.oy;
      if (!a.moveu && Math.hypot(nx - a.c0.x, ny - a.c0.y) < 2 / zoom) return;
      a.moveu = true;
      // ímã nas bordas, no meio da página e nos outros elementos
      const lim = 8 / zoom;
      const gv: number[] = [], gh: number[] = [];
      const alvosX = [0, d.largura / 2, d.largura], alvosY = [0, d.altura / 2, d.altura];
      for (const o of d.paginas[pi].elementos)
        if (!sels.includes(o.id) && !o.oculto && !o.rot) {
          alvosX.push(o.x, o.x + o.w / 2, o.x + o.w);
          alvosY.push(o.y, o.y + o.h / 2, o.y + o.h);
        }
      const testar = (pos: number, tam: number, alvos: number[], guias: number[]) => {
        let melhor = pos, dist = lim;
        for (const t of alvos)
          for (const off of [0, tam / 2, tam]) {
            const dd = Math.abs(pos + off - t);
            if (dd < dist) {
              dist = dd;
              melhor = t - off;
            }
          }
        if (melhor !== pos) for (const t of alvos) for (const off of [0, tam / 2, tam]) if (Math.abs(melhor + off - t) < 0.5) guias.push(t);
        return melhor;
      };
      if (!ev.altKey) {
        nx = testar(nx, a.c0.w, alvosX, gv);
        ny = testar(ny, a.c0.h, alvosY, gh);
      }
      setGuias({ v: gv, h: gh });
      const pos = new Map(a.els0.map((q) => [q.id, { x: q.x + nx - a.c0.x, y: q.y + ny - a.c0.y }]));
      mudarEls([...pos.keys()], (q) => pos.get(q.id), '', true);
      return;
    }
    if (a.tipo === 'girar') {
      let ang = (Math.atan2(pt.y - a.cy, pt.x - a.cx) * 180) / Math.PI + 90;
      if (ang > 180) ang -= 360;
      for (const s of [-180, -135, -90, -45, 0, 45, 90, 135, 180]) if (Math.abs(ang - s) < 4 && !ev.altKey) ang = s;
      mudarEl(e.id, { rot: Math.round(ang * 10) / 10 }, '', true);
      return;
    }
    if (a.tipo === 'pan-corte' && e.tipo === 'imagem') {
      const s = e.corte.w / e.w;
      const l0 = rotacionar(pt.x - a.px, pt.y - a.py, -e.rot);
      let cx = a.c0.x - l0.x * s * (e.espelharX ? -1 : 1);
      let cy = a.c0.y - l0.y * s * (e.espelharY ? -1 : 1);
      cx = Math.max(0, Math.min(e.natW - e.corte.w, cx));
      cy = Math.max(0, Math.min(e.natH - e.corte.h, cy));
      mudarEl(e.id, { corte: { ...e.corte, x: cx, y: cy } } as any, '', true);
      return;
    }
    if (a.tipo === 'redim') {
      const e0 = a.e0;
      const dl = rotacionar(pt.x - a.px, pt.y - a.py, -e0.rot);
      let nw = Math.max(10, e0.w + a.dx * dl.x);
      let nh = Math.max(10, e0.h + a.dy * dl.y);
      const canto = a.dx !== 0 && a.dy !== 0;
      const manter = canto && (e0.tipo !== 'forma' || ev.shiftKey);
      if (manter) {
        const s = Math.max(nw / e0.w, nh / e0.h);
        nw = e0.w * s;
        nh = e0.h * s;
      }
      const patch: any = {};
      if (e0.tipo === 'texto') {
        if (canto) {
          const s = nw / e0.w;
          patch.tamanho = Math.max(6, Math.round(e0.tamanho * s * 10) / 10);
          if (e0.contorno) patch.contorno = { ...e0.contorno, largura: e0.contorno.largura * s };
          if (e0.fundo) patch.fundo = { ...e0.fundo, pad: e0.fundo.pad * s, raio: e0.fundo.raio * s };
        }
        patch.w = nw;
        nh = alturaTexto({ ...e0, ...patch } as Texto);
      } else if (e0.tipo === 'imagem') {
        if (modo === 'cortar' || !canto) {
          // muda o quadro mantendo a escala da foto (corta ou mostra mais)
          const s = e0.corte.w / e0.w;
          let cw = Math.min(e0.natW, nw * s), ch = Math.min(e0.natH, nh * s);
          nw = cw / s;
          nh = ch / s;
          let cx = e0.corte.x + (a.dx < 0 ? e0.corte.w - cw : 0);
          let cy = e0.corte.y + (a.dy < 0 ? e0.corte.h - ch : 0);
          if (a.dx === 0) cx = e0.corte.x + (e0.corte.w - cw) / 2;
          if (a.dy === 0) cy = e0.corte.y + (e0.corte.h - ch) / 2;
          cx = Math.max(0, Math.min(e0.natW - cw, cx));
          cy = Math.max(0, Math.min(e0.natH - ch, cy));
          patch.corte = { x: cx, y: cy, w: cw, h: ch };
        }
        patch.w = nw;
        patch.h = nh;
      } else {
        patch.w = nw;
        patch.h = nh;
      }
      const c0 = { x: e0.x + e0.w / 2, y: e0.y + e0.h / 2 };
      const anc = rotacionar((-a.dx * e0.w) / 2, (-a.dy * e0.h) / 2, e0.rot);
      const ax = c0.x + anc.x, ay = c0.y + anc.y;
      const vv = rotacionar((a.dx * nw) / 2, (a.dy * nh) / 2, e0.rot);
      let ncx = ax + vv.x, ncy = ay + vv.y;
      if (a.dx === 0) {
        const m = rotacionar(0, (a.dy * nh) / 2, e0.rot);
        ncx = ax + m.x;
        ncy = ay + m.y;
      }
      if (a.dy === 0) {
        const m = rotacionar((a.dx * nw) / 2, 0, e0.rot);
        ncx = ax + m.x;
        ncy = ay + m.y;
      }
      patch.x = ncx - nw / 2;
      patch.y = ncy - nh / 2;
      mudarEl(e.id, patch, '', true);
    }
  };

  const aoSoltar = () => {
    const a = arrasto.current;
    arrasto.current = null;
    setGuias({ v: [], h: [] });
    setLaco(null);
    if (a?.tipo === 'pincel' && mascaraPintura.current && sel) {
      tPreviaPincel.current = 0;
      mudarEl(sel, { mascara: mascaraPintura.current.toDataURL('image/png') } as any, '', true);
    }
    if (a?.tipo === 'mover' && !a.moveu) {
      desfazer.current.pop();
      // clique sem arrastar numa peça de várias: fica só ela (ou o grupo dela)
      if (sels.length > 1) setSels(comGrupo(pagina.elementos, [a.id]));
    }
  };

  const aoDuploClique = (ev: React.MouseEvent) => {
    const e = acertar(pontoDoc(ev));
    // dois cliques entram no grupo: o primeiro escolhe a peça, os próximos mexem nela
    if (e?.grupo && sel !== e.id && !e.travado && e.tipo !== 'texto') return setSel(e.id);
    if (e?.tipo === 'texto' && !e.travado) {
      setSel(e.id);
      setEditandoTexto(e.id);
    } else if (e?.tipo === 'imagem') {
      setSel(e.id);
      if (!e.src) trocarFoto(e.id);
      else setModo('cortar');
    }
  };

  // ---------- fotos ----------
  const colocarFoto = async (arquivo: Blob, emCima?: string) => {
    setOcupado('Abrindo a foto…');
    try {
      const f = await prepararFoto(arquivo);
      const d = docRef.current;
      const alvo = emCima ? d.paginas[pi].elementos.find((e) => e.id === emCima) : null;
      if (alvo && alvo.tipo === 'imagem') {
        const n = { ...alvo, src: f.src, natW: f.w, natH: f.h, mascara: null, video: null } as Imagem;
        encaixarCobrir(n, alvo.w, alvo.h);
        n.x = alvo.x;
        n.y = alvo.y;
        mudarEl(alvo.id, n);
        setSel(alvo.id);
      } else {
        const s = Math.min(1, (d.largura * 0.6) / f.w, (d.altura * 0.6) / f.h);
        const im = novaImagem(f.src, f.w, f.h, { w: f.w * s, h: f.h * s });
        im.x = (d.largura - im.w) / 2;
        im.y = (d.altura - im.h) / 2;
        adicionar(im);
      }
      await guardar('arquivos', 'foto:' + novoId(), { src: f.src, w: f.w, h: f.h, t: Date.now() });
      forcar((n) => n + 1);
    } catch (e: any) {
      avisar(e.message, 5000);
    } finally {
      setOcupado(null);
    }
  };
  const colocarVideo = async (arquivo: Blob, nome: string, emCima?: string, jaGuardado?: string) => {
    parar();
    setOcupado('Abrindo o vídeo…');
    try {
      const v = await prepararVideo(arquivo, nome, jaGuardado);
      const d = docRef.current;
      const p = d.paginas[pi];
      const alvo = p.elementos.find((e) => e.id === (emCima || sel));
      let novo: Imagem;
      if (alvo && alvo.tipo === 'imagem' && !alvo.vetor) {
        novo = { ...alvo, src: v.src, natW: v.w, natH: v.h, mascara: null, afinar: 0, video: v.video };
        encaixarCobrir(novo, alvo.w, alvo.h);
        novo.x = alvo.x;
        novo.y = alvo.y;
      } else {
        const s = Math.min((d.largura * 0.8) / v.w, (d.altura * 0.6) / v.h);
        novo = novaImagem(v.src, v.w, v.h, { w: v.w * s, h: v.h * s, nome: 'Vídeo', video: v.video });
        novo.x = (d.largura - novo.w) / 2;
        novo.y = (d.altura - novo.h) / 2;
      }
      const existe = p.elementos.some((e) => e.id === novo.id);
      setDoc(comPagina(d, (q) => ({ ...q, dur: Math.max(duracaoDe(q), Math.ceil(v.video.dur)), elementos: existe ? q.elementos.map((e) => (e.id === novo.id ? novo : e)) : [...q.elementos, novo] })));
      setSel(novo.id);
      avisar(v.video.total > v.video.dur + 1 ? `Vídeo no card, com ${Math.round(v.video.dur)} s. Mude o trecho no painel da direita.` : 'Vídeo no card. Clique em Tocar para ver.', 5000);
    } catch (e: any) {
      avisar('Vídeo: ' + e.message, 7000);
    } finally {
      setOcupado(null);
    }
  };
  const trocarFoto = async (id: string) => {
    const [f] = await escolherArquivos('image/*', false);
    if (f) colocarFoto(f, id);
  };

  const tirarFundo = async () => {
    if (!elSel || elSel.tipo !== 'imagem' || !elSel.src) return;
    const id = elSel.id;
    setOcupado('Tirando o fundo… (na 1ª vez baixa o modelo, uns segundos)');
    try {
      const m = await tirarFundoPessoa(elSel.src);
      mudarEl(id, { mascara: m } as any);
      avisar('Fundo tirado. Ajuste a borda com o pincel se precisar.');
    } catch (e: any) {
      avisar('Não deu para tirar o fundo: ' + (e?.message || e), 6000);
    } finally {
      setOcupado(null);
    }
  };

  const entrarPincel = async () => {
    if (!elSel || elSel.tipo !== 'imagem') return;
    mascaraPintura.current = await abrirMascaraParaPintar(elSel.mascara, elSel.natW, elSel.natH);
    setModo('pincel');
  };

  // ---------- teclado e colar ----------
  useEffect(() => {
    const k = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const ctrl = ev.ctrlKey || ev.metaKey;
      if (ctrl && ev.key.toLowerCase() === 'z') {
        ev.preventDefault();
        ev.shiftKey ? avancarPasso() : voltarPasso();
      } else if (ctrl && ev.key.toLowerCase() === 'y') {
        ev.preventDefault();
        avancarPasso();
      } else if (ctrl && ev.key.toLowerCase() === 'd' && sels.length) {
        ev.preventDefault();
        duplicar();
      } else if (ctrl && ev.key.toLowerCase() === 'a') {
        ev.preventDefault();
        setSels(pagina.elementos.filter((e) => !e.travado && !e.oculto).map((e) => e.id));
      } else if (ctrl && ev.key.toLowerCase() === 'g') {
        ev.preventDefault();
        ev.shiftKey ? desagrupar() : agrupar();
      } else if (ctrl && (ev.key === ']' || ev.key === '[') && sels.length) {
        ev.preventDefault();
        ordem(sels, ev.key === ']' ? 'subir' : 'descer');
      } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && sels.length) {
        ev.preventDefault();
        remover(sels);
      } else if (ev.key === 'Escape') {
        if (modo !== 'normal') setModo('normal');
        else setSel(null);
      } else if (ev.key.startsWith('Arrow') && elsSel.some((e) => !e.travado)) {
        ev.preventDefault();
        const p = ev.shiftKey ? 10 : 1;
        const dx = ev.key === 'ArrowLeft' ? -p : ev.key === 'ArrowRight' ? p : 0;
        const dy = ev.key === 'ArrowUp' ? -p : ev.key === 'ArrowDown' ? p : 0;
        mudarEls(elsSel.filter((e) => !e.travado).map((e) => e.id), (e) => ({ x: e.x + dx, y: e.y + dy }), 'seta');
      } else if (ev.key === 'Enter' && elSel?.tipo === 'texto') {
        ev.preventDefault();
        setEditandoTexto(elSel.id);
      }
    };
    const copiarPecas = (ev: ClipboardEvent) => {
      const t = ev.target as HTMLElement;
      if ((t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) || !elsSel.length) return;
      ev.preventDefault();
      areaTransferencia = { els: clonar(elsSel), marca: 'Elfig ' + novoId(), pagina: pagina.id };
      ev.clipboardData?.setData('text/plain', areaTransferencia.marca);
      if (ev.type === 'cut') remover(sels);
    };
    const colar = (ev: ClipboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const itens = [...(ev.clipboardData?.items || [])];
      const img = itens.find((i) => i.type.startsWith('image/'));
      if (img) {
        ev.preventDefault();
        const f = img.getAsFile();
        if (f) colocarFoto(f);
        return;
      }
      const txt = ev.clipboardData?.getData('text/plain');
      if (areaTransferencia && txt === areaTransferencia.marca) {
        ev.preventDefault();
        // na mesma página entra um pouco ao lado; em outra, no mesmo lugar
        const d = areaTransferencia.pagina === pagina.id ? 30 : 0;
        adicionar(copiar(areaTransferencia.els, d, d));
        return;
      }
      if (txt?.trim()) {
        ev.preventDefault();
        adicionar(novoTexto({ texto: txt, x: 80, y: 80, w: docRef.current.largura - 160, tamanho: Math.round(docRef.current.largura / 22) }));
      }
    };
    window.addEventListener('keydown', k);
    window.addEventListener('paste', colar);
    window.addEventListener('copy', copiarPecas);
    window.addEventListener('cut', copiarPecas);
    return () => {
      window.removeEventListener('keydown', k);
      window.removeEventListener('paste', colar);
      window.removeEventListener('copy', copiarPecas);
      window.removeEventListener('cut', copiarPecas);
    };
  });

  const aoSoltarArquivo = async (ev: React.DragEvent) => {
    ev.preventDefault();
    const fs = [...ev.dataTransfer.files];
    const pt = pontoDoc(ev);
    const alvo = acertar(pt);
    for (const f of fs) {
      if (f.type.startsWith('image/')) await colocarFoto(f, alvo?.tipo === 'imagem' ? alvo.id : undefined);
      else if (f.type.startsWith('video/')) await colocarVideo(f, f.name, alvo?.tipo === 'imagem' ? alvo.id : undefined);
      else if (/\.(ttf|otf|woff2?)$/i.test(f.name)) {
        const n = await adicionarFonte(f);
        avisar('Fonte "' + n + '" adicionada.');
        forcar((x) => x + 1);
      }
    }
    const url = ev.dataTransfer.getData('text/foto');
    if (url) {
      const blob = await (await fetch(url)).blob();
      await colocarFoto(blob, alvo?.tipo === 'imagem' ? alvo.id : undefined);
    }
  };

  // ---------- baixar ----------
  const conferirArte = async () => {
    setMenuBaixar(false);
    setAchados(await conferir(docRef.current));
  };
  const irNoAchado = (a: Achado) => {
    if (a.pi !== pi) setPi(a.pi);
    setModo('normal');
    setSel(a.id || null);
  };
  // baixa sempre; se passou algum erro, avisa na hora
  const avisarBaixado = async (msg: string) => {
    const graves = (await conferir(docRef.current).catch(() => [])).filter((a) => a.grave);
    if (!graves.length) return avisar(msg);
    setAchados(graves);
    avisar(`Baixado, mas confira antes de mandar: ${graves.length === 1 ? '1 ponto' : graves.length + ' pontos'} na lista à esquerda.`, 7000);
  };
  const baixarArte = async (formato: 'png' | 'jpg' | 'zip' | 'pdf' | 'png-transp' | 'pptx') => {
    setMenuBaixar(false);
    setOcupado('Preparando o arquivo…');
    try {
      const d = docRef.current;
      await carregarFontesDe(d.paginas);
      const nome = nomeArquivo(nomeDaArte(d));
      if (formato === 'png' || formato === 'jpg' || formato === 'png-transp') {
        const p = formato === 'png-transp' ? { ...d.paginas[pi], fundo: { tipo: 'cor', cor: 'rgba(0,0,0,0)' } as any } : d.paginas[pi];
        const c = await renderizarPagina(p, d.largura, d.altura);
        const b = await new Promise<Blob>((ok) => c.toBlob((x) => ok(x!), formato === 'jpg' ? 'image/jpeg' : 'image/png', 0.95));
        baixar(b, `${nome}${d.paginas.length > 1 ? '-' + (pi + 1) : ''}.${formato === 'jpg' ? 'jpg' : 'png'}`);
      } else if (formato === 'zip') {
        const z = new JSZip();
        for (let i = 0; i < d.paginas.length; i++) {
          const c = await renderizarPagina(d.paginas[i], d.largura, d.altura);
          const b = await new Promise<Blob>((ok) => c.toBlob((x) => ok(x!), 'image/png'));
          z.file(`${nome}-${String(i + 1).padStart(2, '0')}.png`, b);
        }
        baixar(await z.generateAsync({ type: 'blob' }), `${nome}.zip`);
      } else if (formato === 'pptx') {
        baixar(await arteParaPptx(d), `${nome}.pptx`);
        avisar('Baixado. No Canva: Criar design → Importar arquivo → escolha este .pptx. Os textos chegam editáveis.', 9000);
        return;
      } else {
        const cs: HTMLCanvasElement[] = [];
        for (const p of d.paginas) cs.push(await renderizarPagina(p, d.largura, d.altura));
        baixar(await pdfDeCanvases(cs), `${nome}.pdf`);
      }
      await avisarBaixado('Arquivo baixado.');
    } catch (e: any) {
      avisar('Erro ao gerar: ' + e.message, 5000);
    } finally {
      setOcupado(null);
    }
  };

  // Card animado: um MP4 por página animada (e PNG nas paradas), na ordem de postar; ou tudo num vídeo só.
  const pararGravacao = useRef(false);
  const [gravando, setGravando] = useState<number | null>(null);
  const baixarVideo = async (oque: 'pagina' | 'carrossel' | 'unico') => {
    setMenuBaixar(false);
    parar();
    const d = docRef.current;
    if (oque !== 'pagina' && !d.paginas.some(paginaAnimada)) return avisar('Nenhuma página tem animação ainda. Escolha um estilo na aba Animar.', 5000);
    if (oque === 'pagina' && !paginaAnimada(d.paginas[pi])) return avisar('Esta página ainda não tem animação. Escolha um estilo na aba Animar.', 5000);
    pararGravacao.current = false;
    setGravando(0);
    setOcupado('Preparando o vídeo…');
    const nome = nomeArquivo(nomeDaArte(d));
    let semMp4 = false, semSom = false, somOpus = false;
    try {
      if (oque === 'carrossel') {
        const z = new JSZip();
        const n = d.paginas.length;
        for (let i = 0; i < n; i++) {
          const p = d.paginas[i], arq = `${nome}-${String(i + 1).padStart(2, '0')}`;
          if (paginaAnimada(p)) {
            const v = await gravarPaginas(d, [p], (f, t) => { setGravando((i + f) / n); setOcupado(`Card ${i + 1} de ${n}. ${t}`); }, () => pararGravacao.current);
            semMp4 = semMp4 || v.ext !== 'mp4';
            semSom = semSom || v.semAudio;
            somOpus = somOpus || v.somOpus;
            z.file(`${arq}.${v.ext}`, v.blob);
          } else {
            await carregarFontesDe([p]);
            const c = await renderizarPagina(p, d.largura, d.altura);
            z.file(`${arq}.png`, await new Promise<Blob>((ok) => c.toBlob((x) => ok(x!), 'image/png')));
          }
        }
        baixar(await z.generateAsync({ type: 'blob' }), `${nome}-animado.zip`);
      } else {
        const v = await gravarPaginas(d, oque === 'pagina' ? [d.paginas[pi]] : d.paginas, (f, t) => { setGravando(f); setOcupado(t); }, () => pararGravacao.current);
        semMp4 = v.ext !== 'mp4';
        semSom = v.semAudio;
        somOpus = v.somOpus;
        baixar(v.blob, `${nome}${oque === 'pagina' && d.paginas.length > 1 ? '-' + (pi + 1) : ''}.${v.ext}`);
      }
      avisar(semMp4 ? 'Baixado em WebM, porque este navegador não grava MP4. Para postar no Instagram, use o Google Chrome.' : semSom ? 'Baixado, mas sem som: este navegador não grava áudio.' : somOpus ? 'Baixado. Este navegador gravou o som num formato que o Instagram pode recusar: para postar com som, use o Google Chrome no Windows ou no Mac.' : 'Vídeo baixado.', semMp4 || semSom || somOpus ? 8000 : 2600);
    } catch (e: any) {
      avisar(pararGravacao.current ? 'Gravação cancelada.' : 'Erro ao gravar: ' + e.message, 6000);
    } finally {
      setGravando(null);
      setOcupado(null);
    }
  };

  // Um único arquivo .html com o Elfig inteiro e esta arte dentro: o cliente abre com dois cliques,
  // edita, baixa PNG/PDF e tira fundo, sem conta e sem instalar nada. As mudanças ficam salvas no PC dele.
  const editavelCliente = async () => {
    setMenuBaixar(false);
    setOcupado('Preparando o editável…');
    try {
      const d = docRef.current;
      const html = (window as any).__EUFORIA_HTML__ || (await (await fetch(location.href.split('#')[0], { cache: 'force-cache' })).text());
      const ID = 'euforia-' + 'projeto'; // montado aqui para o próprio código não conter a marca
      const limpo = html.replace(new RegExp('<head><script id="' + ID + '"[^<]*</script>'), '<head>');
      const dados = JSON.stringify({ euforiaCriar: 1, cliente: true, projeto: d, videos: await empacotarVideos(d) }).replace(/</g, '\\u003c');
      const final = limpo.replace(/<head>/i, () => '<head><script id="' + ID + '" type="application/json">' + dados + '</' + 'script>');
      baixar(new Blob([final], { type: 'text/html' }), `${nomeArquivo(nomeDaArte(d))}-editavel.html`);
      avisar('Baixado. Mande esse arquivo ao cliente: ele abre com dois cliques no Chrome e edita no Elfig.', 9000);
    } catch (e: any) {
      avisar('Não consegui gerar o editável: ' + e.message, 6000);
    } finally {
      setOcupado(null);
    }
  };

  const exportarProjeto = async () => {
    const d = docRef.current;
    baixar(new Blob([JSON.stringify({ euforiaCriar: 1, projeto: d, videos: await empacotarVideos(d) })], { type: 'application/json' }), `${nomeArquivo(nomeDaArte(d))}.euforia`);
  };

  const salvarComoModelo = async () => {
    const nome = prompt('Nome do modelo (ex.: "Thumb Betânia")', docRef.current.nome);
    if (!nome) return;
    const d = clonar(docRef.current);
    const c = await renderizarPagina(d.paginas[0], d.largura, d.altura, 360 / Math.max(d.largura, d.altura));
    await guardar('modelos', novoId('m'), { ...d, nome, capa: c.toDataURL('image/jpeg', 0.7) });
    avisar('Modelo salvo em "Modelos".');
    forcar((n) => n + 1);
  };

  // ---------- redimensionar arte ----------
  const redimensionar = (w: number, h: number) => {
    const d = docRef.current;
    const s = Math.min(w / d.largura, h / d.altura);
    const ox = (w - d.largura * s) / 2, oy = (h - d.altura * s) / 2;
    const paginas = d.paginas.map((p) => ({
      ...p,
      elementos: p.elementos.map((e) => escalarEl(e, s, 0, 0, ox, oy)),
    }));
    setDoc({ ...d, largura: w, altura: h, paginas });
  };

  // ---------- páginas ----------
  const addPagina = (dup = false) => {
    const d = docRef.current;
    const nova = dup ? { ...clonar(d.paginas[pi]), id: novoId('p') } : novaPagina(d.paginas[pi].fundo.tipo === 'cor' ? (d.paginas[pi].fundo as any).cor : COR.offwhite);
    if (dup) nova.elementos.forEach((e) => (e.id = novoId('e')));
    const ps = [...d.paginas];
    ps.splice(pi + 1, 0, nova);
    setDoc({ ...d, paginas: ps });
    setPi(pi + 1);
    setSel(null);
  };
  const tirarPagina = (i: number) => {
    const d = docRef.current;
    if (d.paginas.length < 2) return;
    setDoc({ ...d, paginas: d.paginas.filter((_, j) => j !== i) });
    setPi(Math.max(0, Math.min(pi, d.paginas.length - 2)));
    setSel(null);
  };
  const moverPagina = (i: number, para: number) => {
    const d = docRef.current;
    if (para < 0 || para >= d.paginas.length) return;
    const ps = [...d.paginas];
    const [p] = ps.splice(i, 1);
    ps.splice(para, 0, p);
    setDoc({ ...d, paginas: ps });
    setPi(para);
  };

  // ---------- caixa de seleção ----------
  const caixa = elSel && !elSel.oculto && (
    <div
      className={'selecao' + (elSel.travado ? ' travado' : '')}
      style={{
        left: elSel.x * zoom,
        top: elSel.y * zoom,
        width: elSel.w * zoom,
        height: elSel.h * zoom,
        transform: `rotate(${elSel.rot}deg)`,
      }}
    >
      {!elSel.travado && modo !== 'pincel' && modo !== 'objeto' && (
        <>
          {[
            [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0],
          ]
            .filter(([dx, dy]) => !(elSel.tipo === 'texto' && dy !== 0 && dx === 0))
            .map(([dx, dy]) => (
              <div
                key={dx + ',' + dy}
                data-alca={dx + ',' + dy}
                className={'alca' + (dx && dy ? ' canto' : dx ? ' lado-v' : ' lado-h')}
                style={{ left: `${(dx + 1) * 50}%`, top: `${(dy + 1) * 50}%`, cursor: dx && dy ? (dx === dy ? 'nwse-resize' : 'nesw-resize') : dx ? 'ew-resize' : 'ns-resize' }}
              />
            ))}
          <div className="girar" data-girar="1" title="Girar" />
        </>
      )}
    </div>
  );

  const cx = elsSel.length > 1 ? caixaDe(elsSel) : null;
  const caixaVarios = cx && (
    <>
      {elsSel.map((e) => (
        <div key={e.id} className="selecao de-varios" style={{ left: e.x * zoom, top: e.y * zoom, width: e.w * zoom, height: e.h * zoom, transform: `rotate(${e.rot}deg)` }} />
      ))}
      <div className={'selecao' + (elsSel.every((e) => e.travado) ? ' travado' : '')} style={{ left: cx.x * zoom, top: cx.y * zoom, width: cx.w * zoom, height: cx.h * zoom }}>
        {!elsSel.every((e) => e.travado) && [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dy]) => (
          <div key={dx + ',' + dy} data-escala={dx + ',' + dy} className="alca canto" style={{ left: `${(dx + 1) * 50}%`, top: `${(dy + 1) * 50}%`, cursor: dx === dy ? 'nwse-resize' : 'nesw-resize' }} />
        ))}
      </div>
    </>
  );

  const fantasmaCorte =
    modo === 'cortar' && elSel?.tipo === 'imagem' && elSel.src
      ? (() => {
          const s = elSel.w / elSel.corte.w;
          return (
            <div className="fantasma" style={{ left: elSel.x * zoom, top: elSel.y * zoom, width: elSel.w * zoom, height: elSel.h * zoom, transform: `rotate(${elSel.rot}deg)` }}>
              <img
                src={elSel.src}
                style={{
                  left: -elSel.corte.x * s * zoom,
                  top: -elSel.corte.y * s * zoom,
                  width: elSel.natW * s * zoom,
                  height: elSel.natH * s * zoom,
                  transform: `scale(${elSel.espelharX ? -1 : 1},${elSel.espelharY ? -1 : 1})`,
                }}
              />
            </div>
          );
        })()
      : null;

  const editorTexto =
    editandoTexto &&
    (() => {
      const t = pagina.elementos.find((e) => e.id === editandoTexto) as Texto;
      if (!t) return null;
      return (
        <textarea
          className="editar-texto"
          autoFocus
          value={t.texto}
          onFocus={(e) => e.target.select()}
          onChange={(e) => mudarEl(t.id, { texto: e.target.value } as any, 'texto-' + t.id)}
          onBlur={() => setEditandoTexto(null)}
          onKeyDown={(e) => e.key === 'Escape' && setEditandoTexto(null)}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            left: t.x * zoom,
            top: t.y * zoom,
            width: t.w * zoom,
            minHeight: t.h * zoom,
            transform: `rotate(${t.rot}deg)`,
            font: `${t.italico ? 'italic ' : ''}${t.peso} ${t.tamanho * zoom}px "${t.fonte}"`,
            lineHeight: t.alturaLinha,
            letterSpacing: t.espacamento * zoom + 'px',
            textAlign: t.alinhamento,
            textTransform: t.maiusculas ? 'uppercase' : 'none',
            color: t.cor,
            padding: (t.fundo?.pad || 0) * zoom,
          }}
        />
      );
    })();

  return (
    <div className="editor">
      <header className="barra">
        <button className="btn-ic" onClick={aoSair} title="Voltar ao início">
          <Icone n="voltar" />
        </button>
        <span className="marca-mini"><LogoElfig altura={26} /></span>
        <input className="nome-projeto" value={nomeDaArte(doc)} onChange={(e) => setDoc({ ...doc, nome: e.target.value, nomeManual: true }, 'nome')} />
        <span className="salvo">{salvo ? 'Salvo neste PC' : 'Salvando…'}</span>
        <div className="sep" />
        <button className="btn-ic" onClick={voltarPasso} title="Desfazer (Ctrl+Z)" disabled={!desfazer.current.length}>
          <Icone n="desfazer" />
        </button>
        <button className="btn-ic" onClick={avancarPasso} title="Refazer (Ctrl+Y)" disabled={!refazer.current.length}>
          <Icone n="refazer" />
        </button>
        <div className="zoom">
          <button onClick={() => setZoom((z) => Math.max(0.05, z / 1.2))}>−</button>
          <span onClick={ajustarZoom} title="Ajustar à tela">{Math.round(zoom * 100)}%</span>
          <button onClick={() => setZoom((z) => Math.min(4, z * 1.2))}>+</button>
        </div>
        <span className="dim">
          {doc.largura} × {doc.altura}
        </span>
        <div className="flex1" />
        <button className={'btn tocar' + (tocando ? ' on' : '')} onClick={() => (tocando ? parar() : tocar())} title="Ver a animação desta página">
          <Icone n={tocando ? 'pausa' : 'play'} /> {tocando ? `${segundo.toFixed(1).replace('.', ',')} s` : 'Tocar'}
        </button>
        {faixasDoFormato(doc.largura, doc.altura) && (
          <button className={'btn' + (verGuias ? ' ligado' : '')} title="Mostra o que o aplicativo cobre ou corta neste formato. Não sai no arquivo."
            onClick={() => { localStorage.setItem('elfig-guias', verGuias ? '0' : '1'); setVerGuias(!verGuias); }}>Guias</button>
        )}
        <button className={'btn' + (achados ? ' ligado' : '')} onClick={() => (achados ? setAchados(null) : conferirArte())} title="Procura letra pequena, foto esquecida, texto de exemplo e outros erros">Conferir</button>
        <button className="btn" onClick={salvarComoModelo}>Salvar como modelo</button>
        <div className="menu-baixar">
          <button className="btn laranja" onClick={() => setMenuBaixar(!menuBaixar)}>
            <Icone n="baixar" /> Baixar
          </button>
          {menuBaixar && (
            <div className="menu" onMouseLeave={() => setMenuBaixar(false)}>
              <button onClick={() => baixarArte('png')}>PNG (esta página)</button>
              <button onClick={() => baixarArte('jpg')}>JPG (esta página, mais leve)</button>
              <button onClick={() => baixarArte('png-transp')}>PNG sem fundo da página</button>
              {doc.paginas.length > 1 && <button onClick={() => baixarArte('zip')}>Todas as páginas (ZIP de PNG)</button>}
              {doc.paginas.some(paginaAnimada) && (
                <>
                  {doc.paginas.length > 1 && <button className="forte" onClick={() => baixarVideo('carrossel')}>Carrossel animado (ZIP: um arquivo por card)</button>}
                  <button onClick={() => baixarVideo('pagina')}>Vídeo desta página (MP4)</button>
                  {doc.paginas.length > 1 && <button onClick={() => baixarVideo('unico')}>Todas as páginas num vídeo só (MP4)</button>}
                </>
              )}
              <button onClick={() => baixarArte('pdf')}>PDF (todas as páginas)</button>
              <button onClick={() => baixarArte('pptx')}>Editável para o Canva (.pptx)</button>
              <button onClick={editavelCliente}>Editável para o cliente (abre no navegador)</button>
              <button onClick={() => { setMenuBaixar(false); exportarProjeto(); }}>Projeto para outro PC da equipe (.euforia)</button>
            </div>
          )}
        </div>
      </header>

      <div className="corpo">
        <nav className="trilho">
          {ABAS.map((a) => (
            <button key={a.id} className={aba === a.id && !achados ? 'ativo' : ''} onClick={() => { setAba(a.id); setAchados(null); }}>
              <Icone n={a.ic} />
              <span>{a.nome}</span>
            </button>
          ))}
        </nav>
        <aside className="painel-esq">
          {achados ? (
            <div className="pe">
              <h3>Conferência da arte</h3>
              {!achados.length && <p className="tudo-certo">Tudo certo: letra, fotos, textos e chamada para o canal.</p>}
              {!!achados.length && <p className="dica">Clique para ir direto ao ponto. Vermelho precisa corrigir; amarelo, dê uma olhada.</p>}
              {achados.map((a, i) => (
                <button key={i} className="achado" onClick={() => irNoAchado(a)}><i className={a.grave ? 'grave' : ''} /><span>{doc.paginas.length > 1 && <b>Pág. {a.pi + 1} · </b>}{a.texto}</span></button>
              ))}
              <button className="btn largo" onClick={conferirArte}>Conferir de novo</button>
              <button className="link" onClick={() => setAchados(null)}>Fechar</button>
            </div>
          ) : aba === 'animar' ? (
            <PainelAnimar doc={doc} pagina={pagina} pi={pi} tocar={() => tocar()} colocarVideo={(b, nome, chave) => colocarVideo(b, nome, undefined, chave)}
              mudarDoc={(d) => setDoc(d)}
              mudarPagina={(f, chave = '') => setDoc(comPagina(docRef.current, (p) => ({ ...p, ...f })), chave)}
            />
          ) : <PainelEsquerdo
            aba={aba}
            doc={doc}
            pagina={pagina}
            sel={sel}
            sels={sels}
            setSel={setSel}
            tocarNaCamada={(id: string, somar: boolean) => {
              const g = comGrupo(pagina.elementos, [id]);
              if (!somar) setSels(sels.length > 1 && sels.includes(id) ? [id] : g);
              else setSels(sels.includes(id) ? sels.filter((x) => !g.includes(x)) : [...sels, ...g]);
            }}
            adicionar={adicionar}
            colocarFoto={colocarFoto}
            mudarEl={mudarEl}
            ordem={ordem}
            remover={remover}
            usarModelo={(a: Arte) => {
              const ps = a.paginas.map((p) => ({ ...p, id: novoId('p') }));
              setDoc({ ...docRef.current, largura: a.largura, altura: a.altura, paginas: ps });
              setPi(0);
              setSel(null);
              avisar('Modelo aplicado. Clique 2x na foto para trocar.');
            }}
            aplicarCor={(c: string) => {
              if (elsSel.length > 1) mudarEls(sels, (e) => (e.tipo === 'imagem' ? {} : { cor: c }));
              else if (elSel?.tipo === 'texto') mudarEl(elSel.id, { cor: c } as any);
              else if (elSel?.tipo === 'forma') mudarEl(elSel.id, { cor: c } as any);
              else setDoc(comPagina(docRef.current, (p) => ({ ...p, fundo: { tipo: 'cor', cor: c } })));
            }}
            aplicarFonte={(f: string) => {
              if (elSel?.tipo === 'texto') mudarEl(elSel.id, { fonte: f, peso: FONTES.find((x) => x.nome === f)?.pesos.includes(elSel.peso) ? elSel.peso : FONTES.find((x) => x.nome === f)?.pesos.slice(-1)[0] || 400 } as any);
              else avisar('Selecione um texto para trocar a fonte.');
            }}
            forcar={() => forcar((n) => n + 1)}
          />}
        </aside>

        <main
          className="area"
          ref={areaRef}
          onDragOver={(e) => e.preventDefault()}
          onDrop={aoSoltarArquivo}
          onPointerDown={(e) => {
            if (e.target !== areaRef.current || e.button !== 0) return;
            setEditandoTexto(null);
            setModo('normal');
            if (tocando) return;
            // o laço também começa fora da página
            const pt = pontoDoc(e);
            if (!e.shiftKey) setSel(null);
            arrasto.current = { tipo: 'laco', id: null, x0: pt.x, y0: pt.y, antes: e.shiftKey ? sels : [], moveu: false };
            palcoRef.current!.setPointerCapture(e.pointerId);
          }}
          onWheel={(e) => {
            if (e.ctrlKey) {
              e.preventDefault();
              setZoom((z) => Math.max(0.05, Math.min(4, z * (e.deltaY < 0 ? 1.1 : 0.9))));
            }
          }}
        >
          {modo !== 'normal' && (
            <div className="faixa-modo">
              {modo === 'cortar' && <>Arraste a foto para enquadrar e use as alças para cortar. </>}
              {modo === 'pincel' && (
                <>
                  <button className={pincel.apagar ? 'ativo' : ''} onClick={() => setPincel({ ...pincel, apagar: true })}>Apagar</button>
                  <button className={!pincel.apagar ? 'ativo' : ''} onClick={() => setPincel({ ...pincel, apagar: false })}>Restaurar</button>
                  <Deslizar rotulo="Tamanho" valor={pincel.tamanho} min={8} max={300} aoMudar={(n) => setPincel({ ...pincel, tamanho: n })} />
                </>
              )}
              {modo === 'objeto' && <>Clique no objeto que deve ficar. </>}
              <button className="btn laranja" onClick={() => setModo('normal')}>Pronto</button>
            </div>
          )}
          <div
            className={'palco modo-' + modo}
            ref={palcoRef}
            style={{ width: doc.largura * zoom, height: doc.altura * zoom }}
            onPointerDown={(e) => (tocando ? parar() : aoApertar(e))}
            onPointerMove={aoMover}
            onPointerUp={aoSoltar}
            onPointerLeave={() => setCursorPincel(null)}
            onDoubleClick={aoDuploClique}
          >
            {fantasmaCorte}
            <canvas ref={canvasRef} style={{ width: doc.largura * zoom, height: doc.altura * zoom }} />
            {guias.v.map((x, i) => (
              <div key={'v' + i} className="guia v" style={{ left: x * zoom }} />
            ))}
            {guias.h.map((y, i) => (
              <div key={'h' + i} className="guia h" style={{ top: y * zoom }} />
            ))}
            {verGuias && !tocando && <GuiasFormato W={doc.largura} H={doc.altura} zoom={zoom} />}
            {!tocando && caixa}
            {!tocando && caixaVarios}
            {laco && <div className="laco" style={{ left: laco.x * zoom, top: laco.y * zoom, width: laco.w * zoom, height: laco.h * zoom }} />}
            {editorTexto}
            {modo === 'pincel' && cursorPincel && (
              <div className="cursor-pincel" style={{ left: cursorPincel.x * zoom, top: cursorPincel.y * zoom, width: pincel.tamanho * zoom, height: pincel.tamanho * zoom }} />
            )}
          </div>
          {ocupado && (
            <div className="ocupado">
              <div className="gira" />
              {ocupado}
              {gravando != null && (
                <>
                  <progress value={gravando} max={1} />
                  <button className="btn" onClick={() => (pararGravacao.current = true)}>Cancelar</button>
                </>
              )}
            </div>
          )}
        </main>

        <aside className="painel-dir">
          {elsSel.length > 1 ? (
            <PainelVarios els={elsSel} W={doc.largura} H={doc.altura} mover={deslocar} mudar={(fn, chave) => mudarEls(sels, fn, chave)}
              agrupar={agrupar} desagrupar={desagrupar} duplicar={duplicar} remover={() => remover(sels)} ordem={(o) => ordem(sels, o)} />
          ) : <Propriedades
            doc={doc}
            pagina={pagina}
            el={elSel}
            mudar={mudarSel}
            mudarPagina={(f: any, chave = '') => setDoc(comPagina(docRef.current, (p) => ({ ...p, ...f })), chave)}
            remover={() => sel && remover(sel)}
            duplicar={duplicar}
            ordem={(o: any) => sel && ordem(sel, o)}
            modo={modo}
            setModo={setModo}
            tirarFundo={tirarFundo}
            entrarPincel={entrarPincel}
            trocarFoto={() => sel && trocarFoto(sel)}
            redimensionar={redimensionar}
            editarTexto={() => sel && setEditandoTexto(sel)}
            tocar={() => tocar(true)}
          />}
        </aside>
      </div>

      <footer className="paginas">
        {doc.paginas.map((p, i) => (
          <MiniPagina key={p.id} p={p} w={doc.largura} h={doc.altura} ativa={i === pi} n={i + 1}
            aoClicar={() => { setPi(i); setSel(null); setModo('normal'); }}
            aoTirar={doc.paginas.length > 1 ? () => tirarPagina(i) : undefined}
            aoEsq={i > 0 ? () => moverPagina(i, i - 1) : undefined}
            aoDir={i < doc.paginas.length - 1 ? () => moverPagina(i, i + 1) : undefined}
          />
        ))}
        <button className="add-pagina" onClick={() => addPagina(false)} title="Página em branco">+ Página</button>
        <button className="add-pagina" onClick={() => addPagina(true)} title="Copiar esta página">Duplicar página</button>
      </footer>
    </div>
  );
}

function MiniPagina({ p, w, h, ativa, n, aoClicar, aoTirar, aoEsq, aoDir }: any) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let parou = false;
    const t = setTimeout(async () => {
      await esperarImagens(srcsDaPagina(p));
      const c = ref.current;
      if (!c || parou) return;
      const s = 90 / h;
      c.width = Math.round(w * s);
      c.height = 90;
      const ctx = c.getContext('2d')!;
      ctx.scale(s, s);
      desenharPagina(ctx, p, w, h);
    }, 300);
    return () => { parou = true; clearTimeout(t); };
  }, [p, w, h]);
  return (
    <div className={'mini' + (ativa ? ' ativa' : '')}>
      <canvas ref={ref} onClick={aoClicar} />
      <span className="n">{paginaAnimada(p) ? `${n} ▶ ${duracaoDe(p)} s` : n}</span>
      <div className="acoes">
        {aoEsq && <button onClick={aoEsq} title="Mover para a esquerda">‹</button>}
        {aoDir && <button onClick={aoDir} title="Mover para a direita">›</button>}
        {aoTirar && <button onClick={aoTirar} title="Apagar página">×</button>}
      </div>
    </div>
  );
}

// ======================= painel da esquerda =======================
function PainelEsquerdo(props: any) {
  const { aba, doc, pagina, sel, sels, tocarNaCamada, adicionar, colocarFoto, mudarEl, ordem, remover, usarModelo, aplicarCor, aplicarFonte, forcar } = props;
  const [salvos, setSalvos] = useState<any[]>([]);
  const [fotos, setFotos] = useState<any[]>([]);
  const [marcas, setMarcas] = useState<any[]>([]);
  const [fontesEnviadas, setFontesEnviadas] = useState<string[]>([]);
  const [novaMarca, setNovaMarca] = useState<{ nome: string; cores: string } | null>(null);
  const [buscaEl, setBuscaEl] = useState('');
  const [catEl, setCatEl] = useState('');
  const [corEl, setCorEl] = useState<{ c: string | null; c2: string | null }>({ c: null, c2: null });
  const [banco, setBanco] = useState<{ q: string; pagina: number; itens: ItemBanco[]; total: number; carregando: boolean; erro?: string }>({ q: '', pagina: 0, itens: [], total: 0, carregando: false });
  const buscarFotos = async (q: string, pagina = 1) => {
    if (!q.trim()) return;
    setBanco((b) => ({ ...b, q, carregando: true, erro: undefined }));
    try {
      const r = await buscarNoBanco('foto', q.trim(), pagina, { orientacao: W > H * 1.2 ? 'horizontal' : H > W * 1.2 ? 'vertical' : 'all' });
      setBanco((b) => ({ q, pagina, total: r.total, itens: pagina === 1 ? r.itens : [...b.itens, ...r.itens], carregando: false }));
    } catch (e: any) {
      setBanco((b) => ({ ...b, carregando: false, erro: 'Não consegui buscar: ' + e.message }));
    }
  };
  const usarDoBanco = async (it: ItemBanco) => {
    try {
      avisar('Baixando a foto em alta…');
      const blob = await semTrocar(baixarDoBanco(it.grande));
      await colocarFoto(blob, sel && pagina.elementos.find((e: any) => e.id === sel && e.tipo === 'imagem' && !e.vetor) ? sel : undefined);
      recarregar();
    } catch (e: any) {
      avisar(e.message, 5000);
    }
  };

  // blocos prontos com as cores escolhidas e o texto na cor que se lê neste fundo
  const fundoPag = pagina.fundo.tipo === 'cor' ? pagina.fundo.cor : pagina.fundo.de;
  const blocos = useMemo(() => {
    const c = { cor: corLisa(corEl.c || COR.laranja), texto: textoPara(fundoPag), fundo: fundoPag };
    return BLOCOS.map((b) => ({ id: b.id, nome: b.nome, montar: () => b.montar(c), criar: () => ({ largura: 1080, altura: 1350, paginas: [{ id: b.id, fundo: { tipo: 'cor', cor: fundoPag }, elementos: b.montar(c) }] }) }));
  }, [corEl.c, fundoPag]);

  const recarregar = async () => {
    setSalvos((await todos('modelos')).map((x) => ({ ...x.valor, _chave: x.chave })));
    setFotos((await todos('arquivos')).filter((x) => x.chave.startsWith('foto:')).sort((a, b) => b.valor.t - a.valor.t).slice(0, 60));
    setMarcas((await todos('marcas')).map((x) => ({ ...x.valor, _chave: x.chave })));
    setFontesEnviadas((await todos('fontes')).map((x) => x.chave));
  };
  useEffect(() => {
    recarregar();
  }, [aba]);

  const W = doc.largura, H = doc.altura;
  const base = Math.min(W, H);

  if (aba === 'modelos') {
    const prop = W / H;
    const prontos = MODELOS.filter((m) => {
      const f = FORMATOS.find((x) => x.id === m.formato)!;
      return f.w === W && f.h === H;
    });
    const outros = MODELOS.filter((m) => !prontos.includes(m));
    return (
      <div className="pe">
        <h3>Modelos da Euforia · {nomeFormato(W, H)}</h3>
        <div className="grade-modelos">
          {prontos.map((m) => (
            <MiniModelo key={m.id} m={m} aoUsar={() => usarModelo(m.criar())} />
          ))}
        </div>
        {!!outros.length && (
          <>
            <h3>Outros formatos</h3>
            <p className="dica">Usar um destes muda o tamanho da arte.</p>
            <div className="grade-modelos">
              {outros.map((m) => (
                <MiniModelo key={m.id} m={m} aoUsar={() => usarModelo(m.criar())} />
              ))}
            </div>
          </>
        )}
        <h3>Salvos pela equipe</h3>
        {!salvos.length && <p className="dica">Monte uma arte e clique em "Salvar como modelo" (ex.: a thumb de cada cliente).</p>}
        <div className="grade-modelos">
          {salvos.map((m) => (
            <div key={m._chave} className="modelo" onClick={() => usarModelo(deModeloSalvo(m))}>
              <img src={m.capa} />
              <span>{m.nome}</span>
              <button
                className="x"
                onClick={async (e) => {
                  e.stopPropagation();
                  if (confirm('Apagar o modelo "' + m.nome + '"?')) {
                    await apagar('modelos', m._chave);
                    recarregar();
                  }
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (aba === 'texto') {
    const t = (o: any) => adicionar(novoTexto({ x: W * 0.08, y: H * 0.3, w: W * 0.84, ...o }));
    return (
      <div className="pe">
        <button className="txt-preset t1" onClick={() => t({ texto: 'TÍTULO', fonte: 'Archivo Black', peso: 400, tamanho: Math.round(base / 7), maiusculas: true })}>Adicionar título</button>
        <button className="txt-preset t2" onClick={() => t({ texto: 'Subtítulo', fonte: 'Archivo', peso: 700, tamanho: Math.round(base / 14) })}>Adicionar subtítulo</button>
        <button className="txt-preset t3" onClick={() => t({ texto: 'Texto do corpo, curto e direto.', fonte: 'Inter', peso: 500, tamanho: Math.max(44, Math.round(base / 24)), alturaLinha: 1.3 })}>Adicionar texto</button>
        <h3>Combinações</h3>
        <button className="combo c1" onClick={() => t({ texto: 'FRASE COM TARJA', fonte: 'Archivo', peso: 900, tamanho: Math.round(base / 10), maiusculas: true, cor: COR.preto, fundo: { cor: COR.laranja, pad: base / 50, raio: base / 90 } })}>
          <span>FRASE COM TARJA</span>
        </button>
        <button className="combo c2" onClick={() => t({ texto: 'LEGENDA DE VÍDEO', fonte: 'Montserrat', peso: 900, tamanho: Math.round(base / 11), maiusculas: true, cor: '#FFFFFF', alinhamento: 'center', contorno: { cor: '#000000', largura: base / 110 } })}>
          <span>LEGENDA DE VÍDEO</span>
        </button>
        <button className="combo c3" onClick={() => t({ texto: 'PALAVRA EM DESTAQUE', fonte: 'Archivo Black', peso: 400, tamanho: Math.round(base / 9), maiusculas: true, cor: COR.offwhite, destaque: { palavras: 'destaque', cor: COR.laranja }, sombra: { cor: 'rgba(0,0,0,0.6)', blur: 24, x: 0, y: 6 } })}>
          <span>
            PALAVRA EM <b>DESTAQUE</b>
          </span>
        </button>
        <button className="combo c4" onClick={() => t({ texto: 'Frase elegante', fonte: 'Playfair Display', peso: 700, italico: true, tamanho: Math.round(base / 11), cor: COR.brasa })}>
          <span>Frase elegante</span>
        </button>
        <button className="combo c5" onClick={() => t({ texto: 'escrita à mão', fonte: 'Caveat', peso: 700, tamanho: Math.round(base / 9), cor: COR.laranja })}>
          <span>escrita à mão</span>
        </button>
      </div>
    );
  }

  if (aba === 'fotos') {
    return (
      <div className="pe">
        <button
          className="btn laranja largo"
          onClick={async () => {
            for (const f of await escolherArquivos('image/*')) await colocarFoto(f, sel && pagina.elementos.find((e: any) => e.id === sel && e.tipo === 'imagem' && !e.src) ? sel : undefined);
            recarregar();
          }}
        >
          Enviar fotos
        </button>
        <p className="dica">Também dá para arrastar a foto para a arte ou colar (Ctrl+V). Solte em cima de uma foto para trocar.</p>
        <button className="btn largo" onClick={() => adicionar(novaImagem('', 600, 600, { x: (W - 600) / 2, y: (H - 600) / 2, nome: 'Espaço para foto' }))}>
          + Espaço para foto
        </button>
        <h3>Banco de fotos grátis</h3>
        <form className="busca-banco" onSubmit={(e) => { e.preventDefault(); buscarFotos(banco.q); }}>
          <input placeholder="Ex.: escritório, médico, dinheiro" value={banco.q} onChange={(e) => setBanco({ ...banco, q: e.target.value })} />
          <button className="btn">Buscar</button>
        </form>
        {banco.erro && <p className="dica erro">{banco.erro}</p>}
        {banco.itens.length > 0 && (
          <>
            <div className="grade-banco">
              {banco.itens.map((it) => (
                <img key={it.id} src={it.mini} loading="lazy" title={it.tags + ' · por ' + it.autor} onClick={() => usarDoBanco(it)} />
              ))}
            </div>
            {banco.itens.length < Math.min(banco.total, 300) && (
              <button className="btn largo" disabled={banco.carregando} onClick={() => buscarFotos(banco.q, banco.pagina + 1)}>{banco.carregando ? 'Buscando…' : 'Ver mais'}</button>
            )}
            <p className="dica">Fotos do Pixabay, de uso livre (inclusive comercial). Clique para pôr na arte; com uma foto selecionada, troca ela.</p>
          </>
        )}
        {banco.carregando && !banco.itens.length && <p className="dica">Buscando…</p>}
        <h3>Enviadas neste PC</h3>
        <div className="grade-fotos">
          {fotos.map((f) => (
            <div key={f.chave} className="foto">
              <img
                src={f.valor.src}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/foto', f.valor.src)}
                onClick={async () => colocarFoto(await (await fetch(f.valor.src)).blob(), sel && pagina.elementos.find((e: any) => e.id === sel && e.tipo === 'imagem') ? sel : undefined)}
                title="Clique para usar (troca a foto selecionada)"
              />
              <button
                className="x"
                onClick={async () => {
                  await apagar('arquivos', f.chave);
                  recarregar();
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (aba === 'elementos') {
    const semAcento = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const termo = semAcento(buscaEl.trim());
    const lista = ELEMENTOS.filter((e) => (!catEl || e.cat === catEl) && (!termo || semAcento(e.nome + ' ' + e.cat).includes(termo)));
    const por = (cat: string) => lista.filter((e) => e.cat === cat);
    const blocosNaTela = blocos.filter((b) => !termo || semAcento(b.nome).includes(termo));
    const pôr = (e: (typeof ELEMENTOS)[number]) => {
      const c = corEl.c || e.c, c2 = corEl.c2 || e.c2;
      // fundos, luzes e sombras entram cobrindo a página; o resto entra no meio
      const k = e.cheio ? 1 : (base * 0.38) / Math.max(e.w, e.h);
      const im = novaImagem(svgParaSrc(svgDoElemento(e, c, c2)), e.w * 2, e.h * 2, { w: e.cheio ? W + 4 : e.w * k, h: e.cheio ? H + 4 : e.h * k, nome: e.nome, vetor: { id: e.id, c, c2 } });
      if (e.cheio === 'cobrir') encaixarCobrir(im, W + 4, H + 4);
      im.x = (W - im.w) / 2;
      im.y = (H - im.h) / 2;
      adicionar(im);
    };
    return (
      <div className="pe">
        <input className="campo-busca" placeholder="Buscar elemento (seta, selo, balão…)" value={buscaEl} onChange={(e) => setBuscaEl(e.target.value)} />
        <div className="chips">
          <button className={!catEl ? 'ativo' : ''} onClick={() => setCatEl('')}>Todos</button>
          <button className={catEl === 'blocos' ? 'ativo' : ''} onClick={() => setCatEl('blocos')}>Blocos prontos</button>
          {CATEGORIAS.map((c) => <button key={c} className={catEl === c ? 'ativo' : ''} onClick={() => setCatEl(c)}>{c}</button>)}
        </div>
        <CoresElemento
          c={corEl.c || COR.laranja}
          c2={corEl.c2 || '#FFFFFF'}
          aoMudar={(v, quais) => setCorEl({ c: quais === 'c2' ? corEl.c : v.c, c2: quais === 'c' ? corEl.c2 : v.c2 })}
        />
        {(corEl.c || corEl.c2) && <button className="btn largo" onClick={() => setCorEl({ c: null, c2: null })}>Voltar às cores originais</button>}
        {(!catEl || catEl === 'blocos') && blocosNaTela.length > 0 && (
          <>
            <h3>Blocos prontos</h3>
            <p className="dica">Entram montados, com o texto pronto para trocar.</p>
            <div className="grade-modelos">
              {blocosNaTela.map((b) => (
                <MiniModelo key={b.id} m={b} aoUsar={() => { const grupo = novoId('g'); adicionar(encaixarBloco(b.montar(), W, H).map((e) => ({ ...e, grupo }))); }} />
              ))}
            </div>
          </>
        )}
        {CATEGORIAS.filter((c) => por(c).length).map((cat) => (
          <div key={cat}>
            <h3>{cat}</h3>
            <div className="grade-el">
              {por(cat).map((e) => (
                <button key={e.id} title={e.nome} onClick={() => pôr(e)}>
                  <img loading="lazy" src={miniatura(e, corEl.c || e.c, corEl.c2 || e.c2)} alt={e.nome} />
                </button>
              ))}
            </div>
          </div>
        ))}
        {!lista.length && !blocosNaTela.length && <p className="dica">Nenhum elemento com esse nome.</p>}
        <p className="dica">Clique para pôr na arte. Depois, no painel da direita, dá para trocar as cores sem perder qualidade.</p>
      </div>
    );
  }

  if (aba === 'formas') {
    const f = (forma: any, o: any = {}) => adicionar(novaForma(forma, { x: W / 2 - base / 6, y: H / 2 - base / 6, w: base / 3, h: forma === 'linha' || forma === 'seta' ? base / 40 : base / 3, ...o }));
    return (
      <div className="pe">
        <div className="grade-formas">
          <button onClick={() => f('retangulo')}><svg viewBox="0 0 40 40"><rect x="4" y="8" width="32" height="24" fill="currentColor" /></svg></button>
          <button onClick={() => f('retangulo', { raio: base / 30 })}><svg viewBox="0 0 40 40"><rect x="4" y="8" width="32" height="24" rx="6" fill="currentColor" /></svg></button>
          <button onClick={() => f('circulo')}><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="15" fill="currentColor" /></svg></button>
          <button onClick={() => f('triangulo')}><svg viewBox="0 0 40 40"><path d="M20 5L36 34H4z" fill="currentColor" /></svg></button>
          <button onClick={() => f('estrela')}><svg viewBox="0 0 40 40"><path d="M20 3l5 11 12 1-9 8 3 12-11-7-11 7 3-12-9-8 12-1z" fill="currentColor" /></svg></button>
          <button onClick={() => f('linha', { w: base / 2 })}><svg viewBox="0 0 40 40"><rect x="3" y="18" width="34" height="4" rx="2" fill="currentColor" /></svg></button>
          <button onClick={() => f('seta', { w: base / 2.5, h: base / 14 })}><svg viewBox="0 0 40 40"><path d="M3 17h22v-7l12 10-12 10v-7H3z" fill="currentColor" /></svg></button>
          <button onClick={() => f('retangulo', { x: 0, y: H * 0.55, w: W, h: H * 0.45, cor: 'rgba(5,5,5,0)', cor2: 'rgba(5,5,5,0.9)', nome: 'Degradê' })} title="Degradê escuro embaixo">
            <svg viewBox="0 0 40 40"><defs><linearGradient id="dg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" /></linearGradient></defs><rect x="4" y="4" width="32" height="32" fill="url(#dg)" /></svg>
          </button>
        </div>
      </div>
    );
  }

  if (aba === 'marca') {
    return (
      <div className="pe">
        <h3>Grupo Euforia</h3>
        <div className="cores-marca">
          {[COR.preto, COR.offwhite, COR.laranja, COR.brasa, '#FFFFFF'].map((c) => (
            <button key={c} style={{ background: c }} onClick={() => aplicarCor(c)} title={c} />
          ))}
        </div>
        <p className="dica">Clique na cor: pinta o texto/forma selecionado, ou o fundo da página.</p>
        <h3>Cores dos clientes</h3>
        {marcas.map((m) => (
          <div key={m._chave} className="marca-cliente">
            <div className="topo">
              <b>{m.nome}</b>
              <button
                className="x"
                onClick={async () => {
                  if (confirm('Apagar as cores de ' + m.nome + '?')) {
                    await apagar('marcas', m._chave);
                    await recarregarCoresMarca();
                    recarregar();
                  }
                }}
              >
                ×
              </button>
            </div>
            <div className="cores-marca">
              {m.cores.map((c: string, i: number) => (
                <button key={c + i} style={{ background: c }} onClick={() => aplicarCor(c)} title={c} />
              ))}
            </div>
            {m.fonte && (
              <button className="link" onClick={() => aplicarFonte(m.fonte)}>
                Fonte: {m.fonte}
              </button>
            )}
          </div>
        ))}
        {novaMarca ? (
          <div className="nova-marca">
            <input placeholder="Nome do cliente" value={novaMarca.nome} onChange={(e) => setNovaMarca({ ...novaMarca, nome: e.target.value })} />
            <input placeholder="Cores: #123456, #abcdef…" value={novaMarca.cores} onChange={(e) => setNovaMarca({ ...novaMarca, cores: e.target.value })} />
            <button
              className="btn laranja"
              onClick={async () => {
                const cores = (novaMarca.cores.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) || []).map((c) => c.toUpperCase());
                if (!novaMarca.nome || !cores.length) return avisar('Ponha o nome e pelo menos uma cor (#RRGGBB).');
                await guardar('marcas', novoId('c'), { nome: novaMarca.nome, cores });
                await recarregarCoresMarca();
                setNovaMarca(null);
                recarregar();
              }}
            >
              Salvar
            </button>
          </div>
        ) : (
          <button className="btn largo" onClick={() => setNovaMarca({ nome: '', cores: '' })}>+ Cores de um cliente</button>
        )}
        <h3>Fontes</h3>
        <button
          className="btn largo"
          onClick={async () => {
            for (const f of await escolherArquivos('.ttf,.otf,.woff,.woff2')) {
              try {
                const n = await adicionarFonte(f);
                avisar('Fonte "' + n + '" adicionada.');
              } catch {
                avisar('Esse arquivo de fonte não abriu.');
              }
            }
            recarregar();
            forcar();
          }}
        >
          Enviar fonte do cliente (.ttf / .otf)
        </button>
        {fontesEnviadas.map((f) => (
          <button key={f} className="fonte-item" style={{ fontFamily: `"${f}"` }} onClick={() => aplicarFonte(f)}>
            {f}
          </button>
        ))}
      </div>
    );
  }

  // camadas
  const els = [...pagina.elementos].reverse();
  return (
    <div className="pe">
      <h3>Camadas (de cima para baixo)</h3>
      {!els.length && <p className="dica">A página está vazia.</p>}
      {els.map((e: Elemento) => (
        <div key={e.id} className={'camada' + (sels.includes(e.id) ? ' ativa' : '') + (e.grupo ? ' de-grupo' : '')} onClick={(ev) => tocarNaCamada(e.id, ev.shiftKey || ev.ctrlKey || ev.metaKey)}>
          <span className="tipo">{e.tipo === 'texto' ? 'T' : e.tipo === 'imagem' ? '▣' : '◆'}</span>
          <span className="nome">{e.nome || (e.tipo === 'texto' ? (e as Texto).texto.slice(0, 26) : e.tipo === 'imagem' ? 'Foto' : 'Forma')}</span>
          <button title="Subir" onClick={(ev) => { ev.stopPropagation(); ordem(e.id, 'subir'); }}><Icone n="cima" /></button>
          <button title="Descer" onClick={(ev) => { ev.stopPropagation(); ordem(e.id, 'descer'); }}><Icone n="baixo" /></button>
          <button title={e.oculto ? 'Mostrar' : 'Esconder'} className={e.oculto ? 'off' : ''} onClick={(ev) => { ev.stopPropagation(); mudarEl(e.id, { oculto: !e.oculto }); }}><Icone n="olho" /></button>
          <button title={e.travado ? 'Destravar' : 'Travar'} className={e.travado ? 'on' : 'off'} onClick={(ev) => { ev.stopPropagation(); mudarEl(e.id, { travado: !e.travado }); }}><Icone n="cadeado" /></button>
        </div>
      ))}
    </div>
  );
}

function MiniModelo({ m, aoUsar }: { m: any; aoUsar: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const a = useMemo(() => m.criar(), [m]) as Arte;
  // modelo animado toca quando o mouse passa por cima (na capa parada, mostra o primeiro card que se mexe)
  const animado = a.paginas.find((p, i) => paginaAnimada(p) && (i > 0 || a.paginas.length === 1)) || a.paginas.find(paginaAnimada);
  const draw = (t: number | null) => {
    const c = ref.current;
    if (!c) return;
    const s = 150 / Math.max(a.largura, a.altura);
    c.width = Math.round(a.largura * s);
    c.height = Math.round(a.altura * s);
    const ctx = c.getContext('2d')!;
    ctx.scale(s, s);
    if (t != null && animado) desenharPaginaEm(ctx, animado, a.largura, a.altura, t % duracaoDe(animado), null, true);
    else desenharPagina(ctx, a.paginas[0], a.largura, a.altura, { rascunho: true });
  };
  useEffect(() => {
    Promise.all([carregarFontesDe(a.paginas), esperarImagens(a.paginas.flatMap(srcsDaPagina))]).then(() => draw(null));
    draw(null);
  }, [a]);
  const quadro = useRef(0);
  const sair = () => {
    cancelAnimationFrame(quadro.current);
    draw(null);
  };
  useEffect(() => () => cancelAnimationFrame(quadro.current), []);
  const entrar = () => {
    if (!animado) return;
    const t0 = performance.now();
    const roda = () => {
      draw((performance.now() - t0) / 1000);
      quadro.current = requestAnimationFrame(roda);
    };
    roda();
  };
  return (
    <div className="modelo" onClick={aoUsar} onMouseEnter={entrar} onMouseLeave={sair} title={m.nome}>
      <canvas ref={ref} />
      {animado && <i className="selo-anim">▶</i>}
      <span>
        {m.nome}
        {a.paginas.length > 1 ? ` · ${a.paginas.length} págs` : ''}
      </span>
    </div>
  );
}

// ======================= propriedades (direita) =======================
// o mesmo elemento do banco com outras cores (o resto da página fica como está)
function recolorido(e: any, cores: { c: string; c2: string }) {
  const def = e.vetor && ELEMENTOS.find((x) => x.id === e.vetor.id);
  if (!def || e.travado) return e;
  const { c, c2 } = cores;
  return { ...e, src: svgParaSrc(svgDoElemento(def, c, c2)), vetor: { id: def.id, c, c2 } };
}

function Propriedades(props: any) {
  const { doc, pagina, el, mudar, mudarPagina, remover, duplicar, ordem, modo, setModo, tirarFundo, entrarPincel, trocarFoto, redimensionar, editarTexto, tocar } = props;
  const [fontesEnviadas, setFontesEnviadas] = useState<string[]>([]);
  useEffect(() => {
    todos('fontes').then((f) => setFontesEnviadas(f.map((x) => x.chave)));
  }, [el?.id]);

  if (!el) {
    const f = pagina.fundo;
    return (
      <div className="pd">
        <h3>Página</h3>
        <div className="linha">
          <label>Fundo</label>
          <select
            value={f.tipo}
            onChange={(e) =>
              mudarPagina({ fundo: e.target.value === 'cor' ? { tipo: 'cor', cor: f.tipo === 'cor' ? f.cor : f.de } : { tipo: 'gradiente', de: f.tipo === 'cor' ? f.cor : COR.preto, para: COR.brasa, angulo: 180 } })
            }
          >
            <option value="cor">Cor</option>
            <option value="gradiente">Degradê</option>
          </select>
        </div>
        {f.tipo === 'cor' ? (
          <div className="linha">
            <Cor valor={f.cor} aoMudar={(c) => mudarPagina({ fundo: { tipo: 'cor', cor: c } }, 'fundo')} />
          </div>
        ) : (
          <>
            <div className="linha">
              <Cor rotulo="De" valor={f.de} aoMudar={(c) => mudarPagina({ fundo: { ...f, de: c } }, 'fundo')} />
              <Cor rotulo="Para" valor={f.para} aoMudar={(c) => mudarPagina({ fundo: { ...f, para: c } }, 'fundo')} />
            </div>
            <Deslizar rotulo="Ângulo" valor={f.angulo} min={0} max={360} sufixo="°" aoMudar={(n) => mudarPagina({ fundo: { ...f, angulo: n } }, 'fundo-a')} />
          </>
        )}
        <h3>Tamanho da arte</h3>
        <p className="dica">
          Agora: {doc.largura} × {doc.altura}. Trocar o formato ajusta tudo para caber.
        </p>
        <div className="formatos-mini">
          {FORMATOS.map((x) => (
            <button key={x.id} disabled={x.w === doc.largura && x.h === doc.altura} onClick={() => redimensionar(x.w, x.h)}>
              {x.nome}
              <i>
                {x.w}×{x.h}
              </i>
            </button>
          ))}
        </div>
        <h3>Atalhos</h3>
        <ul className="atalhos">
          <li><b>2 cliques</b> no texto: escrever · na foto: cortar</li>
          <li><b>Ctrl+Z / Ctrl+Y</b> desfazer / refazer</li>
          <li><b>Ctrl+D</b> duplicar · <b>Delete</b> apagar</li>
          <li><b>Shift + clique</b> ou <b>puxar no vazio</b>: selecionar várias · <b>Ctrl+A</b> todas</li>
          <li><b>Ctrl+G</b> agrupar · <b>Ctrl+Shift+G</b> desagrupar</li>
          <li><b>Ctrl+C / X / V</b> peças, foto ou texto, também entre páginas</li>
          <li><b>Ctrl+] / Ctrl+[</b> subir / descer camada</li>
          <li><b>Setas</b> mover (Shift = 10 px) · <b>Alt</b> sem ímã</li>
          <li><b>Ctrl + rodinha</b> zoom</li>
        </ul>
      </div>
    );
  }

  const alinhar = (onde: string) => {
    const p: any = {};
    if (onde === 'esq') p.x = 0;
    if (onde === 'cx') p.x = (doc.largura - el.w) / 2;
    if (onde === 'dir') p.x = doc.largura - el.w;
    if (onde === 'topo') p.y = 0;
    if (onde === 'cy') p.y = (doc.altura - el.h) / 2;
    if (onde === 'base') p.y = doc.altura - el.h;
    mudar(p);
  };

  const comum = (
    <>
      <AnimacaoEl key={el.id} el={el} durPagina={duracaoDe(pagina)} mudar={mudar} tocar={tocar} />
      <div className="acoes-el">
        <button onClick={duplicar} title="Duplicar (Ctrl+D)"><Icone n="copiar" /></button>
        <button onClick={() => ordem('frente')} title="Trazer para a frente"><Icone n="cima" /></button>
        <button onClick={() => ordem('tras')} title="Mandar para trás"><Icone n="baixo" /></button>
        <button onClick={() => mudar({ travado: !el.travado })} className={el.travado ? 'on' : ''} title="Travar"><Icone n="cadeado" /></button>
        <button onClick={remover} title="Apagar (Delete)" className="perigo"><Icone n="lixo" /></button>
      </div>
      <h3>Posição</h3>
      <div className="alinhar">
        {[['esq', '⇤'], ['cx', '↔'], ['dir', '⇥'], ['topo', '⤒'], ['cy', '↕'], ['base', '⤓']].map(([k, s]) => (
          <button key={k} onClick={() => alinhar(k)} title={{ esq: 'Esquerda', cx: 'Centro', dir: 'Direita', topo: 'Topo', cy: 'Meio', base: 'Base' }[k]}>{s}</button>
        ))}
      </div>
      <div className="linha grade2">
        <label>X <Num valor={el.x} aoMudar={(n) => mudar({ x: n })} /></label>
        <label>Y <Num valor={el.y} aoMudar={(n) => mudar({ y: n })} /></label>
        <label>L <Num valor={el.w} min={5} aoMudar={(n) => mudar(el.tipo === 'imagem' ? ajustarCaixaImagem(el, n, el.h) : { w: n })} /></label>
        {el.tipo !== 'texto' && <label>A <Num valor={el.h} min={5} aoMudar={(n) => mudar(el.tipo === 'imagem' ? ajustarCaixaImagem(el, el.w, n) : { h: n })} /></label>}
        <label>Giro <Num valor={el.rot} sufixo="°" aoMudar={(n) => mudar({ rot: n })} /></label>
      </div>
      <Deslizar rotulo="Transparência" valor={Math.round(el.opacidade * 100)} min={0} max={100} sufixo="%" aoMudar={(n) => mudar({ opacidade: n / 100 }, 'op')} />
    </>
  );

  const sombraUI = (s: any, chave: string) => (
    <>
      <Alternar ligado={!!s} rotulo="Sombra" aoMudar={(b) => mudar({ sombra: b ? { cor: 'rgba(0,0,0,0.55)', blur: 30, x: 0, y: 10 } : null })} />
      {s && (
        <>
          <div className="linha">
            <Cor valor={s.cor} aoMudar={(c) => mudar({ sombra: { ...s, cor: c } }, chave)} />
          </div>
          <Deslizar rotulo="Desfoque" valor={s.blur} min={0} max={120} aoMudar={(n) => mudar({ sombra: { ...s, blur: n } }, chave)} />
          <Deslizar rotulo="Distância" valor={s.y} min={-60} max={60} aoMudar={(n) => mudar({ sombra: { ...s, y: n } }, chave)} />
        </>
      )}
    </>
  );

  if (el.tipo === 'texto') {
    const t = el as Texto;
    const fonte = FONTES.find((f) => f.nome === t.fonte);
    const pesos = fonte ? fonte.pesos : [400, 700];
    return (
      <div className="pd">
        <h3>Texto</h3>
        <textarea className="txt" value={t.texto} onChange={(e) => mudar({ texto: e.target.value }, 'txt')} rows={3} />
        <button className="link" onClick={editarTexto}>Escrever direto na arte (Enter)</button>
        <div className="linha">
          <select value={t.fonte} onChange={(e) => {
            const f = FONTES.find((x) => x.nome === e.target.value);
            mudar({ fonte: e.target.value, peso: f ? (f.pesos.includes(t.peso) ? t.peso : f.pesos[f.pesos.length - 1]) : 400 });
          }} style={{ fontFamily: `"${t.fonte}"` }}>
            {fontesEnviadas.length > 0 && (
              <optgroup label="Enviadas">
                {fontesEnviadas.map((f) => <option key={f} value={f}>{f}</option>)}
              </optgroup>
            )}
            {['Euforia', 'Impacto', 'Moderna', 'Elegante', 'Escrita'].map((g) => (
              <optgroup key={g} label={g}>
                {FONTES.filter((f) => f.tipo === g).map((f) => <option key={f.nome} value={f.nome}>{f.nome}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="linha">
          <select value={t.peso} onChange={(e) => mudar({ peso: Number(e.target.value) })}>
            {pesos.map((p) => <option key={p} value={p}>{({ 400: 'Normal', 500: 'Médio', 600: 'Semi', 700: 'Negrito', 800: 'Extra', 900: 'Black' } as any)[p] || p}</option>)}
          </select>
          <label>Tam. <Num valor={t.tamanho} min={6} aoMudar={(n) => mudar({ tamanho: n })} /></label>
          <Cor valor={t.cor} aoMudar={(c) => mudar({ cor: c }, 'cor')} />
        </div>
        <div className="linha botoes">
          {(['left', 'center', 'right'] as const).map((a) => (
            <button key={a} className={t.alinhamento === a ? 'ativo' : ''} onClick={() => mudar({ alinhamento: a })}>
              {a === 'left' ? 'Esq.' : a === 'center' ? 'Centro' : 'Dir.'}
            </button>
          ))}
          <button className={t.maiusculas ? 'ativo' : ''} onClick={() => mudar({ maiusculas: !t.maiusculas })} title="CAIXA ALTA">AA</button>
          <button className={t.italico ? 'ativo' : ''} onClick={() => mudar({ italico: !t.italico })}><i>I</i></button>
        </div>
        <Deslizar rotulo="Entre linhas" valor={t.alturaLinha} min={0.7} max={2.2} passo={0.05} aoMudar={(n) => mudar({ alturaLinha: n }, 'lh')} />
        <Deslizar rotulo="Entre letras" valor={t.espacamento} min={-10} max={40} aoMudar={(n) => mudar({ espacamento: n }, 'ls')} />
        <Alternar ligado={!!t.caixa} rotulo="Diminuir a letra para caber" aoMudar={(b) => mudar({ caixa: b ? { tamMax: t.tamanho, hMax: t.h } : null })} />
        <h3>Efeitos</h3>
        <Alternar ligado={!!t.destaque} rotulo="Palavras em destaque" aoMudar={(b) => mudar({ destaque: b ? { palavras: t.texto.split(/\s+/).slice(-1)[0] || '', cor: COR.laranja } : null })} />
        {t.destaque && (
          <div className="linha">
            <input className="campo" value={t.destaque.palavras} placeholder="palavras separadas por espaço" onChange={(e) => mudar({ destaque: { ...t.destaque, palavras: e.target.value } }, 'dq')} />
            <Cor valor={t.destaque.cor} aoMudar={(c) => mudar({ destaque: { ...t.destaque, cor: c } }, 'dqc')} />
          </div>
        )}
        <Alternar ligado={!!t.fundo} rotulo="Tarja atrás do texto" aoMudar={(b) => mudar({ fundo: b ? { cor: COR.laranja, pad: Math.round(t.tamanho * 0.18), raio: Math.round(t.tamanho * 0.1) } : null })} />
        {t.fundo && (
          <>
            <div className="linha">
              <Cor valor={t.fundo.cor} aoMudar={(c) => mudar({ fundo: { ...t.fundo, cor: c } }, 'fc')} />
            </div>
            <Deslizar rotulo="Folga" valor={t.fundo.pad} min={0} max={Math.max(80, t.tamanho)} aoMudar={(n) => mudar({ fundo: { ...t.fundo, pad: n } }, 'fp')} />
            <Deslizar rotulo="Canto" valor={t.fundo.raio} min={0} max={Math.max(60, t.tamanho / 2)} aoMudar={(n) => mudar({ fundo: { ...t.fundo, raio: n } }, 'fr')} />
          </>
        )}
        <Alternar ligado={!!t.contorno} rotulo="Contorno" aoMudar={(b) => mudar({ contorno: b ? { cor: '#000000', largura: Math.max(2, Math.round(t.tamanho / 14)) } : null })} />
        {t.contorno && (
          <>
            <div className="linha">
              <Cor valor={t.contorno.cor} aoMudar={(c) => mudar({ contorno: { ...t.contorno, cor: c } }, 'cc')} />
            </div>
            <Deslizar rotulo="Grossura" valor={t.contorno.largura} min={1} max={Math.max(20, t.tamanho / 5)} aoMudar={(n) => mudar({ contorno: { ...t.contorno, largura: n } }, 'cl')} />
          </>
        )}
        {sombraUI(t.sombra, 'ts')}
        {comum}
      </div>
    );
  }

  if (el.tipo === 'imagem') {
    const im = el as Imagem;
    const f = im.filtros;
    return (
      <div className="pd">
        {im.vetor && (() => {
          const def = ELEMENTOS.find((x) => x.id === im.vetor!.id);
          if (!def) return null;
          const recolor = (v: { c: string; c2: string }) => mudar({ src: svgParaSrc(svgDoElemento(def, v.c, v.c2)), vetor: { ...im.vetor!, ...v } }, 'corvetor');
          return (
            <>
              <h3>Elemento · {def.nome}</h3>
              <CoresElemento c={im.vetor!.c} c2={im.vetor!.c2} temPrincipal={def.svg.includes('{c}')} temApoio={def.svg.includes('{c2}')} aoMudar={recolor} />
              <div className="cores-marca">
                {[COR.laranja, COR.preto, COR.offwhite, '#FFFFFF', '#FAC800', COR.brasa].map((c) => (
                  <button key={c} style={{ background: c }} onClick={() => recolor({ c, c2: im.vetor!.c2 })} title={c} />
                ))}
              </div>
              <button className="btn largo" onClick={() => recolor({ c: def.c, c2: def.c2 })}>Voltar às cores originais</button>
              {pagina.elementos.filter((e: any) => e.vetor).length > 1 && (
                <button className="btn largo" onClick={() => mudarPagina({ elementos: pagina.elementos.map((e: any) => recolorido(e, im.vetor!)) })}>
                  Usar estas cores na página toda
                </button>
              )}
            </>
          );
        })()}
        {im.video && <VideoEl key={im.id} im={im} mudar={mudar} mudarTrecho={(n) => mudarPagina({ dur: Math.max(DUR_MIN, n), elementos: pagina.elementos.map((e: any) => (e.id === im.id ? { ...e, video: { ...e.video, dur: n } } : e)) }, 'vd-d')} />}
        {!im.vetor && !im.video && <h3>Foto</h3>}
        {!im.vetor && <button className="btn largo" onClick={trocarFoto}>{im.video ? 'Trocar por foto' : im.src ? 'Trocar foto' : 'Escolher foto'}</button>}
        {im.src && !im.vetor && (
          <>
            <div className="linha botoes">
              <button className={modo === 'cortar' ? 'ativo' : ''} onClick={() => setModo(modo === 'cortar' ? 'normal' : 'cortar')}>
                <Icone n="corte" /> Cortar
              </button>
              <button onClick={() => mudar({ espelharX: !im.espelharX })}>⇋ Espelhar</button>
            </div>
            {modo === 'cortar' && (
              <div className="caixa-corte">
                <p className="dica">Formato do quadro:</p>
                <div className="linha botoes">
                  {[['Original', im.natW / im.natH], ['1:1', 1], ['4:5', 0.8], ['16:9', 16 / 9], ['9:16', 9 / 16]].map(([n, r]: any) => (
                    <button key={n} onClick={() => {
                      const w = im.w, h = w / r;
                      const n2: any = { ...im };
                      encaixarCobrir(n2, w, h);
                      mudar({ corte: n2.corte, w, h: h });
                    }}>{n}</button>
                  ))}
                </div>
                <Deslizar rotulo="Zoom da foto" valor={Math.round((im.natW / im.corte.w) * 100)} min={100} max={600} sufixo="%" aoMudar={(z) => {
                  const r = im.w / im.h;
                  let cw = im.natW / (z / 100), ch = cw / r;
                  if (ch > im.natH) { ch = im.natH; cw = ch * r; }
                  const cx = Math.max(0, Math.min(im.natW - cw, im.corte.x + (im.corte.w - cw) / 2));
                  const cy = Math.max(0, Math.min(im.natH - ch, im.corte.y + (im.corte.h - ch) / 2));
                  mudar({ corte: { x: cx, y: cy, w: cw, h: ch } }, 'zoomcorte');
                }} />
              </div>
            )}
            {!im.video && (
              <>
                <h3>Fundo da foto</h3>
                <button className="btn laranja largo" onClick={tirarFundo}>
                  <Icone n="varinha" /> Tirar fundo (pessoa)
                </button>
                <div className="linha botoes">
                  <button className={modo === 'objeto' ? 'ativo' : ''} onClick={() => setModo('objeto')} title="Para objeto, logo, produto">Clicar no objeto</button>
                  <button className={modo === 'pincel' ? 'ativo' : ''} onClick={entrarPincel}><Icone n="pincel" /> Pincel</button>
                  {im.mascara && <button onClick={() => mudar({ mascara: null, afinar: 0 })}>Voltar fundo</button>}
                </div>
                {im.mascara && <Deslizar rotulo="Afinar a borda" valor={Math.round((im.afinar || 0) * 100)} min={0} max={70} sufixo="%" aoMudar={(n) => mudar({ afinar: n / 100 }, 'afinar')} />}
              </>
            )}
            <button className="link" onClick={() => mudar({ ...ajustarCaixaImagem({ ...im, x: 0, y: 0 }, doc.largura, doc.altura), x: 0, y: 0, rot: 0 })}>Preencher a página inteira</button>
            <h3>Ajustes</h3>
            <Deslizar rotulo="Brilho" valor={f.brilho} min={30} max={200} sufixo="%" aoMudar={(n) => mudar({ filtros: { ...f, brilho: n } }, 'fb')} />
            <Deslizar rotulo="Contraste" valor={f.contraste} min={30} max={200} sufixo="%" aoMudar={(n) => mudar({ filtros: { ...f, contraste: n } }, 'fc')} />
            <Deslizar rotulo="Saturação" valor={f.saturacao} min={0} max={250} sufixo="%" aoMudar={(n) => mudar({ filtros: { ...f, saturacao: n } }, 'fs')} />
            <Deslizar rotulo="Preto e branco" valor={f.pb} min={0} max={100} sufixo="%" aoMudar={(n) => mudar({ filtros: { ...f, pb: n } }, 'fpb')} />
            <Deslizar rotulo="Desfoque" valor={f.desfoque} min={0} max={40} aoMudar={(n) => mudar({ filtros: { ...f, desfoque: n } }, 'fd')} />
            <button className="link" onClick={() => mudar({ filtros: { brilho: 100, contraste: 100, saturacao: 100, desfoque: 0, pb: 0 } })}>Zerar ajustes</button>
          </>
        )}
        <h3>Moldura</h3>
        <Deslizar rotulo="Canto" valor={Math.min(im.raio, Math.min(im.w, im.h) / 2)} min={0} max={Math.round(Math.min(im.w, im.h) / 2)} aoMudar={(n) => mudar({ raio: n }, 'raio')} />
        <Alternar ligado={!!im.borda} rotulo="Borda" aoMudar={(b) => mudar({ borda: b ? { cor: COR.laranja, largura: 12 } : null })} />
        {im.borda && (
          <div className="linha">
            <Cor valor={im.borda.cor} aoMudar={(c) => mudar({ borda: { ...im.borda, cor: c } }, 'bc')} />
            <label>Grossura <Num valor={im.borda.largura} min={1} aoMudar={(n) => mudar({ borda: { ...im.borda, largura: n } })} /></label>
          </div>
        )}
        {sombraUI(im.sombra, 'is')}
        {comum}
      </div>
    );
  }

  const fo = el as Forma;
  return (
    <div className="pd">
      <h3>Forma</h3>
      <div className="linha">
        <Cor rotulo="Cor" valor={fo.cor} aoMudar={(c) => mudar({ cor: c }, 'fcor')} />
        {fo.cor2 != null && <Cor rotulo="Até" valor={fo.cor2} aoMudar={(c) => mudar({ cor2: c }, 'fcor2')} />}
      </div>
      <Alternar ligado={fo.cor2 != null} rotulo="Degradê (de cima para baixo)" aoMudar={(b) => mudar({ cor2: b ? COR.brasa : null })} />
      {(fo.forma === 'retangulo') && <Deslizar rotulo="Canto" valor={fo.raio} min={0} max={Math.round(Math.min(fo.w, fo.h) / 2)} aoMudar={(n) => mudar({ raio: n }, 'fraio')} />}
      <Alternar ligado={!!fo.borda} rotulo="Borda" aoMudar={(b) => mudar({ borda: b ? { cor: COR.preto, largura: 8 } : null })} />
      {fo.borda && (
        <div className="linha">
          <Cor valor={fo.borda.cor} aoMudar={(c) => mudar({ borda: { ...fo.borda, cor: c } }, 'fbc')} />
          <label>Grossura <Num valor={fo.borda.largura} min={1} aoMudar={(n) => mudar({ borda: { ...fo.borda, largura: n } })} /></label>
        </div>
      )}
      {sombraUI(fo.sombra, 'fs')}
      {comum}
    </div>
  );
}

// muda o tamanho do quadro da foto sem distorcer (recorta como "cobrir")
function ajustarCaixaImagem(im: Imagem, w: number, h: number) {
  const n: any = { ...im };
  encaixarCobrir(n, w, h);
  return { w, h, corte: n.corte };
}
