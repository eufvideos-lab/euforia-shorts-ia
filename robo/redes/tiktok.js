// TikTok pelo TikTok Studio web (refeito em 23/12/2026 a partir do módulo de 11/12, agora no Navegador Euforia).
// Por que não a API oficial: sem a auditoria do TikTok ela só publica "Somente eu", com a conta privada, até 5 contas/dia.
// Campos extras do pedido: visibilidade publico|amigos|privado, comentarios/dueto/costura true|false.
// Agenda no próprio TikTok de 16 min a 10 dias à frente (o PC pode desligar depois).
const base = () => process.env.ROBO_TIKTOK || 'https://www.tiktok.com';

const S = {
  arquivo: 'input[type="file"][accept*="video"], input[type="file"]',
  legenda: '.public-DraftEditor-content[contenteditable="true"], div[contenteditable="true"][role="combobox"], div[contenteditable="true"]',
  publicar: 'button[data-e2e="post_video_button"], button:has-text("Publicar"), button:has-text("Post")',
  enviado: '[data-e2e="upload_status_container"]:has-text("Enviado"), [data-e2e="upload_status_container"]:has-text("Uploaded"), .info-status.success',
  enviadoTexto: /^\s*(Enviado|Carregado|Uploaded)\b/i,
  agendarRadio: 'label:has-text("Agendar"), label:has-text("Schedule"), [role="radio"]:has-text("Agendar"), [role="radio"]:has-text("Schedule")',
};

module.exports = {
  rede: 'tiktok', nome: 'TikTok', exemploConta: '"@usuario"',
  naRede: (u) => u.startsWith(base()) || /^https:\/\/([\w-]+\.)?tiktok\.com\//.test(u),
  contaValida: (c) => /^@?[\w.]{2,24}$/.test(c),
  maxLegenda: 2200, precisaMidia: true, limiteDia: 6,
  // avisos que aparecem por cima da tela de envio e travam o clique (fechados sozinhos; nunca a caixa do post)
  popups: [
    'button:has-text("Recusar cookies opcionais")', 'button:has-text("Decline optional cookies")', 'button:has-text("Permitir todos")', 'button:has-text("Allow all")',
    'div[role="dialog"]:has-text("verificações") button:has-text("Cancelar")', 'div[role="dialog"]:has-text("content checks") button:has-text("Cancel")',
    'div[role="dialog"]:has-text("verificação de direitos autorais") button:has-text("Cancelar")',
    '[class*="joyride"] button:has-text("Entendi")', '[class*="tooltip"] button:has-text("Entendi")', '[class*="joyride"] button:has-text("Got it")', '[class*="tooltip"] button:has-text("Got it")',
  ],
  agenda: { min: 16 * 60e3, max: 10 * 24 * 3600e3 - 30 * 60e3 },
  comoLogar: 'Pelo QR code: o cliente abre o TikTok no celular, Perfil › ☰ › Escanear, e lê o código (ou entra com o login dele).',
  urlLogin: () => `${base()}/login/qrcode`,
  urlInicio: () => `${base()}/tiktokstudio`,
  urlEhLogin: (u) => /\/login/.test(u),
  noLogin: async (page) => /\/login/.test(page.url()),

  validar(t, arqs) {
    const e = [];
    if (arqs.length !== 1) e.push('TikTok posta 1 vídeo por pedido');
    if (t.visibilidade && !['publico', 'amigos', 'privado'].includes(t.visibilidade)) e.push('visibilidade deve ser publico, amigos ou privado');
    return e;
  },

  /** Quem está logado (pela própria sessão do site; sem senha, sem token nosso). */
  async quemSou(page) {
    const r = await page.evaluate(async (b) => {
      try { const x = await fetch(`${b}/passport/web/account/info/?aid=1988`, { credentials: 'include' }); return await x.json(); } catch (e) { return { erro: String(e) }; }
    }, base()).catch(() => null);
    const u = r?.data?.username || r?.data?.unique_id;
    if (u) return { usuario: '@' + u, nome: r.data.screen_name || r.data.nickname || '' };
    const href = await page.locator('a[href*="/@"]').first().getAttribute('href', { timeout: 4000 }).catch(() => null);
    const m = href && href.match(/\/@([\w.]+)/);
    return m ? { usuario: '@' + m[1], nome: '' } : null;
  },

  async publicar(s, t, arqs) {
    const page = s.page;
    const prints = [];
    await s.etapa('abrir a tela de envio', () => s.ir(`${base()}/tiktokstudio/upload?from=webapp`));
    if (/\/login/.test(page.url())) throw new Error(`SEM_LOGIN_REDE: a sessão da conta ${t.conta} no TikTok caiu`);

    await s.etapa('enviar o vídeo', async () => {
      const inp = page.locator(S.arquivo).first();
      await inp.waitFor({ state: 'attached', timeout: 60000 }).catch(() => s.caiu());
      s.caiu();
      await inp.setInputFiles(arqs[0]);
    });

    await s.etapa('esperar o envio terminar', async () => {
      const ate = Date.now() + 15 * 60e3;
      while (Date.now() < ate) {
        const pronto = await page.locator(S.enviado).first().isVisible().catch(() => false) || await page.getByText(S.enviadoTexto).first().isVisible().catch(() => false);
        const b = page.locator(S.publicar).first();
        const hab = await b.isEnabled({ timeout: 1000 }).catch(() => false) && (await b.getAttribute('aria-disabled').catch(() => null)) !== 'true' && (await b.getAttribute('data-disabled').catch(() => null)) !== 'true';
        if (pronto && hab) return;
        if (await page.locator('text=/(falha no upload|upload failed|não foi possível enviar|couldn.t upload)/i').first().isVisible().catch(() => false)) throw new Error('o TikTok recusou o envio do vídeo');
        s.caiu(); await s.limparTela();
        await s.espera(3000);
      }
      throw new Error('o envio do vídeo passou de 15 min');
    });

    await s.etapa('escrever a legenda', async () => {
      const ed = page.locator(S.legenda).first();
      await ed.waitFor({ timeout: 30000 });
      const texto = String(t.legenda || '').trim();
      for (let i = 0; ; i++) { // 2ª tentativa se a sugestão de hashtag ou o TikTok mexeu no texto
        await ed.click({ timeout: 10000 }); await s.humano();
        await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
        await page.keyboard.press('Backspace'); await s.humano();
        await s.digitar(texto);
        try { await s.conferirTexto(ed, texto); break; } catch (e) { if (i >= 1) throw new Error('a legenda ' + e.message.replace(/^o texto /, '')); s.log('  … a legenda não ficou igual; escrevo de novo'); }
      }
    });

    await s.etapa('quem pode ver', () => visibilidade(s, t.visibilidade || 'publico'));
    await s.etapa('comentários, dueto e costura', () => permissoes(s, t));

    let modo = 'agora';
    const q = t.quando ? new Date(t.quando) : null;
    if (q && !isNaN(q)) { const falta = q - Date.now(); if (falta >= module.exports.agenda.min && falta <= module.exports.agenda.max) modo = 'agendar'; }
    if (modo === 'agendar') await s.etapa('agendar', () => agendar(s, q));

    const p1 = await s.print(`${t.id}-pronto`); if (p1) prints.push(p1);
    if (t.simular) return { ok: true, simulacao: true, modo, quando: modo === 'agendar' ? q.toISOString() : null, prints, aviso: 'simulação: parei antes de Publicar, nada foi ao ar' };

    await s.etapa(modo === 'agendar' ? 'clicar em Agendar' : 'clicar em Publicar', async () => {
      const b = page.locator(S.publicar).first();
      await b.scrollIntoViewIfNeeded().catch(() => {});
      await s.humano(); await b.click();
      for (let i = 0; i < 4; i++) { // avisos: verificação de conteúdo, "publicar mesmo assim", "continuar"
        await s.espera(2500);
        const conf = page.locator('div[role="dialog"] button:has-text("Publicar agora"), div[role="dialog"] button:has-text("Post now"), div[role="dialog"] button:has-text("Continuar"), div[role="dialog"] button:has-text("Continue"), div[role="dialog"] button:has-text("Publicar"), div[role="dialog"] button:has-text("Agendar")').first();
        if (await conf.isVisible().catch(() => false)) { await conf.click().catch(() => {}); continue; }
        break;
      }
    });

    const ok = await s.etapa('confirmar que saiu', async () => {
      const ate = Date.now() + (Number(process.env.ROBO_REDES_CONFIRMA_MS) || 3 * 60e3);
      while (Date.now() < ate) {
        if (/tiktokstudio\/content|\/manage/.test(page.url())) return true;
        if (/\/login/.test(page.url())) return false;
        if (await page.locator('text=/(foi publicado|vídeo publicado|seu vídeo está sendo publicado|agendado|video published|being uploaded|scheduled)/i').first().isVisible().catch(() => false)) return true;
        await s.espera(2000);
      }
      return false;
    });
    const p2 = await s.print(`${t.id}-depois`); if (p2) prints.push(p2);
    if (!ok) return { ok: false, talvezSaiu: true, erro: `${/\/login/.test(page.url()) ? 'a sessão caiu logo depois de clicar em Publicar; ' : ''}cliquei em Publicar mas não vi a confirmação; conferir no TikTok Studio (Publicações) antes de pedir de novo`, passo: s.passo, prints };
    return { ok: true, modo, visibilidade: t.visibilidade || 'publico', quando: modo === 'agendar' ? q.toISOString() : new Date().toISOString(), perfil: `https://www.tiktok.com/@${String(t.conta).replace(/^@/, '')}`, prints };
  },
};

/** "Quem pode ver este post": Todos / Amigos / Somente você. */
async function visibilidade(s, v) {
  const page = s.page;
  const txt = { publico: /^(Todos|Everyone|Público)$/i, amigos: /^(Amigos|Friends)/i, privado: /^(Somente você|Somente eu|Only you|Privado)$/i }[v];
  const caixa = page.locator('xpath=//*[contains(text(),"Quem pode ver") or contains(text(),"Who can watch") or contains(text(),"Who can view")]/following::*[@role="combobox" or contains(@class,"select") or self::button][1]').first();
  if (!(await caixa.isVisible({ timeout: 8000 }).catch(() => false))) { if (v === 'publico') return; throw new Error('não achei o campo "Quem pode ver"'); }
  if (txt.test((await caixa.innerText().catch(() => '')).trim())) return;
  await caixa.click(); await s.humano();
  await page.locator('[role="option"], [role="menuitem"], li, .select-option, [class*="option"]').filter({ hasText: txt }).first().click({ timeout: 8000 });
  await s.humano();
}

/** Liga/desliga comentários, dueto e costura quando o pedido disser (padrão: como o TikTok trouxer). */
async function permissoes(s, t) {
  const marcar = async (rotulo, querer) => {
    if (querer === undefined) return;
    const cb = s.page.locator(`label:has-text("${rotulo[0]}"), label:has-text("${rotulo[1]}")`).locator('input[type="checkbox"]').first();
    if (!(await cb.count())) return;
    if ((await cb.isChecked().catch(() => querer)) !== !!querer) { await cb.click({ force: true }).catch(() => {}); await s.humano(200, 500); }
  };
  await marcar(['Comentário', 'Comment'], t.comentarios);
  await marcar(['Dueto', 'Duet'], t.dueto);
  await marcar(['Costura', 'Stitch'], t.costura);
}

/** Agenda no TikTok: marca "Agendar", escolhe o dia no calendário e a hora/minuto (de 5 em 5). Hora de Recife. */
async function agendar(s, q) {
  const page = s.page;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(q).map((x) => [x.type, x.value]));
  const ano = Number(p.year), mes = Number(p.month), dia = Number(p.day);
  const hora = String(Number(p.hour) % 24).padStart(2, '0');
  const min = String(Math.floor(Number(p.minute) / 5) * 5).padStart(2, '0');

  await page.locator(S.agendarRadio).first().click({ timeout: 10000 });
  await s.humano(1200, 2000);
  const permitir = page.locator('div[role="dialog"] button:has-text("Permitir"), div[role="dialog"] button:has-text("Allow")').first();
  if (await permitir.isVisible().catch(() => false)) { await permitir.click(); await s.humano(); }

  const inputs = page.locator('input.TUXTextInputCore-input, .scheduled-picker input, input[readonly]');
  const n = await inputs.count();
  let iHora = -1, iData = -1;
  for (let i = 0; i < n; i++) {
    const v = await inputs.nth(i).inputValue().catch(() => '');
    if (/^\d{1,2}:\d{2}$/.test(v)) iHora = i; else if (/\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}/.test(v)) iData = i;
  }
  if (iHora < 0 || iData < 0) throw new Error('não achei os campos de data e hora do agendamento');

  await inputs.nth(iData).click(); await s.humano();
  const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const nomesEn = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  for (let i = 0; i < 2; i++) {
    const titulo = (await page.locator('.calendar-wrapper .month-title, [class*="calendar"] [class*="month"], [class*="calendar"] [class*="title"]').first().innerText().catch(() => '')).toLowerCase();
    if (!titulo || titulo.includes(nomes[mes - 1]) || titulo.includes(nomesEn[mes - 1])) break;
    await page.locator('[class*="calendar"] [class*="arrow"]:last-child, [class*="calendar"] button:last-child').first().click().catch(() => {});
    await s.humano();
  }
  await page.locator('[class*="calendar"] [class*="day"]:not([class*="disabled"]):not([class*="invalid"])').filter({ hasText: new RegExp(`^${dia}$`) }).first().click({ timeout: 8000 });
  await s.humano();

  await inputs.nth(iHora).click(); await s.humano();
  const listas = page.locator('[class*="timepicker"] [class*="option-list"], [class*="time-picker"] [class*="list"], [class*="timepicker"] ul');
  await listas.nth(0).locator('[class*="option"], li, span').filter({ hasText: new RegExp(`^${hora}$`) }).first().click({ timeout: 8000 });
  await s.humano(300, 700);
  await listas.nth(1).locator('[class*="option"], li, span').filter({ hasText: new RegExp(`^${min}$`) }).first().click({ timeout: 8000 });
  await s.humano(300, 700);
  await page.keyboard.press('Escape').catch(() => {});

  const vh = await inputs.nth(iHora).inputValue().catch(() => '');
  const vd = await inputs.nth(iData).inputValue().catch(() => '');
  if (vh.replace(/^0/, '') !== `${hora}:${min}`.replace(/^0/, '')) throw new Error(`a hora do agendamento ficou ${vh}, queria ${hora}:${min}`);
  const mm = String(mes).padStart(2, '0'), dd = String(dia).padStart(2, '0');
  if (!(vd.includes(`${ano}-${mm}-${dd}`) || vd.includes(`${dd}/${mm}/${ano}`))) throw new Error(`a data do agendamento ficou ${vd}`);
}
