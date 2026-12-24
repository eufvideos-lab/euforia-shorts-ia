// Atalhos de trabalho: a mesma lista na barra e na página de início.
const ICONES = {
  painel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 20V9"/>',
  erros: '<path d="M4 12.5l3.5 3.5L14 8.5"/><path d="M16 14l5 5M21 14l-5 5"/>',
  yt: '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="M10 9l5 3-5 3z"/>',
  tt: '<path d="M14 3v11a4 4 0 1 1-4-4"/><path d="M14 3c0 3 2 5 5 5"/>',
  ig: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17 7h.01"/>',
  li: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10.5V17M8 7h.01M12 17v-6.5M12 13a2 2 0 0 1 4 0v4"/>',
  dr: '<path d="M9 3h6l7 12-3 5H5l-3-5z"/><path d="M9 3l7 12h6M15 3L5 20M8.5 15H2"/>',
  no: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/>',
  contas: '<circle cx="8" cy="15" r="4.5"/><path d="M11.5 11.5L20 3M16 7l3 3"/>',
  dc: '<path d="M7 6c3-1 7-1 10 0 2 3 3 7 3 11-1 1-3 2-4 2l-1-2c-2 .6-4 .6-6 0l-1 2c-1 0-3-1-4-2 0-4 1-8 3-11z"/><path d="M9.5 13h.01M14.5 13h.01"/>',
  wa: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9c0 3 3 6 6 6"/>',
};
const ATALHOS = [
  ['contas', 'Contas', 'Entrar nos canais e nas redes dos clientes', 'euforia://contas'],
  ['painel', 'Painel', 'Cards, pedidos e conversas', 'https://grupoeuforia.com.br/equipe'],
  ['erros', 'Erros e acertos', 'Como foi a sua semana', 'https://grupoeuforia.com.br/equipe#erros'],
  ['dc', 'Discord', 'Conversas da equipe', 'https://discord.com/app'],
  ['wa', 'WhatsApp', 'Grupos dos clientes', 'https://web.whatsapp.com/'],
  ['yt', 'YouTube Studio', 'Canais dos clientes', 'https://studio.youtube.com/'],
  ['tt', 'TikTok Studio', 'Postar e agendar', 'https://www.tiktok.com/tiktokstudio'],
  ['ig', 'Instagram', 'Reels e carrosséis', 'https://www.instagram.com/'],
  ['li', 'LinkedIn', 'Posts dos clientes', 'https://www.linkedin.com/feed/'],
  ['dr', 'Google Drive', 'Pastas dos clientes', 'https://drive.google.com/drive/shared-drives'],
  ['no', 'Notion', 'Esteira de Entregas', 'https://app.notion.com/'],
];
const icone = (i) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[i]}</svg>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const quando = (d) => {
  const t = new Date(d); if (isNaN(t)) return '';
  const h = new Date(), ontem = new Date(h); ontem.setDate(h.getDate() - 1);
  const dia = t.toDateString() === h.toDateString() ? 'hoje' : t.toDateString() === ontem.toDateString() ? 'ontem' : t.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  return `${dia}, ${t.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};
