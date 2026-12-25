// Vigia das conexões: confere, renova, religa e avisa. As decisões ficam em motor/conexoes.js; aqui só rede e banco.
const motor = require('../motor/conexoes'), avisos = require('./avisos');
const ms = d => (d ? new Date(d).getTime() : null), data = n => (n ? new Date(n) : null);
const NOMES = { instagram: 'Instagram', whatsapp_oficial: 'WhatsApp', whatsapp_nao_oficial: 'WhatsApp', youtube: 'YouTube', tiktok: 'TikTok', linkedin: 'LinkedIn', blog: 'Blog' };
const curta = rede => rede.replace(/_.*/, '');
const RENOVAR_DE_NOVO = 12 * 3600e3;

module.exports = function conexoes({ banco, cofre, redes }) {
  async function ler(q, id) {
    const [l] = await q(`select c.*, k.cifrado, k.trocada_em from crm.conexoes c left join crm.credenciais k on k.conexao_id = c.id where c.id = $1`, [id]);
    return l || null;
  }
  const abrir = l => ({ id: l.id, conta: l.conta, externoId: l.externo_id, token: cofre.abrir(l.cifrado, l.id) });
  const doBanco = l => ({
    situacao: l.situacao, falhas: l.falhas, falha: l.falha, quem: l.quem_resolve, conferidaEm: ms(l.conferida_em), okEm: ms(l.ok_em),
    caiuEm: ms(l.caiu_em), tentarEm: ms(l.tentar_em), venceEm: ms(l.vence_em), renovaSozinha: l.renova_sozinha, avisosDados: l.avisos_dados
  });

  const avisar = (q, l, para, tipo, texto, chave) => q(
    `insert into crm.avisos (empresa_id, conexao_id, para, tipo, texto, chave) values ($1,$2,$3,$4,$5,$6) on conflict do nothing`,
    [l.empresa_id, l.id, para, tipo, texto, `${l.id}:${para}:${chave}`]);

  /** Grava o resultado de uma conferência e cria os avisos. Uma transação só: não existe queda sem aviso. */
  async function gravar(q, l, r, agora) {
    const { conexao: n, aviso } = motor.conferir(doBanco(l), r, agora);
    const proxima = n.situacao === 'conectada' ? agora + motor.REGRAS.conferirACada[curta(l.rede)] : n.tentarEm;
    await q(`update crm.conexoes set situacao=$2, falhas=$3, falha=$4, quem_resolve=$5, conferida_em=$6, ok_em=$7, caiu_em=$8, tentar_em=$9, proxima_em=$10,
             externo_id=coalesce(externo_id,$11) where id=$1`,
      [l.id, n.situacao, n.falhas, n.falha, n.quem, data(agora), data(n.okEm), data(n.caiuEm), data(n.tentarEm), data(proxima), r.externoId || null]);
    const rede = NOMES[l.rede];
    if (aviso === 'caiu') {
      const motivo = motor.FALHAS[n.falha][1], quando = n.caiuEm;
      await avisar(q, l, 'euforia', 'caiu', `${rede} ${l.conta}: ${motivo}. Quem resolve: ${n.quem === 'cliente' ? 'o cliente' : 'a Euforia'}.`, `caiu:${quando}`);
      if (n.quem === 'cliente') await avisar(q, l, 'cliente', 'caiu',
        `O ${rede} pediu um novo acesso à conta ${l.conta}. Isso acontece de vez em quando e é uma proteção da própria rede. Suas publicações estão guardadas e seguem assim que a conta for conectada de novo.`, `caiu:${quando}`);
    }
    if (aviso === 'voltou') {
      const avisados = await q(`select para from crm.avisos where conexao_id=$1 and chave like '%:caiu:' || $2`, [l.id, String(ms(l.caiu_em))]);
      for (const { para } of avisados) await avisar(q, l, para, 'voltou', `O ${rede} ${l.conta} está conectado de novo. O que estava guardado já voltou a seguir.`, `voltou:${ms(l.caiu_em)}`);
    }
    return n;
  }

  /** Confere uma conexão agora. */
  async function conferir(empresaId, id, agora = Date.now()) {
    const l = await banco.naEmpresa(empresaId, q => ler(q, id));
    if (!l || !redes[l.rede] || l.situacao === 'desligada') return null;
    let r, c;
    try {
      if (!l.cifrado) return null;
      c = abrir(l);
      r = { ok: true, ...(await redes[l.rede].conferir(c)) };
    } catch (e) { r = { ok: false, falha: e.falha || 'desconhecida', texto: e.message }; }
    const n = await banco.naEmpresa(empresaId, async q => {
      const [atual] = await q('select trocada_em from crm.credenciais where conexao_id=$1 for update', [id]);
      // O cliente entrou de novo enquanto a conferência antiga rodava: o resultado antigo não vale mais.
      if (!atual || ms(atual.trocada_em) !== ms(l.trocada_em)) return null;
      return gravar(q, await ler(q, id), r, agora);
    });
    if (r.ok && n) await cuidarDoPrazo(l, c, agora);
    return n;
  }

  /** Autorização com prazo: renova sozinho e, se não conseguir, avisa antes de vencer. */
  async function cuidarDoPrazo(l, c, agora) {
    const v = doBanco(l); let que = motor.vencimento(v, agora);
    if (que.acao === 'renovar') {
      if (l.renovar_em && agora - ms(l.renovar_em) < RENOVAR_DE_NOVO) return;
      try {
        const novo = await redes[l.rede].renovar(c);
        await banco.naEmpresa(l.empresa_id, async q => {
          // só troca se ninguém trocou no meio do caminho (o JavaScript guarda a hora só até o milésimo)
          const [ok] = await q(`update crm.credenciais set cifrado=$2, trocada_em=now() where conexao_id=$1 and date_trunc('milliseconds', trocada_em)=$3 returning 1`, [l.id, cofre.fechar(novo.token, l.id), l.trocada_em]);
          if (ok) await q(`update crm.conexoes set vence_em=$2, renovar_em=$3, avisos_dados='{}' where id=$1`, [l.id, data(novo.venceEm), data(agora)]);
        });
        return;
      } catch { que = motor.vencimento({ ...v, renovaSozinha: false }, agora); }
      await banco.naEmpresa(l.empresa_id, q => q('update crm.conexoes set renovar_em=$2 where id=$1', [l.id, data(agora)]));
    }
    if (que.acao === 'avisar') await banco.naEmpresa(l.empresa_id, async q => {
      await q('update crm.conexoes set avisos_dados = avisos_dados || $2::int where id=$1', [l.id, que.dias]);
      await avisar(q, l, 'euforia', 'vence', `A autorização do ${NOMES[l.rede]} ${l.conta} vence em ${que.dias} ${que.dias === 1 ? 'dia' : 'dias'} e não renovou sozinha.`, `vence:${ms(l.vence_em)}:${que.dias}`);
    });
  }

  /** Primeiro acesso ou novo acesso. Só guarda o token depois de provar que ele abre a conta certa. */
  async function conectar(empresaId, id, { token, venceEm = null, renovaSozinha = false, conferirConta = () => {} }, agora = Date.now()) {
    const l = await banco.naEmpresa(empresaId, q => ler(q, id));
    if (!l) throw new Error('Conexão não encontrada.');
    const achou = await redes[l.rede].conferir({ id, conta: l.conta, externoId: l.externo_id, token }); // erro aqui não mexe no acesso atual
    conferirConta(achou.conta);
    return banco.naEmpresa(empresaId, async q => {
      await q(`insert into crm.credenciais (conexao_id, empresa_id, cifrado) values ($1,$2,$3)
               on conflict (conexao_id) do update set cifrado=excluded.cifrado, trocada_em=clock_timestamp()`, [id, empresaId, cofre.fechar(token, id)]);
      await q(`update crm.conexoes set vence_em=$2, renova_sozinha=$3, avisos_dados='{}', renovar_em=null, conta=coalesce($4,conta) where id=$1`, [id, data(venceEm), renovaSozinha, achou.conta || null]);
      return gravar(q, await ler(q, id), { ok: true, ...achou }, agora);
    });
  }

  /** Busca comentários e directs das contas em que a Meta ainda não avisa sozinha. */
  async function buscar(limite = 10) {
    const lista = await banco.fora('select * from crm.pegar_buscas($1)', [limite]);
    await Promise.all(lista.map(async x => {
      try {
        const l = await banco.naEmpresa(x.empresa_id, q => ler(q, x.conexao_id));
        const r = await redes[l.rede].buscar(abrir(l), l.busca);
        await avisos.guardar(banco, avisos.separar(r.corpo), { buscado: true }); // guarda antes de andar o ponto de leitura
        await banco.naEmpresa(x.empresa_id, q => q('update crm.conexoes set busca=$2 where id=$1', [x.conexao_id, r.busca]));
      } catch (e) { console.error('busca:', x.conexao_id, e.message); } // se a conta caiu, quem decide é o vigia
    }));
    return lista.length;
  }

  async function rodada(limite = 20) {
    const lista = await banco.fora('select * from crm.pegar_conferencias($1)', [limite]);
    // uma conta com problema não pode segurar as outras
    const r = await Promise.allSettled(lista.map(x => conferir(x.empresa_id, x.conexao_id)));
    r.filter(x => x.status === 'rejected').forEach(x => console.error('vigia:', x.reason.message));
    await banco.fora(`insert into crm.batimentos values ('vigia', now()) on conflict (parte) do update set em = now()`);
    return lista.length;
  }

  return { conferir, conectar, rodada, buscar, ler, abrir };
};
