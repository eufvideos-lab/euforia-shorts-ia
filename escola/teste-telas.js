const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), assert = require('assert');
const { D, AQUI, PRINTS } = process.env;
const psql = (...a) => execFileSync('psql', ['-h', D, '-U', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1', ...a], { encoding: 'utf8' }).trim();
const lit = s => "'" + String(s).replace(/'/g, "''") + "'";
psql('-f', D + '/banco.sql');
fs.writeFileSync(D + '/c.sql', `INSERT INTO escola.conteudo VALUES ('escola', ${lit(fs.readFileSync(AQUI + '/aulas/escola.json', 'utf8'))}::jsonb);`); psql('-f', D + '/c.sql');
const convite = JSON.parse(psql('-c', "SELECT acesso.liberar('Ana Teste','ana@teste.com','Teste',ARRAY['escola'],1)")).convite;
const dona = JSON.parse(psql('-c', "SELECT acesso.liberar('Dona Teste','dona@teste.com',NULL,ARRAY['escola','gestao'],1)")).convite;
const O = 'https://grupoeuforia.com.br';
async function abrir(b, o) {
  const c = await b.newContext(o), p = await c.newPage(); p.erros = []; p.setDefaultTimeout(8000);
  p.on('pageerror', e => p.erros.push(e.message));
  await c.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin === O) { const f = path.join(AQUI, '../paginas', u.pathname.slice(1) + '.html'); return fs.existsSync(f) ? r.fulfill({ contentType: 'text/html', body: fs.readFileSync(f) }) : r.fulfill({ status: 404 }); }
    const m = u.pathname.match(/euforia-(acesso|escola|gestao-acessos)$/);
    if (m) return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: psql('-c', `SELECT ${m[1] === 'gestao-acessos' ? 'acesso.gerir' : m[1] + '.chamar'}(${lit(r.request().postData())}::jsonb)`) });
    return /fonts\.g/.test(u.host) ? r.continue() : r.abort();
  });
  p.foto = (n, full) => p.screenshot({ path: `${PRINTS}/${n}.png`, fullPage: !!full });
  p.larg = async n => assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rolagem lateral: ' + n);
  return p;
}
(async () => {
  const b = await chromium.launch();
  const p = await abrir(b, { viewport: { width: 1360, height: 850 } });
  await p.goto(O + '/legado-digital'); await p.waitForURL(/entrar/); await p.waitForSelector('#em');
  await p.foto('1-entrar');
  await p.fill('#em', 'ana@teste.com'); await p.fill('#se', 'errada'); await p.click('.btn'); await p.waitForSelector('.erro:visible');
  await p.goto('about:blank'); await p.goto(O + '/entrar#c=' + convite); await p.waitForSelector('#s1');
  await p.fill('#s1', 'curta'); await p.fill('#s2', 'curta'); await p.click('.btn'); assert(/8 caracteres/.test(await p.textContent('.erro')));
  await p.fill('#s1', 'senha-boa-1'); await p.fill('#s2', 'senha-boa-1'); await p.foto('2-criar'); await p.click('.btn');
  await p.waitForURL(O + '/escola'); await p.waitForSelector('.hero'); await p.waitForTimeout(600); await p.foto('3-inicio', true); await p.larg('inicio');
  assert.equal(await p.locator('.capa').count(), 7);
  await p.click('.ht .btn'); await p.waitForSelector('.corpo'); await p.foto('4-aula', true);
  await p.click('#ok'); await p.waitForURL(/m1-2/); await p.reload(); await p.waitForSelector('.corpo'); assert.equal(await p.locator('aside .feita').count(), 1);
  await p.goto(O + '/escola#/modulo/m3'); await p.waitForSelector('.mt'); await p.foto('5-modulo');
  await p.goto(O + '/escola#/kit'); await p.waitForSelector('.kc'); await p.foto('6-kit');
  await p.goto(O + '/escola#/aula/gravar'); await p.waitForSelector('.tela iframe');
  await p.goto(O + '/escola#/segundo'); await p.waitForSelector('#n2'); await p.fill('#n2', 'Beto Par'); await p.fill('#e2', 'beto@teste.com'); await p.click('form .btn'); await p.waitForSelector('[data-l]');
  const link = await p.getAttribute('[data-l]', 'data-l'); await p.foto('7-segundo');
  const q = await abrir(b, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await q.goto(link); await q.waitForSelector('#s1'); await q.foto('8-cel-criar'); await q.larg('criar'); await q.fill('#s1', 'outra-senha'); await q.fill('#s2', 'outra-senha'); await q.click('.btn');
  await q.waitForSelector('.hero'); await q.waitForTimeout(400); await q.foto('9-cel-inicio', true); await q.larg('inicio cel');
  for (const [r, s] of [['aula/m3-3', '.corpo'], ['modulo/m5', '.mt'], ['kit', '.kc'], ['canal', '.grade'], ['auloes', '.kc'], ['modulo/m7', '.kc'], ['aovivo', '.cv']]) { await q.goto(O + '/escola#/' + r); await q.waitForSelector(s); await q.larg(r); if (r[0] === 'a') await q.foto('10-cel-aula', true); }
  assert.equal(await q.locator('.menu a').count(), 0, 'convidado não convida');
  await p.click('#av'); await p.click('#sair'); await p.waitForURL(/entrar/); await p.waitForSelector('#em');
  await p.fill('#em', 'ANA@teste.com'); await p.fill('#se', 'senha-boa-1'); await p.click('.btn'); await p.waitForURL(O + '/escola'); await p.waitForSelector('.hero');
  assert.match(await p.textContent('.prog'), /1 de 24/);
  psql('-c', "SELECT acesso.cortar('ana@teste.com')"); await p.reload(); await p.waitForURL(/entrar/);
  // tela de acessos: link da turma, links por pessoa, corte
  const g = await abrir(b, { viewport: { width: 1360, height: 850 } });
  await g.goto(O + '/acessos'); await g.waitForURL(/entrar\?para=gestao/); await g.goto('about:blank');
  await g.goto(O + '/entrar?para=gestao#c=' + dona); await g.waitForSelector('#s1'); await g.fill('#s1', 'senha-dona-1'); await g.fill('#s2', 'senha-dona-1'); await g.click('.btn');
  await g.waitForURL(O + '/acessos'); await g.waitForSelector('#ft');
  await g.fill('#tn', 'Black Euforia'); await g.fill('#tv', '2'); await g.click('#ft .btn'); await g.waitForSelector('#rt pre');
  const turma = (await g.textContent('#rt pre')).match(/https:\S+/)[0]; await g.foto('11-acessos', true);
  await g.fill('#ls', 'Sem Email\n'); await g.click('#fl .btn'); assert(/Falta nome/.test(await g.textContent('#fl .erro')));
  await g.fill('#ls', 'Maria Souza, maria@teste.com\nJosé <jose@teste.com>\n'); await g.click('#fl .btn'); await g.waitForSelector('#rl pre >> nth=1'); await g.foto('12-acessos-pessoas', true);
  const t = await abrir(b, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await t.goto(turma); await t.waitForSelector('#no'); await t.larg('turma'); await t.foto('13-cel-turma');
  await t.fill('#no', 'Lia Turma'); await t.fill('#em', 'maria@teste.com'); await t.fill('#s1', 'senha-lia-1'); await t.click('.btn'); await t.waitForSelector('.erro:visible');
  await t.fill('#em', 'lia@teste.com'); await t.click('.btn'); await t.waitForURL(O + '/escola'); await t.waitForSelector('.hero');
  await t.goto(O + '/acessos'); await t.waitForURL(u => !/acessos/.test(u.pathname));
  await g.setViewportSize({ width: 390, height: 844 }); await g.reload(); await g.waitForSelector('#ps .li'); await g.larg('acessos cel'); await g.foto('14-cel-acessos', true);
  const lia = g.locator('.li', { hasText: 'lia@teste.com' }); await lia.locator('[data-x]').click(); await lia.locator('[data-x]').click(); await g.waitForFunction(() => /Acesso cortado/.test(document.querySelector('#ps').textContent));
  await t.goto(O + '/escola'); await t.waitForURL(/entrar/);
  assert.deepEqual([...p.erros, ...q.erros, ...g.erros, ...t.erros], []);
  await b.close(); console.log('TELAS OK');
})().catch(e => { console.error(e); process.exit(1); });
