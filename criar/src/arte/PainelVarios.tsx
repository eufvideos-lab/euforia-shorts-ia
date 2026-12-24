// Painel da direita quando há várias peças selecionadas.
import React, { useState } from 'react';
import type { Elemento } from './modelo';
import { alinhar, caixaDe, distribuir, Lado, quantosBlocos } from './grupos';
import { Cor, Deslizar, Icone } from '../ui';

type Props = {
  els: Elemento[];
  W: number;
  H: number;
  mover: (m: Map<string, [number, number]>) => void;
  mudar: (fn: (e: any) => any, chave?: string) => void;
  agrupar: () => void;
  desagrupar: () => void;
  duplicar: () => void;
  remover: () => void;
  ordem: (o: 'frente' | 'tras') => void;
};

const LADOS: [Lado, string, string][] = [['esq', '⇤', 'Esquerda'], ['cx', '↔', 'Centro'], ['dir', '⇥', 'Direita'], ['topo', '⤒', 'Topo'], ['cy', '↕', 'Meio'], ['base', '⤓', 'Base']];

export function PainelVarios({ els, W, H, mover, mudar, agrupar, desagrupar, duplicar, remover, ordem }: Props) {
  const blocos = quantosBlocos(els);
  const umGrupo = blocos === 1 && !!els[0].grupo;
  const [naPagina, setNaPagina] = useState(false);
  const pagina = umGrupo || naPagina;
  const area = pagina ? { x: 0, y: 0, w: W, h: H } : caixaDe(els);
  const comCor = els.find((e) => e.tipo !== 'imagem') as any;
  const travado = els.every((e) => e.travado);
  return (
    <div className="pd">
      <h3>{umGrupo ? `Grupo de ${els.length} peças` : `${els.length} peças selecionadas`}</h3>
      <div className="acoes-el">
        <button onClick={duplicar} title="Duplicar (Ctrl+D)"><Icone n="copiar" /></button>
        <button onClick={() => ordem('frente')} title="Trazer para a frente"><Icone n="cima" /></button>
        <button onClick={() => ordem('tras')} title="Mandar para trás"><Icone n="baixo" /></button>
        <button onClick={() => mudar(() => ({ travado: !travado }))} className={travado ? 'on' : ''} title="Travar"><Icone n="cadeado" /></button>
        <button onClick={remover} title="Apagar (Delete)" className="perigo"><Icone n="lixo" /></button>
      </div>
      {umGrupo ? (
        <button className="btn largo" onClick={desagrupar}>Desagrupar (Ctrl+Shift+G)</button>
      ) : (
        <button className="btn laranja largo" onClick={agrupar}>Agrupar (Ctrl+G)</button>
      )}
      {umGrupo && <p className="dica">Dois cliques numa peça para mexer só nela.</p>}
      <h3>Alinhar</h3>
      {!umGrupo && (
        <div className="seg">
          <button className={!naPagina ? 'ativo' : ''} onClick={() => setNaPagina(false)}>Entre elas</button>
          <button className={naPagina ? 'ativo' : ''} onClick={() => setNaPagina(true)}>Na página</button>
        </div>
      )}
      <div className="alinhar">
        {LADOS.map(([k, s, nome]) => <button key={k} onClick={() => mover(alinhar(els, k, area))} title={nome}>{s}</button>)}
      </div>
      {blocos > 2 && (
        <div className="linha botoes">
          <button onClick={() => mover(distribuir(els, 'x'))}>Mesmo espaço ↔</button>
          <button onClick={() => mover(distribuir(els, 'y'))}>Mesmo espaço ↕</button>
        </div>
      )}
      {comCor && (
        <>
          <h3>Cor dos textos e formas</h3>
          <div className="linha"><Cor valor={comCor.cor} aoMudar={(c) => mudar((e) => (e.tipo === 'imagem' ? {} : { cor: c }), 'corvarios')} /></div>
        </>
      )}
      <Deslizar rotulo="Transparência" valor={Math.round(els[0].opacidade * 100)} min={0} max={100} sufixo="%" aoMudar={(n) => mudar(() => ({ opacidade: n / 100 }), 'opvarios')} />
    </div>
  );
}
