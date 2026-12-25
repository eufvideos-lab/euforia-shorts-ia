// Partida: abre na tela do endereço e liga a IA quando ela existe.
{ const h = location.hash.slice(1); if (TELA[h]) U.tela = h; }
// lembretes vencidos: ao abrir e a cada minuto. No servidor, quem roda é o relógio dele.
const relogio = () => { D.empresas.forEach(e => Object.values(e.redes).forEach(c => { if (c.situacao === 'conectada') c.conferidaEm = Date.now(); })); // na prévia a conferência é simulada
  if (D.empresas.reduce((n, e) => n + Robo.rodar(e), 0)) { salvar(); if (!$('#janela').open) pintar(); } };
if (CRM_API) Servidor.abrir(); else { pintar(); relogio(); setInterval(relogio, 60e3); }
if (window.claude && claude.use) claude.use('downloads').then(b => { baixador = b; if (b && U.tela === 'contatos') pintar(); });
if (!CRM_API && window.claude && claude.use) claude.use('sample').then(f => { if (f) { Robo.ligarIA(f); pintar(); } });
