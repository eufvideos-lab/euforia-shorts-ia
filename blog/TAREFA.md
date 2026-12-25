# Rotina: Máquina de Blogs (Grupo Euforia, 24/12/2026)

Pedido do Henrique (24/12/2026): uma máquina que cria o blog do cliente e escreve os posts a partir das gravações, para
oferecer aos clientes. Está DESLIGADA: nenhuma rotina agendada, nenhum site conectado.

Este repositório é público. Texto, transcrição e foto de cliente ficam só em `/mnt/project-files/blogs/<cliente>/`.

## 1. Blog novo (uma vez por cliente)
1. Crie `/mnt/project-files/blogs/<cliente>/` com `posts/`, `fontes/` e `imagens/`.
2. Copie `blog/exemplo/blog.json` e preencha com a ficha do cliente: nome, endereço, cores, fonte, foto, uma frase dele,
   minibiografia (só o que está confirmado), chamada com link, `area` e `aviso` se for saúde, direito ou finanças.

## 2. Posts
1. Escolha o vídeo do canal que ainda não virou post e pegue a transcrição sem custo: legenda automática do YouTube, no
   painel "Mostrar transcrição", ou o `palavras.txt` que as máquinas de vídeo já gravaram. Salve inteira em `fontes/`.
2. Escreva `posts/AAAA-MM-DD-apelido.md` seguindo `blog/prompts/escrever_post.md`.
3. Capa: `python3 blog/post.py capas <pasta>` baixa a thumb quando `imagem` é um endereço de capa do YouTube.
4. `python3 blog/conferir.py <pasta>` até não sobrar ERRO. Corrija o texto; não libere número em `numeros_ok` sem confirmar.

## 3. Aprovação
1. `python3 blog/montar.py <pasta> <saída> --previa` monta a prévia, fora do Google.
2. Mostre ao Henrique. Só depois do OK dele: `python3 blog/post.py aprovar <pasta> <slug> --por "Henrique"`.
   Se o texto mudar, a aprovação cai e precisa de novo OK.

## 4. Publicação
Decisão do Henrique (24/12/2026): o blog fica sempre no domínio do cliente, nunca em grupoeuforia.com.br.
- Cliente com WordPress: `python3 blog/publicar.py <pasta> --simular`, depois sem opção (rascunho) ou com `--agendar`
  (o próprio WordPress publica no dia, então dá para deixar semanas prontas). Post que já existe no site nunca é alterado.
- Cliente sem site: `python3 blog/montar.py <pasta> <saída>` gera o site pronto para `blog.dominio-do-cliente`.
  Falta montar a hospedagem no servidor e o cliente apontar o endereço (DNS).
- A senha de aplicativo do WordPress é guardada pelo Henrique no cofre de segredos do ambiente. Nunca em arquivo, no
  Notion ou na conversa.

## Teste
`python3 blog/testes/teste_blog.py` (sem internet; usa um WordPress falso)
