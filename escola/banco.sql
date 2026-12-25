-- Acesso único (escola e CRM) e escola. Dois esquemas separados: "acesso" pode mudar de servidor sozinho.
-- Pode rodar de novo sem perder dados.
-- Nas expressões, \Z marca o fim: o n8n estraga o cifrão seguido de aspas.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS acesso;
CREATE SCHEMA IF NOT EXISTS escola;

CREATE TABLE IF NOT EXISTS acesso.pessoas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  email text NOT NULL,
  cliente text,
  senha text,
  erros int NOT NULL DEFAULT 0,
  travada_ate timestamptz,
  ativa boolean NOT NULL DEFAULT true,
  convidada_por uuid REFERENCES acesso.pessoas(id) ON DELETE SET NULL,
  vagas_extra int NOT NULL DEFAULT 0,
  criada_em timestamptz NOT NULL DEFAULT now(),
  ultimo_acesso timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS pessoas_email ON acesso.pessoas (lower(email));

CREATE TABLE IF NOT EXISTS acesso.produtos (
  pessoa_id uuid NOT NULL REFERENCES acesso.pessoas(id) ON DELETE CASCADE,
  produto text NOT NULL CHECK (produto ~ '^[a-z0-9-]{2,30}\Z'),
  liberado_em timestamptz NOT NULL DEFAULT now(),
  ate timestamptz,
  PRIMARY KEY (pessoa_id, produto)
);

-- Só o resumo (sha256) do convite e da sessão fica guardado. O valor real só existe no link e no aparelho da pessoa.
CREATE TABLE IF NOT EXISTS acesso.convites (
  resumo text PRIMARY KEY,
  pessoa_id uuid NOT NULL REFERENCES acesso.pessoas(id) ON DELETE CASCADE,
  expira timestamptz NOT NULL,
  usado_em timestamptz
);
CREATE TABLE IF NOT EXISTS acesso.sessoes (
  resumo text PRIMARY KEY,
  pessoa_id uuid NOT NULL REFERENCES acesso.pessoas(id) ON DELETE CASCADE,
  criada_em timestamptz NOT NULL DEFAULT now(),
  expira timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessoes_pessoa ON acesso.sessoes (pessoa_id);

CREATE TABLE IF NOT EXISTS escola.conteudo (
  chave text PRIMARY KEY,
  dados jsonb NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS escola.progresso (
  pessoa_id uuid NOT NULL REFERENCES acesso.pessoas(id) ON DELETE CASCADE,
  aula text NOT NULL,
  vista_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (pessoa_id, aula)
);

-- Link de turma: um link só, com número de vagas e validade; cada pessoa cria o próprio acesso.
CREATE TABLE IF NOT EXISTS acesso.turmas (
  id serial PRIMARY KEY,
  resumo text NOT NULL UNIQUE,
  nome text NOT NULL,
  vagas int NOT NULL CHECK (vagas BETWEEN 1 AND 500),
  usadas int NOT NULL DEFAULT 0,
  expira timestamptz NOT NULL,
  aberta boolean NOT NULL DEFAULT true,
  criada_em timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION acesso.resumo(t text) RETURNS text LANGUAGE sql IMMUTABLE AS
$f$ SELECT encode(sha256(convert_to(coalesce(t,''),'UTF8')),'hex') $f$;

CREATE OR REPLACE FUNCTION acesso.novo_token() RETURNS text LANGUAGE sql VOLATILE AS
$f$ SELECT encode(gen_random_bytes(32),'hex') $f$;

-- Confere a sessão. NULL = não vale mais. É a função que a escola e o CRM usam a cada pedido.
CREATE OR REPLACE FUNCTION acesso.conferir(p_sessao text) RETURNS jsonb LANGUAGE sql STABLE AS $f$
  SELECT jsonb_build_object('pessoa', p.id, 'nome', p.nome, 'email', p.email,
    'produtos', coalesce((SELECT jsonb_agg(x.produto ORDER BY x.produto) FROM acesso.produtos x
       WHERE x.pessoa_id = p.id AND (x.ate IS NULL OR x.ate > now())), '[]'::jsonb))
  FROM acesso.sessoes s JOIN acesso.pessoas p ON p.id = s.pessoa_id
  WHERE s.resumo = acesso.resumo(p_sessao) AND s.expira > now() AND p.ativa
$f$;

CREATE OR REPLACE FUNCTION acesso.abrir_sessao(p_pessoa uuid) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE t text := acesso.novo_token();
BEGIN
  DELETE FROM acesso.sessoes WHERE pessoa_id = p_pessoa AND expira < now();
  INSERT INTO acesso.sessoes (resumo, pessoa_id, expira) VALUES (acesso.resumo(t), p_pessoa, now() + interval '30 days');
  UPDATE acesso.pessoas SET ultimo_acesso = now() WHERE id = p_pessoa;
  RETURN t;
END $f$;

CREATE OR REPLACE FUNCTION acesso.novo_convite(p_pessoa uuid) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE t text := acesso.novo_token();
BEGIN
  DELETE FROM acesso.convites WHERE pessoa_id = p_pessoa AND usado_em IS NULL;
  INSERT INTO acesso.convites (resumo, pessoa_id, expira) VALUES (acesso.resumo(t), p_pessoa, now() + interval '14 days');
  RETURN t;
END $f$;

-- Uso interno (nunca exposto na internet): cria a pessoa ou renova o link dela. Serve também para "esqueci a senha".
CREATE OR REPLACE FUNCTION acesso.liberar(p_nome text, p_email text, p_cliente text, p_produtos text[], p_vagas int DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql AS $f$
DECLARE v uuid; e text := lower(trim(p_email));
BEGIN
  IF e !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+\Z' THEN RETURN jsonb_build_object('ok', false, 'motivo', 'email'); END IF;
  SELECT id INTO v FROM acesso.pessoas WHERE lower(email) = e;
  IF v IS NULL THEN
    INSERT INTO acesso.pessoas (nome, email, cliente, vagas_extra) VALUES (trim(p_nome), e, p_cliente, greatest(p_vagas, 0)) RETURNING id INTO v;
  ELSE
    UPDATE acesso.pessoas SET ativa = true, erros = 0, travada_ate = NULL, cliente = coalesce(p_cliente, cliente),
      vagas_extra = greatest(vagas_extra, p_vagas) WHERE id = v;
  END IF;
  INSERT INTO acesso.produtos (pessoa_id, produto) SELECT v, unnest(p_produtos)
    ON CONFLICT (pessoa_id, produto) DO UPDATE SET ate = NULL;
  RETURN jsonb_build_object('ok', true, 'pessoa', v, 'convite', acesso.novo_convite(v));
END $f$;

-- Corte na hora: derruba as sessões e impede nova entrada.
CREATE OR REPLACE FUNCTION acesso.cortar(p_email text) RETURNS int LANGUAGE plpgsql AS $f$
DECLARE n int;
BEGIN
  UPDATE acesso.pessoas SET ativa = false WHERE lower(email) = lower(trim(p_email));
  GET DIAGNOSTICS n = ROW_COUNT;
  DELETE FROM acesso.sessoes WHERE pessoa_id IN (SELECT id FROM acesso.pessoas WHERE lower(email) = lower(trim(p_email)));
  DELETE FROM acesso.convites WHERE pessoa_id IN (SELECT id FROM acesso.pessoas WHERE lower(email) = lower(trim(p_email)));
  RETURN n;
END $f$;

-- Porta da internet para a entrada: entrar, convite, criar_senha, turma, cadastrar, quem, sair.
CREATE OR REPLACE FUNCTION acesso.chamar(p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $f$
DECLARE
  a text := p->>'acao'; pes acesso.pessoas; q jsonb; v uuid; nova text; conf boolean; tu acesso.turmas; e text;
BEGIN
  IF a = 'entrar' THEN
    SELECT * INTO pes FROM acesso.pessoas WHERE lower(email) = lower(trim(coalesce(p->>'email',''))) FOR UPDATE;
    -- Mesmo custo e mesma resposta quando o e-mail não existe.
    conf := crypt(coalesce(p->>'senha',''), coalesce(pes.senha, gen_salt('bf', 10))) = coalesce(pes.senha, '');
    IF pes.id IS NOT NULL AND pes.travada_ate > now() THEN RETURN jsonb_build_object('ok', false, 'motivo', 'travado'); END IF;
    IF pes.id IS NULL OR pes.senha IS NULL OR NOT pes.ativa OR NOT conf THEN
      IF pes.id IS NOT NULL THEN
        UPDATE acesso.pessoas SET erros = CASE WHEN erros >= 4 THEN 0 ELSE erros + 1 END,
          travada_ate = CASE WHEN erros >= 4 THEN now() + interval '15 minutes' END WHERE id = pes.id;
      END IF;
      RETURN jsonb_build_object('ok', false, 'motivo', 'dados');
    END IF;
    UPDATE acesso.pessoas SET erros = 0, travada_ate = NULL WHERE id = pes.id;
    nova := acesso.abrir_sessao(pes.id);
    RETURN acesso.conferir_nova(nova);

  ELSIF a IN ('convite', 'criar_senha') THEN
    SELECT c.pessoa_id INTO v FROM acesso.convites c JOIN acesso.pessoas x ON x.id = c.pessoa_id
      WHERE c.resumo = acesso.resumo(p->>'convite') AND c.usado_em IS NULL AND c.expira > now() AND x.ativa FOR UPDATE OF c;
    IF v IS NULL THEN RETURN jsonb_build_object('ok', false, 'motivo', 'convite'); END IF;
    SELECT * INTO pes FROM acesso.pessoas WHERE id = v;
    IF a = 'convite' THEN RETURN jsonb_build_object('ok', true, 'nome', pes.nome, 'email', pes.email); END IF;
    IF length(coalesce(p->>'senha','')) < 8 OR octet_length(p->>'senha') > 72 THEN RETURN jsonb_build_object('ok', false, 'motivo', 'senha'); END IF;
    UPDATE acesso.pessoas SET senha = crypt(p->>'senha', gen_salt('bf', 10)), erros = 0, travada_ate = NULL WHERE id = v;
    UPDATE acesso.convites SET usado_em = now() WHERE resumo = acesso.resumo(p->>'convite');
    DELETE FROM acesso.sessoes WHERE pessoa_id = v;
    nova := acesso.abrir_sessao(v);
    RETURN acesso.conferir_nova(nova);

  ELSIF a IN ('turma', 'cadastrar') THEN
    SELECT * INTO tu FROM acesso.turmas WHERE resumo = acesso.resumo(p->>'turma') AND aberta AND expira > now() AND usadas < vagas FOR UPDATE;
    IF tu.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'motivo', 'turma'); END IF;
    IF a = 'turma' THEN RETURN jsonb_build_object('ok', true); END IF;
    e := lower(trim(coalesce(p->>'email','')));
    IF e !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+\Z' OR length(e) > 120 THEN RETURN jsonb_build_object('ok', false, 'motivo', 'email'); END IF;
    IF length(trim(coalesce(p->>'nome',''))) NOT BETWEEN 2 AND 60 THEN RETURN jsonb_build_object('ok', false, 'motivo', 'nome'); END IF;
    IF length(coalesce(p->>'senha','')) < 8 OR octet_length(p->>'senha') > 72 THEN RETURN jsonb_build_object('ok', false, 'motivo', 'senha'); END IF;
    INSERT INTO acesso.pessoas (nome, email, cliente, senha, vagas_extra) VALUES (trim(p->>'nome'), e, tu.nome, crypt(p->>'senha', gen_salt('bf', 10)), 1)
      ON CONFLICT DO NOTHING RETURNING id INTO v;
    IF v IS NULL THEN RETURN jsonb_build_object('ok', false, 'motivo', 'existe'); END IF;
    INSERT INTO acesso.produtos (pessoa_id, produto) VALUES (v, 'escola');
    UPDATE acesso.turmas SET usadas = usadas + 1 WHERE id = tu.id;
    nova := acesso.abrir_sessao(v);
    RETURN acesso.conferir_nova(nova);

  ELSIF a = 'quem' THEN
    q := acesso.conferir(p->>'sessao');
    IF q IS NULL THEN RETURN jsonb_build_object('ok', false, 'motivo', 'sessao'); END IF;
    RETURN q || jsonb_build_object('ok', true);

  ELSIF a = 'sair' THEN
    DELETE FROM acesso.sessoes WHERE resumo = acesso.resumo(p->>'sessao');
    RETURN jsonb_build_object('ok', true);
  END IF;
  RETURN jsonb_build_object('ok', false, 'motivo', 'acao');
END $f$;

CREATE OR REPLACE FUNCTION acesso.conferir_nova(p_sessao text) RETURNS jsonb LANGUAGE sql VOLATILE AS
$f$ SELECT acesso.conferir(p_sessao) || jsonb_build_object('ok', true, 'sessao', p_sessao) $f$;

-- Porta da internet para a tela de acessos. Só quem tem o produto "gestao", que nunca é dado por aqui.
CREATE OR REPLACE FUNCTION acesso.gerir(p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $f$
DECLARE q jsonb := acesso.conferir(p->>'sessao'); a text := p->>'acao'; e text := lower(trim(coalesce(p->>'email',''))); t text; n int;
BEGIN
  IF q IS NULL THEN RETURN jsonb_build_object('ok', false, 'motivo', 'sessao'); END IF;
  IF NOT (q->'produtos') ? 'gestao' THEN RETURN jsonb_build_object('ok', false, 'motivo', 'produto'); END IF;

  IF a = 'listar' THEN
    RETURN jsonb_build_object('ok', true,
      'pessoas', coalesce((SELECT jsonb_agg(jsonb_build_object('nome', x.nome, 'email', x.email, 'origem', x.cliente, 'entrou', x.senha IS NOT NULL, 'ativa', x.ativa,
          'ultimo', x.ultimo_acesso, 'aulas', (SELECT count(*) FROM escola.progresso g WHERE g.pessoa_id = x.id),
          'gestao', EXISTS (SELECT 1 FROM acesso.produtos r WHERE r.pessoa_id = x.id AND r.produto = 'gestao'),
          'convidada_por', (SELECT nome FROM acesso.pessoas y WHERE y.id = x.convidada_por)) ORDER BY x.criada_em DESC) FROM acesso.pessoas x), '[]'::jsonb),
      'turmas', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'vagas', vagas, 'usadas', usadas, 'expira', expira,
          'aberta', aberta AND expira > now() AND usadas < vagas) ORDER BY id DESC) FROM acesso.turmas), '[]'::jsonb));

  ELSIF a = 'liberar' THEN
    IF length(e) > 120 OR length(trim(coalesce(p->>'nome',''))) NOT BETWEEN 2 AND 60 THEN RETURN jsonb_build_object('ok', false, 'motivo', 'nome'); END IF;
    IF EXISTS (SELECT 1 FROM acesso.pessoas x JOIN acesso.produtos r ON r.pessoa_id = x.id AND r.produto = 'gestao' WHERE lower(x.email) = e) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'gestao'); END IF;
    -- Convidado do ingresso duplo não ganha vaga extra ao ter o link refeito.
    n := CASE WHEN EXISTS (SELECT 1 FROM acesso.pessoas WHERE lower(email) = e AND convidada_por IS NOT NULL) THEN 0 ELSE 1 END;
    RETURN acesso.liberar(p->>'nome', e, NULL, ARRAY['escola'], n);

  ELSIF a = 'cortar' THEN
    IF e = lower(q->>'email') THEN RETURN jsonb_build_object('ok', false, 'motivo', 'gestao'); END IF;
    RETURN jsonb_build_object('ok', acesso.cortar(e) = 1);

  ELSIF a = 'turma' THEN
    IF coalesce(p->>'vagas','') !~ '^[0-9]{1,3}\Z' OR (p->>'vagas')::int NOT BETWEEN 1 AND 500 THEN RETURN jsonb_build_object('ok', false, 'motivo', 'vagas'); END IF;
    IF length(trim(coalesce(p->>'nome',''))) NOT BETWEEN 2 AND 60 THEN RETURN jsonb_build_object('ok', false, 'motivo', 'nome'); END IF;
    t := acesso.novo_token();
    INSERT INTO acesso.turmas (resumo, nome, vagas, expira) VALUES (acesso.resumo(t), trim(p->>'nome'), (p->>'vagas')::int, now() + interval '14 days');
    RETURN jsonb_build_object('ok', true, 'turma', t);

  ELSIF a = 'fechar' THEN
    UPDATE acesso.turmas SET aberta = false WHERE id::text = p->>'id';
    RETURN jsonb_build_object('ok', FOUND);
  END IF;
  RETURN jsonb_build_object('ok', false, 'motivo', 'acao');
END $f$;

-- Porta da internet para a escola: abrir, vista, convidar.
CREATE OR REPLACE FUNCTION escola.chamar(p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $f$
DECLARE
  q jsonb := acesso.conferir(p->>'sessao'); v uuid; a text := p->>'acao'; pes acesso.pessoas; par acesso.pessoas; e text; n int;
BEGIN
  IF q IS NULL THEN RETURN jsonb_build_object('ok', false, 'motivo', 'sessao'); END IF;
  IF NOT (q->'produtos') ? 'escola' THEN RETURN jsonb_build_object('ok', false, 'motivo', 'produto'); END IF;
  v := (q->>'pessoa')::uuid;

  IF a = 'abrir' THEN
    SELECT * INTO pes FROM acesso.pessoas WHERE id = v;
    RETURN jsonb_build_object('ok', true, 'nome', pes.nome, 'produtos', q->'produtos',
      'conteudo', (SELECT dados FROM escola.conteudo WHERE chave = 'escola'),
      'vistas', coalesce((SELECT jsonb_agg(aula) FROM escola.progresso WHERE pessoa_id = v), '[]'::jsonb),
      'vagas', pes.vagas_extra,
      'convidados', coalesce((SELECT jsonb_agg(jsonb_build_object('nome', nome, 'email', email, 'entrou', senha IS NOT NULL) ORDER BY criada_em)
         FROM acesso.pessoas WHERE convidada_por = v), '[]'::jsonb));

  ELSIF a = 'vista' THEN
    IF coalesce(p->>'aula','') !~ '^[a-z0-9-]{1,40}\Z' THEN RETURN jsonb_build_object('ok', false, 'motivo', 'aula'); END IF;
    IF (p->>'vista') = 'false' THEN DELETE FROM escola.progresso WHERE pessoa_id = v AND aula = p->>'aula';
    ELSE
      IF NOT EXISTS (SELECT 1 FROM escola.conteudo c, jsonb_path_query(c.dados, '$.trilhas[*].modulos[*].aulas[*].id') i
        WHERE c.chave = 'escola' AND i #>> '{}' = p->>'aula') THEN RETURN jsonb_build_object('ok', false, 'motivo', 'aula'); END IF;
      INSERT INTO escola.progresso (pessoa_id, aula) VALUES (v, p->>'aula') ON CONFLICT DO NOTHING;
    END IF;
    RETURN jsonb_build_object('ok', true);

  ELSIF a = 'convidar' THEN
    -- Ingresso duplo: a pessoa libera a segunda vaga e recebe um link para entregar.
    SELECT * INTO pes FROM acesso.pessoas WHERE id = v FOR UPDATE;
    e := lower(trim(coalesce(p->>'email','')));
    IF e !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+\Z' OR length(e) > 120 THEN RETURN jsonb_build_object('ok', false, 'motivo', 'email'); END IF;
    IF length(trim(coalesce(p->>'nome',''))) NOT BETWEEN 2 AND 60 THEN RETURN jsonb_build_object('ok', false, 'motivo', 'nome'); END IF;
    SELECT * INTO par FROM acesso.pessoas WHERE lower(email) = e;
    IF par.id IS NOT NULL THEN
      -- Só refaz o link de quem ela mesma convidou e ainda não entrou.
      IF par.convidada_por IS DISTINCT FROM v OR par.senha IS NOT NULL OR NOT par.ativa THEN RETURN jsonb_build_object('ok', false, 'motivo', 'existe'); END IF;
      RETURN jsonb_build_object('ok', true, 'convite', acesso.novo_convite(par.id));
    END IF;
    SELECT count(*) INTO n FROM acesso.pessoas WHERE convidada_por = v;
    IF n >= pes.vagas_extra THEN RETURN jsonb_build_object('ok', false, 'motivo', 'vagas'); END IF;
    INSERT INTO acesso.pessoas (nome, email, cliente, convidada_por) VALUES (trim(p->>'nome'), e, pes.cliente, v) RETURNING * INTO par;
    INSERT INTO acesso.produtos (pessoa_id, produto) VALUES (par.id, 'escola');
    RETURN jsonb_build_object('ok', true, 'convite', acesso.novo_convite(par.id));
  END IF;
  RETURN jsonb_build_object('ok', false, 'motivo', 'acao');
END $f$;
