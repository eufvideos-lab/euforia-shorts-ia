// Testes da 0.5.0 (robustez), sem tocar no YouTube: node teste-robusto.js
// 1) Chrome do perfil aberto SEM porta (o que prendia o robô) → o robô libera e abre o dele.
// 2) Tarefa travada → vira erro TEMPO e a fila segue.  3) Conexão reaproveitada entre tarefas (um Chrome só).
// 4) Login caído → pausa; login de volta → religa sozinho.  5) estado.json gravado.  6) Fechar de vez sem matar o Chrome.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const { spawn } = require('node:child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'robo-r-'));
process.env.ROBO_PASTA = path.join(tmp, 'ROBO'); fs.mkdirSync(process.env.ROBO_PASTA);
process.env.ROBO_PERFIL = path.join(tmp, 'perfil'); process.env.ROBO_HEADLESS = '1';
process.env.ROBO_STUDIO = 'http://127.0.0.1:9445'; process.env.ROBO_PORTA = '9335';
const { srv, salvo, modoFocoRuim, modoMonet } = require('./teste/studio-falso');
const falhas = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FALHA') + ' ' + m); if (!c) falhas.push(m); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
srv.listen(9445, async () => {
  const chrome = require('./chrome'); const { Robo } = require('./robo'); const { Studio } = require('./studio');
  const exe = '/opt/pw-browsers/chromium';
  // 1) Chrome "de login" sem porta, como o que ficava escondido depois do X.
  fs.mkdirSync(process.env.ROBO_PERFIL, { recursive: true });
  const solto = spawn(exe, ['--user-data-dir=' + process.env.ROBO_PERFIL, '--headless=new', '--no-sandbox', 'about:blank'], { stdio: 'ignore' });
  await espera(2500);
  ok((await chrome.processosDoPerfil()).length >= 1, 'achei o Chrome do perfil rodando sem porta');
  const r = new Robo(() => {});
  const canal = 'UC' + 'a'.repeat(22);
  r.pedir({ tipo: 'conferir', canal, cliente: 'Primeiro' });
  await r.rodada();
  let feitos = () => fs.readdirSync(path.join(process.env.ROBO_PASTA, 'feito')).map((n) => JSON.parse(fs.readFileSync(path.join(process.env.ROBO_PASTA, 'feito', n)))).sort((a, b) => String(a.quando_feito).localeCompare(String(b.quando_feito))); // ordem em que terminaram (o nome do arquivo tem sufixo aleatório)
  ok(feitos()[0]?.ok === true, 'com o Chrome preso, o robô liberou o perfil e fez a tarefa: ' + (feitos()[0]?.erro || feitos()[0]?.canal_nome));
  ok(solto.exitCode !== null || solto.signalCode !== null, 'o Chrome preso foi fechado (pedido normal, sem forçar)');
  // 3) reaproveita a conexão
  const c1 = await chrome.conectar();
  r.pedir({ tipo: 'conferir', canal, cliente: 'Segundo' }); await r.rodada();
  const c2 = await chrome.conectar();
  ok(c1 === c2, 'a conexão com o Chrome foi reaproveitada entre tarefas');
  ok((await chrome.processosDoPerfil()).length === 1, 'um Chrome só para o robô');
  // 2) tarefa travada
  const orig = Studio.prototype.conferir;
  Studio.prototype.conferir = async function (t) { this.passo = 'esperar para sempre'; if (t.cliente === 'Trava') await new Promise(() => {}); return orig.call(this, t); };
  process.env.ROBO_LIMITE_MIN = String(4 / 60); // 4 s
  r.pedir({ tipo: 'conferir', canal, cliente: 'Trava' }); r.pedir({ tipo: 'conferir', canal, cliente: 'Depois da trava' });
  const t0 = Date.now(); await r.rodada(); await r.rodada();
  delete process.env.ROBO_LIMITE_MIN; Studio.prototype.conferir = orig;
  const porCliente = (c) => feitos().filter((f) => f.cliente === c).at(-1) || {};
  const fs3 = [porCliente('Trava'), porCliente('Depois da trava')];
  ok(/^TEMPO/.test(fs3[0].erro || '') && /esperar para sempre/.test(fs3[0].erro), 'tarefa travada virou erro TEMPO com o passo: ' + fs3[0].erro);
  ok(fs3[1].ok === true, 'a fila seguiu depois da trava');
  ok(Date.now() - t0 < 60000 && !r.ocupado, 'o robô não ficou preso em "Trabalhando"');
  // 4) login caído e volta sozinho
  r.loginCaiu(); ok(!r.ligado && r.login === 'caiu', 'login caído pausa o robô');
  r.ultimoTeste = 0; await r.vigiarLogin();
  ok(r.ligado && r.login === 'ok', 'login de volta: religou sozinho');
  // Henrique clicou em Logar conta e o Studio abriu: religa depois de 1 min com o Studio aberto
  r.ligado = false; r.login = 'esperando';
  const orgTela = chrome.loginNaTela; chrome.loginNaTela = async () => ({ studio: false, tela: true, abas: 1 });
  await r.vigiarLogin(); ok(!r.ligado, 'ainda na tela de login do Google: segue esperando');
  chrome.loginNaTela = async () => ({ studio: true, tela: false, abas: 1 });
  await r.vigiarLogin(); ok(!r.ligado, 'Studio aberto: espera 1 min antes de religar');
  r.okDesde = Date.now() - 61000; await r.vigiarLogin(); ok(r.ligado && r.login === 'ok', 'depois de 1 min com o Studio aberto: religou sozinho');
  chrome.loginNaTela = orgTela;
  // 7) tags com o foco caindo na descrição (Além, 24/12): nada vai para a descrição
  const video = path.join(tmp, 'v.mp4'); fs.writeFileSync(video, 'x');
  modoFocoRuim(true);
  r.pedir({ tipo: 'publicar', canal, cliente: 'Foco ruim', video, titulo: 'TAGS', descricao: 'Descrição certa', tags: ['tag1', 'tag2'], visibilidade: 'privado' });
  await r.rodada(); modoFocoRuim(false);
  const fr = porCliente('Foco ruim');
  ok(fr.ok && salvo()?.desc === 'Descrição certa', 'foco fora do campo de tags: descrição intacta (' + JSON.stringify(salvo()?.desc) + ')');
  ok(/tags não entraram/.test(fr.aviso || ''), 'e as tags viram aviso para colar à mão: ' + fr.aviso);
  r.pedir({ tipo: 'publicar', canal, cliente: 'Foco bom', video, titulo: 'TAGS', descricao: 'Descrição certa', tags: ['tag1', 'tag2'], visibilidade: 'privado' });
  await r.rodada();
  ok(porCliente('Foco bom').ok && salvo()?.desc === 'Descrição certa' && salvo()?.tags === 'tag1,tag2,', 'foco normal: tags no campo de tags e descrição intacta');
  // 9) Monetização (Além, 24/12) e playlist (25/12)
  const pub = (cliente, extra = {}) => r.pedir({ tipo: 'publicar', canal, cliente, video, titulo: 'MONET', descricao: 'D', visibilidade: 'privado', ...extra });
  modoMonet('desativada'); pub('Monet desativada'); await r.rodada();
  ok(porCliente('Monet desativada').ok && salvo()?.vis === 'PRIVATE' && salvo()?.monet === 'Desativada', 'canal com Monetização já escolhida: passou os 5 passos e salvou');
  modoMonet('vazio'); pub('Monet vazia'); await r.rodada();
  const mv = porCliente('Monet vazia');
  ok(mv.ok && salvo()?.monet === 'Desativada' && /DESATIVADOS/.test(mv.aviso || ''), 'Monetização sem escolha: robô pôs Desativada e avisou: ' + (mv.aviso || mv.erro));
  modoMonet('ativada'); pub('Monet ativada'); await r.rodada();
  const ma = porCliente('Monet ativada');
  ok(!ma.ok && /^MONETIZACAO/.test(ma.erro || '') && /autoclassifica/.test(ma.erro) && /rascunho no canal: AbCdEfGhIjK/.test(ma.erro), 'anúncios ligados: parou na autoclassificação sem responder, com o ID do rascunho: ' + ma.erro);
  modoMonet('vazio'); pub('Monet ligar', { anuncios: 'ligados' }); await r.rodada();
  ok(!porCliente('Monet ligar').ok && /MONETIZACAO/.test(porCliente('Monet ligar').erro || ''), 'pedido com anúncios ligados: não liga sozinho, para e avisa');
  modoMonet('');
  pub('Playlist', { playlist: 'cortes podcast alem do cnpj' }); await r.rodada();
  ok(porCliente('Playlist').ok && JSON.stringify(salvo()?.playlists) === '["Cortes Podcast Além do CNPJ"]', 'playlist escolhida pelo nome (sem acento/maiúscula): ' + JSON.stringify(salvo()?.playlists));
  pub('Playlist errada', { playlist: 'Não existe' }); await r.rodada();
  const pe = porCliente('Playlist errada');
  ok(pe.ok && /playlist não entrou/.test(pe.aviso || '') && JSON.stringify(salvo()?.playlists) === '[]', 'playlist que não existe: sobe igual e vira aviso: ' + pe.aviso);
  // 10) Chrome travado ao abrir o Studio (Além, 25/12): vira TRAVOU, renova o Chrome e a 2ª tentativa passa
  process.env.ROBO_TETO_PAGINA_S = '3';
  const abrirOrig = Studio.prototype.abrir; let travas = 0;
  Studio.prototype.abrir = function (url) { if (travas++ === 0) return new Promise(() => {}); return abrirOrig.call(this, url); };
  r.pedir({ tipo: 'conferir', canal, cliente: 'Chrome travado' }); await r.rodada();
  Studio.prototype.abrir = abrirOrig; delete process.env.ROBO_TETO_PAGINA_S;
  ok(porCliente('Chrome travado').ok && travas >= 2, 'página travada: renovou o Chrome e a 2ª tentativa deu certo');
  // 11) leitura da página que nunca volta (Além, 15h25): vira TRAVOU em vez de ficar 20 min, renova e tenta de novo
  process.env.ROBO_TETO_JS_S = '2';
  const confOrig = Studio.prototype.conferir; let congela = 0;
  Studio.prototype.conferir = function (t) { if (congela++ === 0) this.page.evaluate = () => new Promise(() => {}); return confOrig.call(this, t); };
  const t11 = Date.now(); r.pedir({ tipo: 'conferir', canal, cliente: 'Leitura travada' }); await r.rodada();
  Studio.prototype.conferir = confOrig; delete process.env.ROBO_TETO_JS_S;
  ok(porCliente('Leitura travada').ok && congela >= 2 && Date.now() - t11 < 120000, 'leitura travada: TRAVOU em segundos, Chrome renovado e a 2ª tentativa deu certo (' + Math.round((Date.now() - t11) / 1000) + ' s)');
  // 5) estado.json
  r.gravarEstado(); const est = JSON.parse(fs.readFileSync(path.join(process.env.ROBO_PASTA, 'estado.json'), 'utf8'));
  ok(est.versao === require('./package.json').version && est.ultimo_ok && est.ultimo_erro && est.batida, 'estado.json com versão, último ok, último erro e batida');
  // 8) renovar o Chrome (memória): fecha com calma e a próxima tarefa abre outro, sem perder a fila
  const st0 = process.env.ROBO_STUDIO; delete process.env.ROBO_STUDIO;
  const ren = await r.renovarChrome('teste');
  process.env.ROBO_STUDIO = st0;
  ok(ren && !(await chrome.portaViva()), 'renovar o Chrome fechou o Chrome do robô com calma');
  r.pedir({ tipo: 'conferir', canal, cliente: 'Depois de renovar' }); await r.rodada();
  ok(porCliente('Depois de renovar').ok, 'depois de renovar, a próxima tarefa abriu um Chrome novo e funcionou');
  // 6) fechar de vez
  await chrome.fecharGracioso(); await espera(1500);
  ok(!(await chrome.portaViva()) && (await chrome.processosDoPerfil()).length === 0, 'Fechar de vez fechou o Chrome pelo próprio Chrome');
  r.parar(); srv.close();
  console.log(falhas.length ? `TESTE FALHOU (${falhas.length})` : 'TESTE OK');
  process.exit(falhas.length ? 1 : 0);
});
