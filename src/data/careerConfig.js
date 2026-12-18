// Etapa 21 — especialização, treinamento e evolução profissional.
// Valores centralizados; lógica em src/systems/career.js.

export const CAREER_CONFIG = Object.freeze({
  xpPerMinuteWorked: 2, // XP/min trabalhando (× atividade da loja)
  xpThresholds: Object.freeze([0, 120, 320, 650, 1100]), // nível profissional 1–5
  morale: Object.freeze({
    start: 68, min: 25, max: 98,
    // Moral 25 → ×0,94 de produtividade; 68 → ×1,00; 98 → ×1,05 (teto).
    productivityAtMin: 0.94, productivityAtStart: 1.0, productivityAtMax: 1.05,
    driftPerMinute: 0.012, // volta devagar ao equilíbrio, sem punir ausência
  }),
  synergyCap: 0.08, // bônus de equipe especializada: teto +8%
  skillEffectCap: 0.30, // soma das habilidades de um funcionário: teto +30%
  shifts: Object.freeze([
    { id: 'manha', label: 'Manhã', demandShare: 0.34 },
    { id: 'tarde', label: 'Tarde', demandShare: 0.42 },
    { id: 'noite', label: 'Noite', demandShare: 0.24 },
  ]),
  // Cobertura de turnos: equipe distribuída conforme a demanda rende até
  // +4% de atendimento; todo mundo num turno só rende −4% (teto, sem drama).
  shiftCoverageBonusCap: 0.04,
  shiftCoveragePenaltyCap: 0.04,
});

export const CAREER_TIERS = Object.freeze([
  { id: 'aprendiz', label: 'Aprendiz', salaryFactor: 0.92, xpRequired: 0, skillsRequired: 0 },
  { id: 'funcionario', label: 'Funcionário', salaryFactor: 1.0, xpRequired: 120, skillsRequired: 0 },
  { id: 'experiente', label: 'Profissional experiente', salaryFactor: 1.12, xpRequired: 420, skillsRequired: 1 },
  { id: 'especialista', label: 'Especialista', salaryFactor: 1.28, xpRequired: 900, skillsRequired: 2 },
  { id: 'supervisor-carreira', label: 'Supervisor', salaryFactor: 1.5, xpRequired: 1600, skillsRequired: 3, requiresLeadRole: true },
  { id: 'gerente-carreira', label: 'Gerente', salaryFactor: 1.85, xpRequired: 2600, skillsRequired: 4, requiresManagerRole: true },
]);

/** Trilhas de especialização por função/categoria/departamento. */
export const SKILL_TRACKS = Object.freeze({
  vendas: {
    label: 'Vendas',
    skills: [
      { id: 'atendimento-cliente', label: 'Atendimento ao cliente', effect: 'satisfaction', perLevel: 0.8, maxLevel: 3, description: '+satisfação da loja por nível' },
      { id: 'persuasao', label: 'Persuasão', effect: 'ticket', perLevel: 0.03, maxLevel: 3, description: '+3% de ticket por nível' },
      { id: 'velocidade-vendas', label: 'Velocidade de atendimento', effect: 'service', perLevel: 0.04, maxLevel: 3, description: '+4% de velocidade por nível' },
      { id: 'premium', label: 'Produtos premium', effect: 'ticket', perLevel: 0.05, maxLevel: 2, requiresSkill: 'persuasao', description: '+5% de ticket por nível (exige Persuasão)' },
    ],
  },
  atendimento: {
    label: 'Atendimento',
    skills: [
      { id: 'recepcao', label: 'Recepção acolhedora', effect: 'satisfaction', perLevel: 0.8, maxLevel: 3, description: '+satisfação da loja por nível' },
      { id: 'agilidade', label: 'Agilidade no balcão', effect: 'service', perLevel: 0.05, maxLevel: 3, description: '+5% de velocidade por nível' },
      { id: 'caixa-rapido', label: 'Caixa rápido', effect: 'capacity', perLevel: 0.03, maxLevel: 3, description: '+3% de capacidade por nível' },
      { id: 'fidelizacao', label: 'Fidelização', effect: 'sales', perLevel: 0.03, maxLevel: 2, requiresSkill: 'recepcao', description: '+3% de vendas por nível (exige Recepção)' },
    ],
  },
  alimentacao: {
    label: 'Alimentação',
    skills: [
      { id: 'preparo-rapido', label: 'Preparação rápida', effect: 'service', perLevel: 0.05, maxLevel: 3, description: '+5% de velocidade por nível' },
      { id: 'qualidade-prato', label: 'Qualidade dos produtos', effect: 'ticket', perLevel: 0.03, maxLevel: 3, description: '+3% de ticket por nível' },
      { id: 'atendimento-mesa', label: 'Atendimento de mesa', effect: 'satisfaction', perLevel: 0.8, maxLevel: 3, description: '+satisfação por nível' },
      { id: 'organizacao-cozinha', label: 'Organização da cozinha', effect: 'capacity', perLevel: 0.03, maxLevel: 2, requiresSkill: 'preparo-rapido', description: '+3% de capacidade por nível' },
    ],
  },
  estoque: {
    label: 'Estoque e abastecimento',
    skills: [
      { id: 'reposicao-rapida', label: 'Reposição rápida', effect: 'restock', perLevel: 0.06, maxLevel: 3, description: 'reposição automática mais eficiente' },
      { id: 'controle-mercadorias', label: 'Controle de mercadorias', effect: 'restock', perLevel: 0.04, maxLevel: 3, description: 'menos ruptura de estoque' },
      { id: 'menos-desperdicio', label: 'Redução de desperdício', effect: 'discount', perLevel: 0.015, maxLevel: 3, description: 'desconto de compra por nível' },
      { id: 'organizacao-estoque', label: 'Organização do armazenamento', effect: 'capacity', perLevel: 0.02, maxLevel: 2, requiresSkill: 'controle-mercadorias', description: '+capacidade efetiva da loja' },
    ],
  },
  seguranca: {
    label: 'Segurança',
    skills: [
      { id: 'monitoramento', label: 'Monitoramento', effect: 'operations', perLevel: 0.05, maxLevel: 3, description: '+cobertura efetiva por nível' },
      { id: 'prevencao', label: 'Prevenção de incidentes', effect: 'operations', perLevel: 0.04, maxLevel: 3, description: 'menos ocorrências' },
      { id: 'cobertura-areas', label: 'Cobertura de áreas', effect: 'operations', perLevel: 0.04, maxLevel: 2, requiresSkill: 'monitoramento', description: '+alcance de vigilância' },
    ],
  },
  limpeza: {
    label: 'Limpeza e manutenção',
    skills: [
      { id: 'limpeza-rapida', label: 'Velocidade de limpeza', effect: 'operations', perLevel: 0.05, maxLevel: 3, description: 'limpa mais rápido por nível' },
      { id: 'manutencao-eficiente', label: 'Eficiência de manutenção', effect: 'operations', perLevel: 0.05, maxLevel: 3, description: 'conserva melhor por nível' },
      { id: 'conservacao', label: 'Conservação de instalações', effect: 'operations', perLevel: 0.04, maxLevel: 2, requiresSkill: 'manutencao-eficiente', description: 'desgaste menor' },
    ],
  },
  lideranca: {
    label: 'Liderança',
    skills: [
      { id: 'organizacao-turno', label: 'Organização do turno', effect: 'team', perLevel: 0.02, maxLevel: 3, description: '+2% de produtividade da equipe por nível' },
      { id: 'mentoria', label: 'Mentoria', effect: 'team', perLevel: 0.02, maxLevel: 3, description: 'equipe ganha XP mais rápido' },
      { id: 'gestao-resultados', label: 'Gestão de resultados', effect: 'sales', perLevel: 0.03, maxLevel: 2, requiresSkill: 'organizacao-turno', description: '+3% de vendas por nível' },
    ],
  },
});

export const TRAININGS = Object.freeze([
  { id: 'atendimento-avancado', label: 'Atendimento avançado', track: 'atendimento', skillId: 'recepcao', cost: 350, durationMinutes: 10, xpReward: 90, minLevel: 1, mallLevel: 1, description: 'Recepção e satisfação do cliente.' },
  { id: 'tecnicas-vendas', label: 'Técnicas de vendas', track: 'vendas', skillId: 'persuasao', cost: 500, durationMinutes: 12, xpReward: 110, minLevel: 1, mallLevel: 1, description: 'Conversão e ticket médio.' },
  { id: 'gestao-estoque', label: 'Gestão de estoque', track: 'estoque', skillId: 'reposicao-rapida', cost: 550, durationMinutes: 12, xpReward: 110, minLevel: 1, mallLevel: 1, description: 'Reposição e controle de mercadorias.' },
  { id: 'cozinha-eficiente', label: 'Cozinha eficiente', track: 'alimentacao', skillId: 'preparo-rapido', cost: 500, durationMinutes: 12, xpReward: 110, minLevel: 1, mallLevel: 1, description: 'Preparo rápido sem perder qualidade.' },
  { id: 'eficiencia-operacional', label: 'Eficiência operacional', track: 'atendimento', skillId: 'agilidade', cost: 800, durationMinutes: 18, xpReward: 170, minLevel: 2, mallLevel: 2, description: 'Velocidade de atendimento da equipe.' },
  { id: 'seguranca-profissional', label: 'Segurança profissional', track: 'seguranca', skillId: 'monitoramento', cost: 800, durationMinutes: 18, xpReward: 170, minLevel: 2, mallLevel: 2, description: 'Monitoramento e prevenção.' },
  { id: 'limpeza-tecnica', label: 'Limpeza técnica', track: 'limpeza', skillId: 'limpeza-rapida', cost: 650, durationMinutes: 15, xpReward: 140, minLevel: 1, mallLevel: 1, description: 'Velocidade e padrão de limpeza.' },
  { id: 'vendas-premium', label: 'Vendas premium', track: 'vendas', skillId: 'premium', cost: 1600, durationMinutes: 30, xpReward: 320, minLevel: 3, mallLevel: 3, description: 'Produtos de maior margem (exige Persuasão).' },
  { id: 'lideranca-equipes', label: 'Liderança de equipes', track: 'lideranca', skillId: 'organizacao-turno', cost: 1800, durationMinutes: 35, xpReward: 360, minLevel: 3, mallLevel: 3, description: 'Organizar turnos e motivar a equipe.' },
  { id: 'gestao-resultados-curso', label: 'Gestão de resultados', track: 'lideranca', skillId: 'gestao-resultados', cost: 3200, durationMinutes: 50, xpReward: 600, minLevel: 4, mallLevel: 5, description: 'Resultado comercial da loja inteira.' },
]);

export const trainingById = (id) => TRAININGS.find((t) => t.id === id) ?? null;
export const skillDefOf = (skillId) => {
  for (const [trackId, track] of Object.entries(SKILL_TRACKS)) {
    const skill = track.skills.find((s) => s.id === skillId);
    if (skill) return { ...skill, trackId, trackLabel: track.label };
  }
  return null;
};
