# Regras aprovadas pelo Henrique no treino de artes (Sonnet)

Cada regra abaixo foi aprovada por ele olhando uma peça real. Vale para carrossel, thumb, capa de reels/short e story,
em todo cliente. Leia antes de fazer qualquer arte. Peça nova que o Henrique aprovar: acrescente uma linha aqui, com a data.

## 1. Foto (21/12/2026)
- Foto profissional de ensaio recortada (banco RECORTES ou 01 - ELEMENTOS ESSENCIAIS/03 - FOTOS). Nunca quadro de vídeo.
- Capa de carrossel: foto recortada sobre a cor escura da marca, brilho (glow) na cor de destaque atrás, degradê na base
  para a cor de fundo (sem linha dura), rosto grande e centralizado, sorriso/olhar para a câmera.
- A pessoa da foto tem de ser quem fala/o tema da peça (ex.: história do convidado não leva a foto da apresentadora).
- Template: o mesmo do servidor (`carrossel/gerar.py`); nada de layout próprio no PC.

## 2. Margem de segurança (21/12/2026, "tem que estar enraizada nas entregas")
O que importa tem de aparecer sem corte na grade do Instagram, nos reels e nos shorts.
- Carrossel 1080x1350: tudo que é leitura (título, texto, botão, rosto, topo e rodapé) dentro do quadrado central
  y 135 a 1215 (a grade corta 1:1) e a 96 px das laterais. `gerar.py` já usa padding 140/96/140.
- Capa/thumb de short e reels 1080x1920: info na faixa y 420 a 1650 e laterais ≥ 96 px (topo e base são cobertos pela interface).
- Thumb 1280x720: texto e rosto a ≥ 64 px de qualquer borda; nada importante nos cantos (relógio e botões do YouTube).
- Cabelo e cabeça inteiros dentro da margem. Conferir com linhas-guia desenhadas na folha antes de entregar.

## 3. Logo (21/12/2026, URGENTE, reclamação da cliente Renata)
- A logo NUNCA é refeita, redesenhada, vetorizada, recolorida, esticada ou gerada por IA. Vai o ARQUIVO ORIGINAL do cliente
  (LOGO E MANUAL / manual da marca), só reduzido na mesma proporção.
- Conferir e reconferir: `gerar.py` grava `saida/conferencia-logo.jpg` (original x rodapé dos slides). Olhar: mesma forma,
  mesmas cores, mesma proporção. Qualquer diferença = refazer. Escreva no log "Logo conferida (original)".
- Sem logo original à mão: nome do cliente no rodapé e aviso no log; nunca inventar logo.
- `logo_cor_no_claro` (recolore a logo) só com OK do Henrique; preferir a versão original para fundo claro do manual.

## 4. Visual e texto (já na trava de carrossel, 07/12)
- Letra de leitura ≥ 44 px; português revisado; último slide e legenda com CTA para o canal; títulos em CAIXA ALTA;
  identidade do cliente (cores/fontes do manual, nunca as da Euforia).
