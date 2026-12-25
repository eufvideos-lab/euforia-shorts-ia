// Teste do Euforia Cronos de ponta a ponta: abre o navegador de verdade contra um site falso local e usa como uma pessoa.
//   node teste.js            (no Linux sem tela: xvfb-run -a node teste.js)
//   PRINTS=<pasta>           guarda prints das telas
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
let pw; try { pw = require('playwright-core'); } catch { pw = require('../robo/node_modules/playwright-core'); }

const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'cronos-teste-'));
const DADOS = path.join(raiz, 'dados'), DRIVE = path.join(raiz, 'drive'), LOCAL = path.join(raiz, 'local'), BAIXA = path.join(raiz, 'downloads');
fs.mkdirSync(BAIXA, { recursive: true });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(f, ms = 8000, oque = '') { const fim = Date.now() + ms; let e; while (Date.now() < fim) { try { const v = await f(); if (v) return v; } catch (x) { e = x; } await espera(80); } throw new Error('não aconteceu: ' + (oque || f.toString().slice(0, 140)) + (e ? ` (${e.message.split('\n')[0]})` : '')); }

const pagina = (t, corpo = '') => `<!doctype html><meta charset=utf-8><title>${t}</title><h1>${t}</h1>${corpo}`;
let fora = false;
const site = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (fora) return q.socket.destroy();
  if (u.pathname === '/arquivo') { r.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="corte.mp4"' }); return r.end('x'.repeat(2000)); }
  r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  r.end({
    '/envio': pagina('Envio', '<script>addEventListener("beforeunload",e=>{e.preventDefault();e.returnValue="x"})</script><button id=b>clique</button>'),
    '/login': pagina('Login', '<button id=b onclick="window.open(\'/popup\',\'g\',\'width=400,height=400\')">Entrar com o Google</button>'),
    '/popup': pagina('Popup', '<script>opener.document.title="Entrou";window.close()</script>'),
    '/links': pagina('Links', '<a id=n target=_blank href="/dois">nova</a><p>gato gato gato</p>'),
    '/app': pagina('App', '<script>console.log(1)</script>'),
  }[u.pathname] || pagina('Pagina ' + u.pathname.slice(1)));
});

let app, ui, resultados = [], base;
async function abrir(env = {}) {
  app = await pw._electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', ...(process.env.ARGS || '').split(' ').filter(Boolean), __dirname], env: { ...process.env, NAV_TESTE: '1', NAV_DADOS: DADOS, NAV_PASTA: DRIVE, NAV_LOCAL: LOCAL, NAV_AVISOS_MS: '400', NAV_DESPEJO_MS: '500', ...env } });
  ui = await ate(() => app.windows().find((w) => w.url().includes('/ui/index.html')), 15000, 'a janela abrir');
  await app.evaluate(({ app }, d) => app.setPath('downloads', d), BAIXA);
  app.context().on('dialog', () => {}); // quem responde é o Cronos
  await ui.waitForLoadState();
}
const pag = (parte) => ate(() => app.windows().find((w) => w.url().includes(parte)), 8000, `página ${parte}`);
const titulos = () => ui.$$eval('.aba .tx', (l) => l.map((x) => x.textContent));
const ativa = () => ui.$eval('.aba.on .tx', (x) => x.textContent);
const ir = async (u) => { await ui.fill('#endereco', u); await ui.press('#endereco', 'Enter'); };
const nova = async (u) => { await ui.click('#mais'); await ir(u); };
/** Tecla de verdade (a do Playwright entra direto na página e não passa pelos atalhos do Cronos). */
const tecla = async (parte, combo) => { await pag(parte); await app.evaluate(({ webContents }, { parte, combo }) => {
  const m = combo.split('+'), keyCode = m.pop() || '=', wc = webContents.getAllWebContents().find((w) => w.getURL().includes(parte)); wc.focus();
  for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode, modifiers: m });
}, { parte, combo }); };
const avisar = (id, o) => { fs.mkdirSync(path.join(DRIVE, 'avisos'), { recursive: true }); fs.writeFileSync(path.join(DRIVE, 'avisos', id + '.json'), JSON.stringify({ id, para: 'todos', titulo: id, texto: 'texto', criado: new Date().toISOString(), ...o })); };
const print = async (nome, p = ui) => { if (process.env.PRINTS) await p.screenshot({ path: path.join(process.env.PRINTS, nome + '.png') }); };
const UC = (x) => 'UC' + x.repeat(22);
/** Discord, Google e Studio falsos, em qualquer sessão que o Cronos abrir. */
const falsos = () => app.evaluate(({ app, session }) => {
  const html = (t, c = '') => new Response(`<meta charset=utf-8><title>${t}</title>${c}`, { headers: { 'content-type': 'text/html' } });
  const poe = (s) => s.protocol.handle('https', (r) => {
    const u = new URL(r.url);
    if (u.hostname === 'discord.com') return html('Discord', '<script>window.vivas=[];function avisa(t,b,c){const n=new Notification(t,{body:b,tag:c});n.onclick=()=>{window.abriu=c};vivas.push(n)}</script>');
    if (u.hostname === 'studio.youtube.com') { if (global.desvia && u.pathname.includes('A')) return Response.redirect('https://studio.youtube.com/channel/UC' + 'B'.repeat(22)); return html('Studio', `<span id="entity-name">Canal ${u.pathname.slice(-1)}</span>`); }
    return html(u.hostname);
  });
  poe(session.fromPartition('persist:euforia')); app.on('session-created', poe);
});
const ok = (c, m) => { if (!c) throw new Error(m); };
async function caso(nome, f) {
  if (process.env.SO && !nome.includes(process.env.SO) && !/^0/.test(nome)) return;
  try { await f(); resultados.push(1); console.log('ok   ' + nome); } catch (e) { resultados.push(0); console.log('ERRO ' + nome + '\n     ' + e.message.split('\n').slice(0, 3).join('\n     ')); }
}

(async () => {
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  base = `http://localhost:${site.address().port}`;
  await abrir();

  await caso('0 primeira abertura pede o nome e avisa do registro', async () => {
    await ui.waitForSelector('#boas:not([hidden])'); ok(await ui.isDisabled('#aceito'), 'botão devia começar travado');
    await tecla('/ui/index.html', 'control+t'); await espera(300); ok(!(await titulos()).length, 'abriu aba antes do aceite');
    await print('boas-vindas'); await ui.fill('#quem', 'Ismael'); await ui.click('#aceito');
    await ui.waitForSelector('#boas', { state: 'hidden' }); await pag('/ui/inicio.html');
  });
  await caso('1 início cumprimenta e avisa que o Drive está fechado', async () => {
    const i = await pag('/ui/inicio.html'); await ate(async () => /Ismael/.test(await i.textContent('#ola'))); ok(/Drive não está aberto/.test(await i.textContent('#msgs')), 'faltou o aviso do Drive');
  });
  await caso('2 endereço, abas novas e ordem', async () => {
    await ir(base + '/um'); await nova(base + '/dois'); await nova(base + '/tres');
    await ate(async () => (await titulos()).join() === 'Pagina um,Pagina dois,Pagina tres'); ok(await ativa() === 'Pagina tres', 'aba ativa errada');
  });
  await caso('3 clicar troca de aba, X fecha e Ctrl+Shift+T reabre', async () => {
    await ui.click('.aba:nth-child(1)'); await ate(async () => await ativa() === 'Pagina um');
    await ui.click('.aba:nth-child(1) .x'); await ate(async () => (await titulos()).length === 2);
    await tecla('/ui/index.html', 'control+shift+t'); await ate(async () => (await titulos())[0] === 'Pagina um' && await ativa() === 'Pagina um');
  });
  await caso('4 arrastar muda a ordem e fica assim', async () => {
    const [a, b] = await Promise.all(['.aba:nth-child(1)', '.aba:nth-child(3)'].map((s) => ui.locator(s).boundingBox()));
    await ui.evaluate(({ x, y }) => { const f = document.getElementById('abas'), n = f.children[0], d = new DataTransfer(); const ev = (t, el, cx) => el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, clientX: cx, clientY: y, dataTransfer: d })); ev('dragstart', n, 0); ev('dragover', f.children[2], x); ev('drop', n, x); ev('dragend', n, x); }, { x: b.x + b.width - 5, y: a.y + 5 });
    await espera(200); ok((await titulos()).join() === 'Pagina dois,Pagina tres,Pagina um', (await titulos()).join());
  });
  await caso('5 teclado: Ctrl+1, Ctrl+Tab, Ctrl+T, Ctrl+W dentro da página', async () => {
    await tecla('/um', 'control+1'); await ate(async () => await ativa() === 'Pagina dois');
    await tecla('/dois', 'control+tab'); await ate(async () => await ativa() === 'Pagina tres');
    await tecla('/tres', 'control+t'); await ate(async () => await ativa() === 'Início' && await ui.evaluate(() => document.activeElement.id === 'endereco' && !document.activeElement.value));
    await tecla('/ui/index.html', 'control+w'); await ate(async () => (await titulos()).length === 3);
  });
  await caso('6 voltar e avançar', async () => {
    await ir(base + '/quatro'); await ate(async () => await ativa() === 'Pagina quatro'); await ui.click('#voltar'); await ate(async () => await ativa() !== 'Pagina quatro');
    await ate(async () => !(await ui.isDisabled('#avancar'))); await ui.click('#avancar'); await ate(async () => await ativa() === 'Pagina quatro');
  });
  await caso('7 login em janelinha volta para a página', async () => { await nova(base + '/login'); const p = await pag('/login'); await p.click('#b'); await ate(async () => await ativa() === 'Entrou', 8000, 'a janelinha avisar a página'); });
  await caso('8 link de nova janela vira aba ao lado', async () => { await nova(base + '/links'); const p = await pag('/links'), n = (await titulos()).length; await p.click('#n'); await ate(async () => (await titulos()).length === n + 1 && await ativa() === 'Pagina dois'); });
  await caso('9 buscar na página', async () => {
    const i = (await titulos()).indexOf('Links'); await ui.click(`.aba:nth-child(${i + 1})`); await tecla('/links', 'control+f');
    await ui.waitForSelector('#acha:not([hidden])'); await ui.type('#achaTxt', 'gato', { delay: 40 }); await ate(async () => /de 3/.test(await ui.textContent('#achaN')));
    const antes = await ui.textContent('#achaN'); await ui.press('#achaTxt', 'Enter'); await ate(async () => await ui.textContent('#achaN') !== antes); await ui.press('#achaTxt', 'Escape'); ok(await ui.isHidden('#acha'), 'a busca não fechou');
  });
  await caso('10 zoom aparece e volta', async () => { await tecla('/links', 'control+='); await ate(async () => (await ui.isVisible('#zoom')) && await ui.textContent('#zoom') === '110%'); await ui.click('#zoom'); await ate(() => ui.isHidden('#zoom')); });
  await caso('11 download não passa por cima de arquivo igual', async () => {
    await ir(base + '/arquivo'); await ate(() => fs.existsSync(path.join(BAIXA, 'corte.mp4'))); await espera(300); await ir(base + '/arquivo'); await ate(() => fs.existsSync(path.join(BAIXA, 'corte (1).mp4')));
    await ate(async () => /corte \(1\)/.test(await ui.textContent('#bNome')) && /Abrir pasta/.test(await ui.textContent('#bEst')));
  });
  await caso('12 site fora do ar mostra a tela de erro e volta', async () => {
    fora = true; await nova(base + '/caiu'); const p = await pag('/ui/erro.html'); await p.waitForSelector('h1'); await ate(async () => (await ui.inputValue('#endereco')) === base + '/caiu'); await espera(400); await print('erro', p);
    fora = false; await p.click('#de'); await ate(async () => await ativa() === 'Pagina caiu');
  });
  await caso('13 página que travou não derruba o resto', async () => {
    await app.evaluate(({ webContents }) => webContents.getAllWebContents().find((w) => w.getURL().endsWith('/caiu')).forcefullyCrashRenderer());
    const p = await pag('/ui/erro.html'); ok(/travou/.test(await p.textContent('h1')), await p.textContent('h1')); await p.click('#de'); await ate(async () => await ativa() === 'Pagina caiu');
  });
  await caso('14 site não consegue usar os comandos do Cronos', async () => { const p = await pag('/caiu'); ok(await p.evaluate(() => typeof window.nav === 'undefined' && (typeof window.inicio === 'undefined')), 'a página enxerga a ponte'); });
  await caso('15 Drive aberto depois: liga sozinho, sobe o guardado e chega aviso', async () => {
    await ate(() => fs.existsSync(path.join(LOCAL, 'atividade', 'ismael')), 4000, 'guardar neste PC'); fs.mkdirSync(DRIVE);
    await ate(async () => /Ligado à diretoria/.test(await ui.textContent('#liga')), 6000, 'ligar no Drive');
    await ate(() => fs.readdirSync(path.join(DRIVE, 'atividade', 'ismael')).length === 1 && !fs.readdirSync(path.join(LOCAL, 'atividade', 'ismael')).length);
  });
  await caso('16 dois avisos: um de cada vez, urgente primeiro, nenhum se perde', async () => {
    avisar('a-normal', { titulo: 'Conferir a grade', para: ['Rômulo', 'ismael'] }); avisar('a-outro', { titulo: 'Só do Rômulo', para: 'Rômulo' });
    const w = await pag('/ui/aviso.html'); await ate(async () => await w.textContent('#titulo') === 'Conferir a grade');
    avisar('b-urgente', { titulo: 'O cliente pediu a capa hoje', texto: 'Trocar a capa do vídeo de quinta e me avisar.', cliente: 'Cliente Teste', urgente: true, link: base + '/dois' });
    await ate(async () => await ui.textContent('#badge') === '2'); ok(await w.textContent('#titulo') === 'Conferir a grade', 'o segundo passou por cima');
    await w.click('#ok'); await ate(async () => await w.textContent('#titulo') === 'O cliente pediu a capa hoje'); await espera(500); await print('aviso', w);
    await w.click('#ok').catch(() => {}); await ate(() => !app.windows().some((x) => x.url().includes('/ui/aviso.html')), 4000, 'o aviso fechar');
    await ate(() => ['a-normal--ismael.json', 'b-urgente--ismael.json'].every((n) => fs.existsSync(path.join(DRIVE, 'lidos', n))));
    ok(!(await ui.textContent('#lista')).includes('Só do Rômulo'), 'mostrou aviso de outra pessoa'); await ate(() => ui.isHidden('#badge'));
  });
  await caso('17 "Abrir" do aviso abre o link e marca lido', async () => {
    avisar('c-link', { titulo: 'Veja isto', link: base + '/link-do-aviso' }); const w = await pag('/ui/aviso.html'); await w.click('#abrir').catch(() => {}); await ate(async () => await ativa() === 'Pagina link-do-aviso'); await ate(() => fs.existsSync(path.join(DRIVE, 'lidos', 'c-link--ismael.json')));
  });
  await caso('18 mensagens abrem ao lado, com texto protegido', async () => { avisar('d-html', { titulo: '<img src=x onerror=alert(1)>', criado: '2026-12-24T10:00:00-03:00' }); const w = await pag('/ui/aviso.html'); await w.click('#ok').catch(() => {}); await ui.click('#mensagens'); await ui.waitForSelector('#painel:not([hidden])'); ok(!(await ui.$('#lista img')), 'HTML do aviso virou página'); await ui.click('#fecharPainel'); });
  await caso('19 atalho vai para a aba que já está aberta', async () => {
    await app.evaluate(({ session }) => session.fromPartition('persist:euforia').protocol.handle('https', (r) => new Response(`<title>${new URL(r.url).hostname}</title>ok`, { headers: { 'content-type': 'text/html' } })));
    const n = (await titulos()).length; await ui.click('.at:nth-child(6)'); await ate(async () => await ativa() === 'studio.youtube.com'); await ui.click('.at:nth-child(7)'); await ate(async () => (await titulos()).length === n + 2);
    await ui.click('.at:nth-child(6)'); await ate(async () => await ativa() === 'studio.youtube.com'); ok((await titulos()).length === n + 2, 'abriu repetido'); await ate(() => ui.$('.at:nth-child(6).on'));
  });
  await app.close().catch(() => {});

  await caso('20 reabrir volta com as abas, carregando só a que estava aberta', async () => {
    await abrir({ NAV_RESPOSTA: 'ficar' }); await ate(async () => (await titulos()).length > 5); await espera(600);
    ok(await ui.$$eval('.aba:not(.dorme)', (l) => l.length) === 1, 'carregou mais de uma'); await ui.click('.aba:nth-child(1)'); await ate(async () => await ui.$$eval('.aba:not(.dorme)', (l) => l.length) === 2);
  });
  await caso('21 fechar com envio aberto: "Ficar" não perde nada', async () => {
    await nova(base + '/envio'); const p = await pag('/envio'); await p.click('#b'); const n = (await titulos()).length;
    await ui.click('.aba.on .x'); await espera(700); ok((await titulos()).length === n && await ativa() === 'Envio', 'fechou a aba');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await espera(900); ok(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), 'fechou o Cronos');
  });
  await caso('22 fechar com envio aberto: "Sair" fecha e registra a saída', async () => {
    await app.evaluate(() => { process.env.NAV_RESPOSTA = 'seguir'; }); const saiu = new Promise((r) => app.process().once('exit', r));
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => {}); ok(await Promise.race([saiu.then(() => 1), espera(9000)]), 'não fechou');
    const d = path.join(DRIVE, 'atividade', 'ismael'), t = fs.readdirSync(d).map((n) => fs.readFileSync(path.join(d, n), 'utf8')).join('');
    ok(t.includes('"fechou"') && t.includes('"pagina"'), 'faltou registro'); ok(!/\?/.test(t.match(/"url":"[^"]*"/g).join('')), 'gravou parâmetros do endereço'); t.trim().split('\n').forEach(JSON.parse);
  });
  await caso('23 aba parada dorme; onde a pessoa digitou, não', async () => {
    fs.writeFileSync(path.join(DADOS, 'abas.json'), JSON.stringify({ ativa: 0, abas: [{ url: base + '/a', titulo: 'a' }, { url: base + '/b', titulo: 'b' }, { url: base + '/c', titulo: 'c' }] }));
    await abrir({ NAV_SONECA_MS: '1500' }); await ate(async () => (await titulos()).length === 3); await ui.click('.aba:nth-child(2)'); await tecla('/b', 'x'); await ui.click('.aba:nth-child(3)');
    await ate(async () => (await ui.$$eval('.aba', (l) => l.map((x) => x.classList.contains('dorme')).join())) === 'true,false,false', 9000, 'dormir só a primeira'); await app.close().catch(() => {});
  });

  await caso('24 Discord em segundo plano vira pop-up no canto; clicar abre a conversa certa', async () => {
    fs.writeFileSync(path.join(DADOS, 'abas.json'), JSON.stringify({ ativa: 0, abas: [{ url: base + '/a', titulo: 'a' }] })); await abrir(); await falsos();
    await ui.click('.at:nth-child(4)'); const d = await pag('discord.com/app'); await ate(() => d.evaluate(() => typeof avisa === 'function'));
    ok(await d.evaluate(() => Notification.permission) === 'granted', 'sem permissão'); await ui.click('.aba:nth-child(1)'); await ate(async () => await ativa() === 'Pagina a');
    await d.evaluate(() => { avisa('#avisos', '<b>Oi</b>, chegou o vídeo da cliente', 'c1'); avisa('Rômulo', 'Pode conferir a capa?', 'c2'); });
    const p = await pag('/ui/pop.html'); await ate(async () => (await p.$$('.p')).length === 2); ok((await p.textContent('.p .t')).includes('<b>Oi</b>'), 'texto virou HTML'); await espera(400); await print('pop', p);
    ok(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.webContents.getURL().includes('pop.html') && w.isVisible())), 'não apareceu');
    await p.click('.p:nth-child(2)'); await ate(async () => await ativa() === 'Discord' && await d.evaluate(() => window.abriu) === 'c2'); ok((await p.$$('.p')).length === 1, 'não tirou');
    await d.evaluate(() => vivas[0].close()); await ate(async () => !(await p.$$('.p')).length, 4000, 'sumir quando o site fecha');
  });
  await caso('25 site que não é do trabalho não ganha pop-up', async () => { const a = await pag('/a'); ok(await a.evaluate(() => !('_id' in new Notification('x'))), 'trocou a notificação de site comum'); });
  await caso('26 contas: entra uma vez, cada uma na sua sessão, e guarda o canal aberto', async () => {
    await ui.click('.at:nth-child(1)'); const c = await pag('/ui/contas.html'); await c.waitForSelector('#f');
    await c.fill('#n', 'operacao@exemplo.com'); await c.click('#f .b1'); await ate(async () => (await ui.inputValue('#endereco')).includes('accounts.google.com'), 8000, 'abrir o login do Google'); ok(await ui.textContent('#conta') === 'operacao@exemplo.com', 'faltou mostrar a conta');
    const id = JSON.parse(fs.readFileSync(path.join(DADOS, 'contas.json')))[0].id;
    await app.evaluate(({ session }, id) => session.fromPartition('persist:conta-' + id).cookies.set({ url: 'https://accounts.google.com', domain: '.google.com', name: 'SID', value: 'x', secure: true, expirationDate: Date.now() / 1000 + 9999 }), id);
    await ate(async () => /Conectada/.test(await c.textContent('.c small')), 5000, 'ver que entrou'); ok(!(await app.evaluate(({ session }) => session.fromPartition('persist:euforia').cookies.get({ name: 'SID' }))).length, 'vazou para a sessão comum');
    await ir('https://studio.youtube.com/channel/' + UC('A')); await ate(async () => /Canal A/.test(await c.textContent('#l')), 6000, 'aprender o canal');
  });
  await caso('27 contas: canal abre pela conta certa e avisa se o Studio cair em outro', async () => {
    const c = await pag('/ui/contas.html'); await ui.click('.at:nth-child(1)'); await c.click('.k .ir'); await ate(async () => (await ui.inputValue('#endereco')).endsWith(UC('A'))); ok(await ui.isHidden('#alerta'), 'avisou à toa');
    await app.evaluate(() => { global.desvia = true; }); await ui.click('.aba.on .x'); await ate(async () => await ativa() !== 'Studio'); await ui.click('.at:nth-child(1)'); await c.click('.k .ir');
    await ate(async () => (await ui.isVisible('#alerta')) && /Canal A/.test(await ui.textContent('#alerta')), 6000, 'avisar do canal trocado'); await app.evaluate(() => { global.desvia = false; });
  });
  await caso('28 contas: sair apaga o login deste PC', async () => {
    await app.evaluate(() => { process.env.NAV_RESPOSTA = 'seguir'; }); const id = JSON.parse(fs.readFileSync(path.join(DADOS, 'contas.json')))[0].id, c = await pag('/ui/contas.html'); await ui.click('.at:nth-child(1)'); await c.click('.sai');
    await ate(async () => /Nenhuma conta/.test(await c.textContent('#l'))); ok(!(await app.evaluate(({ session }, id) => session.fromPartition('persist:conta-' + id).cookies.get({}), id)).length, 'sobrou login'); ok(!(await ui.$$eval('.aba', (l) => l.filter((x) => x.dataset.conta).length)), 'sobrou aba'); await app.close().catch(() => {});
  });

  site.close(); const n = resultados.filter(Boolean).length; console.log(`\n${n}/${resultados.length}`);
  fs.rmSync(raiz, { recursive: true, force: true }); process.exit(n === resultados.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
