// As faixas da linha do tempo. Ficam fora do editor porque ele se redesenha a cada quadro enquanto toca,
// e um podcast legendado tem mais de mil blocos aqui.
import React, { memo, useMemo } from 'react';
import { ProjetoVideo, durClipe, inicios, duracaoTotal, fmtTempo, velDe } from './modelo';
import type { Texto } from '../arte/modelo';

export const ALT_EXTRA = 34, ALT_PRINC = 66, ALT_AUDIO = 38;

type Props = {
  p: ProjetoVideo;
  pxs: number;
  largura: number;
  selId?: string;
  fantasma: number | null;
  pausas: [number, number][] | null;
  apertar: (ev: React.PointerEvent, tipo: 'extra' | 'audio' | 'clipe', id: string) => void;
};

export const Faixas = memo(function Faixas({ p, pxs, largura, selId, fantasma, pausas, apertar }: Props) {
  const linhasExtra = Math.max(1, ...p.extras.map((e) => e.linha + 1)) + 1;
  const linhasAudio = Math.max(1, ...p.audios.map((e) => e.linha + 1)) + 1;
  const ini = inicios(p);
  const midias = useMemo(() => new Map(p.midias.map((m) => [m.id, m])), [p.midias]);
  const passo = pxs > 120 ? 1 : pxs > 40 ? 2 : pxs > 15 ? 5 : pxs > 6 ? 10 : pxs > 2 ? 30 : pxs > 0.6 ? 120 : 600;
  const marcas: number[] = [];
  for (let s = 0; s * pxs < largura; s += passo) marcas.push(s);
  return (
    <>
      <div className="regua">
        {marcas.map((s) => (
          <span key={s} style={{ left: 12 + s * pxs }}>{fmtTempo(s)}</span>
        ))}
      </div>
      <div className="faixas-extra" style={{ height: linhasExtra * ALT_EXTRA }}>
        {p.extras.map((e) => (
          <div
            key={e.id}
            className={'item extra ' + e.tipo + (selId === e.id ? ' sel' : '') + (e.legenda ? ' legenda' : '') + (e.broll ? ' broll' : '') + (e.cartao ? ' cartao' : '')}
            style={{ left: 12 + e.t0 * pxs, width: Math.max(4, e.dur * pxs), top: e.linha * ALT_EXTRA + 3 }}
            onPointerDown={(ev) => apertar(ev, 'extra', e.id)}
            title={e.el.tipo === 'texto' ? (e.el as Texto).texto : 'Imagem'}
          >
            <span>{e.broll ? '▶ B-roll · ' + (midias.get(e.broll.midia)?.nome || '') : e.cartao ? '▮ Cartão · ' + (e.el as Texto).texto : e.el.tipo === 'texto' ? (e.el as Texto).texto : '▣ Imagem'}</span>
          </div>
        ))}
      </div>
      <div className="faixa-principal" style={{ height: ALT_PRINC }}>
        {p.principal.map((c, i) => {
          const m = midias.get(c.midia);
          const w = durClipe(c) * pxs;
          const fotos = m?.quadros?.length ? m.quadros : m?.capa ? [m.capa] : [];
          const n = Math.min(300, Math.max(1, Math.ceil(w / 80)));
          return (
            <div
              key={c.id}
              className={'item clipe' + (selId === c.id ? ' sel' : '') + (m?.tipo === 'imagem' ? ' imagem' : '')}
              style={{ left: 12 + ini[i] * pxs, width: Math.max(4, w - 2) }}
              onPointerDown={(ev) => apertar(ev, 'clipe', c.id)}
              title={m?.nome}
            >
              <div className="quadros">
                {fotos.length > 0 && Array.from({ length: n }).map((_, k) => {
                  // o quadro mais perto do tempo daquele pedaço
                  const tt = c.ini + (k / n) * (c.fim - c.ini);
                  const idx = m?.quadros?.length && m.duracao ? Math.min(m.quadros.length - 1, Math.floor((tt / m.duracao) * m.quadros.length)) : 0;
                  return <img key={k} src={fotos[idx] || fotos[0]} />;
                })}
              </div>
              {m?.onda && m.duracao > 0 && c.volume > 0 && <Onda onda={m.onda} ini={c.ini / m.duracao} fim={c.fim / m.duracao} />}
              {w > 40 && (
                <span className="rot">
                  {m?.nome} · {durClipe(c).toFixed(1)}s{velDe(c) !== 1 ? ` · ${String(velDe(c)).replace('.', ',')}x` : ''}{c.volume === 0 ? ' · mudo' : ''}
                </span>
              )}
              {c.transicao === 'esmaecer' && i > 0 && <span className="trans" title="Transição">◆</span>}
            </div>
          );
        })}
        {pausas?.map(([a, b]) => <div key={a} className="pausa-tl" style={{ left: 12 + a * pxs, width: Math.max(2, (b - a) * pxs) }} />)}
        {fantasma != null && <div className="fantasma-tl" style={{ left: 12 + fantasma * pxs }} />}
      </div>
      <div className="faixas-audio" style={{ height: linhasAudio * ALT_AUDIO }}>
        {p.audios.map((a) => {
          const m = midias.get(a.midia);
          return (
            <div
              key={a.id}
              className={'item audio' + (selId === a.id ? ' sel' : '')}
              style={{ left: 12 + a.t0 * pxs, width: Math.max(6, (a.fim - a.ini) * pxs), top: a.linha * ALT_AUDIO + 3 }}
              onPointerDown={(ev) => apertar(ev, 'audio', a.id)}
            >
              {m?.onda && <Onda onda={m.onda} ini={a.ini / m.duracao} fim={a.fim / m.duracao} />}
              <span>♪ {m?.nome}</span>
            </div>
          );
        })}
      </div>
    </>
  );
});

export const larguraDaLinha = (p: ProjetoVideo, pxs: number, tela: number) => Math.max((duracaoTotal(p) + 20) * pxs, tela - 40);

const Onda = memo(function Onda({ onda, ini, fim }: { onda: number[]; ini: number; fim: number }) {
  const a = Math.floor(ini * onda.length), b = Math.max(a + 1, Math.ceil(fim * onda.length));
  const parte = onda.slice(a, b);
  const d = parte.map((v, i) => `M${i + 0.5},${20 - v * 18}V${20 + v * 18}`).join('');
  return (
    <svg className="onda" viewBox={`0 0 ${parte.length} 40`} preserveAspectRatio="none">
      <path d={d} stroke="currentColor" strokeWidth="0.8" />
    </svg>
  );
});
