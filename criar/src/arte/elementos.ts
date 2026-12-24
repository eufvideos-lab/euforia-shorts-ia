// Banco de elementos da Euforia: vetores próprios (nada de terceiros), com a cor trocável.
// Cada elemento é um SVG com {c} (cor principal) e {c2} (cor de apoio). Vira imagem na arte
// e guarda o desenho em `vetor`, para trocar a cor depois sem perder qualidade.

import { ElementoBanco, L, P, B, W, A, mao } from './elementos-base';
import { DE_CARROSSEL } from './elementos-carrossel';
import { PREMIUM } from './elementos-premium';
import { ICONES } from './elementos-icones';
import { REDES_SOCIAIS, BARRAS_REDES } from './elementos-redes';
import { VIRAIS } from './elementos-virais';
import { pintar } from './pintura';

export type { ElementoBanco };

const E: ElementoBanco[] = [
  // ---------- Setas ----------
  { id: 'seta-curva', nome: 'Seta curva à mão', cat: 'Setas', w: 300, h: 220, c: L, c2: W, svg: mao('M24 190 C 60 80, 160 40, 262 52') + mao('M222 22 L 266 52 L 230 92') },
  { id: 'seta-laco', nome: 'Seta com laço', cat: 'Setas', w: 320, h: 220, c: L, c2: W, svg: mao('M20 170 C 70 170, 110 120, 100 80 C 92 46, 52 52, 60 86 C 70 128, 160 150, 290 96') + mao('M248 74 L 292 95 L 262 136') },
  { id: 'seta-baixo', nome: 'Seta para baixo à mão', cat: 'Setas', w: 160, h: 300, c: L, c2: W, svg: mao('M84 18 C 60 90, 104 170, 78 262', 11) + mao('M40 222 L 78 268 L 122 228', 11) },
  { id: 'seta-reta', nome: 'Seta reta', cat: 'Setas', w: 360, h: 120, c: L, c2: W, svg: `<path d="M10 48 H 250 V 14 L 350 60 L 250 106 V 72 H 10 Z" fill="{c}"/>` },
  { id: 'seta-fina', nome: 'Seta fina', cat: 'Setas', w: 360, h: 90, c: W, c2: L, svg: mao('M14 45 H 336', 8) + mao('M300 14 L 340 45 L 300 76', 8) },
  { id: 'seta-redonda', nome: 'Seta no círculo', cat: 'Setas', w: 200, h: 200, c: L, c2: W, svg: `<circle cx="100" cy="100" r="96" fill="{c}"/><path d="M62 100 H 134 M108 70 L 138 100 L 108 130" fill="none" stroke="{c2}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>` },
  { id: 'setas-duplas', nome: 'Setas duplas »', cat: 'Setas', w: 240, h: 160, c: L, c2: W, svg: mao('M30 30 L 100 80 L 30 130', 18) + mao('M120 30 L 190 80 L 120 130', 18) },

  // ---------- Marcações (para destacar) ----------
  { id: 'circulo-mao', nome: 'Círculo à mão', cat: 'Marcações', w: 420, h: 220, c: L, c2: W, svg: mao('M330 34 C 250 8, 60 18, 26 98 C 0 168, 150 210, 280 194 C 390 180, 420 110, 370 62 C 330 26, 230 20, 170 26', 9) },
  { id: 'sublinhado', nome: 'Sublinhado à mão', cat: 'Marcações', w: 420, h: 70, c: L, c2: W, svg: mao('M12 40 C 110 20, 250 18, 408 34', 12) },
  { id: 'sublinhado-duplo', nome: 'Sublinhado duplo', cat: 'Marcações', w: 420, h: 90, c: L, c2: W, svg: mao('M12 30 C 120 14, 260 14, 408 26', 10) + mao('M50 66 C 150 54, 280 54, 380 62', 10) },
  { id: 'pincel', nome: 'Pincelada (marca-texto)', cat: 'Marcações', w: 520, h: 120, c: L, c2: W, svg: `<path d="M18 30 C 120 14, 380 10, 506 24 C 512 40, 500 54, 510 70 C 400 92, 140 104, 14 96 C 22 76, 6 52, 18 30 Z" fill="{c}"/><path d="M40 92 C 160 100, 330 96, 470 82" fill="none" stroke="{c}" stroke-width="5" stroke-linecap="round" opacity=".55"/>` },
  { id: 'x-mao', nome: 'X (errado)', cat: 'Marcações', w: 200, h: 200, c: '#E5322D', c2: W, svg: mao('M38 36 C 90 90, 120 120, 164 166', 20) + mao('M166 34 C 110 90, 80 120, 36 168', 20) },
  { id: 'check-mao', nome: 'Certo (check)', cat: 'Marcações', w: 220, h: 180, c: '#22B35E', c2: W, svg: mao('M24 96 L 84 154 L 198 26', 22) },
  { id: 'check-circulo', nome: 'Check no círculo', cat: 'Marcações', w: 200, h: 200, c: '#22B35E', c2: W, svg: `<circle cx="100" cy="100" r="96" fill="{c}"/><path d="M56 102 L 88 134 L 146 70" fill="none" stroke="{c2}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>` },
  { id: 'x-circulo', nome: 'X no círculo', cat: 'Marcações', w: 200, h: 200, c: '#E5322D', c2: W, svg: `<circle cx="100" cy="100" r="96" fill="{c}"/><path d="M66 66 L 134 134 M134 66 L 66 134" fill="none" stroke="{c2}" stroke-width="16" stroke-linecap="round"/>` },
  { id: 'brilhos', nome: 'Brilhos (destaque)', cat: 'Marcações', w: 200, h: 200, c: A, c2: W, svg: `<path d="M100 10 C 108 70, 130 92, 190 100 C 130 108, 108 130, 100 190 C 92 130, 70 108, 10 100 C 70 92, 92 70, 100 10 Z" fill="{c}"/>` },
  { id: 'tracos-atencao', nome: 'Traços de atenção', cat: 'Marcações', w: 200, h: 160, c: L, c2: W, svg: mao('M100 18 V 62', 14) + mao('M34 52 L 62 84', 14) + mao('M166 52 L 138 84', 14) },
  { id: 'exclamacao', nome: 'Exclamação', cat: 'Marcações', w: 120, h: 260, c: L, c2: W, svg: `<path d="M34 14 H 86 L 76 176 H 44 Z" fill="{c}"/><circle cx="60" cy="226" r="26" fill="{c}"/>` },
  { id: 'interrogacao', nome: 'Interrogação', cat: 'Marcações', w: 180, h: 260, c: L, c2: W, svg: `<path d="M30 74 C 30 30, 70 10, 96 10 C 140 10, 166 40, 166 72 C 166 120, 112 124, 112 170" fill="none" stroke="{c}" stroke-width="34" stroke-linecap="round"/><circle cx="112" cy="228" r="24" fill="{c}"/>` },

  // ---------- Selos e etiquetas (o texto vai por cima, editável) ----------
  { id: 'selo-estrela', nome: 'Selo estourado', cat: 'Selos', w: 300, h: 300, c: L, c2: W, svg: (() => { let d = ''; for (let i = 0; i < 32; i++) { const r = i % 2 ? 128 : 148, a = (i / 32) * Math.PI * 2; d += (i ? 'L' : 'M') + (150 + r * Math.cos(a)).toFixed(1) + ' ' + (150 + r * Math.sin(a)).toFixed(1) + ' '; } return `<path d="${d}Z" fill="{c}"/>`; })() },
  { id: 'selo-circulo', nome: 'Selo com borda', cat: 'Selos', w: 300, h: 300, c: L, c2: W, svg: `<circle cx="150" cy="150" r="146" fill="{c}"/><circle cx="150" cy="150" r="124" fill="none" stroke="{c2}" stroke-width="4" stroke-dasharray="2 10" stroke-linecap="round"/>` },
  { id: 'etiqueta', nome: 'Etiqueta arredondada', cat: 'Selos', w: 420, h: 120, c: L, c2: W, svg: `<rect x="4" y="4" width="412" height="112" rx="56" fill="{c}"/>` },
  { id: 'etiqueta-contorno', nome: 'Etiqueta contorno', cat: 'Selos', w: 420, h: 120, c: W, c2: L, svg: `<rect x="6" y="6" width="408" height="108" rx="54" fill="none" stroke="{c}" stroke-width="8"/>` },
  { id: 'faixa', nome: 'Faixa (fita)', cat: 'Selos', w: 520, h: 150, c: L, c2: '#C2410C', svg: `<path d="M4 40 H 70 V 130 H 4 L 30 85 Z M516 40 H 450 V 130 H 516 L 490 85 Z" fill="{c2}"/><path d="M60 20 H 460 V 110 H 60 Z" fill="{c}"/><path d="M60 110 L 70 130 V 110 Z M460 110 L 450 130 V 110 Z" fill="#000" opacity=".35"/>` },
  { id: 'tarja-inclinada', nome: 'Tarja inclinada', cat: 'Selos', w: 520, h: 130, c: L, c2: W, svg: `<path d="M30 10 H 512 L 490 120 H 8 Z" fill="{c}"/>` },
  { id: 'ao-vivo', nome: 'Ponto "ao vivo"', cat: 'Selos', w: 120, h: 120, c: '#E5322D', c2: W, svg: `<circle cx="60" cy="60" r="56" fill="{c}" opacity=".25"/><circle cx="60" cy="60" r="34" fill="{c}"/>` },
  { id: 'numero-circulo', nome: 'Círculo para número', cat: 'Selos', w: 200, h: 200, c: L, c2: W, svg: `<circle cx="100" cy="100" r="96" fill="{c}"/>` },

  // ---------- Balões de fala ----------
  { id: 'balao', nome: 'Balão de fala', cat: 'Balões', w: 420, h: 300, c: W, c2: P, svg: `<path d="M40 16 H 380 C 400 16, 412 28, 412 48 V 196 C 412 216, 400 228, 380 228 H 150 L 76 288 L 92 228 H 40 C 20 228, 8 216, 8 196 V 48 C 8 28, 20 16, 40 16 Z" fill="{c}"/>` },
  { id: 'balao-redondo', nome: 'Balão redondo', cat: 'Balões', w: 400, h: 320, c: W, c2: P, svg: `<path d="M200 14 C 310 14, 392 72, 392 146 C 392 220, 310 278, 200 278 C 176 278, 152 275, 130 269 L 50 308 L 76 246 C 34 220, 8 186, 8 146 C 8 72, 90 14, 200 14 Z" fill="{c}"/>` },
  { id: 'balao-pensamento', nome: 'Balão de pensamento', cat: 'Balões', w: 420, h: 320, c: W, c2: P, svg: `<ellipse cx="220" cy="130" rx="190" ry="118" fill="{c}"/><circle cx="84" cy="262" r="26" fill="{c}"/><circle cx="40" cy="302" r="14" fill="{c}"/>` },
  { id: 'aspas', nome: 'Aspas grandes', cat: 'Balões', w: 240, h: 180, c: L, c2: W, svg: `<path d="M20 170 V 100 C 20 50, 46 18, 100 10 L 106 36 C 76 46, 64 66, 64 92 H 104 V 170 Z M136 170 V 100 C 136 50, 162 18, 216 10 L 222 36 C 192 46, 180 66, 180 92 H 220 V 170 Z" fill="{c}"/>` },
  { id: 'chat', nome: 'Mensagem (chat)', cat: 'Balões', w: 420, h: 200, c: '#25D366', c2: W, svg: `<path d="M30 10 H 390 C 406 10, 414 18, 414 34 V 150 C 414 166, 406 174, 390 174 H 60 L 10 196 L 22 160 C 14 156, 8 150, 8 140 V 34 C 8 18, 16 10, 30 10 Z" fill="{c}"/>` },

  // ---------- YouTube e redes ----------
  { id: 'play', nome: 'Botão play', cat: 'YouTube e redes', w: 280, h: 200, c: '#FF0000', c2: W, svg: `<rect x="4" y="4" width="272" height="192" rx="48" fill="{c}"/><path d="M112 62 L 186 100 L 112 138 Z" fill="{c2}"/>` },
  { id: 'inscrever', nome: 'Botão inscrever-se', cat: 'YouTube e redes', w: 460, h: 130, c: '#FF0000', c2: W, svg: `<rect x="4" y="4" width="452" height="122" rx="61" fill="{c}"/><path d="M58 40 V 90 L 100 65 Z" fill="{c2}"/>` },
  { id: 'sino', nome: 'Sino de notificação', cat: 'YouTube e redes', w: 200, h: 220, c: A, c2: W, svg: `<path d="M100 20 C 60 20, 40 50, 40 92 V 140 L 18 172 H 182 L 160 140 V 92 C 160 50, 140 20, 100 20 Z" fill="{c}"/><path d="M76 186 C 80 204, 92 212, 100 212 C 108 212, 120 204, 124 186 Z" fill="{c}"/><path d="M28 52 C 20 70, 18 86, 20 102 M172 52 C 180 70, 182 86, 180 102" fill="none" stroke="{c}" stroke-width="10" stroke-linecap="round"/>` },
  { id: 'like', nome: 'Joinha (like)', cat: 'YouTube e redes', w: 220, h: 220, c: W, c2: L, svg: `<path d="M20 98 H 62 V 200 H 20 Z" fill="{c}"/><path d="M76 96 L 112 30 C 118 18, 140 18, 144 36 C 148 52, 140 74, 134 92 H 186 C 204 92, 212 108, 206 122 L 182 186 C 178 196, 170 202, 158 202 H 76 Z" fill="{c}"/>` },
  { id: 'coracao', nome: 'Coração', cat: 'YouTube e redes', w: 220, h: 200, c: '#FF3040', c2: W, svg: `<path d="M110 190 C 40 140, 8 104, 8 64 C 8 32, 32 10, 62 10 C 84 10, 100 22, 110 40 C 120 22, 136 10, 158 10 C 188 10, 212 32, 212 64 C 212 104, 180 140, 110 190 Z" fill="{c}"/>` },
  { id: 'comentario', nome: 'Comentário', cat: 'YouTube e redes', w: 220, h: 200, c: W, c2: L, svg: `<path d="M28 14 H 192 C 204 14, 210 20, 210 32 V 132 C 210 144, 204 150, 192 150 H 90 L 40 188 L 50 150 H 28 C 16 150, 10 144, 10 132 V 32 C 10 20, 16 14, 28 14 Z" fill="none" stroke="{c}" stroke-width="14" stroke-linejoin="round"/>` },
  { id: 'compartilhar', nome: 'Compartilhar', cat: 'YouTube e redes', w: 220, h: 200, c: W, c2: L, svg: `<path d="M130 20 L 210 92 L 130 164 V 124 C 70 124, 36 144, 10 184 C 18 118, 54 66, 130 60 Z" fill="{c}"/>` },
  { id: 'salvar', nome: 'Salvar', cat: 'YouTube e redes', w: 160, h: 210, c: W, c2: L, svg: `<path d="M16 14 H 144 V 196 L 80 150 L 16 196 Z" fill="none" stroke="{c}" stroke-width="14" stroke-linejoin="round"/>` },
  { id: 'cursor', nome: 'Cursor (clique)', cat: 'YouTube e redes', w: 180, h: 220, c: W, c2: P, svg: `<path d="M20 10 L 160 130 L 96 136 L 132 200 L 104 214 L 68 150 L 20 190 Z" fill="{c}" stroke="{c2}" stroke-width="8" stroke-linejoin="round"/>` },
  { id: 'arrastar', nome: 'Arraste para o lado', cat: 'YouTube e redes', w: 360, h: 120, c: W, c2: L, svg: `<rect x="4" y="4" width="352" height="112" rx="56" fill="none" stroke="{c}" stroke-width="6"/><path d="M236 60 H 316 M290 34 L 318 60 L 290 86" fill="none" stroke="{c}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>` },

  // ---------- Molduras ----------
  { id: 'moldura-circulo', nome: 'Aro para foto redonda', cat: 'Molduras', w: 400, h: 400, c: L, c2: W, svg: `<circle cx="200" cy="200" r="190" fill="none" stroke="{c}" stroke-width="14"/><circle cx="200" cy="200" r="168" fill="none" stroke="{c}" stroke-width="3" opacity=".5"/>` },
  { id: 'cantos', nome: 'Cantoneiras', cat: 'Molduras', w: 600, h: 400, c: L, c2: W, svg: mao('M10 90 V 10 H 90 M510 10 H 590 V 90 M590 310 V 390 H 510 M90 390 H 10 V 310', 12) },
  { id: 'moldura-celular', nome: 'Celular', cat: 'Molduras', w: 300, h: 600, c: P, c2: '#2A2A2E', svg: `<rect x="6" y="6" width="288" height="588" rx="46" fill="none" stroke="{c}" stroke-width="12"/><rect x="110" y="22" width="80" height="20" rx="10" fill="{c}"/>` },
  { id: 'janela', nome: 'Janela de navegador', cat: 'Molduras', w: 640, h: 420, c: '#1C1C20', c2: W, svg: `<rect x="4" y="4" width="632" height="412" rx="22" fill="none" stroke="{c}" stroke-width="8"/><path d="M4 26 C 4 14, 14 4, 26 4 H 614 C 626 4, 636 14, 636 26 V 56 H 4 Z" fill="{c}"/><circle cx="34" cy="30" r="9" fill="#FF5F57"/><circle cx="62" cy="30" r="9" fill="#FEBC2E"/><circle cx="90" cy="30" r="9" fill="#28C840"/>` },

  // ---------- Fundos e texturas ----------
  { id: 'pontos', nome: 'Grade de pontos', cat: 'Fundos', w: 300, h: 300, c: L, c2: W, svg: (() => { let s = ''; for (let y = 20; y < 300; y += 40) for (let x = 20; x < 300; x += 40) s += `<circle cx="${x}" cy="${y}" r="5" fill="{c}"/>`; return s; })() },
  { id: 'ondas', nome: 'Linhas onduladas', cat: 'Fundos', w: 400, h: 140, c: L, c2: W, svg: [20, 60, 100].map((y) => mao(`M10 ${y} C 60 ${y - 18}, 90 ${y + 18}, 140 ${y} S 220 ${y - 18}, 270 ${y} S 350 ${y + 18}, 390 ${y}`, 8)).join('') },
  { id: 'mais', nome: 'Sinais de +', cat: 'Fundos', w: 300, h: 200, c: L, c2: W, svg: [[40, 40], [160, 70], [260, 30], [90, 150], [230, 160]].map(([x, y]) => mao(`M${x - 14} ${y} H ${x + 14} M${x} ${y - 14} V ${y + 14}`, 7)).join('') },
  { id: 'blob', nome: 'Forma orgânica', cat: 'Fundos', w: 400, h: 380, c: L, c2: W, svg: `<path d="M206 12 C 296 4, 384 66, 390 158 C 396 252, 336 352, 236 368 C 132 384, 26 330, 12 230 C -2 132, 96 20, 206 12 Z" fill="{c}"/>` },
  { id: 'meio-circulo', nome: 'Meio círculo', cat: 'Fundos', w: 400, h: 200, c: L, c2: W, svg: `<path d="M0 200 A 200 200 0 0 1 400 200 Z" fill="{c}"/>` },
  { id: 'listras', nome: 'Listras diagonais', cat: 'Fundos', w: 300, h: 300, c: L, c2: W, svg: `<defs><clipPath id="q"><rect width="300" height="300" rx="20"/></clipPath></defs><g clip-path="url(#q)">${Array.from({ length: 12 }, (_, i) => `<path d="M${i * 50 - 300} 300 L ${i * 50} 0" stroke="{c}" stroke-width="14"/>`).join('')}</g>` },

  // ---------- Euforia ----------
  { id: 'marca-barras', nome: 'Marca Euforia (3 barras)', cat: 'Euforia', w: 300, h: 240, c: L, c2: W, svg: `<rect x="10" y="14" width="250" height="52" rx="10" fill="{c}"/><rect x="40" y="94" width="250" height="52" rx="10" fill="{c}"/><rect x="10" y="174" width="250" height="52" rx="10" fill="{c}"/>` },
  { id: 'cartao-vidro', nome: 'Cartão translúcido', cat: 'Euforia', w: 600, h: 360, c: W, c2: L, svg: `<rect x="4" y="4" width="592" height="352" rx="36" fill="{c}" fill-opacity=".14" stroke="{c}" stroke-opacity=".45" stroke-width="3"/>` },
  { id: 'cartao-numero', nome: 'Cartão com faixa', cat: 'Euforia', w: 600, h: 360, c: B, c2: L, svg: `<rect x="4" y="4" width="592" height="352" rx="28" fill="{c}"/><rect x="4" y="4" width="22" height="352" rx="11" fill="{c2}"/>` },
];

export const ELEMENTOS: ElementoBanco[] = [...REDES_SOCIAIS, ...BARRAS_REDES, ...VIRAIS, ...DE_CARROSSEL, ...PREMIUM, ...E, ...ICONES];
export const CATEGORIAS = [...new Set(ELEMENTOS.map((e) => e.cat))];

// c e c2 aceitam cor lisa (#hex) ou degradê (ver pintura.ts)
export const svgDoElemento = (e: { svg: string; w: number; h: number }, c: string, c2: string) => pintar(e.svg, e.w, e.h, c, c2);

export const svgParaSrc = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

// miniaturas da aba Elementos: guardadas, para não redesenhar o banco inteiro a cada clique
const guardadas = new Map<string, string>();
export function miniatura(e: ElementoBanco, c: string, c2: string) {
  const k = e.id + c + c2;
  let v = guardadas.get(k);
  if (!v) {
    if (guardadas.size > 3000) guardadas.clear();
    guardadas.set(k, (v = svgParaSrc(svgDoElemento(e, c, c2))));
  }
  return v;
}
