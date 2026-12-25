# Fluxos no n8n (os endereços ficam só no n8n e nas páginas)
- **Escola | Atualizar banco e aulas (V1)**: roda `banco.sql` e troca o conteúdo por `aulas.pgp`. Manual. A chave das aulas fica nele.
- **Acesso | Entrar (V1)**: POST → `SELECT acesso.chamar($1::jsonb)`.
- **Escola | Aulas e progresso (V1)**: POST → `SELECT escola.chamar($1::jsonb)`.
- **Acesso | Painel de acessos (V1)**: POST → `SELECT acesso.gerir($1::jsonb)`. Só responde a quem tem o produto `gestao`.
- **Acesso | Liberar pessoa (V1)**: manual, nunca publicado na internet. `acesso.liberar(nome, email, cliente, produtos, vagas)` ou `acesso.cortar(email)`.

Os quatro que recebem senha ou geram convite não guardam execuções.

## Trocar um vídeo ou um texto
1. Vídeo gravado: código do YouTube em `escola/videos.json` (ex.: `{"m1-1": "abcdefghijk"}`). Encontro ao vivo: `escola/aovivo.json` com `t`, `quando`, `txt`, `link`, `botao`. Aulão de IA: `escola/auloes.json` (formato no `montar.py`).
2. Textos das aulas: arquivos do projeto, pasta `escola/aulas` (não entram no repositório, que é público). Copiar para `escola/aulas/`.
3. `python3 escola/montar.py`, `CHAVE=... bash escola/fechar.sh`, `bash escola/teste-telas.sh`, enviar e rodar o fluxo de atualizar.
