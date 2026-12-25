# CRM Euforia

Prévia navegável do CRM com assistente de atendimento. Dados fictícios; nenhuma rede ligada, nada é enviado.

- `motor/`: regras puras, sem rede e sem banco. Servem na tela, no servidor e nos testes.
  `regras` (quem pode receber mensagem), `cerebro` (instruções e conferência da IA), `agenda`, `lembretes`,
  `passagem` (Instagram para WhatsApp por código), `conteudo`, `planilha`, `conexoes` (vigia de queda e fila), `resultado`.
- `tela/`: a interface. `node crm/montar.js` junta tudo em `crm/crm.html`.
- `banco.sql`: esquema para Postgres 15+, com cada empresa isolada das outras.
- Testes: `node --test crm/teste/*.test.js`

Falta: servidor (fila, conferência real das conexões), login real das redes, envio e publicação.
