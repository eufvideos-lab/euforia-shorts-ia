# Instalar o Euforia Robô 0.5.0 no PC (só depois da subida dos pacotes, com o Henrique por perto)

Pasta do app: %LOCALAPPDATA%\EuforiaRobo\app\resources\app (onde estão robo.js, studio.js, chrome.js...).
NUNCA finalizar o Chrome do robô à força.

1. Conferir que o robô está parado (sem tarefa em "fazendo" na pasta ROBO).
1b. ATENÇÃO (24/12): o studio.js do PC tem código que não está no repositório (publica_manual, feito no PC).
   Antes de copiar, trazer o studio.js e o robo.js instalados para o repositório e juntar com a 0.5.0. Não copiar por cima sem juntar.
2. Backup: copiar main.js, robo.js, studio.js, chrome.js, fila.js, preload.js, package.json e ui\index.html para *.bak-0.4.
3. Copiar estes arquivos por cima (mesmos nomes; ui\index.html dentro de ui\).
4. Ícone e nome: numa pasta temporária, `npm i resedit@2.0.3 pe-library@1.0.1`, depois
   `node marca-exe.js "%LOCALAPPDATA%\EuforiaRobo\app\Euforia Robô.exe" "Euforia Robô.novo.exe" build\icon.ico 0.5.0`;
   renomear o exe em uso para "Euforia Robô.exe.bak-electron" e pôr o novo como "Euforia Robô.exe".
5. NÃO usar o "Fechar de vez" da versão antiga (ele mata o Chrome do robô). Fechar só o app:
   `taskkill /F /IM "Euforia Robô.exe"` (com /F, porque fechar a janela só minimiza; NUNCA /T, que levaria o Chrome junto).
   O Chrome do robô continua aberto com o login, e a 0.5.0 o reaproveita.
6. Abrir pelo atalho. Na janela deve aparecer "v0.5.0". Conferir ROBO\estado.json e um "Testar canal".
7. Se o atalho seguir com o átomo: `ie4uinit.exe -show`.
Voltar atrás: copiar os .bak-0.4 de volta e o exe .bak-electron.
