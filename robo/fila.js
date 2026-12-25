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

const TIPOS = ['conferir', 'publicar', 'ocultar', 'canais', 'canal', 'convites', 'duplicados'];

/** "@drive:EUFORIA MEDIA/CLIENTES/.../video.mp4" (vem do n8n) → caminho no PC pelo Drive para computador. */
function resolver(c) {
  if (!c || !String(c).startsWith('@drive:')) return c;
  const resto = String(c).slice(7).split('/').filter(Boolean);
  const bases = [];
  if (process.env.ROBO_DRIVES) bases.push(process.env.ROBO_DRIVES);
  if (process.platform === 'win32') for (const l of ['G', ...'DEFHIJKLMNOPQRSTUVWXYZ'.split('')]) for (const d of ['Drives compartilhados', 'Shared drives']) bases.push(`${l}:\\${d}`);
  for (const b of bases) { const x = path.join(b, ...resto); if (fs.existsSync(x)) return x; }
  // 12/12: o Drive para Windows troca : | ? * " < > por espaço no nome local ("EMPREENDER: A FÉ | BM" → "EMPREENDER  A FÉ   BM").
  // Anda parte por parte e, se o nome exato não existir, compara com o readdir normalizando esses caracteres.
  const norm = (n) => String(n).replace(/[<>:"\\/|?*]/g, ' ').normalize('NFC').toLowerCase().trim();
  for (const b of bases) {
    if (!fs.existsSync(b)) continue;
    let atual = b, ok = true;
    for (const parte of resto) {
      const exato = path.join(atual, parte);
      if (fs.existsSync(exato)) { atual = exato; continue; }
      let achou = '';
      try { achou = fs.readdirSync(atual).find((n) => norm(n) === norm(parte)) || ''; } catch {}
      if (!achou) { ok = false; break; }
      atual = path.join(atual, achou);
    }
    if (ok) return atual;
  }
  return path.join(bases[0] || '', ...resto.map((r) => r.replace(/[<>:"|?*]/g, ' ')));
}

/** Pedido do n8n chega antes do Drive terminar de baixar o vídeo no PC: espera até 60 min. */
function aindaSincronizando(t) {
  if (t.tipo !== 'publicar' || !t.video) return false;
  const idade = Date.now() - (Date.parse(t._criado || '') || Date.now());
  if (idade > 60 * 60 * 1000) return false;
  try {
    if (!fs.existsSync(t.video)) return true;
    if (t.video_tamanho && fs.statSync(t.video).size !== Number(t.video_tamanho)) return true;
    if (t.thumb && !fs.existsSync(t.thumb)) return true;
  } catch { return true; }
  return false;
}

/** A trava do selo liga com um arquivo chamado EXIGIR-SELO na pasta ROBO (sem reinstalar o robô). */
function exigeSelo() {
  try { return fs.existsSync(path.join(raiz(), 'EXIGIR-SELO')); } catch { return false; }
}

/** Selo do Juiz (VIDEO.mp4.selo.json, gravado por longos/juiz.py fechar): vale só para o arquivo exato que foi aprovado.
 *  Devolve o motivo da recusa ou null. */
function semSelo(video) {
  let s;
  try { s = JSON.parse(fs.readFileSync(`${video}.selo.json`, 'utf8')); } catch { return 'vídeo sem o selo do Juiz: passe pelo juiz.py antes de publicar'; }
  if (!s.aprovado || !s.bastidor) return 'selo do Juiz sem a conferência de bastidor: passe de novo pelo juiz.py';
  const MB = 1 << 20, n = fs.statSync(video).size;
  const fd = fs.openSync(video, 'r');
  try {
    const h = require('node:crypto').createHash('sha256');
    for (const ini of [0, Math.max(0, n - MB)]) {
      const b = Buffer.alloc(Math.min(MB, n));
      h.update(b.subarray(0, fs.readSync(fd, b, 0, b.length, ini)));
    }
    if (n !== s.bytes || h.digest('hex') !== s.sha256_pontas) return 'o vídeo mudou depois do selo do Juiz: passe de novo pelo juiz.py';
  } finally { fs.closeSync(fd); }
  return null;
}

/** Valida o pedido; devolve a lista de problemas (vazia = ok). */
function validar(t, cobrarSelo = exigeSelo()) {
  const erros = [];
  t.video = resolver(t.video); t.thumb = resolver(t.thumb);
  if (!TIPOS.includes(t.tipo)) erros.push(`tipo deve ser ${TIPOS.join('/')}`);
  if (t.tipo === 'canais' || t.tipo === 'duplicados') { if (!Array.isArray(t.lista) || !t.lista.length) erros.push('canais precisa de lista [{canal, cliente}]'); else if (t.lista.some((c) => !/^UC[\w-]{22}$/.test(c.canal || ''))) erros.push('lista com canal inválido'); }
  else if (t.tipo === 'convites') { /* não precisa de canal: lê o Gmail da conta do robô */ }
  else if (!/^UC[\w-]{22}$/.test(t.canal || '')) erros.push('canal deve ser o ID do canal (UC... com 24 caracteres)');
  if (t.tipo === 'publicar') {
    if (!t.video) erros.push('falta o caminho do vídeo');
    else if (!fs.existsSync(t.video)) erros.push(`vídeo não encontrado no PC: ${t.video}`);
    else if (cobrarSelo && (t.visibilidade || 'privado') !== 'privado') { const m = semSelo(t.video); if (m) erros.push(m); }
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
  if (t.tipo === 'canal') {
    const im = t.imagens || {};
    for (const k of ['banner', 'foto', 'marca']) if (im[k]) { im[k] = resolver(im[k]); if (!fs.existsSync(im[k])) erros.push(`${k} não encontrado no PC: ${im[k]}`); }
    const pf = t.perfil || {};
    if (!['perfil', 'imagens', 'config', 'padroes', 'playlists'].some((k) => t[k] && Object.keys(t[k]).length)) erros.push('canal precisa de perfil, imagens, config, padroes ou playlists');
    if (pf.nome && String(pf.nome).length > 50) erros.push('nome passa de 50 caracteres');
    if (pf.handle && !/^@?[\w.-]{3,30}$/.test(pf.handle)) erros.push('handle inválido (3 a 30 letras, números, ponto, hífen ou _)');
    if (pf.descricao && String(pf.descricao).length > 1000) erros.push('descrição do canal passa de 1000 caracteres');
    if ((pf.links || []).some((l) => !/^https?:\/\//.test(l.url || ''))) erros.push('link sem URL completa (https://...)');
    if ((t.padroes?.descricao || '').length > 5000) erros.push('descrição padrão passa de 5000 caracteres');
    if ((t.playlists || []).some((p) => !p.titulo || String(p.titulo).length > 150)) erros.push('playlist sem título ou com título longo demais');
  }
  if (t.tipo === 'ocultar' && !/^[\w-]{11}$/.test(t.videoId || '')) erros.push('ocultar precisa do videoId (11 caracteres)');
  return erros;
}

/** Próxima tarefa (a mais antiga), já movida para fazendo/. */
function proxima(r) {
  const nomes = fs.readdirSync(path.join(r, 'fila')).filter((n) => n.endsWith('.json')).sort();
  for (const n of nomes) {
    if ((esperar[n] || 0) > Date.now()) continue;
    const jaFeito = path.join(r, 'feito', n);
    if (fs.existsSync(jaFeito)) {
      // 25/12 (elis-0401-longo): pedido com o mesmo id de um que FALHOU é aceito de novo (o resultado da falha fica guardado).
      // Só o que deu certo (ou foi barrado como duplicado) é descartado, e o descarte fica escrito com o motivo.
      let antes = null; try { antes = JSON.parse(fs.readFileSync(jaFeito, 'utf8')); } catch {}
      if (antes && antes.ok === false && !antes.duplicado) {
        const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
        try { fs.renameSync(jaFeito, path.join(r, 'feito', n.replace(/\.json$/, '') + `.falha-${carimbo}.json`)); } catch {}
      } else {
        let pedido = {}; try { pedido = JSON.parse(fs.readFileSync(path.join(r, 'fila', n), 'utf8')); } catch {}
        const motivo = antes && antes.duplicado ? 'já barrado como duplicado' : 'já feito com sucesso';
        try {
          fs.writeFileSync(path.join(r, 'feito', n.replace(/\.json$/, '') + '.repetido.json'), JSON.stringify({ ...pedido, repetido: true, motivo: `pedido descartado: ${motivo} com este id (feito/${n}). Para fazer de novo, usar um id novo.`, em: new Date().toISOString() }, null, 2));
          fs.rmSync(path.join(r, 'fila', n), { force: true });
        } catch {}
        continue;
      }
    }
    const de = path.join(r, 'fila', n), para = path.join(r, 'fazendo', n);
    try {
      fs.renameSync(de, para);
      const t = JSON.parse(fs.readFileSync(para, 'utf8'));
      t._arquivo = n;
      t.id = t.id || n.replace(/\.json$/, '');
      t._criado = t._criado || fs.statSync(para).birthtime.toISOString();
      return t;
    } catch (e) {
      try { fs.writeFileSync(path.join(r, 'feito', n), JSON.stringify({ ok: false, erro: `pedido ilegível: ${e.message}` }, null, 2)); fs.rmSync(para, { force: true }); } catch {}
    }
  }
  return null;
}

const esperar = {};
/** Devolve o pedido para a fila e só olha de novo daqui a alguns minutos (vídeo ainda sincronizando no Drive). */
function adiar(r, t, minutos = 3) {
  try { fs.renameSync(path.join(r, 'fazendo', t._arquivo), path.join(r, 'fila', t._arquivo)); } catch {}
  esperar[t._arquivo] = Date.now() + minutos * 60 * 1000;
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

module.exports = { raiz, validar, semSelo, proxima, concluir, recuperar, adiar, aindaSincronizando, resolver, TIPOS };
