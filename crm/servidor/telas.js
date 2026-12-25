// O que as telas mostram e o que elas podem mudar. O estado sai no mesmo formato que a tela usa; token nenhum passa por aqui.
const { createHash, randomUUID } = require('node:crypto');
const R = require('../motor/regras'), Conteudo = require('../motor/conteudo'), Passagem = require('../motor/passagem'), Cerebro = require('../motor/cerebro'), Agenda = require('../motor/agenda'), { CAMPOS } = require('../motor/sincronia');
const ms = d => (d ? new Date(d).getTime() : null), UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const REDES = ['instagram', 'whatsapp', 'youtube', 'tiktok', 'linkedin', 'blog'], DO_SERVIDOR = ['instagram', 'whatsapp'];
const ETAPAS = ['novo', 'conversando', 'qualificado', 'reuniao', 'ganho', 'perdido'], AGENDA = { dias: [1, 2, 3, 4, 5], blocos: [['09:00', '12:00'], ['14:00', '17:30']], duracao: 30, antecedenciaMin: 120, folga: 0, bloqueios: [] };
const ROBO = { assistente: 'Lia', tom: 'próximo e breve', reuniao: 'conversa de 30 minutos por vídeo', oferta: '', paraQuem: '', nuncaDizer: '', respostas: [], qualificar: ['o que você quer resolver', 'para quando precisa'], lembretes: [] };
const POR_CONVERSA = 60, TEXTO = 8000, ENSAIOS = 150;
const SOMAR = `insert into crm.uso (empresa_id, dia, item, quantidade) select $1, (now() at time zone 'America/Recife')::date, key, value::bigint from jsonb_each_text($2)
  on conflict (empresa_id, dia, item) do update set quantidade = crm.uso.quantidade + excluded.quantidade`;

/** Recusa que a pessoa entende. Vira aviso na tela. */
class Recusa extends Error { constructor(texto, codigo = 422) { super(texto); this.codigo = codigo; } }
const recusar = (se, texto, codigo) => { if (se) throw new Recusa(texto, codigo); };
const txt = (v, max = TEXTO) => String(v == null ? '' : v).trim().slice(0, max);
const lista = (v, max = 50) => (Array.isArray(v) ? [...new Set(v.map(x => txt(x, 200)).filter(Boolean))].slice(0, max) : []);
const telefone = t => Passagem.numero(t) || txt(t, 40) || null;
const bonito = t => { const m = /^55(\d\d)(\d{4,5})(\d{4})$/.exec(t || ''); return m ? `(${m[1]}) ${m[2]}-${m[3]}` : t || ''; };
const curta = rede => rede.replace(/_.*/, '');

module.exports = function telas({ banco, conexoes, conversas, ia, entrar }) {
  /** Quem é, pelo login único, e em quais empresas trabalha. */
  async function quem(sessao) {
    const p = sessao && await entrar(sessao); recusar(!p, 'Entre de novo.', 401);
    recusar(!(p.produtos || []).includes('crm'), 'Seu acesso ainda não inclui o CRM.', 403);
    const papeis = await banco.fora('select * from crm.empresas_da_pessoa($1,$2)', [p.pessoa, p.email]);
    recusar(!papeis.length, 'Seu acesso ainda não está ligado a nenhuma empresa.', 403);
    return { ...p, papeis };
  }
  const papelEm = (p, id) => { const x = p.papeis.find(y => y.empresa_id === id); recusar(!x, 'Você não tem acesso a esta empresa.', 403); return x.papel; };

  /** Tudo de uma empresa, do jeito que a tela espera. */
  async function empresa(q, id) {
    const [e] = await q('select * from crm.empresas where id=$1', [id]);
    const cx = await q(`select * from crm.conexoes where situacao <> 'desligada' order by (situacao='conectada')`);
    const contatos = await q(`select c.*, n.etapa, n.valor_centavos, n.nota, n.resumo, n.fechado_em, i.arroba, (select max(inicio) from crm.reunioes r where r.contato_id=c.id and r.situacao in ('marcada','confirmada')) marcada
      from crm.contatos c left join lateral (select * from crm.negocios where contato_id=c.id order by criado_em desc limit 1) n on true
      left join lateral (select arroba from crm.identidades where contato_id=c.id and rede='instagram' limit 1) i on true order by c.criado_em desc`);
    const ks = await q('select * from crm.conversas');
    const falas = await q(`select m.* from crm.conversas k, lateral (select id, conversa_id, de, texto, midia, estado, criada_em from crm.mensagens where conversa_id=k.id order by id desc limit $1) m order by m.id`, [POR_CONVERSA]);
    const porConversa = {}, porContato = {}; falas.forEach(m => (porConversa[m.conversa_id] = porConversa[m.conversa_id] || []).push(m)); ks.forEach(k => (porContato[k.contato_id] = porContato[k.contato_id] || []).push(k));
    const redes = {};
    cx.forEach(c => { redes[curta(c.rede)] = { conta: c.conta, caminho: c.rede === 'whatsapp_oficial' ? 'oficial' : c.caminho, situacao: c.situacao, numeroNovo: c.numero_novo, falha: c.falha, quem: c.quem_resolve, conferidaEm: ms(c.conferida_em), caiuEm: ms(c.caiu_em), tentarEm: ms(c.tentar_em), venceEm: ms(c.vence_em), renovaSozinha: c.renova_sozinha, avisosDados: c.avisos_dados }; });
    const { oque = '', ...robo } = e.robo;
    return {
      id: e.id, nome: e.nome, oque, robo: { ...ROBO, ...robo }, agenda: { ...AGENDA, ...e.agenda }, redes,
      ligado: { instagram: e.assistente_em.includes('instagram'), whatsapp: e.assistente_em.includes('whatsapp') },
      agendaConferida: !!e.marcos.agendaConferida, testado: !!e.marcos.testado, cienteReconexao: !!e.marcos.cienteReconexao,
      leads: contatos.map(c => {
        const cs = (porContato[c.id] || []).map(k => ({ ...k, msgs: porConversa[k.id] || [] })).sort((a, b) => ((b.msgs.slice(-1)[0] || {}).id || 0) - ((a.msgs.slice(-1)[0] || {}).id || 0)), k = cs[0] || {};
        return { id: c.id, nome: c.nome || c.arroba && '@' + c.arroba.replace(/^@/, '') || bonito(c.telefone) || 'Sem nome', arroba: c.arroba ? '@' + c.arroba.replace(/^@/, '') : '', tel: bonito(c.telefone),
          origem: { gatilho: R.GATILHOS[c.origem_gatilho] ? c.origem_gatilho : 'whatsapp_mensagem', conteudo: c.origem_texto || (R.GATILHOS[c.origem_gatilho] || { nome: 'Cadastrado pela equipe' }).nome },
          etapa: c.etapa || 'novo', valor: Math.round((+c.valor_centavos || 0) / 100), nota: c.nota || 0, resumo: c.resumo || '', etiquetas: c.etiquetas, criado: ms(c.criado_em), saiu: !!c.saiu_em, ganhoEm: c.etapa === 'ganho' ? ms(c.fechado_em) : null, marcada: ms(c.marcada),
          canal: k.canal || 'whatsapp', quem: k.quem || 'pessoa', motivo: k.motivo_pessoa || '', ultimaDoContato: ms(k.ultima_do_contato) || 0, lembretes: k.lembretes || 0, whatsappFalou: cs.some(x => x.canal === 'whatsapp' && x.ultima_do_contato),
          msgs: cs.flatMap(x => x.msgs.map(m => ({ de: m.de, texto: m.texto, em: ms(m.criada_em), canal: x.canal, n: +m.id, ...(m.midia && m.midia.audio && { audio: true }), ...(m.estado === 'erro' && { falhou: true }), ...(m.estado === 'na_fila' && { saindo: true }) }))).sort((a, b) => a.n - b.n) };
      }),
      reunioes: (await q(`select * from crm.reunioes where situacao <> 'cancelada' and fim > now() - interval '200 days' order by inicio`)).map(r => ({ id: r.id, lead: r.contato_id || undefined, inicio: ms(r.inicio), fim: ms(r.fim), avisada: r.avisada, veio: r.situacao === 'aconteceu' ? true : r.situacao === 'faltou' ? false : null })),
      regras: (await q('select * from crm.regras order by (gatilho=\'comentario\') desc, criada_em desc')).map(r => ({ id: r.id, nome: r.nome, gatilho: r.gatilho, palavras: r.palavras, ativa: r.ativa, publica: r.resposta_publica[0] || '', abertura: r.abertura })),
      conteudos: (await q('select * from crm.conteudos order by publicar_em')).map(p => ({ id: p.id, rede: p.rede, formato: p.formato, titulo: p.titulo, palavra: p.palavra || '', em: ms(p.publicar_em), situacao: p.situacao, texto: p.texto, capa: p.capa, gravacao: p.gravacao, sai: p.sai })),
      quedas: (await q(`select a.*, c.rede from crm.avisos a join crm.conexoes c on c.id=a.conexao_id where a.para='euforia' and a.tipo in ('caiu','voltou') order by a.criado_em desc limit 8`)).reverse().map(a => ({ rede: curta(a.rede), em: ms(a.criado_em), texto: a.texto }))
    };
  }

  async function estado(p, id) {
    id = id || p.papeis[0].empresa_id; const papel = papelEm(p, id);
    // o nome das outras empresas é lido uma a uma, cada qual dentro da sua
    const nomes = await Promise.all(p.papeis.map(x => banco.naEmpresa(x.empresa_id, q => q('select id, nome from crm.empresas where id=$1', [x.empresa_id])).then(l => l[0])));
    const corpo = { eu: { nome: p.nome, papel }, atual: id, nomes: nomes.filter(Boolean).sort((a, b) => a.nome.localeCompare(b.nome)), empresa: await banco.naEmpresa(id, q => empresa(q, id)) };
    return { ...corpo, marca: createHash('sha1').update(JSON.stringify(corpo)).digest('base64url') };
  }

  // ---- mudanças. Só entra o que está em motor/sincronia.js, e cada campo é conferido de novo aqui.
  const FAZ = {
    async empresa(q, x, { id }) {
      const c = x.campos;
      if ('nome' in c) { recusar(!txt(c.nome), 'O nome não pode ficar vazio.'); await q('update crm.empresas set nome=$2 where id=$1', [id, txt(c.nome, 120)]); }
      if ('oque' in c) await q(`update crm.empresas set robo = robo || jsonb_build_object('oque', $2::text) where id=$1`, [id, txt(c.oque, 300)]);
      if (c.robo) await q('update crm.empresas set robo = robo || $2 where id=$1', [id, limparRobo(c.robo)]);
      if (c.agenda) await q('update crm.empresas set agenda=$2 where id=$1', [id, limparAgenda(c.agenda)]);
      if (c.ligado) {
        const quer = DO_SERVIDOR.filter(k => c.ligado[k] === true), [{ assistente_em: ja }] = await q('select assistente_em from crm.empresas where id=$1', [id]);
        for (const k of quer.filter(k => !ja.includes(k))) recusar(!(await q(`select 1 from crm.conexoes where rede like $1 || '%' and situacao='conectada'`, [k])).length, `Conecte o ${k === 'instagram' ? 'Instagram' : 'WhatsApp'} antes de ligar.`);
        await q('update crm.empresas set assistente_em=$2 where id=$1', [id, quer]);
      }
      const marcos = Object.fromEntries(['agendaConferida', 'testado', 'cienteReconexao'].filter(k => k in c).map(k => [k, !!c[k]]));
      if (Object.keys(marcos).length) await q('update crm.empresas set marcos = marcos || $2 where id=$1', [id, marcos]);
    },
    async redes(q, x, { id, papel }) {
      recusar(!REDES.includes(x.id), 'Rede desconhecida.');
      const [l] = await q(`select * from crm.conexoes where rede like $1 || '%' and situacao <> 'desligada' order by (situacao='conectada') desc limit 1 for update`, [x.id]), c = x.campos || {};
      if (x.fora) { if (l) await q(`delete from crm.conexoes where id=$1 and situacao <> 'conectada'`, [l.id]); return; }
      const conta = 'conta' in c ? txt(c.conta, 200) : l && l.conta; recusar(!conta, 'Escreva a conta.');
      const oficial = ('caminho' in c ? c.caminho : l && l.rede === 'whatsapp_oficial' && 'oficial') === 'oficial', rede = x.id === 'whatsapp' ? (oficial ? 'whatsapp_oficial' : 'whatsapp_nao_oficial') : x.id;
      const caminho = x.id === 'instagram' ? 'oficial' : x.id === 'whatsapp' ? 'servidor' : ['robo_pc', 'servidor', 'oficial'].includes(c.caminho) ? c.caminho : l ? l.caminho : 'robo_pc';
      recusar(l && l.situacao === 'conectada' && DO_SERVIDOR.includes(x.id) && (conta !== l.conta || rede !== l.rede), 'Desconecte esta conta antes de trocar.');
      let situacao = l ? l.situacao : 'falta_cliente';
      if ('situacao' in c && c.situacao !== situacao) {
        // nas redes que o servidor opera, "conectada" só existe depois de a rede confirmar
        if (DO_SERVIDOR.includes(x.id)) { if (c.situacao === 'conectada') recusar(true, 'Use o botão Conectar: a situação muda sozinha quando a rede confirma.'); }
        else { recusar(papel !== 'euforia', 'Quem confirma esta conexão é a Euforia.'); }
        if (['conectada', 'falta_cliente', 'falta_euforia'].includes(c.situacao)) situacao = c.situacao;
      }
      const novo = 'numeroNovo' in c ? !!c.numeroNovo : !!(l && l.numero_novo);
      if (l) await q(`update crm.conexoes set conta=$2, rede=$3, caminho=$4, situacao=$5, numero_novo=$6, externo_id=case when conta=$2 and rede=$3 then externo_id end where id=$1`, [l.id, conta, rede, caminho, situacao, novo]);
      else await q('insert into crm.conexoes (empresa_id, rede, conta, caminho, situacao, numero_novo) values ($1,$2,$3,$4,$5,$6)', [id, rede, conta, caminho, situacao, novo]);
    },
    async leads(q, x, { id }) {
      recusar(!!x.fora, 'Contato não é apagado por aqui.');
      const c = x.novo || x.campos, etiquetas = 'etiquetas' in c ? lista(c.etiquetas, 20) : null, valor = 'valor' in c ? Math.max(0, Math.round(+c.valor || 0)) * 100 : null;
      recusar('etapa' in c && !ETAPAS.includes(c.etapa), 'Etapa desconhecida.');
      if (x.novo) {
        recusar(!txt(c.nome), 'Falta o nome.');
        await q(`insert into crm.contatos (id, empresa_id, nome, telefone, etiquetas, origem_gatilho, origem_texto) values ($1,$2,$3,$4,$5,'equipe',$6)`, [x.id, id, txt(c.nome, 200), telefone(c.tel), etiquetas || [], txt((c.origem || {}).conteudo, 120) || null]);
        const arroba = txt(c.arroba, 60).replace(/^@/, '');
        if (arroba) await q(`insert into crm.identidades (empresa_id, contato_id, rede, externo_id, arroba) values ($1,$2,'instagram',$3,$4) on conflict do nothing`, [id, x.id, 'perfil:' + arroba.toLowerCase(), arroba]);
        await q('insert into crm.negocios (empresa_id, contato_id, etapa, valor_centavos, resumo, fechado_em) values ($1,$2,$3::text,$4,$5,case when $3 in (\'ganho\',\'perdido\') then now() end)', [id, x.id, c.etapa || 'novo', valor || null, txt(c.resumo, 500) || null]);
        return;
      }
      recusar(!(await q('select 1 from crm.contatos where id=$1', [x.id])).length, 'Este contato não existe mais.');
      if ('nome' in c) await q('update crm.contatos set nome=$2 where id=$1', [x.id, txt(c.nome, 200) || null]);
      if ('tel' in c) await q('update crm.contatos set telefone=$2 where id=$1', [x.id, telefone(c.tel)]);
      if (etiquetas) await q('update crm.contatos set etiquetas=$2 where id=$1', [x.id, etiquetas]);
      if ('etapa' in c || valor !== null || 'resumo' in c) await q(`update crm.negocios set etapa=coalesce($2,etapa), valor_centavos=coalesce($3,valor_centavos), resumo=coalesce($4,resumo),
        etapa_desde=case when $2::text is null or $2=etapa then etapa_desde else now() end, fechado_em=case when coalesce($2,etapa) in ('ganho','perdido') then coalesce(fechado_em,now()) end
        where id=(select id from crm.negocios where contato_id=$1 order by criado_em desc limit 1)`, [x.id, c.etapa || null, valor, 'resumo' in c ? txt(c.resumo, 500) : null]);
      if ('quem' in c) await conversas.dono(q, x.id, c.quem === 'robo' ? 'robo' : 'pessoa');
    },
    async mensagem(q, x) {
      const texto = txt(x.texto, 1000); recusar(!texto, 'Escreva a mensagem.');
      const erro = await conversas.equipe(q, x.id, texto, x.canal); recusar(!!erro, erro);
    },
    async reunioes(q, x, { id }) {
      if (x.novo) {
        const a = +x.novo.inicio, b = +x.novo.fim; recusar(!(a > 0 && b > a && b - a <= 12 * 3600e3), 'Confira o horário.');
        await q('insert into crm.reunioes (id, empresa_id, inicio, fim, marcada_por) values ($1,$2,$3,$4,\'equipe\')', [x.id, id, new Date(a), new Date(b)]); // só bloqueio; reunião com contato é o assistente que marca
      } else if (x.fora) await q('delete from crm.reunioes where id=$1 and contato_id is null', [x.id]);
      else if ('veio' in x.campos) {
        const v = x.campos.veio;
        await q('update crm.reunioes set situacao=$2 where id=$1', [x.id, v === true ? 'aconteceu' : v === false ? 'faltou' : 'marcada']);
      }
    },
    async regras(q, x, { id }) {
      if (x.fora) return void await q('delete from crm.regras where id=$1', [x.id]);
      const c = x.novo || x.campos;
      if (x.novo) {
        recusar(!R.GATILHOS[c.gatilho] || R.GATILHOS[c.gatilho].via !== 'oficial', 'Este gatilho não existe.');
        recusar(c.gatilho === 'comentario' && (!lista(c.palavras).length || !txt(c.abertura)), 'A palavra e a primeira mensagem são obrigatórias.');
        await q('insert into crm.regras (id, empresa_id, nome, gatilho, palavras, resposta_publica, abertura, ativa) values ($1,$2,$3,$4,$5,$6,$7,$8)', [x.id, id, txt(c.nome, 120), c.gatilho, lista(c.palavras), txt(c.publica, 300) ? [txt(c.publica, 300)] : [], txt(c.abertura, 900), !!c.ativa]);
      } else {
        if ('ativa' in c) await q('update crm.regras set ativa=$2 where id=$1', [x.id, !!c.ativa]);
        if ('nome' in c) await q('update crm.regras set nome=$2 where id=$1', [x.id, txt(c.nome, 120)]);
        if ('palavras' in c) await q('update crm.regras set palavras=$2 where id=$1', [x.id, lista(c.palavras)]);
        if ('publica' in c) await q('update crm.regras set resposta_publica=$2 where id=$1', [x.id, txt(c.publica, 300) ? [txt(c.publica, 300)] : []]);
        if ('abertura' in c) await q('update crm.regras set abertura=$2 where id=$1', [x.id, txt(c.abertura, 900)]);
      }
    },
    async conteudos(q, x, { id }) {
      if (x.fora) return void await q(`delete from crm.conteudos where id=$1 and situacao in ('producao','aprovar')`, [x.id]);
      const c = x.novo || x.campos;
      if (x.novo) {
        recusar(!REDES.includes(c.rede) || !(+c.em > 0) || !txt(c.titulo), 'Confira a peça.');
        await q(`insert into crm.conteudos (id, empresa_id, rede, formato, titulo, palavra, publicar_em, gravacao, sai) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [x.id, id, c.rede, txt(c.formato, 40), txt(c.titulo, 200), txt(c.palavra, 40) || null, new Date(+c.em), txt(c.gravacao, 120), txt(c.sai, 60)]);
        return;
      }
      const [p] = await q('select * from crm.conteudos where id=$1 for update', [x.id]); recusar(!p, 'Esta peça não existe mais.');
      const em = 'em' in c ? +c.em : ms(p.publicar_em), capa = 'capa' in c ? !!c.capa : p.capa; recusar(!(em > 0), 'Confira o dia e a hora.');
      if ('situacao' in c && c.situacao !== p.situacao) {
        const [r] = await q(`select situacao from crm.conexoes where rede like $1 || '%' and situacao <> 'desligada' order by (situacao='conectada') desc limit 1`, [p.rede]), para = Conteudo.PASSOS.indexOf(c.situacao), de = Conteudo.PASSOS.indexOf(p.situacao);
        recusar(para < 0, 'Situação desconhecida.');
        if (para > de) { const a = Conteudo.avancar({ situacao: p.situacao, formato: p.formato, capa, em }, r, Date.now()); recusar(!a.pode || a.situacao !== c.situacao, a.motivo || 'Um passo de cada vez.'); }
      }
      await q('update crm.conteudos set titulo=$2, publicar_em=$3, texto=$4, capa=$5, situacao=$6 where id=$1', [x.id, 'titulo' in c ? txt(c.titulo, 200) || p.titulo : p.titulo, new Date(em), 'texto' in c ? (c.texto == null ? null : txt(c.texto)) : p.texto, capa, c.situacao || p.situacao]);
    }
  };
  const DA_EQUIPE = ['leads', 'mensagem', 'reunioes', 'conteudos'];

  /** Aplica tudo ou nada. */
  async function mudar(p, id, mudancas) {
    const papel = papelEm(p, id); recusar(!Array.isArray(mudancas) || mudancas.length > 5000, 'Mudança grande demais.');
    try {
      await banco.naEmpresa(id, async q => {
        for (const x of mudancas) {
          recusar(!x || !Object.hasOwn(FAZ, x.em), 'Mudança desconhecida.');
          recusar(papel === 'atendente' && !DA_EQUIPE.includes(x.em), 'Seu acesso não permite mudar isto.', 403);
          recusar(!['empresa', 'redes'].includes(x.em) && !UUID.test(x.id || ''), 'Mudança sem identificação.');
          if (x.campos) { recusar(typeof x.campos !== 'object', 'Mudança desconhecida.'); x.campos = Object.fromEntries(Object.entries(x.campos).filter(([k]) => CAMPOS[x.em].includes(k))); }
          recusar(x.em !== 'mensagem' && !x.fora && !(x.novo && typeof x.novo === 'object') && !x.campos, 'Mudança vazia.');
          await FAZ[x.em](q, x, { id, papel });
        }
      });
    } catch (e) {
      if (e.code === '23P01') throw new Recusa('Já existe um compromisso neste horário.');
      if (e.code === '23505') throw new Recusa(/conexoes/.test(e.table || '') ? 'Esta conta já está ligada a outro cliente.' : 'Isto já existe.');
      throw e;
    }
  }

  /** Cliente novo. Só a Euforia cria, e a equipe da Euforia que cuida da empresa atual entra junto. */
  async function criar(p, x) {
    recusar(!p.papeis.some(y => y.papel === 'euforia'), 'Só a Euforia cadastra clientes.', 403); recusar(!x || !txt(x.nome), 'Falta o nome.');
    const id = randomUUID(), dono = p.papeis.find(y => y.papel === 'euforia').empresa_id;
    const equipe = await banco.naEmpresa(dono, q => q(`select pessoa_id, nome, email from crm.usuarios where papel='euforia'`));
    await banco.naEmpresa(id, async q => {
      await q('insert into crm.empresas (id, nome) values ($1,$2)', [id, txt(x.nome, 120)]);
      for (const u of equipe) await q(`insert into crm.usuarios (empresa_id, pessoa_id, nome, email, papel) values ($1,$2,$3,$4,'euforia')`, [id, u.pessoa_id, u.nome, u.email]);
    });
    const novo = { ...p, papeis: [...p.papeis, { empresa_id: id, papel: 'euforia' }] };
    const redes = Object.entries(x.redes || {}).filter(([k]) => REDES.includes(k)).map(([k, r]) => ({ em: 'redes', id: k, campos: { conta: r.conta, caminho: r.caminho, numeroNovo: r.numeroNovo } }));
    try {
      await mudar(novo, id, [{ em: 'empresa', campos: { oque: x.oque, robo: x.robo || {}, agenda: x.agenda || AGENDA, cienteReconexao: x.cienteReconexao } }, ...redes, ...(x.regras || []).slice(0, 20).map(r => ({ em: 'regras', id: randomUUID(), novo: r }))]);
    } catch (e) { await banco.naEmpresa(id, q => q('delete from crm.empresas where id=$1', [id])); throw e; } // cadastro pela metade não fica
    return { pessoa: novo, id };
  }

  /** Pedir ao vigia uma conferência agora ("Tentar agora"). */
  async function conferir(p, id, rede) {
    papelEm(p, id); recusar(!REDES.includes(rede), 'Rede desconhecida.');
    const [l] = await banco.naEmpresa(id, q => q(`select id from crm.conexoes where rede like $1 || '%' and situacao <> 'desligada' limit 1`, [rede]));
    recusar(!l, 'Esta rede ainda não foi cadastrada.'); return conexoes.conferir(id, l.id);
  }

  /** Conversa de teste da tela Assistente, com a IA de verdade. Não toca em contato nem em agenda. */
  async function ensaiar(p, id, x) {
    recusar(papelEm(p, id) === 'atendente', 'Seu acesso não permite testar o assistente.', 403);
    const msgs = (Array.isArray(x.mensagens) ? x.mensagens : []).slice(-25).map(m => ({ de: m.de === 'contato' ? 'contato' : 'robo', texto: txt(m.texto, 1000) }));
    const horarios = (Array.isArray(x.horarios) ? x.horarios : []).slice(0, 6).map(h => ({ codigo: txt(h.codigo, 4), rotulo: txt(h.rotulo, 60) }));
    recusar(!msgs.length, 'Escreva a mensagem.');
    const e = await banco.naEmpresa(id, async q => {
      const [{ n }] = await q(`insert into crm.uso (empresa_id, dia, item, quantidade) values ($1,(now() at time zone 'America/Recife')::date,'ensaios',1) on conflict (empresa_id, dia, item) do update set quantidade=crm.uso.quantidade+1 returning quantidade::int n`, [id]);
      recusar(n > ENSAIOS, 'O limite de testes de hoje acabou. Amanhã volta.');
      return (await q('select nome, robo from crm.empresas where id=$1', [id]))[0];
    });
    const a = await ia(Cerebro.instrucoes({ oque: '', ...ROBO, ...e.robo, nome: e.nome }), Cerebro.contexto({ agora: Agenda.rotulo(Date.now()), canal: x.canal === 'whatsapp' ? 'WhatsApp' : 'direct do Instagram', origem: (R.GATILHOS[x.gatilho] || { nome: 'Mensagem' }).nome, nome: '', marcada: txt(x.marcada, 60), horarios, mensagens: msgs }));
    await banco.naEmpresa(id, q => q(SOMAR, [id, a.uso]));
    return { texto: a.texto };
  }

  return { quem, papelEm, estado, mudar, criar, conferir, ensaiar };
};

function limparRobo(r) {
  const n = {}; for (const k of ['assistente', 'tom', 'reuniao', 'oferta', 'paraQuem', 'comoFunciona', 'resultado', 'provas', 'nuncaDizer', 'quandoChamar']) if (k in r) n[k] = txt(r[k], 3000);
  if ('respostas' in r) n.respostas = (Array.isArray(r.respostas) ? r.respostas : []).slice(0, 60).map(x => ({ p: txt(x && x.p, 300), r: txt(x && x.r, 900) })).filter(x => x.p && x.r);
  if ('qualificar' in r) n.qualificar = lista(r.qualificar, 10); if ('lembretes' in r) n.lembretes = lista(r.lembretes, 2);
  if (n.qualificar && !n.qualificar.length) n.qualificar = ROBO.qualificar;
  return n;
}
function limparAgenda(a) {
  const h = x => /^([01]\d|2[0-3]):[0-5]\d$/.test(x || ''), blocos = (Array.isArray(a.blocos) ? a.blocos : []).filter(b => h(b[0]) && h(b[1]) && b[0] < b[1]).slice(0, 4).map(b => [b[0], b[1]]), dias = (Array.isArray(a.dias) ? a.dias : []).filter(d => d >= 1 && d <= 6);
  recusar(!dias.length || !blocos.length, 'Confira os dias e os horários.');
  const n = (v, min, max, padrao) => (Number.isFinite(+v) ? Math.min(max, Math.max(min, Math.round(+v))) : padrao);
  return { dias, blocos, duracao: n(a.duracao, 15, 120, 30), antecedenciaMin: n(a.antecedenciaMin, 0, 10080, 120), folga: n(a.folga, 0, 120, 0), bloqueios: (Array.isArray(a.bloqueios) ? a.bloqueios : []).filter(d => /^\d{4}-\d\d-\d\d$/.test(d)).slice(0, 200) };
}
module.exports.Recusa = Recusa;
