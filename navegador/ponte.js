// Ponte do Euforia Cronos com a diretoria, pela pasta do Drive (mesmo jeito do Euforia Robô: sem webhook, sem senha).
//   EUFORIA MEDIA\00 - SHORTS IA (MÁQUINA)\CRONOS\
//     avisos\<id>.json      aviso da diretoria: {"id","para":"todos|ismael|romulo|<nome do PC>","titulo","texto",
//                           "cliente","link","urgente":true,"de":"Diretoria","criado":"2026-12-24T09:00:00-03:00","expira":"..."}
//     lidos\<id>--<pessoa>.json   quem leu e quando (a diretoria vê quem confirmou)
//     atividade\<pessoa>\<AAAA-MM-DD>--<pc>.jsonl   registro de uso: troca de página e 1 linha por minuto
//     pcs\<pessoa>--<pc>.json     batida do navegador (versão, PC, página, última atividade) a cada 2 min
// O registro guarda só endereço (sem ?parâmetros), título, horário, se a janela estava em foco e segundos parados.
// Nunca grava o que se digita, senhas, conteúdo das páginas nem prints.
//
// O Drive pode demorar ou nem estar aberto (o Cronos abre junto com o Windows, muitas vezes antes dele). Por isso tudo
// aqui é assíncrono (o navegador nunca espera o disco) e o que não coube no Drive fica em Documentos\Euforia Cronos e
// sobe sozinho quando ele aparece.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const PASTAS = ['avisos', 'lidos', 'atividade', 'pcs'];
const LOCAL = process.env.NAV_LOCAL || path.join(os.homedir(), 'Documents', 'Euforia Cronos');
const TICK = Number(process.env.NAV_AVISOS_MS || 15000);
const DESPEJO = Number(process.env.NAV_DESPEJO_MS || 5 * 60000);

let drive = null, CFG = null, arqCfg = null, versao = '?', ocioso = () => 0, aoMudar = () => {};
let pag = { url: '', titulo: '', desde: Date.now() }, emFoco = true;
let lista = [], retrato = '';          // avisos válidos para esta pessoa
let linhas = [];                       // registro de uso ainda não gravado: { dia, texto }
const cache = new Map();               // arquivo de aviso → { marca, dados } (só relê o que mudou)
const lidosAqui = new Set();
const timers = [];

const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const PC = slug(os.hostname());
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife' }).format(new Date());
const limpaUrl = (u) => { try { const x = new URL(u); return x.protocol === 'file:' ? 'inicio' : x.origin + x.pathname; } catch { return ''; } };
const existe = (p) => fsp.access(p).then(() => true, () => false);

/* ------------------------------------------------------------ pasta */

/** A pasta do Drive neste PC, ou null se o Drive não está aberto. */
async function acharDrive() {
  if (process.env.NAV_PASTA) return (await existe(process.env.NAV_PASTA)) ? process.env.NAV_PASTA : null;
  if (process.platform !== 'win32') return null;
  for (const l of 'GDEFHIJKLMNOPQRSTUVWXYZ') for (const d of ['Drives compartilhados', 'Shared drives']) {
    const mae = `${l}:\\${d}\\EUFORIA MEDIA\\00 - SHORTS IA (MÁQUINA)`;
    if (await existe(mae)) return path.join(mae, 'CRONOS');
  }
  return null;
}
async function conferirDrive() {
  if (drive && await existe(drive)) return;
  const antes = drive;
  drive = await acharDrive();
  if (drive) {
    for (const s of PASTAS) await fsp.mkdir(path.join(drive, s), { recursive: true });
    await subirGuardado().catch((e) => log('subir guardado: ' + e.message));
  }
  if (!!antes !== !!drive) { log(drive ? `ligado ao Drive: ${drive}` : 'Drive fora do ar; guardando neste PC'); aoMudar(); }
}
/** O que ficou guardado neste PC enquanto o Drive não estava aberto vai para lá (e sai daqui só depois de gravado). */
async function subirGuardado() {
  for (const n of await fsp.readdir(path.join(LOCAL, 'lidos')).catch(() => [])) {
    const de = path.join(LOCAL, 'lidos', n);
    await fsp.copyFile(de, path.join(drive, 'lidos', n)); await fsp.unlink(de);
  }
  for (const p of await fsp.readdir(path.join(LOCAL, 'atividade')).catch(() => [])) {
    for (const n of await fsp.readdir(path.join(LOCAL, 'atividade', p)).catch(() => [])) {
      const de = path.join(LOCAL, 'atividade', p, n);
      await fsp.mkdir(path.join(drive, 'atividade', p), { recursive: true });
      await fsp.appendFile(path.join(drive, 'atividade', p, n), await fsp.readFile(de)); await fsp.unlink(de);
    }
  }
}

/* ------------------------------------------------------------ configuração (neste PC) */

function config() {
  if (CFG) return CFG;
  arqCfg = path.join(require('electron').app.getPath('userData'), 'config.json');
  try { CFG = JSON.parse(fs.readFileSync(arqCfg, 'utf8')); } catch { CFG = {}; }
  return CFG;
}
function configurar(pessoa) {
  config();
  CFG = { ...CFG, pessoa: String(pessoa || '').trim().slice(0, 40), aceite: new Date().toISOString(), pc: os.hostname() };
  fs.mkdirSync(path.dirname(arqCfg), { recursive: true });
  fs.writeFileSync(arqCfg, JSON.stringify(CFG, null, 2));
  registrar({ evento: 'aceite', texto: 'aceitou o aviso de registro de uso do navegador de trabalho' });
  despejar(); lerAvisos();
}

/** Diário técnico, neste PC (não vai para o Drive). */
function log(m) {
  const arq = path.join(require('electron').app.getPath('userData'), 'cronos.log');
  fsp.appendFile(arq, `${new Date().toISOString()} ${m}\n`).catch(() => {});
}

/* ------------------------------------------------------------ registro de uso */

function registrar(o) {
  const p = config().pessoa; if (!p) return;
  linhas.push({ dia: hoje(), texto: JSON.stringify({ hora: new Date().toISOString(), pessoa: p, pc: os.hostname(), ...o }) + '\n' });
}
const porDia = (ls) => ls.reduce((m, l) => m.set(l.dia, (m.get(l.dia) || '') + l.texto), new Map());
const arqAtividade = (raiz, dia) => path.join(raiz, 'atividade', slug(config().pessoa), `${dia}--${PC}.jsonl`);

let despejando = false;
/** Grava o registro acumulado: no Drive se der, senão neste PC. */
async function despejar() {
  if (despejando || !linhas.length) return;
  despejando = true;
  const lote = linhas; linhas = [];
  try {
    for (const [dia, texto] of porDia(lote)) {
      let ok = false;
      for (const raiz of [drive, LOCAL].filter(Boolean)) {
        const arq = arqAtividade(raiz, dia);
        try { await fsp.mkdir(path.dirname(arq), { recursive: true }); await fsp.appendFile(arq, texto); ok = true; break; } catch {}
      }
      if (!ok) linhas.unshift(...lote.filter((l) => l.dia === dia));
    }
  } finally { despejando = false; }
}
function pagina(url, titulo) {
  const u = limpaUrl(url);
  if (!u || u === pag.url) return;
  registrar({ evento: 'pagina', url: u, titulo: String(titulo || '').slice(0, 120), antes: pag.url, segundos_antes: Math.round((Date.now() - pag.desde) / 1000) });
  pag = { url: u, titulo, desde: Date.now() };
}
function foco(f) { emFoco = f; }
function minuto() {
  const parado = Math.round(ocioso());
  registrar({ evento: 'minuto', url: pag.url, foco: emFoco, parado_seg: parado, ativo: emFoco && parado < 120 });
}
async function batida(aberto = true) {
  if (!drive || !config().pessoa) return;
  await fsp.writeFile(path.join(drive, 'pcs', `${slug(config().pessoa)}--${PC}.json`), JSON.stringify({
    pessoa: config().pessoa, pc: os.hostname(), versao, aberto, pagina: pag.url, foco: emFoco, parado_seg: Math.round(ocioso()), batida: new Date().toISOString() }, null, 2)).catch(() => {});
}

/* ------------------------------------------------------------ avisos */

function paraMim(a) {
  const alvo = [].concat(a.para || 'todos').map(slug);
  const eu = [slug(config().pessoa), PC];
  return alvo.includes('todos') || alvo.some((x) => x && eu.includes(x));
}
async function lidosDeMim() {
  const fim = `--${slug(config().pessoa)}.json`, s = new Set(lidosAqui);
  for (const raiz of [drive, LOCAL].filter(Boolean))
    for (const n of await fsp.readdir(path.join(raiz, 'lidos')).catch(() => [])) if (n.endsWith(fim)) s.add(n.slice(0, -fim.length));
  return s;
}
async function lerAviso(n) {
  const arq = path.join(drive, 'avisos', n);
  const st = await fsp.stat(arq), marca = `${st.mtimeMs}:${st.size}`;
  if (cache.get(n)?.marca !== marca) {
    const a = JSON.parse(await fsp.readFile(arq, 'utf8')); // pela metade (ainda sincronizando) dá erro aqui e fica para a próxima
    if (!a || typeof a !== 'object') throw new Error('aviso inválido');
    cache.set(n, { marca, dados: { ...a, id: slug(a.id || n.replace(/\.json$/, '')), criado: a.criado || st.mtime.toISOString(),
      link: /^https?:\/\//i.test(a.link || '') ? a.link : '' } });
  }
  return cache.get(n).dados;
}
let lendo = false;
async function lerAvisos() {
  if (lendo || !drive || !config().aceite) return;
  lendo = true;
  try {
    const nomes = (await fsp.readdir(path.join(drive, 'avisos'))).filter((x) => x.endsWith('.json'));
    const lidos = await lidosDeMim(), novos = [];
    for (const n of nomes) {
      const a = await lerAviso(n).catch(() => null);
      if (!a || !paraMim(a) || (a.expira && new Date(a.expira) < new Date())) continue;
      novos.push({ ...a, lido: lidos.has(a.id) || lidosAqui.has(a.id) });
    }
    for (const n of cache.keys()) if (!nomes.includes(n)) cache.delete(n);
    lista = novos.sort((x, y) => new Date(y.criado) - new Date(x.criado)).slice(0, 60);
    const r = JSON.stringify(lista);
    if (r !== retrato) { retrato = r; aoMudar(); }
  } catch (e) { log('avisos: ' + e.message); }
  finally { lendo = false; }
}
async function marcarLido(id) {
  const p = config().pessoa; if (!p || lidosAqui.has(id)) return;
  lidosAqui.add(id);
  lista = lista.map((a) => (a.id === id ? { ...a, lido: true } : a)); retrato = JSON.stringify(lista);
  registrar({ evento: 'aviso_lido', aviso: id });
  aoMudar();
  const n = `${slug(id)}--${slug(p)}.json`, texto = JSON.stringify({ aviso: id, pessoa: p, pc: os.hostname(), lido: new Date().toISOString() });
  for (const raiz of [drive, LOCAL].filter(Boolean)) {
    try { await fsp.mkdir(path.join(raiz, 'lidos'), { recursive: true }); await fsp.writeFile(path.join(raiz, 'lidos', n), texto); return; } catch {}
  }
}

/* ------------------------------------------------------------ ciclo */

let rodando = false;
async function ciclo() {
  if (rodando) return; rodando = true;
  try { await conferirDrive(); await lerAvisos(); } catch (e) { log('ciclo: ' + e.message); } finally { rodando = false; }
}
async function iniciar(o) {
  versao = o.versao || versao; ocioso = o.ocioso || ocioso; aoMudar = o.aoMudar || aoMudar;
  log(`Cronos ${versao} aberto`);
  registrar({ evento: 'abriu', versao });
  timers.push(setInterval(ciclo, TICK), setInterval(minuto, 60000), setInterval(despejar, DESPEJO), setInterval(batida, 120000));
  await ciclo();
  await despejar(); await batida();
}
let parado = false;
/** Fechando: grava o que falta. Neste PC (rápido e certo); sobe para o Drive na próxima abertura se ele não responder. */
async function parar() {
  if (parado) return; parado = true;
  for (const t of timers) clearInterval(t);
  registrar({ evento: 'fechou', url: pag.url });
  await Promise.race([Promise.all([despejar(), batida(false)]), new Promise((r) => setTimeout(r, 3000))]);
}
/** O Windows está desligando: não dá tempo de esperar o Drive. */
function pararJa() {
  if (parado || !config().pessoa) return; parado = true;
  registrar({ evento: 'fechou', url: pag.url });
  for (const [dia, texto] of porDia(linhas)) { try { const a = arqAtividade(LOCAL, dia); fs.mkdirSync(path.dirname(a), { recursive: true }); fs.appendFileSync(a, texto); } catch {} }
}

module.exports = { iniciar, parar, pararJa, config, configurar, pagina, foco, avisos: () => lista, marcarLido, log, ligado: () => !!drive, slug };
