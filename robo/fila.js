// Fila de tarefas do robô pela pasta do Drive (sem webhook, sem senha): quem pede (n8n, painel, Claude) grava um
// .json em ROBO/fila; o robô pega o mais antigo, move para ROBO/fazendo, executa e grava o resultado em ROBO/feito.
// Como a pasta é do Drive compartilhado, o pedido chega no PC sozinho pelo Drive para computador.
const fs = require('node:fs');
const path = require('node:path');

function candidatas() {
  const out = [];
  if (process.env.ROBO_PASTA) out.push(process.env.ROBO_PASTA);
  if (process.platform === 'win32') {
    for (const l of ['G', ...'DEFHIJKLMNOPQRSTUVWXYZ'.split('')])
      for (const d of ['Drives compartilhados', 'Shared drives'])
        out.push(`${l}:\\${d}\\EUFORIA MEDIA\\00 - SHORTS IA (MÁQUINA)\\ROBO`);
  }
  out.push(path.join(require('node:os').homedir(), 'Documents', 'Euforia Robo'));
  return out;
}

function raiz() {
  // Prefere a pasta ROBO do Drive; se ela sumiu mas a pasta-mãe da máquina existe, recria ali (nunca cai em Documentos
  // em silêncio quando o Drive está montado).
  const c = candidatas();
  const achada = c.find((p) => fs.existsSync(p)) || c.find((p) => p.endsWith('ROBO') && fs.existsSync(path.dirname(p))) || c.at(-1);
  for (const sub of ['fila', 'fazendo', 'feito', 'prints']) fs.mkdirSync(path.join(achada, sub), { recursive: true });
  return achada;
}

const TIPOS = ['conferir', 'publicar', 'ocultar'];

/** Valida o pedido; devolve a lista de problemas (vazia = ok). */
function validar(t) {
  const erros = [];
  if (!TIPOS.includes(t.tipo)) erros.push(`tipo deve ser ${TIPOS.join('/')}`);
  if (!/^UC[\w-]{22}$/.test(t.canal || '')) erros.push('canal deve ser o ID do canal (UC... com 24 caracteres)');
  if (t.tipo === 'publicar') {
    if (!t.video) erros.push('falta o caminho do vídeo');
    else if (!fs.existsSync(t.video)) erros.push(`vídeo não encontrado no PC: ${t.video}`);
    if (t.thumb && !fs.existsSync(t.thumb)) erros.push(`thumb não encontrada no PC: ${t.thumb}`);
    if (!t.titulo) erros.push('falta o título');
    if ((t.titulo || '').length > 100) erros.push('título passa de 100 caracteres');
    if ((t.descricao || '').length > 5000) erros.push('descrição passa de 5000 caracteres');
    const vis = t.visibilidade || 'privado';
    if (!['privado', 'nao_listado', 'publico', 'agendar'].includes(vis)) erros.push('visibilidade inválida');
    if (vis === 'agendar') {
      const q = new Date(t.quando || '');
      if (isNaN(q)) erros.push('agendar precisa de "quando" (ex.: 2026-12-10T18:00:00-03:00)');
      else if (q - Date.now() < 20 * 60 * 1000) erros.push('"quando" precisa ser ao menos 20 min no futuro');
    }
  }
  if (t.tipo === 'ocultar' && !/^[\w-]{11}$/.test(t.videoId || '')) erros.push('ocultar precisa do videoId (11 caracteres)');
  return erros;
}

/** Próxima tarefa (a mais antiga), já movida para fazendo/. */
function proxima(r) {
  const nomes = fs.readdirSync(path.join(r, 'fila')).filter((n) => n.endsWith('.json')).sort();
  for (const n of nomes) {
    const de = path.join(r, 'fila', n), para = path.join(r, 'fazendo', n);
    try {
      fs.renameSync(de, para);
      const t = JSON.parse(fs.readFileSync(para, 'utf8'));
      t._arquivo = n;
      t.id = t.id || n.replace(/\.json$/, '');
      return t;
    } catch (e) {
      try { fs.writeFileSync(path.join(r, 'feito', n), JSON.stringify({ ok: false, erro: `pedido ilegível: ${e.message}` }, null, 2)); fs.rmSync(para, { force: true }); } catch {}
    }
  }
  return null;
}

function concluir(r, t, resultado) {
  const saida = { id: t.id, tipo: t.tipo, cliente: t.cliente || '', canal: t.canal, quando_feito: new Date().toISOString(), ...resultado, pedido: { ...t, _arquivo: undefined } };
  fs.writeFileSync(path.join(r, 'feito', t._arquivo), JSON.stringify(saida, null, 2));
  fs.rmSync(path.join(r, 'fazendo', t._arquivo), { force: true });
  return saida;
}

/** Ao abrir, o que ficou em fazendo/ (PC desligou no meio) volta como erro para ninguém achar que foi. */
function recuperar(r) {
  for (const n of fs.readdirSync(path.join(r, 'fazendo')).filter((x) => x.endsWith('.json'))) {
    let t = {};
    try { t = JSON.parse(fs.readFileSync(path.join(r, 'fazendo', n), 'utf8')); } catch {}
    t._arquivo = n; t.id = t.id || n.replace(/\.json$/, '');
    concluir(r, t, { ok: false, erro: 'o robô foi fechado no meio; conferir no Studio se o vídeo ficou como rascunho e pedir de novo' });
  }
}

module.exports = { raiz, validar, proxima, concluir, recuperar, TIPOS };
