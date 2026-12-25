// Instagram pelo instagram.com no computador (23/12/2026). Reels (1 vídeo), carrossel (2 a 10 fotos/vídeos) ou foto.
// Plano B da postagem pela API oficial da Meta (fluxos n8n de 06/11, parados na análise do app). Este caminho não
// depende de aprovação de ninguém: posta igual a uma pessoa, no perfil já logado.
// O site do Instagram não agenda: com "quando" no futuro o pedido espera na fila e o robô publica na hora (PC ligado).
const base = () => process.env.ROBO_INSTAGRAM || 'https://www.instagram.com';
const APP_ID_WEB = '936619743392459'; // id público do próprio site do Instagram (vai em toda chamada do site), não é credencial

const S = {
  criar: ['svg[aria-label="Nova publicação"]', 'svg[aria-label="New post"]', 'svg[aria-label="Criar"]', 'svg[aria-label="Create"]', 'a:has-text("Criar")', 'a:has-text("Create")'],
  subPost: ['a:has-text("Publicação")', 'a:has-text("Post")', 'div[role="button"]:has-text("Publicação")', 'span:text-is("Publicação")', 'span:text-is("Post")'],
  arquivo: 'div[role="dialog"] input[type="file"], input[type="file"][accept*="image"], input[type="file"]',
  okReels: ['div[role="dialog"] button:has-text("OK")', 'div[role="dialog"] div[role="button"]:has-text("OK")'],
  avancar: ['div[role="dialog"] div[role="button"]:text-is("Avançar")', 'div[role="dialog"] div[role="button"]:text-is("Next")', 'div[role="dialog"] button:text-is("Avançar")', 'div[role="dialog"] button:text-is("Next")'],
  legenda: ['div[role="dialog"] div[aria-label="Escreva uma legenda..."]', 'div[role="dialog"] div[aria-label="Write a caption..."]', 'div[role="dialog"] div[contenteditable="true"]', 'div[role="dialog"] textarea'],
  compartilhar: ['div[role="dialog"] div[role="button"]:text-is("Compartilhar")', 'div[role="dialog"] div[role="button"]:text-is("Share")', 'div[role="dialog"] button:text-is("Compartilhar")', 'div[role="dialog"] button:text-is("Share")'],
  feito: /(foi compartilhad|has been shared|reel compartilhado|post compartilhado|your reel has been shared|seu reel foi compartilhado)/i,
};

module.exports = {
  rede: 'instagram', nome: 'Instagram', exemploConta: '"@usuario"',
  naRede: (u) => u.startsWith(base()) || /^https:\/\/([\w-]+\.)?instagram\.com\//.test(u),
  contaValida: (c) => /^@?[\w.]{1,30}$/.test(c),
  maxLegenda: 2200, precisaMidia: true, limiteDia: 5,
  popups: [
    'div[role="dialog"]:has-text("notificações") button:has-text("Agora não")', 'div[role="dialog"]:has-text("notifications") button:has-text("Not Now")',
    'div[role="dialog"]:has-text("Salvar suas informações") button:has-text("Agora não")', 'div[role="dialog"]:has-text("Save your login") button:has-text("Not now")',
    'div[role="dialog"]:has-text("cookies") button:has-text("Recusar cookies opcionais")', 'div[role="dialog"]:has-text("cookies") button:has-text("Decline optional cookies")',
    // Esc ou clique fora abre "Descartar publicação?": sempre "Cancelar" para voltar ao post
    'div[role="dialog"]:has-text("Descartar publicação?") button:has-text("Cancelar")', 'div[role="dialog"]:has-text("Discard post?") button:has-text("Cancel")',
  ],
  agenda: null,
  comoLogar: 'O cliente entra com o usuário e a senha DELE na janela (ou pelo link "Entrar com o Facebook"); se pedir código, ele digita o que chegou no celular.',
  urlLogin: () => `${base()}/accounts/login/`,
  urlInicio: () => `${base()}/`,
  urlEhLogin: (u) => /\/accounts\/(login|signup)|\/challenge\//.test(u),
  noLogin: async (page) => /\/accounts\/login|\/challenge\//.test(page.url()) || (await page.locator('input[name="username"]').first().isVisible().catch(() => false)),

  validar(t, arqs) {
    const e = [];
    if (arqs.length > 10) e.push('carrossel do Instagram aceita até 10 mídias');
    if (arqs.some((a) => !/\.(jpe?g|png|webp|mp4|mov)$/i.test(a))) e.push('mídia do Instagram deve ser jpg, png, webp, mp4 ou mov');
    return e;
  },

  async quemSou(page) {
    const r = await page.evaluate(async ([b, app]) => {
      try { const x = await fetch(`${b}/api/v1/accounts/current_user/?edit=true`, { credentials: 'include', headers: { 'x-ig-app-id': app } }); return await x.json(); } catch (e) { return { erro: String(e) }; }
    }, [base(), APP_ID_WEB]).catch(() => null);
    const u = r?.user?.username;
    if (u) return { usuario: '@' + u, nome: r.user.full_name || '' };
    const alt = await page.locator('img[alt*="foto do perfil de"], img[alt*="profile picture"]').first().getAttribute('alt', { timeout: 4000 }).catch(() => null);
    const m = alt && alt.match(/(?:foto do perfil de|^)\s*([\w.]+)(?:'s profile picture)?/i);
    return m ? { usuario: '@' + m[1], nome: '' } : null;
  },

  async publicar(s, t, arqs) {
    const page = s.page;
    const prints = [];
    await s.etapa('abrir "Criar"', async () => {
      await s.clicar(S.criar);
      await s.clicar(S.subPost, { timeout: 4000, obrigatorio: false });
    });
    await s.etapa(arqs.length > 1 ? `enviar ${arqs.length} mídias (carrossel)` : 'enviar a mídia', async () => {
      await page.locator('div[role="dialog"]').first().waitFor({ timeout: 30000 });
      await s.enviarArquivos(S.arquivo, ['div[role="dialog"] button:has-text("Selecionar do computador")', 'div[role="dialog"] button:has-text("Select from computer")'], arqs);
      await s.espera(2000);
      await s.clicar(S.okReels, { timeout: 5000, obrigatorio: false }); // "posts de vídeo agora são reels"
    });
    await s.etapa('passar corte e filtros', async () => {
      for (let i = 0; i < 4 && !(await s.ve(S.legenda)); i++) { await s.clicar(S.avancar, { timeout: 60000 }); await s.espera(1500); }
      if (!(await s.ve(S.legenda))) throw new Error('não cheguei na tela da legenda');
    });
    await s.etapa('escrever a legenda', async () => {
      const ed = page.locator(S.legenda.join(', ')).first();
      const texto = String(t.legenda || '').trim();
      for (let i = 0; ; i++) {
        await ed.click({ timeout: 10000 }); await s.humano();
        await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A'); await page.keyboard.press('Backspace');
        await s.digitar(texto);
        try { await s.conferirTexto(ed, texto); break; } catch (e) { if (i >= 1) throw new Error('a legenda ' + e.message.replace(/^o texto /, '')); s.log('  … a legenda não ficou igual; escrevo de novo'); }
      }
    });
    const p1 = await s.print(`${t.id}-pronto`); if (p1) prints.push(p1);
    if (t.simular) return { ok: true, simulacao: true, modo: 'agora', prints, aviso: 'simulação: parei antes de Compartilhar, nada foi ao ar' };

    await s.etapa('clicar em Compartilhar', () => s.clicar(S.compartilhar));
    const ok = await s.etapa('confirmar que saiu', async () => {
      const ate = Date.now() + (Number(process.env.ROBO_REDES_CONFIRMA_MS) || 10 * 60e3); // vídeo processa antes de confirmar
      while (Date.now() < ate) {
        if (await page.getByText(S.feito).first().isVisible().catch(() => false)) return true;
        if (module.exports.urlEhLogin(page.url())) return false;
        if (await page.locator('text=/(não foi possível compartilhar|couldn.t be shared|algo deu errado|something went wrong)/i').first().isVisible().catch(() => false)) throw new Error('o Instagram recusou a publicação');
        await s.espera(3000);
      }
      return false;
    });
    const p2 = await s.print(`${t.id}-depois`); if (p2) prints.push(p2);
    await s.clicar(['div[role="dialog"] svg[aria-label="Fechar"]', 'div[role="dialog"] svg[aria-label="Close"]'], { timeout: 3000, obrigatorio: false });
    if (!ok) return { ok: false, talvezSaiu: true, erro: 'cliquei em Compartilhar mas não vi a confirmação; conferir no perfil antes de pedir de novo', passo: s.passo, prints };
    return { ok: true, modo: 'agora', formato: arqs.length > 1 ? 'carrossel' : /\.(mp4|mov)$/i.test(arqs[0]) ? 'reels' : 'foto', quando: new Date().toISOString(), perfil: `https://www.instagram.com/${String(t.conta).replace(/^@/, '')}/`, prints };
  },
};
