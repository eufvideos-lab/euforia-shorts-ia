// Tudo fica guardado no próprio navegador (IndexedDB): projetos, arquivos (fotos, vídeos), fontes enviadas e modelos.
// Nada sai do computador de quem edita.
const NOME = 'euforia-criar';
const LOJAS = ['projetos', 'arquivos', 'fontes', 'modelos', 'marcas'] as const;
type Loja = (typeof LOJAS)[number];

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((ok, erro) => {
      const r = indexedDB.open(NOME, 1);
      r.onupgradeneeded = () => {
        for (const l of LOJAS) if (!r.result.objectStoreNames.contains(l)) r.result.createObjectStore(l);
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => erro(r.error);
    });
  }
  return dbp;
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, erro) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
}

export async function guardar(loja: Loja, chave: string, valor: any) {
  const d = await db();
  await req(d.transaction(loja, 'readwrite').objectStore(loja).put(valor, chave));
}
export async function ler<T = any>(loja: Loja, chave: string): Promise<T | undefined> {
  const d = await db();
  return req(d.transaction(loja, 'readonly').objectStore(loja).get(chave));
}
export async function apagar(loja: Loja, chave: string) {
  const d = await db();
  await req(d.transaction(loja, 'readwrite').objectStore(loja).delete(chave));
}
export async function todos<T = any>(loja: Loja): Promise<{ chave: string; valor: T }[]> {
  const d = await db();
  const s = d.transaction(loja, 'readonly').objectStore(loja);
  const [chaves, valores] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
  return chaves.map((c, i) => ({ chave: String(c), valor: valores[i] }));
}

export function novoId(prefixo = '') {
  return prefixo + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Resumo de projeto para a tela inicial (o projeto inteiro fica no mesmo registro).
export type Resumo = { id: string; nome: string; tipo: 'arte' | 'video'; atualizado: number; capa?: string; formato: string };

export async function listarProjetos(): Promise<Resumo[]> {
  const t = await todos<any>('projetos');
  return t
    .map(({ valor }) => ({ id: valor.id, nome: valor.nome, tipo: valor.tipo, atualizado: valor.atualizado, capa: valor.capa, formato: `${valor.largura}×${valor.altura}` }))
    .sort((a, b) => b.atualizado - a.atualizado);
}

// Fontes enviadas pela equipe (.ttf/.otf/.woff) voltam a ser carregadas toda vez que o app abre.
export async function carregarFontesGuardadas(): Promise<string[]> {
  const nomes: string[] = [];
  for (const { chave, valor } of await todos<ArrayBuffer>('fontes')) {
    try {
      const f = new FontFace(chave, valor);
      await f.load();
      (document.fonts as any).add(f);
      nomes.push(chave);
    } catch {}
  }
  return nomes;
}

export async function adicionarFonte(arquivo: File): Promise<string> {
  const nome = arquivo.name.replace(/\.(ttf|otf|woff2?)$/i, '').replace(/[-_]+/g, ' ').trim();
  const buf = await arquivo.arrayBuffer();
  const f = new FontFace(nome, buf);
  await f.load();
  (document.fonts as any).add(f);
  await guardar('fontes', nome, buf);
  return nome;
}

export function baixar(blob: Blob, nome: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export function lerComoDataURL(arquivo: Blob): Promise<string> {
  return new Promise((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => erro(r.error);
    r.readAsDataURL(arquivo);
  });
}

export function nomeArquivo(s: string) {
  return (s || 'arte').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9 _-]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'arte';
}

async function chaves(loja: Loja): Promise<string[]> {
  const d = await db();
  return (await req(d.transaction(loja, 'readonly').objectStore(loja).getAllKeys())).map(String);
}

// vídeos, fotos e áudios que um projeto usa (chaves em 'arquivos')
function arquivosDe(p: any): string[] {
  if (p?.tipo === 'video') return (p.midias || []).map((m: any) => 'midia:' + m.id);
  return (p?.paginas || []).flatMap((q: any) => q.elementos.map((e: any) => e.video?.chave).filter(Boolean));
}

async function emUso(): Promise<Set<string>> {
  const s = new Set<string>();
  for (const loja of ['projetos', 'modelos'] as const) for (const { valor } of await todos(loja)) for (const c of arquivosDe(valor)) s.add(c);
  return s;
}

// Apaga o projeto e os vídeos que só ele usava (um projeto duplicado divide os mesmos arquivos).
export async function apagarProjeto(id: string) {
  const p = await ler<any>('projetos', id);
  await apagar('projetos', id);
  const usados = await emUso();
  for (const c of new Set(arquivosDe(p))) if (!usados.has(c)) await apagar('arquivos', c);
}

// Vídeos importados no Euforia Cut que ficaram sem projeto ocupam gigas sem aparecer em lugar nenhum.
// Só mexe nos de mais de 2 dias, para não pegar um projeto que outra aba acabou de começar.
export async function limparEsquecidos() {
  const soltos = (await chaves('arquivos')).filter((c) => c.startsWith('midia:'));
  if (!soltos.length) return;
  const usados = await emUso();
  const limite = Date.now() - 2 * 864e5;
  for (const c of soltos) {
    const quando = parseInt(c.slice(7, 15), 36); // 'midia:m' + data do novoId
    if (!usados.has(c) && quando < limite) await apagar('arquivos', c);
  }
}

// Pede ao navegador para não apagar os projetos quando o disco apertar, e diz quanto está ocupado.
export async function espacoUsado(): Promise<number> {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
    return (await navigator.storage.estimate()).usage || 0;
  } catch {
    return 0;
  }
}
