# Pedido de análise do aplicativo na Meta (rascunho)

Aplicativo: Euforia Automação, com login direto do Instagram. Fontes lidas em 25/12/2026:
[análise](https://developers.facebook.com/documentation/instagram-platform/app-review) e
[avisos automáticos](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup).

## Ordem
1. Verificar a empresa (exigido para produção). Pode ir já.
2. Ligar o @euforiagrupo ao CRM no servidor, com as quatro permissões. A Meta pede pelo menos uma chamada que deu certo em algumas permissões.
3. Gravar um vídeo por permissão, com legendas em inglês.
4. Preencher as configurações: ícone 1024 x 1024, política de privacidade que fale do Instagram, categoria, e-mail comercial.
5. Criar um acesso de teste do CRM para o analista.
6. Enviar e, depois de aprovado, publicar o aplicativo e cadastrar o endereço dos avisos (`comments` e `messages`).

Até a aprovação, os avisos automáticos exigem acesso avançado. O CRM busca comentários e directs a cada minuto (`redes/instagram.js`, `buscar`)
e para sozinho quando o primeiro aviso da Meta chega. A busca olha os 25 posts mais recentes e as 20 conversas mais recentes.

## Textos para o formulário (em inglês)

**What the app does.** Euforia is a customer service tool for businesses that use an Instagram professional account. The business connects its own account with Instagram Login.
Inside the app, its team reads and answers comments and direct messages, books meetings and schedules posts. An assistant suggests or sends replies using only information
the business has registered. Any person can ask for a human at any time.

**instagram_business_basic.** We read the account ID and username after login to show the business which account is connected and to confirm that the right account was authorized.

**instagram_business_manage_comments.** We read comments on the business's own posts. When a comment contains a word chosen by the business, we reply publicly to that comment and send one private reply.
The business sees the comment and the reply inside the conversation screen.

**instagram_business_manage_messages.** We receive direct messages sent to the business and show them in the conversation screen. The team or the assistant replies within the 24-hour window.
When the person asks to talk to someone or asks to stop, the assistant stops and the team is notified. We never start conversations with people who did not contact the business.

**instagram_business_content_publish.** The business approves a photo, carousel or reel in the content screen and picks a time. The app publishes it to the business's own account and shows the result.

## O que cada vídeo precisa mostrar
| Permissão | Cenas |
|---|---|
| Básica | Entrar no CRM, Conexões, Conectar Instagram, tela de autorização, conta conectada com o @ certo |
| Comentários | Outra conta comenta a palavra combinada; a resposta aparece no post e a conversa aparece no CRM |
| Mensagens | A pessoa responde no direct; a conversa entra no CRM; o assistente responde; a equipe assume |
| Publicação | Aprovar um post no Conteúdo, a hora marcada, o post no perfil |
