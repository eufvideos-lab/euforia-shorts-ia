# Euforia Cronos (antes "Navegador Euforia"; 0.2.0, 24/12/2026)

Nome e logo dados pelo Henrique em 24/12: Euforia Cronos, logo na família da Euforia Play (mesmas 3 barras; a do
meio vira o ponteiro de um mostrador). Logo em `ui/cronos.svg`, ícone em `build/`. A 0.2.0 instala em
`%LOCALAPPDATA%\EuforiaCronos`, tira a 0.1.0 do PC e leva os logins/aceite da pasta antiga.


Navegador de trabalho da Euforia, pedido do Henrique: um navegador só para o trabalho, com a cara da marca, que fica
logado até alguém sair, mostra avisos grandes da diretoria na tela e registra o uso (só dentro dele).

- **Abas e atalhos**: Painel (grupoeuforia.com.br/equipe), YouTube Studio, TikTok Studio, Instagram, LinkedIn, Drive,
  Notion, WhatsApp. Página de início com saudação e as mensagens não lidas. Ctrl+T, Ctrl+W, Ctrl+L, F5.
- **Logins guardados** na sessão própria (`persist:euforia`), separada do Chrome pessoal. Botão "abrir no Chrome" na
  barra, para site que recusar login em navegador embutido (o Google às vezes recusa).
- **Avisos da diretoria**: arquivo `.json` em `EUFORIA MEDIA\00 - SHORTS IA (MÁQUINA)\CRONOS\avisos\` (formato em
  `ponte.js`). Aviso não lido abre grande na frente de tudo, com som, até a pessoa clicar em "Entendi"; a leitura vai
  para `CRONOS\lidos\`. Caixa "Mensagens" guarda o histórico.
- **Registro de uso**, avisado por escrito na primeira abertura (a pessoa digita o nome e aceita): sites (sem
  parâmetros), horário, minutos em uso/parado, leitura de avisos → `CRONOS\atividade\<pessoa>\<dia>.jsonl` e batida
  em `CRONOS\pcs\<pessoa>.json`. Nunca grava o que se digita, senhas, conteúdo das páginas nem nada fora dele.
  Antes de instalar nos PCs da equipe: aviso por escrito e conferir com o advogado.
- Abre com o Windows. Fontes Archivo e Inter embutidas; logo oficial do painel.

Gerar o pacote de Windows (sem electron-builder): baixar `electron-v33.2.1-win32-x64.zip`, renomear `electron.exe`
para `Euforia Cronos.exe`, apagar `resources/default_app.asar`, copiar estes arquivos para `resources/app/`,
passar a marca com `node ../robo/ferramentas/marca-exe.js <exe> <saida> build/icon.ico 0.2.0 "Euforia Cronos"`,
zipar com `instalar.ps1` (como INSTALAR-CRONOS.ps1) e um INSTALAR.bat.

Falta: aba do painel para a diretoria escrever o aviso e ver quem leu e o uso de cada um; robô das redes dentro dele.
