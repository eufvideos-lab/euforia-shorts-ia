-- CRM Euforia: banco do produto (Postgres 15+). Um servidor, várias empresas, dados separados por linha (RLS).
-- O programa abre cada transação com: set local crm.empresa = '<uuid>'; sem isso, nenhuma linha aparece.
-- O usuário do programa não pode ser superusuário nem dono das tabelas.
create schema if not exists crm;

create table crm.empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  situacao text not null default 'implantacao' check (situacao in ('implantacao','ativa','pausada','encerrada')),
  robo jsonb not null default '{}',      -- nome da assistente, oferta, respostas, tom (lido pelo cerebro.js)
  agenda jsonb not null default '{}',    -- dias, blocos, duração, bloqueios (lido pelo agenda.js)
  robo_ligado boolean not null default false,
  criada_em timestamptz not null default now()
);

create table crm.usuarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  nome text not null, email text not null,
  papel text not null default 'atendente' check (papel in ('dono','atendente')),
  unique (empresa_id, email)
);

-- Só o apelido da credencial. O token fica cifrado no servidor, nunca aqui.
create table crm.conexoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  rede text not null check (rede in ('instagram','whatsapp_oficial','whatsapp_nao_oficial','youtube','tiktok','linkedin','blog')),
  conta text not null, credencial text not null,
  -- quem executa: robô no PC da Euforia (hoje) ou ligação oficial da rede (depois). Trocar é mudar esta coluna.
  caminho text not null default 'robo_pc' check (caminho in ('robo_pc','servidor','oficial')),
  situacao text not null default 'falta_cliente' check (situacao in ('conectada','tentando','caiu','falta_cliente','falta_euforia','desligada')),
  -- vigia: ver motor/conexoes.js
  falha text, quem_resolve text check (quem_resolve in ('sozinho','cliente','euforia')), falhas int not null default 0,
  conferida_em timestamptz, ok_em timestamptz, caiu_em timestamptz, tentar_em timestamptz,
  vence_em timestamptz, renova_sozinha boolean not null default false, avisos_dados int[] not null default '{}',
  unique (rede, conta)
);

create table crm.contatos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  nome text, telefone text, email text, etiquetas text[] not null default '{}',
  origem_rede text, origem_gatilho text, origem_conteudo uuid,
  saiu_em timestamptz,                   -- pediu para não receber mais mensagem
  criado_em timestamptz not null default now(),
  unique (id, empresa_id)
);

-- A mesma pessoa no Instagram e no WhatsApp é um contato só, com duas identidades.
create table crm.identidades (
  empresa_id uuid not null, contato_id uuid not null,
  rede text not null, externo_id text not null, arroba text,
  primary key (empresa_id, rede, externo_id),
  foreign key (contato_id, empresa_id) references crm.contatos (id, empresa_id) on delete cascade
);

-- Código que a pessoa leva do Instagram para o WhatsApp. Vale uma vez.
create table crm.passes (
  empresa_id uuid not null, contato_id uuid not null, codigo text not null,
  vence_em timestamptz not null, usado_em timestamptz,
  primary key (empresa_id, codigo),
  foreign key (contato_id, empresa_id) references crm.contatos (id, empresa_id) on delete cascade
);

create table crm.conversas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null, contato_id uuid not null,
  canal text not null check (canal in ('instagram','whatsapp')),
  quem text not null default 'robo' check (quem in ('robo','pessoa')),
  motivo_pessoa text, ultima_do_contato timestamptz, lembretes int not null default 0,
  encerrada_em timestamptz,
  unique (id, empresa_id), unique (contato_id, canal),
  foreign key (contato_id, empresa_id) references crm.contatos (id, empresa_id) on delete cascade
);

create table crm.mensagens (
  id bigint generated always as identity primary key,
  empresa_id uuid not null, conversa_id uuid not null,
  de text not null check (de in ('contato','robo','pessoa','sistema')),
  texto text not null default '', midia jsonb, externo_id text,
  estado text not null default 'recebida' check (estado in ('recebida','na_fila','enviada','entregue','lida','erro')),
  criada_em timestamptz not null default now(),
  foreign key (conversa_id, empresa_id) references crm.conversas (id, empresa_id) on delete cascade
);
create unique index on crm.mensagens (empresa_id, externo_id) where externo_id is not null;
create index on crm.mensagens (conversa_id, criada_em desc);

create table crm.negocios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null, contato_id uuid not null,
  etapa text not null default 'novo' check (etapa in ('novo','conversando','qualificado','reuniao','ganho','perdido')),
  valor_centavos bigint check (valor_centavos >= 0), nota smallint check (nota between 0 and 10),
  resumo text, motivo_perda text, etapa_desde timestamptz not null default now(),
  criado_em timestamptz not null default now(), fechado_em timestamptz,
  foreign key (contato_id, empresa_id) references crm.contatos (id, empresa_id) on delete cascade
);
create index on crm.negocios (empresa_id, etapa);

create extension if not exists btree_gist;
create table crm.reunioes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null, contato_id uuid not null,
  inicio timestamptz not null, fim timestamptz not null check (fim > inicio),
  situacao text not null default 'marcada' check (situacao in ('marcada','confirmada','aconteceu','faltou','cancelada')),
  marcada_por text not null default 'robo', link text,
  foreign key (contato_id, empresa_id) references crm.contatos (id, empresa_id) on delete cascade,
  -- o banco impede dois compromissos no mesmo horário, mesmo com dois robôs marcando juntos
  exclude using gist (empresa_id with =, tstzrange(inicio, fim) with &&) where (situacao in ('marcada','confirmada'))
);

create table crm.regras (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  nome text not null, gatilho text not null, palavras text[] not null default '{}', post text,
  resposta_publica text[] not null default '{}', abertura text not null, ativa boolean not null default false
);

-- Tudo que a Meta ou o WhatsApp avisa entra aqui primeiro. A chave impede tratar o mesmo aviso duas vezes.
create table crm.eventos (
  empresa_id uuid not null references crm.empresas on delete cascade,
  externo_id text not null, gatilho text not null, corpo jsonb not null,
  recebido_em timestamptz not null default now(), tratado_em timestamptz, resultado text,
  primary key (empresa_id, externo_id)
);
create index on crm.eventos (recebido_em) where tratado_em is null;

create table crm.conteudos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  rede text not null, formato text not null, titulo text not null, palavra text,
  publicar_em timestamptz, situacao text not null default 'producao'
    check (situacao in ('producao','aprovar','programado','no_ar','erro')),
  link text, gravacao text               -- a gravação de onde a peça saiu
);

-- Fila única do que precisa ser feito numa rede. O robô do PC e as ligações oficiais leem a mesma fila.
create table crm.tarefas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  conexao_id uuid not null references crm.conexoes on delete cascade,
  tipo text not null check (tipo in ('entrar','conferir','publicar','responder','ajustar_perfil')),
  corpo jsonb not null default '{}', chave text not null,
  executar_em timestamptz not null default now(),
  situacao text not null default 'na_fila' check (situacao in ('na_fila','fazendo','feita','erro','cancelada')),
  tentativas int not null default 0, resultado text,
  enviou_sem_resposta boolean not null default false, -- olhar na rede antes de tentar de novo
  feita_em timestamptz,
  unique (empresa_id, chave)             -- a mesma peça nunca é publicada duas vezes
);
create index on crm.tarefas (executar_em) where situacao = 'na_fila';

create table crm.uso (
  empresa_id uuid not null references crm.empresas on delete cascade,
  dia date not null, item text not null, quantidade bigint not null default 0, custo_centavos numeric(12,4) not null default 0,
  primary key (empresa_id, dia, item)
);

do $$
declare t text;
begin
  foreach t in array array['usuarios','conexoes','contatos','identidades','passes','conversas','mensagens','negocios','reunioes','regras','eventos','conteudos','tarefas','uso'] loop
    execute format('alter table crm.%I enable row level security', t);
    execute format('create policy da_empresa on crm.%I using (empresa_id = nullif(current_setting(''crm.empresa'', true), '''')::uuid) with check (empresa_id = nullif(current_setting(''crm.empresa'', true), '''')::uuid)', t);
  end loop;
  alter table crm.empresas enable row level security;
  create policy da_empresa on crm.empresas using (id = nullif(current_setting('crm.empresa', true), '')::uuid);
end $$;
