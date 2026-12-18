// ─────────────────────────────────────────────────────────────────────────────
// Estacionamento, acessos e infraestrutura (Etapa 12) — parâmetros e
// geometria centralizados.
//
// As faixas de estacionamento que já existiam no mapa (rua em frente à
// praça e uma faixa em cada setor, Prompt 07) viram áreas funcionais com
// vagas individuais demarcadas em fileira, via de circulação ao lado,
// entrada/saída sinalizadas e veículos de verdade entrando, estacionando
// e saindo (scene/parkingVehicles.js). A expansão de vagas alonga as
// faixas existentes e, nos níveis altos, abre um bolsão ao sul da rua —
// sempre em espaço de infraestrutura, sem ocupar lote de loja nem apagar
// decoração do jogador (se uma decoração da Etapa 11 estiver sobre a
// próxima fileira, a compra é bloqueada com aviso).
//
// Coordenadas em unidades de mundo, espelhando scene/world.js:
// - principal: duas fileiras paralelas à rua (oeste/leste da entrada),
//   via de circulação na pista da rua (z ≈ 32,75), entrada pela ponta
//   oeste da rua e saída pela ponta leste;
// - setores oeste/leste: fileira vertical na borda externa, via ao lado;
// - setor norte e setores do fundo: fileira horizontal na borda norte,
//   via ao sul dela.
// Cada vaga sabe o nível da trilha "vagas" que a libera (0 = já existe).
// ─────────────────────────────────────────────────────────────────────────────

const BAY_LENGTH = 3.4; // comprimento de uma vaga paralela

function rowSlots(areaId, axis, bayCoord, centers, levels = null) {
  return centers.map((along, i) => ({
    id: `${areaId}-${i}`,
    areaId,
    axis,
    along,
    x: axis === 'x' ? along : bayCoord,
    z: axis === 'x' ? bayCoord : along,
    level: levels ? levels[i] : 0,
    // Pegada da vaga (para bloqueio de decoração e conferência visual).
    rect: axis === 'x'
      ? { x: along, z: bayCoord, w: BAY_LENGTH, d: 2.6 }
      : { x: bayCoord, z: along, w: 2.6, d: BAY_LENGTH },
  }));
}

const range = (start, count, step = BAY_LENGTH) =>
  Array.from({ length: count }, (_, i) => Math.round((start + i * step) * 10) / 10);

/**
 * Áreas de estacionamento. `sectorId` liga a área ao setor que a libera
 * (praça inicial = sempre aberta). `laneCoord` é a via de circulação,
 * `entryAlong`/`exitAlong` as pontas de entrada/saída ao longo do eixo,
 * `heading` a direção do veículo estacionado (radianos, modelo aponta +x)
 * e `segments` os trechos de asfalto por nível da trilha de vagas.
 */
export const PARKING_AREAS = Object.freeze([
  {
    id: 'principal-oeste', name: 'Estacionamento principal (oeste)',
    group: 'principal', sectorId: 'praca-inicial', axis: 'x',
    bayCoord: 31.0, laneCoord: 32.75, heading: 0,
    entryAlong: -45, exitAlong: 45,
    slots: rowSlots('principal-oeste', 'x', 31.0,
      [...range(-32.3, 7), -35.7, -39.1, -42.5, -45.9, -49.3],
      [0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 3]),
    segments: [
      { x: -21, z: 31.4, w: 26, d: 3.0, level: 0 },
      { x: -37.4, z: 31.4, w: 6.8, d: 3.0, level: 1 },
      { x: -44.2, z: 31.4, w: 6.8, d: 3.0, level: 2 },
      { x: -49.3, z: 31.4, w: 3.4, d: 3.0, level: 3 },
    ],
    signAt: { x: -35.5, z: 29.2, ry: 0 },
    focus: { x: -21, z: 30, distance: 46 },
  },
  {
    id: 'principal-leste', name: 'Estacionamento principal (leste)',
    group: 'principal', sectorId: 'praca-inicial', axis: 'x',
    bayCoord: 31.0, laneCoord: 32.75, heading: 0,
    entryAlong: -45, exitAlong: 45,
    slots: rowSlots('principal-leste', 'x', 31.0,
      [...range(11.9, 7), 35.7, 39.1, 42.5, 45.9, 49.3],
      [0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 3]),
    segments: [
      { x: 21, z: 31.4, w: 26, d: 3.0, level: 0 },
      { x: 37.4, z: 31.4, w: 6.8, d: 3.0, level: 1 },
      { x: 44.2, z: 31.4, w: 6.8, d: 3.0, level: 2 },
      { x: 49.3, z: 31.4, w: 3.4, d: 3.0, level: 3 },
    ],
    signAt: { x: 35.5, z: 29.2, ry: 0 },
    focus: { x: 21, z: 30, distance: 46 },
  },
  {
    // Bolsão ao sul da rua, aberto nos níveis 4–5 da trilha de vagas:
    // fileira perpendicular com via própria ligada à rua principal.
    id: 'principal-sul', name: 'Bolsão sul do estacionamento',
    group: 'principal', sectorId: 'praca-inicial', axis: 'x',
    bayCoord: 40.7, laneCoord: 38.4, heading: -Math.PI / 2,
    entryAlong: -27, exitAlong: 27, perpendicular: true,
    slots: rowSlots('principal-sul', 'x', 40.7,
      [...range(-18.7, 6), ...range(1.7, 6)],
      [4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5]),
    segments: [
      { x: -10.2, z: 40.2, w: 20.4, d: 5.6, level: 4 },
      { x: 10.2, z: 40.2, w: 20.4, d: 5.6, level: 5 },
    ],
    signAt: { x: -24.5, z: 38.2, ry: 0 },
    focus: { x: 0, z: 38, distance: 50 },
  },
  {
    id: 'setor-oeste', name: 'Estacionamento do Setor Oeste',
    group: 'setor-oeste', sectorId: 'expansao-oeste', axis: 'z',
    bayCoord: -49.1, laneCoord: -47.8, heading: Math.PI / 2,
    entryAlong: 28, exitAlong: -28,
    slots: rowSlots('setor-oeste', 'z', -49.1,
      [...range(-11.9, 8), 15.3, -15.3, 18.7, -18.7, 22.1],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5]),
    segments: [
      { x: -48.6, z: 0, w: 2.8, d: 30, level: 0 },
      { x: -48.6, z: 15.3, w: 2.8, d: 3.4, level: 1 },
      { x: -48.6, z: -15.3, w: 2.8, d: 3.4, level: 2 },
      { x: -48.6, z: 18.7, w: 2.8, d: 3.4, level: 3 },
      { x: -48.6, z: -18.7, w: 2.8, d: 3.4, level: 4 },
      { x: -48.6, z: 22.1, w: 2.8, d: 3.4, level: 5 },
    ],
    signAt: { x: -46.2, z: 25.5, ry: Math.PI / 2 },
    focus: { x: -44, z: 4, distance: 48 },
  },
  {
    id: 'setor-leste', name: 'Estacionamento do Setor Leste',
    group: 'setor-leste', sectorId: 'expansao-leste', axis: 'z',
    bayCoord: 49.1, laneCoord: 47.8, heading: Math.PI / 2,
    entryAlong: 28, exitAlong: -28,
    slots: rowSlots('setor-leste', 'z', 49.1,
      [...range(-11.9, 8), 15.3, -15.3, 18.7, -18.7, 22.1],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5]),
    segments: [
      { x: 48.6, z: 0, w: 2.8, d: 30, level: 0 },
      { x: 48.6, z: 15.3, w: 2.8, d: 3.4, level: 1 },
      { x: 48.6, z: -15.3, w: 2.8, d: 3.4, level: 2 },
      { x: 48.6, z: 18.7, w: 2.8, d: 3.4, level: 3 },
      { x: 48.6, z: -18.7, w: 2.8, d: 3.4, level: 4 },
      { x: 48.6, z: 22.1, w: 2.8, d: 3.4, level: 5 },
    ],
    signAt: { x: 46.2, z: 25.5, ry: -Math.PI / 2 },
    focus: { x: 44, z: 4, distance: 48 },
  },
  {
    id: 'setor-norte', name: 'Estacionamento do Setor Norte',
    group: 'setor-norte', sectorId: 'expansao-norte', axis: 'x',
    bayCoord: -45.2, laneCoord: -43.8, heading: 0,
    entryAlong: -30, exitAlong: 30,
    slots: rowSlots('setor-norte', 'x', -45.2,
      [...range(-21.3, 10), 12.7, 16.1, -24.7, 19.5, 22.9],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5]),
    segments: [
      { x: -6, z: -44.6, w: 34, d: 2.8, level: 0 },
      { x: 12.7, z: -44.6, w: 3.4, d: 2.8, level: 1 },
      { x: 16.1, z: -44.6, w: 3.4, d: 2.8, level: 2 },
      { x: -24.7, z: -44.6, w: 3.4, d: 2.8, level: 3 },
      { x: 19.5, z: -44.6, w: 3.4, d: 2.8, level: 4 },
      { x: 22.9, z: -44.6, w: 3.4, d: 2.8, level: 5 },
    ],
    signAt: { x: -27.5, z: -42.6, ry: 0 },
    focus: { x: -4, z: -40, distance: 50 },
  },
  {
    id: 'setor-noroeste', name: 'Estacionamento do Setor Noroeste',
    group: 'setor-noroeste', sectorId: 'expansao-noroeste', axis: 'x',
    bayCoord: -69.2, laneCoord: -67.8, heading: 0,
    entryAlong: -54, exitAlong: -22,
    slots: rowSlots('setor-noroeste', 'x', -69.2,
      [...range(-48.3, 5), -31.3, -27.9],
      [0, 0, 0, 0, 0, 2, 4]),
    segments: [
      { x: -40, z: -68.6, w: 20, d: 2.8, level: 0 },
      { x: -31.3, z: -68.6, w: 3.4, d: 2.8, level: 2 },
      { x: -27.9, z: -68.6, w: 3.4, d: 2.8, level: 4 },
    ],
    signAt: { x: -51.5, z: -66.6, ry: 0 },
    focus: { x: -38, z: -62, distance: 48 },
  },
  {
    id: 'setor-nordeste', name: 'Estacionamento do Setor Nordeste',
    group: 'setor-nordeste', sectorId: 'expansao-nordeste', axis: 'x',
    bayCoord: -69.2, laneCoord: -67.8, heading: 0,
    entryAlong: 22, exitAlong: 54,
    slots: rowSlots('setor-nordeste', 'x', -69.2,
      [...range(34.7, 5), 31.3, 27.9],
      [0, 0, 0, 0, 0, 2, 4]),
    segments: [
      { x: 40, z: -68.6, w: 20, d: 2.8, level: 0 },
      { x: 31.3, z: -68.6, w: 3.4, d: 2.8, level: 2 },
      { x: 27.9, z: -68.6, w: 3.4, d: 2.8, level: 4 },
    ],
    signAt: { x: 24.5, z: -66.6, ry: 0 },
    focus: { x: 38, z: -62, distance: 48 },
  },
]);

export const parkingAreaById = (id) =>
  PARKING_AREAS.find((a) => a.id === id) ?? null;

/** Todas as vagas do mapa (inclui as de expansão futura). */
export const ALL_PARKING_SLOTS = Object.freeze(
  PARKING_AREAS.flatMap((area) => area.slots),
);

/**
 * Trilhas de melhoria da infraestrutura. Cada nível tem custo progressivo,
 * benefício real (aplicado em systems/parking.js) e evolução visual
 * (scene/world.js). Nível geral de infraestrutura = soma das trilhas.
 */
export const PARKING_TRACKS = Object.freeze([
  {
    id: 'vagas', label: 'Mais vagas',
    description: 'Alonga as fileiras dos estacionamentos e abre o bolsão sul da rua.',
    costs: [5000, 12000, 25000, 50000, 90000],
    benefit: (level) => `fileiras ampliadas até o nível ${level} de expansão`,
  },
  {
    id: 'pavimentacao', label: 'Pavimentação',
    description: 'Asfalto novo, demarcação nítida e meio-fio nas áreas de estacionamento.',
    costs: [4000, 12000, 30000],
    benefit: () => '+0,6 de satisfação dos visitantes por nível',
  },
  {
    id: 'iluminacao', label: 'Iluminação e sinalização',
    description: 'Postes, placas de vagas e sinalização de entrada/saída mais claras.',
    costs: [3500, 10000, 25000],
    benefit: () => '+0,6 de satisfação e área mais segura por nível',
  },
  {
    id: 'fluxo', label: 'Fluxo e acessos',
    description: 'Entradas e saídas mais largas, setas de circulação e cancelas rápidas.',
    costs: [5000, 15000, 40000],
    benefit: () => '+5% de capacidade efetiva e veículos mais rápidos por nível',
  },
  {
    id: 'cobranca', label: 'Cobrança eficiente',
    description: 'Totens de pagamento e leitura de placa: menos perda na cobrança.',
    costs: [3000, 9000, 22000],
    benefit: () => '+8 pontos percentuais de eficiência de cobrança por nível',
  },
]);

export const parkingTrackById = (id) =>
  PARKING_TRACKS.find((t) => t.id === id) ?? null;

/**
 * Preços do estacionamento pago (por permanência). O padrão inicial é
 * R$ 5 — complementar, sem espantar ninguém. Preço alto rende mais por
 * carro, mas reduz um pouco a procura e a satisfação; grátis agrada,
 * mas não rende.
 */
export const PARKING_PRICES = Object.freeze([
  { value: 0, label: 'Grátis', demandFactor: 1.08, satisfaction: 2 },
  { value: 5, label: 'R$ 5', demandFactor: 1, satisfaction: 0.5 },
  { value: 10, label: 'R$ 10', demandFactor: 0.97, satisfaction: 0 },
  { value: 15, label: 'R$ 15', demandFactor: 0.93, satisfaction: -1.5 },
  { value: 25, label: 'R$ 25', demandFactor: 0.86, satisfaction: -3 },
]);

export const PARKING_CONFIG = Object.freeze({
  defaultPrice: 5,
  // Demanda de veículos derivada do fluxo de visitantes (antes do fator
  // de estacionamento): calibrada para a praça inicial nascer folgada
  // (14 vagas), a praça cheia apertar e o complexo precisar das expansões.
  demandPerVisitorPerMin: 0.75,
  // Permanência média usada na receita: receita/min = veículos ocupados
  // × preço ÷ permanência × eficiência de cobrança.
  stayMinutes: 12,
  collectionBase: 0.75, // eficiência de cobrança sem melhoria
  collectionPerLevel: 0.08,
  collectionCap: 0.99,
  // Adequação (capacidade efetiva ÷ demanda) → fator de fluxo potencial.
  // Um fator entre vários: no máximo +3% folgado, −8% muito apertado.
  adequacyCurve: Object.freeze([
    [0, 0.92], [0.4, 0.94], [0.6, 0.97], [0.8, 1],
    [1, 1.015], [1.25, 1.03], [2, 1.03],
  ]),
  flowCapacityPerLevel: 0.05, // capacidade efetiva por nível de fluxo
  vehicleSpeedPerFlowLevel: 0.15,
  satisfactionPerPavingLevel: 0.6,
  satisfactionPerLightingLevel: 0.6,
  maxSimultaneousVehicles: 88, // teto de veículos 3D simultâneos (performance)
});

export const parkingPriceOption = (value) =>
  PARKING_PRICES.find((p) => p.value === value) ?? PARKING_PRICES[1];
