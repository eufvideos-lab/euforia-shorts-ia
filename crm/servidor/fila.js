// Fila: publica e responde uma coisa por conta de cada vez, sem perder e sem repetir.
const motor = require('../motor/conexoes');
const MIN = 60e3, ESPERA_RASCUNHO = 30e3, OLHAR_DEPOIS = 2 * MIN, DESISTIR_DE_OLHAR = 30 * MIN;
const ms = d => (d ? new Date(d).getTime() : null);

module.exports = function fila({ banco, conexoes, redes }) {
  /** Coloca na fila. A mesma chave não entra duas vezes. */
  const colocar = (empresaId, { conexaoId, tipo, corpo, chave, em = Date.now(), valeAte = null }) => banco.naEmpresa(empresaId, async q => {
    const [t] = await q(`insert into crm.tarefas (empresa_id, conexao_id, tipo, corpo, chave, marcada_para, executar_em, vale_ate)
                         values ($1,$2,$3,$4,$5,$6,$6,$7) on conflict (empresa_id, chave) do nothing returning id`,
      [empresaId, conexaoId, tipo, corpo, chave, new Date(em), valeAte && new Date(valeAte)]);
    return t ? t.id : null;
  });

  async function executar(empresaId, id, agora = Date.now()) {
    const { t, l } = await banco.naEmpresa(empresaId, async q => {
      const [t] = await q('select * from crm.tarefas where id=$1', [id]);
      return { t, l: t && await conexoes.ler(q, t.conexao_id) };
    });
    if (!t) return null;
    // Cada mudança é gravada na hora, antes do próximo passo na rede.
    const mudar = campos => banco.naEmpresa(empresaId, async q => {
      const k = Object.keys(campos);
      await q(`update crm.tarefas set ${k.map((x, i) => `${x}=$${i + 2}`).join(', ')} where id=$1`, [id, ...k.map(x => campos[x])]);
      // a conversa mostra se a mensagem saiu mesmo
      const estado = { feita: 'enviada', pessoa: 'erro', cancelada: 'erro' }[campos.situacao];
      if (estado && t.corpo.mensagem) await q('update crm.mensagens set estado=$2, externo_id=coalesce(externo_id,$3) where id=$1', [t.corpo.mensagem, estado, campos.externo_id || null]);
    });
    const fim = (situacao, resultado, mais = {}) => mudar({ situacao, resultado, ...mais }).then(() => situacao);
    const depois = (espera, resultado, mais = {}) => fim('na_fila', resultado, { executar_em: new Date(agora + espera), ...mais });
    const feita = r => fim('feita', null, { feita_em: new Date(agora), enviou_sem_resposta: false, externo_id: (r && r.externoId) || null });
    const rede = redes[l.rede];

    try {
      const d = motor.tarefa({ tipo: t.tipo, situacao: t.situacao, em: ms(t.marcada_para), enviouSemResposta: t.enviou_sem_resposta }, { situacao: l.situacao }, agora);
      if (d.acao === 'esperar') return await depois(MIN, d.motivo);
      const c = conexoes.abrir(l);

      if (d.acao === 'olhar_na_rede') {
        const passou = agora - ms(t.enviada_em);
        if (passou < OLHAR_DEPOIS) return await depois(OLHAR_DEPOIS - passou, 'Conferindo na rede se já saiu.');
        const saiu = await rede.saiu(c, t);
        if (saiu === true) return await feita({ externoId: t.externo_id });
        if (saiu === null) return passou < DESISTIR_DE_OLHAR && t.tipo === 'publicar' ? await depois(OLHAR_DEPOIS, 'Conferindo na rede se já saiu.')
          : await fim('pessoa', 'A rede não confirmou se saiu. Olhe na conta antes de mandar de novo.');
        await mudar({ enviou_sem_resposta: false }); // não saiu: pode tentar de novo na próxima volta
        return await depois(0, 'Não tinha saído. Tentando de novo.');
      }
      if (d.acao === 'pessoa') return await fim('pessoa', d.motivo);
      if (t.vale_ate && agora > ms(t.vale_ate)) return await fim('cancelada', 'Passou o prazo que a rede dá para responder.');
      if (!['publicar', 'responder'].includes(t.tipo)) return await fim('pessoa', 'Esta tarefa é feita por uma pessoa.');

      if (t.tipo === 'publicar') {
        const p = await rede.preparar(c, t.corpo, t.progresso, progresso => mudar({ progresso }));
        if (!p.pronto) return await depois(ESPERA_RASCUNHO, 'A rede está processando o arquivo.');
        t.progresso = p.progresso;
      }
      // Daqui em diante pode sair. A marca é gravada ANTES: se o servidor cair agora, a volta olha na rede em vez de repetir.
      await mudar({ enviou_sem_resposta: true, enviada_em: new Date(agora) });
      return await feita(await (t.tipo === 'publicar' ? rede.publicar(c, t.corpo, t.progresso) : rede.responder(c, t.corpo)));
    } catch (e) {
      if (e.falha) return await tratar(e);
      // Erro nosso, não da rede. A marca de envio fica como está, então a volta olha na rede se for preciso.
      console.error('fila:', id, e.message);
      return t.tentativas >= 3 ? await fim('pessoa', 'Erro no nosso sistema.') : await depois(10 * MIN, 'Erro no nosso sistema.', { tentativas: t.tentativas + 1 });
    } finally {
      await banco.naEmpresa(empresaId, q => q('update crm.conexoes set ocupada_ate=null where id=$1', [l.id]));
    }

    async function tratar(e) {
      if (e.incerta) return depois(OLHAR_DEPOIS, 'A resposta se perdeu. Conferindo na rede se já saiu.', { enviada_em: new Date(agora) });
      // Falhou só ao olhar: a dúvida continua. Falhou ao mandar: a rede respondeu "não", então é certo que não saiu.
      const limpo = t.enviou_sem_resposta ? {} : { enviou_sem_resposta: false };
      // Falha de um pedido não prova que a conta caiu. Quem decide é uma conferência feita na hora.
      const n = e.falha === 'pedido' || e.falha === 'bloqueada' ? null : await conexoes.conferir(empresaId, l.id, agora);
      if (n && n.situacao !== 'conectada') return depois(0, 'Guardada até a conexão voltar.', limpo);
      const tentativas = t.tentativas + 1, passageira = ['sem_internet', 'rede_fora', 'limite'].includes(e.falha);
      if (passageira && tentativas <= motor.REGRAS.esperas.length) return depois(motor.REGRAS.esperas[tentativas - 1], e.message, { ...limpo, tentativas });
      return fim('pessoa', e.message, { ...limpo, tentativas });
    }
  }

  async function rodada(limite = 20) {
    const lista = await banco.fora('select * from crm.pegar_tarefas($1)', [limite]);
    const r = await Promise.allSettled(lista.map(x => executar(x.empresa_id, x.tarefa_id)));
    r.filter(x => x.status === 'rejected').forEach(x => console.error('fila:', x.reason.message));
    await banco.fora(`insert into crm.batimentos values ('fila', now()) on conflict (parte) do update set em = now()`);
    return lista.length;
  }

  return { colocar, executar, rodada };
};
