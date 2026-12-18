// ─────────────────────────────────────────────────────────────────────────────
// Mobilidade urbana e transporte de visitantes (Etapa 23) — parâmetros.
//
// UM fluxo de clientes/min (a conta aberta da Etapa 21) repartido por meio
// de transporte: carro particular, ônibus, táxi/aplicativo fictício, moto,
// bicicleta e a pé. Sem nenhuma infraestrutura de mobilidade, a repartição
// é a de base e o fator de acesso é 1 — o jogo de antes não muda. Construir
// pontos/linhas/táxi/bicicletário atrai quem não tem carro (bônus com teto)
// e tira carro do estacionamento; congestionamento em shopping grande sem
// transporte/vias freia a chegada com teto pequeno, nunca trava o jogo.
// ─────────────────────────────────────────────────────────────────────────────

export const MOBILITY_MODES = Object.freeze([
  { id: 'carro', label: 'Carro particular', icon: 'parking', color: '#3f7fbf' },
  { id: 'onibus', label: 'Ônibus', icon: 'bus', color: '#2e7d7b' },
  { id: 'taxi', label: 'Táxi e aplicativo', icon: 'taxi', color: '#f2b544' },
  { id: 'moto', label: 'Motocicleta', icon: 'moto', color: '#e94f64' },
  { id: 'bicicleta', label: 'Bicicleta', icon: 'bike', color: '#4caf7d' },
  { id: 'ape', label: 'A pé', icon: 'visitors', color: '#8e6cc8' },
]);

export const MOBILITY_CONFIG = Object.freeze({
  // Repartição de base (sem mobilidade construída): soma 100.
  baseWeights: Object.freeze({
    carro: 62, onibus: 0, taxi: 8, moto: 8, bicicleta: 4, ape: 18,
  }),
  // Bônus de acesso por frente, com teto total (quem não tem carro chega).
  accessBonusCap: 0.12,
  accessBonus: Object.freeze({
    bus: 0.06, taxi: 0.025, alternative: 0.025, roads: 0.02,
  }),
  // Congestionamento: unidades de veículo/min contra capacidade das vias.
  roadBaseCapacity: 16, // unidades/min
  roadCapacityPerSector: 1.5,
  congestionStartLoad: 0.8, // abaixo disto, trânsito livre
  congestionSlope: 0.10,
  congestionPenaltyCap: 0.07,
  // Ciclo de pico do relógio de jogo (minutos): dois picos por ciclo.
  peakCycleMinutes: 240,
  peakWindows: Object.freeze([[50, 85], [170, 205]]),
  peakCongestionFactor: 1.3,
  offPeakCongestionFactor: 0.7,
  // Tarifas/receitas complementares e custos operacionais (por minuto).
  busFarePerPassenger: 1.1,
  busOperatingPerBusPerMin: Object.freeze({ micro: 2.1, convencional: 2.9, articulado: 3.8 }),
  lineOperatingPerMin: 0.4,
  taxiConcessionPerPassenger: 0.18,
  appCommissionPerPassenger: 0.3,
  bikeFeePerVisitor: 0.05,
  motoFeePerVisitor: 0.08,
  stopMaintenancePerLevelPerMin: 0.12,
  taxiAreaMaintenancePerMin: 0.2,
  roadMaintenancePerLevelPerMin: 0.08,
  satisfactionCap: 4, // pontos de satisfação do acesso (teto)
  maxBusesPerLine: 6,
  maxSimultaneousMobilityVehicles: 26, // pool 3D (ônibus/táxi/app/moto/bike)
});

/** Pontos de ônibus construíveis em locais estratégicos do entorno. */
export const BUS_STOPS = Object.freeze([
  {
    id: 'ponto-entrada', name: 'Ponto da Entrada Principal', x: -13, z: 29.4,
    rotationY: 0, cost: 2500, upgradeCosts: [4000, 9000],
    capacity: 14, requirement: { stores: 1 },
    description: 'Abrigo, banco e placa na calçada da entrada, ao lado da faixa de pedestres.',
  },
  {
    id: 'ponto-leste', name: 'Ponto Ala Leste', x: 16, z: 29.4,
    rotationY: 0, cost: 3500, upgradeCosts: [5000, 11000],
    capacity: 16, requirement: { stores: 3 },
    description: 'Atende o estacionamento leste e a calçada da ala de moda.',
  },
  {
    id: 'ponto-oeste', name: 'Ponto Ala Oeste', x: -34, z: 29.4,
    rotationY: 0, cost: 5000, upgradeCosts: [7000, 14000],
    capacity: 18, requirement: { sector: 'expansao-oeste' },
    description: 'Na ponta oeste da rua, junto ao acesso do setor de alimentação.',
  },
  {
    id: 'ponto-norte', name: 'Ponto Setor Norte', x: 2, z: -42.4,
    rotationY: Math.PI, cost: 7000, upgradeCosts: [9000, 18000],
    capacity: 20, requirement: { sector: 'expansao-norte' },
    description: 'Abrigo na via norte, servindo beleza e os fundos do complexo.',
  },
  {
    id: 'ponto-noroeste', name: 'Ponto Noroeste', x: -38, z: -66.2,
    rotationY: Math.PI, cost: 9000, upgradeCosts: [12000, 22000],
    capacity: 22, requirement: { sector: 'expansao-noroeste' },
    description: 'Terminal simples do setor de tecnologia, no fundo do mapa.',
  },
  {
    id: 'ponto-nordeste', name: 'Ponto Nordeste', x: 38, z: -66.2,
    rotationY: Math.PI, cost: 9000, upgradeCosts: [12000, 22000],
    capacity: 22, requirement: { sector: 'expansao-nordeste' },
    description: 'Terminal simples do setor de lazer e serviços.',
  },
]);

export const busStopById = (id) => BUS_STOPS.find((s) => s.id === id) ?? null;

/** Portes de ônibus: capacidade, custo de compra e operação. */
export const BUS_SIZES = Object.freeze([
  { id: 'micro', label: 'Micro-ônibus', capacity: 18, busCost: 4500, scale: 0.82 },
  { id: 'convencional', label: 'Ônibus convencional', capacity: 30, busCost: 8000, scale: 1 },
  { id: 'articulado', label: 'Ônibus articulado', capacity: 48, busCost: 14000, scale: 1.22 },
]);

export const busSizeById = (id) => BUS_SIZES.find((s) => s.id === id) ?? BUS_SIZES[0];

/**
 * Linhas desbloqueáveis. `routeMinutes` é o ciclo completo (ida, paradas e
 * volta): capacidade/min = ônibus × lugares ÷ ciclo. A linha só opera com
 * os pontos do trajeto construídos.
 */
export const BUS_LINES = Object.freeze([
  {
    id: 'circular-praca', name: 'Circular da Praça', color: '#2e7d7b',
    stops: ['ponto-entrada', 'ponto-leste'], routeMinutes: 6,
    cost: 6000, requirement: { stores: 2 },
    routeLabel: 'Entrada Principal → Ala Leste → volta pela rua principal',
    description: 'Linha curta e frequente ligando a entrada ao estacionamento leste.',
  },
  {
    id: 'linha-bairros', name: 'Linha dos Bairros', color: '#3f7fbf',
    stops: ['ponto-oeste', 'ponto-entrada', 'ponto-leste'], routeMinutes: 9,
    cost: 12000, requirement: { mallLevel: 2, stores: 5 },
    routeLabel: 'Ala Oeste → Entrada Principal → Ala Leste',
    description: 'Traz moradores dos bairros vizinhos sem ocupar vaga de carro.',
  },
  {
    id: 'linha-norte', name: 'Linha Norte', color: '#8e6cc8',
    stops: ['ponto-entrada', 'ponto-norte'], routeMinutes: 11,
    cost: 18000, requirement: { sector: 'expansao-norte', stores: 7 },
    routeLabel: 'Entrada Principal → Setor Norte',
    description: 'Contorna o complexo e serve a ala norte e os fundos.',
  },
  {
    id: 'expresso-complexo', name: 'Expresso do Complexo', color: '#e94f64',
    stops: ['ponto-oeste', 'ponto-entrada', 'ponto-leste', 'ponto-norte',
      'ponto-noroeste', 'ponto-nordeste'],
    routeMinutes: 14, cost: 35000,
    requirement: { mallLevel: 5, sectors: 3, stores: 10 },
    routeLabel: 'Todos os pontos do complexo em circuito expresso',
    description: 'Circuito completo com prioridade viária: o shopping vira destino da cidade.',
  },
]);

export const busLineById = (id) => BUS_LINES.find((l) => l.id === id) ?? null;

/**
 * Melhorias de mobilidade compráveis por trilha (táxi/app, alternativos e
 * vias). Cada nível tem custo, requisito e efeito real medido no relatório.
 */
export const MOBILITY_TRACKS = Object.freeze([
  {
    id: 'taxi', group: 'taxi', label: 'Ponto de táxi e embarque',
    description: 'Área exclusiva de embarque/desembarque ao lado da entrada, sem bloquear o estacionamento.',
    costs: [4000, 9000, 18000], requirement: { stores: 2 },
    benefit: 'mais táxis atendendo e concessão por passageiro',
  },
  {
    id: 'aplicativo', group: 'taxi', label: 'Transporte por aplicativo',
    description: 'Parceria com aplicativo fictício: área de espera própria e comissão por corrida.',
    costs: [8000, 16000], requirement: { mallLevel: 3, stores: 6 },
    benefit: 'corridas por aplicativo com comissão para o shopping',
  },
  {
    id: 'bicicletario', group: 'alternativo', label: 'Bicicletários',
    description: 'Suportes cobertos junto à entrada e às alas, com bicicletas de verdade estacionadas.',
    costs: [2000, 4500, 9000], requirement: { stores: 1 },
    benefit: 'mais visitantes de bicicleta, sem ocupar vaga de carro',
  },
  {
    id: 'motos', group: 'alternativo', label: 'Área de motocicletas',
    description: 'Bolsão demarcado para motos perto da entrada, fora das vagas de carro.',
    costs: [3000, 7000, 13000], requirement: { stores: 3 },
    benefit: 'motos com lugar próprio e taxa complementar',
  },
  {
    id: 'calcadas', group: 'alternativo', label: 'Calçadas e acessibilidade',
    description: 'Calçadas largas, rampas, piso tátil e faixas de pedestres sinalizadas.',
    costs: [3500, 8000, 16000], requirement: { stores: 2 },
    benefit: 'mais gente chegando a pé e satisfação de acesso',
  },
  {
    id: 'vias', group: 'vias', label: 'Ampliação das vias',
    description: 'Faixas adicionais na rua principal e acessos mais largos.',
    costs: [10000, 22000, 42000], requirement: { stores: 5 },
    benefit: '+4 de capacidade viária por nível (menos congestionamento)',
  },
  {
    id: 'nova-entrada', group: 'vias', label: 'Nova entrada de veículos',
    description: 'Segundo acesso com saída independente na ponta leste da rua.',
    costs: [15000, 30000], requirement: { mallLevel: 3, sectors: 1 },
    benefit: '+5 de capacidade viária e filas de entrada menores',
  },
  {
    id: 'rotatoria', group: 'vias', label: 'Rotatória da entrada',
    description: 'Rotatória sinalizada organizando entrada, saída e embarque.',
    costs: [18000], requirement: { mallLevel: 4, stores: 8 },
    benefit: '+6 de capacidade viária e circulação sem cruzamento travado',
  },
  {
    id: 'sinalizacao', group: 'vias', label: 'Sinalização inteligente',
    description: 'Placas, faixas e semáforos sincronizados no entorno.',
    costs: [6000, 14000, 26000], requirement: { stores: 4 },
    benefit: '+2,5 de capacidade viária por nível',
  },
  {
    id: 'faixa-onibus', group: 'vias', label: 'Faixa exclusiva de ônibus',
    description: 'Corredor pintado na rua principal: ônibus não fica preso no trânsito.',
    costs: [12000, 24000], requirement: { mallLevel: 3, stores: 6 },
    benefit: 'ônibus mais rápido e popular, trânsito aliviado',
  },
]);

export const mobilityTrackById = (id) =>
  MOBILITY_TRACKS.find((t) => t.id === id) ?? null;
