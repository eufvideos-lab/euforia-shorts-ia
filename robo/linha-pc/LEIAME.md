# Linha do PC (agente da Linha da diretoria)

Pedido do Henrique (20/12/2026): ver, bonito e ao vivo, o que o PC dele faz de madrugada enquanto monta os pacotes
semanais (celular, TV ou PC). Página: `paginas/linha-diretoria-4ae38e.html` (gerada por
`paginas/_fonte/linha-diretoria-build.py`). `?tv=1` = telão (1º toque põe em tela cheia), `?demo=1` = dados de exemplo.

## Como funciona
```
PC (linha_pc.py, a cada 10 s) --POST--> n8n "Linha da diretoria | Receber do PC (V1)"  (webhook linha-pc-entra, confere o token)
                                          └─ grava 1 linha na tabela "Linha da diretoria · estado do PC" (VcDOmhagv8sUfnDI)
Página --GET--> n8n "Linha da diretoria | Tela (V1)" (webhook linha-pc) = retrato do PC + pedidos do robô (FaGQ7cZ15lqewgft, 36 h)
```
O agente só observa. Ele lê:
- **a sessão do Claude Code** (arquivo `.jsonl` mais novo em `~/.claude/projects`): manda só a frase curta de cada passo
  (a `description` do comando), o nome do cliente e a estação. Nunca o comando, a saída nem o conteúdo de arquivo.
  Passo sem resposta há mais de 2 min com CPU baixa = "esperando você" (pode ser um pedido de permissão).
- **programas abertos**: ffmpeg (para qual cliente e qual peça; quando termina vira "peça pronta"), whisper, scripts.
- **robô do YouTube**: `ROBO\fila`, `ROBO\fazendo`, `ROBO\robo.log`.
- **CPU, memória, placa de vídeo (nvidia-smi), bateria**.

Texto com palavras de financeiro, contrato, senha, token ou webhook é descartado no PC e de novo no n8n.
Enquanto há trabalho rodando, o agente segura o Windows acordado (`segurar_acordado`, desliga no config.json).

## Estações
transcricao, corte, legenda, capa, carrossel, juiz, robo, cards (palavras em `ESTACOES` no agente e `classifica()` na página).

## Instalar (no PC, quando não houver leva rodando)
```
powershell -ExecutionPolicy Bypass -File instalar.ps1 -Url "https://n8n.grupoeuforia.tech/webhook/linha-pc-entra" -Token "<token do nó Conferir token>"
```
Copia para `%LOCALAPPDATA%\EuforiaLinhaPC`, grava `config.json`, instala `psutil` (opcional) e põe na pasta Inicializar.
Teste sem enviar: `python linha_pc.py --teste`. Log: `%LOCALAPPDATA%\EuforiaLinhaPC\linha-pc.log`.
