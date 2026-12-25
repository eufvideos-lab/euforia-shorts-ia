// Fonte única do onboarding: o guia do Rômulo e a apresentação da call leem daqui.
// Prazos aprovados pela diretoria em 25/12/2026: 4 semanas, 2 reuniões.
const PRAZOS_APROVADOS = true;
// O CRM ainda é prévia (25/12/2026). Trocar para true quando ligar as redes de verdade.
const CRM_PRONTO = false;
// A escola está no ar (25/12/2026). Trocar para true quando a direção aprovar o envio do acesso ao cliente.
const ESCOLA_PRONTA = false;
const APRESENTACAO = { slug: '/apresentacao-onboarding-360', previa: 'https://claude.ai/artifact/KwBobVunsKA7pCjnrXQKPA' };

const SEMANAS = [
  { n: 1, nome: 'Conectar', dias: [1, 5], frase: 'Ligamos as suas redes em um lugar só.',
    cliente: ['Entrar no CRM, na escola e nas redes', 'Contar tudo sobre o seu produto', 'Mandar fotos e logo'],
    nos: ['Reunião de Onboarding', 'Entregar o acesso ao CRM e à escola', 'Cadastrar as redes no CRM', 'Organizar as respostas do produto'],
    fecha: 'Cada rede está conectada ou com a pendência anotada, e as 8 perguntas estão respondidas.' },
  { n: 2, nome: 'Preparar', dias: [6, 10], frase: 'O assistente aprende e os perfis ficam prontos.',
    cliente: ['Aprovar os perfis', 'Gravar o primeiro vídeo'],
    nos: ['Ensinar o assistente', 'Arrumar foto, bio e link dos perfis', 'Escrever as primeiras pautas'],
    fecha: 'O cliente aprovou os perfis e o primeiro vídeo está gravado.' },
  { n: 3, nome: 'Testar', dias: [11, 15], frase: 'Você conversa com o assistente antes de todo mundo.',
    cliente: ['Testar o assistente como se fosse um cliente', 'Aprovar o primeiro conteúdo'],
    nos: ['Editar o primeiro conteúdo', 'Reunião de Teste', 'Corrigir o que o teste mostrar'],
    fecha: 'O cliente testou e aprovou o assistente e o primeiro conteúdo.' },
  { n: 4, nome: 'Ativar', dias: [16, 20], frase: 'O conteúdo vai ao ar e o assistente começa a atender.',
    cliente: ['Atender as reuniões marcadas', 'Olhar o CRM todo dia', 'Reconectar uma rede quando a gente avisar'],
    nos: ['Publicar o conteúdo', 'Ligar o assistente, uma rede por vez', 'Acompanhar as primeiras conversas'],
    fecha: 'Uma pessoa real comentou, recebeu a resposta e apareceu no CRM.' },
];

// Pedido da diretoria (25/12/2026): o cliente sabe desde o onboarding que a conexão pode cair.
const RECONEXAO = {
  motivos: ['A senha da conta mudou', 'A autorização da rede venceu', 'A própria rede pediu para entrar de novo, por segurança'],
  para: ['As postagens', 'Os ajustes no perfil', 'As respostas do assistente'],
  passos: ['A gente avisa você no grupo', 'Você entra na conta de novo, no seu aparelho', 'A rede volta, e as publicações guardadas seguem'],
};

const ACESSOS = [
  ['CRM', 'O seu painel do dia a dia', ['As suas redes conectadas', 'As conversas e os contatos', 'As reuniões marcadas']],
  ['Legado Digital', 'A sua escola', ['24 aulas para ler no seu ritmo', 'Aulas em vídeo sobre o seu canal', 'O mesmo login do CRM']],
];

// Modelo único (25/12/2026): só nome, foto e produto mudam de um cliente para o outro.
const PRODUTO_PADRAO = 'Ecossistema 360';
const ENTREGAS = [
  ['CRM próprio', 'Contatos, conversas e reuniões em um lugar só'],
  ['Conteúdo', '4 vídeos por mês, e cada um vira shorts, carrossel e texto'],
  ['Redes ativadas', 'Instagram, WhatsApp, YouTube, TikTok, LinkedIn e blog'],
  ['Assistente no Instagram', 'Responde comentário, direct e story'],
  ['Assistente no WhatsApp', 'Tira as dúvidas e marca a reunião'],
  ['Formação Legado Digital', 'A sua escola, com o mesmo login do CRM'],
];

// Decisão da diretoria (25/12/2026): começamos pela conexão não oficial, sempre em número novo.
const NUMERO = [
  ['Por que um número novo', ['A automação usa o número o dia todo', 'O seu número pessoal fica fora disso', 'As conversas ficam organizadas']],
  ['O risco que existe', ['A conexão pode cair', 'O WhatsApp pode limitar ou bloquear um número com automação']],
  ['Como a gente cuida', ['Só respondemos quem chamou você', 'Nada de mensagem em massa', 'Se cair, a gente avisa e reconecta com você']],
];

// Entregas da manutenção, definidas pela diretoria em 25/12/2026.
const MES = [
  ['4', 'vídeos', 'YouTube'],
  ['12', 'shorts, 3 de cada vídeo', 'Reels com capa, Shorts do YouTube e TikTok'],
  ['4', 'carrosséis, 1 de cada vídeo', 'Instagram e LinkedIn'],
  ['4', 'textos, do roteiro de cada vídeo', 'Blog e LinkedIn'],
];

const REDES = [
  { id: 'instagram', nome: 'Instagram', curto: 'Conta profissional',
    precisa: 'Conta profissional (comercial ou criador de conteúdo).',
    passos: ['Em Conexões, clique em Conectar. Depois, em Entrar agora, ou em Copiar link para mandar ao cliente. O link vale 7 dias.', 'O cliente entra na página do próprio Instagram, no aparelho dele, e autoriza. Peça para deixar todas as permissões marcadas.', 'Confira se o @ é o certo. Se ele entrar com outra conta, o CRM recusa e avisa.'],
    trava: 'A conta é pessoal? No app: Configurações, Tipo de conta e ferramentas, Mudar para conta profissional.' },
  { id: 'whatsapp', nome: 'WhatsApp', curto: 'Um número novo, só para o atendimento',
    precisa: 'Um número novo, só para a automação, com o celular na mão. Nunca o número pessoal nem o que a empresa já usa.',
    passos: ['Mostre a tela 16 e explique o risco. Só siga se ele entendeu.', 'No CRM, clique em Cadastrar e escreva o número novo. Se o WhatsApp já estiver cadastrado, use Editar.', 'Deixe “Ligação comum (padrão)” e marque a caixa “É um número novo, só para o atendimento”. Sem ela, o CRM não conecta.', 'Clique em Conectar. O QR code aparece na tela.', 'No celular do número novo, o cliente abre Aparelhos conectados, toca em Conectar aparelho e aponta a câmera para o código.', 'Se outro número ler o código, o CRM desconecta e avisa. É só repetir com o celular certo.'],
    trava: 'O QR code venceu? Gere outro e tente de novo. Ainda não tem o número novo? Não use outro no lugar. Marque “Falta o cliente” e siga.' },
  { id: 'youtube', nome: 'YouTube', curto: 'Convite de Editor',
    precisa: 'O cliente na conta dona do canal, de preferência no computador.',
    passos: ['Abra o YouTube Studio, Configurações, Permissões.', 'Clique em Convidar e escreva estrategia@euforiamedia.com.br.', 'Escolha a função Editor e salve.'],
    trava: 'Não aparece Permissões? A conta aberta não é a dona do canal. Troque de conta.' },
  { id: 'tiktok', nome: 'TikTok', curto: 'Celular com o app aberto',
    precisa: 'O celular do cliente com o app do TikTok aberto na conta certa.',
    passos: ['Mostre o QR code na tela.', 'O cliente lê o código pelo app do TikTok.', 'Ele confirma a entrada no celular.'],
    trava: 'Não tem TikTok? Marque “Falta a Euforia”: a criação da conta vai para o Escritório.' },
  { id: 'linkedin', nome: 'LinkedIn', curto: 'Perfil ou página da empresa',
    precisa: 'Saber se vamos usar o perfil da pessoa ou a página da empresa.',
    passos: ['O cliente entra na conta dele.', 'Ele autoriza o acesso.', 'Anote se é perfil ou página.'],
    trava: 'Essa autorização vence de tempos em tempos. Avise que um dia vamos pedir para ele entrar de novo.' },
  { id: 'blog', nome: 'Blog', curto: 'Endereço do site',
    precisa: 'O endereço do site e o nome de quem cuida dele.',
    passos: ['Pergunte se já existe site.', 'Anote o endereço.', 'Anote quem tem o acesso.'],
    trava: 'Não tem site? Marque “Falta a Euforia” e siga.' },
];

// Mesma ordem dos campos da tela Assistente do CRM ("O que ele sabe").
const PERGUNTAS = [
  ['O que você vende?', 'O produto principal, um só'],
  ['Para quem é?', 'O tipo de pessoa que mais compra de você'],
  ['Como funciona?', 'Formato, duração e o que está incluído'],
  ['O que a pessoa ganha?', 'A mudança que ela sente depois'],
  ['Que provas você tem?', 'Depoimentos, casos e tempo de experiência'],
  ['O que o assistente nunca pode dizer?', 'Preço, promessas e assuntos proibidos'],
  ['Quando ele chama uma pessoa?', 'E quem da sua equipe atende'],
  ['Quais são as 3 dúvidas mais comuns?', 'E a resposta que você dá para cada uma'],
];
