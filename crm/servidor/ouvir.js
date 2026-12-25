// Ouve os áudios: baixa da rede, manda para o ouvido (Whisper, no nosso servidor) e devolve o texto para a conversa. O som não é guardado.
const TENTATIVAS = 3, MAXIMO = 600, DESISTIR = 15 * 60e3;

module.exports = function ouvir({ banco, conexoes, redes, enderecos }) {
  async function transcrever(endereco, som) {
    const r = await fetch(endereco + '/ouvir', { method: 'POST', body: som, signal: AbortSignal.timeout(5 * 60e3) });
    if (r.status === 422) return { texto: '' }; // arquivo que não é áudio, ou longo demais: tentar de novo não muda nada
    if (!r.ok) throw new Error(`ouvido: erro ${r.status}`);
    return r.json();
  }

  async function um(endereco, empresaId, mensagemId) {
    const d = await banco.naEmpresa(empresaId, async q => {
      const [a] = await q('select * from crm.audios where mensagem_id=$1', [mensagemId]);
      return a && { a, l: await conexoes.ler(q, a.conexao_id) };
    });
    if (!d) return;
    let r;
    try {
      // fila cheia: pedir para escrever é melhor do que responder um áudio de 15 minutos atrás
      if (Date.now() - new Date(d.a.chegou_em) > DESISTIR) throw new Error('esperou demais na fila');
      r = await transcrever(endereco, await redes[d.l.rede].audio(conexoes.abrir(d.l), d.a.onde));
    } catch (e) {
      console.error('ouvido:', mensagemId, e.message);
      if (d.a.tentativas < TENTATIVAS && Date.now() - new Date(d.a.chegou_em) < DESISTIR)
        return banco.naEmpresa(empresaId, q => q(`update crm.audios set ouvir_em=now() + interval '10 seconds' * tentativas where mensagem_id=$1`, [mensagemId]));
      r = { texto: '' };
    }
    await api.avisar(empresaId, mensagemId, r);
    if (r.segundos) await banco.naEmpresa(empresaId, q => q(`insert into crm.uso (empresa_id, dia, item, quantidade) values ($1, (now() at time zone 'America/Recife')::date, 'audio_segundos', $2)
      on conflict (empresa_id, dia, item) do update set quantidade = crm.uso.quantidade + excluded.quantidade`, [empresaId, Math.round(r.segundos)]));
  }

  async function rodada(endereco) {
    for (;;) {
      // ouvido parado: não bate o ponto (o /saude avisa), mas a fila anda, para a pessoa receber o pedido de escrever
      const vivo = await fetch(endereco + '/saude', { signal: AbortSignal.timeout(5e3) }).then(r => r.ok, () => false);
      if (vivo) await banco.fora(`insert into crm.batimentos values ('ouvido', now()) on conflict (parte) do update set em = now()`);
      const [x] = await banco.fora('select * from crm.pegar_audios(1)');
      if (!x) return;
      await um(endereco, x.empresa_id, x.mensagem_id);
    }
  }

  const api = { rodada, enderecos, MAXIMO, avisar: async () => {} };
  return api;
};
