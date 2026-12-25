\set QUIET on
SET client_min_messages = notice;
DO $t$
DECLARE r jsonb; s text; c text; s2 text; i int;
BEGIN
  INSERT INTO escola.conteudo VALUES ('escola', '{"trilhas":[{"modulos":[{"aulas":[{"id":"m1-a1"}]}]}]}');
  r := acesso.liberar('Ana', ' Ana@Teste.com ', 'Cliente X', ARRAY['escola'], 1); c := r->>'convite'; ASSERT (r->>'ok')::bool;
  ASSERT acesso.chamar(jsonb_build_object('acao','entrar','email','ana@teste.com','senha','')) ->> 'motivo' = 'dados', 'sem senha criada não entra';
  ASSERT acesso.chamar(jsonb_build_object('acao','convite','convite',c)) ->> 'nome' = 'Ana';
  ASSERT acesso.chamar(jsonb_build_object('acao','convite','convite','x')) ->> 'motivo' = 'convite';
  ASSERT acesso.chamar(jsonb_build_object('acao','criar_senha','convite',c,'senha','curta')) ->> 'motivo' = 'senha';
  r := acesso.chamar(jsonb_build_object('acao','criar_senha','convite',c,'senha','boa-senha-1')); s := r->>'sessao'; ASSERT length(s) = 64;
  ASSERT acesso.chamar(jsonb_build_object('acao','criar_senha','convite',c,'senha','outra-senha')) ->> 'motivo' = 'convite', 'convite só vale uma vez';
  ASSERT NOT EXISTS (SELECT 1 FROM acesso.pessoas WHERE senha LIKE '%boa-senha%') AND NOT EXISTS (SELECT 1 FROM acesso.sessoes WHERE resumo = s);
  r := escola.chamar(jsonb_build_object('acao','abrir','sessao',s)); ASSERT r->'conteudo' IS NOT NULL AND (r->>'vagas')::int = 1;
  ASSERT escola.chamar(jsonb_build_object('acao','abrir','sessao','nada')) ->> 'motivo' = 'sessao';
  ASSERT escola.chamar(jsonb_build_object('acao','abrir')) ->> 'motivo' = 'sessao';
  ASSERT (escola.chamar(jsonb_build_object('acao','vista','sessao',s,'aula','m1-a1')) ->> 'ok')::bool;
  ASSERT escola.chamar(jsonb_build_object('acao','vista','sessao',s,'aula','inventada')) ->> 'motivo' = 'aula';
  ASSERT escola.chamar(jsonb_build_object('acao','abrir','sessao',s)) -> 'vistas' = '["m1-a1"]';
  PERFORM escola.chamar(jsonb_build_object('acao','vista','sessao',s,'aula','m1-a1','vista',false));
  ASSERT escola.chamar(jsonb_build_object('acao','abrir','sessao',s)) -> 'vistas' = '[]';
  -- ingresso duplo
  r := escola.chamar(jsonb_build_object('acao','convidar','sessao',s,'nome','Beto','email','beto@teste.com')); c := r->>'convite'; ASSERT c IS NOT NULL;
  ASSERT escola.chamar(jsonb_build_object('acao','convidar','sessao',s,'nome','Caio','email','caio@teste.com')) ->> 'motivo' = 'vagas';
  r := escola.chamar(jsonb_build_object('acao','convidar','sessao',s,'nome','Beto','email','beto@teste.com')); ASSERT r->>'convite' <> c, 'refaz o link';
  s2 := acesso.chamar(jsonb_build_object('acao','criar_senha','convite',r->>'convite','senha','senha-beto-1')) ->> 'sessao';
  ASSERT escola.chamar(jsonb_build_object('acao','convidar','sessao',s,'nome','Beto','email','beto@teste.com')) ->> 'motivo' = 'existe', 'não toma conta de quem já entrou';
  ASSERT escola.chamar(jsonb_build_object('acao','convidar','sessao',s2,'nome','Ana','email','ana@teste.com')) ->> 'motivo' = 'existe';
  ASSERT escola.chamar(jsonb_build_object('acao','convidar','sessao',s2,'nome','Davi','email','davi@teste.com')) ->> 'motivo' = 'vagas';
  -- produto: quem só tem CRM não abre a escola
  r := acesso.liberar('Edu','edu@teste.com',NULL,ARRAY['crm']); r := acesso.chamar(jsonb_build_object('acao','criar_senha','convite',r->>'convite','senha','senha-edu-1'));
  ASSERT r->'produtos' = '["crm"]'; ASSERT escola.chamar(jsonb_build_object('acao','abrir','sessao',r->>'sessao')) ->> 'motivo' = 'produto';
  -- trava de 5 erros, com a senha certa também barrada
  FOR i IN 1..5 LOOP ASSERT acesso.chamar('{"acao":"entrar","email":"ana@teste.com","senha":"errada"}') ->> 'motivo' = 'dados'; END LOOP;
  ASSERT acesso.chamar('{"acao":"entrar","email":"ana@teste.com","senha":"boa-senha-1"}') ->> 'motivo' = 'travado';
  UPDATE acesso.pessoas SET travada_ate = now() - interval '1 second' WHERE email = 'ana@teste.com';
  ASSERT (acesso.chamar('{"acao":"entrar","email":" ANA@teste.com","senha":"boa-senha-1"}') ->> 'ok')::bool;
  ASSERT acesso.chamar('{"acao":"entrar","email":"ninguem@teste.com","senha":"x"}') ->> 'motivo' = 'dados';
  -- sair e corte valem na hora
  PERFORM acesso.chamar(jsonb_build_object('acao','sair','sessao',s)); ASSERT acesso.conferir(s) IS NULL;
  ASSERT acesso.cortar('beto@teste.com') = 1; ASSERT acesso.conferir(s2) IS NULL;
  ASSERT acesso.chamar('{"acao":"entrar","email":"beto@teste.com","senha":"senha-beto-1"}') ->> 'motivo' = 'dados';
  -- tela de acessos: só gestao; não mexe em outra gestao nem dá esse poder
  ASSERT acesso.gerir(jsonb_build_object('acao','listar','sessao',r->>'sessao')) ->> 'motivo' = 'produto';
  ASSERT acesso.gerir('{"acao":"listar"}') ->> 'motivo' = 'sessao';
  r := acesso.liberar('Dona','dona@teste.com',NULL,ARRAY['escola','gestao']); s := acesso.chamar(jsonb_build_object('acao','criar_senha','convite',r->>'convite','senha','senha-dona-1')) ->> 'sessao';
  r := acesso.gerir(jsonb_build_object('acao','liberar','sessao',s,'nome','Gil','email','gil@teste.com')); ASSERT length(r->>'convite') = 64;
  ASSERT (SELECT array_agg(produto) FROM acesso.produtos x JOIN acesso.pessoas y ON y.id = x.pessoa_id WHERE y.email = 'gil@teste.com') = ARRAY['escola'];
  ASSERT acesso.gerir(jsonb_build_object('acao','liberar','sessao',s,'nome','Dona','email','dona@teste.com')) ->> 'motivo' = 'gestao';
  ASSERT acesso.gerir(jsonb_build_object('acao','cortar','sessao',s,'email','dona@teste.com')) ->> 'motivo' = 'gestao';
  ASSERT (acesso.gerir(jsonb_build_object('acao','cortar','sessao',s,'email','gil@teste.com')) ->> 'ok')::bool;
  -- turma: vagas, e-mail repetido, fechar
  ASSERT acesso.gerir(jsonb_build_object('acao','turma','sessao',s,'nome','Black','vagas','0')) ->> 'motivo' = 'vagas';
  c := acesso.gerir(jsonb_build_object('acao','turma','sessao',s,'nome','Black','vagas','1')) ->> 'turma';
  ASSERT acesso.chamar(jsonb_build_object('acao','cadastrar','turma',c,'nome','Gil','email','GIL@teste.com','senha','senha-gil-1')) ->> 'motivo' = 'existe', 'cortado não volta pela turma';
  r := acesso.chamar(jsonb_build_object('acao','cadastrar','turma',c,'nome','Hugo','email','hugo@teste.com','senha','senha-hugo-1')); ASSERT r->'produtos' = '["escola"]';
  ASSERT acesso.chamar(jsonb_build_object('acao','turma','turma',c)) ->> 'motivo' = 'turma', 'vagas esgotadas';
  c := acesso.gerir(jsonb_build_object('acao','turma','sessao',s,'nome','Black','vagas','5')) ->> 'turma'; ASSERT (acesso.chamar(jsonb_build_object('acao','turma','turma',c)) ->> 'ok')::bool;
  PERFORM acesso.gerir(jsonb_build_object('acao','fechar','sessao',s,'id',(SELECT max(id) FROM acesso.turmas)));
  ASSERT acesso.chamar(jsonb_build_object('acao','turma','turma',c)) ->> 'motivo' = 'turma', 'turma fechada';
  RAISE NOTICE 'BANCO OK';
END $t$;
