// ─────────────────────────────────────────────────────────────────────────────
// Marketing, publicidade e campanhas promocionais (Etapa 16) — dados puros.
//
// Campanhas, promoções, eventos promocionais, segmentos de público e
// espaços publicitários são registros de configuração: adicionar um novo é
// só acrescentar um item aqui (a lógica vive em systems/marketing.js).
//
// Regras de equilíbrio (pedido do Joao): bônus temporários com teto e
// decaimento, sem acumular campanhas ilimitadas nem duplicadas, marketing
// não ignora capacidade/fila/estacionamento/circulação (o fluxo extra
// continua passando por todos esses limites na economia) e retorno medido
// na economia real — estimativa honesta antes, resultado atribuído depois.
// ─────────────────────────────────────────────────────────────────────────────

export const MARKETING_CAPS = Object.freeze({
  // Limites de ações simultâneas.
  maxCampaignsWithDepartment: 3,
  maxCampaignsWithoutDepartment: 1,
  maxPromotions: 2,
  // Tetos combinados de todas as ações de marketing ativas.
  trafficBonusCap: 0.35, // +35% de fluxo potencial no máximo
  popularityBonusCap: 12, // pontos de popularidade temporária
  salesFactorCap: 1.25, // fator de vendas por loja vindo do marketing
  // Teto combinado marketing + evento de entretenimento (Etapa 14).
  combinedTemporaryTrafficCap: 0.5,
  combinedTemporarySalesCap: 1.45,
  // Decaimento: efeito cheio no início, caindo linearmente até este piso
  // no fim da duração (a média do período entra na estimativa).
  decayFloor: 0.55,
  // Eficiência da equipe de marketing (Etapa 15) sobre as campanhas.
  teamFactorMin: 0.6,
  teamFactorMax: 1.3,
  noDepartmentFactor: 0.65, // campanha básica sem departamento
  // Espaços publicitários ampliam alcance/eficiência com teto.
  adSpaceFactorCap: 1.25,
  // Histórico persistente de campanhas concluídas.
  historyLimit: 30,
  // Inauguração: janela para organizar após a construção.
  openingWindowMinutes: 30,
  openingDurationMinutes: 10,
  openingTrafficBonus: 0.08,
  openingPopularityBonus: 4,
  openingXp: 40,
});

/** Frentes de campanha publicitária. */
export const CAMPAIGN_FRONTS = Object.freeze([
  { id: 'local', label: 'Publicidade local' },
  { id: 'digital', label: 'Publicidade digital' },
  { id: 'grande-alcance', label: 'Grande alcance' },
]);

/**
 * Campanhas publicitárias. `trafficBonus` é o aumento potencial de fluxo
 * (antes de equipe/segmento/espaços/decaimento e dos tetos); `reach` é o
 * alcance estimado de pessoas; as mais caras alcançam mais, mas nem
 * sempre têm o melhor custo-benefício. Visitante de campanha chega
 * qualificado (intenção de compra): além do fluxo, converte em vendas
 * com fator proporcional ao bônus de fluxo, dentro dos tetos — sem isso,
 * num shopping com fila, atrair gente não geraria retorno nenhum. `basic: true` pode rodar sem o
 * departamento de marketing (com eficiência menor); as demais exigem o
 * departamento ativo.
 */
export const CAMPAIGNS = Object.freeze([
  // ── Local ────────────────────────────────────────────────────────────────
  {
    id: 'panfletagem', name: 'Panfletagem no bairro', front: 'local', icon: 'megaphone',
    description: 'Equipe distribuindo panfletos nas ruas e comércios do entorno.',
    color: '#e2603f', cost: 750, durationMinutes: 20, reach: 2500,
    trafficBonus: 0.06, popularityBonus: 2, cooldownMinutes: 20, basic: true,
    requirements: {},
  },
  {
    id: 'anuncios-pontos-comerciais', name: 'Anúncios em pontos comerciais', front: 'local', icon: 'store',
    description: 'Cartazes e displays em padarias, farmácias e mercados parceiros.',
    color: '#d97b2f', cost: 1250, durationMinutes: 25, reach: 6000,
    trafficBonus: 0.08, popularityBonus: 3, cooldownMinutes: 30,
    requirements: { stores: 3 },
  },
  {
    id: 'outdoors-bairro', name: 'Outdoors do bairro', front: 'local', icon: 'gallery',
    description: 'Painéis nas avenidas de acesso com a cara do shopping.',
    color: '#c94f7c', cost: 2300, durationMinutes: 30, reach: 18000,
    trafficBonus: 0.10, popularityBonus: 4, cooldownMinutes: 45,
    requirements: { mallLevel: 3, stores: 5 },
  },
  {
    id: 'divulgacao-regional', name: 'Divulgação regional', front: 'local', icon: 'target',
    description: 'Rádio local, jornal da cidade e carro de som nos bairros vizinhos.',
    color: '#9b5de5', cost: 4600, durationMinutes: 30, reach: 42000,
    trafficBonus: 0.13, popularityBonus: 5, cooldownMinutes: 60,
    requirements: { mallLevel: 4, reputation: 40, stores: 7 },
  },
  // ── Digital ──────────────────────────────────────────────────────────────
  {
    id: 'redes-sociais', name: 'Redes sociais do shopping', front: 'digital', icon: 'people',
    description: 'Posts, stories e vídeos curtos das lojas e atrações.',
    color: '#3a9ad9', cost: 1000, durationMinutes: 20, reach: 9000,
    trafficBonus: 0.08, popularityBonus: 3, cooldownMinutes: 25, basic: true,
    requirements: { stores: 2 },
  },
  {
    id: 'anuncios-digitais', name: 'Anúncios digitais segmentados', front: 'digital', icon: 'target',
    description: 'Mídia paga geolocalizada para quem está perto do shopping.',
    color: '#2e6fd8', cost: 2600, durationMinutes: 25, reach: 35000,
    trafficBonus: 0.12, popularityBonus: 4, cooldownMinutes: 45,
    requirements: { mallLevel: 3, stores: 5 },
  },
  {
    id: 'influenciadores', name: 'Influenciadores convidados', front: 'digital', icon: 'star',
    description: 'Criadores fictícios da cidade passeando e postando do shopping.',
    color: '#e94f64', cost: 4600, durationMinutes: 25, reach: 90000,
    trafficBonus: 0.15, popularityBonus: 7, cooldownMinutes: 75,
    requirements: { mallLevel: 5, reputation: 50, stores: 9 },
  },
  {
    id: 'divulgacao-eventos', name: 'Divulgação de eventos', front: 'digital', icon: 'entertainment',
    description: 'Campanha digital focada nas atrações e na programação de lazer.',
    color: '#7a5fb0', cost: 3300, durationMinutes: 25, reach: 40000,
    trafficBonus: 0.11, popularityBonus: 5, cooldownMinutes: 50,
    requirements: { mallLevel: 4, attractions: 2 },
  },
  // ── Grande alcance ───────────────────────────────────────────────────────
  {
    id: 'grandes-paineis', name: 'Grandes painéis na rodovia', front: 'grande-alcance', icon: 'gallery',
    description: 'Painéis gigantes nas entradas da cidade, impossíveis de ignorar.',
    color: '#1f7a6d', cost: 6150, durationMinutes: 30, reach: 140000,
    trafficBonus: 0.16, popularityBonus: 6, cooldownMinutes: 90,
    requirements: { mallLevel: 5, reputation: 55, stores: 10 },
  },
  {
    id: 'campanha-tv', name: 'Campanha televisiva fictícia', front: 'grande-alcance', icon: 'film',
    description: 'Comercial em horário nobre da TV regional fictícia.',
    color: '#3d2a6b', cost: 9450, durationMinutes: 30, reach: 420000,
    trafficBonus: 0.24, popularityBonus: 9, cooldownMinutes: 120,
    requirements: { mallLevel: 6, reputation: 62, stores: 12 },
  },
  {
    id: 'campanha-institucional', name: 'Campanha institucional', front: 'grande-alcance', icon: 'admin',
    description: 'Filme de marca sobre a história do shopping na cidade.',
    color: '#8a6d1f', cost: 7800, durationMinutes: 40, reach: 260000,
    trafficBonus: 0.14, popularityBonus: 11, cooldownMinutes: 120,
    requirements: { mallLevel: 6, reputation: 60, stores: 11 },
  },
  {
    id: 'campanha-inauguracao', name: 'Divulgação de inauguração', front: 'grande-alcance', icon: 'spark',
    description: 'Mídia pesada anunciando a novidade mais recente do shopping.',
    color: '#e2603f', cost: 5350, durationMinutes: 20, reach: 70000,
    trafficBonus: 0.14, popularityBonus: 6, cooldownMinutes: 60,
    requirements: { mallLevel: 4, stores: 6 },
  },
  // Etapa 26: campanha da data comemorativa organizada, no mesmo centro
  // de marketing (mesmos limites, decaimento, atribuição e tetos).
  Object.freeze({
    id: 'campanha-sazonal', name: 'Campanha sazonal da data', front: 'digital', icon: 'star',
    description: 'Divulga a comemoração atual do calendário: decoração, atividades e produtos temáticos.',
    color: '#b91c1c', cost: 2400, durationMinutes: 30, reach: 26000,
    trafficBonus: 0.09, popularityBonus: 4, cooldownMinutes: 45, basic: true,
    requirements: { stores: 2 },
  }),
]);

export const campaignById = (id) => CAMPAIGNS.find((c) => c.id === id) ?? null;

/**
 * Promoções comerciais por categoria/frente. O desconto é real, mas
 * pequeno: o fator de vendas já é o resultado líquido (mais gente
 * comprando compensa o desconto) e nunca torna a operação negativa por
 * padrão. Coexistem com eventos da Etapa 14 dentro dos tetos combinados.
 */
export const PROMOTIONS = Object.freeze([
  {
    id: 'dia-de-ofertas', name: 'Dia de Ofertas', icon: 'money', color: '#e2603f',
    description: 'Descontos pontuais em todo o shopping por um dia de movimento.',
    cost: 1500, durationMinutes: 15, trafficBonus: 0.05, popularityBonus: 2,
    salesBonus: { scope: 'all', key: null, factor: 1.07 },
    cooldownMinutes: 40, requirements: { stores: 3 },
  },
  {
    id: 'liquidacao-roupas', name: 'Liquidação de Roupas', icon: 'store', color: '#c94f7c',
    description: 'Troca de coleção: moda com preços de queima de estoque.',
    cost: 2400, durationMinutes: 20, trafficBonus: 0.04, popularityBonus: 2,
    salesBonus: { scope: 'category', key: 'moda', factor: 1.20 },
    cooldownMinutes: 50, requirements: { categories: { moda: 2 } },
  },
  {
    id: 'promocao-tecnologia', name: 'Promoção de Tecnologia', icon: 'chip', color: '#2e6fd8',
    description: 'Parcelamento e brindes nas lojas de eletrônicos e celulares.',
    cost: 3300, durationMinutes: 20, trafficBonus: 0.04, popularityBonus: 2,
    salesBonus: { scope: 'category', key: 'tecnologia', factor: 1.20 },
    cooldownMinutes: 50, requirements: { categories: { tecnologia: 1 } },
  },
  {
    id: 'promocao-praca-alimentacao', name: 'Promoções da Praça de Alimentação', icon: 'foodcourt', color: '#d97b2f',
    description: 'Combos e sobremesa grátis para segurar o visitante no almoço.',
    cost: 2100, durationMinutes: 20, trafficBonus: 0.05, popularityBonus: 3,
    salesBonus: { scope: 'category', key: 'alimentacao', factor: 1.18 },
    cooldownMinutes: 45, requirements: { categories: { alimentacao: 2 } },
  },
  {
    id: 'semana-beleza', name: 'Semana da Beleza', icon: 'spark', color: '#9b5de5',
    description: 'Amostras, demonstrações e kits promocionais de beleza.',
    cost: 2700, durationMinutes: 20, trafficBonus: 0.04, popularityBonus: 3,
    salesBonus: { scope: 'category', key: 'beleza', factor: 1.20 },
    cooldownMinutes: 50, requirements: { categories: { beleza: 1 } },
  },
  {
    id: 'combo-cinema', name: 'Combo Cinema + Pipoca', icon: 'film', color: '#3d2a6b',
    description: 'Ingresso com pipoca e refrigerante nas atrações de cinema.',
    cost: 3600, durationMinutes: 20, trafficBonus: 0.05, popularityBonus: 3,
    salesBonus: { scope: 'group', key: 'cinema', factor: 1.22 },
    cooldownMinutes: 55, requirements: { groups: { cinema: 1 } },
  },
  {
    id: 'semana-descontos-lojas', name: 'Semana de Descontos nas Lojas', icon: 'target', color: '#1f7a6d',
    description: 'Semana inteira de etiquetas vermelhas em todas as vitrines.',
    cost: 5400, durationMinutes: 25, trafficBonus: 0.08, popularityBonus: 4,
    salesBonus: { scope: 'all', key: null, factor: 1.10 },
    cooldownMinutes: 70, requirements: { mallLevel: 4, stores: 6 },
  },
]);

export const promotionById = (id) => PROMOTIONS.find((p) => p.id === id) ?? null;

/**
 * Segmentos de público-alvo. A afinidade com o shopping atual depende dos
 * estabelecimentos disponíveis: campanha mirando um segmento rende mais
 * quando há lojas/atrações da preferência dele e menos quando não há.
 */
export const AUDIENCE_SEGMENTS = Object.freeze([
  {
    id: 'geral', name: 'Público geral', icon: 'visitors', color: '#2e7d7b',
    description: 'Todo mundo da cidade, sem recorte específico.',
    categories: [], groups: [],
  },
  {
    id: 'familias', name: 'Famílias', icon: 'people', color: '#e2603f',
    description: 'Pais e crianças em passeio de fim de semana.',
    categories: ['alimentacao', 'lazer'], groups: ['diversao', 'alimentacao'],
  },
  {
    id: 'jovens', name: 'Jovens', icon: 'bolt', color: '#e94f64',
    description: 'Turma do cinema, do fliperama e das redes sociais.',
    categories: ['lazer', 'tecnologia', 'moda'], groups: ['cinema', 'diversao'],
  },
  {
    id: 'tecnologia', name: 'Fãs de tecnologia', icon: 'chip', color: '#2e6fd8',
    description: 'Quem troca de celular e testa gadget novo.',
    categories: ['tecnologia'], groups: ['diversao'],
  },
  {
    id: 'moda', name: 'Consumidores de moda', icon: 'store', color: '#c94f7c',
    description: 'Quem vem pela vitrine e sai com sacola.',
    categories: ['moda', 'beleza'], groups: [],
  },
  {
    id: 'gastronomia', name: 'Amantes de gastronomia', icon: 'foodcourt', color: '#d97b2f',
    description: 'Quem escolhe o shopping pelo almoço e pelo jantar.',
    categories: ['alimentacao'], groups: ['alimentacao'],
  },
  {
    id: 'entretenimento', name: 'Público de entretenimento', icon: 'entertainment', color: '#7a5fb0',
    description: 'Quem vem pelo programa: cinema, boliche, show e exposição.',
    categories: ['lazer'], groups: ['cinema', 'diversao', 'experiencias'],
  },
]);

export const segmentById = (id) =>
  AUDIENCE_SEGMENTS.find((s) => s.id === id) ?? AUDIENCE_SEGMENTS[0];

/**
 * Eventos promocionais temporários (identidade visual própria, objetivo e
 * recompensa). Iniciados pelo jogador quando elegível — sem calendário
 * real obrigatório. Reusam o modelo de objetivo dos eventos da Etapa 14
 * (métrica + linha de base + recompensa única), com tetos combinados.
 */
export const PROMO_EVENTS = Object.freeze([
  {
    id: 'black-friday', name: 'Black Friday do Shopping', icon: 'bolt', color: '#232323',
    description: 'O dia mais louco do ano: filas na porta e etiquetas pretas.',
    cost: 20000, durationMinutes: 20, cooldownMinutes: 180,
    trafficBonus: 0.18, popularityBonus: 6,
    salesBonus: { scope: 'all', key: null, factor: 1.15 },
    objective: { metric: 'revenue', base: 40000, perStore: 6000, label: 'de receita durante a Black Friday' },
    reward: { money: 30000, xp: 150 },
    requirements: { mallLevel: 5, stores: 8 },
  },
  {
    id: 'natal', name: 'Natal Iluminado', icon: 'spark', color: '#b03030',
    description: 'Árvore gigante, Papai Noel e compras de presente.',
    cost: 16000, durationMinutes: 25, cooldownMinutes: 180,
    trafficBonus: 0.15, popularityBonus: 9,
    salesBonus: { scope: 'all', key: null, factor: 1.10 },
    objective: { metric: 'customers', base: 600, perStore: 50, label: 'clientes atendidos no Natal' },
    reward: { money: 24000, xp: 140 },
    requirements: { mallLevel: 4, stores: 6 },
  },
  {
    id: 'dia-das-criancas', name: 'Dia das Crianças', icon: 'kids', color: '#f2a03d',
    description: 'Personagens, oficinas e presente para a criançada.',
    cost: 10000, durationMinutes: 18, cooldownMinutes: 150,
    trafficBonus: 0.13, popularityBonus: 7,
    salesBonus: { scope: 'group', key: 'diversao', factor: 1.25 },
    objective: { metric: 'attractionVisitors', base: 180, perStore: 14, label: 'visitantes em atrações no Dia das Crianças' },
    reward: { money: 16000, xp: 110 },
    requirements: { mallLevel: 4, groups: { diversao: 1 } },
  },
  {
    id: 'festival-verao', name: 'Festival de Verão', icon: 'star', color: '#e2801f',
    description: 'Sorvete, música e promoções de estação quente.',
    cost: 12000, durationMinutes: 20, cooldownMinutes: 150,
    trafficBonus: 0.14, popularityBonus: 7,
    salesBonus: { scope: 'category', key: 'alimentacao', factor: 1.18 },
    objective: { metric: 'customers', base: 500, perStore: 45, label: 'clientes atendidos no Festival de Verão' },
    reward: { money: 18000, xp: 120 },
    requirements: { mallLevel: 4, stores: 6 },
  },
  {
    id: 'semana-consumidor', name: 'Semana do Consumidor', icon: 'money', color: '#1f7a6d',
    description: 'Direitos do consumidor e ofertas em todas as lojas.',
    cost: 9000, durationMinutes: 20, cooldownMinutes: 150,
    trafficBonus: 0.11, popularityBonus: 5,
    salesBonus: { scope: 'all', key: null, factor: 1.09 },
    objective: { metric: 'revenue', base: 25000, perStore: 4000, label: 'de receita na Semana do Consumidor' },
    reward: { money: 15000, xp: 100 },
    requirements: { mallLevel: 3, stores: 5 },
  },
  {
    id: 'volta-as-aulas', name: 'Volta às Aulas', icon: 'target', color: '#2e6fd8',
    description: 'Material escolar, mochilas e tênis novos para o ano letivo.',
    cost: 8000, durationMinutes: 18, cooldownMinutes: 150,
    trafficBonus: 0.10, popularityBonus: 5,
    salesBonus: { scope: 'category', key: 'moda', factor: 1.18 },
    objective: { metric: 'customers', base: 400, perStore: 35, label: 'clientes atendidos na Volta às Aulas' },
    reward: { money: 13000, xp: 95 },
    requirements: { mallLevel: 3, categories: { moda: 1 } },
  },
  {
    id: 'aniversario-shopping', name: 'Aniversário do Shopping', icon: 'trophy', color: '#c9a227',
    description: 'Bolo gigante, sorteios e a festa da casa.',
    cost: 18000, durationMinutes: 25, cooldownMinutes: 240,
    trafficBonus: 0.16, popularityBonus: 10,
    salesBonus: { scope: 'all', key: null, factor: 1.12 },
    objective: { metric: 'customers', base: 700, perStore: 55, label: 'clientes atendidos no aniversário' },
    reward: { money: 28000, xp: 180 },
    requirements: { mallLevel: 5, reputation: 55, stores: 9 },
  },
]);

export const promoEventById = (id) => PROMO_EVENTS.find((e) => e.id === id) ?? null;

/**
 * Espaços publicitários físicos no mapa. Cada um tem posição coerente
 * (entrada, rua, praça, fachada), níveis de melhoria e amplia o alcance
 * das campanhas com teto. Poucos e bem posicionados: nada de poluir o
 * mapa nem bloquear lojas/circulação.
 */
export const AD_SPACES = Object.freeze([
  {
    id: 'totem-entrada', name: 'Totem da entrada', icon: 'megaphone',
    description: 'Totem luminoso ao lado do portal principal, visto por quem chega a pé.',
    model: 'totem', x: -8.6, z: 21.5, ry: 0.5,
    costs: [3000, 7000, 15000], reachPerLevel: 0.02,
    requirements: {},
  },
  {
    id: 'banners-entrada', name: 'Banners do portal', icon: 'spark',
    description: 'Bandeiras verticais nos pilares da entrada com a arte da campanha.',
    model: 'banners', x: 0, z: 23.2, ry: 0,
    costs: [4500, 10000, 20000], reachPerLevel: 0.02,
    requirements: { stores: 3 },
  },
  {
    id: 'painel-digital-praca', name: 'Painel digital da praça', icon: 'gallery',
    description: 'Telão na praça central exibindo campanhas e programação.',
    model: 'digital', x: 8.8, z: 3.2, ry: -0.6,
    costs: [9000, 20000, 40000], reachPerLevel: 0.03,
    requirements: { mallLevel: 3, stores: 5 },
  },
  {
    id: 'outdoor-rua', name: 'Outdoor da rua principal', icon: 'gallery',
    description: 'Outdoor voltado para a rua e o estacionamento, visto de carro.',
    model: 'outdoor', x: -20, z: 27.6, ry: 0.15,
    costs: [12000, 26000, 52000], reachPerLevel: 0.03,
    requirements: { mallLevel: 4, stores: 6 },
  },
  {
    id: 'placas-estacionamento', name: 'Placas do estacionamento', icon: 'parking',
    description: 'Placas promocionais nas vias do estacionamento principal.',
    model: 'placas', x: 20, z: 27.6, ry: -0.15,
    costs: [7000, 16000, 32000], reachPerLevel: 0.02,
    requirements: { mallLevel: 3, stores: 5 },
  },
  {
    id: 'telao-fachada', name: 'Telão da fachada', icon: 'film',
    description: 'Grande telão sobre a fachada anunciando campanhas para a cidade.',
    model: 'telao', x: 0, z: 20.4, ry: 0,
    costs: [30000, 65000, 130000], reachPerLevel: 0.04,
    requirements: { mallLevel: 6, reputation: 60, stores: 10 },
  },
]);

export const adSpaceById = (id) => AD_SPACES.find((a) => a.id === id) ?? null;
