import React, { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './estilo.css';
import logo from './logo-claro.svg';
import { LogoCut, LogoElfig, useIconeDaAba } from './logos';
import { FORMATOS } from './marca';
import { listarProjetos, ler, guardar, apagarProjeto, limparEsquecidos, espacoUsado, carregarFontesGuardadas, Resumo, baixar, novoId } from './armazem';
import { novaArte, Arte } from './arte/modelo';
import { MODELOS } from './arte/modelos';
import { carregarFontesDe, desenharPagina, esperarImagens, srcsDaPagina } from './arte/render';
import EditorArte from './arte/EditorArte';
import { Aviso, registrarAviso, recarregarCoresMarca, escolherArquivos, avisar, Icone, prepararFoto } from './ui';
import { tirarFundoPessoa, pngSemFundo } from './arte/recorte';
import { desempacotarVideos } from './arte/video-card';
import { acabouDeAtualizar, semTrocar, telaAtual, trocar, useVersaoNova, voltarPara } from './atualizar';
import JSZip from 'jszip';

const EditorVideo = lazy(() => import('./video/EditorVideo'));

type Tela = { t: 'inicio' } | { t: 'arte'; doc: Arte; onde?: number } | { t: 'video'; doc: any; onde?: number } | { t: 'fundo' };

// arquivo "editável para o cliente": a arte vem dentro do próprio HTML
function projetoEmbutido(): any | null {
  const el = document.getElementById('euforia-projeto');
  if (!el) return null;
  try {
    const j = JSON.parse(el.textContent || '');
    return j.projeto ? { ...j.projeto, videosJunto: j.videos } : null;
  } catch {
    return null;
  }
}

function App() {
  const [tela, setTela] = useState<Tela>({ t: 'inicio' });
  useEffect(() => {
    const { videosJunto, ...p } = projetoEmbutido() || ({} as any);
    if (!p.tipo) {
      // a página trocou de versão sozinha: volta para o projeto que estava aberto
      const v = voltarPara();
      if (acabouDeAtualizar()) setTimeout(() => avisar('Atualizado para a versão nova.', 4000), 300);
      if (v) ler<any>('projetos', v.id).then((doc) => doc && setTela({ t: doc.tipo === 'video' ? 'video' : 'arte', doc, onde: v.onde }));
      return;
    }
    // se o cliente já editou neste PC, abre a versão dele; senão, a que veio no arquivo
    ler<any>('projetos', p.id).then(async (salvo) => {
      const doc = salvo && salvo.atualizado >= p.atualizado ? salvo : p;
      await desempacotarVideos(videosJunto);
      if (doc === p) await guardar('projetos', p.id, p);
      setTela(doc.tipo === 'video' ? { t: 'video', doc } : { t: 'arte', doc });
    });
  }, []);
  const versaoNova = useVersaoNova();
  useEffect(() => {
    // os editores se registram sozinhos
    if (tela.t === 'inicio') telaAtual('inicio');
    if (tela.t === 'fundo') telaAtual('ocupada');
  }, [tela.t]);
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => {
    registrarAviso(setAviso);
    carregarFontesGuardadas();
    recarregarCoresMarca();
  }, []);

  return (
    <>
      {tela.t === 'inicio' && <Inicio abrir={setTela} />}
      {tela.t === 'arte' && <EditorArte inicial={tela.doc} onde={tela.onde} aoSair={() => setTela({ t: 'inicio' })} />}
      {tela.t === 'video' && (
        <Suspense fallback={<div className="carregando">Abrindo o editor de vídeo…</div>}>
          <EditorVideo inicial={tela.doc} onde={tela.onde} aoSair={() => setTela({ t: 'inicio' })} />
        </Suspense>
      )}
      {tela.t === 'fundo' && <TirarFundoRapido aoSair={() => setTela({ t: 'inicio' })} />}
      {versaoNova && (tela.t === 'arte' || tela.t === 'video') && (
        <button className="versao-nova" title="Guarda o projeto e volta para este mesmo ponto"
          onClick={async () => {
            (document.activeElement as HTMLElement)?.blur();
            await new Promise((ok) => setTimeout(ok, 50));
            if (!(await trocar())) avisar('Espere terminar o que está rodando e clique de novo.', 4000);
          }}>
          <b>Versão nova</b> Atualizar agora
        </button>
      )}
      <Aviso texto={aviso} />
    </>
  );
}

const FORMATOS_VIDEO = [
  { id: 'v916', nome: 'Short / Reels / TikTok', w: 1080, h: 1920 },
  { id: 'v169', nome: 'Vídeo do YouTube', w: 1920, h: 1080 },
  { id: 'v11', nome: 'Quadrado', w: 1080, h: 1080 },
  { id: 'v45', nome: 'Feed 4:5', w: 1080, h: 1350 },
];

// caixa da miniatura na proporção certa, sempre cabendo em 96 px de altura
const Moldura = ({ w, h, classe = '', children }: { w: number; h: number; classe?: string; children?: React.ReactNode }) => (
  <div className="caixa-prev">
    <div className={'forma-prev ' + classe} style={{ aspectRatio: `${w}/${h}`, width: `min(100%, ${(96 * w) / h}px)` }}>{children}</div>
  </div>
);

// miniatura do formato com um modelo de verdade dentro
function PreviaFormato({ id, w, h }: { id: string; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const modelo = MODELOS.find((m) => m.formato === id) || MODELOS.find((m) => m.formato === (id === 'story' ? 'capa-short' : id));
  useEffect(() => {
    if (!modelo) return;
    let vivo = true;
    const a = modelo.criar();
    const pg = a.paginas[0];
    Promise.all([carregarFontesDe([pg]), esperarImagens(srcsDaPagina(pg))]).then(() => {
      const c = ref.current;
      if (!vivo || !c) return;
      const s = 240 / Math.max(a.largura, a.altura);
      c.width = Math.round(a.largura * s);
      c.height = Math.round(a.altura * s);
      const ctx = c.getContext('2d')!;
      ctx.scale(s, s);
      desenharPagina(ctx, pg, a.largura, a.altura);
    });
    return () => { vivo = false; };
  }, []);
  return (
    <Moldura w={w} h={h} classe={modelo ? 'com-arte' : 'prev-' + id}>
      {modelo ? <canvas ref={ref} /> : id === 'perfil' ? (
        <svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#ff6518" /><circle cx="50" cy="40" r="17" fill="#120600" /><path d="M16 100a34 32 0 0 1 68 0z" fill="#120600" /></svg>
      ) : id === 'a4' ? (
        <svg viewBox="0 0 100 141"><rect width="100" height="141" fill="#f2efea" /><rect x="12" y="16" width="52" height="9" fill="#ff6518" /><path d="M12 42h76M12 54h76M12 66h60M12 86h76M12 98h76M12 110h44" stroke="#9a968f" strokeWidth="4" /></svg>
      ) : (
        <svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#f2efea" /><rect x="12" y="20" width="16" height="4" fill="#ff6518" /><path d="M12 40h70M12 54h76M12 68h48" stroke="#050505" strokeWidth="9" /></svg>
      )}
    </Moldura>
  );
}

function Inicio({ abrir }: { abrir: (t: Tela) => void }) {
  useIconeDaAba('inicio');
  const [projetos, setProjetos] = useState<Resumo[]>([]);
  const [filtro, setFiltro] = useState<'todos' | 'arte' | 'video'>('todos');
  const [busca, setBusca] = useState('');
  const [livre, setLivre] = useState({ w: 1080, h: 1080, aberto: false });
  const recarregar = () => listarProjetos().then(setProjetos);
  const [ocupado, setOcupado] = useState(0);
  useEffect(() => {
    recarregar();
    limparEsquecidos().catch(() => null).then(espacoUsado).then(setOcupado);
  }, []);

  const abrirProjeto = async (id: string) => {
    const p = await ler<any>('projetos', id);
    if (!p) return;
    abrir(p.tipo === 'video' ? { t: 'video', doc: p } : { t: 'arte', doc: p });
  };

  const novaDeFormato = (f: { nome: string; w: number; h: number; id?: string }) => {
    abrir({ t: 'arte', doc: novaArte(f.nome, f.w, f.h) });
  };

  const novoVideo = async (f: { nome: string; w: number; h: number }) => {
    const { novoProjetoVideo } = await import('./video/modelo');
    abrir({ t: 'video', doc: novoProjetoVideo(f.nome, f.w, f.h) });
  };

  const importar = async () => {
    const [f] = await escolherArquivos('.euforia,application/json', false);
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const p = j.projeto;
      if (!p?.tipo) throw new Error();
      p.id = novoId(p.tipo === 'video' ? 'v' : 'a');
      p.atualizado = Date.now();
      await semTrocar(desempacotarVideos(j.videos));
      await guardar('projetos', p.id, p);
      avisar('Projeto importado.');
      recarregar();
    } catch {
      avisar('Esse arquivo não é um projeto do Elfig nem do Euforia Cut.', 4000);
    }
  };

  const lista = projetos.filter((p) => (filtro === 'todos' || p.tipo === filtro) && (!busca || p.nome.toLowerCase().includes(busca.toLowerCase())));

  const cartaoProjeto = (p: Resumo) => (
    <div key={p.id} className="projeto" onClick={() => abrirProjeto(p.id)}>
      <div className="capa">{p.capa ? <img src={p.capa} /> : <span>{p.tipo === 'video' ? '▶' : '▣'}</span>}</div>
      <b>{p.nome}</b>
      <i>
        {p.tipo === 'video' ? 'Vídeo' : 'Arte'} · {p.formato} · {new Date(p.atualizado).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
      </i>
      <div className="acoes-proj">
        <button
          title="Duplicar"
          onClick={async (e) => {
            e.stopPropagation();
            const d = await ler<any>('projetos', p.id);
            d.id = novoId(d.tipo === 'video' ? 'v' : 'a');
            d.nome = d.nome + ' (cópia)'; d.nomeManual = true;
            d.atualizado = Date.now();
            await guardar('projetos', d.id, d);
            recarregar();
          }}
        >
          <Icone n="copiar" />
        </button>
        <button
          title="Apagar"
          onClick={async (e) => {
            e.stopPropagation();
            if (!confirm(`Apagar "${p.nome}"? Não dá para desfazer.`)) return;
            await apagarProjeto(p.id);
            recarregar();
            espacoUsado().then(setOcupado);
          }}
        >
          <Icone n="lixo" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="inicio">
      <header className="topo-inicio">
        <img src={logo} className="logo" alt="Grupo Euforia" />
        <span className="produto">Elfig + Euforia Cut</span>
        <div className="flex1" />
        <button className="btn" onClick={importar}>Abrir projeto recebido (.euforia)</button>
      </header>

      <section className="hero">
        <h1>
          O que vamos <em>criar</em> hoje?
        </h1>
        <p><b>Elfig</b> para as artes, <b>Euforia Cut</b> para os vídeos. Direto no navegador, tudo salvo neste computador.</p>
      </section>

      {projetos.length > 0 && (
        <section className="bloco">
          <div className="titulo-lista">
            <h2>Continue de onde parou</h2>
            {projetos.length > 5 && <button className="link" onClick={() => document.getElementById('todos-projetos')?.scrollIntoView({ behavior: 'smooth' })}>Ver os {projetos.length} projetos</button>}
          </div>
          <div className="projetos recentes">{projetos.slice(0, 5).map(cartaoProjeto)}</div>
        </section>
      )}

      <section className="bloco">
        <h2 className="marca-prod">
          <LogoElfig altura={46} /> <span>artes, thumbs, carrosséis</span>
        </h2>
        <div className="cartoes">
          {FORMATOS.map((f) => (
            <button key={f.id} className="cartao" onClick={() => novaDeFormato(f)}>
              <PreviaFormato id={f.id} w={f.w} h={f.h} />
              <b>{f.nome}</b>
              <i>
                {f.w} × {f.h}
              </i>
            </button>
          ))}
          <button className="cartao" onClick={() => setLivre({ ...livre, aberto: !livre.aberto })}>
            <Moldura w={1} h={1} classe="livre">+</Moldura>
            <b>Tamanho livre</b>
            <i>você escolhe</i>
          </button>
        </div>
        {livre.aberto && (
          <div className="livre-form">
            <label>
              Largura <input type="number" value={livre.w} onChange={(e) => setLivre({ ...livre, w: Number(e.target.value) })} />
            </label>
            <label>
              Altura <input type="number" value={livre.h} onChange={(e) => setLivre({ ...livre, h: Number(e.target.value) })} />
            </label>
            <button className="btn laranja" onClick={() => livre.w > 10 && livre.h > 10 && novaDeFormato({ nome: 'Arte', w: Math.min(8000, livre.w), h: Math.min(8000, livre.h) })}>Criar</button>
          </div>
        )}
      </section>

      <section className="bloco">
        <h2 className="marca-prod">
          <LogoCut altura={42} /> <span>cortes, shorts, legendas</span>
        </h2>
        <div className="cartoes">
          {FORMATOS_VIDEO.map((f) => (
            <button key={f.id} className="cartao video" onClick={() => novoVideo(f)}>
              <Moldura w={f.w} h={f.h} classe="video-prev">
                <Icone n="play" />
                <span>legenda <b>aqui</b></span>
              </Moldura>
              <b>{f.nome}</b>
              <i>
                {f.w} × {f.h}
              </i>
            </button>
          ))}
        </div>
      </section>

      <section className="bloco">
        <h2>
          <Icone n="varinha" /> Ferramentas rápidas
        </h2>
        <div className="cartoes">
          <button className="cartao ferramenta" onClick={() => abrir({ t: 'fundo' })}>
            <b>Tirar fundo de fotos</b>
            <i>Várias de uma vez, baixa em PNG</i>
          </button>
          <button
            className="cartao ferramenta"
            onClick={async () => {
              const [f] = await escolherArquivos('image/*', false);
              if (!f) return;
              const foto = await prepararFoto(f, 6000);
              const { novaImagem } = await import('./arte/modelo');
              const a = novaArte(f.name.replace(/\.[^.]+$/, ''), foto.w, foto.h);
              a.paginas[0].elementos.push(novaImagem(foto.src, foto.w, foto.h));
              abrir({ t: 'arte', doc: a });
            }}
          >
            <b>Cortar ou ajustar uma foto</b>
            <i>Abre a foto no tamanho dela</i>
          </button>
        </div>
      </section>

      {projetos.length > 5 && (
        <section className="bloco" id="todos-projetos">
          <div className="titulo-lista">
            <h2>Todos os projetos</h2>
            <div className="filtros">
              {(['todos', 'arte', 'video'] as const).map((f) => (
                <button key={f} className={filtro === f ? 'ativo' : ''} onClick={() => setFiltro(f)}>
                  {f === 'todos' ? 'Todos' : f === 'arte' ? 'Artes' : 'Vídeos'}
                </button>
              ))}
              <input placeholder="Buscar pelo nome" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
          </div>
          {!lista.length && <p className="vazio">Nenhum projeto com esse filtro.</p>}
          <div className="projetos">
            {lista.map(cartaoProjeto)}
          </div>
        </section>
      )}
      <footer className="rodape">Elfig e Euforia Cut · uso interno do Grupo Euforia{ocupado > 5e7 ? ` · ${ocupado > 1e9 ? (ocupado / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.round(ocupado / 1e6) + ' MB'} guardados neste computador` : ''}</footer>
    </div>
  );
}

type ItemFundo = { nome: string; src: string; png?: Blob; url?: string; erro?: string };

function TirarFundoRapido({ aoSair }: { aoSair: () => void }) {
  const [itens, setItens] = useState<ItemFundo[]>([]);
  const [rodando, setRodando] = useState(false);
  const processar = async (fs: File[]) => {
    const novos: ItemFundo[] = [];
    for (const f of fs) if (f.type.startsWith('image/')) novos.push({ nome: f.name.replace(/\.[^.]+$/, ''), src: (await prepararFoto(f, 3000)).src });
    setItens((x) => [...x, ...novos]);
    setRodando(true);
    for (const it of novos) {
      try {
        const m = await tirarFundoPessoa(it.src);
        it.png = await pngSemFundo(it.src, m);
        it.url = URL.createObjectURL(it.png);
      } catch (e: any) {
        it.erro = e?.message || String(e);
      }
      setItens((x) => [...x]);
    }
    setRodando(false);
  };
  return (
    <div className="inicio fundo-rapido" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); processar([...e.dataTransfer.files]); }}>
      <header className="topo-inicio">
        <button className="btn-ic" onClick={aoSair}><Icone n="voltar" /></button>
        <img src={logo} className="logo" alt="Grupo Euforia" />
        <span className="produto">Tirar fundo</span>
        <div className="flex1" />
        {itens.some((i) => i.png) && (
          <button
            className="btn laranja"
            onClick={async () => {
              const z = new JSZip();
              itens.forEach((i) => i.png && z.file(i.nome + ' (sem fundo).png', i.png));
              baixar(await z.generateAsync({ type: 'blob' }), 'fotos-sem-fundo.zip');
            }}
          >
            Baixar todas (ZIP)
          </button>
        )}
      </header>
      <section className="hero">
        <h1>Tirar fundo de fotos</h1>
        <p>Arraste as fotos aqui ou clique em escolher. Funciona melhor com foto de pessoa, de frente.</p>
        <button className="btn laranja grande" onClick={async () => processar(await escolherArquivos('image/*'))} disabled={rodando}>
          {rodando ? 'Tirando o fundo…' : 'Escolher fotos'}
        </button>
      </section>
      <div className="grade-fundo">
        {itens.map((i, k) => (
          <div key={k} className="item-fundo">
            <div className="xadrez">{i.url ? <img src={i.url} /> : <img src={i.src} className="esmaecida" />}</div>
            <b>{i.nome}</b>
            {i.erro ? <i className="erro">{i.erro}</i> : i.png ? <button className="btn" onClick={() => baixar(i.png!, i.nome + ' (sem fundo).png')}>Baixar PNG</button> : <i>processando…</i>}
          </div>
        ))}
      </div>
    </div>
  );
}

createRoot(document.getElementById('app')!).render(<App />);

if (location.search.includes('depurar')) {
  import('./video/leitor').then((m) => ((window as any).LeitorQuadros = m.LeitorQuadros));
  import('./arte/conferir').then((m) => Object.assign(window, { conferir: m.conferir, MODELOS }));
}
