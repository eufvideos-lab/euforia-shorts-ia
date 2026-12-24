import React, { useEffect, useState } from 'react';
import { CORES_PADRAO } from './marca';
import { todos } from './armazem';

export function Num({ valor, aoMudar, min, max, passo = 1, sufixo, largura = 64 }: { valor: number; aoMudar: (n: number) => void; min?: number; max?: number; passo?: number; sufixo?: string; largura?: number }) {
  const [txt, setTxt] = useState(String(Math.round(valor * 100) / 100));
  useEffect(() => setTxt(String(Math.round(valor * 100) / 100)), [valor]);
  const fim = () => {
    let n = parseFloat(txt.replace(',', '.'));
    if (isNaN(n)) n = valor;
    if (min != null) n = Math.max(min, n);
    if (max != null) n = Math.min(max, n);
    aoMudar(n);
  };
  return (
    <span className="num">
      <input
        style={{ width: largura }}
        value={txt}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={fim}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const d = (e.key === 'ArrowUp' ? 1 : -1) * passo * (e.shiftKey ? 10 : 1);
            let n = valor + d;
            if (min != null) n = Math.max(min, n);
            if (max != null) n = Math.min(max, n);
            aoMudar(n);
          }
        }}
      />
      {sufixo && <i>{sufixo}</i>}
    </span>
  );
}

export function Deslizar({ rotulo, valor, aoMudar, min, max, passo = 1, sufixo = '' }: { rotulo: string; valor: number; aoMudar: (n: number) => void; min: number; max: number; passo?: number; sufixo?: string }) {
  return (
    <label className="deslizar">
      <span>{rotulo}</span>
      <input type="range" min={min} max={max} step={passo} value={valor} onChange={(e) => aoMudar(parseFloat(e.target.value))} />
      <b>
        {Math.round(valor * 10) / 10}
        {sufixo}
      </b>
    </label>
  );
}

let coresMarca: string[] = [];
export async function recarregarCoresMarca() {
  const m = await todos<any>('marcas');
  coresMarca = [...new Set(m.flatMap((x) => x.valor.cores || []))];
}

export function Cor({ valor, aoMudar, rotulo }: { valor: string; aoMudar: (c: string) => void; rotulo?: string }) {
  const [aberto, setAberto] = useState(false);
  const hex = /^#[0-9a-f]{6}$/i.test(valor) ? valor : '#000000';
  return (
    <span className="cor">
      {rotulo && <span className="rot">{rotulo}</span>}
      <button className="amostra" style={{ background: valor }} onClick={() => setAberto(!aberto)} title={valor} />
      {aberto && (
        <div className="paleta" onMouseLeave={() => setAberto(false)}>
          <div className="grade">
            {[...coresMarca, ...CORES_PADRAO].map((c, i) => (
              <button key={c + i} style={{ background: c }} title={c} onClick={() => { aoMudar(c); setAberto(false); }} />
            ))}
          </div>
          <div className="linha">
            <input type="color" value={hex} onChange={(e) => aoMudar(e.target.value)} />
            <input className="hex" value={valor} onChange={(e) => aoMudar(e.target.value)} />
          </div>
        </div>
      )}
    </span>
  );
}

export function Alternar({ ligado, aoMudar, rotulo }: { ligado: boolean; aoMudar: (b: boolean) => void; rotulo: string }) {
  return (
    <label className="alternar">
      <input type="checkbox" checked={ligado} onChange={(e) => aoMudar(e.target.checked)} />
      <span>{rotulo}</span>
    </label>
  );
}

export function Aviso({ texto }: { texto: string | null }) {
  if (!texto) return null;
  return <div className="aviso-flutuante">{texto}</div>;
}

let mostrarAviso: (t: string | null) => void = () => {};
export function registrarAviso(fn: (t: string | null) => void) {
  mostrarAviso = fn;
}
let tAviso: any;
export function avisar(t: string, ms = 2600) {
  mostrarAviso(t);
  clearTimeout(tAviso);
  if (ms) tAviso = setTimeout(() => mostrarAviso(null), ms);
}

export function Icone({ n }: { n: string }) {
  const P: Record<string, string> = {
    modelos: 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z',
    texto: 'M4 5h16M12 5v15M8 20h8',
    fotos: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5a1.5 1.5 0 1 0 0-.01',
    elementos: 'M12 3l2.4 5.6 6.1.6-4.6 4 1.4 6-5.3-3.2-5.3 3.2 1.4-6-4.6-4 6.1-.6z',
    formas: 'M4 4h7v7H4zM17.5 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM12 20l4-7 4 7z',
    marca: 'M12 3a9 9 0 1 0 0 18c1 0 1.5-.7 1.5-1.5 0-1.2-1-1.3-1-2.5 0-1 .8-1.5 1.8-1.5H17a4 4 0 0 0 4-4c0-4.7-4-8.5-9-8.5zM7.5 11.5h.01M10 7.5h.01M15 7.5h.01',
    camadas: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
    desfazer: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
    refazer: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
    baixar: 'M12 3v12M7 10l5 5 5-5M4 20h16',
    voltar: 'M15 18l-6-6 6-6',
    lixo: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    copiar: 'M8 8h12v12H8zM4 16V4h12',
    olho: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    cadeado: 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4',
    mais: 'M12 5v14M5 12h14',
    cima: 'M12 19V5M6 11l6-6 6 6',
    baixo: 'M12 5v14M6 13l6 6 6-6',
    tesoura: 'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8.1 8.1L20 20M8.1 15.9L20 4',
    play: 'M7 4l13 8-13 8z',
    pausa: 'M7 4h4v16H7zM14 4h4v16h-4z',
    musica: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    video: 'M3 6h13v12H3zM16 10l5-3v10l-5-3',
    varinha: 'M4 20L15 9M14 4v3M19 9h-3M17.5 5.5l-2 2M9 4l.5 1.5M20 14l-1.5-.5',
    pincel: 'M18 3l3 3-9 9-3-3zM9 12l-2 2c-2 0-3 1.5-3 3s-1 2-2 2c2 1 6 1 7-2l2-2',
    corte: 'M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14',
  };
  return (
    <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={P[n] || ''} />
    </svg>
  );
}

export function escolherArquivos(aceita: string, multiplos = true): Promise<File[]> {
  return new Promise((ok) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = aceita;
    i.multiple = multiplos;
    i.onchange = () => ok([...(i.files || [])]);
    i.click();
  });
}

// Lê a foto, vira dataURL e reduz se for enorme (deixa o editor leve sem perder qualidade para thumb e banner).
export async function prepararFoto(f: Blob, max = 3200): Promise<{ src: string; w: number; h: number }> {
  const url = URL.createObjectURL(f);
  const img = await new Promise<HTMLImageElement>((ok, erro) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => erro(new Error(/hei[cf]$/i.test((f as File).name || '') || /hei[cf]/.test(f.type) ? 'foto do iPhone em HEIC: o navegador não abre. Mande como JPG (no WhatsApp ela já vai em JPG).' : 'Não consegui abrir essa imagem.'));
    i.src = url;
  });
  let w = img.naturalWidth, h = img.naturalHeight;
  const s = Math.min(1, max / Math.max(w, h));
  const png = /png|webp|gif|svg/.test(f.type);
  w = Math.round(w * s);
  h = Math.round(h * s);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(img, 0, 0, w, h);
  URL.revokeObjectURL(url);
  return { src: c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.92), w, h };
}
