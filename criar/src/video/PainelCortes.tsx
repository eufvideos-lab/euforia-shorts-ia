// Aba "Cortes" (tirar pausas, nivelar a voz) e a lista de legendas.
import React, { memo, useState } from 'react';
import { Extra, ProjetoVideo, fmtTempo, fazerSrt, nomeDoVideo } from './modelo';
import type { Texto } from '../arte/modelo';
import { alturaTexto } from '../arte/render';
import { acharPausas, pausasNaLinha, removerTrechos } from './cortes';
import { ganhoParaNivelar, volumeDe } from './som';
import { Alternar, Icone, avisar } from '../ui';
import { baixar, nomeArquivo } from '../armazem';

const NIVEIS = [
  { nome: 'Suave', min: 1, folga: 0.22, dica: 'Só silêncio longo, de 1 s para cima.' },
  { nome: 'Normal', min: 0.6, folga: 0.14, dica: 'Bom para vídeo longo e podcast.' },
  { nome: 'Rápido', min: 0.35, folga: 0.07, dica: 'Ritmo de Short e Reels.' },
];

type Comum = { p: ProjetoVideo; pegarP: () => ProjetoVideo; setP: (p: ProjetoVideo, chave?: string) => void; urls: Map<string, string> };

export function PainelCortes({ p, pegarP, setP, urls, pausas, setPausas, tirarAntes, tirarDepois }: Comum & {
  pausas: [number, number][] | null;
  setPausas: (x: [number, number][] | null) => void;
  tirarAntes: () => void;
  tirarDepois: () => void;
}) {
  const [nivel, setNivel] = useState(1);
  const [ouvindo, setOuvindo] = useState('');

  const volumes = async () => {
    const P = pegarP();
    const m = new Map<string, Float32Array>();
    for (const id of new Set(P.principal.map((c) => c.midia))) {
      const u = urls.get(id);
      if (!u || P.midias.find((x) => x.id === id)?.tipo !== 'video') continue;
      const v = await volumeDe(u);
      if (v) m.set(id, v);
    }
    return m;
  };

  const achar = async (n: number) => {
    setNivel(n);
    if (!pegarP().principal.length) return avisar('Coloque o vídeo na linha do tempo primeiro.');
    setOuvindo('Ouvindo o vídeo…');
    try {
      const v = await volumes();
      const porMidia = new Map([...v].map(([id, vol]) => [id, acharPausas(vol, NIVEIS[n].min, NIVEIS[n].folga)] as const));
      const lista = pausasNaLinha(pegarP(), new Map(porMidia));
      setPausas(lista);
      if (!lista.length) avisar(v.size ? 'Não achei pausas nesse nível. Se há música de fundo na gravação, não dá para separar.' : 'Esse vídeo não tem som para analisar.', 5000);
    } finally {
      setOuvindo('');
    }
  };

  const nivelar = async () => {
    const P = pegarP();
    if (!P.principal.length) return avisar('Coloque o vídeo na linha do tempo primeiro.');
    setOuvindo('Medindo a voz…');
    try {
      const v = await volumes();
      if (!v.size) return avisar('Esse vídeo não tem som para nivelar.');
      const ganho = new Map<string, number>();
      for (const [id, vol] of v) {
        const cs = P.principal.filter((c) => c.midia === id);
        ganho.set(id, Math.round(ganhoParaNivelar(vol, Math.min(...cs.map((c) => c.ini)), Math.max(...cs.map((c) => c.fim))) * 100) / 100);
      }
      setP({ ...pegarP(), principal: pegarP().principal.map((c) => (ganho.has(c.midia) && c.volume > 0 ? { ...c, volume: ganho.get(c.midia)! } : c)) });
      avisar(`Voz nivelada: ${[...ganho.values()].map((g) => Math.round(g * 100) + '%').join(', ')}. Ctrl+Z desfaz.`, 5000);
    } finally {
      setOuvindo('');
    }
  };

  const total = pausas?.reduce((s, [a, b]) => s + b - a, 0) || 0;
  return (
    <div className="pe">
      <h3>Tirar as pausas</h3>
      <p className="dica">O editor ouve o vídeo e marca os silêncios em vermelho na linha do tempo. Nada é cortado antes de você confirmar.</p>
      <div className="seg">
        {NIVEIS.map((n, i) => (
          <button key={n.nome} className={nivel === i ? 'ativo' : ''} onClick={() => (pausas ? achar(i) : setNivel(i))}>{n.nome}</button>
        ))}
      </div>
      <p className="dica">{NIVEIS[nivel].dica}</p>
      {ouvindo ? (
        <p className="ouvindo"><i className="gira mini" /> {ouvindo}</p>
      ) : pausas?.length ? (
        <>
          <button className="btn laranja largo" onClick={() => { setP(removerTrechos(pegarP(), pausas)); avisar(`${pausas.length} pausas cortadas, ${total.toFixed(1).replace('.', ',')} s a menos. Ctrl+Z desfaz.`, 5000); }}>
            <Icone n="tesoura" /> Cortar {pausas.length} pausas ({total.toFixed(1).replace('.', ',')} s)
          </button>
          <button className="link" onClick={() => setPausas(null)}>Deixar como está</button>
        </>
      ) : (
        <button className="btn laranja largo" onClick={() => achar(nivel)}>Achar pausas</button>
      )}
      <h3>Aparar na agulha</h3>
      <div className="linha botoes">
        <button onClick={tirarAntes} title="Tira do começo do clipe até a agulha (Q)">Tirar antes (Q)</button>
        <button onClick={tirarDepois} title="Tira da agulha até o fim do clipe (W)">Tirar depois (W)</button>
      </div>
      <h3>Voz</h3>
      <button className="btn largo" disabled={!!ouvindo} onClick={nivelar}>Nivelar o volume da voz</button>
      <p className="dica">Deixa gravações diferentes na mesma altura.</p>
      <h3>Ao cortar</h3>
      <Alternar ligado={!p.solto} rotulo="Textos, legendas e B-roll acompanham" aoMudar={(b) => setP({ ...p, solto: !b })} />
    </div>
  );
}

const Linha = memo(function Linha({ e, atual, ir, mudar, cortar, apagar }: { e: Extra; atual: boolean; ir: (e: Extra) => void; mudar: (id: string, texto: string) => void; cortar: (e: Extra) => void; apagar: (id: string) => void }) {
  const texto = (e.el as Texto).texto;
  return (
    <div className={'linha-leg' + (atual ? ' atual' : '')}>
      <button className="t" onClick={() => ir(e)} title="Ir para este ponto">{fmtTempo(e.t0)}</button>
      <input
        key={texto}
        defaultValue={texto}
        onFocus={() => ir(e)}
        onBlur={(ev) => ev.target.value.trim() && ev.target.value !== texto && mudar(e.id, ev.target.value)}
        onKeyDown={(ev) => {
          if (ev.key === 'Escape') ev.currentTarget.value = texto;
          if (ev.key === 'Enter' || ev.key === 'Escape') ev.currentTarget.blur();
        }}
      />
      <button onClick={() => cortar(e)} title="Cortar esta fala do vídeo"><Icone n="tesoura" /></button>
      <button onClick={() => apagar(e.id)} title="Apagar só a legenda"><Icone n="lixo" /></button>
    </div>
  );
});

export function ListaLegendas({ p, pegarP, setP, legAtual, ir }: Omit<Comum, 'urls'> & { legAtual: string | null; ir: (e: Extra) => void }) {
  const [de, setDe] = useState('');
  const [para, setPara] = useState('');
  const legs = p.extras.filter((e) => e.legenda && e.el.tipo === 'texto').sort((a, b) => a.t0 - b.t0);
  if (!legs.length) return null;
  const comTexto = (e: Extra, texto: string): Extra => {
    const el = { ...(e.el as Texto), texto };
    el.h = alturaTexto(el);
    return { ...e, el };
  };
  const mudar = (id: string, texto: string) => {
    const P = pegarP();
    setP({ ...P, extras: P.extras.map((e) => (e.id === id ? comTexto(e, texto) : e)) });
  };
  const cortar = (e: Extra) => {
    setP(removerTrechos(pegarP(), [[e.t0, e.t0 + e.dur]]));
    avisar('Fala cortada do vídeo. Ctrl+Z desfaz.');
  };
  const apagar = (id: string) => {
    const P = pegarP();
    setP({ ...P, extras: P.extras.filter((e) => e.id !== id) });
  };
  const trocar = () => {
    const busca = de.trim();
    if (!busca) return;
    const re = new RegExp(busca.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let n = 0;
    const P = pegarP();
    const extras = P.extras.map((e) => {
      if (!e.legenda || e.el.tipo !== 'texto') return e;
      const texto = (e.el as Texto).texto;
      const novo = texto.replace(re, () => para);
      if (novo === texto || !novo.trim()) return e;
      n++;
      return comTexto(e, novo.replace(/\s+/g, ' ').trim());
    });
    if (n) setP({ ...P, extras });
    avisar(n ? `Troquei em ${n} ${n === 1 ? 'legenda' : 'legendas'}.` : `Não achei "${busca}" dentro de uma legenda.`);
  };
  return (
    <>
      <h3>{legs.length} {legs.length === 1 ? 'legenda' : 'legendas'}</h3>
      <p className="dica">Clique no texto para corrigir. A tesoura tira a fala do vídeo; a lixeira tira só a legenda.</p>
      <div className="lista-leg">
        {legs.map((e) => <Linha key={e.id} e={e} atual={legAtual === e.id} ir={ir} mudar={mudar} cortar={cortar} apagar={apagar} />)}
      </div>
      <form className="trocar-leg" onSubmit={(ev) => { ev.preventDefault(); trocar(); }}>
        <input placeholder="Trocar" value={de} onChange={(ev) => setDe(ev.target.value)} />
        <input placeholder="por" value={para} onChange={(ev) => setPara(ev.target.value)} />
        <button className="btn">Todas</button>
      </form>
      <button className="btn largo" onClick={() => baixar(new Blob([fazerSrt(p)], { type: 'text/plain' }), nomeArquivo(nomeDoVideo(p)) + '.srt')}>Baixar legenda (.srt)</button>
    </>
  );
}
