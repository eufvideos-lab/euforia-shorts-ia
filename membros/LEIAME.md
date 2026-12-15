# Vídeos da área de membros

Cada aula de `paginas/membros.html` vira um vídeo: a locução é o próprio texto da aula.

1. Locução: fluxo n8n "Utilitário | Locução OpenAI para o Drive (V1)" (despublicado, roda manual). Voz escolhida pelo Henrique em 15/12/2026: `ash` (gpt-4o-mini-tts).
2. `node slides.js <n>` gera os quadros da aula n (abertura, um por parágrafo, fecho com "O principal desta aula").
3. `python3 video.py <n> <mp3>` junta quadros e locução; a troca de quadro segue as pausas da fala.

Rodar numa pasta de trabalho com `aulas.json` (lista das aulas tirada do MODULOS da página).
Mudou o texto de uma aula: gerar de novo a locução e o vídeo só dela.
