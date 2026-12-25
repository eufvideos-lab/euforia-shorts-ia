// LinkedIn pelo linkedin.com (23/12/2026, foco 2027 "True Ecosystem"). Post no perfil pessoal do cliente: texto,
// com ou sem vídeo/fotos. "conta" = o endereço público do perfil (linkedin.com/in/<conta>), ex.: "@maria-silva".
// Com "quando" no futuro o pedido espera na fila e o robô publica na hora (PC ligado).
// Página de empresa ainda não: fica para quando houver um cliente pedindo.
const base = () => process.env.ROBO_LINKEDIN || 'https://www.linkedin.com';

const S = {
  comecar: ['button:has-text("Começar um post")', 'button:has-text("Start a post")', '[class*="share-box-feed-entry__trigger"]', 'div[role="button"]:has-text("Começar um post")'],
  midia: ['div[role="dialog"] button[aria-label*="Adicionar mídia"]', 'div[role="dialog"] button[aria-label*="Add media"]', 'div[role="dialog"] button[aria-label*="foto"]', 'div[role="dialog"] button[aria-label*="photo"]'],
  arquivo: 'input[type="file"]',
  avancar: ['div[role="dialog"] button:has-text("Avançar")', 'div[role="dialog"] button:has-text("Next")', 'div[role="dialog"] button:has-text("Concluído")', 'div[role="dialog"] button:has-text("Done")'],
  editor: ['div[role="dialog"] div.ql-editor[contenteditable="true"]', 'div[role="dialog"] div[role="textbox"][contenteditable="true"]', 'div[role="dialog"] div[contenteditable="true"]'],
  publicar: ['div[role="dialog"] button.share-actions__primary-action', 'div[role="dialog"] button:text-is("Publicar")', 'div[role="dialog"] button:text-is("Post")'],
  feito: /(publicação foi (compartilhada|publicada)|post (was )?(shared|successful)|ver publicação|view post)/i,
};

module.exports = {
  rede: 'linkedin', nome: 'LinkedIn', exemploConta: '"@maria-silva" (o fim do endereço linkedin.com/in/...)',
  naRede: (u) => u.startsWith(base()) || /^https:\/\/([\w-]+\.)?linkedin\.com\//.test(u),
  contaValida: (c) => /^@?(in\/)?[\w%.-]{3,100}\/?$/.test(c.replace(/^https?:\/\/[^/]+\//, '')),
  maxLegenda: 3000, precisaMidia: false, limiteDia: 3,
  popups: [
    'button:has-text("Recusar"):near(:text("cookies"))', 'button[action-type="DENY"]',
    'div[role="dialog"]:has-text("Salvar este post como rascunho") button:has-text("Voltar")', 'div[role="dialog"]:has-text("Save this post as a draft") button:has-text("Go back")',
    'div[role="alertdialog"]:has-text("rascunho") button[aria-label="Fechar"]', 'div[role="alertdialog"]:has-text("draft") button[aria-label="Dismiss"]',
    'div[role="alertdialog"]:has-text("rascunho") button:has-text("Voltar")', 'div[role="alertdialog"]:has-text("draft") button:has-text("Go back")',
    'div[role="dialog"]:has-text("notificações") button:has-text("Agora não")', 'div[role="dialog"]:has-text("notifications") button:has-text("Not now")',
  ],
  agenda: null,
  comoLogar: 'O cliente entra com o e-mail e a senha DELE na janela; se o LinkedIn mandar código, ele digita o que chegou.',
  urlLogin: () => `${base()}/login`,
  urlInicio: () => `${base()}/feed/`,
  urlEhLogin: (u) => /\/(login|uas\/login|checkpoint|authwall|signup)/.test(u),
  noLogin: async (page) => /\/(login|uas\/login|checkpoint|authwall|signup)/.test(page.url()),

  validar(t, arqs) {
    const e = [];
    const videos = arqs.filter((a) => /\.(mp4|mov)$/i.test(a));
    if (videos.length > 1 || (videos.length && arqs.length > 1)) e.push('LinkedIn: 1 vídeo sozinho ou até 20 fotos');
    if (arqs.length > 20) e.push('LinkedIn aceita até 20 fotos');
    return e;
  },

  async quemSou(page) {
    const r = await page.evaluate(async (b) => {
      try {
        const csrf = (document.cookie.match(/JSESSIONID="?([^";]+)/) || [])[1] || '';
        const x = await fetch(`${b}/voyager/api/me`, { credentials: 'include', headers: { 'csrf-token': csrf, accept: 'application/json' } });
        return await x.json();
      } catch (e) { return { erro: String(e) }; }
    }, base()).catch(() => null);
    const mp = r?.miniProfile || (r?.included || []).find((x) => x.publicIdentifier);
    if (mp?.publicIdentifier) return { usuario: '@' + mp.publicIdentifier, nome: [mp.firstName, mp.lastName].filter(Boolean).join(' ') };
    const href = await page.locator('a[href*="/in/"]').first().getAttribute('href', { timeout: 4000 }).catch(() => null);
    const m = href && href.match(/\/in\/([\w%.-]+)/);
    return m ? { usuario: '@' + decodeURIComponent(m[1]), nome: '' } : null;
  },

  async publicar(s, t, arqs) {
    const page = s.page;
    const prints = [];
    await s.etapa('abrir "Começar um post"', () => s.clicar(S.comecar, { timeout: 30000 }));
    if (arqs.length) {
      await s.etapa(`enviar ${arqs.length > 1 ? arqs.length + ' fotos' : 'a mídia'}`, async () => {
        await s.enviarArquivos(`div[role="dialog"] ${S.arquivo}`, S.midia, arqs);
        for (let i = 0; i < 3 && !(await s.ve(S.editor)); i++) { await s.clicar(S.avancar, { timeout: 10 * 60e3 }); await s.espera(1500); }
      });
    }
    await s.etapa('escrever o texto', async () => {
      const ed = page.locator(S.editor.join(', ')).first();
      await ed.waitFor({ timeout: 30000 });
      const texto = String(t.legenda || '').trim();
      for (let i = 0; ; i++) {
        await ed.click({ timeout: 10000 }); await s.humano();
        await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A'); await page.keyboard.press('Backspace');
        await s.digitar(texto);
        try { await s.conferirTexto(ed, texto); break; } catch (e) { if (i >= 1) throw new Error('o texto do post ' + e.message.replace(/^o texto /, '')); s.log('  … o texto não ficou igual; escrevo de novo'); }
      }
    });
    const p1 = await s.print(`${t.id}-pronto`); if (p1) prints.push(p1);
    if (t.simular) return { ok: true, simulacao: true, modo: 'agora', prints, aviso: 'simulação: parei antes de Publicar, nada foi ao ar' };

    await s.etapa('clicar em Publicar', async () => {
      const ate = Date.now() + 10 * 60e3; // vídeo: o botão só libera depois do envio
      while (Date.now() < ate) {
        const b = page.locator(S.publicar.join(', ')).first();
        if (await b.isEnabled({ timeout: 1000 }).catch(() => false) && (await b.getAttribute('aria-disabled').catch(() => null)) !== 'true') { await s.humano(); await s.clicar(S.publicar, { timeout: 30000 }); return; }
        s.caiu(); await s.limparTela();
        await s.espera(3000);
      }
      throw new Error('o botão Publicar não liberou em 10 min');
    });
    const ok = await s.etapa('confirmar que saiu', async () => {
      const ate = Date.now() + (Number(process.env.ROBO_REDES_CONFIRMA_MS) || 3 * 60e3);
      while (Date.now() < ate) {
        if (await page.getByText(S.feito).first().isVisible().catch(() => false)) return true;
        if (module.exports.urlEhLogin(page.url())) return false;
        if (await page.locator('text=/(algo deu errado|something went wrong|não foi possível publicar|couldn.t post)/i').first().isVisible().catch(() => false)) return false;
        if (!(await s.ve(S.editor)) && !(await s.ve(S.publicar)) && !(await s.ve('div[role="dialog"], div[role="alertdialog"]'))) return true; // a caixa do post fechou sozinha
        await s.espera(2000);
      }
      return false;
    });
    const p2 = await s.print(`${t.id}-depois`); if (p2) prints.push(p2);
    if (!ok) return { ok: false, talvezSaiu: true, erro: 'cliquei em Publicar mas não vi a confirmação; conferir no perfil antes de pedir de novo', passo: s.passo, prints };
    return { ok: true, modo: 'agora', quando: new Date().toISOString(), perfil: `https://www.linkedin.com/in/${String(t.conta).replace(/^@/, '').replace(/^in\//, '')}/recent-activity/all/`, prints };
  },
};
