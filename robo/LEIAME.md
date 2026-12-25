# Euforia Robô (YouTube, TikTok, Instagram e LinkedIn)

Pedido do Henrique (08/12/2026): a postagem e a limpeza dos canais saem da equipe e vão para um robô que roda no PC
(por enquanto o do Henrique; depois um PC dedicado). A equipe só revisa.

## Como funciona
- **Chrome de verdade, perfil só do robô** (`%LOCALAPPDATA%\EuforiaRobo\chrome-perfil`). Não mistura com o Chrome do dia a dia.
- **Sem senha guardada.** O Henrique clica em "Logar conta": abre o Studio numa janela do MESMO Chrome do robô. Ele entra
  com a conta e pronto: com o Studio aberto por 1 min o robô volta sozinho (pode fechar a janela no X ou deixar).
  Se o Google deslogar, o robô pausa, mostra "a conta saiu" e testa de novo a cada 15 min; voltou, religa sozinho.
- **Fila pela pasta do Drive** `EUFORIA MEDIA\00 - SHORTS IA (MÁQUINA)\ROBO`: quem pede grava um `.json` em `fila/`;
  o robô pega um por vez, move para `fazendo/`, executa e grava o resultado em `feito/` (com link do vídeo ou o erro e
  o passo em que parou). Prints de cada envio em `prints/`. Log em `robo.log`. Sem webhook, sem credencial.
- Abre com o Windows; fechar a janela só minimiza.

## 0.5.7 (25/12/2026)
- Telas `/videos` (envio, conteúdo, shorts) não esperam o carregamento completo: seguem quando a navegação começa (até 45 s para o resto). Caso Dr. Gustavo 18h: "campo de arquivo não encontrado".
- Envio: 3ª tentativa abre pelo botão Criar › Enviar vídeos.

## 0.5.6 (25/12/2026)
- `ROBO\canais.json`: relê e junta antes de gravar (entrada escrita à mão com o robô aberto não some) e nunca apaga entrada.
- Depois da troca de canal, confere painel, `/videos/short` (caminho do script do PC) e `/videos/upload`, com e sem authuser, e escreve no log o que abriu em cada um.
- Varredura de acesso: canal sem acesso sai com print, endereço e começo do texto da tela.

## 0.5.5 (25/12/2026)
- Para saber se entrou no canal, confere o painel e, se ele negar, a tela Conteúdo (cargo limitado pode ver Conteúdo sem ver o painel).
- Passada pela troca (varredura e 2ª tentativa) não repete o caminho direto; durante a troca, "sem permissão" ganha só 1 clique.

## 0.5.4 (25/12/2026)
- Toda leitura da página tem 60 s (antes podia ficar 20 min com o Chrome travado): vira TRAVOU, o robô renova o Chrome e tenta 1 vez mais.
- Varredura de acesso (canais): ao sondar contas, "sem permissão" numa conta que não é a lembrada não gasta clique; 1 canal estourado na passada direta não para a varredura (2 seguidos param); a passada pela troca tem 6 min por canal.

## 0.5.3 (25/12/2026)
- Só conta como "dentro do canal" quando o nome do canal aparece no Studio sem o aviso de "sem permissão" (o aviso chegava segundos depois e o robô achava que tinha entrado).
- Depois da troca de canal de outra conta, se o Studio com `?authuser` volta para outro canal, abre sem authuser (caso Junior Campos/KIAI na conta 4 e Regina).
- Questionário "Adequação para publicidade" (passo CONTENT_RATINGS nos shorts): para com MONETIZACAO e o ID do rascunho.

## 0.5.2 (25/12/2026)
- Pedido com o mesmo id de um que falhou é aceito de novo (a falha fica em `feito\<id>.falha-<data>.json`); repetido de um que deu certo é descartado com motivo escrito.
- Canal que já abriu pela troca de canal vai direto para a troca; sondar contas faz 1 tentativa de "sem permissão" (não 2). Link direto negado com o painel liberado: abre a tela pelo menu do Studio.
- Abrir página tem teto de 4 min (`TRAVOU`): o robô renova o Chrome e tenta a tarefa mais uma vez, se nada subiu.

## 0.5.1 (25/12/2026)
- Envio passa passo a passo até a Visibilidade (canal com Monetização tem 5 passos). Se o Studio pede a escolha de monetização, o robô põe **Desativada** (dá para ligar depois) e avisa. Nunca responde à autoclassificação de anúncios: para com erro `MONETIZACAO` e deixa o rascunho.
- Campo opcional `playlist` (nome de uma playlist que já existe no canal) no `publicar`. Não achou: sobe igual e vira aviso.
- Erro de envio diz qual rascunho ficou no canal (`rascunho no canal: <ID>`).
- Página do Studio que demora mais de 90 s não derruba a tarefa (segue se já abriu, senão tenta de novo). Canal aberto por outra conta (ex.: Dr. Gustavo, conta 2) tenta essa conta primeiro.
- `js()` tenta de novo em "Execution context was destroyed".

## Robustez (0.5.0, 22/12/2026)
- **Um Chrome só, sempre com a porta de controle.** Antes o login abria um Chrome sem porta que, fechado no X, ficava
  escondido e prendia o perfil: o robô não abria o dele e era preciso fechar tudo. Agora o login usa o mesmo Chrome.
- **Chrome preso de versão antiga:** o robô pede para ele fechar (sem forçar); só força se o último login tiver mais de
  3 min (o Chrome grava os cookies a cada ~30 s). Matar o Chrome logo depois do login derrubou as 5 contas em 22/12.
- "Continuar em segundo plano" desligado no perfil do robô (Local State), então fechar no X fecha de verdade.
- **Tempo máximo por tarefa** (publicar 75 min, canal 30, convites 20, conferir/ocultar 10, varredura 10 + 5 por canal).
  Estourou: vira erro `TEMPO` com o passo em que parou, a aba fecha e a fila segue. Canal que passa de 4 min na varredura
  encerra a varredura com `PRESO`. Depois de `TEMPO`/`PRESO` o robô testa o login na hora.
- Conexão de controle reaproveitada entre tarefas (antes abria uma nova a cada pedido, sem fechar).
- **`ROBO\estado.json`** a cada minuto: versão, ligado, login (ok/caiu/esperando), tarefa atual e há quantos minutos,
  último ok, último erro, batida. Quem vigia (linha da diretoria, n8n) vê se o robô está vivo sem abrir o app.
- Limpeza diária: prints com mais de 15 dias e `robo.log` acima de 5 MB (vira `robo.log.1`).
- "Fechar de vez" espera a tarefa atual (até 2 min) e fecha o Chrome pelo próprio Chrome. Erro solto vai para o log.
- `ROBO_LOGIN_SEM_PORTA=1` volta ao login antigo, se o Google recusar o login com a porta aberta.
- Teste: `node teste-robusto.js` (Chrome preso, tarefa travada, conexão única, login caído e volta, estado, fechar).

## Pedidos (`fila/<id>.json`)
```json
{"tipo":"conferir","canal":"UCxxxxxxxxxxxxxxxxxxxxxx","cliente":"Nome"}
{"tipo":"publicar","canal":"UC…","cliente":"Nome","video":"G:\\Drives compartilhados\\…\\video.mp4",
 "thumb":"G:\\…\\thumb.png","titulo":"TÍTULO EM CAIXA ALTA","descricao":"…","tags":["…"],
 "visibilidade":"privado|nao_listado|publico|agendar","quando":"2026-12-10T18:00:00-03:00"}
{"tipo":"ocultar","canal":"UC…","videoId":"xxxxxxxxxxx"}
```
- `ocultar` = limpeza segura: deixa o vídeo **privado**, nunca apaga.
- `agendar`: se a tela de data não aceitar, o vídeo fica **privado** e o resultado avisa "agendar à mão".
- Caminhos de arquivo são do PC (Drive para computador).

## Teste
`npm install && node teste.js` roda o robô inteiro contra um Studio falso (`teste/studio-falso.js`), sem tocar no YouTube.
Variáveis de teste: `ROBO_PASTA`, `ROBO_PERFIL`, `ROBO_CHROME`, `ROBO_STUDIO`, `ROBO_HEADLESS`.

## Gerar o pacote de Windows
```
npm install
npx electron-builder --win zip --x64 --publish never -c.win.signAndEditExecutable=false
```
Sai `dist/Euforia Robô-<versão>-win.zip`: descompactar e abrir `Euforia Robô.exe`.

Como o pacote sai com `signAndEditExecutable=false`, o `.exe` fica com o nome "Electron" e o ícone de átomo.
Depois de gerar, passe a marca no `.exe` (nome "Euforia Robô" e ícone Euforia Play de `build/icon.ico`):
```
node ferramentas/marca-exe.js "dist/win-unpacked/Euforia Robô.exe" "Euforia Robô.exe" build/icon.ico <versão>
```

## Ícone e nome no PC (22/12/2026)
O app instalado em `%LOCALAPPDATA%\EuforiaRobo\app` usa o `.exe` da 0.1.2, que ainda mostra "Electron" e o átomo.
Para trocar sem parar o robô: gerar o `.exe` novo com `marca-exe.js` a partir do que está lá, renomear o
`Euforia Robô.exe` em uso para `Euforia Robô.exe.bak-electron` (o Windows deixa renomear com o app aberto) e
pôr o novo no lugar. Vale na próxima vez que o robô abrir. Se o atalho seguir com o átomo, rodar `ie4uinit.exe -show`.
Nunca finalizar à força o Chrome do robô para isso.

## Redes dos clientes: TikTok, Instagram e LinkedIn (0.6.0, 23/12/2026)
Ideia do Henrique: "o nosso próprio navegador, que fica logado até deslogar", sem depender de plataforma paga.

**Navegador Euforia** (`navegador.js`): o Chrome de verdade do PC, com **um perfil só para cada conta de cada rede**
(`%LOCALAPPDATA%\EuforiaRobo\redes\<rede>\<conta>`), cada um com a sua porta de controle (9340 a 9399).
- A pessoa loga **uma vez** na janela da conta (cliente lê o QR do TikTok ou digita a senha DELE). O robô nunca vê nem
  guarda senha. O perfil guarda o login e reabre já logado; o robô abre a conta só na hora da tarefa e fecha depois.
- Mesmas regras da 0.5.0: Chrome de conta sempre com porta (inclusive no login), **nunca finaliza à força** (fecha pelo
  próprio Chrome, que grava os cookies), "segundo plano" desligado em cada perfil. Janela aberta fora do robô prendendo
  o perfil: pede para fechar com calma; se não fechar, a tarefa volta com `PERFIL_OCUPADO`.
- Depois do login, o robô vê sozinho que saiu da tela de login, confere QUEM entrou, espera 1 min e fecha a janela.
  Conta diferente da pedida = `conta_errada` (nunca posta no perfil errado).
- Conta que caiu só marca a conta (`caiu`); **não pausa o YouTube**.
- `ROBO\redes-contas.json`: rede, conta, situação (logado, caiu, esperando_login, conta_errada, nunca_logou), último
  post. Sem porta, perfil nem nada sigiloso. Também vai no `estado.json` e na janela do robô ("Redes dos clientes").

**Por que no PC e não num servidor na nuvem:** as redes e o Google desconfiam de login vindo de IP de servidor
(datacenter) e pedem verificação ou bloqueiam a conta; para a nuvem funcionar seria preciso pagar proxy residencial,
que é depender de fornecedor. No PC a internet é de casa, igual a uma pessoa. O mesmo código roda num PC dedicado.

### Pedidos
`<rede>` = `tiktok`, `instagram` ou `linkedin`.
```json
{"tipo":"<rede>_logar","conta":"@usuario"}
{"tipo":"<rede>_conferir","conta":"@usuario"}
{"tipo":"tiktok_publicar","conta":"@usuario","cliente":"Nome","video":"@drive:EUFORIA MEDIA/...mp4","legenda":"texto #tag",
 "visibilidade":"publico|amigos|privado","quando":"2026-12-26T18:00:00-03:00","comentarios":true,"dueto":false,"costura":false}
{"tipo":"instagram_publicar","conta":"@usuario","video":"@drive:...mp4","legenda":"..."}              reels
{"tipo":"instagram_publicar","conta":"@usuario","midias":["@drive:...1.png","@drive:...2.png"],"legenda":"..."}  carrossel (até 10)
{"tipo":"linkedin_publicar","conta":"@maria-silva","legenda":"texto","midias":["@drive:...png"]}       texto, fotos ou 1 vídeo
```
- Hora: sem `quando` = agora. **TikTok** agenda sozinho de 16 min a 10 dias (o PC pode desligar). **Instagram e LinkedIn**
  (o site não agenda) ou `"segurar":true`: o pedido espera na fila e o robô publica na hora (PC ligado).
- `simular:true` faz tudo e para antes de Publicar/Compartilhar.
- Limite por conta por dia (TikTok 6, Instagram 5, LinkedIn 3); passou, o pedido espera e sai depois. `forcar:true` ignora.
- Tempo máximo: 30 min por post, 5 min para conferir/logar.
- LinkedIn: `conta` é o fim do endereço `linkedin.com/in/<conta>`. Página de empresa ainda não.
- Instagram: é o plano B da API oficial da Meta (fluxos n8n de 06/11 parados na análise do app).

Teste: `node teste-redes.js` (TikTok, Instagram e LinkedIn falsos em `teste/redes-falso.js`): login pela janela, login
que continua depois de fechar e reabrir, conta errada, conta caída sem pausar o YouTube, publicar/agendar/simular no
TikTok, reels e carrossel no Instagram, post com foto no LinkedIn, limite do dia, nenhum Chrome sobrando.

## Falta
- **Redes:** 1º teste real assistido em contas de teste (TikTok, Instagram, LinkedIn) para acertar os seletores de verdade;
  decidir quais clientes entram e logar as contas deles (na call ou por QR); ligar a grade/n8n aos pedidos `<rede>_publicar`.
- Primeiro teste real assistido (conferir 1 canal, publicar 1 vídeo privado) para acertar seletores do Studio de verdade.
- Ligar a fila à grade (n8n grava o pedido quando o card fica "Aprovado" com vídeo, thumb e SEO prontos).
- Limpeza completa de canal (playlists, banner, descrição) e PC dedicado.

## Cópia "só redes" para testar sem parar o YouTube (24/12/2026)
`ferramentas/instalar-redes.ps1` copia o app instalado (`%LOCALAPPDATA%\EuforiaRobo\app`) para
`%LOCALAPPDATA%\EuforiaRoboRedes\app`, troca o código pelo da 0.6.0, põe `so-redes.txt` e cria o atalho
"Euforia Robô Redes". Com `so-redes.txt` o app: só aceita pedidos de TikTok/Instagram/LinkedIn, usa fila local
(`Documentos\Euforia Robo Redes`), dados próprios (outro single-instance), não abre com o Windows, não abre o Chrome do
YouTube nem lê convites. Não fecha nem altera o robô do YouTube. Pacote pronto: `Euforia-Robo-Redes-0.6.0.zip` (INSTALAR.bat).

## Redes: teste quase real (24/12/2026)

`node teste-quase-real.js [repetições]` roda o robô contra TikTok, Instagram e LinkedIn falsos que copiam o que
atrapalha nas telas de verdade (`teste/redes-realista.js`): aviso de cookies por cima do botão, "ativar verificações de
conteúdo", dica de novidade, notificações, upload lento, legenda já com o nome do arquivo, sugestão de hashtag que troca
o texto no Enter, Esc que descarta o post, botão de mídia que abre a janela de arquivo do Windows, "Algo deu errado" ao
carregar, sessão que cai no meio, internet que some depois do Publicar e janela fechada no meio.

O que mudou no robô por causa dele:
- fecha sozinho os avisos que ficam por cima (cookies, notificações, novidades, "descartar publicação?" → Cancelar);
- nunca aperta Esc (no Instagram e no LinkedIn o Esc pergunta se quer descartar); a sugestão de hashtag fecha com espaço;
- confere a legenda inteira depois de escrever e escreve de novo uma vez se mudou;
- arquivo pela janela do Windows (LinkedIn) é entregue pelo próprio robô, a janela nunca abre na tela;
- página com erro ao carregar: recarrega até 2 vezes;
- sessão que cai no meio ou janela fechada no X: para na hora com erro claro (antes podia esperar 15 min);
- **não posta duas vezes**: o mesmo post (rede, conta, texto e arquivos) em 48 h é recusado (`DUPLICADO`), também
  quando o clique em Publicar aconteceu e a confirmação não veio; `"forcar": true` repete de propósito;
- login: o Chrome pode reabrir abas velhas paradas no login; agora basta uma aba fora do login para conferir quem entrou.

Falta: teste com uma conta de verdade de cada rede (seletores reais), com o Henrique logando no PC.
