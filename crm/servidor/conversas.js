// Transforma o que chega em conversa e responde. Dois passos separados:
//   1. receber: rápido, uma transação, guarda contato e mensagem.
//   2. responder: espera a pessoa terminar de escrever, chama a IA e só envia se nada mudou no meio.
const { randomInt } = require('node:crypto');
const R = require('../motor/regras'), Agenda = require('../motor/agenda'), Cerebro = require('../motor/cerebro'), Passagem = require('../motor/passagem');
const ESPERA = 6e3, TENTATIVAS = 3;
const ms = d => (d ? new Date(d).getTime() : 0);
const canalDe = rede => rede.replace(/_.*/, '');

/** Lê um aviso guardado, de qualquer rede, no mesmo formato. */
function ler(gatilho, c) {
  if (gatilho === 'comentario') return { pessoa: String(c.from.id), arroba: c.from.username, texto: c.text || '', post: c.media && c.media.id, comentario: c.id, em: Date.now() };
  if (c.key) { // WhatsApp comum
    const m = c.message || {}, jid = [c.key.remoteJidAlt, c.key.senderPn, c.key.remoteJid].find(x => /@s\.whatsapp\.net$/.test(x || '')) || c.key.remoteJid;
    const texto = m.conversation || (m.extendedTextMessage && m.extendedTextMessage.text) || '';
    const tipo = texto ? 'texto' : m.audioMessage ? 'audio' : m.reactionMessage || m.stickerMessage || m.protocolMessage ? 'nada' : 'arquivo';
    return { pessoa: jid, nome: c.key.fromMe ? undefined : c.pushName, telefone: /@s\./.test(jid) ? jid.replace(/\D/g, '') : null, texto, tipo, em: (+c.messageTimestamp || 0) * 1000 || Date.now(),
      som: m.audioMessage && { chave: { id: c.key.id, remoteJid: c.key.remoteJid, fromMe: !!c.key.fromMe }, segundos: +m.audioMessage.seconds || 0 } };
  }
  if (c.contato || c.type) { // WhatsApp oficial
    const texto = c.text ? c.text.body : c.button ? c.button.text : '';
    return { pessoa: c.from, nome: c.contato && c.contato.profile && c.contato.profile.name, telefone: c.from, texto, tipo: texto ? 'texto' : c.type === 'audio' ? 'audio' : ['reaction', 'sticker'].includes(c.type) ? 'nada' : 'arquivo', em: +c.timestamp * 1000, som: c.audio && { midia: c.audio.id } };
  }
  const g = c.message, a = (g.attachments || [])[0], eco = g.is_echo; // Instagram
  return { pessoa: String(eco ? c.recipient.id : c.sender.id), texto: g.text || '', tipo: g.text ? 'texto' : !a || a.type === 'story_mention' ? 'nada' : a.type === 'audio' ? 'audio' : 'arquivo', em: +c.timestamp || Date.now(),
    som: a && a.type === 'audio' && a.payload && { url: a.payload.url } };
}

module.exports = function conversas({ banco, fila, ia, ouvir = null }) {
  const anotar = (q, k, de, texto, mais = {}) => q(
    `insert into crm.mensagens (empresa_id, conversa_id, de, texto, externo_id, estado) values ($1,$2,$3,$4,$5,$6) on conflict do nothing returning id`,
    [k.empresa_id, k.id, de, texto, mais.externoId || null, mais.estado || 'recebida']).then(r => r[0] && r[0].id);
  const passar = async (q, k, motivo) => {
    await q(`update crm.conversas set quem='pessoa', motivo_pessoa=$2, responder_em=null where id=$1`, [k.id, motivo]);
    await anotar(q, k, 'sistema', 'O assistente passou a conversa para a equipe: ' + motivo);
  };

  /** Escreve na conversa e coloca na fila, na mesma transação: ou acontecem os dois, ou nenhum. */
  async function falar(q, k, conexao, texto, corpo, valeAte, de = 'robo') {
    const id = await anotar(q, k, de, texto, { estado: 'na_fila' });
    await q(`insert into crm.tarefas (empresa_id, conexao_id, tipo, corpo, chave, vale_ate) values ($1,$2,'responder',$3,$4,$5)`,
      [k.empresa_id, conexao, { modo: 'direct', para: k.destino, texto, ...corpo, mensagem: id }, `msg:${id}`, new Date(valeAte || ms(k.ultima_do_contato) + R.LIMITES.janela)]);
  }

  async function pode(q, k, conexao, extra = {}) {
    const [s] = await q(`select (select count(*)::int from crm.mensagens m where m.conversa_id=$1 and m.de='robo'
        and m.id > coalesce((select max(id) from crm.mensagens where conversa_id=$1 and de='contato'),0)) seguidas,
      (select count(*)::int from crm.mensagens m join crm.conversas c on c.id=m.conversa_id where c.canal='whatsapp' and m.de='robo' and m.criada_em > now() - interval '24 hours') hoje`, [k.id]);
    const [p] = await q('select saiu_em from crm.contatos where id=$1', [k.contato_id]);
    return R.podeEnviar({ canal: k.canal, conexao: conexao.rede === 'whatsapp_oficial' ? 'oficial' : 'nao_oficial', agora: Date.now(), ultimaDoContato: ms(k.ultima_do_contato),
      saiu: !!p.saiu_em, humano: k.quem === 'pessoa', seguidas: s.seguidas, enviadasHoje: s.hoje, ...extra });
  }

  /** A equipe já tinha cadastrado esta pessoa, à mão ou por planilha? Compara DDD e 8 últimos números: o WhatsApp às vezes esconde o nono dígito. */
  async function cadastrado(q, canal, p) {
    if (canal === 'instagram' && p.arroba) {
      const [i] = await q(`delete from crm.identidades where rede='instagram' and externo_id=$1 returning contato_id`, ['perfil:' + p.arroba.toLowerCase()]);
      return i && i.contato_id;
    }
    if (canal !== 'whatsapp' || !p.telefone) return null;
    const chave = t => t.slice(0, 4) + t.slice(-8);
    const l = await q(`select id, telefone from crm.contatos c where right(telefone, 8) = right($1, 8) and not exists (select 1 from crm.identidades i where i.contato_id=c.id and i.rede='whatsapp') order by criado_em`, [p.telefone]);
    const c = l.find(x => chave(x.telefone) === chave(p.telefone)); return c && c.id;
  }

  /** Acha ou cria a pessoa e a conversa neste canal. */
  async function abrir(q, empresaId, canal, p, gatilho, origem = null) {
    let [i] = await q('select contato_id from crm.identidades where rede=$1 and externo_id=$2', [canal, p.pessoa]);
    if (!i) {
      // veio do Instagram com o código: é a mesma pessoa, não um contato novo
      const cod = canal === 'whatsapp' && Passagem.achar(p.texto, (await q('select contato_id, codigo, vence_em, usado_em from crm.passes where vence_em > now()'))
        .map(x => ({ id: x.contato_id, passe: { codigo: x.codigo, usado: !!x.usado_em, vence: ms(x.vence_em) } })), Date.now());
      if (cod) await q('update crm.passes set usado_em=now() where codigo=$1', [cod.passe.codigo]);
      const contato = cod ? cod.id : await cadastrado(q, canal, p) || (await q('insert into crm.contatos (empresa_id, nome, telefone, origem_rede, origem_gatilho, origem_texto) values ($1,$2,$3,$4,$5,$6) returning id', [empresaId, p.nome || null, p.telefone, canal, gatilho, origem]))[0].id;
      await q('insert into crm.identidades (empresa_id, contato_id, rede, externo_id, arroba) values ($1,$2,$3,$4,$5)', [empresaId, contato, canal, p.pessoa, p.arroba || null]);
      if (cod && p.telefone) await q('update crm.contatos set telefone=coalesce(telefone,$2) where id=$1', [contato, p.telefone]);
      i = { contato_id: contato, passou: !!cod };
    }
    await q(`insert into crm.negocios (empresa_id, contato_id) values ($1,$2) on conflict do nothing`, [empresaId, i.contato_id]);
    const [nova] = await q('insert into crm.conversas (empresa_id, contato_id, canal, destino) values ($1,$2,$3,$4) on conflict (contato_id, canal) do nothing returning *', [empresaId, i.contato_id, canal, p.pessoa]);
    const k = nova || (await q('select * from crm.conversas where contato_id=$1 and canal=$2 for update', [i.contato_id, canal]))[0];
    return { ...k, nova: !!nova, passou: !!i.passou };
  }

  async function receber(empresaId, externoId) {
    return banco.naEmpresa(empresaId, async q => {
      const [ev] = await q('select * from crm.eventos where externo_id=$1 and tratado_em is null for update skip locked', [externoId]);
      if (!ev) return null;
      const fim = r => q('update crm.eventos set tratado_em=now(), resultado=$2 where externo_id=$1', [externoId, r]).then(() => r);
      const [conexao] = await q('select * from crm.conexoes where id=$1', [ev.corpo.conexao]);
      if (!conexao) return fim('conexão removida');
      const canal = canalDe(conexao.rede), p = ler(ev.gatilho, ev.corpo), [emp] = await q('select * from crm.empresas where id=$1', [empresaId]);
      await q('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`${empresaId}:${canal}:${p.pessoa}`]); // duas mensagens da mesma pessoa ao mesmo tempo: uma espera a outra
      if (ev.gatilho === 'enviada') return fim(await saiuDaConta(q, empresaId, canal, p, externoId));

      const regras = (await q('select * from crm.regras')).map(r => ({ ...r, post: r.post || undefined }));
      const regra = R.escolherRegra({ gatilho: ev.gatilho, texto: p.texto, post: p.post }, regras);

      if (ev.gatilho === 'comentario') {
        if (!regra) return fim('sem palavra combinada');
        const k = await abrir(q, empresaId, canal, p, ev.gatilho, regra.nome);
        await anotar(q, k, 'contato', p.texto, { externoId });
        if (!emp.assistente_em.includes(canal)) { await passar(q, k, 'assistente desligado'); return fim('desligado'); }
        // quem comenta em vários posts no mesmo dia recebe um convite só
        const [ja] = await q(`select 1 from crm.mensagens where conversa_id=$1 and de='robo' and criada_em > now() - interval '24 hours' limit 1`, [k.id]);
        if (ja) return fim('já convidado hoje');
        const x = await pode(q, k, conexao, { gatilho: 'comentario', eventoEm: ms(ev.recebido_em) });
        if (!x.pode) return fim(x.motivo);
        const publica = regra.resposta_publica || [];
        if (publica.length) await q(`insert into crm.tarefas (empresa_id, conexao_id, tipo, corpo, chave) values ($1,$2,'responder',$3,$4) on conflict do nothing`,
          [empresaId, conexao.id, { modo: 'comentario', comentario: p.comentario, texto: publica[randomInt(publica.length)] }, `pub:${p.comentario}`]);
        await falar(q, k, conexao.id, regra.abertura, x.modo === 'direct' ? {} : { modo: 'privada', comentario: p.comentario }, x.modo === 'direct' ? null : ms(ev.recebido_em) + R.LIMITES.privada);
        return fim('convidado');
      }

      if (p.tipo === 'nada' && ev.gatilho !== 'mencao_story') return fim('sem texto');
      const k = await abrir(q, empresaId, canal, p, ev.gatilho), em = new Date(Math.min(p.em, Date.now()));
      const texto = p.texto || (ev.gatilho === 'mencao_story' ? '(marcou o perfil no story)' : p.tipo === 'audio' ? '(mandou um áudio)' : '(mandou um arquivo)');
      const mensagem = await anotar(q, k, 'contato', texto, { externoId });
      if (!mensagem) return fim('repetida');
      await q('update crm.conversas set ultima_do_contato=greatest(ultima_do_contato,$2), lembretes=0, encerrada_em=null where id=$1', [k.id, em]);
      k.ultima_do_contato = em;
      await q(`update crm.negocios n set etapa='conversando', etapa_desde=now() where contato_id=$1 and etapa='novo' and (select count(*) from crm.mensagens where conversa_id=$2 and de='contato') > 1`, [k.contato_id, k.id]);

      if (p.tipo === 'audio' && p.som && ouvir && !(p.som.segundos > ouvir.MAXIMO)) {
        await q(`insert into crm.audios (mensagem_id, empresa_id, conversa_id, conexao_id, gatilho, onde, nova) values ($1,$2,$3,$4,$5,$6,$7)`, [mensagem, empresaId, k.id, conexao.id, ev.gatilho, p.som, k.nova]);
        return fim('ouvindo');
      }
      return fim(await seguir(q, k, conexao, emp, ev.gatilho, p));
    });
  }

  /** O que fazer com uma mensagem já guardada: parar, passar para a equipe ou responder. Áudio ouvido entra aqui como texto. */
  async function seguir(q, k, conexao, emp, gatilho, p) {
    const canal = k.canal;
    const regra = R.escolherRegra({ gatilho, texto: p.texto, post: p.post }, (await q('select * from crm.regras')).map(r => ({ ...r, post: r.post || undefined })));
    const t = R.triagem(p.texto);
    if (t.acao === 'sair') {
      await q('update crm.contatos set saiu_em=now() where id=$1', [k.contato_id]); await q('update crm.conversas set responder_em=null where id=$1', [k.id]);
      await anotar(q, k, 'sistema', 'Pediu para não receber mensagens. O assistente não escreve mais.'); return 'saiu';
    }
    if (k.quem === 'pessoa') return 'com a equipe';
    if (!emp.assistente_em.includes(canal)) { await passar(q, k, 'assistente desligado'); return 'desligado'; }
    const x = await pode(q, k, conexao); if (!x.pode) { await passar(q, k, x.motivo); return x.motivo; }
    if (t.acao === 'humano') { await falar(q, k, conexao.id, 'Entendi. Já chamei uma pessoa da equipe para falar com você aqui mesmo.'); await passar(q, k, t.motivo); return 'para a equipe'; }
    if (p.tipo === 'arquivo') { await passar(q, k, 'mandou um arquivo'); return 'para a equipe'; }
    if (p.tipo === 'audio') {
      const [antes] = await q(`select 1 from crm.mensagens where conversa_id=$1 and texto='(mandou um áudio)' offset 1`, [k.id]);
      if (antes) { await passar(q, k, 'mandou áudios que não deu para ouvir'); return 'para a equipe'; }
      await falar(q, k, conexao.id, 'Não consegui ouvir este áudio. Pode me escrever?'); return 'pediu texto';
    }
    if (k.passou) {
      const [m] = await q(`select inicio from crm.reunioes where contato_id=$1 and inicio > now() and situacao in ('marcada','confirmada') order by inicio limit 1`, [k.contato_id]);
      await falar(q, k, conexao.id, m ? `Achei você! Sua conversa está marcada para ${Agenda.rotulo(ms(m.inicio))}. Eu te lembro por aqui.` : 'Achei você! Continuamos por aqui.'); return 'veio do Instagram';
    }
    if (k.nova && regra && regra.abertura) { await falar(q, k, conexao.id, regra.abertura); return 'abertura'; }
    if (gatilho === 'mencao_story') return 'marcou no story';
    await q('update crm.conversas set responder_em=$2, tentativas=0 where id=$1', [k.id, new Date(Date.now() + ESPERA)]);
    return 'vai responder';
  }

  /** Um áudio virou texto (ou não deu: texto vazio). A conversa segue como se a pessoa tivesse escrito. */
  async function ouvida(empresaId, mensagemId, { texto, segundos }) {
    return banco.naEmpresa(empresaId, async q => {
      const [a] = await q('delete from crm.audios where mensagem_id=$1 returning *', [mensagemId]);
      if (!a) return null; // outra rodada já cuidou
      if (texto) await q('update crm.mensagens set texto=$2, midia=$3 where id=$1', [mensagemId, texto, { audio: true, segundos }]);
      const [k] = await q('select * from crm.conversas where id=$1 for update', [a.conversa_id]), [conexao] = await q('select * from crm.conexoes where id=$1', [a.conexao_id]);
      const [emp] = await q('select * from crm.empresas where id=$1', [empresaId]), [c] = await q('select saiu_em from crm.contatos where id=$1', [k.contato_id]);
      if (c.saiu_em) return 'saiu';
      return seguir(q, { ...k, nova: a.nova }, conexao, emp, a.gatilho, { texto, tipo: texto ? 'texto' : 'audio' });
    });
  }

  /** Mensagem que saiu da própria conta: ou é o eco da nossa, ou alguém da equipe respondeu pelo celular. */
  async function saiuDaConta(q, empresaId, canal, p, externoId) {
    if (!p.texto && p.tipo === 'nada') return 'sem texto';
    const [i] = await q(`select c.* from crm.identidades i join crm.conversas c on c.contato_id=i.contato_id and c.canal=i.rede where i.rede=$1 and i.externo_id=$2`, [canal, p.pessoa]);
    if (!i) return 'conversa que não é nossa';
    const [nossa] = await q(`select 1 from crm.mensagens where conversa_id=$1 and de in ('robo','pessoa') and texto=$2 and criada_em > now() - interval '1 day' limit 1`, [i.id, p.texto]);
    if (nossa) return 'eco da nossa mensagem';
    await anotar(q, i, 'pessoa', p.texto || '(mandou um arquivo)', { externoId, estado: 'enviada' });
    if (i.quem === 'robo') await passar(q, i, 'a equipe respondeu pelo aplicativo');
    return 'a equipe respondeu';
  }

  async function responder(empresaId, id) {
    const d = await banco.naEmpresa(empresaId, async q => {
      const [k] = await q('select * from crm.conversas where id=$1', [id]);
      const [conexao] = await q(`select * from crm.conexoes where rede like $1 || '%' and situacao <> 'desligada' order by (situacao='conectada') desc limit 1`, [k.canal]);
      const [emp] = await q('select * from crm.empresas where id=$1', [empresaId]), [c] = await q('select * from crm.contatos where id=$1', [k.contato_id]);
      const msgs = (await q('select * from (select id, de, texto, midia from crm.mensagens where conversa_id=$1 order by id desc limit 25) x order by id', [id]));
      const reunioes = await q(`select id, contato_id, inicio, fim from crm.reunioes where fim > now() and situacao in ('marcada','confirmada')`);
      const parar = async motivo => { if (motivo) await passar(q, k, motivo); await q('update crm.conversas set responder_em=null, ocupada_ate=null where id=$1', [id]); return null; };
      if (k.quem === 'pessoa' || c.saiu_em) return parar();
      if (!emp.assistente_em.includes(k.canal)) return parar('assistente desligado');
      if (!conexao) return parar('canal sem conexão');
      // ainda há áudio desta pessoa por ouvir: responder agora seria responder pela metade
      if ((await q('select 1 from crm.audios where conversa_id=$1 limit 1', [id])).length) { await q(`update crm.conversas set responder_em=now() + interval '3 seconds', ocupada_ate=null where id=$1`, [id]); return null; }
      const x = await pode(q, k, conexao); if (!x.pode) return parar(x.motivo);
      const horarios = emp.agenda.blocos ? Agenda.oferecer(emp.agenda, reunioes.map(r => ({ inicio: ms(r.inicio), fim: ms(r.fim) })), Date.now(), 6).map((t, i) => ({ codigo: 'h' + (i + 1), rotulo: Agenda.rotulo(t), inicio: t })) : [];
      return { k, conexao, emp, c, msgs, horarios, marcada: reunioes.find(r => r.contato_id === c.id) };
    });
    if (!d) return 'parou';
    const robo = { oque: '', oferta: '', tom: 'próximo e breve', reuniao: 'conversa', respostas: [], qualificar: ['o que a pessoa quer resolver'], ...d.emp.robo, nome: d.emp.nome };
    let r;
    try {
      const a = await ia(Cerebro.instrucoes(robo), Cerebro.contexto({ agora: Agenda.rotulo(Date.now()), canal: d.k.canal === 'instagram' ? 'direct do Instagram' : 'WhatsApp',
        origem: (R.GATILHOS[d.c.origem_gatilho] || { nome: 'Mensagem' }).nome, nome: d.c.nome, marcada: d.marcada ? Agenda.rotulo(ms(d.marcada.inicio)) : '', horarios: d.horarios, mensagens: d.msgs.filter(m => m.de !== 'sistema').map(m => (m.midia && m.midia.audio ? { ...m, texto: '(por áudio) ' + m.texto } : m)) }));
      await banco.naEmpresa(empresaId, q => q(`insert into crm.uso (empresa_id, dia, item, quantidade) select $1, (now() at time zone 'America/Recife')::date, key, value::bigint from jsonb_each_text($2)
        on conflict (empresa_id, dia, item) do update set quantidade = crm.uso.quantidade + excluded.quantidade`, [empresaId, a.uso]));
      r = Cerebro.conferir(a.texto, robo, d.horarios);
    } catch (e) {
      console.error('ia:', e.message);
      return banco.naEmpresa(empresaId, async q => {
        const [{ tentativas }] = await q(`update crm.conversas set tentativas=tentativas+1, ocupada_ate=null, responder_em=now() + interval '20 seconds' * (tentativas+1) where id=$1 returning tentativas`, [id]);
        if (tentativas >= TENTATIVAS) await passar(q, d.k, 'a inteligência não respondeu');
        return 'ia falhou';
      });
    }
    return banco.naEmpresa(empresaId, q => aplicar(q, d, r));
  }

  async function aplicar(q, d, r) {
    const { conexao, c, horarios } = d, [k] = await q('select * from crm.conversas where id=$1 for update', [d.k.id]);
    const [{ ultima }] = await q('select max(id) ultima from crm.mensagens where conversa_id=$1', [k.id]);
    await q('update crm.conversas set ocupada_ate=null where id=$1', [k.id]);
    if (k.quem === 'pessoa') return 'a equipe assumiu';
    // A pessoa escreveu enquanto a IA pensava: a resposta ficou velha. A mensagem nova já marcou outra volta.
    if (ultima !== d.msgs[d.msgs.length - 1].id) return 'mensagem nova no meio';
    await q('update crm.conversas set responder_em=null, tentativas=0 where id=$1', [k.id]);

    if (r.acao === 'marcar') {
      const h = horarios.find(x => x.codigo === r.horario), mudou = !!d.marcada;
      await q('savepoint agenda');
      try {
        if (mudou) await q(`update crm.reunioes set situacao='cancelada' where id=$1`, [d.marcada.id]); // remarcar libera o horário antigo
        await q('insert into crm.reunioes (empresa_id, contato_id, inicio, fim) values ($1,$2,$3,$4)', [k.empresa_id, c.id, new Date(h.inicio), new Date(h.inicio + d.emp.agenda.duracao * 60e3)]);
      } catch (e) {
        if (e.code !== '23P01') throw e; // 23P01: outra pessoa pegou este horário agora
        await q('rollback to savepoint agenda');
        const outros = horarios.filter(x => x !== h).slice(0, 2).map(x => x.rotulo).join(' ou ');
        await falar(q, k, conexao.id, outros ? `Esse horário acabou de ser ocupado. Fica bom ${outros}?` : 'Esse horário acabou de ser ocupado. Vou ver outro e já te falo.');
        if (!outros) await passar(q, k, 'sem horário livre na agenda');
        return 'horário ocupado';
      }
      for (const m of r.mensagens) await falar(q, k, conexao.id, m);
      await falar(q, k, conexao.id, `${mudou ? 'Remarcado' : 'Marcado'}: ${h.rotulo}.`);
      await convidar(q, k, conexao.id, 'Me chama no WhatsApp para receber o link e o lembrete. É só tocar e enviar a mensagem pronta: ');
    } else {
      for (const m of r.mensagens) await falar(q, k, conexao.id, m);
      if (r.acao === 'whatsapp') await convidar(q, k, conexao.id, 'Continuo com você no WhatsApp. É só tocar e enviar a mensagem pronta: ');
      if (r.acao === 'humano') await passar(q, k, r.motivo || r.resumo || 'assunto para uma pessoa');
    }
    if (r.nome) await q('update crm.contatos set nome=coalesce(nome,$2) where id=$1', [c.id, r.nome]);
    await q(`update crm.negocios set nota=coalesce($2,nota), resumo=coalesce($3,resumo), etapa=$4::text, fechado_em=case when $4='perdido' then now() else fechado_em end,
             etapa_desde=case when etapa=$4 then etapa_desde else now() end where contato_id=$1 and fechado_em is null
             and not (etapa='reuniao' and $4 in ('conversando','qualificado'))`,
      [c.id, r.nota || null, r.resumo || null, r.acao === 'marcar' ? 'reuniao' : r.acao === 'sem_interesse' ? 'perdido' : r.nota >= 7 ? 'qualificado' : 'conversando']);
    return r.acao;
  }

  /** Manda o link do WhatsApp com o código desta pessoa. Só existe se o WhatsApp estiver conectado. */
  async function convidar(q, k, conexaoId, frase) {
    if (k.canal !== 'instagram') return;
    const [w] = await q(`select conta from crm.conexoes where rede like 'whatsapp%' and situacao='conectada' limit 1`);
    if (!w || !Passagem.numero(w.conta)) return;
    const [ja] = await q('select codigo from crm.passes where contato_id=$1 and usado_em is null and vence_em > now() limit 1', [k.contato_id]);
    const passe = ja || Passagem.criar(Date.now(), randomInt);
    if (!ja) await q('insert into crm.passes (empresa_id, contato_id, codigo, vence_em) values ($1,$2,$3,$4)', [k.empresa_id, k.contato_id, passe.codigo, new Date(passe.vence)]);
    await falar(q, k, conexaoId, frase + Passagem.link(w.conta, passe));
  }

  const conversaDe = async (q, contatoId, canal) => (await q(`select k.* from crm.conversas k where contato_id=$1 and ($2::text is null or canal=$2) order by (select max(id) from crm.mensagens where conversa_id=k.id) desc nulls last limit 1 for update`, [contatoId, canal || null]))[0];

  /** A equipe assume a conversa ou devolve ao assistente. Vale para todos os canais da pessoa. */
  async function dono(q, contatoId, quem) {
    for (const k of await q('select * from crm.conversas where contato_id=$1 and quem<>$2 for update', [contatoId, quem])) {
      // ao devolver, se a última fala é da pessoa, o assistente responde
      const [u] = await q(`select de from crm.mensagens where conversa_id=$1 and de<>'sistema' order by id desc limit 1`, [k.id]), falta = quem === 'robo' && u && u.de === 'contato';
      await q('update crm.conversas set quem=$2, motivo_pessoa=$3, responder_em=$4, tentativas=0 where id=$1', [k.id, quem, quem === 'pessoa' ? 'equipe assumiu' : null, falta ? new Date() : null]);
      await anotar(q, k, 'sistema', quem === 'pessoa' ? 'A equipe assumiu a conversa' : 'A conversa voltou para o assistente');
    }
  }

  /** Mensagem escrita por uma pessoa da equipe na tela. Devolve o motivo quando não pode sair. */
  async function equipe(q, contatoId, texto, canal) {
    const k = await conversaDe(q, contatoId, canal); if (!k) return 'Esta pessoa ainda não escreveu. A conversa começa quando ela chamar.';
    const [conexao] = await q(`select * from crm.conexoes where rede like $1 || '%' and situacao <> 'desligada' order by (situacao='conectada') desc limit 1`, [k.canal]);
    if (!conexao) return 'Este canal não está conectado.';
    const x = await pode(q, k, conexao, { humano: false, seguidas: 0, enviadasHoje: 0 });
    if (!x.pode) return x.motivo;
    if (x.modo === 'modelo_aprovado') return 'Passaram 24 h da última mensagem da pessoa. Agora só com um modelo aprovado pelo WhatsApp.';
    if (k.quem !== 'pessoa') await dono(q, contatoId, 'pessoa');
    await falar(q, k, conexao.id, texto, {}, null, 'pessoa'); return null;
  }

  /** Lembrete que sai sozinho. Devolve o motivo quando não pode sair. */
  async function lembrar(q, k, texto, { reuniao = false } = {}) {
    const [conexao] = await q(`select * from crm.conexoes where rede like $1 || '%' and situacao='conectada' limit 1`, [k.canal]);
    if (!conexao) return 'Este canal não está conectado.';
    // com reunião marcada a pessoa espera o lembrete, mesmo que a equipe esteja cuidando da conversa
    const x = await pode(q, k, conexao, reuniao ? { humano: false, seguidas: 0 } : {});
    if (!x.pode) return x.motivo; if (x.modo === 'modelo_aprovado') return 'Só com um modelo aprovado.';
    await falar(q, k, conexao.id, texto); return null;
  }

  async function rodada(limite = 20) {
    // em ordem de chegada, um de cada vez: a conversa não pode ficar fora de ordem
    for (const e of await banco.fora('select * from crm.eventos_parados($1)', [100])) await receber(e.empresa_id, e.externo_id).catch(async x => {
      console.error('conversas:', e.externo_id, x.message);
      // um aviso com defeito não pode ficar rodando para sempre: depois de 5 vezes sai da frente e fica anotado
      await banco.naEmpresa(e.empresa_id, q => q(`update crm.eventos set falhas=falhas+1, resultado=$2, tratado_em=case when falhas>=4 then now() end where externo_id=$1`, [e.externo_id, 'erro: ' + x.message.slice(0, 200)]));
    });
    const lista = await banco.fora('select * from crm.pegar_respostas($1)', [limite]);
    (await Promise.allSettled(lista.map(x => responder(x.empresa_id, x.conversa_id)))).filter(x => x.status === 'rejected').forEach(x => console.error('conversas:', x.reason.message));
    await banco.fora(`insert into crm.batimentos values ('conversas', now()) on conflict (parte) do update set em = now()`);
    return lista.length;
  }

  return { receber, responder, ouvida, rodada, dono, equipe, lembrar, passar };
};
