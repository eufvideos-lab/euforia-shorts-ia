// Áreas que o aplicativo cobre ou corta em cada formato. Só aparece na tela do editor, nunca no arquivo baixado.
import React from 'react';

type Faixa = { x: number; y: number; w: number; h: number; nome: string };

export function faixasDoFormato(W: number, H: number): { cobre: Faixa[]; linhas: Faixa[] } | null {
  if (W === 1920 && H === 1080) return { cobre: [{ x: 1700, y: 960, w: 200, h: 100, nome: 'Tempo do vídeo' }], linhas: [] };
  if (W === 1080 && H === 1920)
    return {
      cobre: [
        { x: 0, y: 0, w: 1080, h: 250, nome: 'Topo do aplicativo' },
        { x: 0, y: 1530, w: 1080, h: 390, nome: 'Nome, legenda e botões' },
        { x: 960, y: 900, w: 120, h: 630, nome: '' },
      ],
      linhas: [{ x: 0, y: 240, w: 1080, h: 1440, nome: 'O que aparece na grade do perfil (3:4)' }],
    };
  if (W === 1080 && H === 1350) return { cobre: [], linhas: [{ x: 34, y: 0, w: 1012, h: 1350, nome: 'O que aparece na grade do perfil (3:4)' }] };
  if (W === 2560 && H === 1440)
    return { cobre: [], linhas: [{ x: 507, y: 508, w: 1546, h: 423, nome: 'Aparece em todos os aparelhos' }, { x: 0, y: 508, w: 2560, h: 423, nome: 'Computador' }] };
  if (W === 800 && H === 800) return { cobre: [], linhas: [{ x: 0, y: 0, w: 800, h: 800, nome: 'redondo' }] };
  return null;
}

export function GuiasFormato({ W, H, zoom }: { W: number; H: number; zoom: number }) {
  const f = faixasDoFormato(W, H);
  if (!f) return null;
  const est = (q: Faixa) => ({ left: q.x * zoom, top: q.y * zoom, width: q.w * zoom, height: q.h * zoom });
  return (
    <div className="guias-formato">
      {f.cobre.map((q, i) => <div key={i} className="cobre" style={est(q)}>{q.nome && <span>{q.nome}</span>}</div>)}
      {f.linhas.map((q, i) => <div key={i} className={'corte' + (q.nome === 'redondo' ? ' redondo' : '')} style={est(q)}>{q.nome !== 'redondo' && <span>{q.nome}</span>}</div>)}
    </div>
  );
}
