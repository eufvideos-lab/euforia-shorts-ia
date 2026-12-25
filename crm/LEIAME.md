# CRM Euforia

Prévia navegável do CRM com assistente de atendimento. Dados fictícios; nenhuma rede ligada, nada é enviado.

- `motor/`: regras puras, sem rede e sem banco. Servem na tela, no servidor e nos testes.
  `regras` (quem pode receber mensagem), `cerebro` (instruções e conferência da IA), `agenda`, `lembretes`,
  `passagem` (Instagram para WhatsApp por código), `conteudo`, `planilha`, `conexoes` (vigia de queda e fila), `resultado`.
- `tela/`: a interface. `node crm/montar.js` junta tudo em `crm/crm.html`.
- `banco.sql`: esquema para Postgres 15+, com cada empresa isolada das outras.
- Testes: `node --test crm/teste/*.test.js`

- `servidor/`: o que roda no servidor. Ainda não foi ligado a nenhuma rede de verdade.
  `conexoes` (vigia: confere, renova, religa, avisa), `fila` (publica e responde sem perder nem repetir),
  `avisos` (o que chega das redes), `conversas` (guarda, espera a pessoa terminar, responde, marca reunião, passa para a equipe),
  `ia` (escreve a resposta; o motor confere antes de sair), `redes/` (Instagram oficial, WhatsApp comum e oficial),
  `cofre` (tokens cifrados) e `index` (portas `/avisos/meta`, `/avisos/whatsapp` e `/saude`).
- Testes do servidor, com um Postgres só para teste: `CRM_TESTE_BANCO=postgres://… npm test` dentro de `servidor/`.

Ambiente do servidor: `CRM_BANCO` (usuário com o papel `crm_app`), `CRM_CHAVE` (32 bytes em base64), `META_SENHA_AVISOS`,
`META_SEGREDO_INSTAGRAM`, `META_SEGREDO_WHATSAPP`, `EVOLUTION_URL`, `WHATSAPP_SENHA_AVISOS`
(a Evolution manda no cabeçalho `x-crm-senha`), `ANTHROPIC_API_KEY`, `CRM_MODELO` (padrão Sonnet 5.6), `PORT`. Nenhum valor entra no repositório.

Decidido em 25/12/2026: o WhatsApp começa pela ligação comum (não oficial), sempre com um número novo só para o atendimento.
A oficial é opção, com o custo dentro do valor do produto. A entrada do cliente é única (esquema `acesso`, feito com a escola).

Falta: ligar as telas ao banco, a entrada do cliente, os lembretes no servidor e o envio dos avisos de queda.
