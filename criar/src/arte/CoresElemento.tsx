// Cores de um elemento do banco: principal, apoio, degradê, combinações prontas. Usado antes de pôr na arte e depois, no painel da direita.
import { useState } from 'react';
import { Alternar, Cor } from '../ui';
import { COMBINACOES, DEGRADES, corLisa, cssDaCor, ehDegrade, fazerDegrade, lerDegrade } from './pintura';

type Cores = { c: string; c2: string };
const SENTIDOS: [number, string, string][] = [[180, '↓', 'De cima para baixo'], [90, '→', 'Da esquerda para a direita'], [135, '↘', 'Na diagonal'], [45, '↗', 'Na diagonal, subindo']];

function UmaCor({ rotulo, valor, aoMudar }: { rotulo: string; valor: string; aoMudar: (v: string) => void }) {
  const g = ehDegrade(valor) ? lerDegrade(valor) : null;
  const ligar = (b: boolean) => aoMudar(b ? fazerDegrade(135, [valor, clarear(valor)]) : corLisa(valor));
  return (
    <div className="uma-cor">
      <div className="linha">
        {!g && <Cor rotulo={rotulo} valor={valor} aoMudar={aoMudar} />}
        {g && <span className="rot">{rotulo}</span>}
        {g && g.cores.map((c, i) => <Cor key={i} valor={c} aoMudar={(n) => aoMudar(fazerDegrade(g.ang, g.cores.map((x, j) => (j === i ? n : x))))} />)}
        <Alternar ligado={!!g} aoMudar={ligar} rotulo="Degradê" />
      </div>
      {g && (
        <div className="linha sentidos">
          {SENTIDOS.map(([a, s, t]) => <button key={a} className={g.ang === a ? 'ativo' : ''} title={t} onClick={() => aoMudar(fazerDegrade(a, g.cores))}>{s}</button>)}
          <button title="Trocar as pontas do degradê" onClick={() => aoMudar(fazerDegrade(g.ang, [...g.cores].reverse()))}>⇄</button>
        </div>
      )}
    </div>
  );
}

// segunda ponta sugerida ao ligar o degradê: a mesma cor mais clara (ou mais escura, se já for clara)
function clarear(hex: string) {
  const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
  const alvo = n[0] * 0.3 + n[1] * 0.59 + n[2] * 0.11 > 150 ? 0 : 255;
  return '#' + n.map((x) => Math.round(x + (alvo - x) * 0.55).toString(16).padStart(2, '0')).join('');
}

export function CoresElemento({ c, c2, temPrincipal = true, temApoio = true, aoMudar }: Cores & { temPrincipal?: boolean; temApoio?: boolean; aoMudar: (v: Cores, quais: 'c' | 'c2' | 'ambas') => void }) {
  const [mais, setMais] = useState(false);
  const combinar = (a: string, b: string) => aoMudar({ c: a, c2: b }, 'ambas');
  return (
    <div className="cores-elemento">
      {temPrincipal && <UmaCor rotulo="Cor" valor={c} aoMudar={(v) => aoMudar({ c: v, c2 }, 'c')} />}
      {temApoio && <UmaCor rotulo="Apoio" valor={c2} aoMudar={(v) => aoMudar({ c, c2: v }, 'c2')} />}
      <div className="linha">
        {temPrincipal && temApoio && <button className="link" onClick={() => combinar(c2, c)}>⇄ inverter as duas</button>}
        <button className="link" onClick={() => setMais(!mais)}>{mais ? 'fechar cores prontas' : 'cores prontas'}</button>
      </div>
      {mais && (
        <>
          <span className="rot">Combinações</span>
          <div className="prontas">
            {COMBINACOES.map(([n, a, b]) => (
              <button key={n} title={n} aria-label={n} style={{ background: `linear-gradient(135deg, ${a} 50%, ${b} 50%)` }} onClick={() => combinar(a, temApoio ? b : c2)} />
            ))}
          </div>
          <span className="rot">Degradês</span>
          <div className="prontas">
            {DEGRADES.map(([n, g]) => (
              <button key={n} title={n} aria-label={n} style={{ background: cssDaCor(g) }} onClick={() => (temPrincipal ? aoMudar({ c: g, c2 }, 'c') : aoMudar({ c, c2: g }, 'c2'))} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
