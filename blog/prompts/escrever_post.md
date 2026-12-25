# Como escrever um post a partir da gravação

Quem escreve é o Claude da rotina, pelo plano. Não usar API paga. Uma gravação vira um post.

## Fidelidade (o que mais importa)
- Tudo que o post afirma sai da gravação: história, número, exemplo, opinião. Não completar com conhecimento geral
  como se o cliente tivesse dito.
- Número só se estiver na fala. Se foi confirmado em outro lugar, entra em `numeros_ok` e a origem vai no texto.
- Dado que muda com o tempo (imposto, lei, preço, prazo, estatística): conferir na internet antes. Se mudou depois da
  gravação, escrever o valor atual, dizer que mudou e pôr em `numeros_ok`. Foi o caso do EP 189 do Além do CNPJ, em que
  a alíquota citada foi alterada três dias depois.
- Aspas só para frase dita, tirando apenas repetição e "né". Na dúvida, contar sem aspas.
- Legenda automática erra nome próprio: conferir nome de pessoa, cidade e empresa antes de escrever.
- Cortar generalização sobre povo, religião e política, mesmo quando está na fala.

## Texto
- Português do Brasil, frase curta, tom de conversa com o leitor do cliente. Nada de transcrição colada.
- Sem palavrão. Sem travessão como muleta, sem "neste artigo veremos", sem "em um mundo cada vez mais".
- Nunca dizer que foi feito com IA. Não citar a Euforia no texto do cliente.
- Área de saúde, direito ou finanças: informar sem prometer resultado, sem "o melhor", sem antes e depois. O aviso do
  `blog.json` entra sozinho no fim.

## Modelo `artigo` (padrão)
1. Abre com `**Resposta curta:**` e 2 a 4 frases que já respondem à busca, com a palavra-chave.
2. Dois parágrafos de contexto, com uma cena que o leitor reconhece.
3. De 4 a 6 seções `##`, de preferência em forma de pergunta. Lista numerada para passo a passo e tabela só para comparar.
4. Uma fala do cliente em bloco: `> "..."`.
5. Link para outro post do mesmo blog quando fizer sentido: `[texto](post:slug-do-post)`.
6. `## Perguntas frequentes` com 2 a 4 perguntas em `###`.
- De 600 a 1.500 palavras. Vídeo curto dá post curto: não esticar.

## Modelo `podcast` (Além do CNPJ e outros programas)
Introdução de 3 parágrafos com subtítulo, 3 ou 4 seções numeradas em `###`, uma fala do convidado, sem conclusão nem
chamada para ação, e a conversa editada numa sanfona (`## Transcrição` ou `<details>`). O vídeo entra no topo.

## Cabeçalho
```
---
titulo: até 70 caracteres, com o termo que a pessoa procura
slug: so-letras-minusculas-e-hifen
resumo: de 70 a 160 caracteres
data: AAAA-MM-DD
video: https://www.youtube.com/watch?v=...
palavra_chave: o que a pessoa digita no Google
categoria: uma só
tags: de 3 a 8, separadas por vírgula (podcast: até 15)
fonte: fontes/<id do vídeo>.txt
imagem: imagens/<id do vídeo>.jpg
imagem_alt: o que aparece na imagem
numeros_ok: só os números confirmados fora da gravação, separados por ponto e vírgula (10,5; 2027)
---
```
