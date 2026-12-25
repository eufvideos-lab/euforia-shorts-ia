// Lembretes que saem sozinhos: conversa parada e reunião chegando. Quando mandar é decidido em motor/lembretes.js.
const L = require('../motor/lembretes'), Agenda = require('../motor/agenda');
const PADRAO = ['Oi, {nome}! Ficou alguma dúvida?', '{nome}, ainda quer ver isso? Se sim, me diz o melhor horário para você.'];
const ms = d => (d ? new Date(d).getTime() : 0), primeiro = n => String(n || '').replace(/^Dra?\. /, '').trim().split(' ')[0];
/** Sem nome, a frase continua certa. */
const frase = (t, nome) => (nome ? t.replaceAll('{nome}', nome) : t.replace(/,? ?\{nome\}([,!])? ?/g, (x, p, i) => (i ? (p || '') + ' ' : '')).trim().replace(/^./, c => c.toUpperCase()));

module.exports = function lembretes({ banco, conversas }) {
  async function empresa(id, agora) {
    let n = 0;
    const [emp] = await banco.naEmpresa(id, q => q('select * from crm.empresas where id=$1', [id]));
    const paradas = await banco.naEmpresa(id, q => q(`select k.id from crm.conversas k join crm.contatos c on c.id=k.contato_id and c.saiu_em is null
      join crm.negocios g on g.contato_id=c.id and g.fechado_em is null and g.etapa in ('novo','conversando','qualificado')
      where k.quem='robo' and k.lembretes < 2 and k.responder_em is null and k.canal = any($1) and k.ultima_do_contato between $2 and $3`, [emp.assistente_em, new Date(agora - 864e5), new Date(agora - 3 * 36e5)]));
    // uma conversa por transação: um erro numa não segura as outras
    for (const { id: kid } of paradas) n += await banco.naEmpresa(id, async q => {
      const [k] = await q(`select * from crm.conversas where id=$1 and quem='robo' for update skip locked`, [kid]); if (!k) return 0;
      const [u] = await q(`select de, criada_em from crm.mensagens where conversa_id=$1 and de<>'sistema' order by id desc limit 1`, [kid]); if (!u || u.de !== 'robo') return 0;
      const t = L.conversa({ ultimaDoContato: ms(k.ultima_do_contato), lembretes: k.lembretes, ultimaNossa: ms(u.criada_em) }); if (!t || t > agora) return 0;
      const [c] = await q('select nome from crm.contatos where id=$1', [k.contato_id]), textos = (emp.robo.lembretes || []).length ? emp.robo.lembretes : PADRAO, texto = textos[k.lembretes];
      if (texto && await conversas.lembrar(q, k, frase(texto, primeiro(c.nome)))) return 0; // não pode sair agora: a próxima volta vê de novo
      await q('update crm.conversas set lembretes=lembretes+1 where id=$1', [kid]); return texto ? 1 : 0;
    });
    const reunioes = await banco.naEmpresa(id, q => q(`select id, inicio from crm.reunioes where not avisada and contato_id is not null and situacao='marcada' and inicio between $1 and $2`, [new Date(agora), new Date(agora + 864e5)]));
    for (const { id: rid, inicio } of reunioes) if (L.reuniao(ms(inicio)) <= agora) n += await banco.naEmpresa(id, async q => {
      const [r] = await q(`update crm.reunioes set avisada=true where id=$1 and not avisada and situacao='marcada' returning *`, [rid]); if (!r) return 0;
      if (agora - ms(r.criada_em) < 3 * 36e5) return 0; // acabou de marcar: a pessoa ainda lembra
      const [c] = await q('select * from crm.contatos where id=$1', [r.contato_id]), ks = await q('select * from crm.conversas where contato_id=$1 order by ultima_do_contato desc nulls last', [c.id]);
      const zap = ks.find(k => k.canal === 'whatsapp'), k0 = ks[0]; if (!k0) return 0;
      const via = L.viaReuniao({ saiu: !!c.saiu_em, whatsappFalou: !!(zap && zap.ultima_do_contato), canal: k0.canal, ultimaDoContato: ms(k0.ultima_do_contato), quando: agora }); if (via === 'nenhuma') return 0;
      const k = ks.find(x => x.canal === via), texto = `${primeiro(c.nome) ? `Oi, ${primeiro(c.nome)}!` : 'Oi!'} Passando para lembrar da nossa conversa: ${Agenda.rotulo(ms(r.inicio))}. Posso confirmar?`;
      if (k && !(await conversas.lembrar(q, k, texto, { reuniao: true }))) return 1;
      await conversas.passar(q, k || k0, 'lembrar da reunião de ' + Agenda.rotulo(ms(r.inicio))); return 1;
    });
    return n;
  }

  async function rodada(agora = Date.now()) {
    let n = 0;
    if (L.horaBoa(agora)) for (const { empresa_id: id } of await banco.fora('select * from crm.empresas_ativas()')) n += await empresa(id, agora).catch(e => { console.error('lembretes:', id, e.message); return 0; });
    await banco.fora(`insert into crm.batimentos values ('lembretes', now()) on conflict (parte) do update set em = now()`);
    return n;
  }
  return { rodada, frase };
};
