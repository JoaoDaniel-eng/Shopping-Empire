// ─────────────────────────────────────────────────────────────────────────────
// Calendário sazonal, datas comemorativas e grandes eventos (Etapa 26).
//
// Calendário INTERNO em tempo de jogo acelerado e confiável — não depende
// da data real do aparelho:
//   1 dia de jogo  = 5 minutos reais de jogo ativo
//   1 mês de jogo  = 30 dias  = 150 minutos (2h30)
//   1 ano de jogo  = 360 dias = 1.800 minutos (30h de jogo)
// Uma data comemorativa dura de 5 a 21 dias de jogo (25 a 105 minutos
// reais): dá para organizar, divulgar, vender produto temático e concluir
// o objetivo numa sessão, e o ano inteiro gira em ritmo jogável. O relógio
// do calendário só anda com tempo de jogo processado (tick online e coleta
// offline dentro dos tetos) — adiantar o relógio do dispositivo não gera
// recompensa ilimitada, e evento concluído não reinicia na mesma edição.
//
// O efeito econômico é UMA parcela visível e com teto na conta aberta de
// clientes/min (organizar a data atrai movimento); produto temático entra
// na cesta real de estoque das categorias do evento; campanha sazonal é
// uma campanha do centro de marketing existente; recompensa cosmética
// desbloqueada fica para sempre. Sem moeda nova, sem sistema paralelo.
// ─────────────────────────────────────────────────────────────────────────────

export const SEASONAL_CONFIG = Object.freeze({
  minutesPerDay: 5, // minutos reais de jogo por dia do calendário
  daysPerMonth: 30,
  monthsPerYear: 12,
  // Partida nova/migrada nasce em 15 de novembro do ano 1: Black Friday
  // logo ali e o Natal em seguida — a primeira temporada já mostra o
  // sistema sem choque (nada organizado, nenhum custo retroativo).
  startMonth: 11, // novembro (1–12)
  startDay: 15,
  flowCap: 0.12, // teto do bônus de fluxo sazonal organizado
  activityFlowBonus: 0.02, // atividade em andamento (dentro do teto)
  salesFactorCap: 1.18, // teto do fator de vendas das categorias do evento
  popularityCap: 5, // teto de popularidade sazonal
  historyCap: 40, // edições encerradas guardadas
  // Produto temático na cesta: fatia pequena e real do ticket da loja.
  productUnitsPerCustomer: 0.09,
  productPriceFactor: 1.05, // preço padrão × ticket médio da loja
  productCostRatio: 0.42,
  productSpace: 0.6,
  productShare: 0.12,
});

/** Meses do calendário interno (30 dias cada). */
export const SEASONAL_MONTHS = Object.freeze([
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]);

/**
 * Níveis de qualidade da comemoração: custo, efeito e exigências sobem
 * juntos — evento maior pede infraestrutura, equipe e investimento.
 */
export const SEASONAL_TIERS = Object.freeze([
  Object.freeze({
    id: 'basico', label: 'Evento básico', costFactor: 1, flowFactor: 1,
    capacity: 120, operationPerMin: 0.8,
    requirements: Object.freeze({ stores: 1 }),
    description: 'Decoração da praça e programação simples para começar.',
  }),
  Object.freeze({
    id: 'local', label: 'Evento local', costFactor: 2.2, flowFactor: 1.45,
    capacity: 320, operationPerMin: 1.8,
    requirements: Object.freeze({ stores: 3, mallLevel: 2 }),
    description: 'Atrai o bairro: mais decoração, atividades e divulgação.',
  }),
  Object.freeze({
    id: 'festival', label: 'Grande festival', costFactor: 4.5, flowFactor: 1.95,
    capacity: 750, operationPerMin: 3.6,
    requirements: Object.freeze({ stores: 6, mallLevel: 4, reputation: 45, staff: 18 }),
    description: 'Programação o dia todo com equipe dedicada ao evento.',
  }),
  Object.freeze({
    id: 'regional', label: 'Evento regional', costFactor: 8, flowFactor: 2.5,
    capacity: 1500, operationPerMin: 6.2,
    requirements: Object.freeze({ stores: 10, mallLevel: 6, reputation: 58, staff: 32, attractions: 2 }),
    description: 'A cidade inteira fica sabendo: estrutura e atrações envolvidas.',
  }),
  Object.freeze({
    id: 'prestigio', label: 'Celebração de prestígio', costFactor: 14, flowFactor: 3.1,
    capacity: 2600, operationPerMin: 10,
    requirements: Object.freeze({ stores: 14, mallLevel: 8, reputation: 72, staff: 48, attractions: 3 }),
    description: 'O evento vira referência regional e marca o calendário da cidade.',
  }),
]);

export const seasonalTierById = (id) =>
  SEASONAL_TIERS.find((t) => t.id === id) ?? SEASONAL_TIERS[0];

const ev = (def) => Object.freeze({
  ...def,
  categories: Object.freeze(def.categories),
  productCategories: Object.freeze(def.productCategories ?? def.categories),
  activity: Object.freeze(def.activity),
  cosmetic: Object.freeze(def.cosmetic),
});

/**
 * Datas comemorativas do ano. `startDay`/`durationDays` em dias do mês de
 * jogo (30 dias). `flowBonus` é o bônus-base de fluxo do evento básico
 * organizado (o nível de qualidade multiplica, teto total +12%).
 * `salesBonus` multiplica as vendas das categorias do evento (teto 1,18 e
 * dentro do teto combinado temporário da economia).
 */
export const SEASONAL_EVENTS = Object.freeze([
  // ── Janeiro ──────────────────────────────────────────────────────────────
  ev({
    id: 'liquidacao-verao', name: 'Liquidação de Verão', icon: 'money', theme: 'verao',
    month: 1, startDay: 2, durationDays: 12, color: '#f2a541',
    description: 'Vitrines de verão com preços de liquidação e clima de praia na praça.',
    categories: ['moda', 'beleza'], flowBonus: 0.045, salesBonus: 1.08, baseCost: 2200,
    productName: 'Kit verão da estação',
    activity: { name: 'Feira de verão', kind: 'feira', cost: 900, durationMinutes: 20, capacity: 180 },
    cosmetic: { id: 'guarda-sol-verao', label: 'Guarda-sol de verão da praça', kind: 'decoracao' },
  }),
  ev({
    id: 'volta-atividades', name: 'Volta às Atividades', icon: 'grid', theme: 'volta',
    month: 1, startDay: 16, durationDays: 10, color: '#3a9ad9',
    description: 'Material escolar, papelaria e organização para recomeçar o ano.',
    categories: ['tecnologia', 'casa'], flowBonus: 0.035, salesBonus: 1.06, baseCost: 1800,
    productName: 'Kit volta às atividades',
    activity: { name: 'Oficina de organização', kind: 'oficina', cost: 700, durationMinutes: 15, capacity: 120 },
    cosmetic: { id: 'mochila-colecao', label: 'Mochila da coleção escolar', kind: 'acessorio' },
  }),
  // ── Fevereiro ────────────────────────────────────────────────────────────
  ev({
    id: 'carnaval', name: 'Carnaval no Shopping', icon: 'spark', theme: 'carnaval',
    month: 2, startDay: 8, durationDays: 10, color: '#e94f64',
    description: 'Banners coloridos, confete, bloquinho na praça e fantasias nas vitrines.',
    categories: ['moda', 'lazer', 'alimentacao'], flowBonus: 0.06, salesBonus: 1.09, baseCost: 3200,
    productName: 'Fantasia de carnaval',
    activity: { name: 'Bloquinho da praça', kind: 'show', cost: 1400, durationMinutes: 25, capacity: 320 },
    cosmetic: { id: 'mascara-carnaval', label: 'Máscara de carnaval dourada', kind: 'acessorio' },
  }),
  ev({
    id: 'festival-verao', name: 'Festival de Verão', icon: 'entertainment', theme: 'verao',
    month: 2, startDay: 20, durationDays: 9, color: '#f2785c',
    description: 'Shows, sorvete e programação ao ar livre para aproveitar o calor.',
    categories: ['alimentacao', 'lazer'], flowBonus: 0.05, salesBonus: 1.08, baseCost: 2800,
    productName: 'Combo festival de verão',
    activity: { name: 'Show de verão', kind: 'show', cost: 1600, durationMinutes: 25, capacity: 300 },
    cosmetic: { id: 'palco-verao', label: 'Palco de verão da praça', kind: 'arquitetura' },
  }),
  // ── Março ────────────────────────────────────────────────────────────────
  ev({
    id: 'semana-consumidor', name: 'Semana do Consumidor', icon: 'money', theme: 'consumidor',
    month: 3, startDay: 8, durationDays: 10, color: '#2e9e6b',
    description: 'Descontos reais, kits promocionais e vitrines chamando para dentro.',
    categories: ['tecnologia', 'moda', 'casa'], flowBonus: 0.055, salesBonus: 1.1, baseCost: 3000,
    productName: 'Kit semana do consumidor',
    activity: { name: 'Feira de ofertas', kind: 'feira', cost: 1100, durationMinutes: 20, capacity: 260 },
    cosmetic: { id: 'sacola-consumidor', label: 'Sacola colecionável do consumidor', kind: 'acessorio' },
  }),
  ev({
    id: 'festival-gastronomico-sazonal', name: 'Festival Gastronômico', icon: 'foodcourt', theme: 'gastronomico',
    month: 3, startDay: 20, durationDays: 9, color: '#d97b2f',
    description: 'Barracas, chefs convidados e degustações pela praça de alimentação.',
    categories: ['alimentacao'], flowBonus: 0.05, salesBonus: 1.1, baseCost: 3000,
    productName: 'Prato especial do festival',
    activity: { name: 'Aula-show com chef', kind: 'oficina', cost: 1300, durationMinutes: 20, capacity: 200 },
    cosmetic: { id: 'barraca-gourmet', label: 'Barraca gourmet permanente', kind: 'decoracao' },
  }),
  // ── Abril ────────────────────────────────────────────────────────────────
  ev({
    id: 'pascoa', name: 'Páscoa no Shopping', icon: 'spark', theme: 'pascoa',
    month: 4, startDay: 10, durationDays: 12, color: '#c94f7c',
    description: 'Ovos decorativos, coelho da Páscoa, jardins coloridos e muito chocolate.',
    categories: ['alimentacao', 'casa'], flowBonus: 0.055, salesBonus: 1.1, baseCost: 3000,
    productName: 'Ovo de chocolate artesanal',
    activity: { name: 'Caça aos ovos em família', kind: 'familia', cost: 1000, durationMinutes: 20, capacity: 240 },
    cosmetic: { id: 'ovo-gigante-pascoa', label: 'Ovo gigante de Páscoa da praça', kind: 'decoracao' },
  }),
  ev({
    id: 'feira-chocolates', name: 'Feira de Chocolates', icon: 'foodcourt', theme: 'pascoa',
    month: 4, startDay: 24, durationDays: 6, color: '#8a5a2b',
    description: 'Chocolatiers fictícios, degustação e kits presenteáveis.',
    categories: ['alimentacao'], flowBonus: 0.04, salesBonus: 1.09, baseCost: 2000,
    productName: 'Caixa de bombons da feira',
    activity: { name: 'Degustação guiada', kind: 'oficina', cost: 800, durationMinutes: 15, capacity: 140 },
    cosmetic: { id: 'fonte-chocolate', label: 'Fonte de chocolate cenográfica', kind: 'decoracao' },
  }),
  // ── Maio ─────────────────────────────────────────────────────────────────
  ev({
    id: 'dia-das-maes', name: 'Dia das Mães', icon: 'people', theme: 'maes',
    month: 5, startDay: 4, durationDays: 12, color: '#e2608a',
    description: 'Flores, presentes e vitrines pensadas para homenagear as mães.',
    categories: ['moda', 'beleza', 'casa'], flowBonus: 0.06, salesBonus: 1.11, baseCost: 3400,
    productName: 'Kit presente Dia das Mães',
    activity: { name: 'Ensaio fotográfico em família', kind: 'familia', cost: 1100, durationMinutes: 20, capacity: 220 },
    cosmetic: { id: 'jardim-maes', label: 'Jardim de flores das mães', kind: 'decoracao' },
  }),
  ev({
    id: 'festival-moda', name: 'Festival de Moda', icon: 'gallery', theme: 'moda',
    month: 5, startDay: 18, durationDays: 10, color: '#7a3fa0',
    description: 'Desfiles, coleções novas e influenciadores de moda pelo shopping.',
    categories: ['moda', 'beleza'], flowBonus: 0.05, salesBonus: 1.1, baseCost: 3200,
    productName: 'Coleção especial do festival',
    activity: { name: 'Desfile na praça', kind: 'desfile', cost: 1800, durationMinutes: 25, capacity: 300 },
    cosmetic: { id: 'passarela-moda', label: 'Passarela permanente da praça', kind: 'arquitetura' },
  }),
  // ── Junho ────────────────────────────────────────────────────────────────
  ev({
    id: 'festa-junina', name: 'Festa Junina', icon: 'spark', theme: 'junina',
    month: 6, startDay: 3, durationDays: 18, color: '#e2603f',
    description: 'Bandeirinhas, barracas, fogueira cenográfica, quadrilha e comidas típicas.',
    categories: ['alimentacao', 'moda', 'lazer'], flowBonus: 0.06, salesBonus: 1.1, baseCost: 3400,
    productName: 'Kit festa junina',
    activity: { name: 'Quadrilha da praça', kind: 'show', cost: 1200, durationMinutes: 25, capacity: 340 },
    cosmetic: { id: 'fogueira-junina', label: 'Fogueira cenográfica junina', kind: 'decoracao' },
  }),
  ev({
    id: 'festival-inverno', name: 'Festival de Inverno', icon: 'entertainment', theme: 'inverno',
    month: 6, startDay: 23, durationDays: 7, color: '#5a7a8a',
    description: 'Chocolate quente, cinema e programação aconchegante para o frio.',
    categories: ['alimentacao', 'lazer', 'moda'], flowBonus: 0.045, salesBonus: 1.08, baseCost: 2600,
    productName: 'Combo inverno aconchegante',
    activity: { name: 'Cinema ao ar livre de inverno', kind: 'show', cost: 1400, durationMinutes: 25, capacity: 240 },
    cosmetic: { id: 'lareira-inverno', label: 'Lareira cenográfica de inverno', kind: 'decoracao' },
  }),
  // ── Julho ────────────────────────────────────────────────────────────────
  ev({
    id: 'ferias-escolares', name: 'Férias Escolares', icon: 'people', theme: 'ferias',
    month: 7, startDay: 3, durationDays: 16, color: '#f2b544',
    description: 'Crianças de férias: atrações cheias, oficinas e programação em família.',
    categories: ['lazer', 'alimentacao'], flowBonus: 0.055, salesBonus: 1.09, baseCost: 3000,
    productName: 'Kit férias em família',
    activity: { name: 'Oficina criativa infantil', kind: 'familia', cost: 900, durationMinutes: 20, capacity: 260 },
    cosmetic: { id: 'roda-gigante-mini', label: 'Mini roda-gigante decorativa', kind: 'arquitetura' },
  }),
  ev({
    id: 'festival-entretenimento', name: 'Festival de Entretenimento', icon: 'film', theme: 'entretenimento',
    month: 7, startDay: 21, durationDays: 9, color: '#9b5de5',
    description: 'Cinema, games, boliche e shows disputando o público das férias.',
    categories: ['lazer', 'tecnologia'], flowBonus: 0.05, salesBonus: 1.09, baseCost: 3200,
    productName: 'Passaporte do festival',
    activity: { name: 'Torneio de games da praça', kind: 'competicao', cost: 1500, durationMinutes: 25, capacity: 280 },
    cosmetic: { id: 'letreiro-neon-festival', label: 'Letreiro neon do festival', kind: 'fachada' },
  }),
  // ── Agosto ───────────────────────────────────────────────────────────────
  ev({
    id: 'dia-dos-pais', name: 'Dia dos Pais', icon: 'people', theme: 'pais',
    month: 8, startDay: 4, durationDays: 11, color: '#2e6fd8',
    description: 'Presentes, tecnologia e experiências para comemorar com os pais.',
    categories: ['tecnologia', 'moda', 'servicos'], flowBonus: 0.055, salesBonus: 1.1, baseCost: 3200,
    productName: 'Kit presente Dia dos Pais',
    activity: { name: 'Encontro de colecionadores', kind: 'encontro', cost: 1100, durationMinutes: 20, capacity: 200 },
    cosmetic: { id: 'trofeu-pai-ano', label: 'Troféu Pai do Ano da praça', kind: 'trofeu' },
  }),
  ev({
    id: 'feira-tecnologia', name: 'Feira de Tecnologia', icon: 'target', theme: 'tecnologia',
    month: 8, startDay: 18, durationDays: 10, color: '#1f7a6d',
    description: 'Lançamentos, demonstrações e influenciadores de tecnologia no shopping.',
    categories: ['tecnologia'], flowBonus: 0.05, salesBonus: 1.11, baseCost: 3600,
    productName: 'Gadget lançamento da feira',
    activity: { name: 'Demonstração de lançamentos', kind: 'feira', cost: 1700, durationMinutes: 25, capacity: 300 },
    cosmetic: { id: 'totem-tecnologico', label: 'Totem tecnológico interativo', kind: 'arquitetura' },
  }),
  // ── Setembro ─────────────────────────────────────────────────────────────
  ev({
    id: 'primavera', name: 'Primavera no Shopping', icon: 'spark', theme: 'primavera',
    month: 9, startDay: 6, durationDays: 14, color: '#7cc464',
    description: 'Flores por todo o complexo, coleções leves e clima de renovação.',
    categories: ['moda', 'beleza', 'casa'], flowBonus: 0.045, salesBonus: 1.08, baseCost: 2600,
    productName: 'Coleção primavera florida',
    activity: { name: 'Oficina de arranjos florais', kind: 'oficina', cost: 800, durationMinutes: 15, capacity: 160 },
    cosmetic: { id: 'arco-flores-primavera', label: 'Arco de flores da primavera', kind: 'decoracao' },
  }),
  ev({
    id: 'festival-flores', name: 'Festival de Flores', icon: 'gallery', theme: 'primavera',
    month: 9, startDay: 22, durationDays: 8, color: '#c94f7c',
    description: 'Exposição de arranjos, feira de plantas e cenários para fotografias.',
    categories: ['casa', 'beleza'], flowBonus: 0.04, salesBonus: 1.08, baseCost: 2200,
    productName: 'Arranjo especial do festival',
    activity: { name: 'Exposição de arranjos', kind: 'feira', cost: 900, durationMinutes: 20, capacity: 180 },
    cosmetic: { id: 'carro-flores', label: 'Carro temático de flores', kind: 'veiculo' },
  }),
  // ── Outubro ──────────────────────────────────────────────────────────────
  ev({
    id: 'dia-das-criancas', name: 'Dia das Crianças', icon: 'people', theme: 'criancas',
    month: 10, startDay: 3, durationDays: 11, color: '#f2785c',
    description: 'Brinquedos, personagens, oficinas e famílias passeando o dia todo.',
    categories: ['lazer', 'moda', 'alimentacao'], flowBonus: 0.06, salesBonus: 1.1, baseCost: 3200,
    productName: 'Kit presente Dia das Crianças',
    activity: { name: 'Encontro com personagens', kind: 'encontro', cost: 1300, durationMinutes: 25, capacity: 320 },
    cosmetic: { id: 'castelo-inflavel-mini', label: 'Castelinho decorativo da praça', kind: 'arquitetura' },
  }),
  ev({
    id: 'halloween', name: 'Halloween no Shopping', icon: 'spark', theme: 'halloween',
    month: 10, startDay: 20, durationDays: 10, color: '#e67e22',
    description: 'Abóboras, iluminação temática, fantasias e cenário assustador estilizado.',
    categories: ['moda', 'alimentacao', 'lazer'], flowBonus: 0.055, salesBonus: 1.1, baseCost: 3200,
    productName: 'Fantasia de Halloween',
    activity: { name: 'Desfile de fantasias', kind: 'desfile', cost: 1400, durationMinutes: 25, capacity: 300 },
    cosmetic: { id: 'abobora-gigante', label: 'Abóbora gigante de Halloween', kind: 'decoracao' },
  }),
  // ── Novembro ─────────────────────────────────────────────────────────────
  ev({
    id: 'black-friday', name: 'Black Friday', icon: 'money', theme: 'blackfriday',
    month: 11, startDay: 18, durationDays: 7, color: '#22223b',
    description: 'Kits promocionais, filas na porta e as maiores ofertas do ano.',
    categories: ['tecnologia', 'moda', 'casa', 'beleza'], flowBonus: 0.07, salesBonus: 1.14, baseCost: 4200,
    productName: 'Kit Black Friday',
    activity: { name: 'Abertura especial com ofertas-relâmpago', kind: 'feira', cost: 2000, durationMinutes: 25, capacity: 420 },
    cosmetic: { id: 'portal-black-friday', label: 'Portal Black Friday da entrada', kind: 'fachada' },
  }),
  ev({
    id: 'semana-grandes-descontos', name: 'Semana de Grandes Descontos', icon: 'money', theme: 'descontos',
    month: 11, startDay: 26, durationDays: 5, color: '#2e9e6b',
    description: 'A ressaca boa da Black Friday: descontos em todas as categorias.',
    categories: ['moda', 'tecnologia', 'casa', 'saude'], flowBonus: 0.05, salesBonus: 1.1, baseCost: 2600,
    productName: 'Kit grandes descontos',
    activity: { name: 'Feirão de descontos', kind: 'feira', cost: 1200, durationMinutes: 20, capacity: 280 },
    cosmetic: { id: 'sacola-gigante-descontos', label: 'Sacola gigante de descontos', kind: 'decoracao' },
  }),
  // ── Dezembro ─────────────────────────────────────────────────────────────
  ev({
    id: 'natal', name: 'Natal no Shopping', icon: 'star', theme: 'natal',
    month: 12, startDay: 1, durationDays: 21, color: '#b91c1c',
    description: 'Árvore gigante, guirlandas, iluminação especial, presentes e Papai Noel na praça.',
    categories: ['moda', 'casa', 'beleza', 'alimentacao'], flowBonus: 0.07, salesBonus: 1.13, baseCost: 4600,
    productName: 'Kit presente de Natal',
    activity: { name: 'Foto com o Papai Noel', kind: 'encontro', cost: 1600, durationMinutes: 30, capacity: 400 },
    cosmetic: { id: 'arvore-natal-gigante', label: 'Árvore de Natal gigante permanente', kind: 'decoracao' },
  }),
  ev({
    id: 'aniversario-shopping', name: 'Aniversário do Shopping', icon: 'trophy', theme: 'aniversario',
    month: 12, startDay: 23, durationDays: 4, color: '#b8860b',
    description: 'A grande comemoração da evolução do empreendimento: shows, promoções e recompensas.',
    categories: ['moda', 'alimentacao', 'lazer', 'tecnologia'], flowBonus: 0.06, salesBonus: 1.11, baseCost: 3800,
    productName: 'Kit aniversário do shopping',
    activity: { name: 'Show de aniversário', kind: 'show', cost: 2200, durationMinutes: 30, capacity: 460 },
    cosmetic: { id: 'trofeu-aniversario', label: 'Troféu de aniversário do shopping', kind: 'trofeu' },
  }),
  ev({
    id: 'reveillon', name: 'Réveillon no Shopping', icon: 'spark', theme: 'reveillon',
    month: 12, startDay: 28, durationDays: 3, color: '#f2b544',
    description: 'Contagem regressiva, roupas brancas, fogos cenográficos e virada de ano na praça.',
    categories: ['moda', 'beleza', 'alimentacao'], flowBonus: 0.055, salesBonus: 1.1, baseCost: 3400,
    productName: 'Kit Réveillon da virada',
    activity: { name: 'Contagem regressiva da virada', kind: 'show', cost: 2000, durationMinutes: 25, capacity: 420 },
    cosmetic: { id: 'relogio-reveillon', label: 'Relógio da virada da praça', kind: 'arquitetura' },
  }),
]);

export const seasonalEventById = (id) =>
  SEASONAL_EVENTS.find((e) => e.id === id) ?? null;

export const seasonalCosmeticById = (id) =>
  SEASONAL_EVENTS.find((e) => e.cosmetic.id === id)?.cosmetic ?? null;

/** Produto temático de uma loja durante a data (cesta real de estoque). */
export function seasonalProductFor(eventDef, storeDef) {
  if (!eventDef || !storeDef) return null;
  if (!eventDef.productCategories.includes(storeDef.category)) return null;
  const defaultPrice = Math.round(
    storeDef.avgTicket * SEASONAL_CONFIG.productPriceFactor * 100,
  ) / 100;
  return Object.freeze({
    id: `sazonal:${eventDef.id}`,
    name: eventDef.productName,
    storeTypeId: storeDef.id,
    category: storeDef.category,
    service: false,
    display: 'expositor',
    space: SEASONAL_CONFIG.productSpace,
    share: SEASONAL_CONFIG.productShare,
    priceFactor: SEASONAL_CONFIG.productPriceFactor,
    defaultPrice,
    unitsPerCustomer: SEASONAL_CONFIG.productUnitsPerCustomer,
    costRatio: SEASONAL_CONFIG.productCostRatio,
    baseUnitCost: Math.round(defaultPrice * SEASONAL_CONFIG.productCostRatio * 100) / 100,
    premium: false,
    unlockStoreLevel: 1,
    velocity: 0.14,
    seasonal: true,
    seasonalEventId: eventDef.id,
  });
}
