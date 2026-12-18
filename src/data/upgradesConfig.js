// ─────────────────────────────────────────────────────────────────────────────
// Configuração de melhorias, progressão e nível do shopping (Prompt 06).
//
// Todos os valores ajustáveis de evolução moram aqui: custo progressivo do
// nível da loja, benefício por nível de cada categoria, melhorias especiais
// (3 por categoria, compra única), marcos visuais da fachada, XP/limiares do
// nível geral do shopping e o cálculo da reputação. A lógica fica em
// src/systems/upgrades.js e src/systems/progression.js; a economia
// (economy.js) aplica os efeitos agregados de cada loja.
//
// Benefício por nível (acima do 1), com ênfase própria por categoria:
// - ticket:          gasto médio do cliente atendido
// - capacity:        teto físico de clientes/min da loja
// - serviceSpeed:    clientes/min que a equipe consegue servir
// - staffEfficiency: produtividade da equipe (vendas por cliente)
// - attractiveness:  peso na divisão do fluxo de clientes do shopping
// - satisfaction:    pontos de satisfação do cliente (0–100)
// ─────────────────────────────────────────────────────────────────────────────

import { ATTRACTION_SPECIALS } from './entertainmentConfig.js';

export const UPGRADES_CONFIG = Object.freeze({
  maxStoreLevel: 10,

  // Custo para subir do nível atual para o próximo:
  //   custo = custo da loja × baseCostFactor × costGrowth^(nível atual − 1)
  // A primeira melhoria é acessível já no início (Café Aurora: R$ 780) e as
  // seguintes acompanham o crescimento da receita sem inflação exagerada.
  levelCost: Object.freeze({
    baseCostFactor: 0.13,
    costGrowth: 1.42,
  }),

  // Aluguel e manutenção também crescem com o nível (loja mais valiosa
  // paga mais aluguel ao shopping e custa mais para manter).
  rentBonusPerLevel: 0.12, // +12% de aluguel por nível acima do 1
  maintenanceBonusPerLevel: 0.08, // +8% de manutenção por nível acima do 1

  // Ênfase de cada categoria ao subir de nível (bônus por nível acima do 1).
  categoryProfiles: Object.freeze({
    alimentacao: Object.freeze({
      label: 'Velocidade e capacidade',
      ticket: 0.08, capacity: 0.12, serviceSpeed: 0.10,
      staffEfficiency: 0.05, attractiveness: 0.05, satisfaction: 0.8,
    }),
    moda: Object.freeze({
      label: 'Ticket e atratividade',
      ticket: 0.12, capacity: 0.07, serviceSpeed: 0.05,
      staffEfficiency: 0.06, attractiveness: 0.09, satisfaction: 0.9,
    }),
    tecnologia: Object.freeze({
      label: 'Capacidade e eficiência',
      ticket: 0.10, capacity: 0.11, serviceSpeed: 0.06,
      staffEfficiency: 0.10, attractiveness: 0.06, satisfaction: 0.7,
    }),
    beleza: Object.freeze({
      label: 'Satisfação e ticket',
      ticket: 0.11, capacity: 0.08, serviceSpeed: 0.07,
      staffEfficiency: 0.06, attractiveness: 0.07, satisfaction: 1.6,
    }),
    lazer: Object.freeze({
      label: 'Capacidade e atratividade',
      ticket: 0.10, capacity: 0.13, serviceSpeed: 0.07,
      staffEfficiency: 0.06, attractiveness: 0.10, satisfaction: 1.8,
    }),
    servicos: Object.freeze({
      label: 'Ticket e eficiência',
      ticket: 0.12, capacity: 0.08, serviceSpeed: 0.09,
      staffEfficiency: 0.09, attractiveness: 0.05, satisfaction: 1.2,
    }),
    casa: Object.freeze({
      label: 'Capacidade e ticket',
      ticket: 0.10, capacity: 0.12, serviceSpeed: 0.06,
      staffEfficiency: 0.06, attractiveness: 0.07, satisfaction: 1.0,
    }),
    saude: Object.freeze({
      label: 'Satisfação e eficiência',
      ticket: 0.11, capacity: 0.07, serviceSpeed: 0.08,
      staffEfficiency: 0.08, attractiveness: 0.05, satisfaction: 1.8,
    }),
  }),

  // Marcos visuais da fachada: elementos 3D novos que aparecem ao atingir o
  // nível (kit reutilizável em src/scene/evolution.js, cor da loja).
  visualMilestones: Object.freeze([
    Object.freeze({
      level: 2, label: 'Luzinhas e floreiras',
      description: 'Cordões de luzinhas na fachada, floreiras e bandeirinhas da cor da loja.',
    }),
    Object.freeze({
      level: 4, label: 'Placa iluminada e marquise',
      description: 'Moldura luminosa sobre a fachada, marquise ampliada e lanternas na entrada.',
    }),
    Object.freeze({
      level: 6, label: 'Pergolado na entrada',
      description: 'Pergolado de madeira com plantas penduradas cobrindo a área dos clientes.',
    }),
    Object.freeze({
      level: 8, label: 'Acabamento premium dourado',
      description: 'Cornija e detalhes dourados, tapete de entrada e topiárias em vasos dourados.',
    }),
    Object.freeze({
      level: 10, label: 'Estrela luminosa',
      description: 'Estrela dourada girando sobre o telhado: a loja vira ponto de referência da praça.',
    }),
  ]),
});

/**
 * Melhorias especiais por categoria (compra única, desbloqueadas pelo nível
 * da loja). `costFactor` é fração do custo de construção da loja; `effects`
 * usa as mesmas chaves dos perfis de categoria (satisfaction em pontos).
 * `visual` é a peça 3D correspondente em src/scene/evolution.js.
 */
export const SPECIAL_UPGRADES = Object.freeze([
  // ── Alimentação ──────────────────────────────────────────────────────────
  {
    id: 'cozinha-aprimorada', category: 'alimentacao', name: 'Cozinha aprimorada',
    unlockLevel: 2, costFactor: 0.18, visual: 'cozinha',
    description: 'Equipamentos novos e cardápio premium: o cliente gasta mais por visita.',
    effects: { ticket: 0.16 },
  },
  {
    id: 'atendimento-express', category: 'alimentacao', name: 'Atendimento express',
    unlockLevel: 4, costFactor: 0.30, visual: 'express',
    description: 'Balcão rápido e pedidos pelo totem: a equipe serve bem mais gente, sem fila.',
    effects: { serviceSpeed: 0.22, satisfaction: 4, ticket: 0.08 },
  },
  {
    id: 'mais-mesas', category: 'alimentacao', name: 'Mais mesas no terraço',
    unlockLevel: 6, costFactor: 0.50, visual: 'mesas',
    description: 'Terraço ampliado com mesas novas: comporta mais clientes e atrai quem passa.',
    effects: { capacity: 0.20, attractiveness: 0.08 },
  },
  // ── Moda ─────────────────────────────────────────────────────────────────
  {
    id: 'expositores-moda', category: 'moda', name: 'Expositores na vitrine',
    unlockLevel: 2, costFactor: 0.18, visual: 'expositores',
    description: 'Vitrine renovada com expositores iluminados: mais gente entra na loja.',
    effects: { attractiveness: 0.18, ticket: 0.06 },
  },
  {
    id: 'variedade-produtos', category: 'moda', name: 'Maior variedade',
    unlockLevel: 4, costFactor: 0.30, visual: 'variedade',
    description: 'Coleções novas toda semana: quem entra encontra mais o que comprar.',
    effects: { ticket: 0.16 },
  },
  {
    id: 'provadores', category: 'moda', name: 'Provadores confortáveis',
    unlockLevel: 6, costFactor: 0.50, visual: 'provadores',
    description: 'Provadores amplos e bem apresentados: mais clientes atendidos e satisfeitos.',
    effects: { capacity: 0.16, satisfaction: 5, ticket: 0.09 },
  },
  // ── Tecnologia ───────────────────────────────────────────────────────────
  {
    id: 'expositores-modernos', category: 'tecnologia', name: 'Expositores modernos',
    unlockLevel: 2, costFactor: 0.18, visual: 'tela',
    description: 'Bancadas interativas e telão de ofertas: a loja chama atenção de longe.',
    effects: { attractiveness: 0.16, ticket: 0.06 },
  },
  {
    id: 'equipamentos-tech', category: 'tecnologia', name: 'Equipamentos aprimorados',
    unlockLevel: 4, costFactor: 0.32, visual: 'bancada',
    description: 'Bancada técnica nova: a equipe resolve e vende com muito mais eficiência.',
    effects: { staffEfficiency: 0.18, serviceSpeed: 0.10 },
  },
  {
    id: 'experiencia-imersiva', category: 'tecnologia', name: 'Experiência imersiva',
    unlockLevel: 6, costFactor: 0.55, visual: 'imersiva',
    description: 'Área de testes com realidade virtual: mais clientes e compras maiores.',
    effects: { capacity: 0.18, ticket: 0.10 },
  },
  // ── Beleza ───────────────────────────────────────────────────────────────
  {
    id: 'cabines-beleza', category: 'beleza', name: 'Novos espaços de atendimento',
    unlockLevel: 2, costFactor: 0.18, visual: 'cabines',
    description: 'Cabines novas de atendimento: recebe mais clientes e chama mais atenção.',
    effects: { capacity: 0.16, attractiveness: 0.06, ticket: 0.05 },
  },
  {
    id: 'equipamentos-beleza', category: 'beleza', name: 'Equipamentos modernos',
    unlockLevel: 4, costFactor: 0.30, visual: 'equipamentos',
    description: 'Aparelhos de última geração: tratamentos premium e clientes mais felizes.',
    effects: { ticket: 0.14, satisfaction: 5 },
  },
  {
    id: 'lounge-beleza', category: 'beleza', name: 'Lounge de espera',
    unlockLevel: 6, costFactor: 0.50, visual: 'lounge',
    description: 'Espaço de espera acolhedor com poltronas e plantas: satisfação lá em cima.',
    effects: { satisfaction: 8, capacity: 0.12, attractiveness: 0.08, ticket: 0.08 },
  },
  // ── Lazer (Prompt 07) ────────────────────────────────────────────────────
  {
    id: 'salas-premium', category: 'lazer', name: 'Salas e atrações premium',
    unlockLevel: 2, costFactor: 0.18, visual: 'salas-premium',
    description: 'Poltronas reclináveis e máquinas novas: o público paga mais pela experiência.',
    effects: { ticket: 0.16, satisfaction: 3 },
  },
  {
    id: 'programacao-especial', category: 'lazer', name: 'Programação especial',
    unlockLevel: 4, costFactor: 0.30, visual: 'programacao',
    description: 'Pré-estreias, torneios e festas temáticas que puxam gente de longe.',
    effects: { attractiveness: 0.18, ticket: 0.06 },
  },
  {
    id: 'area-familia', category: 'lazer', name: 'Área da família ampliada',
    unlockLevel: 6, costFactor: 0.50, visual: 'familia',
    description: 'Espaço kids e lounge da família: comporta mais gente e segura o passeio.',
    effects: { capacity: 0.20, satisfaction: 6 },
  },
  // ── Serviços (Prompt 07) ─────────────────────────────────────────────────
  {
    id: 'atendimento-prioritario', category: 'servicos', name: 'Atendimento prioritário',
    unlockLevel: 2, costFactor: 0.18, visual: 'prioritario',
    description: 'Guichês rápidos e agendamento: menos fila, cliente mais satisfeito.',
    effects: { serviceSpeed: 0.18, satisfaction: 4 },
  },
  {
    id: 'servicos-premium', category: 'servicos', name: 'Serviços premium',
    unlockLevel: 4, costFactor: 0.30, visual: 'premium-servicos',
    description: 'Planos e pacotes premium que elevam o ticket médio do atendimento.',
    effects: { ticket: 0.16 },
  },
  {
    id: 'estrutura-ampliada', category: 'servicos', name: 'Estrutura ampliada',
    unlockLevel: 6, costFactor: 0.50, visual: 'estrutura',
    description: 'Mais guichês, salas e estações: atende bem mais clientes por minuto.',
    effects: { capacity: 0.18, staffEfficiency: 0.08 },
  },
  // ── Casa & Mercado (Etapa 18) ────────────────────────────────────────────
  {
    id: 'ambientes-montados', category: 'casa', name: 'Ambientes montados',
    unlockLevel: 2, costFactor: 0.18, visual: 'expositores',
    description: 'Cômodos decorados de verdade: o cliente se imagina morando ali e compra mais.',
    effects: { attractiveness: 0.14, ticket: 0.08 },
  },
  {
    id: 'entrega-montagem', category: 'casa', name: 'Entrega e montagem',
    unlockLevel: 4, costFactor: 0.30, visual: 'estrutura',
    description: 'Entrega rápida com montagem inclusa: compra grande sem medo.',
    effects: { ticket: 0.14, satisfaction: 4 },
  },
  {
    id: 'corredores-amplos', category: 'casa', name: 'Corredores amplos',
    unlockLevel: 6, costFactor: 0.50, visual: 'variedade',
    description: 'Mais corredores e variedade de itens: cabe bem mais gente comprando.',
    effects: { capacity: 0.20, attractiveness: 0.06 },
  },
  // ── Saúde & Bem-estar (Etapa 18) ─────────────────────────────────────────
  {
    id: 'agendamento-digital', category: 'saude', name: 'Agendamento digital',
    unlockLevel: 2, costFactor: 0.18, visual: 'prioritario',
    description: 'Agendamento e lembrete pelo celular: menos espera, agenda cheia.',
    effects: { serviceSpeed: 0.18, satisfaction: 4 },
  },
  {
    id: 'equipamentos-clinicos', category: 'saude', name: 'Equipamentos clínicos',
    unlockLevel: 4, costFactor: 0.32, visual: 'equipamentos',
    description: 'Aparelhos modernos e protocolos novos: tratamentos premium.',
    effects: { ticket: 0.15, satisfaction: 5 },
  },
  {
    id: 'espaco-bem-estar', category: 'saude', name: 'Espaço bem-estar',
    unlockLevel: 6, costFactor: 0.50, visual: 'lounge',
    description: 'Sala de relaxamento e jardim interno: o cuidado vira experiência.',
    effects: { satisfaction: 8, capacity: 0.12, attractiveness: 0.08 },
  },
]);

export const specialUpgradeById = (id) =>
  SPECIAL_UPGRADES.find((s) => s.id === id)
  // Especiais próprios das atrações (Etapa 14) também resolvem por id
  // (efeitos agregados e peça visual na cena).
  ?? ATTRACTION_SPECIALS.find((s) => s.id === id)
  ?? null;

export const specialsForCategory = (category) =>
  SPECIAL_UPGRADES.filter((s) => s.category === category);

/**
 * Nível geral do shopping e reputação (Prompt 06).
 *
 * XP soma fatores reais do empreendimento: lojas abertas, níveis das lojas,
 * melhorias especiais compradas, lojas automatizadas, receita acumulada,
 * expansões realizadas e
 * reputação. Os limiares são XP acumulado para cada nível: o nível 2 é
 * alcançável numa sessão construindo/evoluindo lojas, sem ser instantâneo.
 */
export const MALL_CONFIG = Object.freeze({
  maxLevel: 10,
  // XP acumulado necessário para os níveis 1–10.
  xpThresholds: Object.freeze([0, 170, 380, 700, 1150, 1750, 2600, 3800, 5400, 7500]),
  xp: Object.freeze({
    perStore: 30, // por loja aberta
    perStoreLevel: 15, // por nível de loja acima do 1 (somando todas)
    perSpecialUpgrade: 20, // por melhoria especial comprada
    perAutomatedStore: 20, // por loja com equipe completa
    perRevenueReal: 1 / 250, // 1 XP a cada R$ 250 de receita acumulada
    perExpansion: 150, // por área de expansão liberada (Prompt 07)
    reputationBase: 8, // reputação (0–100) acima disto rende XP (Prompt 09)
    reputationPerPoint: 0.8, // XP por ponto acima da base (≈ paridade com o 0–5 antigo)
  }),
  // Vagas extras de equipe por loja ao atingir níveis do shopping.
  staffSlotBonuses: Object.freeze([
    Object.freeze({ level: 4, slots: 1 }),
    Object.freeze({ level: 7, slots: 1 }),
  ]),
  // Desbloqueios nomeados por nível (além do bônus de fluxo de clientes,
  // que vale para todo nível: economyConfig.footTraffic.perMallLevelPerMin).
  unlocks: Object.freeze({
    2: Object.freeze(['TechPoint (loja de eletrônicos) liberada para construir', 'Setor Oeste (Alimentação) liberado para compra']),
    3: Object.freeze(['Banco Aurora liberado para construir', 'Setor Leste (Moda) liberado para compra']),
    4: Object.freeze(['+1 vaga de equipe em cada loja', 'Cinema Luz liberado para construir', 'Setor Norte (Beleza) liberado para compra']),
    5: Object.freeze(['Setor Noroeste (Tecnologia) liberado para compra']),
    6: Object.freeze(['Setor Nordeste (Lazer e Serviços) liberado para compra']),
    7: Object.freeze(['+1 vaga de equipe em cada loja']),
  }),
  // Reputação 0–100, satisfação e popularidade: ver reputationConfig.js.
  // Satisfação do cliente por loja (0–100), calculada na economia.
  satisfaction: Object.freeze({
    base: 82,
    queuePenaltyMax: 16, // fila: demanda muito acima do atendimento
    spareCapacityBonus: 5, // sobra de capacidade: atendimento tranquilo
    automationBonus: 6,
    managerBonus: 3,
    supervisorBonus: 2,
    perStoreLevel: 1, // por nível acima do 1
    storeLevelBonusCap: 9,
    productivityWeight: 20, // produtividade acima/abaixo de 100%
    productivityBonusCap: 6,
    min: 35,
    max: 99,
  }),
});
