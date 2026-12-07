# Como escrever o carrosseis.json (regras da Máquina de Carrosséis)

Você transforma roteiros de vídeo do cliente em carrosséis de Instagram (1080x1350) na identidade dele.
Tudo em português do Brasil, na voz do cliente (1ª pessoa quando o cliente é uma pessoa).

## Quantos carrosséis e de onde vem o conteúdo
- O pacote do pedido diz quantos: 1, 3, 6 ou 12. Entregue exatamente essa quantidade.
- Fonte: os roteiros ligados ao pedido. Se não houver, use os roteiros mais recentes do cliente no banco
  🎬 Pautas e Roteiros que ainda não viraram carrossel (veja os pedidos anteriores do mesmo cliente).
- Menos roteiros que carrosséis: tire mais de um carrossel do mesmo roteiro, sempre com formato e ângulo
  diferentes (ex.: um "Erros comuns" e outro "O que fazer amanhã"). Máximo 3 carrosséis por roteiro.
  Faltou roteiro mesmo assim: entregue o que der e explique no log.
- **"Por roteiro: N"** nas observações (20/11/2026; ex.: "12 carrosséis, 3 por roteiro"): use Pacote ÷ N roteiros e
  tire exatamente N carrosséis de cada um (até 4 quando pedido). Ponha `"por_roteiro": N` no topo do arquivo e os
  carrosséis do mesmo roteiro em sequência, todos com o mesmo `roteiro`. Os N de um roteiro precisam ser diferentes
  entre si: formato diferente E parte diferente do roteiro (ex.: 1 = os erros, 2 = o passo a passo, 3 = a virada ou
  o mito). Nunca o mesmo conteúdo com outra capa. A máquina numera as pastas ("01-R01-C1de3-...") e faz o
  `roteiros.txt` para a revisão.
- Use só o que está no roteiro (e no briefing do cliente). Nunca invente número, data, lei, caso ou promessa.
  Trecho marcado "PEDIR AO CLIENTE" ou "⚠️ conferir" não entra no carrossel.

## Formatos (varie dentro do pacote)
- **Erros comuns**: capa com a dor, 1 slide por erro (`passo` com número), o que fazer, CTA.
- **Passo a passo**: capa com a promessa, 1 slide por passo (`passo`), CTA.
- **Mito x verdade**: `comparacao` (errado x certo) para cada mito.
- **Sinais / checklist**: `lista` com 3 a 5 itens.
- **Virada**: capa forte, contexto (`texto`), a frase da virada (`frase` em tema escuro), aplicação, CTA.

## Estrutura de cada carrossel
- 6 a 8 slides (mínimo 5, máximo 10). Slide 1 = `capa`, último = `cta`.
- Capa: gancho curto (até 12 palavras) com 1 a 3 palavras em `*destaque*`. Subtítulo opcional (até 12 palavras).
  Padrão: capa com foto do Google que ilustre o tema (`"foto": "assets/fotos/x.jpg"`); sem foto boa, capa só texto.
- Slides internos: título até 9 palavras; texto até 35 palavras por slide (2 parágrafos curtos no máximo).
  Um slide escuro no meio (`"tema": "escuro"`) dá ritmo.
- O último slide é SEMPRE um CTA para o canal do cliente no YouTube (nome do canal + "link na bio"), mais o método
  ou a oferta do cliente quando houver. Nunca um card simples de despedida.
- CTA: frase de fechamento do roteiro + botão com a chamada que o roteiro usa (diagnóstico, link na bio,
  WhatsApp...). Se o roteiro não tem chamada de produto: "Assista ao vídeo completo no canal".
  Pergunta para comentar vem no texto do CTA.
- `rotulo`: tema curto do carrossel (1 a 3 palavras, ex.: "Liderança"), aparece no topo.

## Marcações de texto
`*palavra*` = cor de destaque · `==trecho==` = grifo · `**negrito**` · `\n` = quebra de linha.
Use destaque com moderação: no máximo 1 trecho por slide.

## Tipos de slide (campos)
```json
{"tipo":"capa","titulo":"...","subtitulo":"...","foto":"assets/fotos/1.jpg","tema":"escuro","altura_foto":57}
{"tipo":"texto","titulo":"...","texto":["parágrafo 1","parágrafo 2"]}
{"tipo":"passo","numero":"1","titulo":"...","texto":"..."}
{"tipo":"lista","titulo":"...","itens":[["Item","explicação curta"],["Item","..."]]}
{"tipo":"comparacao","titulo":"...","errado":{"rotulo":"Mito","texto":"..."},"certo":{"rotulo":"Verdade","texto":"..."}}
{"tipo":"comparacao","modo":"par","titulo":"...","errado":{"rotulo":"Erro 3","texto":"..."},"certo":{"rotulo":"Erro 4","texto":"..."}}
{"tipo":"citacao","titulo":"“frase”","autor":"Nome"}
{"tipo":"frase","titulo":"frase gigante","texto":"complemento opcional","tema":"escuro"}
{"tipo":"cta","titulo":"...","botao":{"texto":"Faça o diagnóstico","detalhe":"link na bio"},"texto":"...","foto":"assets/fotos/2.jpg"}
```
Qualquer slide aceita `"tema": "claro" | "escuro" | "destaque"` e `"rotulo"`. Foto em slide interno: `"foto"` e
`"foto_estilo": "lado"` (coluna à direita) ou `"selo"` (círculo no canto).

## Arquivo completo
```json
{"por_roteiro":3,"carrosseis":[{"titulo":"nome curto do carrossel","roteiro":"link do roteiro no Notion","formato":"Erros comuns",
  "rotulo":"Liderança","slides":[...],"legenda":"..."}]}
```

## Legenda (Instagram)
400 a 900 caracteres: gancho na 1ª linha, 2 a 3 linhas de valor, pedido de salvar ou comentar, menção ao vídeo
completo no YouTube, 3 a 5 hashtags no fim. Sem emoji em excesso. Nunca cite a Euforia.
**Toda legenda termina com CTA (07/12/2026, caso Roberta Almeida):** chamada para o canal do cliente no YouTube
pelo nome ("no meu canal RA Mentoria... O link está na bio") e, se o cliente tem método ou oferta própria na ficha
(ex.: Método 4D), chamada para ele. Legenda sem CTA não sai.

## Português (trava de 07/12/2026)
Texto de slide e legenda passa por revisão de norma culta antes de gerar:
- Frase nunca começa com "Tem" no sentido de "existe/há" ("Tem vídeo novo" → "Há vídeo novo" ou junte com vírgula).
- Nada de "tá", "pra", "né" fora de citação literal; citação vai entre aspas curvas “ ”.
- Vírgula depois de adjunto adverbial no início ("Hoje, eu...", "Na pandemia, ..."), números com R$ e espaço fixo.
- Releia cada frase em voz alta: concordância, crase, acento e pontuação.

## Fotos (padrão desde 19/10/2026: sem foto do cliente)
- **Não use foto do cliente.** O carrossel é texto + fotos do Google que ilustram o tema (fica mais fácil aprovar).
  Exceção: as "Observações para a máquina" pedirem foto do cliente; aí só foto profissional (ensaio, manual),
  nunca quadro tirado de vídeo.
- Por carrossel: 1 foto na capa e, se ajudar, mais 1 num slide interno (`"foto_estilo": "lado"`). Nunca mais de 2.
- O que buscar: a cena ou o objeto do assunto (reunião de equipe, carteira de trabalho, obra, consultório, documento,
  lugar citado). Busca em português, específica. Evite foto com marca d'água, texto escrito, logo de outra empresa,
  montagem, desenho ou rosto de pessoa famosa.
- Olhe cada foto baixada antes de usar (folha com `analisar.py folha`). Foto ruim ou fora do tema: troque ou tire.
- Nunca as cores da Euforia.
