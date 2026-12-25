// O site se atualiza sozinho: a aba confere se saiu versão nova e troca quando ninguém está no meio de nada.
// O servidor não manda prazo de cache, então até abrir de novo pode vir a versão velha guardada no navegador.
import { useEffect, useState } from 'react';

const CADA = 5 * 60e3; // de quanto em quanto tempo confere
const PARADO = 5 * 60e3; // no editor, só troca sozinho depois deste tempo sem ninguém mexer
const VOLTAR = 'euforia-voltar', TENTOU = 'euforia-tentou';

export type EditorAberto = {
  id: string;
  livre: () => boolean; // nada exportando, tocando ou processando
  guardar: () => Promise<unknown>; // grava o projeto como está agora
  onde: () => number; // página da arte ou segundo do vídeo
};
let tela: 'inicio' | 'ocupada' | EditorAberto = 'inicio';
export function telaAtual(t: typeof tela) {
  tela = t;
  if (t === 'inicio') conferir();
}

const versaoDe = (html: string) => /<meta name="versao" content="([^"]+)"/.exec(html)?.[1] || '';
const minha = () => document.querySelector<HTMLMetaElement>('meta[name="versao"]')?.content || '';
// o arquivo editável do cliente e o ambiente de teste não têm de onde atualizar
const vale = () => /^https?:$/.test(location.protocol) && /^[0-9a-f]{12}$/.test(minha()) && !document.getElementById('euforia-projeto');

// trabalho solto (baixar do banco, abrir projeto): segura a troca até terminar
let rodando = 0;
export async function semTrocar<T>(p: Promise<T>): Promise<T> {
  rodando++;
  try {
    return await p;
  } finally {
    rodando--;
  }
}

let nova = '';
let mexeu = Date.now();
let trocando = false;
let guardado = false;
export const jaGuardou = () => guardado; // recarregando com tudo salvo: não precisa perguntar se quer sair
let avisarTela: ((v: string) => void) | null = null;

async function conferir() {
  if (!vale() || trocando) return;
  try {
    const r = await fetch(location.href.split('#')[0], { cache: 'no-store', headers: { Range: 'bytes=0-1500' } });
    if (!r.ok) return;
    const v = versaoDe((await r.text()).slice(0, 3000));
    nova = v && v !== minha() ? v : '';
    avisarTela?.(nova);
    tentar();
  } catch {} // sem internet: tenta na próxima
}

function podeAgora() {
  // janela de escolher arquivo ou de confirmação aberta: a página fica visível sem foco
  if (!document.hidden && !document.hasFocus()) return false;
  if (rodando || document.activeElement?.matches('textarea, input:not([type=range]):not([type=checkbox]):not([type=color])')) return false;
  if (tela === 'inicio') return true;
  return tela !== 'ocupada' && Date.now() - mexeu > PARADO && tela.livre();
}

function tentar() {
  // recarregou e continuou na versão velha: não fica em volta, espera a próxima abertura
  if (nova && !trocando && sessionStorage.getItem(TENTOU) !== nova && podeAgora()) trocar();
}

export async function trocar() {
  if (trocando || rodando || tela === 'ocupada' || (typeof tela === 'object' && !tela.livre())) return false;
  trocando = true;
  try {
    if (typeof tela === 'object') {
      await tela.guardar();
      sessionStorage.setItem(VOLTAR, JSON.stringify({ id: tela.id, onde: tela.onde() }));
    }
    sessionStorage.setItem(TENTOU, nova);
    guardado = true;
    location.reload();
    return true;
  } catch {
    trocando = false; // não conseguiu guardar: fica como está
    return false;
  }
}

// depois de trocar: o projeto que estava aberto, e em que ponto
export function voltarPara(): { id: string; onde: number } | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(VOLTAR) || 'null');
    sessionStorage.removeItem(VOLTAR);
    return v;
  } catch {
    return null;
  }
}
export const acabouDeAtualizar = () => {
  const foi = !!minha() && sessionStorage.getItem(TENTOU) === minha();
  if (foi) sessionStorage.removeItem(TENTOU);
  return foi;
};

export function useVersaoNova() {
  const [v, setV] = useState('');
  useEffect(() => {
    avisarTela = setV;
    const mexer = () => (mexeu = Date.now());
    const voltou = () => !document.hidden && conferir();
    const eventos = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'drop'];
    eventos.forEach((e) => window.addEventListener(e, mexer, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', voltou);
    const a = setInterval(conferir, CADA), b = setInterval(tentar, 15e3);
    conferir();
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, mexer, { capture: true }));
      document.removeEventListener('visibilitychange', voltou);
      clearInterval(a);
      clearInterval(b);
    };
  }, []);
  return v;
}
