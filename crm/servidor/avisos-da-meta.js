// Recebe os avisos da Meta (comentário, direct, resposta e marcação em story). Guarda primeiro, trata depois.
const { createHmac, timingSafeEqual } = require('node:crypto');

/** Confere que o aviso veio mesmo da Meta. Usa os bytes como chegaram, antes de ler o conteúdo. */
function assinaturaVale(bytes, cabecalho, segredo) {
  if (!segredo) return false;
  const certo = Buffer.from('sha256=' + createHmac('sha256', segredo).update(bytes).digest('hex')), veio = Buffer.from(String(cabecalho || ''));
  return certo.length === veio.length && timingSafeEqual(certo, veio);
}

/** Um aviso da Meta pode trazer vários acontecimentos, de contas diferentes. */
function separar(corpo) {
  const saida = [];
  if (corpo.object === 'instagram') for (const e of corpo.entry || []) {
    for (const m of e.changes || []) if (m.field === 'comments' && m.value && m.value.id) {
      const v = m.value, proprio = v.from && String(v.from.id) === String(e.id);
      if (!proprio) saida.push({ rede: 'instagram', conta: String(e.id), id: `c:${v.id}`, gatilho: 'comentario', corpo: v }); // a nossa própria resposta também chega como comentário
    }
    for (const m of e.messaging || []) if (m.message && m.message.mid && !m.message.is_deleted) {
      const { message: g } = m, anexos = g.attachments || [];
      const gatilho = g.is_echo ? 'enviada' : g.reply_to && g.reply_to.story ? 'resposta_story' : anexos.some(a => a.type === 'story_mention') ? 'mencao_story' : 'direct';
      saida.push({ rede: 'instagram', conta: String(e.id), id: `m:${g.mid}`, gatilho, corpo: m });
    }
  }
  if (corpo.object === 'whatsapp_business_account') for (const e of corpo.entry || []) for (const m of e.changes || []) {
    const v = m.value || {}, conta = v.metadata && String(v.metadata.phone_number_id);
    for (const g of v.messages || []) saida.push({ rede: 'whatsapp_oficial', conta, id: `w:${g.id}`, gatilho: 'whatsapp_mensagem', corpo: { ...g, contato: (v.contacts || [])[0] } });
  }
  return saida;
}

/** Guarda na empresa certa. Repetido não entra. Conta que não é nossa é ignorada. */
async function guardar(banco, lista) {
  let novos = 0;
  for (const a of lista) {
    const [dono] = await banco.fora('select * from crm.dono_da_conta($1,$2)', [a.rede, a.conta]);
    if (!dono) continue;
    novos += (await banco.naEmpresa(dono.empresa_id, q => q(
      `insert into crm.eventos (empresa_id, externo_id, gatilho, corpo) values ($1,$2,$3,$4) on conflict do nothing returning 1`,
      [dono.empresa_id, a.id, a.gatilho, { ...a.corpo, conexao: dono.conexao_id }]))).length;
  }
  return novos;
}

module.exports = { assinaturaVale, separar, guardar };
