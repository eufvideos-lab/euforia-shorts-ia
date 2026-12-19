import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

// Entrada | Formulário único do cliente (V1)
// A página grupoeuforia.com.br/entrada?c=<token> abre, salva o rascunho e envia o formulário por aqui.
// As respostas ficam no banco do servidor (entrada_resposta). No envio, uma cópia vai para o banco
// 📝 Onboarding · Respostas do Notion, para a Etapa B e a aba Formulários continuarem funcionando.
const PG = { postgres: { id: '2QBGXkxxr41tWTQw', name: 'Postgres account' } };
const NOTION = { httpHeaderAuth: { id: 'VYOze6gUMvjy3QXF', name: 'Notion Euforia' } };
const NH = { parameters: [{ name: 'Notion-Version', value: '2022-06-28' }] };
const ORIG = 'https://grupoeuforia.com.br,https://www.grupoeuforia.com.br,https://lp.grupoeuforia.tech';

const gancho = trigger({ type: 'n8n-nodes-base.webhook', version: 2.1, config: { name: 'Página do formulário', parameters: { httpMethod: 'POST', path: 'euforia-entrada', responseMode: 'responseNode', options: { allowedOrigins: ORIG } } } });

const ler = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Ler pedido', parameters: { jsCode:
`const b = $input.first().json.body || {};
const c = String(b.c || '').toLowerCase();
const acao = ['abrir', 'salvar', 'enviar'].includes(b.acao) ? b.acao : 'abrir';
const TEXTO = ['nome','whatsapp','youtube','nome_canal','instagram','site','podcast','email_canal','cores','admira','nao_quer','onde_grava','experiencia','produtos','depoimentos','duvidas','fotos_link','email_gerente'];
const UM = { tem_canal: ['Tenho um canal ativo','Tenho um canal parado','Não tenho canal'], canal_criar: ['eu','euforia'], dominio: ['Tenho os dois','Só o domínio','Não tenho','Não sei'], fotos: ['enviei','link','nao_tenho'], plano_b: ['sim','nao'] };
const EQUIP = ['Celular','Câmera','Microfone de lapela','Microfone de mesa','Iluminação (ring light ou softbox)','Tripé','Nenhum ainda'];
const d = b.dados && typeof b.dados === 'object' ? b.dados : {};
const limpo = {};
for (const k of TEXTO) if (typeof d[k] === 'string') limpo[k] = d[k].trim().slice(0, 1500);
for (const k in UM) if (UM[k].includes(d[k])) limpo[k] = d[k];
if (Array.isArray(d.equipamento)) limpo.equipamento = d.equipamento.filter(x => EQUIP.includes(x));
if (Array.isArray(d.arquivos)) limpo.arquivos = d.arquivos.filter(x => /^[A-Za-z0-9_-]{10,80}$/.test(String(x))).slice(0, 40);
if (Array.isArray(d.plano_b_fontes)) limpo.plano_b_fontes = d.plano_b_fontes.filter(x => ['podcast','instagram','clone'].includes(x));
return [{ json: { c: /^[0-9a-f]{32}$/.test(c) ? c : 'x', acao, b64: Buffer.from(JSON.stringify(limpo), 'utf8').toString('base64') } }];` } } });

const gravar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Gravar e ler', credentials: PG, alwaysOutputData: true, parameters: { operation: 'executeQuery', query:
`WITH l AS (SELECT cliente_id, cliente, plano FROM entrada_link WHERE ativo AND token = $1 LIMIT 1),
antes AS (SELECT r.dados, r.enviado_em, r.notion_em FROM entrada_resposta r JOIN l ON l.cliente_id = r.cliente_id),
up AS (
  INSERT INTO entrada_resposta (cliente_id, dados, enviado_em)
  SELECT l.cliente_id, convert_from(decode($2, 'base64'), 'UTF8')::jsonb, CASE WHEN $3 = 'enviar' THEN now() END FROM l WHERE $3 IN ('salvar', 'enviar')
  ON CONFLICT (cliente_id) DO UPDATE SET dados = entrada_resposta.dados || EXCLUDED.dados, atualizado = now(), enviado_em = COALESCE(entrada_resposta.enviado_em, EXCLUDED.enviado_em)
  RETURNING dados, enviado_em
)
SELECT l.cliente_id, l.cliente, l.plano,
  COALESCE((SELECT dados FROM up), (SELECT dados FROM antes), '{}'::jsonb) AS dados,
  (COALESCE((SELECT enviado_em FROM up), (SELECT enviado_em FROM antes)) IS NOT NULL) AS enviado,
  ($3 = 'enviar' AND (SELECT notion_em FROM antes) IS NULL) AS copiar
FROM l;`, options: { queryReplacement: expr('{{ $json.c }},{{ $json.b64 }},{{ $json.acao }}') } } } });

const montar = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Montar resposta', parameters: { jsCode:
`const r = $input.first().json || {};
if (!r.cliente_id) return [{ json: { copiar: false, resposta: { ok: false, motivo: 'link' } } }];
const d = typeof r.dados === 'string' ? JSON.parse(r.dados) : (r.dados || {});
const t = (v) => String(v || '').trim() ? [{ type: 'text', text: { content: String(v).slice(0, 1900) } }] : [];
const p = {
  'Seu nome completo': { title: t(d.nome || r.cliente) },
  'Cliente': { relation: [{ id: r.cliente_id }] },
  'Status interno': { select: { name: '🆕 Nova' } },
  'Como prefere enviar fotos e arquivos?': { select: { name: d.fotos === 'link' ? 'Por link (Google Drive / OneDrive / Dropbox)' : 'Aqui no formulário' } },
  'Links das suas fotos e arquivos': { rich_text: t([d.fotos_link, d.site ? 'Site: ' + d.site : '', d.podcast ? 'Podcast: ' + d.podcast : '', d.fotos === 'nao_tenho' ? 'Não tem fotos em alta.' : '', (d.arquivos || []).length ? (d.arquivos.length + ' arquivo(s) enviados para a pasta do cliente no Drive.') : ''].filter(Boolean).join(' | ')) },
  'Já tem uma ideia de nome para o canal?': { rich_text: t(d.nome_canal) },
  'Cores que você usa ou gostaria de usar': { rich_text: t(d.cores) },
  '3 canais ou perfis que você admira e por quê': { rich_text: t(d.admira) },
  'O que você não quer no seu canal': { rich_text: t(d.nao_quer) },
  'Onde vai gravar': { rich_text: t(d.onde_grava) },
  'Já gravou vídeos antes? Como se sente gravando?': { rich_text: t(d.experiencia) },
  'Seus produtos ou serviços atuais': { rich_text: t(d.produtos) },
  'Depoimentos ou resultados de clientes': { rich_text: t(d.depoimentos) },
  'Dúvidas ou pedidos para a primeira reunião': { rich_text: t([d.duvidas, d.canal_criar === 'euforia' ? 'Pediu que a Euforia crie o canal (acesso de gerente para ' + (d.email_gerente || 'e-mail não informado') + ')' : '', d.plano_b ? 'Plano B quando não gravar: ' + (d.plano_b === 'sim' ? 'autorizado (' + (d.plano_b_fontes || []).join(', ') + ')' : 'não autorizado') : ''].filter(Boolean).join(' | ')) },
  'Equipamento que você tem hoje': { multi_select: (d.equipamento || []).map(n => ({ name: n })) }
};
if (d.whatsapp) p['WhatsApp com DDD'] = { phone_number: d.whatsapp.slice(0, 30) };
if (d.tem_canal) p['Você já tem canal no YouTube?'] = { select: { name: d.tem_canal } };
if (d.dominio) p['Já tem domínio e hospedagem para a página?'] = { select: { name: d.dominio } };
if (/^https?:\\/\\//.test(d.youtube || '')) p['Link do seu YouTube atual'] = { url: d.youtube.slice(0, 500) };
if (/^https?:\\/\\//.test(d.instagram || '')) p['Link do seu Instagram'] = { url: d.instagram.slice(0, 500) };
const teste = /^TESTE/i.test(String(r.cliente || ''));
return [{ json: { copiar: r.copiar === true && !teste, cliente_id: r.cliente_id, pagina: JSON.stringify({ parent: { database_id: '539b3b0902804a5e93fd56f26d7d8791' }, properties: p }),
  resposta: { ok: true, nome: String(r.cliente || '').split(' ')[0], plano: r.plano || '', enviado: r.enviado === true, dados: d } } }];` } } });

const primeira = node({ type: 'n8n-nodes-base.if', version: 2.2, config: { name: 'Primeiro envio?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [{ leftValue: expr('{{ $json.copiar }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' } } } });

const copia = node({ type: 'n8n-nodes-base.httpRequest', version: 4.4, config: { name: 'Copiar para o Notion', credentials: NOTION, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: {
  method: 'POST', url: 'https://api.notion.com/v1/pages', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: NH,
  sendBody: true, specifyBody: 'json', jsonBody: expr('{{ $json.pagina }}'), options: {} } } });

const marcar = node({ type: 'n8n-nodes-base.postgres', version: 2.6, config: { name: 'Marcar cópia feita', credentials: PG, alwaysOutputData: true, onError: 'continueRegularOutput', parameters: { operation: 'executeQuery',
  query: "UPDATE entrada_resposta SET notion_em = now() WHERE cliente_id = $1 AND $2 = 'page' RETURNING cliente_id",
  options: { queryReplacement: expr("{{ $('Montar resposta').first().json.cliente_id }},{{ $json.object || 'erro' }}") } } } });

const devolverEnvio = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Devolver envio', parameters: { respondWith: 'json', responseBody: expr("{{ JSON.stringify($('Montar resposta').first().json.resposta) }}"), options: {} } } });
const devolver = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.5, config: { name: 'Devolver', parameters: { respondWith: 'json', responseBody: expr('{{ JSON.stringify($json.resposta) }}'), options: {} } } });

export default workflow('entrada-dados', 'Entrada | Formulário único do cliente (V1)')
  .add(gancho).to(ler).to(gravar).to(montar)
  .to(primeira.onTrue(copia.to(marcar.to(devolverEnvio))).onFalse(devolver));
