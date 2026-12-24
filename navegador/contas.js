// Contas de trabalho: cada conta (Google, TikTok, Instagram, LinkedIn) tem a sua própria sessão guardada neste PC, separada
// das outras. A pessoa entra uma vez na página de login do próprio site. O Cronos não vê nem guarda senha: guarda só o
// nome da conta e, no caso do Google, os canais que já foram abertos por ela (contas.json, na pasta de dados deste PC).
const { app, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SERVICOS = {
  google: { entrar: 'https://accounts.google.com/ServiceLogin?continue=' + encodeURIComponent('https://studio.youtube.com/'), casa: 'https://studio.youtube.com/', site: 'https://accounts.google.com', cookie: 'SID' },
  tiktok: { entrar: 'https://www.tiktok.com/login', casa: 'https://www.tiktok.com/tiktokstudio', site: 'https://www.tiktok.com', cookie: 'sessionid' },
  instagram: { entrar: 'https://www.instagram.com/accounts/login/', casa: 'https://www.instagram.com/', site: 'https://www.instagram.com', cookie: 'sessionid' },
  linkedin: { entrar: 'https://www.linkedin.com/login', casa: 'https://www.linkedin.com/feed/', site: 'https://www.linkedin.com', cookie: 'li_at' },
};
const CANAL = /^UC[\w-]{22}$/;
const arq = () => path.join(app.getPath('userData'), 'contas.json');

let lista = null, preparar = () => {}, aoMudar = () => {};
const sessoes = new Map();

function todas() {
  if (!lista) { try { lista = JSON.parse(fs.readFileSync(arq(), 'utf8')).filter((c) => SERVICOS[c.servico] && /^[a-f0-9]{12}$/.test(c.id)); } catch { lista = []; } }
  return lista;
}
function gravar() { fs.writeFileSync(arq() + '.tmp', JSON.stringify(todas(), null, 2)); fs.renameSync(arq() + '.tmp', arq()); aoMudar(); }
const achar = (id) => todas().find((c) => c.id === id);
const limpo = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60);

function criar(nome, servico) {
  if (!SERVICOS[servico] || limpo(nome).length < 2) return null;
  const c = { id: crypto.randomBytes(6).toString('hex'), nome: limpo(nome), servico, canais: [] };
  todas().push(c); gravar(); return c;
}
function renomear(id, nome) { const c = achar(id); if (c && limpo(nome).length >= 2) { c.nome = limpo(nome); gravar(); } }
/** Sai da conta neste PC: apaga a sessão guardada. */
async function remover(id) {
  const c = achar(id); if (!c) return;
  await sessao(id).clearStorageData(); await sessao(id).clearCache();
  lista = todas().filter((x) => x !== c); gravar();
}
function lembrarCanal(id, canal, nome) {
  const c = achar(id); if (!c || !CANAL.test(canal) || !limpo(nome)) return;
  const k = c.canais.find((x) => x.id === canal);
  if (k ? k.nome === limpo(nome) : false) return;
  if (k) k.nome = limpo(nome); else c.canais.push({ id: canal, nome: limpo(nome) });
  c.canais.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')); gravar();
}
function esquecerCanal(id, canal) { const c = achar(id); if (c) { c.canais = c.canais.filter((x) => x.id !== canal); gravar(); } }

function sessao(id) {
  if (!sessoes.has(id)) {
    const s = session.fromPartition('persist:conta-' + id); preparar(s); sessoes.set(id, s);
    const nome = SERVICOS[achar(id)?.servico]?.cookie; let t = null;
    s.cookies.on('changed', (_e, k) => { if (k.name === nome) { clearTimeout(t); t = setTimeout(aoMudar, 400); } });
  }
  return sessoes.get(id);
}
async function logada(c) { const s = SERVICOS[c.servico]; return (await sessao(c.id).cookies.get({ url: s.site, name: s.cookie })).some((k) => k.value); }
async function retrato() { return Promise.all(todas().map(async (c) => ({ ...c, logada: await logada(c).catch(() => false) }))); }
async function endereco(id, canal) {
  const c = achar(id); if (!c) return null;
  if (!(await logada(c))) return SERVICOS[c.servico].entrar;
  return c.servico === 'google' && CANAL.test(canal || '') ? `https://studio.youtube.com/channel/${canal}` : SERVICOS[c.servico].casa;
}
module.exports = { iniciar: (o) => { preparar = o.preparar; aoMudar = o.aoMudar; }, criar, renomear, remover, lembrarCanal, esquecerCanal, sessao, achar, retrato, endereco, canalDe: (u) => /^https:\/\/studio\.youtube\.com\/channel\/(UC[\w-]{22})/.exec(u || '')?.[1] || '' };
