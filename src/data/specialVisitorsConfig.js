// ─────────────────────────────────────────────────────────────────────────────
// Clientes VIP, personalidades e visitantes especiais (Etapa 25) — dados.
//
// Visitantes especiais são pessoas nomeadas e reconhecíveis que fazem parte
// do MESMO fluxo de clientes/min do shopping (não são visitantes extras
// contados por cima): o gasto deles é uma fatia atribuída das vendas reais
// das lojas (estoque real consumido pela cesta da Etapa 20), e os efeitos
// de fidelidade/influência/eventos entram como parcela visível e com teto
// na conta aberta de clientes. Sem segunda moeda, sem dinheiro artificial
// pela presença de um personagem.
// ─────────────────────────────────────────────────────────────────────────────

export const SPECIAL_VISITORS_CONFIG = Object.freeze({
  maxConcurrent: 6, // pool visual e de simulação (performance)
  flowCap: 0.06, // teto total do bônus de fluxo (fidelidade+influência+eventos)
  temporaryCap: 0.035, // teto da parte temporária (influenciador/celebridade/evento)
  storeSalesCap: 0.045, // teto do fator de ticket por afinidade premium/fiel
  popularityCap: 4, // teto de popularidade (avaliações + fidelidade)
  reviewCap: 30, // avaliações guardadas
  historyCap: 40, // visitas recentes guardadas
  opportunityCooldownMinutes: 240,
  eventCooldownMinutes: 180,
});

export const VISITOR_KINDS = Object.freeze({
  vip: Object.freeze({
    label: 'Cliente VIP', icon: 'crown', color: '#b8860b',
    description: 'Alto poder de compra, procura lojas premium e valoriza atendimento.',
    unlock: Object.freeze({ mallLevel: 2, reputation: 32, stores: 3 }),
  }),
  frequente: Object.freeze({
    label: 'Cliente frequente', icon: 'people', color: '#2e9e6b',
    description: 'Visita sempre, tem lojas favoritas e vira fiel com o tempo.',
    unlock: Object.freeze({ stores: 1 }),
  }),
  influenciador: Object.freeze({
    label: 'Influenciador', icon: 'megaphone', color: '#c94f7c',
    description: 'Divulga lojas e eventos; a visita aumenta a visibilidade por um tempo.',
    unlock: Object.freeze({ mallLevel: 3, reputation: 42, stores: 5 }),
  }),
  empresario: Object.freeze({
    label: 'Empresário/investidor', icon: 'finance', color: '#123a5c',
    description: 'Avalia o complexo e pode abrir oportunidades e contratos.',
    unlock: Object.freeze({ mallLevel: 4, reputation: 50, stores: 7 }),
  }),
  celebridade: Object.freeze({
    label: 'Celebridade fictícia', icon: 'star', color: '#7a3fa0',
    description: 'Aparições atraem público e prestígio para o shopping.',
    unlock: Object.freeze({ mallLevel: 6, reputation: 62, stores: 10, attractions: 2 }),
  }),
  turista: Object.freeze({
    label: 'Turista', icon: 'target', color: '#2e7d7b',
    description: 'Fica mais tempo, circula pelos setores e gasta em lazer e comida.',
    unlock: Object.freeze({ stores: 2 }),
  }),
});

export const PERSONALITIES = Object.freeze({
  economico: Object.freeze({ label: 'Econômico', trait: 'Compara preços e adora promoção; gasta menos por visita, volta sempre.' }),
  consumista: Object.freeze({ label: 'Consumista', trait: 'Compra por impulso e leva vários itens de uma vez.' }),
  exigente: Object.freeze({ label: 'Exigente', trait: 'Só fica satisfeito com atendimento, limpeza e estoque em dia.' }),
  familiar: Object.freeze({ label: 'Familiar', trait: 'Passeia com a família e valoriza lazer e alimentação.' }),
  tecnologia: Object.freeze({ label: 'Entusiasta de tecnologia', trait: 'Corre para lançamentos de eletrônicos e games.' }),
  moda: Object.freeze({ label: 'Apaixonado por moda', trait: 'Vitrine nova é parada obrigatória; segue tendências.' }),
  gastronomia: Object.freeze({ label: 'Interessado em gastronomia', trait: 'Conhece cada restaurante e avalia o cardápio.' }),
  entretenimento: Object.freeze({ label: 'Amante de entretenimento', trait: 'Cinema, boliche e fliperama são o destino principal.' }),
});

/** Níveis de fidelidade (pontos acumulados com visitas satisfatórias). */
export const LOYALTY_TIERS = Object.freeze([
  Object.freeze({ id: 'visitante', label: 'Visitante', points: 0 }),
  Object.freeze({ id: 'recorrente', label: 'Cliente recorrente', points: 40 }),
  Object.freeze({ id: 'fiel', label: 'Cliente fiel', points: 120 }),
  Object.freeze({ id: 'especial', label: 'Cliente especial', points: 280 }),
  Object.freeze({ id: 'vip', label: 'Cliente VIP', points: 520 }),
]);

const person = (def) => Object.freeze({
  ...def,
  favorites: Object.freeze(def.favorites),
  look: Object.freeze(def.look),
});

/**
 * Roster nomeado. `look.model` é a silhueta low-poly própria (ver
 * lowpolyModels.createSpecialVisitorVariant); cores/cabelo/acessório
 * diferenciam cada pessoa sem virar cópia recolorida.
 * `intervalMinutes`: ritmo médio entre visitas; `stayMinutes`: permanência;
 * `spendCap`: teto de gasto atribuído por visita (fatia das vendas reais).
 */
export const SPECIAL_PEOPLE = Object.freeze([
  person({
    id: 'helena-prado', name: 'Helena Prado', kind: 'vip', personality: 'exigente',
    ageLabel: '45–55 anos', style: 'Elegante clássico', favorites: ['moda', 'beleza'],
    purchasingPower: 2.8, intervalMinutes: 95, stayMinutes: 26, spendCap: 900,
    look: { model: 'vip-f', skin: 0xf2c79b, hair: 0x3a2a1c, hairStyle: 'bun', primary: 0x33265c, accent: 0xd9a05b },
  }),
  person({
    id: 'ricardo-vale', name: 'Ricardo Vale', kind: 'vip', personality: 'consumista',
    ageLabel: '35–45 anos', style: 'Social premium', favorites: ['tecnologia', 'moda'],
    purchasingPower: 2.6, intervalMinutes: 110, stayMinutes: 22, spendCap: 820,
    look: { model: 'vip-m', skin: 0xd99e6a, hair: 0x14100c, hairStyle: 'short', primary: 0x1f2a44, accent: 0xf2b544 },
  }),
  person({
    id: 'sofia-lume', name: 'Sofia Lume', kind: 'vip', personality: 'moda',
    ageLabel: '30–40 anos', style: 'Alta moda', favorites: ['moda', 'beleza'],
    purchasingPower: 3.0, intervalMinutes: 130, stayMinutes: 28, spendCap: 980,
    look: { model: 'vip-f', skin: 0xa96b42, hair: 0x14100c, hairStyle: 'long', primary: 0x7a1f3d, accent: 0xf7c948 },
  }),
  person({
    id: 'dona-cleusa', name: 'Dona Cleusa', kind: 'frequente', personality: 'economico',
    ageLabel: '60+ anos', style: 'Confortável do bairro', favorites: ['casa', 'alimentacao'],
    purchasingPower: 0.7, intervalMinutes: 42, stayMinutes: 30, spendCap: 160,
    look: { model: 'frequente-f', skin: 0xd99e6a, hair: 0xd8d8d8, hairStyle: 'bun', primary: 0x5a7a8a, accent: 0xfff3df },
  }),
  person({
    id: 'seu-osmar', name: 'Seu Osmar', kind: 'frequente', personality: 'economico',
    ageLabel: '55–65 anos', style: 'Camisa e boina', favorites: ['servicos', 'casa'],
    purchasingPower: 0.75, intervalMinutes: 48, stayMinutes: 24, spendCap: 180,
    look: { model: 'frequente-m', skin: 0xf2c79b, hair: 0xb0b0b0, hairStyle: 'bald', primary: 0x6b5a4a, accent: 0x8a5a2b },
  }),
  person({
    id: 'familia-rocha', name: 'Família Rocha', kind: 'frequente', personality: 'familiar',
    ageLabel: 'Casal + criança', style: 'Passeio de domingo', favorites: ['lazer', 'alimentacao'],
    purchasingPower: 1.2, intervalMinutes: 70, stayMinutes: 38, spendCap: 340,
    look: { model: 'familia', skin: 0xf2c79b, hair: 0x3a2a1c, hairStyle: 'ponytail', primary: 0xe2603f, accent: 0x2e9e6b },
  }),
  person({
    id: 'julia-melo', name: 'Júlia Melo', kind: 'frequente', personality: 'gastronomia',
    ageLabel: '25–35 anos', style: 'Casual urbano', favorites: ['alimentacao', 'beleza'],
    purchasingPower: 1.1, intervalMinutes: 55, stayMinutes: 26, spendCap: 280,
    look: { model: 'frequente-f', skin: 0xffd9b3, hair: 0x8a5a2b, hairStyle: 'curly', primary: 0xf2785c, accent: 0xffffff },
  }),
  person({
    id: 'pedro-santos', name: 'Pedro Santos', kind: 'frequente', personality: 'tecnologia',
    ageLabel: '20–30 anos', style: 'Moletom e tênis', favorites: ['tecnologia', 'lazer'],
    purchasingPower: 0.95, intervalMinutes: 60, stayMinutes: 24, spendCap: 260,
    look: { model: 'frequente-m', skin: 0x7a4a2b, hair: 0x14100c, hairStyle: 'short', primary: 0x3a9ad9, accent: 0x24365e },
  }),
  person({
    id: 'bia-trends', name: 'Bia Trends', kind: 'influenciador', personality: 'moda',
    ageLabel: '20–30 anos', style: 'Moderno colorido', favorites: ['moda', 'beleza'],
    purchasingPower: 1.4, intervalMinutes: 150, stayMinutes: 30, spendCap: 420,
    followers: '480 mil seguidores',
    look: { model: 'influenciador-f', skin: 0xf2c79b, hair: 0xe94f64, hairStyle: 'long', primary: 0xc94f7c, accent: 0x54e0f0 },
  }),
  person({
    id: 'leo-tech', name: 'Léo Tech', kind: 'influenciador', personality: 'tecnologia',
    ageLabel: '25–35 anos', style: 'Street tech', favorites: ['tecnologia', 'lazer'],
    purchasingPower: 1.5, intervalMinutes: 165, stayMinutes: 28, spendCap: 460,
    followers: '720 mil seguidores',
    look: { model: 'influenciador-m', skin: 0xd99e6a, hair: 0x14100c, hairStyle: 'curly', primary: 0x123a5c, accent: 0x54e0f0 },
  }),
  person({
    id: 'gabi-sabores', name: 'Gabi Sabores', kind: 'influenciador', personality: 'gastronomia',
    ageLabel: '30–40 anos', style: 'Criativo gastronômico', favorites: ['alimentacao', 'casa'],
    purchasingPower: 1.3, intervalMinutes: 180, stayMinutes: 34, spendCap: 400,
    followers: '310 mil seguidores',
    look: { model: 'influenciador-f', skin: 0xa96b42, hair: 0x3a2a1c, hairStyle: 'curly', primary: 0xf2b544, accent: 0xe2603f },
  }),
  person({
    id: 'marcos-invest', name: 'Marcos Invest', kind: 'empresario', personality: 'exigente',
    ageLabel: '40–50 anos', style: 'Terno e pasta', favorites: ['servicos', 'tecnologia'],
    purchasingPower: 2.2, intervalMinutes: 210, stayMinutes: 20, spendCap: 650,
    look: { model: 'empresario-m', skin: 0xf2c79b, hair: 0x3a2a1c, hairStyle: 'short', primary: 0x24365e, accent: 0xb9502f },
  }),
  person({
    id: 'clara-negocios', name: 'Clara Negócios', kind: 'empresario', personality: 'consumista',
    ageLabel: '35–45 anos', style: 'Executiva', favorites: ['moda', 'servicos'],
    purchasingPower: 2.4, intervalMinutes: 230, stayMinutes: 22, spendCap: 700,
    look: { model: 'empresario-f', skin: 0x7a4a2b, hair: 0x14100c, hairStyle: 'bun', primary: 0x2e5c5a, accent: 0xf7c948 },
  }),
  person({
    id: 'aurora-estrela', name: 'Aurora Estrela', kind: 'celebridade', personality: 'entretenimento',
    ageLabel: 'Cantora fictícia', style: 'Brilho de palco', favorites: ['lazer', 'moda'],
    purchasingPower: 2.9, intervalMinutes: 420, stayMinutes: 36, spendCap: 900,
    followers: 'Fama regional',
    look: { model: 'celebridade-f', skin: 0xffd9b3, hair: 0xd9b26a, hairStyle: 'long', primary: 0x7a3fa0, accent: 0xf7c948 },
  }),
  person({
    id: 'rafa-campeao', name: 'Rafa Campeão', kind: 'celebridade', personality: 'entretenimento',
    ageLabel: 'Atleta fictício', style: 'Esportivo premium', favorites: ['lazer', 'moda'],
    purchasingPower: 2.5, intervalMinutes: 460, stayMinutes: 30, spendCap: 760,
    followers: 'Fama regional',
    look: { model: 'celebridade-m', skin: 0xa96b42, hair: 0x14100c, hairStyle: 'short', primary: 0x2e9e6b, accent: 0xffffff },
  }),
  person({
    id: 'casal-viajante', name: 'Casal Viajante', kind: 'turista', personality: 'familiar',
    ageLabel: 'Turistas de fora', style: 'Mochila e câmera', favorites: ['lazer', 'alimentacao'],
    purchasingPower: 1.6, intervalMinutes: 120, stayMinutes: 48, spendCap: 520,
    look: { model: 'turista-f', skin: 0xffd9b3, hair: 0xd9b26a, hairStyle: 'ponytail', primary: 0x2e7d7b, accent: 0xf2b544 },
  }),
  person({
    id: 'kenji-turista', name: 'Kenji, o turista', kind: 'turista', personality: 'tecnologia',
    ageLabel: 'Turista internacional', style: 'Câmera no pescoço', favorites: ['tecnologia', 'alimentacao'],
    purchasingPower: 1.8, intervalMinutes: 140, stayMinutes: 44, spendCap: 580,
    look: { model: 'turista-m', skin: 0xf2c79b, hair: 0x14100c, hairStyle: 'short', primary: 0xe94f64, accent: 0xffffff },
  }),
  person({
    id: 'familia-mochila', name: 'Família Mochila', kind: 'turista', personality: 'entretenimento',
    ageLabel: 'Família em viagem', style: 'Chapéu e mochilas', favorites: ['lazer', 'moda'],
    purchasingPower: 1.5, intervalMinutes: 160, stayMinutes: 52, spendCap: 560,
    look: { model: 'familia', skin: 0xd99e6a, hair: 0x8a5a2b, hairStyle: 'long', primary: 0x3a9ad9, accent: 0xf2785c },
  }),
]);

export const specialPersonById = (id) =>
  SPECIAL_PEOPLE.find((p) => p.id === id) ?? null;

/**
 * Programa de relacionamento: benefícios ligáveis com custo de ativação e
 * custo por minuto enquanto ativos (registrado nas finanças). Efeitos com
 * teto: fluxo, fidelidade, avaliação e desconto no ticket.
 */
export const RELATIONSHIP_BENEFITS = Object.freeze([
  Object.freeze({
    id: 'clube-fidelidade', name: 'Clube de fidelidade', icon: 'people',
    description: 'Cartão do shopping com pontos por visita: clientes fiéis voltam mais.',
    setupCost: 2500, costPerMin: 1.6, unlock: Object.freeze({ stores: 2 }),
    effects: Object.freeze({ flow: 0.008, loyaltyGain: 0.35, review: 2 }),
  }),
  Object.freeze({
    id: 'descontos-fieis', name: 'Descontos para fiéis', icon: 'money',
    description: 'Desconto real no ticket de quem é fiel: margem menor, visita mais frequente.',
    setupCost: 1800, costPerMin: 1.1, unlock: Object.freeze({ stores: 3 }),
    effects: Object.freeze({ flow: 0.01, loyaltyGain: 0.2, ticketDiscount: 0.015, review: 3 }),
  }),
  Object.freeze({
    id: 'promocoes-personalizadas', name: 'Promoções personalizadas', icon: 'megaphone',
    description: 'Ofertas nas categorias favoritas de cada cliente conhecido.',
    setupCost: 3200, costPerMin: 2.0, unlock: Object.freeze({ mallLevel: 3, stores: 5 }),
    effects: Object.freeze({ flow: 0.012, loyaltyGain: 0.25, review: 2 }),
  }),
  Object.freeze({
    id: 'atendimento-prioritario', name: 'Atendimento prioritário VIP', icon: 'crown',
    description: 'Fila preferencial e equipe dedicada para VIPs e clientes especiais.',
    setupCost: 4500, costPerMin: 2.8, unlock: Object.freeze({ mallLevel: 3, reputation: 40, stores: 5 }),
    effects: Object.freeze({ flow: 0.006, loyaltyGain: 0.3, review: 6, vipSpend: 0.15 }),
  }),
  Object.freeze({
    id: 'eventos-exclusivos', name: 'Eventos exclusivos', icon: 'star',
    description: 'Pré-estreias e encontros fechados para clientes especiais e influenciadores.',
    setupCost: 6000, costPerMin: 3.4, unlock: Object.freeze({ mallLevel: 4, reputation: 50, stores: 7 }),
    effects: Object.freeze({ flow: 0.014, loyaltyGain: 0.3, review: 4 }),
  }),
  Object.freeze({
    id: 'experiencias-vip', name: 'Experiências VIP', icon: 'spark',
    description: 'Lounge, degustações e experiências premium que viram avaliação positiva.',
    setupCost: 9000, costPerMin: 4.6, unlock: Object.freeze({ mallLevel: 5, reputation: 58, stores: 9 }),
    effects: Object.freeze({ flow: 0.016, loyaltyGain: 0.4, review: 7, vipSpend: 0.25 }),
  }),
]);

export const relationshipBenefitById = (id) =>
  RELATIONSHIP_BENEFITS.find((b) => b.id === id) ?? null;

/**
 * Eventos com visitantes especiais. Usam o mesmo relógio/tetos temporários
 * do marketing e da concorrência (bônus dentro do teto temporário da
 * Etapa 25); um evento especial por vez.
 */
export const SPECIAL_EVENTS = Object.freeze([
  Object.freeze({
    id: 'visita-celebridade', name: 'Visita de celebridade', icon: 'star', kind: 'celebridade',
    description: 'Aurora Estrela passeia pelo shopping e atrai fãs para as lojas.',
    cost: 8000, durationMinutes: 90, flowBoost: 0.03, rewardXp: 120,
    unlock: Object.freeze({ mallLevel: 6, reputation: 62, stores: 10, attractions: 2 }),
  }),
  Object.freeze({
    id: 'encontro-influenciador', name: 'Encontro com influenciador', icon: 'megaphone', kind: 'influenciador',
    description: 'Encontro com fãs e conteúdo ao vivo nas lojas mais populares.',
    cost: 3500, durationMinutes: 75, flowBoost: 0.024, rewardXp: 80,
    unlock: Object.freeze({ mallLevel: 3, reputation: 42, stores: 5 }),
  }),
  Object.freeze({
    id: 'lancamento-produto', name: 'Lançamento de produto', icon: 'spark', kind: 'vip',
    description: 'Clientes VIP conhecem o lançamento premium antes de todo mundo.',
    cost: 4200, durationMinutes: 60, flowBoost: 0.018, rewardXp: 70,
    unlock: Object.freeze({ mallLevel: 3, reputation: 40, stores: 5 }),
  }),
  Object.freeze({
    id: 'encontro-colecionadores', name: 'Encontro de colecionadores', icon: 'trophy', kind: 'frequente',
    description: 'Colecionadores trocam itens e lotam as lojas de nicho.',
    cost: 2200, durationMinutes: 80, flowBoost: 0.016, rewardXp: 55,
    unlock: Object.freeze({ stores: 4 }),
  }),
  Object.freeze({
    id: 'feira-tecnologia', name: 'Feira de tecnologia', icon: 'chip', kind: 'empresario',
    description: 'Empresários e entusiastas testam novidades de eletrônicos e games.',
    cost: 5500, durationMinutes: 100, flowBoost: 0.022, rewardXp: 95,
    unlock: Object.freeze({ mallLevel: 4, stores: 7, category: 'tecnologia' }),
  }),
  Object.freeze({
    id: 'desfile-moda', name: 'Desfile de moda', icon: 'star', kind: 'influenciador',
    description: 'Passarela na praça com as marcas do shopping e convidados VIP.',
    cost: 6000, durationMinutes: 85, flowBoost: 0.026, rewardXp: 105,
    unlock: Object.freeze({ mallLevel: 4, reputation: 52, stores: 8, category: 'moda' }),
  }),
  Object.freeze({
    id: 'evento-gastronomico', name: 'Evento gastronômico', icon: 'chef', kind: 'turista',
    description: 'Degustações e chefs convidados atraem turistas e famílias.',
    cost: 3800, durationMinutes: 95, flowBoost: 0.02, rewardXp: 75,
    unlock: Object.freeze({ stores: 5, category: 'alimentacao' }),
  }),
  Object.freeze({
    id: 'encontro-familiar', name: 'Encontro familiar', icon: 'people', kind: 'frequente',
    description: 'Atividades para famílias fiéis e crianças nas atrações.',
    cost: 1800, durationMinutes: 90, flowBoost: 0.015, rewardXp: 50,
    unlock: Object.freeze({ stores: 3, attractions: 1 }),
  }),
]);

export const specialEventById = (id) =>
  SPECIAL_EVENTS.find((e) => e.id === id) ?? null;

/** Dimensões avaliadas pelos visitantes especiais (condições reais). */
export const REVIEW_DIMS = Object.freeze([
  Object.freeze({ id: 'atendimento', label: 'Atendimento', route: 'funcionarios', fix: 'Reforce as equipes das lojas mais cheias.' }),
  Object.freeze({ id: 'variedade', label: 'Variedade de lojas', route: 'construir', fix: 'Abra lojas de categorias que ainda faltam.' }),
  Object.freeze({ id: 'produtos', label: 'Produtos e estoque', route: 'estoque', fix: 'Reponha prateleiras esgotadas e cuide dos preços.' }),
  Object.freeze({ id: 'precos', label: 'Preços', route: 'estoque', fix: 'Preços muito acima do padrão afastam até cliente fiel.' }),
  Object.freeze({ id: 'entretenimento', label: 'Entretenimento', route: 'entretenimento', fix: 'Novas atrações aumentam a permanência e a nota.' }),
  Object.freeze({ id: 'limpeza', label: 'Limpeza e organização', route: 'qualidade', fix: 'Distribua limpeza e manutenção pelas áreas.' }),
  Object.freeze({ id: 'acessibilidade', label: 'Acesso e transporte', route: 'mobilidade', fix: 'Ônibus, táxi, bike e vagas facilitam a chegada.' }),
]);
