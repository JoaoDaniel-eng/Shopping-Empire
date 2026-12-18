// ─────────────────────────────────────────────────────────────────────────────
// Configuração de funcionários, gerentes e automação (Prompt 05).
//
// Todos os valores ajustáveis de equipe moram aqui: funções, efeitos,
// custos de contratação, salários relativos, limites, desbloqueios,
// progressão de nível, bônus de equipe completa e os gerentes nomeados.
// A lógica fica em src/systems/staff.js; a economia (economy.js) aplica os
// efeitos agregados da equipe de cada loja.
//
// Efeitos distintos por função (todos reais na economia):
// - Atendente:  velocidade de atendimento (clientes/min que a equipe serve).
// - Vendedor:   eficiência comercial (ticket médio/conversão).
// - Caixa:      capacidade de atendimento (teto de clientes/min da loja).
// - Supervisor: produtividade de toda a equipe (atendimento + vendas).
// - Gerente:    desempenho geral (vendas + capacidade + atendimento) mais
//               o bônus da especialidade dele.
// ─────────────────────────────────────────────────────────────────────────────

export const STAFF_CONFIG = Object.freeze({
  // Vagas por loja: equipe base + vagas extras, crescendo com o nível da loja.
  slots: Object.freeze({
    extraSlots: 3,
    slotsPerStoreLevel: 2,
    maxSlots: 14,
  }),

  // Progressão do funcionário (nível 1–5): atributos crescem mais rápido
  // que o salário; marcos nos níveis 3 e 5 dão bônus extra de atributo.
  progression: Object.freeze({
    maxLevel: 5,
    attributePerLevel: 0.22, // +22% de atributo por nível acima do 1
    milestoneBonus: Object.freeze({ 3: 0.10, 5: 0.18 }), // bônus extra no marco
    salaryPerLevel: 0.12, // +12% de salário por nível acima do 1
    // Custo para subir de nível = custo de contratação da função × fator,
    // fator = base + step × (nível atual − 1) → progressivo.
    upgradeCostBase: 0.4,
    upgradeCostStep: 0.35,
    // Candidato experiente (nível 2) custa mais para contratar.
    experiencedHireCostFactor: 1.7,
  }),

  // Equipe completa (as 5 funções preenchidas) = loja automatizada:
  // bônus real de vendas e capacidade, aplicado automaticamente.
  automation: Object.freeze({
    salesBonus: 0.10, // +10% de vendas
    capacityBonus: 0.05, // +5% de capacidade de atendimento
  }),

  // Bônus da especialidade do gerente (além do desempenho geral da função).
  managerSpecialties: Object.freeze({
    vendas: Object.freeze({
      label: 'Vendas', ticketBonus: 0.12,
      description: 'Especialista em vendas: ticket médio maior.',
    }),
    atendimento: Object.freeze({
      label: 'Atendimento', serviceBonus: 0.18,
      description: 'Especialista em atendimento: equipe serve mais rápido.',
    }),
    capacidade: Object.freeze({
      label: 'Capacidade', capacityBonus: 0.18,
      description: 'Especialista em fluxo: a loja comporta mais clientes/min.',
    }),
    equipe: Object.freeze({
      label: 'Equipe', teamBonus: 0.12,
      description: 'Especialista em equipe: produtividade de todos sobe.',
    }),
  }),
});

/**
 * Funções da equipe. `salaryMultiplier` é relativo ao salário da categoria
 * da loja (economyConfig.categories[].salaryPerEmployeePerMin).
 * `unlockStores`: nº de lojas abertas no shopping para a função liberar.
 */
export const STAFF_ROLES = Object.freeze([
  {
    id: 'atendente', label: 'Atendente', plural: 'Atendentes',
    description: 'Atende os clientes: aumenta a velocidade de atendimento da equipe.',
    effectLabel: 'Velocidade de atendimento',
    hireCost: 250, salaryMultiplier: 0.9,
    serviceWeight: 1.1, productivityWeight: 1.0,
    roleLimit: 4, unlockStores: 1, uniform: '#2e7d7b',
  },
  {
    id: 'vendedor', label: 'Vendedor', plural: 'Vendedores',
    description: 'Converte visita em compra: aumenta o ticket médio da loja.',
    effectLabel: '+10% de ticket médio',
    hireCost: 400, salaryMultiplier: 1.05,
    serviceWeight: 0.5, productivityWeight: 1.0, ticketBonus: 0.10,
    roleLimit: 3, unlockStores: 1, uniform: '#e2603f',
  },
  {
    id: 'caixa', label: 'Caixa', plural: 'Caixas',
    description: 'Agiliza o pagamento: aumenta a capacidade de clientes/min da loja.',
    effectLabel: '+7% de capacidade de atendimento',
    hireCost: 350, salaryMultiplier: 1.0,
    serviceWeight: 0.8, productivityWeight: 1.0, capacityBonus: 0.07,
    roleLimit: 3, unlockStores: 1, uniform: '#d99a26',
  },
  {
    id: 'supervisor', label: 'Supervisor', plural: 'Supervisores',
    description: 'Organiza o turno: aumenta a produtividade de toda a equipe.',
    effectLabel: '+12% de produtividade da equipe',
    hireCost: 700, salaryMultiplier: 1.7,
    serviceWeight: 0.4, productivityWeight: 1.2, teamBonus: 0.12,
    roleLimit: 1, unlockStores: 2, uniform: '#7a5fb0',
  },
  {
    id: 'gerente', label: 'Gerente', plural: 'Gerentes',
    description: 'Comanda a loja: melhora vendas, capacidade e atendimento, mais a especialidade.',
    effectLabel: '+12% de vendas, +8% de capacidade e atendimento',
    hireCost: 1800, salaryMultiplier: 3.0,
    serviceWeight: 0.6, productivityWeight: 1.5,
    salesBonus: 0.12, capacityBonus: 0.08, serviceBonus: 0.08,
    roleLimit: 1, unlockStores: 3, uniform: '#2f3a56',
  },
]);

export const staffRoleById = (roleId) => STAFF_ROLES.find((r) => r.id === roleId) ?? null;

/**
 * Gerentes nomeados disponíveis para contratação (um de cada no shopping).
 * Características próprias: especialidade, força do bônus, nível inicial,
 * custo, salário relativo e aparência (cor do terno + iniciais do avatar).
 */
export const MANAGER_CANDIDATES = Object.freeze([
  {
    id: 'marina-duarte', name: 'Marina Duarte', specialty: 'vendas',
    level: 2, hireCost: 1900, salaryFactor: 1.0, strength: 1.05,
    appearance: { color: '#7a2e4d', accent: '#f2a7bb', initials: 'MD' },
    trait: 'Ex-vendedora top de shopping: transforma vitrine em venda.',
  },
  {
    id: 'rafael-costa', name: 'Rafael Costa', specialty: 'atendimento',
    level: 2, hireCost: 1700, salaryFactor: 0.95, strength: 1.0,
    appearance: { color: '#1f5c5a', accent: '#7ec8e3', initials: 'RC' },
    trait: 'Fila com ele anda: reorganiza o atendimento em minutos.',
  },
  {
    id: 'camila-prado', name: 'Camila Prado', specialty: 'capacidade',
    level: 3, hireCost: 2400, salaryFactor: 1.1, strength: 1.1,
    appearance: { color: '#8a5a1f', accent: '#f2b544', initials: 'CP' },
    trait: 'Mestra do fluxo: loja cheia sem virar bagunça.',
  },
  {
    id: 'diego-almeida', name: 'Diego Almeida', specialty: 'equipe',
    level: 3, hireCost: 2300, salaryFactor: 1.08, strength: 1.15,
    appearance: { color: '#2f3a56', accent: '#b388eb', initials: 'DA' },
    trait: 'Treina qualquer equipe: todo mundo rende mais com ele.',
  },
]);

export const managerDefById = (managerId) =>
  MANAGER_CANDIDATES.find((m) => m.id === managerId) ?? null;

/** Nomes dos funcionários comuns (candidatos e equipes base). */
export const STAFF_NAMES = Object.freeze([
  'Ana Beatriz', 'Lucas Silva', 'Maria Clara', 'Pedro Santos', 'Julia Costa',
  'Gabriel Lima', 'Larissa Souza', 'Rafael Oliveira', 'Fernanda Alves',
  'Bruno Carvalho', 'Camila Rocha', 'Thiago Mendes', 'Aline Ferreira',
  'Felipe Barbosa', 'Patricia Gomes', 'Rodrigo Martins', 'Vanessa Ribeiro',
  'Andre Cardoso', 'Beatriz Nogueira', 'Carlos Eduardo', 'Daniela Freitas',
  'Eduardo Pires', 'Fabiana Melo', 'Gustavo Ramos', 'Helena Duarte',
  'Igor Teixeira', 'Jessica Moraes', 'Kaique Vieira', 'Leticia Barros',
  'Marcelo Pinto', 'Natalia Campos', 'Otavio Reis', 'Priscila Farias',
  'Renan Azevedo', 'Sabrina Lopes', 'Tiago Moreira', 'Ursula Prado',
  'Victor Hugo', 'Wagner Sales', 'Yasmin Correia', 'Zeca Antunes',
  'Alice Monteiro', 'Breno Tavares', 'Carla Peixoto', 'Danilo Xavier',
  'Elisa Fontoura', 'Fabio Quintela', 'Giovana Serra', 'Henrique Lobo',
]);
