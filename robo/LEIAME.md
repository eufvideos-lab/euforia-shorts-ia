# Euforia Robô (YouTube Studio)

Pedido do Henrique (08/12/2026): a postagem e a limpeza dos canais saem da equipe e vão para um robô que roda no PC
(por enquanto o do Henrique; depois um PC dedicado). A equipe só revisa.

## Como funciona
- **Chrome de verdade, perfil só do robô** (`%LOCALAPPDATA%\EuforiaRobo\chrome-perfil`). Não mistura com o Chrome do dia a dia.
- **Sem senha guardada.** O Henrique clica em "Logar conta", entra UMA vez com a conta Editor (a que já é Editora nos
  canais dos clientes), fecha esse Chrome e clica em "Ligar". O robô usa a sessão salva. Se o Google deslogar, o robô
  pausa e mostra "precisa logar de novo".
- **Fila pela pasta do Drive** `EUFORIA MEDIA\00 - SHORTS IA (MÁQUINA)\ROBO`: quem pede grava um `.json` em `fila/`;
  o robô pega um por vez, move para `fazendo/`, executa e grava o resultado em `feito/` (com link do vídeo ou o erro e
  o passo em que parou). Prints de cada envio em `prints/`. Log em `robo.log`. Sem webhook, sem credencial.
- Abre com o Windows; fechar a janela só minimiza.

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

## Falta
- Primeiro teste real assistido (conferir 1 canal, publicar 1 vídeo privado) para acertar seletores do Studio de verdade.
- Ligar a fila à grade (n8n grava o pedido quando o card fica "Aprovado" com vídeo, thumb e SEO prontos).
- Limpeza completa de canal (playlists, banner, descrição) e PC dedicado.
