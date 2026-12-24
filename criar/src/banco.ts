// Banco de fotos e vídeos grátis (Pixabay, uso livre, sem crédito obrigatório).
// A busca passa pelo n8n da Euforia, que guarda a chave do Pixabay: a chave nunca fica nesta página.
const BASE = 'https://n8n.grupoeuforia.tech/webhook/elfig-banco';

export type ItemBanco = { id: number; tipo: 'foto' | 'video'; tags: string; mini: string; previa?: string; grande: string; medio?: string; w: number; h: number; dur?: number; autor: string };

export async function buscarNoBanco(tipo: 'foto' | 'video', q: string, pagina = 1, extra: Record<string, string> = {}): Promise<{ total: number; itens: ItemBanco[] }> {
  const u = new URL(BASE + '-busca');
  u.search = new URLSearchParams({ tipo, q, pagina: String(pagina), ...extra }).toString();
  const r = await fetch(u.toString());
  if (!r.ok) throw new Error('o banco não respondeu (' + r.status + ')');
  return r.json();
}

// baixa pelo n8n (o Pixabay não deixa o navegador pegar o arquivo direto)
export async function baixarDoBanco(url: string): Promise<Blob> {
  const r = await fetch(BASE + '-arquivo?url=' + encodeURIComponent(url));
  if (!r.ok) throw new Error('não consegui baixar (' + r.status + ')');
  return r.blob();
}
