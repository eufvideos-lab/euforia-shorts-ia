# Sala do Claude (Fábrica ao vivo)

A página `paginas/fabrica-ao-vivo.html` tem a **Sala do Claude**: um robozinho por sessão do Claude
andando entre a biblioteca, a mesa, o terminal, o forno de render, o WhatsApp etc., e o medidor do PC.

- `avisar.py`: gancho do Claude Code (ligado em `.claude/settings.json`). A cada passo manda um rótulo curto
  ("Lendo TAREFA.md", "Renderizando vídeo") e a CPU/memória da máquina. Nunca manda conteúdo de arquivo,
  conversa ou comando, e não trava o Claude (envio em processo separado). Desligar: `SALA_CLAUDE=0`.
- `medidor_pc.py` / `medidor_pc.bat`: deixe aberto no PC para ver CPU, memória e os programas que mais pesam.
  Precisa da senha da ponte em `SHORTS_IA_TOKEN` ou no arquivo `.token` da raiz.
- n8n: fluxo **Fábrica | Sala do Claude (V1)** (`2g1K2jHsT8mP4JOz`), tabela **Fábrica · Sala do Claude**
  (guarda 1 dia). Cópia dos nós em `painel-equipe/fluxos/sala-claude-*.js`.
