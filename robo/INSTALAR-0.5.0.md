# Instalar o Euforia Robô 0.5.0 no PC (24/12/2026)

Pasta do app: %LOCALAPPDATA%\EuforiaRobo\app\resources\app (onde estão robo.js, studio.js, chrome.js...).
Arquivos novos: Drive ROBO-APP\v0.5.0 (G:\Drives compartilhados\EUFORIA MEDIA\00 - SHORTS IA (MÁQUINA)\ROBO-APP\v0.5.0).

## NÃO usar
- Botão "Fechar de vez" do robô atual: ele MATA o Chrome do robô (perde cookies).
- "Logar conta" do robô atual: abre um 2º Chrome sem controle que trava o perfil.
- Gerenciador de Tarefas / taskkill /F no chrome.exe do robô, e qualquer taskkill com /T.

## A. Fechar a versão atual sem derrubar as contas
1. PC: pausar todo uso do Chrome do robô e conferir que ROBO\fazendo está vazio.
2. PC: fechar o Chrome do robô pelo próprio Chrome (grava cookies e sai). PowerShell, porta 9333 do robô:
   ```
   $v = Invoke-RestMethod http://127.0.0.1:9333/json/version
   $ws = New-Object System.Net.WebSockets.ClientWebSocket
   $ws.ConnectAsync([Uri]$v.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait()
   $msg = [Text.Encoding]::UTF8.GetBytes('{"id":1,"method":"Browser.close"}')
   $ws.SendAsync([ArraySegment[byte]]$msg, 'Text', $true, [Threading.CancellationToken]::None).Wait()
   ```
   Esperar até 60 s e conferir que nenhum chrome.exe com "EuforiaRobo\chrome-perfil" na linha de comando ficou.
   Se a porta não responder: HENRIQUE abre a janela do Chrome do robô (barra de tarefas) e aperta Ctrl+Shift+Q (Sair).
   Só se mesmo assim um processo ficar preso por mais de 2 min: finalizar esse processo (o último login foi há dias,
   os cookies já estão gravados; o risco é só para login feito nos últimos minutos).
3. PC: fechar só o app: `taskkill /F /IM "Euforia Robô.exe"` (com /F, porque o X só minimiza; NUNCA /T).

## B. Instalar (PC)
4. Backup: copiar main.js, robo.js, studio.js, chrome.js, fila.js, duplicado.js, preload.js, package.json e
   ui\index.html da pasta do app para uma pasta `_bak-0.4-2412` ao lado.
5. Copiar os arquivos do Drive ROBO-APP\v0.5.0 por cima (mesmos nomes; index.html dentro de ui\).
   Conferir o MD5 de cada um com o MD5.txt.
6. Ícone e nome (opcional, pode ficar para depois): numa pasta temporária `npm i resedit@2.0.3 pe-library@1.0.1`,
   `node marca-exe.js "%LOCALAPPDATA%\EuforiaRobo\app\Euforia Robô.exe" "Euforia Robô.novo.exe" icon.ico 0.5.0`,
   renomear o exe atual para "Euforia Robô.exe.bak-electron" e pôr o novo como "Euforia Robô.exe". `ie4uinit.exe -show`.

## C. Abrir e conferir (HENRIQUE + PC)
7. HENRIQUE: abrir o robô pelo atalho. A janela mostra "v0.5.0". O robô abre um Chrome novo e limpo (minimizado).
8. PC: ler ROBO\estado.json (versao 0.5.0, login "ok") e pedir um "conferir" de um canal da conta 0 e um da conta 1.
9. Se alguma conta tiver saído: HENRIQUE clica em "Logar conta do YouTube" (agora abre o Studio no MESMO Chrome),
   entra e pronto; o robô volta sozinho 1 min depois. Pode fechar a janela no X.

## D. Voltar atrás
- PC: fechar o app (`taskkill /F /IM "Euforia Robô.exe"`, sem /T), fechar o Chrome do robô como no passo 2,
  copiar os arquivos de `_bak-0.4-2412` de volta e, se trocou, o exe .bak-electron. Abrir pelo atalho.
- O perfil do Chrome (logins) não é tocado pela instalação em nenhum momento.
