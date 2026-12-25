# Sala da Diretoria

Tela ao vivo só da diretoria: TV (uma tela, sem rolagem), Mesa (computador) e celular (abas).

- `sala.tpl.html` + `partes/` → `python3 montar_pagina.py` → `paginas/sala-diretoria-h4v9tq.html`. A página não carrega dado nenhum: pede link do painel e PIN, e só papel de diretor entra.
- `fluxos/sala.sql` e `fluxos/sala-montar.js`: nós "Ler tudo" e "Montar a sala" do fluxo "Diretoria | Sala ao vivo (V1)". `node fluxos/sala-ao-vivo.build.js` gera o código do fluxo.
- Leitura de clima e previsão: fluxo "Diretoria | Clima e previsão dos clientes (V2)", sem API paga. Uma tarefa agendada do projeto pede os textos de quem escreveu desde a última leitura, lê e devolve as leituras; o fluxo confere e grava em `clima_clientes`. Instruções da tarefa em `leitura-clima.md` (a tarefa guarda uma cópia: ao mudar aqui, atualizar lá).
- "Resolvi", "Lembrar amanhã" e "Feito por hoje" gravam em `sala_marcas`. Só organizam a tela: não avisam ninguém nem mudam card. O que foi marcado como resolvido entra na próxima leitura para não voltar.
- Meta do mês: `META` em `sala-montar.js`.
