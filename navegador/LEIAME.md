# Euforia Cronos (antes "Navegador Euforia"; 0.5.0, 24/12/2026)

Nome e logo dados pelo Henrique em 24/12: Euforia Cronos, logo na família da Euforia Play (mesmas 3 barras; a do
meio vira o ponteiro de um mostrador). Logo em `ui/cronos.svg`, ícone em `build/`. A 0.2.0 instala em
`%LOCALAPPDATA%\EuforiaCronos`, tira a 0.1.0 do PC e leva os logins/aceite da pasta antiga.


Navegador de trabalho da Euforia, pedido do Henrique: um navegador só para o trabalho, com a cara da marca, que fica
logado até alguém sair, mostra avisos grandes da diretoria na tela e registra o uso (só dentro dele).

- **Abas e atalhos**: Painel (grupoeuforia.com.br/equipe), YouTube Studio, TikTok Studio, Instagram, LinkedIn, Drive,
  Notion, WhatsApp e Erros e acertos. O atalho vai para a aba que já está aberta. Volta com as abas da última vez; aba
  parada há 1 h sai da memória (menos as de envio, conversa, com som ou onde a pessoa digitou).
- **Contas** (`contas.js`): cada conta (Google, TikTok, Instagram, LinkedIn) tem sessão própria neste PC; login na página do
  próprio site, o Cronos não vê nem guarda senha. Canal aberto no Studio por uma conta entra na lista dela; se o Studio cair em
  outro canal, a barra avisa.
- **Mensagem no canto** (`pop.js`): notificação de Discord, WhatsApp e outros sites do trabalho vira pop-up do Cronos; clicar abre
  a conversa. Precisa da aba do site aberta e das notificações ligadas no próprio site. O texto não é gravado.
- **De navegador**: botão direito, buscar na página (Ctrl+F), zoom, reabrir aba (Ctrl+Shift+T), arrastar abas, imprimir,
  downloads sem passar por cima de arquivo igual, pergunta antes de fechar página com envio, tela de erro própria.
- **Logins guardados** na sessão própria (`persist:euforia`), separada do Chrome pessoal. Botão "abrir no Chrome" na
  barra, para site que recusar login em navegador embutido (o Google às vezes recusa).
- **Avisos da diretoria**: arquivo `.json` em `EUFORIA MEDIA\00 - SHORTS IA (MÁQUINA)\CRONOS\avisos\` (formato em
  `ponte.js`). Aviso não lido abre grande na frente de tudo, com som, até a pessoa clicar em "Entendi"; a leitura vai
  para `CRONOS\lidos\`. Caixa "Mensagens" guarda o histórico.
- **Registro de uso**, avisado por escrito na primeira abertura (a pessoa digita o nome e aceita): sites (sem
  parâmetros), horário, minutos em uso/parado, leitura de avisos → `CRONOS\atividade\<pessoa>\<dia>--<pc>.jsonl` e batida
  em `CRONOS\pcs\<pessoa>--<pc>.json`. Com o Drive fechado, guarda no PC e sobe quando ele abrir. Nunca grava o que se digita, senhas, conteúdo das páginas nem nada fora dele.
  Antes de instalar nos PCs da equipe: aviso por escrito e conferir com o advogado.
- Abre com o Windows. Fontes Archivo e Inter embutidas; logo oficial do painel.

**Atualização sozinha** (pedido do Henrique, 24/12): o Cronos olha `navegador/publicado/cronos.json` na main deste repositório ao
abrir e a cada 2 h, baixa, confere o SHA256 e oferece "Atualizar o Cronos"; se ninguém clicar, troca na próxima abertura ou com o
PC parado há 1 h (nunca com envio, download, áudio ou texto digitado). Versão que não abre é descartada e volta a anterior
(`arranque.js`). Para soltar uma melhoria: subir a versão no `package.json`, rodar os testes, `node publicar.js "o que mudou"` e
juntar na main. Troca do motor (Electron) ainda pede o instalador novo. Se o repositório virar privado, as atualizações param.

Gerar o pacote de Windows (sem electron-builder): baixar o `electron-v<versão do package.json>-win32-x64.zip` do GitHub do
Electron, conferir o SHA256 e rodar `node empacotar.js <zip> <pasta>` (precisa de `npm i` aqui e em `../robo`). Depois é só zipar.

Testar: `node teste.js` e `node teste-atualizar.js` (no Linux sem tela, `xvfb-run -a node teste.js`): abre o Cronos de verdade contra um site falso.

Falta: aba do painel para a diretoria escrever o aviso e ver quem leu e o uso de cada um; robô das redes dentro dele.
