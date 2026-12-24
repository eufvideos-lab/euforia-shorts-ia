// Peças que se repetem nos carrosséis dos clientes (levantamento de 24/12/2026, 43 carrosséis entregues):
// numeral grande, bolinha numerada, faixa embaixo da palavra, traço de título, mito x verdade, botão do canal,
// barra de citação, "arraste", brilho no canto, círculo fino. Desenhos nossos, com a cor trocável.
import { ElementoBanco, L, P, B, W, A, VERDE, VERMELHO, mao, letras, larguraTexto, letrasNoArco, estrela } from './elementos-base';

const E: ElementoBanco[] = [];
const el = (cat: string, id: string, nome: string, w: number, h: number, svg: string, c = L, c2 = W, cheio = false) => E.push({ id, nome, cat, w, h, c, c2, svg, ...(cheio ? { cheio: 'esticar' as const } : {}) });

// ---------- Carrossel ----------
const C = 'Carrossel';
el(C, 'car-traco', 'Traço de título', 180, 20, `<rect x="2" y="4" width="176" height="12" rx="6" fill="{c}"/>`);
el(C, 'car-traco-degrade', 'Traço em degradê', 360, 20, `<defs><linearGradient id="g"><stop stop-color="{c}"/><stop offset="1" stop-color="{c}" stop-opacity="0"/></linearGradient></defs><rect x="0" y="5" width="360" height="10" rx="5" fill="url(#g)"/>`);
el(C, 'car-traco-ponto', 'Traço com ponto', 360, 40, `<rect x="0" y="17" width="316" height="6" rx="3" fill="{c}"/><circle cx="338" cy="20" r="14" fill="{c}"/>`);
el(C, 'car-traco-duplo', 'Traço em duas cores', 360, 20, `<rect x="0" y="4" width="120" height="12" rx="6" fill="{c}"/><rect x="132" y="4" width="228" height="12" rx="6" fill="{c2}" opacity=".35"/>`);
el(C, 'car-faixa-baixo', 'Faixa embaixo da palavra', 520, 60, `<rect x="0" y="22" width="520" height="26" rx="3" fill="{c}" opacity=".75"/>`);
el(C, 'car-faixa-marca', 'Marca-texto reto', 520, 110, `<path d="M8 12 L516 4 L510 100 L2 106 Z" fill="{c}"/>`);
el(C, 'car-faixa-suave', 'Marca-texto translúcido', 520, 110, `<path d="M6 18 C 130 6, 390 6, 516 14 L 512 96 C 380 104, 140 108, 4 98 Z" fill="{c}" opacity=".45"/>`, A);
el(C, 'car-citacao', 'Barra de citação', 60, 420, `<rect x="22" y="4" width="14" height="412" rx="7" fill="{c}"/>`);
el(C, 'car-aspas-fina', 'Aspas em contorno', 260, 200, `<path d="M24 180 V108 C24 56 52 26 108 18 L112 46 C84 54 72 72 72 98 H112 V180 Z M148 180 V108 C148 56 176 26 232 18 L236 46 C208 54 196 72 196 98 H236 V180 Z" fill="none" stroke="{c}" stroke-width="8" stroke-linejoin="round"/>`);
el(C, 'car-circulo-canto', 'Círculo fino de canto', 400, 400, `<circle cx="200" cy="200" r="196" fill="none" stroke="{c}" stroke-width="3"/>`);
el(C, 'car-aros-canto', 'Aros de canto', 400, 400, [70, 110, 150, 190].map((r, i) => `<circle cx="200" cy="200" r="${r}" fill="none" stroke="{c}" stroke-width="3" opacity="${1 - i * 0.22}"/>`).join(''));
el(C, 'car-quarto', 'Quarto de círculo', 300, 300, `<path d="M0 0 H300 A300 300 0 0 1 0 300 Z" fill="{c}"/>`);
el(C, 'car-quarto-aros', 'Quarto de círculo em aros', 300, 300, [290, 215, 140].map((r) => `<path d="M${r} 0 A${r} ${r} 0 0 1 0 ${r}" fill="none" stroke="{c}" stroke-width="26"/>`).join(''));
el(C, 'car-brilho-canto', 'Brilho no canto', 1080, 1350, `<defs><radialGradient id="g" cx="1" cy="0" r=".62"><stop stop-color="{c}" stop-opacity=".75"/><stop offset="1" stop-color="{c}" stop-opacity="0"/></radialGradient><radialGradient id="k" cx="0" cy="1" r=".6"><stop stop-color="{c2}" stop-opacity=".45"/><stop offset="1" stop-color="{c2}" stop-opacity="0"/></radialGradient></defs><rect width="1080" height="1350" fill="url(#g)"/><rect width="1080" height="1350" fill="url(#k)"/>`, L, '#2A6F97', true);
el(C, 'car-luz-retrato', 'Luz atrás da pessoa', 800, 800, `<defs><radialGradient id="g"><stop stop-color="{c}" stop-opacity=".85"/><stop offset=".55" stop-color="{c}" stop-opacity=".25"/><stop offset="1" stop-color="{c}" stop-opacity="0"/></radialGradient></defs><rect width="800" height="800" fill="url(#g)"/>`);
el(C, 'car-painel', 'Painel de baixo da capa', 1080, 560, `<path d="M0 40 Q0 0 40 0 H1040 Q1080 0 1080 40 V560 H0 Z" fill="{c}"/>`, '#1E2A3A');
el(C, 'car-painel-diagonal', 'Painel diagonal da capa', 1080, 640, `<path d="M0 160 L1080 30 V640 H0 Z" fill="{c}"/><path d="M-10 147 L1090 15" stroke="{c2}" stroke-width="14"/>`, '#1E2A3A', L);
el(C, 'car-painel-curva', 'Painel em curva da capa', 1080, 620, `<path d="M0 120 C 300 -20, 720 -20, 1080 120 V620 H0 Z" fill="{c}"/>`, '#1E2A3A');
el(C, 'car-moldura-fina', 'Moldura fina do card', 1080, 1350, `<rect x="36" y="36" width="1008" height="1278" fill="none" stroke="{c}" stroke-width="3"/>`, '#C9A24B', W, true);
el(C, 'car-moldura-cantos', 'Moldura com cantos', 1080, 1350, `<path d="M40 180 V40 H180 M900 40 H1040 V180 M1040 1170 V1310 H900 M180 1310 H40 V1170" fill="none" stroke="{c}" stroke-width="8"/>`, L, W, true);
el(C, 'car-botao', 'Botão do canal', 620, 150, `<rect x="4" y="4" width="612" height="142" rx="71" fill="{c}"/><circle cx="76" cy="75" r="44" fill="{c2}"/><path d="M64 53 L98 75 L64 97 Z" fill="{c}" stroke="{c}" stroke-width="5" stroke-linejoin="round"/>`);
el(C, 'car-botao-contorno', 'Botão em contorno', 620, 150, `<rect x="6" y="6" width="608" height="138" rx="20" fill="none" stroke="{c}" stroke-width="6"/>`);
el(C, 'car-botao-seta', 'Botão com seta', 620, 150, `<rect x="4" y="4" width="612" height="142" rx="71" fill="{c}"/><circle cx="541" cy="75" r="54" fill="{c2}"/>` + mao('M518 75 H564 M546 56 L565 75 L546 94', 9));
el(C, 'car-paginas', 'Bolinhas de página', 320, 40, `<rect x="4" y="10" width="64" height="20" rx="10" fill="{c}"/>` + [96, 140, 184, 228, 272].map((x) => `<circle cx="${x}" cy="20" r="10" fill="{c2}" opacity=".45"/>`).join(''));
el(C, 'car-progresso', 'Barra de progresso', 620, 30, `<rect y="8" width="620" height="14" rx="7" fill="{c2}" opacity=".25"/><rect y="8" width="230" height="14" rx="7" fill="{c}"/>`);
el(C, 'car-passos', 'Trilha de 3 passos', 80, 520, `<path d="M40 40 V480" stroke="{c}" stroke-width="5" stroke-dasharray="2 16" stroke-linecap="round"/>` + [40, 260, 480].map((y) => `<circle cx="40" cy="${y}" r="34" fill="{c}"/>`).join('') + letras('1', 40, 56, 46) + letras('2', 40, 276, 46) + letras('3', 40, 496, 46));
el(C, 'car-monograma', 'Círculo para iniciais', 200, 200, `<circle cx="100" cy="100" r="94" fill="{c}"/><circle cx="100" cy="100" r="82" fill="none" stroke="{c2}" stroke-width="3"/>`, '#0F1F3A', '#C9A24B');
el(C, 'car-arraste', 'Arraste →', 420, 80, letras('ARRASTE', 150, 58, 50, '{c}') + mao('M312 40 H400 M372 14 L400 40 L372 66', 10));
el(C, 'car-arraste-botao', 'Arraste (botão)', 460, 120, `<rect x="4" y="4" width="452" height="112" rx="56" fill="{c}"/>` + letras('ARRASTE', 178, 76, 46) + mao('M338 60 H410 M386 36 L410 60 L386 84', 10, '{c2}'));
el(C, 'car-chevrons', 'Setinhas em sequência', 300, 100, [0, 1, 2, 3].map((i) => `<g opacity="${0.25 + i * 0.25}">${mao(`M${26 + i * 66} 16 L${60 + i * 66} 50 L${26 + i * 66} 84`, 14)}</g>`).join(''));
el(C, 'car-divisor', 'Divisor com losango', 620, 40, `<path d="M0 20 H280 M340 20 H620" stroke="{c}" stroke-width="3"/><path d="M310 4 L326 20 L310 36 L294 20 Z" fill="{c}"/>`);
el(C, 'car-divisor-pontos', 'Divisor pontilhado', 620, 20, `<path d="M6 10 H614" stroke="{c}" stroke-width="7" stroke-dasharray="1 19" stroke-linecap="round"/>`);

// ---------- Cartões ----------
const K = 'Cartões';
el(K, 'cartao-contorno', 'Cartão em contorno', 900, 260, `<rect x="4" y="4" width="892" height="252" rx="30" fill="none" stroke="{c}" stroke-width="6"/>`);
el(K, 'cartao-sombra', 'Cartão com sombra', 900, 360, `<defs><filter id="s" x="-10%" y="-10%" width="120%" height="135%"><feDropShadow dx="0" dy="12" stdDeviation="16" flood-opacity=".28"/></filter></defs><rect x="34" y="24" width="832" height="290" rx="34" fill="{c}" filter="url(#s)"/>`, W);
el(K, 'cartao-aba', 'Cartão com aba', 900, 400, `<path d="M4 84 V40 Q4 8 36 8 H300 Q324 8 334 30 L354 76 H864 Q896 76 896 108 V364 Q896 396 864 396 H36 Q4 396 4 364 Z" fill="{c}"/>`, B);
el(K, 'cartao-faixa-topo', 'Cartão com cabeçalho', 900, 440, `<rect x="4" y="4" width="892" height="432" rx="32" fill="{c2}"/><path d="M4 104 V36 Q4 4 36 4 H864 Q896 4 896 36 V104 Z" fill="{c}"/>`, L, B);
el(K, 'cartao-mito', 'Cartão do mito', 900, 240, `<rect x="4" y="4" width="892" height="232" rx="28" fill="{c2}" stroke="{c}" stroke-width="6"/><circle cx="62" cy="58" r="28" fill="{c}"/>` + mao('M51 47 L73 69 M73 47 L51 69', 7, '{c2}') + letras('MITO', 160, 72, 38, '{c}'), VERMELHO, W);
el(K, 'cartao-verdade', 'Cartão da verdade', 900, 240, `<rect x="4" y="4" width="892" height="232" rx="28" fill="{c2}" stroke="{c}" stroke-width="6"/><circle cx="62" cy="58" r="28" fill="{c}"/>` + mao('M49 59 L58 69 L76 48', 7, '{c2}') + letras('VERDADE', 206, 72, 38, '{c}'), VERDE, W);
el(K, 'cartao-antes-depois', 'Antes e depois', 960, 520, `<path d="M4 40 Q4 4 40 4 H476 V516 H40 Q4 516 4 480 Z" fill="{c2}"/><path d="M484 4 H920 Q956 4 956 40 V480 Q956 516 920 516 H484 Z" fill="{c}"/>` + letras('ANTES', 240, 78, 46, W) + letras('DEPOIS', 720, 78, 46, W) + `<circle cx="480" cy="260" r="46" fill="${W}"/><path d="M462 260 H498 M484 244 L500 260 L484 276" fill="none" stroke="{c}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`, L, '#4A4A52');
el(K, 'cartao-tabela', 'Tabela de comparação', 960, 600, `<rect x="4" y="4" width="952" height="592" rx="30" fill="{c2}"/><path d="M4 120 V34 Q4 4 34 4 H926 Q956 4 956 34 V120 Z" fill="{c}"/><path d="M480 4 V596" stroke="#000" stroke-opacity=".15" stroke-width="4"/>` + [238, 357, 476].map((y) => `<path d="M34 ${y} H926" stroke="#000" stroke-opacity=".12" stroke-width="3"/>`).join(''), L, B);
el(K, 'cartao-lista', 'Lista com check', 700, 560, `<rect x="4" y="4" width="692" height="552" rx="32" fill="{c2}"/>` + [90, 215, 340, 465].map((y, i) => `<rect x="50" y="${y - 28}" width="56" height="56" rx="14" fill="{c}"/>${mao(`M63 ${y + 1} L74 ${y + 13} L94 ${y - 11}`, 8, W)}<rect x="140" y="${y - 10}" width="${[460, 380, 430, 320][i]}" height="20" rx="10" fill="#000" opacity=".14"/>`).join(''), VERDE, W);
el(K, 'cartao-notificacao', 'Notificação de celular', 900, 200, `<rect x="4" y="4" width="892" height="192" rx="48" fill="{c2}" fill-opacity=".94"/><rect x="38" y="44" width="112" height="112" rx="28" fill="{c}"/><path d="M80 78 L116 100 L80 122 Z" fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><rect x="186" y="60" width="300" height="24" rx="12" fill="#000" opacity=".75"/><rect x="186" y="112" width="520" height="20" rx="10" fill="#000" opacity=".3"/><rect x="780" y="60" width="74" height="16" rx="8" fill="#000" opacity=".25"/>`, L, W);
el(K, 'cartao-post', 'Post com perfil', 900, 460, `<rect x="4" y="4" width="892" height="452" rx="34" fill="{c2}"/><circle cx="92" cy="92" r="46" fill="{c}"/><circle cx="92" cy="78" r="16" fill="#fff"/><path d="M62 118 C66 98 118 98 122 118" fill="#fff"/><rect x="162" y="62" width="250" height="22" rx="11" fill="#000" opacity=".75"/><rect x="162" y="102" width="160" height="16" rx="8" fill="#000" opacity=".25"/><path d="M430 73 l9 9 l17 -19" fill="none" stroke="#1D9BF0" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`, L, W);
el(K, 'cartao-conversa', 'Conversa de mensagens', 760, 520, `<path d="M20 20 H480 Q520 20 520 60 V130 Q520 170 480 170 H80 Q40 170 40 130 V44 Z" fill="{c2}"/><path d="M740 200 H290 Q250 200 250 240 V330 Q250 370 290 370 H680 Q720 370 720 330 V224 Z" fill="{c}"/><path d="M20 400 H350 Q390 400 390 440 V466 Q390 506 350 506 H80 Q40 506 40 466 V424 Z" fill="{c2}"/>`, '#25D366', W);
el(K, 'cartao-busca', 'Barra de busca', 900, 130, `<rect x="4" y="4" width="892" height="122" rx="61" fill="{c2}" stroke="#000" stroke-opacity=".12" stroke-width="3"/><circle cx="76" cy="60" r="24" fill="none" stroke="{c}" stroke-width="9"/><path d="M94 78 L114 98" stroke="{c}" stroke-width="10" stroke-linecap="round"/>`, L, W);
el(K, 'cartao-player', 'Barra do player', 960, 120, `<rect y="20" width="960" height="12" rx="6" fill="{c2}" opacity=".35"/><rect y="20" width="380" height="12" rx="6" fill="{c}"/><circle cx="380" cy="26" r="18" fill="{c}"/><path d="M24 66 L62 88 L24 110 Z M100 68 h12 v40 h-12 Z M122 68 h12 v40 h-12 Z" fill="{c2}"/><path d="M888 72 h34 M888 72 v14 M922 72 v14 M888 106 h34 M888 106 v-10 M922 106 v-10" fill="none" stroke="{c2}" stroke-width="6"/>`, '#FF0000', W);
el(K, 'cartao-calendario', 'Folha de calendário', 420, 440, `<rect x="4" y="34" width="412" height="402" rx="34" fill="{c2}"/><path d="M4 140 V68 Q4 34 38 34 H382 Q416 34 416 68 V140 Z" fill="{c}"/><rect x="96" y="4" width="24" height="70" rx="12" fill="#2b2b30"/><rect x="300" y="4" width="24" height="70" rx="12" fill="#2b2b30"/>`, L, W);
el(K, 'cartao-ingresso', 'Ingresso / cupom', 760, 280, `<path d="M36 4 H510 A28 28 0 0 0 566 4 H724 Q756 4 756 36 V244 Q756 276 724 276 H566 A28 28 0 0 0 510 276 H36 Q4 276 4 244 V36 Q4 4 36 4 Z" fill="{c}"/><path d="M538 48 V234" stroke="{c2}" stroke-width="5" stroke-dasharray="4 16" stroke-linecap="round"/>`);
el(K, 'cartao-perfil', 'Etiqueta com foto redonda', 700, 150, `<rect x="4" y="4" width="692" height="142" rx="71" fill="{c2}"/><circle cx="75" cy="75" r="58" fill="{c}"/>`, L, W);

// ---------- Números ----------
const N = 'Números';
for (let i = 0; i < 10; i++) el(N, 'num-' + i, 'Número ' + i, 160, 200, letras(String(i), 80, 180, 225, '{c}'));
for (let i = 1; i < 10; i++) el(N, 'num-bola-' + i, 'Bolinha ' + i, 160, 160, `<circle cx="80" cy="80" r="76" fill="{c}"/>` + letras(String(i), 80, 111, 86));
for (let i = 1; i < 6; i++) el(N, 'num-linha-' + i, 'Número ' + i + ' em contorno', 160, 200, letras(String(i), 80, 178, 220, 'none', 0, 'stroke="{c}" stroke-width="2.6"'));
for (let i = 1; i < 6; i++) el(N, 'num-quadro-' + i, 'Quadro 0' + i, 200, 200, `<rect x="4" y="4" width="192" height="192" rx="46" fill="{c}"/>` + letras('0' + i, 100, 136, 100));

// ---------- Selos com texto ----------
const S = 'Selos com texto';
const pilula = (id: string, t: string, c: string, c2 = W, ponto = false) => {
  const lt = larguraTexto(t, 60), w = Math.round(lt + 110 + (ponto ? 50 : 0));
  el(S, id, t, w, 116, `<rect x="4" y="4" width="${w - 8}" height="108" rx="54" fill="{c}"/>` + (ponto ? `<circle cx="66" cy="58" r="15" fill="{c2}"/>` : '') + letras(t, w / 2 + (ponto ? 22 : 0), 80, 60), c, c2);
};
const tarja = (id: string, t: string, c: string, c2 = W) => {
  const lt = larguraTexto(t, 80), w = Math.round(lt + 110);
  el(S, id, t, w, 150, `<g transform="rotate(-3 ${w / 2} 75)"><path d="M14 24 H${w - 6} L${w - 20} 128 H4 Z" fill="{c}"/>${letras(t, w / 2 - 2, 105, 80)}</g>`, c, c2);
};
const carimbo = (id: string, t: string, c: string) => {
  const lt = larguraTexto(t, 80), w = Math.round(lt + 110);
  el(S, id, t + ' (carimbo)', w, 190, `<g transform="rotate(-6 ${w / 2} 95)"><rect x="16" y="32" width="${w - 32}" height="126" rx="16" fill="none" stroke="{c}" stroke-width="9"/><rect x="29" y="45" width="${w - 58}" height="100" rx="9" fill="none" stroke="{c}" stroke-width="3"/>${letras(t, w / 2, 123, 78, '{c}')}</g>`, c);
};
pilula('st-novo', 'NOVO', L); pilula('st-gratis', 'GRÁTIS', VERDE); pilula('st-dica', 'DICA', A, P); pilula('st-link', 'LINK NA BIO', L);
pilula('st-aovivo', 'AO VIVO', VERMELHO, W, true); pilula('st-assista', 'ASSISTA AGORA', '#FF0000', W, true); pilula('st-exclusivo', 'EXCLUSIVO', '#111111', A); pilula('st-parte1', 'PARTE 1', W, P); pilula('st-parte2', 'PARTE 2', W, P); pilula('st-episodio', 'EPISÓDIO NOVO', L);
tarja('st-atencao', 'ATENÇÃO', A, P); tarja('st-importante', 'IMPORTANTE', L); tarja('st-cuidado', 'CUIDADO!', VERMELHO); tarja('st-salve', 'SALVE ESTE POST', L); tarja('st-comente', 'COMENTE AQUI', '#111111', A); tarja('st-compartilhe', 'COMPARTILHE', '#111111'); tarja('st-passo', 'PASSO A PASSO', L); tarja('st-urgente', 'URGENTE', VERMELHO);
carimbo('st-errado', 'ERRADO', VERMELHO); carimbo('st-certo', 'CERTO', VERDE); carimbo('st-mito', 'MITO', VERMELHO); carimbo('st-verdade', 'VERDADE', VERDE); carimbo('st-aprovado', 'APROVADO', VERDE); carimbo('st-proibido', 'PROIBIDO', VERMELHO);
const redondo = (id: string, nome: string, t: string, miolo: string, c = L, c2 = W) => el(S, id, nome, 400, 400, `<circle cx="200" cy="200" r="194" fill="{c}"/><circle cx="200" cy="200" r="112" fill="none" stroke="{c2}" stroke-width="4"/>${letrasNoArco(t, 200, 200, 136, 38)}${miolo}`, c, c2);
redondo('sr-assista', 'Selo redondo: assista ao vídeo completo', 'ASSISTA AO VÍDEO COMPLETO • ', `<path d="M172 150 L252 200 L172 250 Z" fill="{c2}" stroke="{c2}" stroke-width="12" stroke-linejoin="round"/>`);
redondo('sr-arraste', 'Selo redondo: arraste para o lado', 'ARRASTE PARA O LADO • ', mao('M146 200 H252 M214 158 L256 200 L214 242', 18, '{c2}'), P);
redondo('sr-salve', 'Selo redondo: salve para ver depois', 'SALVE PARA VER DEPOIS • ', `<path d="M160 138 H240 V262 L200 230 L160 262 Z" fill="{c2}" stroke="{c2}" stroke-width="10" stroke-linejoin="round"/>`);
redondo('sr-garantia', 'Selo redondo: conteúdo exclusivo', 'CONTEÚDO EXCLUSIVO • ', `<path d="${estrela(200, 200, 74, 32, 5)}" fill="{c2}" stroke="{c2}" stroke-width="8" stroke-linejoin="round"/>`, '#111111', '#E3B84E');

export const DE_CARROSSEL = E;
