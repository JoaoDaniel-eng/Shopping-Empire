// ─────────────────────────────────────────────────────────────────────────────
// Segurança, limpeza, manutenção e qualidade operacional (Etapa 17).
//
// Aprofunda os departamentos de Segurança e Limpeza/manutenção da Etapa 15
// para qualidade por ÁREA (praça/entrada, setores, estacionamento e
// andares), sem segunda estrutura de contratação: quem contrata, demite,
// paga salário e evolui gestor continua sendo administration.js. Aqui ficam
// os parâmetros centralizados de sujeira, cobertura, conservação,
// ocorrências, infraestrutura de segurança e tetos de efeito.
//
// Calibração: com a equipe mínima inicial (1 auxiliar + 1 segurança na
// praça), a limpeza da praça equilibra perto de 75–85/100 e a cobertura de
// segurança perto de 65–75/100. Sem equipe, a limpeza cai ~15 pontos/hora de
// jogo e a conservação das estruturas ~2–4 pontos/hora — perceptível, sem
// colapso. Todos os efeitos em satisfação/reputação/fluxo têm teto e
// substituem a parte correspondente do bônus de departamento da Etapa 15
// (sem dupla contagem; ver reputation.js).
// ─────────────────────────────────────────────────────────────────────────────

export const OPERATIONS_CONFIG = Object.freeze({
  // Ciclo de atualização operacional (não é por frame).
  cycleMs: 30 * 1000,
  // Evolução máxima contabilizada num único sync (jogo aberto) e offline.
  maxSyncMinutes: 30,
  offlineMaxMinutes: 120,
  offlineCleanlinessFloor: 38,
  offlineConservationFloor: 45,
  // Limpeza por área.
  dirt: Object.freeze({
    basePerMin: 0.07, // sujeira base de uma área movimentada
    perTrafficPerMin: 0.004, // × visitantes/min estimados da área
    foodAttractionMultiplier: 1.45, // praça de alimentação/atração suja mais
    recoveryPerCapacity: 0.62, // recuperação por unidade de capacidade
    minCleanliness: 12,
  }),
  // Cobertura de segurança por área.
  security: Object.freeze({
    baseCoverage: 42, // presença mínima (iluminação, movimento, vizinhança)
    perCapacity: 32, // pontos por unidade de capacidade alocada vs necessidade
    patrolSpillover: 0.3, // equipe de outra área patrulha/limpa um pouco aqui
    smoothingPerMin: 0.25, // fração do caminho até o alvo por minuto
  }),
  // Conservação das estruturas.
  conservation: Object.freeze({
    decayPerMin: 0.045, // desgaste base por minuto de uso
    attractionDecayPerMin: 0.07,
    restorePerCapacity: 0.1, // técnicos alocados restauram devagar
    pendingThreshold: 55, // abaixo disso vira manutenção pendente
    criticalThreshold: 35,
    restoredTo: 95,
    minConservation: 18,
  }),
  // Ocorrências leves.
  occurrences: Object.freeze({
    maxActive: 3,
    cooldownMs: 6 * 60 * 1000,
    baseChancePerCycle: 0.0008, // por ciclo de 30s: ocorrência é ocasional
    riskChancePerCycle: 0.0045, // somado conforme o risco real (0–1)
    autoResolveDelayMs: 90 * 1000,
  }),
  // Tetos de efeito (satisfação/reputação/fluxo), sem dupla contagem com a
  // Etapa 15: limpeza ±5 e segurança ±2 do bônus de departamento são
  // substituídos por estes componentes medidos por área.
  effects: Object.freeze({
    cleanlinessSatisfactionCap: 5,
    securitySatisfactionCap: 2.5,
    conservationSatisfactionCap: 3,
    occurrenceSatisfactionCap: 2,
    totalQualitySatisfactionCap: 9,
    securityReputationCap: 2.5,
    trafficFactorMin: 0.97,
    trafficFactorMax: 1.02,
    neutralScore: 62,
  }),
  automation: Object.freeze({
    maxBudgetPerCycle: 50000,
  }),
});

/**
 * Áreas operacionais fixas do térreo. Setores e andares entram conforme
 * desbloqueados (ver operations.js). `center`/`radius` posicionam sujeira,
 * câmeras, postos e equipes no mapa; `size` pesa na necessidade de equipe.
 */
export const OPERATION_AREAS = Object.freeze([
  Object.freeze({
    id: 'praca', name: 'Praça central e entrada', shortName: 'Praça',
    kind: 'praca', floor: 0, sectorId: 'praca-inicial',
    center: Object.freeze({ x: 0, z: 4 }), radius: 15, size: 1.25,
  }),
  Object.freeze({
    id: 'estacionamento', name: 'Estacionamento e acessos', shortName: 'Estacionamento',
    kind: 'estacionamento', floor: 0, sectorId: null,
    center: Object.freeze({ x: 0, z: 30 }), radius: 16, size: 1.1,
  }),
]);

/** Infraestrutura de segurança comprável (modelo 3D próprio, 3 níveis). */
export const SECURITY_INFRA = Object.freeze([
  Object.freeze({
    id: 'cameras', name: 'Câmeras de segurança', icon: 'shield',
    description: 'Câmeras nos acessos, praça, setores e andares ampliando a cobertura de todas as áreas.',
    costs: Object.freeze([3500, 8000, 18000]),
    coveragePerLevel: 6, operatingPerLevel: 0.35,
  }),
  Object.freeze({
    id: 'postos', name: 'Postos de segurança', icon: 'admin',
    description: 'Guaritas visíveis na entrada, estacionamento e setores: presença física que inibe ocorrências.',
    costs: Object.freeze([5000, 11000, 24000]),
    coveragePerLevel: 5, operatingPerLevel: 0.45,
  }),
  Object.freeze({
    id: 'central-monitoramento', name: 'Central de monitoramento', icon: 'operations',
    description: 'Sala de monitoramento com telas e rádio: multiplica câmeras/postos e libera resolução automática de ocorrências leves.',
    costs: Object.freeze([9000, 20000, 42000]),
    coveragePerLevel: 4, operatingPerLevel: 0.6,
  }),
]);

export const securityInfraById = (id) =>
  SECURITY_INFRA.find((item) => item.id === id) ?? null;

/**
 * Ocorrências leves e ocasionais. `risk` diz de onde nasce a probabilidade
 * (limpeza, segurança ou conservação baixas); efeito pequeno e localizado
 * enquanto ativa. Relação com a Etapa 15: o problema de departamento é a
 * eficiência baixa sustentada; a ocorrência é o evento localizado numa área.
 */
export const OCCURRENCE_TYPES = Object.freeze([
  Object.freeze({
    id: 'objeto-perdido', title: 'Objeto perdido aguardando o dono',
    departmentId: 'seguranca', risk: 'security', severity: 1,
    description: 'Um visitante deixou uma bolsa/mochila e a equipe precisa registrar e guardar.',
    solution: 'Registrar no posto de segurança e anunciar no atendimento.',
    baseCost: 0,
  }),
  Object.freeze({
    id: 'pequeno-incidente', title: 'Pequeno incidente entre visitantes',
    departmentId: 'seguranca', risk: 'security', severity: 2,
    description: 'Discussão e tumulto leve numa área movimentada, pedindo presença da segurança.',
    solution: 'Enviar seguranças para acalmar e orientar os envolvidos.',
    baseCost: 250,
  }),
  Object.freeze({
    id: 'area-suja', title: 'Área precisando de limpeza reforçada',
    departmentId: 'limpeza-manutencao', risk: 'cleanliness', severity: 1,
    description: 'Resíduos e piso sujo acumulados chamaram a atenção dos visitantes.',
    solution: 'Mutirão rápido de limpeza na área.',
    baseCost: 200,
  }),
  Object.freeze({
    id: 'equipamento-danificado', title: 'Equipamento danificado',
    departmentId: 'limpeza-manutencao', risk: 'conservation', severity: 2,
    description: 'Um equipamento da área falhou e precisa de reparo para voltar ao normal.',
    solution: 'Chamar o técnico e trocar a peça danificada.',
    baseCost: 700,
  }),
  Object.freeze({
    id: 'necessidade-atendimento', title: 'Visitante precisando de atendimento',
    departmentId: 'seguranca', risk: 'security', severity: 1,
    description: 'Visitante passando mal / criança perdida pedindo ajuda da equipe.',
    solution: 'Acompanhar o visitante e acionar o atendimento.',
    baseCost: 100,
  }),
  Object.freeze({
    id: 'area-interditada', title: 'Trecho temporariamente interditado',
    departmentId: 'limpeza-manutencao', risk: 'conservation', severity: 3,
    description: 'Um trecho da área foi isolado por segurança até a manutenção concluir.',
    solution: 'Concluir o reparo e liberar o trecho com sinalização.',
    baseCost: 1200,
  }),
]);

export const occurrenceTypeById = (id) =>
  OCCURRENCE_TYPES.find((item) => item.id === id) ?? null;

/**
 * Estruturas com conservação própria. Atrações entram uma a uma a partir das
 * instâncias reais; elevador/escada só existem com andar desbloqueado.
 */
export const MAINTENANCE_STRUCTURES = Object.freeze([
  Object.freeze({
    id: 'iluminacao', name: 'Iluminação do shopping', icon: 'spark',
    areaId: 'praca', baseCost: 900, requiresFloor: 0,
    effectText: 'Iluminação fraca reduz a sensação de segurança e a satisfação.',
  }),
  Object.freeze({
    id: 'estrutura', name: 'Estrutura e fachada', icon: 'admin',
    areaId: 'praca', baseCost: 1400, requiresFloor: 0,
    effectText: 'Conservação da estrutura pesa na satisfação e na reputação percebida.',
  }),
  Object.freeze({
    id: 'estacionamento-estrutura', name: 'Estacionamento e acessos', icon: 'parking',
    areaId: 'estacionamento', baseCost: 1000, requiresFloor: 0,
    effectText: 'Piso, sinalização e cancelas desgastados pesam na conveniência.',
  }),
  Object.freeze({
    id: 'escadas-rolantes', name: 'Escadas rolantes', icon: 'bolt',
    areaId: 'praca', baseCost: 1600, requiresFloor: 1,
    effectText: 'Escada em manutenção reduz a capacidade de circulação vertical.',
  }),
  Object.freeze({
    id: 'elevadores', name: 'Elevadores panorâmicos', icon: 'upgrade',
    areaId: 'praca', baseCost: 1800, requiresFloor: 1,
    effectText: 'Elevador desgastado atende menos gente entre os andares.',
  }),
  Object.freeze({
    id: 'lojas', name: 'Lojas e corredores', icon: 'store',
    areaId: 'praca', baseCost: 1200, requiresFloor: 0,
    effectText: 'Corredores e fachadas internas desgastados pesam na satisfação.',
  }),
]);

export const maintenanceStructureById = (id) =>
  MAINTENANCE_STRUCTURES.find((item) => item.id === id) ?? null;

/** Nomes dos funcionários operacionais (indivíduos nomeados, Etapa 17). */
export const OPERATION_STAFF_NAMES = Object.freeze([
  'Ana Beatriz', 'Carlos Eduardo', 'Mariana Costa', 'João Pedro', 'Fernanda Lima',
  'Rafael Souza', 'Juliana Alves', 'Bruno Ferreira', 'Camila Rocha', 'Diego Martins',
  'Patrícia Gomes', 'Lucas Oliveira', 'Aline Cardoso', 'Thiago Ribeiro', 'Vanessa Dias',
  'Marcos Vinícius', 'Renata Freitas', 'Felipe Araújo', 'Tatiane Melo', 'Rodrigo Castro',
  'Priscila Nunes', 'André Luiz', 'Beatriz Ramos', 'Gustavo Henry', 'Larissa Pinto',
  'Vinícius Prado', 'Daniela Vieira', 'Caio Henrique', 'Sabrina Lopes', 'Eduardo Moraes',
  'Michele Santos', 'Leandro Silva', 'Carolina Pires', 'Fábio Júnior', 'Amanda Teixeira',
  'Ricardo Almeida', 'Jéssica Moura', 'Paulo Henrique', 'Cristiane Barros', 'Alexandre Reis',
]);

/** Funções operacionais derivadas dos cargos dos departamentos da Etapa 15. */
export const OPERATION_FUNCTIONS = Object.freeze({
  limpeza: Object.freeze({
    id: 'limpeza', label: 'Limpeza', departmentId: 'limpeza-manutencao',
    roleIds: Object.freeze(['auxiliar-limpeza']),
    supervisorRoleId: 'supervisor-manutencao', supervisorShare: 0.45,
  }),
  manutencao: Object.freeze({
    id: 'manutencao', label: 'Manutenção', departmentId: 'limpeza-manutencao',
    roleIds: Object.freeze(['tecnico-manutencao']),
    supervisorRoleId: 'supervisor-manutencao', supervisorShare: 0.55,
  }),
  seguranca: Object.freeze({
    id: 'seguranca', label: 'Segurança', departmentId: 'seguranca',
    roleIds: Object.freeze(['seguranca', 'supervisor-seguranca', 'coordenador-seguranca']),
    supervisorRoleId: null, supervisorShare: 0,
  }),
});
