// Ponte do Navegador Euforia com a diretoria, pela pasta do Drive (mesmo jeito do Euforia Robô: sem webhook, sem senha).
//   EUFORIA MEDIA\00 - SHORTS IA (MÁQUINA)\NAVEGADOR\
//     avisos\<id>.json      aviso da diretoria: {"id","para":"todos|ismael|romulo|<nome do PC>","titulo","texto",
//                           "cliente","link","urgente":true,"de":"Diretoria","criado":"2026-12-24T09:00:00-03:00","expira":"..."}
//     lidos\<id>--<pessoa>.json   quem leu e quando (a diretoria vê quem confirmou)
//     atividade\<pessoa>\<AAAA-MM-DD>.jsonl   registro de uso, 1 linha por troca de página e 1 por minuto ativo
//     pcs\<pessoa>.json     batida do navegador (versão, PC, aberto, última atividade) a cada minuto
// Sem Drive no PC: usa Documentos\Navegador Euforia (mesma estrutura).
// O registro guarda só endereço (sem ?parâmetros), título, horário, se a janela estava em foco e minutos parados.
// Nunca grava o que se digita, senhas, conteúdo das páginas nem prints.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let RAIZ = null, CFG = null, arqCfg = null, versao = '?', ocioso = () => 0;
let pag = { url: '', titulo: '', desde: Date.now() }, emFoco = true;
const timers = [];
let aoAviso = () => {};
let lista = [];        // avisos válidos para esta pessoa
const mostrados = new Set();

function candidatas() {
  const out = [];
  if (process.env.NAV_PASTA) out.push(process.env.NAV_PASTA);
  if (process.platform === 'win32')
    for (const l of ['G', ...'DEFHIJKLMNOPQRSTUVWXYZ'.split('')]) for (const d of ['Drives compartilhados', 'Shared drives'])
      out.push(`${l}:\\${d}\\EUFORIA MEDIA\\00 - SHORTS IA (MÁQUINA)\\NAVEGADOR`);
  out.push(path.join(os.homedir(), 'Documents', 'Navegador Euforia'));
  return out;
}
function raiz() {
  const c = candidatas();
  const r = c.find((p) => fs.existsSync(p)) || c.find((p) => p.endsWith('NAVEGADOR') && fs.existsSync(path.dirname(p))) || c.at(-1);
  for (const s of ['avisos', 'lidos', 'atividade', 'pcs']) fs.mkdirSync(path.join(r, s), { recursive: true });
  return r;
}

const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife' }).format(new Date());
const limpaUrl = (u) => { try { const x = new URL(u); return x.protocol === 'file:' ? 'inicio' : x.origin + x.pathname; } catch { return ''; } };

function config() {
  if (CFG) return CFG;
  const { app } = require('electron');
  arqCfg = path.join(app.getPath('userData'), 'config.json');
  try { CFG = JSON.parse(fs.readFileSync(arqCfg, 'utf8')); } catch { CFG = {}; }
  return CFG;
}
function configurar(pessoa) {
  config();
  CFG = { ...CFG, pessoa: String(pessoa || '').trim().slice(0, 40), aceite: new Date().toISOString(), pc: os.hostname() };
  fs.mkdirSync(path.dirname(arqCfg), { recursive: true });
  fs.writeFileSync(arqCfg, JSON.stringify(CFG, null, 2));
  registrar({ evento: 'aceite', texto: 'aceitou o aviso de registro de uso do navegador de trabalho' });
  lerAvisos();
}

function log(m) { try { fs.appendFileSync(path.join(RAIZ || os.tmpdir(), 'navegador.log'), `${new Date().toISOString()} ${os.hostname()} ${m}\n`); } catch {} }

/* ------------------------------------------------------------ registro de uso */

function registrar(o) {
  const p = config().pessoa; if (!p || !RAIZ) return;
  const dir = path.join(RAIZ, 'atividade', slug(p));
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, `${hoje()}.jsonl`), JSON.stringify({ hora: new Date().toISOString(), pessoa: p, pc: os.hostname(), ...o }) + '\n');
  } catch {}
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
  try {
    fs.writeFileSync(path.join(RAIZ, 'pcs', `${slug(config().pessoa || os.hostname())}.json`), JSON.stringify({
      pessoa: config().pessoa || '', pc: os.hostname(), versao, aberto: true, pagina: pag.url, foco: emFoco, parado_seg: parado, batida: new Date().toISOString() }, null, 2));
  } catch {}
}

/* ------------------------------------------------------------ avisos */

function paraMim(a) {
  const alvo = [].concat(a.para || 'todos').map(slug);
  const eu = [slug(config().pessoa), slug(os.hostname())];
  return alvo.includes('todos') || alvo.some((x) => x && eu.includes(x));
}
function lidosDeMim() {
  const eu = slug(config().pessoa);
  try { return new Set(fs.readdirSync(path.join(RAIZ, 'lidos')).filter((n) => n.endsWith(`--${eu}.json`)).map((n) => n.slice(0, -(`--${eu}.json`).length))); } catch { return new Set(); }
}
function lerAvisos() {
  if (!RAIZ || !config().aceite) return;
  const lidos = lidosDeMim();
  const novos = [];
  for (const n of fs.readdirSync(path.join(RAIZ, 'avisos')).filter((x) => x.endsWith('.json'))) {
    let a; try { a = JSON.parse(fs.readFileSync(path.join(RAIZ, 'avisos', n), 'utf8')); } catch { continue; }
    a.id = slug(a.id || n.replace(/\.json$/, ''));
    if (!paraMim(a)) continue;
    if (a.expira && new Date(a.expira) < new Date()) continue;
    a.lido = lidos.has(a.id);
    a.criado = a.criado || fs.statSync(path.join(RAIZ, 'avisos', n)).mtime.toISOString();
    novos.push(a);
  }
  lista = novos.sort((x, y) => String(y.criado).localeCompare(String(x.criado))).slice(0, 60);
  // Aviso que ainda não foi lido abre grande na tela (uma vez por abertura do navegador; o "Entendi" grava a leitura).
  const p = lista.filter((a) => !a.lido && !mostrados.has(a.id)).sort((x, y) => (y.urgente ? 1 : 0) - (x.urgente ? 1 : 0))[0];
  if (p) { mostrados.add(p.id); aoAviso(p); }
}
function marcarLido(id) {
  const p = config().pessoa; if (!p) return;
  try { fs.writeFileSync(path.join(RAIZ, 'lidos', `${slug(id)}--${slug(p)}.json`), JSON.stringify({ aviso: id, pessoa: p, pc: os.hostname(), lido: new Date().toISOString() })); } catch {}
  const a = lista.find((x) => x.id === id); if (a) a.lido = true;
  registrar({ evento: 'aviso_lido', aviso: id });
}
const proximoUrgente = () => { const a = lista.find((x) => !x.lido && !mostrados.has(x.id)); if (a) mostrados.add(a.id); return a; };

function iniciar(o) {
  versao = o.versao || versao; ocioso = o.ocioso || ocioso;
  RAIZ = raiz();
  log(`navegador ${versao} aberto · pasta ${RAIZ}`);
  registrar({ evento: 'abriu', versao });
  lerAvisos();
  timers.push(setInterval(() => { try { lerAvisos(); } catch (e) { log('avisos: ' + e.message); } }, Number(process.env.NAV_AVISOS_MS || 15000)));
  timers.push(setInterval(minuto, 60000));
}
function parar() { registrar({ evento: 'fechou', url: pag.url }); for (const t of timers) clearInterval(t); }

module.exports = { iniciar, parar, config, configurar, pagina, foco, avisos: () => lista, marcarLido, proximoUrgente, aoChegarAviso: (fn) => { aoAviso = fn; }, log, raiz: () => RAIZ, slug };
