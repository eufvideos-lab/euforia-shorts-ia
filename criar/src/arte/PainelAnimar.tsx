// Aba "Animar" (esquerda) e os controles de animação e de vídeo do elemento (direita).
import React, { useEffect, useRef, useState } from 'react';
import { todos } from '../armazem';
import { baixarDoBanco, buscarNoBanco, ItemBanco } from '../banco';
import { Alternar, avisar, Deslizar, escolherArquivos, Icone } from '../ui';
import { ENTRADAS, ESTILOS, SEMPRES, DUR_MAX, DUR_MIN, Estilo, animarArte, animarPagina, duracaoDe, paginaAnimada, semAnimacao, temNumero } from './animacao';
import { apagarVideo, capaEm } from './video-card';
import type { Anim, Arte, Elemento, Imagem, Pagina } from './modelo';

export function PainelAnimar({ doc, pagina, pi, mudarDoc, mudarPagina, tocar, colocarVideo }: { doc: Arte; pagina: Pagina; pi: number; mudarDoc: (d: Arte) => void; mudarPagina: (f: Partial<Pagina>, chave?: string) => void; tocar: () => void; colocarVideo: (b: Blob, nome: string, jaGuardado?: string) => Promise<void> }) {
  const [todas, setTodas] = useState(true);
  const [guardados, setGuardados] = useState<{ chave: string; valor: any }[]>([]);
  const [banco, setBanco] = useState<{ q: string; pagina: number; itens: ItemBanco[]; total: number; carregando: boolean; erro?: string }>({ q: '', pagina: 0, itens: [], total: 0, carregando: false });
  const recarregar = async () => setGuardados((await todos('arquivos')).filter((x) => x.chave.startsWith('video:')).sort((a, b) => b.valor.t - a.valor.t));
  useEffect(() => {
    recarregar();
  }, []);
  const varias = doc.paginas.length > 1;
  const aplicar = (e: Estilo) => {
    if (varias && todas) mudarDoc(animarArte(doc, e));
    else mudarPagina(animarPagina(pagina, e, doc.largura, doc.altura, varias && pi === 0));
    if (varias && pi === 0) avisar('Pronto. Na capa o texto fica parado, porque o primeiro quadro é a miniatura no perfil. Veja os outros cards.', 6000);
    tocar();
  };
  const buscar = async (q: string, n = 1) => {
    if (!q.trim()) return;
    setBanco((b) => ({ ...b, q, carregando: true, erro: undefined }));
    try {
      const r = await buscarNoBanco('video', q.trim(), n);
      setBanco((b) => ({ q, pagina: n, total: r.total, itens: n === 1 ? r.itens : [...b.itens, ...r.itens], carregando: false }));
    } catch (e: any) {
      setBanco((b) => ({ ...b, carregando: false, erro: 'Não consegui buscar: ' + e.message }));
    }
  };
  return (
    <div className="pe">
      <h3>Animar sozinho</h3>
      {varias && <Alternar ligado={todas} rotulo="Em todas as páginas" aoMudar={setTodas} />}
      <div className="estilos-anim">
        {ESTILOS.map((e) => (
          <button key={e.id} onClick={() => aplicar(e.id)}>
            <b>{e.nome}</b>
            <i>{e.dica}</i>
          </button>
        ))}
      </div>
      <button className="btn laranja largo" onClick={tocar}><Icone n="play" /> Tocar esta página</button>
      <Deslizar rotulo="Duração" valor={duracaoDe(pagina)} min={DUR_MIN} max={DUR_MAX} passo={0.5} sufixo=" s" aoMudar={(n) => mudarPagina({ dur: n }, 'dur')} />
      {paginaAnimada(pagina) && <button className="btn largo" onClick={() => (varias && todas ? mudarDoc({ ...doc, paginas: doc.paginas.map(semAnimacao) }) : mudarPagina(semAnimacao(pagina)))}>Tirar a animação</button>}
      <p className="dica">Para animar uma peça só, clique nela e escolha em "Animação", no painel da direita. O Instagram aceita cards em vídeo de 3 a 60 segundos.</p>

      <h3>Vídeo dentro do card</h3>
      <button className="btn largo" onClick={async () => {
        for (const f of await escolherArquivos('video/*', false)) await colocarVideo(f, f.name);
        recarregar();
      }}>Enviar vídeo</button>
      <p className="dica">Com uma foto selecionada, o vídeo entra no lugar dela, com o mesmo corte.</p>
      <form className="busca-banco" onSubmit={(e) => { e.preventDefault(); buscar(banco.q); }}>
        <input placeholder="Vídeo grátis: cidade, café…" value={banco.q} onChange={(e) => setBanco({ ...banco, q: e.target.value })} />
        <button className="btn">Buscar</button>
      </form>
      {banco.erro && <p className="dica erro">{banco.erro}</p>}
      {banco.carregando && !banco.itens.length && <p className="dica">Buscando…</p>}
      {banco.itens.length > 0 && (
        <>
          <div className="grade-banco">
            {banco.itens.map((it) => (
              <img key={it.id} src={it.mini} loading="lazy" title={it.tags + ' · por ' + it.autor} onClick={async () => {
                try {
                  avisar('Baixando o vídeo…', 0);
                  const b = await baixarDoBanco(it.medio || it.grande);
                  avisar('Vídeo baixado.');
                  await colocarVideo(b, it.tags.split(',')[0] || 'vídeo');
                  recarregar();
                } catch (e: any) {
                  avisar(e.message, 5000);
                }
              }} />
            ))}
          </div>
          {banco.itens.length < Math.min(banco.total, 300) && <button className="btn largo" disabled={banco.carregando} onClick={() => buscar(banco.q, banco.pagina + 1)}>{banco.carregando ? 'Buscando…' : 'Ver mais'}</button>}
          <p className="dica">Vídeos do Pixabay, de uso livre (inclusive comercial).</p>
        </>
      )}
      {guardados.length > 0 && <h3>Vídeos neste PC</h3>}
      <div className="grade-fotos">
        {guardados.map((g) => (
          <div key={g.chave} className="foto">
            <img src={g.valor.mini} title={g.valor.nome + ' · ' + Math.round(g.valor.dur) + ' s'} onClick={() => colocarVideo(g.valor.blob, g.valor.nome, g.chave)} />
            <button className="x" onClick={async () => {
              if (!confirm('Apagar este vídeo do PC? As artes que usam ele ficam só com a imagem de capa.')) return;
              await apagarVideo(g.chave);
              recarregar();
            }}>×</button>
          </div>
        ))}
      </div>
    </div>
  );
}

const PARADO: Anim = { entrada: '', atraso: 0.2, dur: 0.7, sempre: '' };

export function AnimacaoEl({ el, durPagina, mudar, tocar }: { el: Elemento; durPagina: number; mudar: (f: any, chave?: string) => void; tocar: () => void }) {
  const a = el.anim || PARADO;
  const por = (f: Partial<Anim>, chave = '') => {
    const n = { ...a, ...f };
    mudar({ anim: n.entrada || n.sempre ? n : null }, chave);
  };
  const lista = ENTRADAS.filter((x) => !x.soTexto || (el.tipo === 'texto' && (x.id !== 'contar' || temNumero(el.texto))));
  return (
    <>
      <h3>Animação</h3>
      <div className="linha">
        <label>Entrada</label>
        <select value={a.entrada} onChange={(e) => {
          por({ entrada: e.target.value, dur: ENTRADAS.find((x) => x.id === e.target.value)?.dur || 0.7 });
          tocar();
        }}>
          <option value="">Já no lugar</option>
          {lista.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </select>
      </div>
      {a.entrada && (
        <>
          <Deslizar rotulo="Começa em" valor={a.atraso} min={0} max={Math.max(1, Math.round(durPagina - 0.5))} passo={0.1} sufixo=" s" aoMudar={(n) => por({ atraso: n }, 'an-a')} />
          <Deslizar rotulo="Leva" valor={a.dur} min={0.2} max={6} passo={0.1} sufixo=" s" aoMudar={(n) => por({ dur: n }, 'an-d')} />
        </>
      )}
      <div className="linha">
        <label>Depois</label>
        <select value={a.sempre} onChange={(e) => {
          por({ sempre: e.target.value });
          tocar();
        }}>
          <option value="">Fica parado</option>
          {SEMPRES.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </select>
        <button className="btn" onClick={tocar}><Icone n="play" /> Tocar</button>
      </div>
    </>
  );
}

export function VideoEl({ im, mudar, mudarTrecho }: { im: Imagem; mudar: (f: any, chave?: string) => void; mudarTrecho: (dur: number) => void }) {
  const v = im.video!;
  // a imagem de capa acompanha o ponto onde o vídeo começa
  const pedido = useRef(0);
  const mudarInicio = (ini: number) => {
    const novo = { ...v, ini, dur: Math.min(v.dur, Math.max(0.5, v.total - ini)) };
    mudar({ video: novo }, 'vd-i');
    const n = ++pedido.current;
    setTimeout(async () => {
      if (n !== pedido.current) return;
      const src = await capaEm(v.chave, ini).catch(() => null);
      if (src && n === pedido.current) mudar({ video: novo, src }, 'vd-i');
    }, 350);
  };
  return (
    <>
      <h3>Vídeo</h3>
      <p className="dica">{v.nome} · {v.total.toFixed(1).replace('.', ',')} s</p>
      <Deslizar rotulo="Começa em" valor={v.ini} min={0} max={Math.max(0, Math.round((v.total - 0.5) * 10) / 10)} passo={0.1} sufixo=" s" aoMudar={mudarInicio} />
      <Deslizar rotulo="Usar" valor={v.dur} min={0.5} max={Math.max(0.5, Math.min(DUR_MAX, Math.round((v.total - v.ini) * 10) / 10))} passo={0.1} sufixo=" s" aoMudar={mudarTrecho} />
      <Alternar ligado={v.som} rotulo="Com o som do vídeo" aoMudar={(som) => mudar({ video: { ...v, som } })} />
      <p className="dica">O card fica com a duração do trecho. Se o card durar mais, o trecho repete.</p>
      <button className="link" onClick={() => mudar({ video: null })}>Deixar só a imagem</button>
    </>
  );
}
