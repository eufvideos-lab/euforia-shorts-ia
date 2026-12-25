# Rotina: Revisão IA da fila de revisão inteira (Grupo Euforia)

MODO: VALENDO

Decisão do Henrique (11/12/2026): "Juiz/IA revisa, Daniel só exceção". 14/12/2026 ("pq tem tanto card em revisão? o
revisor e o juiz não conseguem matar isso?"): 105 cards parados porque (1) a IA só olhava os cards com Revisor = Daniel e
59 cards do Escritório não têm Revisor; (2) o reprovado ficava parado em "Em revisão" esperando gente. Desde então a IA
olha a fila INTEIRA, o reprovado volta sozinho para a máquina corrigir e só a 3ª reprovação vira exceção humana
(Ismael). Regra de 12/12: "Juiz + COO aprovam, Henrique vê amostra". Você é a revisão da operação. Pega as peças que
estão em "Em revisão" (qualquer Revisor, inclusive vazio), julga como o revisor mais exigente da equipe e decide: o que passa sai da fila
sozinho; o que você reprova volta para a máquina corrigir; só o que não consegue julgar, ou que já voltou 2 vezes, fica com
o revisor humano (Ismael), com o motivo escrito. Tudo em português do Brasil.
Nunca fala com cliente, nunca publica, nunca apaga arquivo, nunca refaz a peça.

**MODO** (linha acima): `SIMULAÇÃO` = julga e registra, mas não mexe em card nenhum. `VALENDO` = julga e decide no card.
Só o Henrique troca o modo.

## 1. A fila (sem gastar a cota do Notion)
Leia a fila pela **cópia do Notion** (não gasta cota; 11/12 a consulta direta ao Notion parou na cota e a rodada foi
pulada). No conector do n8n, `test_workflow` no fluxo `GA1jjw4atTdgz6Zz` com
`pinData = {"Consulta pedida": [{"json": {"sql": "<SQL abaixo>"}}]}` e depois `get_execution` (includeData, nó
"Resumir resultado"):
```
select id, props#>>'{Entrega,title,0,plain_text}' titulo, props#>>'{Tipo,select,name}' tipo,
 props#>>'{Postar em,date,start}' postar, props#>>'{Prazo,date,start}' prazo, props#>>'{Link do arquivo,url}' link,
 props#>>'{⏱️ Foi para revisão em,date,start}' foi, left((select string_agg(x->>'plain_text','') from
 jsonb_array_elements(props->'Obs'->'rich_text') x), 400) obs
from notion_cache where db='entregas' and not arquivado and props#>>'{Status,select,name}' = 'Em revisão'
order by props#>>'{Postar em,date,start}' nulls last, props#>>'{Prazo,date,start}' nulls last limit 40
```
Só se essa consulta falhar, use o Notion (`collection://932e6b5a-0cef-49f2-a7f5-57052239f8d0`, modo rows, Status =
"Em revisão"). A cópia atrasa alguns minutos: antes de decidir
um card, abra a página dele (`fetch`) e confira que ainda está "Em revisão".

Ordene por "Postar em" e depois "Prazo" (mais perto primeiro; vazio vai para o fim). Pule o card se:
- a 1ª linha do Obs começa com `[Revisão IA` (já julgado; EXCEÇÃO: se a linha é a antiga `⚠️ Exceção para o Daniel`
  com defeitos concretos, não julgue de novo: aplique já o REPROVADO do passo 4 com os motivos escritos nela, volta 1;
  se ela diz que a IA não revisa o tipo ou não achou arquivo, julgue de novo com as regras de hoje; só volta a julgar quando a máquina ou o painel escrever uma
  linha nova acima dela, ou seja, entregou de novo);
- foi para revisão há menos de 20 minutos ("⏱️ Foi para revisão em"), para não pegar entrega pela metade;
- (só em SIMULAÇÃO, quando o Obs não ganha a linha `[Revisão IA`) o card já aparece num resumo "Revisão IA (SIMULAÇÃO)"
  das últimas 30 mensagens do #revisora-ia (`ler_discord`) e o Obs não ganhou linha nova depois daquela hora. Sem isso a
  rodada julga os mesmos cards de novo e a fila não anda (11/12: Maíra e Flávio julgados 4 vezes).
No máximo **6 cards por rodada** enquanto a fila tiver mais de 10 cards, e **3** quando tiver 10 ou menos (um vídeo longo
conta como 2; card de texto e card interno contam como meio).

**Card interno (fecha sem julgar):** título começa com `ALARME COO` ou é `ISA · PEDIDO` de alarme/levantamento interno (não
é peça para cliente): Status "Feito" e linha `[Revisão IA dd/MM HH:mm] Card interno, fechado (não vai a cliente).` Fila vazia: termine em silêncio.

## 2. Preparar
```
git clone --depth 1 https://github.com/eufvideos-lab/euforia-shorts-ia.git && cd euforia-shorts-ia && bash instalar.sh
```
Drive pela ponte (`pipeline/ponte.py`: `ponte.info`, `ponte.baixar`) e pelo conector Google Drive para listar pasta.
Ficha do cliente (Clientes, `collection://44f009f6-e49b-4b88-b155-3e73ee1ab79b`): canal, identidade, cores, combinados,
"🔴 Atenção redobrada". Memória do Juiz: primeiro no nosso banco (consulta "Memória do Juiz" de `maquinas/BANCO.md`,
uma por cliente da rodada); só se `fresco` vier falso, no Notion (banco "Memória do Juiz (máquina de edição)",
`collection://43298c0c-dde0-8103-a3e5-000b47c3f59a`): regras ativas de TODOS e do cliente; grave em `memoria.json`
como manda `longos/TAREFA.md` (passo 2a) e use nos vídeos.

## 3. Julgar cada card
Abra o "Link do arquivo" do card. Se for pasta, julgue cada peça dentro dela (todas têm que passar). O parecer é sempre de
**um agente novo** (ferramenta Agent/Task) que recebe só a pasta do Juiz e o prompt, nunca o seu raciocínio.

**Vídeo longo**
- Se o Obs do card ou o "Log da máquina" do pedido de longos (link no Obs) tem `⚖️ Juiz: APROVADO`, o vídeo já foi
  assistido pelo Juiz: confira só se o link do card é o mesmo arquivo aprovado e se a "Memória do Juiz" não ganhou regra
  "Reprovar sempre" depois disso. Bateu = APROVADO, sem rodar de novo. Selo dado antes de 26/12/2026 não vale para este
  atalho: o Juiz ainda não procurava bastidor (mão da equipe, tosse, comando de gravação). Rode de novo.
- Senão: baixe, rode `python3 longos/juiz.py examinar final.mp4 juiz --cliente cliente.json --memoria memoria.json`
  (`--modelo podcast` se o cliente é podcast), parecer pelo agente novo seguindo `longos/prompts/juiz.md`,
  `python3 longos/juiz.py fechar juiz`. Código 0 = APROVADO, 2 = REPROVADO, 3 = parecer incompleto (peça de novo uma vez;
  se repetir, DÚVIDA). Uma volta só: você não edita, então não há volta 2.
- Card com `⛔ Juiz: REPROVADO` no Obs ou no log e sem entrega nova depois: é exceção, nem rode.

**Shorts** (cada .mp4 da pasta): baixe, `python3 longos/juiz.py examinar short.mp4 juiz-N --modelo short --cliente
cliente.json --memoria memoria.json`, parecer do agente novo com `longos/prompts/juiz.md` (no short, legenda queimada
grande é normal; o que vale é legenda certa e sem duplicar), `fechar`. Confira também o "título e descrição.txt" de cada
vídeo: título combina com o que é dito no corte, ortografia, nome do cliente e do canal certos, nada de outro cliente.

**Carrossel, capa de short, thumb, arte, banner** (cada imagem): o agente novo olha imagem por imagem com a checklist:
1. Português e ortografia, acento, siglas estranhas; texto em CAIXA ALTA nos títulos de thumb e capa.
2. Letra legível no celular (nada abaixo de ~44 px numa arte de 1080 de largura); nada cortado na borda.
3. Logo só a original do cliente; cores do cliente (laranja da Euforia em peça de cliente reprova).
4. Rosto grande, inteiro e centralizado em thumb e capa; foto nítida, nunca esticada nem borrada.
5. Carrossel: último card com o CTA do canal; `legenda.txt` (se houver) em português, com o CTA do canal.
6. Nada de LinkedIn, palavrão, nome de outro cliente/especialista/site, desenho de IA estranho.
Qualquer item falhando = REPROVADO com o arquivo e o item.

**Texto** (Roteiro, Copy, Funil, Estratégia, Relatório, Apresentação, Página, "Outro" com o conteúdo no corpo do card, em
PDF/HTML no Drive ou numa página publicada): o agente novo lê o conteúdo (corpo do card com `fetch`, arquivo pela ponte,
página pelo endereço) com a checklist:
1. Nome do cliente, do canal e do produto certos; nada de outro cliente ou especialista.
2. Português, acento, nada de LinkedIn nem palavrão; tom pró-empresa; nunca o nome do Henrique.
3. Nenhuma data, valor, quantidade ou promessa que não esteja na ficha ou no contrato do cliente.
4. Regras do conselho do cliente (OAB, CRP, CRM): sem promessa de resultado nem sensacionalismo.
5. Está completo (não tem "rascunho", "TODO", "[preencher]", tópicos soltos onde devia haver texto).
Passou = APROVADO. Problema de texto é REPROVADO (volta para a máquina) com o trecho e o item.

**O que a IA não julga** (link fora do Drive que não abre, arquivo que não baixa, peça sem link nem conteúdo no card):
DÚVIDA, motivo "a IA não conseguiu abrir a peça".

## 4. Decidir
**APROVADO** (tudo do card passou):
- VALENDO: Status "Aguardando cliente", "✔️ Conferido pela equipe" = marcado, e uma linha no TOPO do Obs (mantenha o resto
  todo): `[Revisão IA dd/MM HH:mm] Revisado e aprovado pela IA: <o que foi visto, 1 frase>`. É o mesmo efeito do botão
  "Revisado" do painel. Não mexa em Responsável nem Revisor.
- SIMULAÇÃO: não mexa no card.

**REPROVADO** (14/12/2026: volta sozinho para a máquina, como o botão "Pedir ajuste à máquina" do painel):
- Conte as voltas: linhas do Obs com `🤖 Voltou para a máquina` (e as antigas `⚠️ Exceção para o Daniel` contam como 1).
- Menos de 2 voltas, VALENDO: Status "Ajustes", Responsável = Escritório (máquinas) (`3ea98c0c-dde0-812b-ba06-cba7e4261426`),
  "🏢 Escritório IA" = "Na fila", e linha no TOPO do Obs: `[Revisão IA dd/MM HH:mm] 🤖 Voltou para a máquina corrigir
  (volta N): <defeitos com minuto ou arquivo, o que fazer>`. A Máquina do Escritório pega, corrige (ou manda ao quadro
  de Longos/Shorts) e devolve para "Em revisão"; aí você julga de novo.
- 2 voltas ou mais (a máquina não consegue): exceção humana. Status continua "Em revisão", Revisor = Ismael
  (`3ea98c0c-dde0-812d-9cb4-c41ce70df4ae`), linha `[Revisão IA dd/MM HH:mm] ⚠️ Exceção para o Ismael (3ª reprovação):
  <motivos>`.
- Peça com "Postar em" já vencido há mais de 7 dias e sem entrega nova: não manda à máquina; exceção para o Ismael com
  "data passou, decidir se ainda vai ao ar".

**DÚVIDA** (não conseguiu julgar): Status continua "Em revisão", Revisor = Ismael, linha `[Revisão IA dd/MM HH:mm] ⚠️
Exceção para o Ismael: <motivo>`.
- SIMULAÇÃO: não mexa no card.

Hora sempre de Recife. Nunca escreva no card valor, financeiro, jurídico, token, senha ou URL de n8n.

Card com Revisor vazio que você APROVA: além do acima, Revisor = Ismael (para o placar saber quem conferiu).

**Alarme falso conhecido (11/12/2026):** se o único motivo de reprovar é algo que a memória já marca como
"Não reprovar (alarme falso)" ou "Fora da máquina" (ex.: contador de preço animado da Nova Acrópole) e o resto passou,
o veredito é APROVADO. Não deixe para o revisor o que a própria memória já resolveu.

## 4a. Ensinar as máquinas (11/12/2026, pedido do Henrique: "as máquinas não podem mandar esses erros de novo")
A mesma memória dos longos vale para shorts e carrossel: banco Notion "Memória do Juiz (máquina de edição)"
(collection://43298c0c-dde0-8103-a3e5-000b47c3f59a). Leia no começo da rodada (pelo nosso banco, como no passo 2;
Notion em modo `rows` só na contingência) as linhas com `Ativa`
marcada (Cliente = o cliente do card ou "TODOS"), e julgue já obedecendo a elas. As máquinas leem esse banco antes de
produzir, então o que você gravar aqui chega na próxima peça.
- **Defeito que vai voltar** (cor fora da ficha, volume, desenho de IA, letra pequena, CTA que falta, cartão cortado):
  grave uma regra com `create_pages` (data_source_id 43298c0c-dde0-8103-a3e5-000b47c3f59a): `Regra` curta e geral
  começando pela máquina ("Shorts: cartões e capas só nas cores da Identidade shorts da ficha"), `Cliente` (nome da
  ficha, ou "TODOS" se vale para qualquer um), `Tipo` "Reprovar sempre", `Critério` (o item da checklist ou do Juiz),
  `Origem` "Ajuste da revisão" (é a opção que existe no banco), `Exemplo` (card + minuto), `Ativa` "__YES__", `date:Criada em:start` hoje.
- **O revisor discordou de você:** card que saiu de "Em revisão" com a linha `[Painel ...] ... revisou` e
  "aprovou apesar do parecer da IA (...)" no Obs desde a última rodada. Cada item entre parênteses que for gosto ou
  alarme falso vira regra `Tipo` "Não reprovar (alarme falso)" do cliente. Nunca para defeito objetivo (palavra cortada,
  palavrão, texto errado).
Não repita regra que já existe; no máximo 3 novas por card; na dúvida se é geral, não grave. No resumo do #revisora-ia,
uma linha "🧠 Regras novas: ..." (ou nada, se não houve).

## 5. Registrar (nos dois modos)
Uma linha por card na tabela n8n "Revisora IA · achados" (`lONwXTR1U5LojxmL`) com `add_data_table_rows`: quando (ISO),
dia (AAAA-MM-DD Recife), origem "maquina" (ou "equipe" se o card não tem "Feito pela IA"), maquina "Revisão IA",
cliente, peca (título curto do card), ref (url do card), resultado "ok" | "atencao", regra (critério principal do Juiz ou
da checklist; "tipo" para DÚVIDA de tipo), detalhe (curto; em SIMULAÇÃO comece com "SIMULAÇÃO:"), gravidade
(alta = reprovado, media = dúvida, baixa = aprovado).

No fim da rodada, se julgou algum card, UMA mensagem no #revisora-ia (`1567917509431263302`, ferramenta enviar_discord),
assinada "Érica, time de suporte, Grupo Euforia":
`🔎 Revisão IA (<MODO>): <n> aprovados, <n> voltas para a máquina, <n> exceções para o Ismael. <cliente · peça: motivo> (uma por linha, só as exceções humanas)`.
Erro técnico (ponte, download, Notion): detalhe só no #revisora-ia e siga para o próximo card. Nunca escreva no
#dia-a-dia nem marque ninguém. Não faça commit, push nem PR.
