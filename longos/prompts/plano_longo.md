# Como montar o plano.json do vídeo longo (formato Padrão)

Você recebe `palavras.txt` (cada palavra como `índice:palavra[tempo]`, uma frase por linha) e escreve
`plano.json`. Todo tempo no plano é um **índice de palavra** do bruto; a máquina converte para o tempo do vídeo final.

## Regras do Flau (aprovadas em 17/10/2026)
- **Cortes:** tire conversa paralela, comandos de gravação ("vou gravar o gancho", "corta"), repetições, takes ruins
  e respiros longos. Do bruto de 30 a 40 min sai um vídeo de 8 a 10 min (ou o que a fala render, sem encher).
  Abra com o **gancho** (a frase mais forte da história), depois a apresentação. Corte nunca no meio de palavra.
- **Abertura e final limpos (diretoria, 14/12/2026):** os erros se concentravam antes do título/vinheta e antes da
  tela final. O gancho é uma frase inteira, dita olhando para a câmera, que não se repete logo em seguida no corpo.
  Nada entra por cima do gancho (sem B-roll, cartão, texto-chave ou lower); o `titulo` aponta para a primeira palavra
  DEPOIS do gancho e dura até 4,5 s; o primeiro cartão ou B-roll só 3 s depois do título. O último trecho termina numa
  frase fechada (conclusão ou despedida), nunca numa frase no ar, e nos últimos 8 s não há B-roll, cartão nem
  texto-chave. A montagem tira sozinha o que cair nessas zonas (sai como AJUSTE no log), menos a inserção que cobre
  trecho em que a pessoa lê: nesse caso escolha outro gancho ou outra despedida em que ela olhe para a câmera.
- **Fala do 1º e do último minuto (Ismael, 15/12/2026: "os primeiros e os últimos 1 minuto se equivocam nos cortes"):**
  no 1º minuto e no último, toda emenda cai entre frases inteiras (começo de frase e fim de frase, com pausa ou
  pontuação). Nada de pular de meio de frase para meio de frase logo depois do gancho nem antes da tela final. O
  `cortar.py` trava quando: o gancho ou o trecho seguinte começa/termina no meio da frase, uma emenda das pontas cai
  no meio da frase, o vídeo termina numa frase no ar, ou o gancho se repete no corpo antes de 1min30. Corrija os
  trechos (mova a borda para o início/fim da frase vizinha). Só se a repetição for proposital, `"pontas_ok": true`.
- **Pausa pelo som (15/12/2026):** além da `pausa_max` (pela transcrição), todo silêncio de mais de 0,8 s dentro de
  um trecho sai sozinho, sobrando 0,2 s de respiro de cada lado (`pausa_som`; podcast e palestra só se o plano pedir).
- **Gancho simples (Flau, 23/10/2026):** o gancho é UM trecho contínuo do bruto (uma ou duas frases seguidas),
  nunca vários pedaços colados. A máquina deixa a pessoa respirar no gancho (`"gancho": 1` = quantos trechos do
  início contam como gancho). Depois do gancho, os cortes seguem normais.
- **Zoom alternado** entre os segmentos: a máquina faz sozinha (`zoom` 1.22, `centro_zoom` [x, y] do rosto, 0 a 1).
- **Enquadramento automático (Flau, 07/11/2026: "sempre enquadrar o cliente"; o erro era ficar distante ou fora do
  centro):** `cortar.py` usa o `enquadramento.json` do preparar (rosto no meio, ~24% da altura da tela no plano
  aberto). Pausa longa no meio de um trecho (ela mexendo na câmera ou no teleprompter) sai sozinha (`pausa_max`, 1 s).
  O que vem abaixo vale só com `"enquadramento": "manual"`.
- **Pessoa fora do centro** (gravou mais para o canto, ou as observações pedem para centralizar): ponha `"centralizar": true`.
  O plano aberto também corta em volta do rosto e a pessoa fica no meio. Confira num quadro do segmento 000 que ela
  ficou centralizada e sem cortar a cabeça; se precisar, ajuste com `"zoom_aberto"` (1.0 a 1.6). Em bruto 1080p,
  zoom acima de ~1.4 perde nitidez: prefira centralizar só até onde a imagem continua boa (bruto 4K aguenta tudo).
- **Textos-chave** (`keywords`): só termos importantes, 8 a 14 num vídeo de 8 min. GRANDES, CAPS, brancos, SEM sombra
  (decisão do Henrique, 19/11/2026; `"sombra": true` no plano só se o cliente pedir) e sem tarja; `*palavra*` sai no degradê do cliente. Máximo ~30 letras; use `|` para quebrar em duas linhas.
- **Cartões de tópico** (`cartoes`): frases de impacto em tela cheia na cor do cliente, ~5 s, 4 a 6 por vídeo.
  Até 3 linhas curtas (máx. ~22 letras cada). Um cartão de título (`titulo`) logo depois do gancho.
- **Mapa** (`mapa`, opcional): quando a pessoa cita 3 ou mais cidades seguidas. Uma imagem única, sem piscar.
- **B-roll é obrigatório**, 10 a 16 num vídeo de 8 min, 2,5 a 3,5 s cada (os que cobrem olhar fora da câmera duram o trecho todo):
  - `"fonte": "pixabay"` para o genérico (`busca` em inglês, 2 a 4 palavras, cena real, nada de desenho);
  - **B-roll pela FRASE, não pela palavra (19/11/2026, 8 dos 12 ajustes de longos tinham B-roll fora de contexto):**
    leia a frase inteira e busque a cena que mostra o SENTIDO dela. Metáfora não vira imagem literal ("criar raízes"
    não é raiz de árvore; "carregar o peso" não é academia). Frase abstrata sem cena clara não leva B-roll do banco:
    use foto real, cartão de tópico ou deixe o rosto (se a pessoa olha para a câmera). Pessoas com cara de Brasil
    quando a cena é de gente comum. Na dúvida, menos B-roll;
  - cada B-roll guarda o clipe escolhido em `"clipe"` (o `brolls.py` grava); num ajuste ele volta igual. Não apague
    `"clipe"` de quem a revisão não pediu para trocar;
  - `"fonte": "foto"` para o específico (pessoa citada, faculdade, empresa, lugar): busque no Google pelo fluxo de
    fotos do n8n (ver TAREFA) e ponha os `file_ids` das partes salvas no Drive;
  - nunca trecho de vídeo do YouTube.
- **Olhar para a câmera (Flau, 05/11/2026, vale para TODO cliente):** o rosto só aparece quando a pessoa olha para a
  câmera. Depois do `cortar.py`, rode `olhar.py`: ele lista cada trecho em que ela lê o teleprompter, olha para baixo ou
  para o lado (tempo, palavra e quanto dura). Cada trecho desses tem que ficar coberto do começo ao fim por B-roll,
  foto ou cartão de tópico: ponha o B-roll na `palavra` do trecho com `dur` = duração do trecho + 0,3 s (pode passar
  de 3,5 s; até ~7 s num B-roll só, acima disso dois em sequência). Se o banco não achar B-roll bom, troque a busca,
  use foto (`"fonte": "foto"`: as fotos profissionais da pessoa na pasta 01 - ELEMENTOS ESSENCIAIS › FOTOS do cliente,
  ou foto do Google do assunto) ou um cartão de tópico. Nunca deixe descoberto: `montar.py` para e lista o que faltou.
  Trecho de rosto olhando para a câmera e fechando a ideia não se cobre. Para cobrir certinho, o B-roll aceita `"ini"` (segundo exato no vídeo final, o
  `ini` do olhar.json) no lugar da palavra.
- **Fonte do cliente:** se a ficha ou as observações dão uma fonte (ex.: Winthorpe), ponha
  `"fontes": {"cliente": "Winthorpe", "titulo": {"file_id": "..."}}` com o arquivo .ttf/.otf da pasta do cliente no
  Drive. Sem o arquivo, use a mais parecida do Google Fonts (`"titulo": {"google": "Playfair Display:800"}`) e avise no
  log. `"texto"` (lowers) é opcional. `montar.py` para se a fonte não carregar; nunca troca sozinho pela padrão.
- **Som e olhar (opcionais, ficam no plano para os próximos ajustes):** `"reduzir_ruido": true` (ou `"forte"`) quando o
  bruto tem chiado/ruído de fundo; `"volume_trilha_db"` (padrão -31; mais negativo = música mais baixa);
  `"olhar_limite"` (padrão 0.6) para o `olhar.py`.
- **Lowers** (`lowers`): "inscreva" 2 vezes e "like" 1 vez (de preferência quando a pessoa pede para se inscrever
  ou comentar). Se você não puser, a máquina põe sozinha (20/11/2026: era a causa dos "lowers que não vêm"), em
  ~25%, ~50% e ~72% do vídeo, num ponto sem outro texto; `"lowers_auto": false` desliga. Lower de nome:
  `{"tipo": "nome", "palavra": i, "nome": "Vanessa Dala", "cargo": "Convidada"}` (pode haver vários; sem `nome` usa
  o `nome` do plano; sem nenhum dos dois, a máquina pula e avisa). Nome comprido diminui sozinho para caber.
- **Elementos do cliente** (`elementos`, 20/11/2026): quando o cliente tem identidade audiovisual própria no Drive
  (`01 - ELEMENTOS ESSENCIAIS/05 - IDENTIDADE AUDIOVISUAL`), use a dele em vez da gerada. Cada um é
  `{"file_id": "<id no Drive>", "ext": ".mp4"}` (ou `{"arquivo": caminho}`):
  - `vinheta`: entra logo depois do gancho (`"posicao": "inicio"` para abrir o vídeo com ela).
  - `tela_final`: substitui a tela final gerada, com o som dela.
  - `marca`: PNG transparente do tamanho do vídeo (logo, site) por cima do vídeo todo, menos nos cartões.
  - `lower`, `lower_instagram`...: PNG ou .mov transparente do cliente, usado com `{"tipo": "cliente", "palavra": i,
    "elemento": "lower_instagram"}`. Aceita `"escala"` (0.8), `"x"` e `"y"` (base do lower; padrão 60 e 1040).
  - `like` / `inscreva`: se o cliente tem o próprio (ex.: "DEIXE SEU LIKE!" do Dr. Gustavo), ele entra no lugar do nosso.
  - `lower_convidado`: cores do lower de convidado em etiqueta (`{"caixa": "#FFFFFF", "nome": "#111111", "aba":
    "#FF6A00", "cargo": "#FFFFFF"}`); com ele (ou `"lower_estilo": "etiqueta"`) o lower de nome vira etiqueta.
  O que já existe por cliente está em `longos/modelos/clientes.md`.
- **Texto-chave no canto** (`"keyword_lado": "esquerda"`): menor e alinhado à esquerda embaixo, como nos vídeos do
  Dr. Gustavo ("2. ALIMENTOS ULTRAPROCESSADOS").
- **Trilha** royalty free bem baixa (-31 dB com ducking); a máquina cuida.
- **Paleta do cliente sempre, em TODOS os elementos** (textos-chave, cartões, lowers, inscreva-se, tela final): campo
  "Identidade shorts (IA)" do cliente no Notion, copiado como está para `paleta`. Chaves: `fundo` (cartões e tela
  final), `texto`, `destaque` (palavra destacada, barras, contornos), `destaque2` (meio do degradê), `caixa` (fundo dos
  lowers; padrão = destaque), `brilho` (luz no fundo dos cartões; padrão = destaque) e `degrade` (`nao` = destaque em
  cor sólida; o degradê branco→destaque2→destaque é do Grupo Euforia). Nunca deixe laranja da Euforia em cliente
  com outra paleta. Sem paleta cadastrada: procure no Drive do cliente (manual de marca, tela final, carrosséis) e
  grave no cliente. Paleta padrão = Grupo Euforia.
- Nada pode se sobrepor: dois elementos de tela cheia (B-roll, cartão, título, mapa) não podem se cruzar,
  nem dois textos de baixo (texto-chave e lower). `montar.py` avisa e para; ajuste a palavra.

## Texto certo e "corta" (07/11/2026)
- `palavras.txt` já vem com a grafia do roteiro e do glossário do cliente ("autoliderança", não "liderança"). Use
  essa grafia nos textos-chave, cartões e título.
- **⛔ = comando de gravação** ("corta", "de novo", "errei", "vou repetir"). Ele e a tomada errada que vem antes
  dele nunca entram num trecho. `cortar.py` para se algum trecho mantiver um ⛔. Se for fala de verdade (ex.: "corte
  de gastos"), ponha o índice em `"ignorar_comandos": [123]`. ⚠ = talvez seja comando: confira o contexto.
- **🚫 = palavrão (regra do Flau, 30/11/2026): nenhum palavrão em nenhuma peça**, nem em corte de episódio já
  publicado. A frase inteira com 🚫 fica fora dos `trechos` (a emenda cai na pausa, nunca bipe); se tirar a frase
  quebra o sentido, escolha outro trecho. `texto.py PASTA --limpar-plano` tira essas frases sozinho. `cortar.py` para
  se algum trecho mantiver palavrão ou se ele aparecer em texto da tela (título, textos-chave, cartões, lowers). Falso
  positivo (não é palavrão naquele contexto): `"palavroes_ok": [123]`.
- **Com roteiro:** a linha "TRECHOS SUGERIDOS PELO ROTEIRO" traz a última tomada boa de cada frase, escolhida de trás
  para frente (a regravação depois de um "corta" sempre ganha, mesmo quando a pessoa volta várias frases). Use como
  base dos `trechos` e mude só o necessário (gancho na frente, fala boa que não está no roteiro, respiros). Frase
  não achada fica no `relatorio.md`.
- **Sem roteiro:** "REGRAVAÇÕES PROVÁVEIS" lista falas repetidas logo depois (a pessoa regravou mesmo sem o "corta"
  aparecer escrito). A 1ª passada sai.

## Formato
```json
{
  "paleta": {"fundo": "#050505", "destaque": "#FF6518", "destaque2": "#FEB089", "texto": "#FFFFFF"},
  "trechos": [[67, 82], [83, 128], [15, 60]],
  "centro_zoom": [0.45, 0.40],
  "titulo": {"sub": "O DIA QUE EU VIREI", "linhas": ["SÓCIO DO *RAIAM*"], "palavra": 15, "dur": 5},
  "keywords": [{"texto": "Pix de *R$ 1 milhão*", "palavra": 75}],
  "cartoes": [{"linhas": ["O resultado *grita*", "mais do que a sua voz."], "palavra": 640, "dur": 5}],
  "mapa": {"titulo": "PARA ONDE ELE CHAMAVA", "cidades": [{"nome": "Recife", "palavra": 900}]},
  "brolls": [
    {"id": "b1", "fonte": "pixabay", "busca": "sao paulo city aerial", "palavra": 49, "dur": 2.6},
    {"id": "b2", "fonte": "foto", "busca": "Raiam Santos", "palavra": 56, "dur": 3, "file_ids": ["1Ykd..."]}
  ],
  "lowers": [{"tipo": "inscreva", "palavra": 500}, {"tipo": "like", "palavra": 1800}],
  "nome": null,
  "musica_file_id": "15UN5dqdxX_VcaJAdcJ1vOyuGgtmBSoiQ"
}
```
- `trechos`: lista na ordem do vídeo final; cada um é [primeira palavra, última palavra], inclusive.
- `palavra` de qualquer elemento precisa estar dentro de um trecho mantido.

## Modelo "Nova Acrópole" (cortes de palestra, Flau 24/10/2026)
Vale quando o pedido tem Modelo "Nova Acrópole" (ou o cliente é a Nova Acrópole). O bruto é uma palestra ou aula
inteira (em geral da Dra. Lúcia Helena Galvão) e o vídeo final é **um corte**: um tema fechado. O Flau achou fraco o
corte que a equipe fazia (só trecho + legenda + CTA): este modelo é mais trabalhado, com citações, autores e obras
reais, igual ao modelo de Shorts da NA.
- Ponha `"modelo": "nova-acropole"` no plano. Sem `paleta`, `titulo`, `keywords`, `lowers`, `mapa`, `nome` nem
  `musica_file_id`: o modelo não usa esses elementos nem trilha.
- **Escolha do trecho:** se as observações dão o tema ou os minutos, siga. Senão, escolha o melhor tema da palestra:
  um bloco de **5 a 10 min** (o canal aceita corte de 5 min para cima) que se sustenta sozinho, com começo forte e um fim que fecha a ideia. Comece direto numa
  frase de impacto do próprio tema, sem apresentação, sem "como eu dizia", sem "bom dia". Termine numa frase
  conclusiva, nunca em pergunta para a plateia, aviso de intervalo ou "na próxima aula". Se a palestra cita um autor
  (filósofo, livro, sábio) perto do tema, prefira um trecho que inclua a citação.
- **Cortes:** pouquíssimos. Normalmente 1 a 3 trechos seguidos do bruto. Tire só respiros longos, tosse, pergunta
  da plateia que não se ouve, interrupções e desvios que fogem do tema. Nunca corte no meio de frase. `"gancho": 0`.
- **Zoom alternado:** a máquina faz (mais leve, 1.15). Ajuste `centro_zoom` no rosto dela num quadro do bruto.
- **Cartões (`cartoes`), 2 a 4 no corte:** tela branca no manual da NA, as palavras surgem acompanhando a fala.
  - **Citação com autor:** sempre que ela cita alguém (ex.: "Mircea Eliade dizia que o sagrado é a função de dar
    sentido"). `"autor": "Nome"` e, sempre que der, `"foto"` com uma foto real da pessoa (fluxo de fotos com
    `"fonte": "google"` ou `"commons"`); a máquina recorta redonda. Pessoa errada é pior que nenhuma: na dúvida, sem
    foto. Só atribua quando a fala disser quem é.
  - **Frase-chave:** a conclusão ou a frase mais forte do corte, com `"destaque"` (uma palavra que fica verde e
    sublinhada).
  - `inicio`/`fim` = índices das palavras faladas; `texto` fiel à fala (pode limpar repetição e "né"), com
    pontuação. Não ponha dois cartões a menos de 20 s um do outro.
- **B-roll (`brolls`): muitos, uma foto a cada ~25 a 40 s (10 a 16 num corte de 7 min), 3 a 4 s cada; foto basta, não
  precisa ser vídeo. Só imagem real e verdadeira** (`"fonte": "foto"`): obra de arte
  real (pintura, escultura) com nome e autor, estátua real de filósofo, foto real da pessoa ou do lugar citado, capa
  real do livro. Natureza só quando a FALA é sobre natureza ou sobre aquele lugar (20/11/2026: Cataratas do Iguaçu e
  Baía do Sancho apareceram num trecho que não falava disso e a revisão teve que tirar). Paisagem bonita não serve de
  "tapa-buraco": sem imagem que mostre o que ela diz, use cartão de frase-chave ou deixe o rosto. Nada de
  banco genérico (Pixabay é ignorado neste modelo), desenho ou ilustração. Cada um com `"legenda"`: crédito curto que
  aparece no canto ("Gustave Courbet · Os Quebradores de Pedras (1849)", "Dedo de Deus · Serra dos Órgãos (RJ)");
  `null` para natureza sem lugar certo. Pense primeiro em obras famosas que contam a mesma coisa que ela (no Quebrador
  de Pedras: o quadro de Courbet). Nunca cubra o momento em que ela olha para a câmera e fecha a ideia.
- **Legenda** (amarela e fixa, sem efeito palavra a palavra, com maiúsculas e a pontuação da fala: vírgula, ponto,
  reticências, ? e !), marca d'água (Instagram
  @novaacropolebrasilnorte + logo da NA) e o encerramento da Acrópole Play no fim: a máquina põe sozinha.
- No log do pedido escreva também uma **sugestão de título** no estilo do canal: CAPS, promessa clara, até ~80
  caracteres, e os minutos da palestra que viraram o corte.

Exemplo:
```json
{
  "modelo": "nova-acropole",
  "trechos": [[0, 1161]],
  "gancho": 0,
  "centro_zoom": [0.53, 0.33],
  "brolls": [
    {"id": "b1", "fonte": "foto", "busca": "foto:Os Quebradores de Pedras", "palavra": 6, "dur": 3.5, "file_ids": ["1Ab..."],
     "legenda": "Gustave Courbet · Os Quebradores de Pedras (1849)"},
    {"id": "b2", "fonte": "foto", "busca": "foto:Dedo de Deus", "palavra": 651, "dur": 3.5, "file_ids": ["1Cd..."],
     "legenda": "Dedo de Deus · Serra dos Órgãos (RJ)", "foco_x": 0.4}
  ],
  "cartoes": [
    {"inicio": 975, "fim": 982, "texto": "O sagrado é a função de dar sentido.", "autor": "Mircea Eliade",
     "foto": {"file_ids": ["1Ef..."]}},
    {"inicio": 1105, "fim": 1120, "texto": "Só existem duas formas de viver a vida: ou banalizamos a vida, ou sacralizamos a vida.",
     "destaque": "sacralizamos"}
  ]
}
```

## Modelo "Podcast" (BM Cast da Betânia, cortes do Além do CNPJ; 20/11/2026)
Vale quando o pedido tem Modelo "Podcast" ou o bruto é um episódio com duas ou mais pessoas conversando.
O bruto já vem com as câmeras trocadas (multicâmera/vMix). A máquina não faz zoom alternado nem enquadra pelo rosto,
e a regra do olhar não vale (ninguém fala para a câmera).
- Ponha `"modelo": "podcast"` no plano. Sem `brolls` e sem `mapa`; `keywords` só se as observações pedirem (no máximo
  1 a cada 2 min); sem trilha (`musica_file_id` fora) a não ser que peçam.
- **Episódio completo:** `trechos` do começo ao fim, tirando só erro de gravação, pausa longa, conversa de bastidor
  ("pode cortar", "tá gravando?") e intervalo. Nunca tire pergunta ou resposta do convidado. `"gancho"`: 15 a 40 s
  com a fala mais forte do episódio (a vinheta entra logo depois).
- **Cortes do episódio** (8 a 15 min, um tema fechado; o Além do CNPJ publica assim): rode
  `python3 longos/derivar.py pedidos/<id-curto> <nome-do-corte>` para cada corte e escreva o plano de cada um na
  subpasta. Comece numa pergunta ou frase forte do tema, termine numa conclusão. Não repita o mesmo trecho em dois cortes.
  **Escolha dos temas (02/12/2026, 1º teste real, EP 187):** leia a transcrição do episódio INTEIRO antes de escolher e
  pegue os temas mais fortes de qualquer parte (começo, meio e fim), não os primeiros em sequência. A 2ª metade do
  episódio costuma ter as frases mais virais. **Fim do corte:** termine na frase de conclusão do convidado (ou na
  reação curta do anfitrião a ela, "Total", "É isso"). Nunca termine numa pergunta nova, em fala começada ("Cara, ô-")
  ou no meio de frase: na dúvida, recue para a última conclusão.
  **Um episódio, vários cards (Além do CNPJ):** a grade cria um card "VÍDEO PADRÃO" por dia, mas os cortes saem do
  mesmo episódio. Pedido de 1 vídeo com o bruto de um episódio que a máquina já cortou: veja os pedidos anteriores
  desse episódio no quadro (mesmo link de bruto) e entregue o próximo tema ainda não usado, sem repetir trecho.
- **Lowers:** lower de nome para cada convidado na primeira vez que ele fala bem (`"cargo"`: "Convidada"/"Convidado"
  ou o cargo que o cliente informar), e para a anfitriã só se o cliente pedir. Inscreva e like como no Padrão.
- **Betânia (BM Cast):** vinheta "BM CAST" depois do gancho, tela final dela, lower de convidado em etiqueta (caixa
  branca, nome em preto, aba laranja com o cargo). Ver `longos/modelos/clientes.md`.
- **Além do CNPJ:** logo "além do CNPJ" no canto de baixo à direita o vídeo todo (`marca`), tela final dele, sem
  vinheta nos cortes. Os patrocinadores aparecem na TV do estúdio: nunca cubra a TV com texto.

## Modelo "Educativo" (Dr. Gustavo Bonfadini; 20/11/2026)
É o formato Padrão (zoom alternado, B-roll, cortes, textos) com a identidade do cliente:
- `elementos`: `marca` (site à esquerda e logo à direita no topo), `vinheta` (abre depois do gancho), `tela_final`,
  `like` (o "DEIXE SEU LIKE!" animado dele) e `lower_instagram` (PNG com @gustavobonfadini, uma vez no meio do vídeo).
- `paleta`: destaque `#0094CD`, caixa `#1E2A5E` (azul-marinho), texto branco, `degrade: nao`.
- `keyword_lado`: `esquerda`; textos-chave nos tópicos numerados do roteiro ("1. AÇÚCAR", "2. ALIMENTOS ULTRAPROCESSADOS").
- A fonte da marca é Visby (sem Google Fonts); sem o arquivo dela, use `"titulo": {"google": "Plus Jakarta Sans:800"}`
  e diga no log.
- Assunto médico: B-roll só real (consultório, exame, alimento); nada de desenho de órgão ou cena de cirurgia.
