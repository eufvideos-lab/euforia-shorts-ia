-- CRM Euforia: banco do produto (Postgres 15+). Um servidor, várias empresas, dados separados por linha (RLS).
-- O programa abre cada transação com: set local crm.empresa = '<uuid>'; sem isso, nenhuma linha aparece.
-- O usuário do programa não pode ser superusuário nem dono das tabelas.
create schema if not exists crm;

create table crm.empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  foto text, produto text,                -- o onboarding e a tela puxam daqui
  situacao text not null default 'implantacao' check (situacao in ('implantacao','ativa','pausada','encerrada')),
  robo jsonb not null default '{}',      -- nome da assistente, oferta, respostas, tom (lido pelo cerebro.js)
  agenda jsonb not null default '{}',    -- dias, blocos, duração, bloqueios (lido pelo agenda.js)
  assistente_em text[] not null default '{}', -- canais em que o assistente responde: instagram, whatsapp
  marcos jsonb not null default '{}',    -- o que já foi combinado ou testado na implantação
  criada_em timestamptz not null default now()
);

create table crm.usuarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  pessoa_id uuid,                        -- quem é no login único (fica fora deste esquema)
  nome text not null, email text not null,
  papel text not null default 'atendente' check (papel in ('dono','atendente','euforia')),
  unique (empresa_id, email)
);

create table crm.conexoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  rede text not null check (rede in ('instagram','whatsapp_oficial','whatsapp_nao_oficial','youtube','tiktok','linkedin','blog')),
  conta text not null,
  externo_id text,                       -- número da conta na rede: confere se entrou a conta certa e acha de quem é cada aviso
  -- quem executa: robô no PC da Euforia (hoje) ou ligação oficial da rede (depois). Trocar é mudar esta coluna.
  caminho text not null default 'robo_pc' check (caminho in ('robo_pc','servidor','oficial')),
  situacao text not null default 'falta_cliente' check (situacao in ('conectada','tentando','caiu','falta_cliente','falta_euforia','desligada')),
  -- vigia: ver motor/conexoes.js
  falha text, quem_resolve text check (quem_resolve in ('sozinho','cliente','euforia')), falhas int not null default 0,
  conferida_em timestamptz, ok_em timestamptz, caiu_em timestamptz, tentar_em timestamptz,
  vence_em timestamptz, renova_sozinha boolean not null default false, avisos_dados int[] not null default '{}',
  proxima_em timestamptz not null default now(),  -- quando o vigia confere de novo
  numero_novo boolean not null default false,     -- WhatsApp: número só para o atendimento
  renovar_em timestamptz,                         -- última tentativa de renovar a autorização
  ocupada_ate timestamptz,                        -- uma tarefa por conta de cada vez
  aviso_em timestamptz,                           -- último aviso que a Meta mandou sozinha; vazio = o CRM precisa buscar
  busca jsonb, buscar_em timestamptz not null default now(), -- até onde a busca já leu
  unique (rede, conta), unique (rede, externo_id), unique (id, empresa_id)
);

-- Token sempre cifrado (servidor/cofre.js). A chave fica só no ambiente do servidor, fora do banco e das cópias.
create table crm.credenciais (
  conexao_id uuid primary key, empresa_id uuid not null,
  cifrado text not null, trocada_em timestamptz not null default now(),
  foreign key (conexao_id, empresa_id) references crm.conexoes (id, empresa_id) on delete cascade
);

-- Aviso de queda, volta e vencimento. A chave impede avisar a mesma coisa duas vezes.
create table crm.avisos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  conexao_id uuid not null, para text not null check (para in ('cliente','euforia')),
  tipo text not null, texto text not null, chave text not null,
  criado_em timestamptz not null default now(), enviado_em timestamptz,
  foreign key (conexao_id, empresa_id) references crm.conexoes (id, empresa_id) on delete cascade,
  unique (empresa_id, chave)
);

create table crm.contatos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  nome text, telefone text, email text, etiquetas text[] not null default '{}',
  origem_rede text, origem_gatilho text, origem_conteudo uuid, origem_texto text,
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
  destino text,                          -- para onde responder: número ou identificação da pessoa na rede
  responder_em timestamptz,              -- a pessoa falou: responder depois desta hora (espera ela terminar de escrever)
  ocupada_ate timestamptz, tentativas int not null default 0,
  unique (id, empresa_id), unique (contato_id, canal),
  foreign key (contato_id, empresa_id) references crm.contatos (id, empresa_id) on delete cascade
);

create table crm.mensagens (
  id bigint generated always as identity primary key,
  empresa_id uuid not null, conversa_id uuid not null,
  de text not null check (de in ('contato','robo','pessoa','sistema')),
  texto text not null default '', midia jsonb, externo_id text,
  estado text not null default 'recebida' check (estado in ('recebida','na_fila','enviada','erro')),
  criada_em timestamptz not null default now(),
  foreign key (conversa_id, empresa_id) references crm.conversas (id, empresa_id) on delete cascade
);
create unique index on crm.mensagens (empresa_id, externo_id) where externo_id is not null;
create index on crm.mensagens (conversa_id, id desc);
create index on crm.conversas (responder_em) where responder_em is not null;

-- Áudio esperando virar texto. O som não é guardado: fica só o endereço dele na rede, até ouvir.
create table crm.audios (
  mensagem_id bigint primary key references crm.mensagens on delete cascade,
  empresa_id uuid not null references crm.empresas on delete cascade, conversa_id uuid not null references crm.conversas on delete cascade, conexao_id uuid not null,
  gatilho text not null, onde jsonb not null, nova boolean not null default false,
  chegou_em timestamptz not null default now(), ouvir_em timestamptz not null default now(), tentativas int not null default 0
);
create index on crm.audios (ouvir_em);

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
create unique index on crm.negocios (contato_id) where fechado_em is null; -- um negócio aberto por pessoa

create extension if not exists btree_gist;
create table crm.reunioes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  contato_id uuid,                       -- vazio = horário bloqueado pela equipe
  inicio timestamptz not null, fim timestamptz not null check (fim > inicio),
  situacao text not null default 'marcada' check (situacao in ('marcada','confirmada','aconteceu','faltou','cancelada')),
  avisada boolean not null default false,
  marcada_por text not null default 'robo', link text, criada_em timestamptz not null default now(),
  foreign key (contato_id, empresa_id) references crm.contatos (id, empresa_id) on delete cascade,
  -- o banco impede dois compromissos no mesmo horário, mesmo com dois robôs marcando juntos
  exclude using gist (empresa_id with =, tstzrange(inicio, fim) with &&) where (situacao in ('marcada','confirmada'))
);

create table crm.regras (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  nome text not null, gatilho text not null, palavras text[] not null default '{}', post text,
  resposta_publica text[] not null default '{}', abertura text not null, ativa boolean not null default false,
  criada_em timestamptz not null default now()
);

-- Tudo que a Meta ou o WhatsApp avisa entra aqui primeiro. A chave impede tratar o mesmo aviso duas vezes.
create table crm.eventos (
  empresa_id uuid not null references crm.empresas on delete cascade,
  externo_id text not null, gatilho text not null, corpo jsonb not null,
  recebido_em timestamptz not null default now(), tratado_em timestamptz, resultado text, falhas int not null default 0,
  primary key (empresa_id, externo_id)
);
create index on crm.eventos (recebido_em) where tratado_em is null;

create table crm.conteudos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  rede text not null, formato text not null, titulo text not null, palavra text,
  publicar_em timestamptz, situacao text not null default 'producao'
    check (situacao in ('producao','aprovar','programado','no_ar','erro')),
  link text, texto text, capa boolean not null default false,
  gravacao text, sai text                -- de que vídeo e de que parte dele a peça saiu
);

-- Fila única do que precisa ser feito numa rede. O robô do PC e as ligações oficiais leem a mesma fila.
create table crm.tarefas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references crm.empresas on delete cascade,
  conexao_id uuid not null,
  tipo text not null check (tipo in ('entrar','conferir','publicar','responder','ajustar_perfil')),
  corpo jsonb not null default '{}', chave text not null,
  marcada_para timestamptz not null default clock_timestamp(), -- a hora combinada, não muda nas novas tentativas
  executar_em timestamptz not null default clock_timestamp(),  -- a próxima tentativa
  vale_ate timestamptz,                            -- resposta fora do prazo da rede não sai mais
  situacao text not null default 'na_fila' check (situacao in ('na_fila','fazendo','feita','pessoa','cancelada')),
  tentativas int not null default 0, resultado text, externo_id text,
  progresso jsonb not null default '{}', pego_em timestamptz, enviada_em timestamptz,
  enviou_sem_resposta boolean not null default false, -- olhar na rede antes de tentar de novo
  feita_em timestamptz,
  foreign key (conexao_id, empresa_id) references crm.conexoes (id, empresa_id) on delete cascade,
  unique (empresa_id, chave)             -- a mesma peça nunca é publicada duas vezes
);
create index on crm.tarefas (conexao_id, executar_em) where situacao in ('na_fila','fazendo');

-- Prova de que cada parte do servidor está viva. Sem dado de cliente.
create table crm.batimentos (parte text primary key, em timestamptz not null);

create table crm.uso (
  empresa_id uuid not null references crm.empresas on delete cascade,
  dia date not null, item text not null, quantidade bigint not null default 0, custo_centavos numeric(12,4) not null default 0,
  primary key (empresa_id, dia, item)
);

do $$
declare t text;
begin
  foreach t in array array['usuarios','conexoes','credenciais','avisos','contatos','identidades','passes','conversas','mensagens','negocios','reunioes','regras','eventos','audios','conteudos','tarefas','uso'] loop
    execute format('alter table crm.%I enable row level security', t);
    execute format('create policy da_empresa on crm.%I using (empresa_id = nullif(current_setting(''crm.empresa'', true), '''')::uuid) with check (empresa_id = nullif(current_setting(''crm.empresa'', true), '''')::uuid)', t);
  end loop;
  alter table crm.empresas enable row level security;
  create policy da_empresa on crm.empresas using (id = nullif(current_setting('crm.empresa', true), '')::uuid);
end $$;

-- O servidor atende todas as empresas, mas só estas funções enxergam mais de uma, e só devolvem os números de quem é quem.
-- Todo o resto roda dentro de uma empresa por vez.
create function crm.pegar_conferencias(limite int) returns table (empresa_id uuid, conexao_id uuid)
language sql security definer set search_path = crm, pg_temp as $$
  update crm.conexoes c set proxima_em = now() + interval '3 minutes'  -- se o servidor cair no meio, outra rodada pega
  where c.id in (select id from crm.conexoes where situacao not in ('desligada','falta_cliente','falta_euforia') and proxima_em <= now()
                 order by proxima_em limit limite for update skip locked)
  returning c.empresa_id, c.id
$$;

create function crm.pegar_tarefas(limite int) returns table (empresa_id uuid, tarefa_id uuid)
language sql security definer set search_path = crm, pg_temp as $$
  with livres as (
    select c.id from crm.conexoes c
    where c.situacao = 'conectada' and (c.ocupada_ate is null or c.ocupada_ate < now())
      and exists (select 1 from crm.tarefas t where t.conexao_id = c.id and t.situacao in ('na_fila','fazendo') and t.executar_em <= now())
    limit limite for update skip locked
  ), presas as (
    update crm.conexoes c set ocupada_ate = now() + interval '10 minutes' from livres where c.id = livres.id returning c.id
  )
  update crm.tarefas t set situacao = 'fazendo', pego_em = now()
  where t.id in (select p.id from presas, lateral (
    select id from crm.tarefas x where x.conexao_id = presas.id and x.situacao in ('na_fila','fazendo') and x.executar_em <= clock_timestamp()
      -- na mesma conversa, a segunda mensagem espera a primeira
      and not exists (select 1 from crm.tarefas a where a.conexao_id = x.conexao_id and x.tipo = 'responder' and a.tipo = 'responder' and a.situacao in ('na_fila','fazendo')
                      and a.corpo ->> 'para' = x.corpo ->> 'para' and a.marcada_para < x.marcada_para)
    order by (x.tipo = 'responder') desc, x.executar_em limit 1) p)
  returning t.empresa_id, t.id
$$;

create function crm.pegar_respostas(limite int) returns table (empresa_id uuid, conversa_id uuid)
language sql security definer set search_path = crm, pg_temp as $$
  update crm.conversas c set ocupada_ate = now() + interval '3 minutes'
  where c.id in (select id from crm.conversas where responder_em <= now() and (ocupada_ate is null or ocupada_ate < now())
                 order by responder_em limit limite for update skip locked)
  returning c.empresa_id, c.id
$$;

create function crm.pegar_audios(limite int) returns table (empresa_id uuid, mensagem_id bigint)
language sql security definer set search_path = crm, pg_temp as $$
  update crm.audios a set ouvir_em = now() + interval '6 minutes', tentativas = a.tentativas + 1  -- se o servidor cair no meio, outra rodada pega
  where a.mensagem_id in (select mensagem_id from crm.audios where ouvir_em <= now() order by chegou_em limit limite for update skip locked)
  returning a.empresa_id, a.mensagem_id
$$;

create function crm.pegar_buscas(limite int) returns table (empresa_id uuid, conexao_id uuid)
language sql security definer set search_path = crm, pg_temp as $$
  update crm.conexoes c set buscar_em = now() + interval '1 minute'
  where c.id in (select id from crm.conexoes where rede = 'instagram' and situacao = 'conectada' and aviso_em is null and buscar_em <= now()
                 order by buscar_em limit limite for update skip locked)
  returning c.empresa_id, c.id
$$;

-- Quem entrou pelo login único: em quais empresas esta pessoa trabalha. O primeiro acesso liga a pessoa pelo e-mail.
create function crm.empresas_da_pessoa(p_pessoa uuid, p_email text) returns table (empresa_id uuid, papel text)
language sql security definer set search_path = crm, pg_temp as $$
  with ligou as (
    update crm.usuarios set pessoa_id = p_pessoa where pessoa_id is null and lower(email) = lower(p_email) returning id
  )
  select u.empresa_id, u.papel from crm.usuarios u where u.pessoa_id = p_pessoa or u.id in (select id from ligou)
$$;

create function crm.empresas_ativas() returns table (empresa_id uuid)
language sql stable security definer set search_path = crm, pg_temp as $$ select id from crm.empresas where cardinality(assistente_em) > 0 $$;

create function crm.eventos_parados(limite int) returns table (empresa_id uuid, externo_id text)
language sql stable security definer set search_path = crm, pg_temp as $$
  select empresa_id, externo_id from crm.eventos where tratado_em is null order by recebido_em limit limite
$$;

create function crm.dono_da_conta(p_rede text, p_externo text) returns table (empresa_id uuid, conexao_id uuid)
language sql stable security definer set search_path = crm, pg_temp as $$
  select empresa_id, id from crm.conexoes where rede = p_rede and externo_id = p_externo and situacao <> 'desligada'
$$;

do $$ begin
  if not exists (select from pg_roles where rolname = 'crm_app') then create role crm_app nologin; end if;
end $$;
revoke all on all functions in schema crm from public;
grant usage on schema crm to crm_app;
grant select, insert, update, delete on all tables in schema crm to crm_app;
grant execute on all functions in schema crm to crm_app;
