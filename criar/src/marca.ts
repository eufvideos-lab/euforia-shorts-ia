// Identidade do Grupo Euforia e listas que o editor usa (formatos, fontes, cores).
export const COR = {
  preto: '#050505',
  offwhite: '#F2EFEA',
  laranja: '#FF6518',
  brasa: '#C2410C',
};

export type Formato = { id: string; nome: string; w: number; h: number; grupo: string };

export const FORMATOS: Formato[] = [
  { id: 'thumb', nome: 'Thumb do YouTube', w: 1920, h: 1080, grupo: 'YouTube' },
  { id: 'banner', nome: 'Banner do canal', w: 2560, h: 1440, grupo: 'YouTube' },
  { id: 'capa-short', nome: 'Capa de Short / Reels', w: 1080, h: 1920, grupo: 'Vertical' },
  { id: 'story', nome: 'Story', w: 1080, h: 1920, grupo: 'Vertical' },
  { id: 'carrossel', nome: 'Carrossel / Post 4:5', w: 1080, h: 1350, grupo: 'Instagram' },
  { id: 'quadrado', nome: 'Post quadrado', w: 1080, h: 1080, grupo: 'Instagram' },
  { id: 'perfil', nome: 'Foto de perfil', w: 800, h: 800, grupo: 'Instagram' },
  { id: 'a4', nome: 'Folha A4 (PDF)', w: 1240, h: 1754, grupo: 'Documento' },
];

export const FONTES: { nome: string; pesos: number[]; tipo: string }[] = [
  { nome: 'Archivo', pesos: [400, 500, 600, 700, 800, 900], tipo: 'Euforia' },
  { nome: 'Inter', pesos: [400, 500, 600, 700, 800, 900], tipo: 'Euforia' },
  { nome: 'Archivo Black', pesos: [400], tipo: 'Impacto' },
  { nome: 'Anton', pesos: [400], tipo: 'Impacto' },
  { nome: 'Bebas Neue', pesos: [400], tipo: 'Impacto' },
  { nome: 'Oswald', pesos: [400, 600, 700], tipo: 'Impacto' },
  { nome: 'Barlow Condensed', pesos: [500, 700, 800, 900], tipo: 'Impacto' },
  { nome: 'League Spartan', pesos: [400, 700, 900], tipo: 'Impacto' },
  { nome: 'Montserrat', pesos: [400, 600, 700, 800, 900], tipo: 'Moderna' },
  { nome: 'Poppins', pesos: [400, 600, 700, 800, 900], tipo: 'Moderna' },
  { nome: 'Bricolage Grotesque', pesos: [400, 700, 800], tipo: 'Moderna' },
  { nome: 'Raleway', pesos: [400, 700, 900], tipo: 'Moderna' },
  { nome: 'Roboto', pesos: [400, 700, 900], tipo: 'Moderna' },
  { nome: 'Open Sans', pesos: [400, 700, 800], tipo: 'Moderna' },
  { nome: 'Playfair Display', pesos: [400, 700, 900], tipo: 'Elegante' },
  { nome: 'Cormorant Garamond', pesos: [500, 700], tipo: 'Elegante' },
  { nome: 'DM Serif Display', pesos: [400], tipo: 'Elegante' },
  { nome: 'Lora', pesos: [400, 700], tipo: 'Elegante' },
  { nome: 'Caveat', pesos: [400, 700], tipo: 'Escrita' },
  { nome: 'Dancing Script', pesos: [400, 700], tipo: 'Escrita' },
  { nome: 'Permanent Marker', pesos: [400], tipo: 'Escrita' },
];

export const CORES_PADRAO = [
  COR.preto, '#1A1A1A', '#3A3A3A', '#8A8A8A', '#FFFFFF', COR.offwhite,
  COR.laranja, COR.brasa, '#FFB020', '#FFE14D', '#E11D48', '#7C3AED',
  '#2563EB', '#0EA5E9', '#10B981', '#065F46', '#1E3A8A', '#F472B6',
];
