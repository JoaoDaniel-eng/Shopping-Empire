// ─────────────────────────────────────────────────────────────────────────────
// Shopping fechado e pavimentos (Etapa 13) — parâmetros centralizados.
//
// A arquitetura evolui sobre os estágios/setores existentes sem substituir
// o mapa: cobertura e fachada aparecem progressivamente ao redor da praça
// central, e os pavimentos superiores são lajes próprias sobre a área
// comercial central, com átrio, corredores, convivência e 6 lotes por
// andar. O campo `floor` preparado desde o Prompt 07 é a identidade de
// cada lote/instância/decoração (0 = térreo).
// ─────────────────────────────────────────────────────────────────────────────

export const FLOOR_HEIGHT = 7.6;
export const MAX_FLOOR = 3;

export const FLOOR_LABELS = Object.freeze({
  0: 'Térreo',
  1: '1º andar',
  2: '2º andar',
  3: '3º andar',
});

export const floorLabel = (floor) => FLOOR_LABELS[floor] ?? `${floor}º andar`;
export const floorShortLabel = (floor) => (floor === 0 ? 'T' : `${floor}º`);

/** Retângulo da laje superior sobre a área comercial central. */
export const UPPER_DECK = Object.freeze({ x: 0, z: -2.5, w: 56, d: 45 });
/** Vazio do átrio central (escadas/elevador/convivência e vista do térreo). */
export const ATRIUM = Object.freeze({ x: 0, z: -2, w: 17, d: 17 });

// Fachada de cada lote virada para o corredor/átrio (rotationY do modelo,
// cuja frente é +z): norte olha para o sul, laterais para o centro e sul
// para o norte — nenhuma loja de costas para o corredor.
const upperLotPositions = [
  { key: 'noroeste', label: 'Loja Noroeste', x: -18, z: -17, w: 14, d: 10, rotationY: 0 },
  { key: 'nordeste', label: 'Loja Nordeste', x: 18, z: -17, w: 14, d: 10, rotationY: 0 },
  { key: 'oeste', label: 'Loja Oeste', x: -18, z: -2, w: 10, d: 14, rotationY: Math.PI / 2 },
  { key: 'leste', label: 'Loja Leste', x: 18, z: -2, w: 10, d: 14, rotationY: -Math.PI / 2 },
  { key: 'sudoeste', label: 'Loja Sudoeste', x: -18, z: 13, w: 14, d: 10, rotationY: Math.PI },
  { key: 'sudeste', label: 'Loja Sudeste', x: 18, z: 13, w: 14, d: 10, rotationY: Math.PI },
];

/** Lotes comerciais dos pavimentos superiores (6 por andar). */
export const UPPER_LOTS = Object.freeze([1, 2, 3].flatMap((floor) =>
  upperLotPositions.map((pos) => Object.freeze({
    id: `lote-andar${floor}-${pos.key}`,
    label: `${pos.label} · ${floorLabel(floor)}`,
    sectorId: `pavimento-${floor}`,
    floor,
    x: pos.x,
    z: pos.z,
    w: pos.w,
    d: pos.d,
    rotationY: pos.rotationY,
    occupiedBy: null,
  }))));

export const upperLotsOfFloor = (floor) => UPPER_LOTS.filter((lot) => lot.floor === floor);

/**
 * Desbloqueio sequencial dos andares. Cada um inclui laje, corredores,
 * átrio, escada rolante, elevador panorâmico, escada convencional e a
 * estrutura do pavimento — por isso o custo é de conquista estrutural.
 */
export const FLOOR_UNLOCKS = Object.freeze([
  Object.freeze({
    floor: 1, cost: 300000, mallLevel: 5, expansions: 3, reputation: 45, xp: 350,
    blurb: 'Primeira laje comercial sobre a praça, com átrio, escada rolante, elevador panorâmico e 6 novos lotes.',
  }),
  Object.freeze({
    floor: 2, cost: 700000, mallLevel: 7, expansions: 5, reputation: 60, xp: 600,
    blurb: 'Segundo pavimento completo sobre o primeiro: mais 6 lojas, circulação vertical ampliada e cobertura moderna.',
  }),
  Object.freeze({
    floor: 3, cost: 1400000, mallLevel: 8, expansions: 5, reputation: 72, xp: 900,
    blurb: 'Terceiro pavimento e acabamento sofisticado: o shopping vira um complexo vertical de grande porte.',
  }),
]);

export const floorUnlockByFloor = (floor) =>
  FLOOR_UNLOCKS.find((entry) => entry.floor === floor) ?? null;

/**
 * Trilhas de melhoria arquitetônica. `effects` por nível, sempre com tetos
 * agregados no sistema (satisfação/popularidade/circulação/atratividade),
 * para a arquitetura valorizar sem substituir lojas, equipe ou reputação.
 */
export const ARCHITECTURE_TRACKS = Object.freeze([
  {
    id: 'fachada', label: 'Fachada moderna', icon: 'store', maxLevel: 3,
    costs: [18000, 45000, 110000],
    description: 'Vitrines maiores, marquise luminosa, portas automáticas mais largas e acabamento premium.',
    effects: { satisfaction: 0.7, popularity: 0.7, attractiveness: 0.008 },
  },
  {
    id: 'iluminacao', label: 'Iluminação aprimorada', icon: 'spark', maxLevel: 3,
    costs: [12000, 30000, 75000],
    description: 'Luz interna quente nos corredores, átrio e fachada, com luminárias decorativas.',
    effects: { satisfaction: 0.8, popularity: 0.3, attractiveness: 0.004 },
  },
  {
    id: 'pisos', label: 'Pisos de qualidade', icon: 'grid', maxLevel: 3,
    costs: [15000, 38000, 90000],
    description: 'Piso polido com faixas de orientação e acabamento de pedra nos corredores.',
    effects: { satisfaction: 0.6, popularity: 0.2, attractiveness: 0.003 },
  },
  {
    id: 'corredores', label: 'Corredores sofisticados', icon: 'expand', maxLevel: 3,
    costs: [20000, 52000, 125000],
    description: 'Corredores mais largos, guarda-corpos de vidro, bancos e áreas de convivência melhores.',
    effects: { satisfaction: 0.9, popularity: 0.5, attractiveness: 0.01, circulation: 0.04 },
  },
  {
    id: 'escadasRolantes', label: 'Escadas rolantes rápidas', icon: 'bolt', maxLevel: 3,
    costs: [22000, 55000, 130000],
    description: 'Degraus mais rápidos, corrimãos iluminados e maior capacidade por minuto.',
    effects: { satisfaction: 0.4, circulation: 0.22, attractiveness: 0.006 },
  },
  {
    id: 'elevadores', label: 'Elevadores de maior capacidade', icon: 'upgrade', maxLevel: 3,
    costs: [25000, 65000, 150000],
    description: 'Cabine panorâmica maior e mais rápida, com espera menor nos pavimentos.',
    effects: { satisfaction: 0.5, circulation: 0.18, attractiveness: 0.005 },
  },
  {
    id: 'cobertura', label: 'Cobertura elaborada', icon: 'spark', maxLevel: 3,
    costs: [30000, 80000, 190000],
    description: 'Claraboia de vidro sobre o átrio, estrutura aparente e iluminação natural controlada.',
    effects: { satisfaction: 0.8, popularity: 0.8, attractiveness: 0.008 },
  },
  {
    id: 'decoracaoInterna', label: 'Decoração interna especial', icon: 'spark', maxLevel: 3,
    costs: [16000, 42000, 100000],
    description: 'Jardins internos, esculturas, fontes e sinalização artística nos corredores.',
    effects: { satisfaction: 1.0, popularity: 0.6, attractiveness: 0.008 },
  },
]);

export const architectureTrackById = (id) =>
  ARCHITECTURE_TRACKS.find((track) => track.id === id) ?? null;

export const ARCHITECTURE_CONFIG = Object.freeze({
  // Atratividade comercial por pavimento antes das melhorias: térreo é o
  // ponto mais valioso; andar superior vende, mas depende da circulação.
  floorAttractiveness: Object.freeze({ 0: 1, 1: 0.82, 2: 0.74, 3: 0.68 }),
  // Capacidade base de circulação vertical por pavimento desbloqueado
  // (pessoas/min somando escada rolante, elevador e escada convencional).
  circulationPerFloor: 42,
  escalatorCapacity: 24,
  elevatorCapacity: 10,
  stairsCapacity: 8,
  // Demanda vertical estimada: fração do fluxo que procura andares acima
  // conforme lojas superiores abertas (limitada para não punir demais).
  demandPerUpperStore: 3.2,
  demandTrafficShareCap: 0.42,
  satisfactionCap: 6,
  popularityCap: 5,
  attractivenessCap: 0.12,
});
