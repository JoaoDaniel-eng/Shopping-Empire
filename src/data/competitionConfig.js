// ─────────────────────────────────────────────────────────────────────────────
// Concorrência comercial e mercado regional (Etapa 24) — dados puros.
//
// Seis empreendimentos fictícios disputam os visitantes potenciais da
// região com o shopping do jogador. Cada um tem perfil/estratégia próprios
// (preço baixo, família, luxo, tecnologia, entretenimento, tradição) e
// evolui em simulação leve — nenhum outro shopping é renderizado em 3D.
//
// Equilíbrio (regras de Joao): concorrente acompanha o estágio do jogador,
// nunca cresce mais rápido de forma injusta, não retira visitante
// arbitrariamente e não existe falência forçada. O efeito no fluxo é uma
// parcela visível da conta de clientes/min, com piso que protege o início
// e tetos nos dois sentidos (ver systems/competition.js).
// ─────────────────────────────────────────────────────────────────────────────

/** Dimensões de atratividade comparadas entre empreendimentos (0–100). */
export const ATTRACTIVENESS_DIMS = Object.freeze([
  Object.freeze({ id: 'reputation', label: 'Reputação', weight: 0.18 }),
  Object.freeze({ id: 'variety', label: 'Variedade de lojas', weight: 0.18 }),
  Object.freeze({ id: 'price', label: 'Preços', weight: 0.12 }),
  Object.freeze({ id: 'service', label: 'Atendimento', weight: 0.12 }),
  Object.freeze({ id: 'entertainment', label: 'Entretenimento', weight: 0.14 }),
  Object.freeze({ id: 'access', label: 'Acesso e transporte', weight: 0.12 }),
  Object.freeze({ id: 'marketing', label: 'Marketing', weight: 0.07 }),
  Object.freeze({ id: 'satisfaction', label: 'Satisfação', weight: 0.07 }),
]);

const rival = (def) => Object.freeze({
  ...def,
  categories: Object.freeze(def.categories),
  dims: Object.freeze(def.dims),
  strengths: Object.freeze(def.strengths),
  weaknesses: Object.freeze(def.weaknesses),
  map: Object.freeze(def.map),
});

/**
 * Concorrentes: `base` é o porte relativo inicial (multiplica a escala do
 * estágio do jogador — rival grande continua grande, mas limitado ao
 * estágio); `dims` são as forças iniciais por dimensão; `growth` é a
 * velocidade relativa de evolução (≤ 1 = nunca mais rápido que o ritmo de
 * referência do jogador); `focus` é onde a IA investe primeiro.
 */
export const RIVALS = Object.freeze([
  rival({
    id: 'galeria-popular', name: 'Galeria Popular do Centro', short: 'Galeria Popular',
    profile: 'popular', profileLabel: 'Shopping popular',
    logo: 'GP', shape: 'circulo', primary: '#e2603f', secondary: '#f7c948',
    slogan: 'Preço baixo todo dia, no coração da cidade',
    strategy: 'Preços baixos e giro rápido: promoções constantes e lojas populares.',
    base: 0.92, growth: 0.82, focus: 'price',
    categories: ['alimentacao', 'moda', 'casa', 'servicos'],
    dims: { reputation: 42, variety: 55, price: 86, service: 48, entertainment: 40, access: 66, marketing: 52, satisfaction: 55 },
    strengths: ['Preços agressivos', 'Localização central'],
    weaknesses: ['Pouco entretenimento', 'Atendimento irregular'],
    map: { x: 18, y: 30 },
  }),
  rival({
    id: 'parque-familia', name: 'Parque Família Center', short: 'Parque Família',
    profile: 'familiar', profileLabel: 'Shopping familiar',
    logo: 'PF', shape: 'arco', primary: '#2e9e6b', secondary: '#f7c948',
    slogan: 'O passeio de domingo da família inteira',
    strategy: 'Famílias e permanência longa: praça de alimentação, parque infantil e eventos de fim de semana.',
    base: 1.0, growth: 0.88, focus: 'entertainment',
    categories: ['alimentacao', 'moda', 'lazer', 'servicos'],
    dims: { reputation: 55, variety: 58, price: 62, service: 64, entertainment: 72, access: 58, marketing: 55, satisfaction: 70 },
    strengths: ['Famílias fiéis', 'Boa praça de alimentação'],
    weaknesses: ['Pouca tecnologia', 'Estacionamento apertado'],
    map: { x: 82, y: 24 },
  }),
  rival({
    id: 'reserva-luxo', name: 'Reserva Boulevard', short: 'Reserva Boulevard',
    profile: 'luxo', profileLabel: 'Shopping de luxo',
    logo: 'RB', shape: 'losango', primary: '#33265c', secondary: '#d9a05b',
    slogan: 'Marcas de prestígio em ambiente exclusivo',
    strategy: 'Luxo e prestígio: marcas reconhecidas, serviço impecável e poucas, mas caras, lojas.',
    base: 0.78, growth: 0.72, focus: 'reputation',
    categories: ['moda', 'beleza', 'alimentacao', 'saude'],
    dims: { reputation: 78, variety: 44, price: 30, service: 84, entertainment: 52, access: 62, marketing: 60, satisfaction: 80 },
    strengths: ['Prestígio altíssimo', 'Atendimento de excelência'],
    weaknesses: ['Preços altos', 'Pouca variedade popular'],
    map: { x: 68, y: 72 },
  }),
  rival({
    id: 'hub-tech', name: 'Hub Tech Plaza', short: 'Hub Tech',
    profile: 'tecnologia', profileLabel: 'Especializado em tecnologia',
    logo: 'HT', shape: 'hexagono', primary: '#123a5c', secondary: '#54e0f0',
    slogan: 'Lançamentos, games e assistência no mesmo lugar',
    strategy: 'Tecnologia e lançamentos: eletrônicos, games e assistência técnica forte.',
    base: 0.85, growth: 0.9, focus: 'variety',
    categories: ['tecnologia', 'lazer', 'servicos', 'alimentacao'],
    dims: { reputation: 60, variety: 50, price: 58, service: 66, entertainment: 64, access: 64, marketing: 72, satisfaction: 66 },
    strengths: ['Público jovem fiel', 'Marketing digital forte'],
    weaknesses: ['Fraco em moda e casa', 'Depende de lançamentos'],
    map: { x: 30, y: 78 },
  }),
  rival({
    id: 'arena-diversao', name: 'Arena Diversão Mall', short: 'Arena Diversão',
    profile: 'entretenimento', profileLabel: 'Voltado ao entretenimento',
    logo: 'AD', shape: 'estrela', primary: '#c94f7c', secondary: '#54e0f0',
    slogan: 'Cinema, boliche e show toda semana',
    strategy: 'Entretenimento como destino: atrações grandes, eventos e vida noturna.',
    base: 1.05, growth: 0.86, focus: 'entertainment',
    categories: ['lazer', 'alimentacao', 'moda', 'tecnologia'],
    dims: { reputation: 58, variety: 52, price: 55, service: 56, entertainment: 88, access: 60, marketing: 68, satisfaction: 68 },
    strengths: ['Melhor entretenimento da região', 'Eventos frequentes'],
    weaknesses: ['Lojas do dia a dia fracas', 'Filas nos fins de semana'],
    map: { x: 88, y: 62 },
  }),
  rival({
    id: 'centro-tradicional', name: 'Centro Comercial Tradição', short: 'Tradição',
    profile: 'tradicional', profileLabel: 'Centro comercial tradicional',
    logo: 'CT', shape: 'escudo', primary: '#8a5a2b', secondary: '#f7e3c2',
    slogan: 'Desde 1987 atendendo o bairro',
    strategy: 'Tradição e serviços do dia a dia: clientela antiga, preços justos e pouca pressa de mudar.',
    base: 0.88, growth: 0.62, focus: 'service',
    categories: ['servicos', 'casa', 'saude', 'alimentacao'],
    dims: { reputation: 62, variety: 48, price: 68, service: 70, entertainment: 34, access: 70, marketing: 38, satisfaction: 72 },
    strengths: ['Clientela fiel do bairro', 'Serviços completos'],
    weaknesses: ['Marketing fraco', 'Quase sem entretenimento'],
    map: { x: 12, y: 62 },
  }),
]);

export const rivalById = (id) => RIVALS.find((r) => r.id === id) ?? null;

/** Categorias do ranking regional (por pontuação composta do jogador). */
export const RANKING_TIERS = Object.freeze([
  Object.freeze({ id: 'iniciante', label: 'Empreendimento iniciante', min: 0 }),
  Object.freeze({ id: 'destaque', label: 'Destaque local', min: 48 }),
  Object.freeze({ id: 'referencia', label: 'Referência regional', min: 62 }),
  Object.freeze({ id: 'prestigio', label: 'Shopping de grande prestígio', min: 74 }),
  Object.freeze({ id: 'lider', label: 'Líder do mercado', min: 86 }),
]);

/**
 * Campanhas competitivas: disputam a atenção regional respeitando o
 * marketing existente — o bônus entra na atratividade (dimensão marketing
 * + empurrão temporário com teto próprio), nunca somado por fora do teto
 * combinado de fluxo temporário.
 */
export const COMPETITIVE_CAMPAIGNS = Object.freeze([
  Object.freeze({
    id: 'inauguracao-regional', name: 'Campanha de inauguração regional', icon: 'spark',
    description: 'Apresenta o shopping para a região inteira: mídia local, faixas e recepção especial.',
    cost: 1800, durationMinutes: 45, cooldownMinutes: 240, boost: 7,
    requirements: { stores: 1 },
  }),
  Object.freeze({
    id: 'semana-descontos', name: 'Semana de descontos', icon: 'money',
    description: 'Vitrines com desconto coordenado para disputar o cliente do shopping popular.',
    cost: 2600, durationMinutes: 60, cooldownMinutes: 300, boost: 8, category: null,
    requirements: { stores: 3 },
  }),
  Object.freeze({
    id: 'festival-gastronomico', name: 'Festival gastronômico', icon: 'foodcourt',
    description: 'Semana de sabores com as casas de alimentação em destaque na região.',
    cost: 3400, durationMinutes: 60, cooldownMinutes: 360, boost: 9, category: 'alimentacao',
    requirements: { categories: { alimentacao: 2 } },
  }),
  Object.freeze({
    id: 'evento-tecnologia', name: 'Evento de tecnologia', icon: 'chip',
    description: 'Lançamentos e demonstrações para atrair o público do Hub Tech.',
    cost: 4200, durationMinutes: 60, cooldownMinutes: 360, boost: 9, category: 'tecnologia',
    requirements: { categories: { tecnologia: 1 } },
  }),
  Object.freeze({
    id: 'temporada-moda', name: 'Temporada de moda', icon: 'spark',
    description: 'Desfiles e vitrines renovadas disputando o público fashion da região.',
    cost: 4200, durationMinutes: 60, cooldownMinutes: 360, boost: 9, category: 'moda',
    requirements: { categories: { moda: 2 } },
  }),
  Object.freeze({
    id: 'campanha-familiar', name: 'Campanha familiar', icon: 'kids',
    description: 'Programação para crianças e famílias, mirando o público do Parque Família.',
    cost: 3000, durationMinutes: 60, cooldownMinutes: 300, boost: 8, category: 'lazer',
    requirements: { stores: 4 },
  }),
  Object.freeze({
    id: 'grande-liquidacao', name: 'Grande liquidação regional', icon: 'bolt',
    description: 'A liquidação mais comentada da região: fluxo forte por pouco tempo.',
    cost: 9000, durationMinutes: 90, cooldownMinutes: 720, boost: 13,
    requirements: { stores: 8, mallLevel: 3 },
  }),
]);

export const campaignById = (id) =>
  COMPETITIVE_CAMPAIGNS.find((c) => c.id === id) ?? null;

/**
 * Eventos competitivos regionais: premiação periódica por mérito medido na
 * simulação (ciclo de jogo). Recompensa em dinheiro + reconhecimento
 * (troféu cosmético no painel) — sem nova moeda, resgate único por ciclo.
 */
export const COMPETITIVE_EVENTS = Object.freeze([
  Object.freeze({
    id: 'melhor-shopping', name: 'Melhor shopping da região', icon: 'trophy',
    description: 'Pontuação composta geral mais alta entre os empreendimentos.',
    metric: 'overall', reward: 12000,
  }),
  Object.freeze({
    id: 'maior-crescimento', name: 'Maior crescimento comercial', icon: 'upgrade',
    description: 'Maior ganho de participação de mercado no ciclo.',
    metric: 'growth', reward: 8000,
  }),
  Object.freeze({
    id: 'melhor-experiencia', name: 'Melhor experiência para visitantes', icon: 'star',
    description: 'Satisfação e atendimento mais bem avaliados da região.',
    metric: 'experience', reward: 8000,
  }),
  Object.freeze({
    id: 'maior-variedade', name: 'Maior variedade de lojas', icon: 'grid',
    description: 'Mix comercial mais completo entre os concorrentes.',
    metric: 'variety', reward: 8000,
  }),
  Object.freeze({
    id: 'melhor-entretenimento', name: 'Melhor centro de entretenimento', icon: 'entertainment',
    description: 'Entretenimento mais forte da região.',
    metric: 'entertainment', reward: 8000,
  }),
  Object.freeze({
    id: 'melhor-infraestrutura', name: 'Melhor infraestrutura', icon: 'admin',
    description: 'Acesso, transporte e estacionamento mais bem resolvidos.',
    metric: 'infrastructure', reward: 8000,
  }),
]);

export const competitiveEventById = (id) =>
  COMPETITIVE_EVENTS.find((e) => e.id === id) ?? null;

/** Tetos e ritmos da concorrência (equilíbrio idle). */
export const COMPETITION_CONFIG = Object.freeze({
  // Efeito no fluxo: participação conquistada vira fator com tetos.
  // Abaixo de `floorStores` lojas o fator é 1 (início protegido).
  floorStores: 3,
  maxFlowBonus: 0.10, // líder regional atrai até +10% de clientes
  maxFlowPenalty: 0.06, // atrás dos rivais, no máximo −6% (nunca trava)
  // Participação "justa" de referência: com atratividade igual à média dos
  // rivais, o fator é ~1; conquistar acima disso rende bônus.
  referenceShare: 1 / 7,
  // Evolução dos rivais: pontos de atratividade por hora de jogo, sempre
  // puxados para o estágio do jogador (não fogem nem desabam).
  rivalGrowthPerHour: 1.1,
  rivalCatchUpBand: 14, // rival no máximo ~14 pts acima do jogador por estágio
  rivalFloorBand: 26, // e no máximo ~26 abaixo (mercado continua vivo)
  actionEveryMinutes: 30, // decisão da IA a cada ~30 min de jogo por rival
  // Mercado regional.
  basePopulation: 180000,
  populationPerStore: 6500,
  populationPerLevel: 22000,
  marketGrowthPerHour: 0.004, // +0,4%/h de jogo, com teto
  marketGrowthCap: 0.6,
  // Histórico de participação/ranking (amostras limitadas no save).
  historyEveryMinutes: 15,
  historyCap: 96,
  // Eventos competitivos: ciclo de premiação em minutos de jogo.
  eventCycleMinutes: 480,
  // Campanhas competitivas simultâneas e teto de empurrão.
  maxActiveCampaigns: 2,
  campaignBoostCap: 16,
});
