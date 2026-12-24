// Teste da atualização sozinha, com o Cronos empacotado de verdade e um "repositório" falso local.
//   node teste-atualizar.js   (no Linux sem tela: xvfb-run -a node teste-atualizar.js)
const http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
let pw; try { pw = require('playwright-core'); } catch { pw = require('../robo/node_modules/playwright-core'); }
const { juntar } = require('./empacotar');
const EMBUTIDA = require('./package.json').version, MOTOR = Number(require('electron/package.json').version.split('.')[0]);
const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'cronos-atualiza-')), DADOS = path.join(raiz, 'dados'), PUB = path.join(raiz, 'pub'), APP = path.join(raiz, 'app');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(f, ms, oque) { const fim = Date.now() + ms; while (Date.now() < fim) { try { const v = await f(); if (v) return v; } catch {} await espera(100); } throw new Error('não aconteceu: ' + oque + '\n     ' + diario().split('\n').slice(-6).join('\n     ')); }
const diario = () => { try { return fs.readFileSync(path.join(DADOS, 'cronos.log'), 'utf8').trim(); } catch { return ''; } };
const abertas = () => diario().split('\n').map((l) => /Cronos (\S+) aberto/.exec(l)?.[1]).filter(Boolean);
const estado = () => JSON.parse(fs.readFileSync(path.join(DADOS, 'versoes', 'estado.json')));
const ok = (c, m) => { if (!c) throw new Error(m); };

const site = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x').pathname;
  if (u.startsWith('/pub/')) { try { return r.end(fs.readFileSync(path.join(PUB, path.basename(u)))); } catch { r.writeHead(404); return r.end(); } }
  r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<title>Aba ${u.slice(1)}</title><button id=b>b</button>` + (u === '/envio' ? '<script>addEventListener("beforeunload",e=>{e.preventDefault();e.returnValue="x"})</script>' : ''));
});
async function publicar(versao, { mexer = () => {}, motor = MOTOR, estragar } = {}) {
  fs.rmSync(PUB, { recursive: true, force: true }); fs.mkdirSync(PUB);
  const arquivo = `cronos-${versao}.asar`, p = path.join(PUB, arquivo);
  await juntar(p, (d) => { const j = path.join(d, 'package.json'), k = JSON.parse(fs.readFileSync(j)); fs.writeFileSync(j, JSON.stringify({ ...k, version: versao })); mexer(d); });
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  if (estragar) fs.appendFileSync(p, 'x');
  fs.writeFileSync(path.join(PUB, 'cronos.json'), JSON.stringify({ versao, arquivo, sha256, motor, novidades: 'Teste' }));
}
let app, ui;
async function abrir(env = {}) {
  app = await pw._electron.launch({ executablePath: path.join(APP, path.basename(require('electron'))), args: ['--no-sandbox'], env: { ...process.env, NAV_TESTE: '1', NAV_DADOS: DADOS, NAV_PASTA: path.join(raiz, 'nada'), NAV_LOCAL: path.join(raiz, 'local'), NAV_ATUALIZA: `http://127.0.0.1:${site.address().port}/pub/`, NAV_ATUALIZA_MS: '700', NAV_RESPOSTA: 'seguir', ...env } });
  app.context().on('dialog', () => {});
  await ate(() => (ui = app.windows().find((w) => w.url().includes('/ui/index.html'))), 15000, 'a janela abrir'); await ui.waitForSelector('.aba');
}
/** Fecha só o Cronos deste teste (o que foi reaberto sozinho não é filho deste processo). */
async function fecharTudo() { try { execFileSync('pkill', ['-f', raiz]); } catch {} await espera(900); }
let certos = 0, total = 0;
async function caso(nome, f) { total++; try { await f(); certos++; console.log('ok   ' + nome); } catch (e) { console.log('ERRO ' + nome + '\n     ' + e.message); } await fecharTudo(); }

(async () => {
  await new Promise((r) => site.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${site.address().port}`;
  fs.cpSync(path.dirname(require('electron')), APP, { recursive: true }); fs.rmSync(path.join(APP, 'resources', 'default_app.asar'), { force: true }); await juntar(path.join(APP, 'resources', 'app.asar'));
  fs.mkdirSync(DADOS); fs.writeFileSync(path.join(DADOS, 'config.json'), JSON.stringify({ pessoa: 'Teste', aceite: 'x' }));
  fs.writeFileSync(path.join(DADOS, 'abas.json'), JSON.stringify({ ativa: 1, abas: [{ url: base + '/um', titulo: 'Aba um' }, { url: base + '/dois', titulo: 'Aba dois' }] }));

  await caso('nada publicado (404) ou arquivo adulterado: segue na versão instalada', async () => {
    await abrir(); await ate(() => /cronos\.json: 404/.test(diario()), 6000, 'tentar e seguir'); await publicar('90.0.0', { estragar: true });
    await ate(() => /não confere/.test(diario()), 6000, 'recusar'); ok(await ui.isHidden('#nova'), 'ofereceu versão adulterada'); ok(!fs.existsSync(path.join(DADOS, 'versoes', '90.0.0.asar')), 'guardou');
  });
  await caso('versão nova: baixa, oferece, troca no clique e volta com as abas', async () => {
    await publicar('90.0.1'); await abrir(); await ate(() => ui.isVisible('#nova'), 8000, 'o botão aparecer');
    if (process.env.PRINTS) await ui.screenshot({ path: path.join(process.env.PRINTS, 'atualizar.png') });
    ok(abertas().at(-1) === EMBUTIDA, 'versão errada'); ui.click('#nova').catch(() => {}); await ate(() => abertas().at(-1) === '90.0.1', 12000, 'reabrir na nova');
    await ate(() => estado().tentativas === 0, 9000, 'confirmar'); ok(JSON.parse(fs.readFileSync(path.join(DADOS, 'abas.json'))).abas.length === 2, 'perdeu abas');
  });
  await caso('continua na nova nas próximas aberturas, sem baixar de novo', async () => { await abrir(); ok(abertas().at(-1) === '90.0.1', abertas().at(-1)); await espera(1500); ok(await ui.isHidden('#nova'), 'ofereceu a mesma'); });
  await caso('versão com defeito que nem carrega: volta para a anterior e não insiste', async () => {
    await publicar('90.0.2', { mexer: (d) => fs.writeFileSync(path.join(d, 'main.js'), 'throw new Error("quebrada")') }); await abrir(); await ate(() => ui.isVisible('#nova'), 8000, 'baixar'); const n = abertas().length; ui.click('#nova').catch(() => {});
    await ate(() => abertas().length > n, 15000, 'reabrir'); ok(abertas().at(-1) === '90.0.1', abertas().at(-1)); ok(estado().ruins.includes('90.0.2'), 'não marcou'); await espera(1500); ok(estado().atual.versao === '90.0.1', 'baixou a ruim de novo');
  });
  await caso('versão que abre e cai: 2 tentativas e volta para a anterior', async () => {
    await publicar('90.0.3', { mexer: (d) => fs.writeFileSync(path.join(d, 'main.js'), 'setTimeout(() => process.exit(1), 300)') }); await abrir(); await ate(() => estado().atual.versao === '90.0.3', 8000, 'baixar'); await fecharTudo();
    for (let i = 0; i < 2; i++) { try { execFileSync(path.join(APP, path.basename(require('electron'))), ['--no-sandbox'], { env: { ...process.env, NAV_DADOS: DADOS }, stdio: 'ignore', timeout: 15000 }); } catch {} }
    await abrir(); ok(abertas().at(-1) === '90.0.1', abertas().at(-1)); ok(estado().ruins.includes('90.0.3'), 'não marcou');
  });
  await caso('PC parado: não troca se a página pede para ficar; troca quando está livre', async () => {
    await publicar('90.0.4'); fs.writeFileSync(path.join(DADOS, 'abas.json'), JSON.stringify({ ativa: 0, abas: [{ url: base + '/envio', titulo: 'x' }] }));
    await abrir({ NAV_ATUALIZA_MS: '4000', NAV_PARADO_SEG: '0.01' }); const p = await ate(() => app.windows().find((w) => w.url().endsWith('/envio')), 6000, 'página'); await p.click('#b'); await ate(() => ui.isVisible('#nova'), 9000, 'baixar'); await espera(2500);
    ok(abertas().at(-1) === '90.0.1' && !p.isClosed(), 'trocou com envio aberto'); await fecharTudo();
    fs.writeFileSync(path.join(DADOS, 'abas.json'), JSON.stringify({ ativa: 0, abas: [{ url: base + '/um', titulo: 'x' }] })); await publicar('90.0.5'); await abrir({ NAV_PARADO_SEG: '0.01' }).catch(() => {}); await ate(() => abertas().at(-1) === '90.0.5', 15000, 'trocar sozinho');
  });
  await caso('motor diferente: avisa que precisa do instalador e não baixa', async () => { await publicar('91.0.0', { motor: MOTOR + 1 }); await abrir(); await ate(() => ui.isVisible('#nova'), 8000, 'avisar'); ok(await ui.isDisabled('#nova') && /instalador/.test(await ui.textContent('#nova')), 'texto errado'); });

  site.close(); console.log(`\n${certos}/${total}`); fs.rmSync(raiz, { recursive: true, force: true }); process.exit(certos === total ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
