// ─────────────────────────────────────────────────────────────────────────────
// Expansão do mapa (Prompt 07) — parâmetros centralizados.
//
// O mapa cresce em setores ao redor da praça inicial (mista). Cada setor é
// uma expansão comprável com 3 lotes novos + caminhos/pracinha próprios.
// A identidade do setor NÃO obriga posição: qualquer loja pode ocupar
// qualquer lote livre desbloqueado; quem combina a categoria com o setor
// ganha o bônus real abaixo (vendas + satisfação), aplicado na economia.
//
// Pavimentos futuros: todo setor/lote carrega `floor` (0 = térreo). Quando
// andares entrarem, novos setores verticais serão registros com floor > 0
// ligados por escadas/elevadores — nenhuma premissa atual impede isso.
// ─────────────────────────────────────────────────────────────────────────────

/** Bônus de setor: loja da categoria do setor vende mais e agrada mais. */
export const SECTOR_BONUS = {
  salesPercent: 12, // +% sobre as vendas da loja
  satisfactionPoints: 4, // pontos de satisfação (0–100)
};

/** XP concedido por expansão desbloqueada (previsto desde o Prompt 06). */
export const EXPANSION_XP = 150;

/**
 * Setores do mapa. `rect` é a área do setor (centro + tamanho) usada para
 * cerca/floresta do bloqueio, prévia pulsante, câmera e limites.
 * `categories` são as categorias com bônus no setor (praça inicial: nenhuma,
 * é mista). `floor` prepara pavimentos futuros.
 */
export const SECTORS = [
  {
    id: 'praca-inicial',
    name: 'Praça Inicial',
    shortName: 'Praça',
    identity: 'Praça mista',
    categories: [],
    floor: 0,
    rect: { x: 0, z: 1, w: 54, d: 54 },
    camera: { x: 0, z: 0, distance: 62 },
    accent: '#e2603f',
  },
  {
    id: 'expansao-oeste',
    name: 'Setor Oeste',
    shortName: 'Oeste',
    identity: 'Alimentação',
    categories: ['alimentacao'],
    floor: 0,
    rect: { x: -39, z: 0, w: 22, d: 48 },
    camera: { x: -36, z: 0, distance: 58 },
    accent: '#e2603f',
  },
  {
    id: 'expansao-leste',
    name: 'Setor Leste',
    shortName: 'Leste',
    identity: 'Moda e Casa',
    categories: ['moda', 'casa'],
    floor: 0,
    rect: { x: 39, z: 0, w: 22, d: 48 },
    camera: { x: 36, z: 0, distance: 58 },
    accent: '#c94f7c',
  },
  {
    id: 'expansao-norte',
    name: 'Setor Norte',
    shortName: 'Norte',
    identity: 'Beleza e Saúde',
    categories: ['beleza', 'saude'],
    floor: 0,
    rect: { x: 0, z: -36, w: 56, d: 20 },
    camera: { x: 0, z: -34, distance: 60 },
    accent: '#9b5de5',
  },
  {
    id: 'expansao-noroeste',
    name: 'Setor Noroeste',
    shortName: 'Noroeste',
    identity: 'Tecnologia',
    categories: ['tecnologia'],
    floor: 0,
    rect: { x: -38, z: -58, w: 28, d: 24 },
    camera: { x: -38, z: -56, distance: 56 },
    accent: '#2e6fd8',
  },
  {
    id: 'expansao-nordeste',
    name: 'Setor Nordeste',
    shortName: 'Nordeste',
    identity: 'Lazer e Serviços',
    categories: ['lazer', 'servicos'],
    floor: 0,
    rect: { x: 38, z: -58, w: 28, d: 24 },
    camera: { x: 38, z: -56, distance: 56 },
    accent: '#f2a03d',
  },
];

export const sectorById = (id) => SECTORS.find((s) => s.id === id) ?? null;

/**
 * Expansões compráveis (todas menos a praça inicial), em ordem sugerida de
 * progressão — o jogador pode comprar em outra ordem se cumprir nível/saldo.
 * Custos calibrados contra a receita esperada em cada fase: a primeira
 * (R$ 14 mil, nível 2) fica alcançável logo após encher/evoluir a praça
 * inicial; as seguintes crescem com o faturamento do complexo.
 */
export const EXPANSIONS = [
  {
    id: 'expansao-oeste',
    cost: 14000,
    mallLevel: 2,
    blurb: 'Ala gastronômica a oeste da praça: restaurantes e cafés com bônus de Alimentação.',
  },
  {
    id: 'expansao-leste',
    cost: 36000,
    mallLevel: 3,
    blurb: 'Ala de moda a leste: vitrines e boutiques com bônus de Moda.',
  },
  {
    id: 'expansao-norte',
    cost: 60000,
    mallLevel: 4,
    blurb: 'Ala norte de beleza e bem-estar, com pracinha própria e bônus de Beleza.',
  },
  {
    id: 'expansao-noroeste',
    cost: 100000,
    mallLevel: 5,
    blurb: 'Polo de tecnologia no fundo do terreno, com bônus de Tecnologia.',
  },
  {
    id: 'expansao-nordeste',
    cost: 150000,
    mallLevel: 6,
    blurb: 'Ala de lazer e serviços com entrada adicional ao norte: cinema, banco, pet shop e mais.',
  },
];

export const expansionById = (id) => EXPANSIONS.find((e) => e.id === id) ?? null;

/**
 * Estágios de evolução do shopping: avançam com o número de expansões
 * desbloqueadas (a entrada principal e o nome no HUD acompanham). O nível
 * do shopping exigido por cada expansão garante que estágio e nível andem
 * juntos — não dá para virar "Complexo" sem nível 6.
 */
export const MALL_STAGES = [
  { expansions: 0, name: 'Pequena Praça Comercial', blurb: 'Uma praça aconchegante com as primeiras lojas.' },
  { expansions: 1, name: 'Praça Comercial Ampliada', blurb: 'A primeira ala nova já faz parte do passeio.' },
  { expansions: 2, name: 'Centro Comercial Moderno', blurb: 'Duas alas, mais variedade e uma entrada de verdade.' },
  { expansions: 3, name: 'Shopping de Médio Porte', blurb: 'O passeio vira destino: alas em três direções.' },
  { expansions: 4, name: 'Grande Shopping Center', blurb: 'Quatro alas, polos temáticos e fluxo de shopping grande.' },
  { expansions: 5, name: 'Complexo Comercial Sofisticado', blurb: 'O complexo completo: cinco alas, duas entradas e lazer.' },
];

/** Área jogável inicial (praça) para os limites de câmera. */
export const INITIAL_BOUNDS = { minX: -28, maxX: 28, minZ: -27, maxZ: 30 };

/** Margem além das áreas desbloqueadas para enxergar a próxima expansão. */
export const CAMERA_MARGIN = 12;

/** Limites absolutos do mapa completo (saneamento de câmera do save). */
export const FULL_MAP_BOUNDS = { minX: -56, maxX: 56, minZ: -76, maxZ: 34 };
