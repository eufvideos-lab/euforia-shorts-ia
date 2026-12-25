// O cliente entra nas próprias contas: autorização do Instagram e QR code do WhatsApp. Senha nenhuma passa por aqui.
const { createHmac, timingSafeEqual, hkdfSync } = require('node:crypto');
const { chamar, traduzirMeta, Falha } = require('./redes/falha'), { Recusa } = require('./telas'), { numero } = require('../motor/passagem');
const PEDIR = ['instagram_business_basic', 'instagram_business_content_publish', 'instagram_business_manage_comments', 'instagram_business_manage_messages'];
const NOME = { instagram_business_content_publish: 'publicar', instagram_business_manage_comments: 'comentários', instagram_business_manage_messages: 'mensagens' };
const VALE = 7 * 86400e3, limpo = c => String(c || '').trim().toLowerCase().replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/^@|\/.*$/g, '');

module.exports = function entrada({ banco, cofre, conexoes, chave, endereco, instagram = {}, whatsapp = {} }) {
  const { appId, segredo, autorizar = 'https://www.instagram.com/oauth/authorize', trocar = 'https://api.instagram.com/oauth/access_token', longo = 'https://graph.instagram.com/access_token' } = instagram;
  const selo = Buffer.from(hkdfSync('sha256', Buffer.from(chave, 'base64'), '', 'crm-entrada', 32)); // chave própria: a do cofre não assina nada
  const assinar = t => createHmac('sha256', selo).update(t).digest('base64url');
  const retorno = `${endereco}/entrar/instagram`;

  /** O link leva, assinado, de que cliente e de que conexão ele é. Vale 7 dias, para dar tempo de o cliente abrir. */
  const estado = (empresa, conexao) => { const t = Buffer.from(JSON.stringify({ e: empresa, c: conexao, v: Date.now() + VALE })).toString('base64url'); return `${t}.${assinar(t)}`; };
  function abrirEstado(s) {
    const [t, a] = String(s || '').split('.'), certo = Buffer.from(assinar(t || '')), veio = Buffer.from(a || '');
    if (certo.length !== veio.length || !timingSafeEqual(certo, veio)) throw new Recusa('Este link não é válido. Peça um novo.');
    const x = JSON.parse(Buffer.from(t, 'base64url')); if (Date.now() > x.v) throw new Recusa('Este link venceu. Peça um novo.');
    return x;
  }

  const achar = async (empresa, rede) => {
    const [l] = await banco.naEmpresa(empresa, q => q(`select * from crm.conexoes where rede like $1 || '%' and situacao <> 'desligada' order by (situacao='conectada') desc limit 1`, [rede]));
    if (!l) throw new Recusa('Cadastre a conta antes de conectar.'); return l;
  };

  /** Começa a conexão. Instagram devolve { abrir }; WhatsApp devolve { qr } ou { conectada: true }. */
  async function comecar(empresa, rede) {
    const l = await achar(empresa, rede);
    if (rede === 'instagram') {
      if (!appId || !segredo) throw new Recusa('O aplicativo do Instagram ainda não foi ligado neste servidor.');
      return { abrir: `${autorizar}?${new URLSearchParams({ client_id: appId, redirect_uri: retorno, response_type: 'code', scope: PEDIR.join(','), state: estado(empresa, l.id) })}` };
    }
    if (l.rede !== 'whatsapp_nao_oficial') throw new Recusa('A ligação oficial é feita pela Euforia.');
    if (!l.numero_novo) throw new Recusa('Para conectar, use um número novo, só para o atendimento.');
    return qr(empresa, l);
  }

  /** O cliente voltou do Instagram. Só guarda o acesso se for a conta cadastrada e com tudo permitido. */
  async function voltar(params) {
    const { e: empresa, c: id } = abrirEstado(params.get('state'));
    if (params.get('error')) throw new Recusa('A autorização foi cancelada. Nada mudou na sua conta.');
    const [l] = await banco.naEmpresa(empresa, q => q('select * from crm.conexoes where id=$1', [id]));
    if (!l) throw new Recusa('Esta conexão não existe mais. Peça um novo link.');
    const r = await fetch(trocar, { method: 'POST', signal: AbortSignal.timeout(30e3), body: new URLSearchParams({ client_id: appId, client_secret: segredo, grant_type: 'authorization_code', redirect_uri: retorno, code: String(params.get('code') || '').replace(/#_$/, '') }) }).catch(() => null);
    const j = r && await r.json().catch(() => null), curto = j && (j.data ? j.data[0] : j);
    if (!r || !r.ok || !curto || !curto.access_token) throw new Recusa('O Instagram não confirmou a autorização. Abra o link e tente de novo.');
    const deu = [].concat(curto.permissions || []).join(',').split(',').map(x => x.trim()), falta = deu.filter(Boolean).length ? PEDIR.filter(p => !deu.includes(p)) : [];
    if (falta.length) throw new Recusa(`Faltou permitir: ${falta.map(p => NOME[p] || 'acesso ao perfil').join(', ')}. Abra o link de novo e deixe tudo marcado.`);
    const g = await chamar(`${longo}?${new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: segredo, access_token: curto.access_token })}`, { traduzir: traduzirMeta });
    try {
      await conexoes.conectar(empresa, id, { token: g.access_token, venceEm: Date.now() + g.expires_in * 1000, renovaSozinha: true, conferirConta: c => {
        if (!l.externo_id && limpo(c) !== limpo(l.conta)) throw new Recusa(`Você entrou com @${c}, mas o cadastro é ${l.conta}. Entre com a conta certa e abra o link de novo.`);
      } });
    } catch (x) {
      if (x.falha === 'outra_conta') throw new Recusa(`${x.message}, mas o cadastro é ${l.conta}. Entre com a conta certa e abra o link de novo.`);
      throw x;
    }
    return { conta: l.conta };
  }

  // ---- WhatsApp comum (Evolution)
  const zap = (caminho, o = {}) => chamar(`${whatsapp.base}/${caminho}`, { cabecalhos: { apikey: whatsapp.chave }, traduzir: (s, j) => ({ falha: s >= 500 ? 'rede_fora' : 'pedido', texto: `Erro ${s} ${j ? JSON.stringify(j).slice(0, 200) : ''}` }), ...o });
  async function qr(empresa, l) {
    if (!whatsapp.base || !whatsapp.chave) throw new Recusa('O WhatsApp ainda não foi ligado neste servidor.');
    const nome = l.externo_id || `crm-${l.id}`, n = encodeURIComponent(nome);
    const [k] = await banco.naEmpresa(empresa, q => q('select 1 from crm.credenciais where conexao_id=$1', [l.id]));
    if (!k) {
      // sobrou de uma tentativa que parou no meio: começa limpo
      await zap(`instance/delete/${n}`, { metodo: 'DELETE' }).catch(() => {});
      const r = await zap('instance/create', { metodo: 'POST', corpo: { instanceName: nome, integration: 'WHATSAPP-BAILEYS', qrcode: false, groupsIgnore: true } });
      const token = typeof r.hash === 'string' ? r.hash : r.hash && r.hash.apikey; if (!token) throw new Falha('desconhecida', 'O WhatsApp não devolveu a chave da conexão');
      await zap(`webhook/set/${n}`, { metodo: 'POST', corpo: { webhook: { enabled: true, url: `${endereco}/avisos/whatsapp`, headers: { 'x-crm-senha': whatsapp.senhaAvisos }, byEvents: false, base64: false, events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'] } } });
      await banco.naEmpresa(empresa, async q => {
        await q('update crm.conexoes set externo_id=$2 where id=$1', [l.id, nome]);
        await q('insert into crm.credenciais (conexao_id, empresa_id, cifrado) values ($1,$2,$3)', [l.id, empresa, cofre.fechar(token, l.id)]);
      });
    }
    const aberta = async () => ((await zap(`instance/connectionState/${n}`)).instance || {}).state === 'open';
    if (!(await aberta())) {
      const r = await zap(`instance/connect/${n}`), img = r.base64 || (r.qrcode && r.qrcode.base64);
      if (!img && !(await aberta())) return { qr: null }; // ainda preparando: a tela pergunta de novo
      if (img) { if (!/^data:image\/png;base64,[\w+/=]+$/.test(img)) throw new Falha('desconhecida', 'QR code em formato desconhecido'); return { qr: img }; }
    }
    // leu o QR: confere se é o número cadastrado antes de valer
    const eu = [].concat(await zap(`instance/fetchInstances?instanceName=${n}`))[0] || {}, dono = numero(String(eu.ownerJid || '').split(/[:@]/)[0]), quer = numero(l.conta), curto = t => t.slice(0, 4) + t.slice(-8);
    if (dono && quer && curto(dono) !== curto(quer)) { await zap(`instance/logout/${n}`, { metodo: 'DELETE' }).catch(() => {}); throw new Recusa(`O aparelho que leu o código é de outro número (final ${dono.slice(-4)}). Use o número novo cadastrado.`); }
    const [{ cifrado }] = await banco.naEmpresa(empresa, q => q('select cifrado from crm.credenciais where conexao_id=$1', [l.id]));
    await conexoes.conectar(empresa, l.id, { token: cofre.abrir(cifrado, l.id) });
    return { conectada: true };
  }

  return { comecar, voltar };
};
