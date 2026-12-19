// ─────────────────────────────────────────────────────────────────────────────
// Configuração de missões, objetivos e conquistas (Prompt 08).
//
// Definições centralizadas e declarativas: cada missão/conquista aponta para
// uma métrica real do jogo (ver src/systems/missions.js — metricValue) e uma
// meta alcançável no estágio em que aparece. Recompensas são dinheiro (pelo
// livro-caixa) + XP bônus persistente — sem moeda nova. Uma conquista concede
// também um item decorativo real (troféu no mapa, persistido no save).
//
// Balanceamento: recompensas proporcionais ao estágio. As primeiras missões
// pagam centenas de reais (fração do custo de uma loja inicial); as de fim de
// jogo pagam dezenas de milhares, comparáveis ao custo de um setor.
// ─────────────────────────────────────────────────────────────────────────────

/** Como formatar o progresso de cada métrica na interface. */
export const METRIC_FORMAT = {
  customersServed: 'count',
  revenueTotal: 'money',
  bestNetPerMin: 'moneyPerMin',
  netPerMin: 'moneyPerMin',
  stores: 'count',
  storesBuilt: 'count',
  categories: 'count',
  hires: 'count',
  staffUpgrades: 'count',
  storeUpgrades: 'count',
  specials: 'count',
  expansions: 'count',
  managersHired: 'count',
  supervisorsHired: 'count',
  automatedStores: 'count',
  sectorBonusStores: 'count',
  highestStoreLevel: 'count',
  highestStaffLevel: 'count',
  employees: 'count',
  mallLevel: 'count',
  // Prompt 09: pontuação 0–100 exibida como contagem.
  reputation: 'count',
  visitorSatisfaction: 'count',
  bestStoreRating: 'count',
  // Prompt 10: coletas e lucro acumulado de ganhos offline.
  offlineCollections: 'count',
  offlineEarnings: 'money',
  offlineMinutes: 'count',
  // Etapa 11: decorações colocadas, beleza e variedade decorativa.
  decorationsPlaced: 'count',
  decorations: 'count',
  beauty: 'count',
  decorationCategories: 'count',
  // Etapa 12: infraestrutura e estacionamento.
  infraUpgrades: 'count',
  infraLevel: 'count',
  parkingCapacity: 'count',
  parkingRevenue: 'money',
  // Etapa 15: departamentos, gestores, eficiência e automação.
  departmentsUnlocked: 'count',
  departmentEmployees: 'count',
  departmentManagers: 'count',
  adminEfficiency: 'count',
  departmentHires: 'count',
  departmentManagersHired: 'count',
  departmentUpgrades: 'count',
  problemsResolved: 'count',
  automationHires: 'count',
  // Etapa 18: marcas, contratos, âncoras e setores comerciais.
  anchors: 'count',
  prestigeBrands: 'count',
  contractsSigned: 'count',
  contractsRenewed: 'count',
  commercialDevelopment: 'count',
  // Etapa 19: finanças avançadas.
  reservesCreated: 'count',
  reserveGoalsReached: 'count',
  reserveDeposits: 'money',
  loansSettled: 'count',
  installmentsPaid: 'count',
  investmentsMade: 'count',
  financeHealthScore: 'count',
  // Etapa 20: produtos, estoque e abastecimento.
  productsSold: 'count',
  supplyOrders: 'count',
  deliveriesReceived: 'count',
  productRevenue: 'money',
  autoRestocks: 'count',
  storageUpgrades: 'count',
  // Etapa 21: carreira, treinamento e clientes.
  trainingsCompleted: 'count',
  promotions: 'count',
  specialists: 'count',
  moraleAvg: 'count',
  customerFlowPerMin: 'count',
  // Etapa 23: mobilidade urbana.
  busPassengers: 'count',
  mobilityStops: 'count',
  mobilityLines: 'count',
  mobilityUpgrades: 'count',
  mobilityEfficiency: 'count',
  alternativeVisitors: 'count',
  // Etapa 24: concorrência e mercado regional.
  marketSharePeak: 'count',
  competitionCampaigns: 'count',
  regionalAwards: 'count',
  regionalPositionScore: 'count',
  // Etapa 25: clientes VIP e relacionamento.
  specialVisits: 'count',
  loyalCustomers: 'count',
  positiveReviews: 'count',
  specialEvents: 'count',
  opportunitiesClaimed: 'count',
};

// ── Missões principais (sequência guiada, 20) ────────────────────────────────
// A próxima só aparece como ativa depois de resgatar a anterior; o progresso
// é sempre real e retroativo (quem já fez, encontra pronta para resgatar).

export const MAIN_MISSIONS = [
  {
    id: 'primeira-loja-nova', icon: 'store', title: 'Primeira loja nova',
    description: 'Construa uma loja em um lote livre da praça.',
    metric: 'storesBuilt', target: 1, reward: { money: 800, xp: 15 },
  },
  {
    id: 'primeiro-funcionario', icon: 'staff', title: 'Reforço na equipe',
    description: 'Contrate seu primeiro funcionário em qualquer loja.',
    metric: 'hires', target: 1, reward: { money: 500, xp: 10 },
  },
  {
    id: 'primeira-melhoria', icon: 'upgrade', title: 'Loja renovada',
    description: 'Suba o nível de uma loja pela primeira vez.',
    metric: 'storeUpgrades', target: 1, reward: { money: 700, xp: 15 },
  },
  {
    id: 'lucro-150', icon: 'money', title: 'Caixa aquecendo',
    description: 'Alcance R$ 150 de lucro líquido por minuto.',
    metric: 'bestNetPerMin', target: 150, reward: { money: 900, xp: 20 },
  },
  {
    id: 'tres-categorias', icon: 'grid', title: 'Variedade atrai',
    description: 'Tenha lojas de 3 categorias diferentes abertas.',
    metric: 'categories', target: 3, reward: { money: 1200, xp: 25 },
  },
  {
    id: 'atender-500', icon: 'visitors', title: 'Praça movimentada',
    description: 'Atenda 500 clientes no total.',
    metric: 'customersServed', target: 500, reward: { money: 1200, xp: 25 },
  },
  {
    id: 'shopping-nivel-2', icon: 'star', title: 'Shopping nível 2',
    description: 'Suba o shopping para o nível 2 e desbloqueie a TechPoint.',
    metric: 'mallLevel', target: 2, reward: { money: 1500, xp: 0 },
  },
  {
    id: 'primeiro-terreno', icon: 'expand', title: 'Terreno novo',
    description: 'Desbloqueie seu primeiro setor de expansão.',
    metric: 'expansions', target: 1, reward: { money: 2500, xp: 40 },
  },
  {
    id: 'bonus-setor', icon: 'target', title: 'No lugar certo',
    description: 'Construa uma loja da categoria do setor para ganhar o bônus.',
    metric: 'sectorBonusStores', target: 1, reward: { money: 2000, xp: 35 },
  },
  {
    id: 'primeiro-supervisor', icon: 'staff', title: 'Alguém no comando',
    description: 'Contrate um supervisor para organizar a equipe.',
    metric: 'supervisorsHired', target: 1, reward: { money: 1800, xp: 35 },
  },
  {
    id: 'primeira-especial', icon: 'spark', title: 'Toque especial',
    description: 'Compre uma melhoria especial de uma loja.',
    metric: 'specials', target: 1, reward: { money: 2000, xp: 40 },
  },
  {
    id: 'cinco-lojas', icon: 'store', title: 'Praça cheia',
    description: 'Tenha 5 lojas abertas ao mesmo tempo.',
    metric: 'stores', target: 5, reward: { money: 3000, xp: 50 },
  },
  {
    id: 'primeiro-gerente', icon: 'crown', title: 'Gerência profissional',
    description: 'Contrate um gerente especialista para uma loja.',
    metric: 'managersHired', target: 1, reward: { money: 3000, xp: 60 },
  },
  {
    id: 'primeira-automatizada', icon: 'bolt', title: 'Piloto automático',
    description: 'Complete a equipe de uma loja com as 5 funções.',
    metric: 'automatedStores', target: 1, reward: { money: 4000, xp: 70 },
  },
  {
    id: 'faturamento-100k', icon: 'money', title: 'Seis dígitos',
    description: 'Acumule R$ 100.000 em vendas e aluguéis.',
    metric: 'revenueTotal', target: 100000, reward: { money: 5000, xp: 80 },
  },
  {
    id: 'tres-setores', icon: 'expand', title: 'Expansão a todo vapor',
    description: 'Desbloqueie 3 setores do mapa.',
    metric: 'expansions', target: 3, reward: { money: 8000, xp: 100 },
  },
  {
    id: 'todas-categorias', icon: 'grid', title: 'De tudo um pouco',
    description: 'Tenha lojas das 8 categorias abertas.',
    metric: 'categories', target: 8, reward: { money: 10000, xp: 120 },
  },
  {
    id: 'dez-lojas', icon: 'store', title: 'Centro comercial',
    description: 'Tenha 10 lojas abertas ao mesmo tempo.',
    metric: 'stores', target: 10, reward: { money: 15000, xp: 150 },
  },
  {
    id: 'lucro-1000', icon: 'money', title: 'Máquina de lucro',
    description: 'Alcance R$ 1.000 de lucro líquido por minuto.',
    metric: 'bestNetPerMin', target: 1000, reward: { money: 20000, xp: 180 },
  },
  {
    id: 'complexo-completo', icon: 'trophy', title: 'Complexo completo',
    description: 'Desbloqueie todos os 5 setores do mapa.',
    metric: 'expansions', target: 5, reward: { money: 30000, xp: 250 },
  },
  // Expansão comercial (Etapa 18): fim de jogo vira destino de marcas.
  {
    id: 'primeira-ancora', icon: 'crown', title: 'Loja âncora',
    description: 'Abra sua primeira loja âncora (supermercado, departamentos, grande tecnologia, centro de moda ou cinema grande).',
    metric: 'anchors', target: 1, reward: { money: 40000, xp: 300 },
  },
  {
    id: 'marcas-de-prestigio', icon: 'star', title: 'Destino das marcas',
    description: 'Tenha 5 marcas de prestígio reconhecido ou maior abertas ao mesmo tempo.',
    metric: 'prestigeBrands', target: 5, reward: { money: 50000, xp: 350 },
  },
];

export const mainMissionById = (id) => MAIN_MISSIONS.find((m) => m.id === id) ?? null;

// ── Conquistas permanentes (46, nas 9 categorias) ────────────────────────────

export const ACHIEVEMENT_CATEGORIES = [
  { id: 'construcao', label: 'Construção', icon: 'store' },
  { id: 'economia', label: 'Economia', icon: 'money' },
  { id: 'visitantes', label: 'Visitantes', icon: 'visitors' },
  { id: 'expansao', label: 'Expansão', icon: 'expand' },
  { id: 'funcionarios', label: 'Funcionários', icon: 'staff' },
  { id: 'reputacao', label: 'Reputação', icon: 'reputation' },
  { id: 'offline', label: 'Ganhos offline', icon: 'money' },
  { id: 'decoracao', label: 'Decoração', icon: 'spark' },
  { id: 'infraestrutura', label: 'Infraestrutura', icon: 'parking' },
  { id: 'arquitetura', label: 'Arquitetura e andares', icon: 'expand' },
  { id: 'entretenimento', label: 'Entretenimento e atrações', icon: 'film' },
  { id: 'administracao', label: 'Administração e departamentos', icon: 'admin' },
  { id: 'marketing', label: 'Marketing e campanhas', icon: 'megaphone' },
  { id: 'qualidade', label: 'Segurança, limpeza e manutenção', icon: 'shield' },
  { id: 'comercial', label: 'Marcas, contratos e âncoras', icon: 'store' },
  { id: 'financas', label: 'Finanças e crédito', icon: 'money' },
  { id: 'estoque', label: 'Produtos e estoque', icon: 'store' },
  { id: 'carreira', label: 'Carreira e treinamento', icon: 'staff' },
  { id: 'mobilidade', label: 'Mobilidade e transporte', icon: 'mobilidade' },
  { id: 'concorrencia', label: 'Concorrência e mercado regional', icon: 'trophy' },
  { id: 'relacionamento', label: 'Clientes VIP e relacionamento', icon: 'crown' },
  { id: 'sazonal', label: 'Calendário sazonal e eventos', icon: 'star' },
];

export const ACHIEVEMENTS = [
  // Construção
  {
    id: 'construtora-iniciante', category: 'construcao', icon: 'store',
    title: 'Construtora iniciante', description: 'Construa sua primeira loja.',
    metric: 'storesBuilt', target: 1, reward: { money: 600, xp: 10 },
  },
  {
    id: 'praca-cheia', category: 'construcao', icon: 'store',
    title: 'Praça cheia', description: 'Tenha 5 lojas abertas.',
    metric: 'stores', target: 5, reward: { money: 2500, xp: 40 },
  },
  {
    id: 'dez-lojas-abertas', category: 'construcao', icon: 'store',
    title: 'Dez lojas abertas', description: 'Tenha 10 lojas abertas.',
    metric: 'stores', target: 10, reward: { money: 12000, xp: 120 },
  },
  {
    id: 'catalogo-completo', category: 'construcao', icon: 'grid',
    title: 'Catálogo completo', description: 'Tenha 15 lojas abertas.',
    metric: 'stores', target: 15, reward: { money: 40000, xp: 300 },
  },
  {
    id: 'variedade-total', category: 'construcao', icon: 'grid',
    title: 'Variedade total', description: 'Lojas das 8 categorias abertas.',
    metric: 'categories', target: 8, reward: { money: 8000, xp: 100 },
  },
  {
    id: 'loja-nivel-5', category: 'construcao', icon: 'upgrade',
    title: 'Loja de respeito', description: 'Leve uma loja ao nível 5.',
    metric: 'highestStoreLevel', target: 5, reward: { money: 4000, xp: 60 },
  },
  {
    id: 'loja-nivel-10', category: 'construcao', icon: 'crown',
    title: 'Loja lendária', description: 'Leve uma loja ao nível 10.',
    metric: 'highestStoreLevel', target: 10, reward: { money: 25000, xp: 250 },
  },
  // Economia
  {
    id: 'primeiro-faturamento', category: 'economia', icon: 'money',
    title: 'Primeiro faturamento', description: 'Acumule R$ 1.000 em receita.',
    metric: 'revenueTotal', target: 1000, reward: { money: 300, xp: 5 },
  },
  {
    id: 'faturamento-100k', category: 'economia', icon: 'money',
    title: 'Seis dígitos', description: 'Acumule R$ 100.000 em receita.',
    metric: 'revenueTotal', target: 100000, reward: { money: 4000, xp: 60 },
  },
  {
    id: 'primeiro-milhao', category: 'economia', icon: 'trophy',
    title: 'Primeiro milhão', description: 'Acumule R$ 1.000.000 em receita.',
    metric: 'revenueTotal', target: 1000000, reward: { money: 50000, xp: 400 },
  },
  {
    id: 'lucro-500-min', category: 'economia', icon: 'bolt',
    title: 'Ritmo forte', description: 'Alcance R$ 500 líquidos por minuto.',
    metric: 'bestNetPerMin', target: 500, reward: { money: 6000, xp: 80 },
  },
  {
    id: 'lucro-1500-min', category: 'economia', icon: 'crown',
    title: 'Império do varejo', description: 'Alcance R$ 1.500 líquidos por minuto.',
    metric: 'bestNetPerMin', target: 1500, reward: { money: 30000, xp: 300 },
  },
  // Visitantes
  {
    id: 'primeiro-cliente', category: 'visitantes', icon: 'visitors',
    title: 'Primeiro cliente', description: 'Atenda seu primeiro cliente.',
    metric: 'customersServed', target: 1, reward: { money: 100, xp: 5 },
  },
  {
    id: 'mil-clientes', category: 'visitantes', icon: 'visitors',
    title: 'Mil clientes', description: 'Atenda 1.000 clientes.',
    metric: 'customersServed', target: 1000, reward: { money: 2000, xp: 40 },
  },
  {
    id: 'dez-mil-clientes', category: 'visitantes', icon: 'star',
    title: 'Ponto da cidade', description: 'Atenda 10.000 clientes.',
    metric: 'customersServed', target: 10000, reward: { money: 15000, xp: 180 },
  },
  {
    id: 'cinquenta-mil-clientes', category: 'visitantes', icon: 'trophy',
    title: 'Fenômeno local', description: 'Atenda 50.000 clientes.',
    metric: 'customersServed', target: 50000, reward: { money: 60000, xp: 500 },
  },
  // Expansão
  {
    id: 'primeiro-setor', category: 'expansao', icon: 'expand',
    title: 'Primeiro setor', description: 'Desbloqueie um setor do mapa.',
    metric: 'expansions', target: 1, reward: { money: 2000, xp: 35 },
  },
  {
    id: 'tres-setores', category: 'expansao', icon: 'expand',
    title: 'Mapa crescendo', description: 'Desbloqueie 3 setores.',
    metric: 'expansions', target: 3, reward: { money: 8000, xp: 100 },
  },
  {
    id: 'complexo-completo', category: 'expansao', icon: 'trophy',
    title: 'Complexo completo', description: 'Desbloqueie todos os 5 setores.',
    metric: 'expansions', target: 5,
    reward: { money: 30000, xp: 300, decor: 'trofeu-complexo' },
  },
  {
    id: 'bonus-de-setor-3', category: 'expansao', icon: 'target',
    title: 'Planejamento urbano', description: 'Tenha 3 lojas com bônus de setor.',
    metric: 'sectorBonusStores', target: 3, reward: { money: 6000, xp: 80 },
  },
  // Funcionários
  {
    id: 'primeira-contratacao', category: 'funcionarios', icon: 'staff',
    title: 'Primeira contratação', description: 'Contrate um funcionário.',
    metric: 'hires', target: 1, reward: { money: 400, xp: 10 },
  },
  {
    id: 'primeiro-gerente', category: 'funcionarios', icon: 'crown',
    title: 'Gerência profissional', description: 'Contrate um gerente.',
    metric: 'managersHired', target: 1, reward: { money: 2500, xp: 50 },
  },
  {
    id: 'primeira-automatizada', category: 'funcionarios', icon: 'bolt',
    title: 'Piloto automático', description: 'Automatize uma loja (5 funções).',
    metric: 'automatedStores', target: 1, reward: { money: 3500, xp: 60 },
  },
  {
    id: 'cinco-automatizadas', category: 'funcionarios', icon: 'bolt',
    title: 'Rede automatizada', description: 'Automatize 5 lojas.',
    metric: 'automatedStores', target: 5, reward: { money: 20000, xp: 250 },
  },
  {
    id: 'funcionario-nivel-5', category: 'funcionarios', icon: 'star',
    title: 'Funcionário estrela', description: 'Leve um funcionário ao nível 5.',
    metric: 'highestStaffLevel', target: 5, reward: { money: 3000, xp: 50 },
  },
  // Reputação e satisfação (Prompt 09) — metas nas categorias do shopping
  {
    id: 'nome-na-praca', category: 'reputacao', icon: 'reputation',
    title: 'Nome na praça', description: 'Alcance reputação 35 (categoria Popular).',
    metric: 'reputation', target: 35, reward: { money: 2500, xp: 40 },
  },
  {
    id: 'shopping-reconhecido', category: 'reputacao', icon: 'star',
    title: 'Shopping reconhecido', description: 'Alcance reputação 55 (categoria Reconhecido).',
    metric: 'reputation', target: 55, reward: { money: 8000, xp: 100 },
  },
  {
    id: 'shopping-prestigiado', category: 'reputacao', icon: 'crown',
    title: 'Shopping prestigiado', description: 'Alcance reputação 72 (categoria Prestigiado).',
    metric: 'reputation', target: 72, reward: { money: 20000, xp: 200 },
  },
  {
    id: 'referencia-comercial', category: 'reputacao', icon: 'trophy',
    title: 'Referência comercial', description: 'Alcance reputação 88 (categoria Referência comercial).',
    metric: 'reputation', target: 88, reward: { money: 50000, xp: 400 },
  },
  {
    id: 'visitantes-felizes', category: 'reputacao', icon: 'visitors',
    title: 'Visitantes felizes', description: 'Satisfação dos visitantes em 80/100.',
    metric: 'visitorSatisfaction', target: 80, reward: { money: 4000, xp: 60 },
  },
  {
    id: 'experiencia-impecavel', category: 'reputacao', icon: 'spark',
    title: 'Experiência impecável', description: 'Satisfação dos visitantes em 92/100.',
    metric: 'visitorSatisfaction', target: 92, reward: { money: 25000, xp: 250 },
  },
  {
    id: 'loja-querida', category: 'reputacao', icon: 'star',
    title: 'Loja querida', description: 'Uma loja com avaliação 80/100 (4 estrelas).',
    metric: 'bestStoreRating', target: 80, reward: { money: 5000, xp: 70 },
  },
  {
    id: 'loja-referencia', category: 'reputacao', icon: 'crown',
    title: 'Loja referência', description: 'Uma loja com avaliação 90/100 (4,5 estrelas).',
    metric: 'bestStoreRating', target: 90, reward: { money: 20000, xp: 220 },
  },
  // Ganhos offline (Prompt 10) — o shopping trabalhando na ausência
  {
    id: 'primeiro-retorno', category: 'offline', icon: 'money',
    title: 'Bem-vindo de volta', description: 'Colete ganhos offline pela primeira vez.',
    metric: 'offlineCollections', target: 1, reward: { money: 1000, xp: 20 },
  },
  {
    id: 'retornos-frequentes', category: 'offline', icon: 'bolt',
    title: 'Rotina de retorno', description: 'Colete ganhos offline 10 vezes.',
    metric: 'offlineCollections', target: 10, reward: { money: 6000, xp: 80 },
  },
  {
    id: 'lucro-na-ausencia', category: 'offline', icon: 'trophy',
    title: 'Lucro na ausência', description: 'Acumule R$ 100.000 coletados em ganhos offline.',
    metric: 'offlineEarnings', target: 100000, reward: { money: 15000, xp: 150 },
  },
  // Decoração e beleza (Etapa 11)
  {
    id: 'primeira-decoracao', category: 'decoracao', icon: 'spark',
    title: 'Primeiro toque', description: 'Coloque sua primeira decoração no mapa.',
    metric: 'decorationsPlaced', target: 1, reward: { money: 500, xp: 15 },
  },
  {
    id: 'praca-decorada', category: 'decoracao', icon: 'spark',
    title: 'Praça decorada', description: 'Tenha 10 decorações colocadas ao mesmo tempo.',
    metric: 'decorations', target: 10, reward: { money: 3000, xp: 50 },
  },
  {
    id: 'variedade-decorativa', category: 'decoracao', icon: 'grid',
    title: 'Variedade decorativa', description: 'Decorações de 6 categorias diferentes colocadas.',
    metric: 'decorationCategories', target: 6, reward: { money: 4000, xp: 60 },
  },
  {
    id: 'beleza-50', category: 'decoracao', icon: 'star',
    title: 'Shopping bonito', description: 'Alcance beleza 50/100. Libera o Arco floral.',
    metric: 'beauty', target: 50, reward: { money: 5000, xp: 80 },
  },
  {
    id: 'beleza-75', category: 'decoracao', icon: 'crown',
    title: 'Jardim comercial', description: 'Alcance beleza 75/100 com decoração distribuída.',
    metric: 'beauty', target: 75, reward: { money: 20000, xp: 220 },
  },
  // Infraestrutura e estacionamento (Etapa 12)
  {
    id: 'primeira-infraestrutura', category: 'infraestrutura', icon: 'parking',
    title: 'Primeira melhoria urbana', description: 'Compre sua primeira melhoria de infraestrutura.',
    metric: 'infraUpgrades', target: 1, reward: { money: 800, xp: 20 },
  },
  {
    id: 'estacionamento-30', category: 'infraestrutura', icon: 'parking',
    title: 'Vaga para todo mundo', description: 'Tenha 30 vagas de estacionamento.',
    metric: 'parkingCapacity', target: 30, reward: { money: 4000, xp: 60 },
  },
  {
    id: 'estacionamento-60', category: 'infraestrutura', icon: 'parking',
    title: 'Grande estacionamento', description: 'Tenha 60 vagas de estacionamento.',
    metric: 'parkingCapacity', target: 60, reward: { money: 12000, xp: 140 },
  },
  {
    id: 'receita-estacionamento', category: 'infraestrutura', icon: 'money',
    title: 'Caixa do estacionamento', description: 'Acumule R$ 10.000 de receita do estacionamento pago.',
    metric: 'parkingRevenue', target: 10000, reward: { money: 6000, xp: 80 },
  },
  {
    id: 'infraestrutura-nivel-12', category: 'infraestrutura', icon: 'crown',
    title: 'Cidade bem cuidada', description: 'Alcance infraestrutura nível 12 somando as trilhas.',
    metric: 'infraLevel', target: 12, reward: { money: 20000, xp: 220 },
  },
  // Arquitetura e pavimentos (Etapa 13)
  {
    id: 'primeiro-andar', category: 'arquitetura', icon: 'expand',
    title: 'Shopping vertical', description: 'Desbloqueie o 1º andar do shopping fechado.',
    metric: 'floorsUnlocked', target: 1, reward: { money: 25000, xp: 250 },
  },
  {
    id: 'primeira-filial', category: 'arquitetura', icon: 'store',
    title: 'Primeira loja no alto', description: 'Abra uma loja num pavimento superior.',
    metric: 'upperStores', target: 1, reward: { money: 15000, xp: 180 },
  },
  {
    id: 'segundo-andar', category: 'arquitetura', icon: 'expand',
    title: 'Dois andares de lojas', description: 'Desbloqueie o 2º andar.',
    metric: 'floorsUnlocked', target: 2, reward: { money: 60000, xp: 450 },
  },
  {
    id: 'terceiro-andar', category: 'arquitetura', icon: 'crown',
    title: 'Complexo sofisticado', description: 'Desbloqueie o 3º andar e complete o shopping vertical.',
    metric: 'floorsUnlocked', target: 3, reward: { money: 120000, xp: 700 },
  },
  {
    id: 'arquitetura-refinada', category: 'arquitetura', icon: 'spark',
    title: 'Arquitetura refinada', description: 'Alcance arquitetura nível 12 somando as melhorias.',
    metric: 'architectureLevel', target: 12, reward: { money: 40000, xp: 350 },
  },
  // Entretenimento e atrações (Etapa 14)
  {
    id: 'primeira-atracao', category: 'entretenimento', icon: 'film',
    title: 'Hora do show', description: 'Abra a primeira atração de entretenimento do shopping.',
    metric: 'attractions', target: 1, reward: { money: 3000, xp: 50 },
  },
  {
    id: 'diversao-completa', category: 'entretenimento', icon: 'star',
    title: 'Diversão para todos', description: 'Tenha atrações nas 4 frentes: cinema, alimentação, diversão e experiências.',
    metric: 'attractionGroups', target: 4, reward: { money: 25000, xp: 300 },
  },
  {
    id: 'bilheteria-cheia', category: 'entretenimento', icon: 'visitors',
    title: 'Bilheteria cheia', description: 'Receba 5.000 visitantes nas atrações.',
    metric: 'attractionVisitors', target: 5000, reward: { money: 15000, xp: 180 },
  },
  {
    id: 'primeiro-evento', category: 'entretenimento', icon: 'spark',
    title: 'Festa no shopping', description: 'Complete o objetivo de um evento especial.',
    metric: 'eventsCompleted', target: 1, reward: { money: 8000, xp: 100 },
  },
  {
    id: 'produtor-de-eventos', category: 'entretenimento', icon: 'trophy',
    title: 'Produtor de eventos', description: 'Complete o objetivo de 5 eventos especiais.',
    metric: 'eventsCompleted', target: 5, reward: { money: 40000, xp: 400 },
  },
  // Administração e departamentos (Etapa 15)
  {
    id: 'primeiro-gestor-departamento', category: 'administracao', icon: 'admin',
    title: 'Gestão profissional', description: 'Contrate o primeiro gestor especializado de departamento.',
    metric: 'departmentManagersHired', target: 1, reward: { money: 3500, xp: 60 },
  },
  {
    id: 'cinco-departamentos', category: 'administracao', icon: 'grid',
    title: 'Estrutura crescendo', description: 'Tenha 5 departamentos ativos no shopping.',
    metric: 'departmentsUnlocked', target: 5, reward: { money: 12000, xp: 140 },
  },
  {
    id: 'oito-departamentos', category: 'administracao', icon: 'crown',
    title: 'Administração completa', description: 'Ative os 8 departamentos do shopping.',
    metric: 'departmentsUnlocked', target: 8, reward: { money: 45000, xp: 420 },
  },
  {
    id: 'eficiencia-administrativa-80', category: 'administracao', icon: 'bolt',
    title: 'Operação redonda', description: 'Alcance eficiência média dos departamentos em 80/100.',
    metric: 'adminEfficiency', target: 80, reward: { money: 20000, xp: 220 },
  },
  {
    id: 'automacao-que-trabalha', category: 'administracao', icon: 'operations',
    title: 'Piloto administrativo', description: 'A automação contrata 10 pessoas dentro dos seus limites.',
    metric: 'automationHires', target: 10, reward: { money: 18000, xp: 200 },
  },
  {
    id: 'problemas-sob-controle', category: 'administracao', icon: 'shield',
    title: 'Problemas sob controle', description: 'Resolva 5 problemas operacionais.',
    metric: 'problemsResolved', target: 5, reward: { money: 10000, xp: 120 },
  },
  // Marketing e campanhas (Etapa 16)
  {
    id: 'primeira-campanha', category: 'marketing', icon: 'megaphone',
    title: 'Primeira campanha', description: 'Contrate sua primeira campanha publicitária.',
    metric: 'campaignsStarted', target: 1, reward: { money: 2500, xp: 50 },
  },
  {
    id: 'campanhas-que-pagam', category: 'marketing', icon: 'money',
    title: 'Campanha que se paga', description: 'Acumule R$ 25.000 de receita adicional atribuída ao marketing.',
    metric: 'marketingExtraRevenue', target: 25000, reward: { money: 8000, xp: 110 },
  },
  {
    id: 'publico-atraido', category: 'marketing', icon: 'visitors',
    title: 'Público atraído', description: 'Atraia 1.000 visitantes adicionais com ações de marketing.',
    metric: 'marketingExtraVisitors', target: 1000, reward: { money: 10000, xp: 130 },
  },
  {
    id: 'primeira-inauguracao', category: 'marketing', icon: 'spark',
    title: 'Festa de inauguração', description: 'Organize sua primeira inauguração especial.',
    metric: 'openingsDone', target: 1, reward: { money: 5000, xp: 80 },
  },
  {
    id: 'cidade-inteira-sabe', category: 'marketing', icon: 'gallery',
    title: 'A cidade inteira sabe', description: 'Compre 6 níveis de espaços publicitários no mapa.',
    metric: 'adSpaceLevels', target: 6, reward: { money: 15000, xp: 180 },
  },
  {
    id: 'produtor-promocional', category: 'marketing', icon: 'trophy',
    title: 'Produtor promocional', description: 'Complete o objetivo de 3 eventos promocionais.',
    metric: 'promoEventsCompleted', target: 3, reward: { money: 30000, xp: 320 },
  },
  // Segurança, limpeza e manutenção (Etapa 17)
  {
    id: 'primeira-ocorrencia-resolvida', category: 'qualidade', icon: 'shield',
    title: 'Ocorrência sob controle', description: 'Resolva a primeira ocorrência operacional.',
    metric: 'occurrencesResolved', target: 1, reward: { money: 3000, xp: 60 },
  },
  {
    id: 'equipe-de-resposta', category: 'qualidade', icon: 'operations',
    title: 'Equipe de resposta', description: 'Resolva 10 ocorrências operacionais.',
    metric: 'occurrencesResolved', target: 10, reward: { money: 18000, xp: 220 },
  },
  {
    id: 'manutencao-em-dia', category: 'qualidade', icon: 'wrench',
    title: 'Manutenção em dia', description: 'Conclua 5 manutenções de estruturas/equipamentos.',
    metric: 'maintenancesDone', target: 5, reward: { money: 12000, xp: 160 },
  },
  {
    id: 'shopping-vigiado', category: 'qualidade', icon: 'shield',
    title: 'Shopping vigiado', description: 'Compre 6 níveis de infraestrutura de segurança.',
    metric: 'securityInfraLevels', target: 6, reward: { money: 20000, xp: 240 },
  },
  {
    id: 'praca-impecavel', category: 'qualidade', icon: 'clean',
    title: 'Praça impecável', description: 'Alcance limpeza geral em 85/100.',
    metric: 'qualityCleanliness', target: 85, reward: { money: 15000, xp: 200 },
  },
  {
    id: 'qualidade-exemplar', category: 'qualidade', icon: 'crown',
    title: 'Qualidade exemplar', description: 'Alcance qualidade operacional em 85/100.',
    metric: 'operationalQuality', target: 85, reward: { money: 35000, xp: 380 },
  },
  // Marcas, contratos e âncoras (Etapa 18)
  {
    id: 'marca-reconhecida', category: 'comercial', icon: 'star',
    title: 'Marca reconhecida', description: 'Abra uma marca de prestígio reconhecido ou maior.',
    metric: 'prestigeBrands', target: 1, reward: { money: 6000, xp: 90 },
  },
  {
    id: 'vitrine-de-prestigio', category: 'comercial', icon: 'crown',
    title: 'Vitrine de prestígio', description: 'Tenha 4 marcas de prestígio reconhecido ou maior abertas.',
    metric: 'prestigeBrands', target: 4, reward: { money: 25000, xp: 260 },
  },
  {
    id: 'primeiro-contrato', category: 'comercial', icon: 'store',
    title: 'Contrato assinado', description: 'Assine seu primeiro contrato comercial com uma marca.',
    metric: 'contractsSigned', target: 1, reward: { money: 5000, xp: 80 },
  },
  {
    id: 'parceria-renovada', category: 'comercial', icon: 'bolt',
    title: 'Parceria renovada', description: 'Renove contratos comerciais 2 vezes.',
    metric: 'contractsRenewed', target: 2, reward: { money: 15000, xp: 180 },
  },
  {
    id: 'ancora-do-complexo', category: 'comercial', icon: 'trophy',
    title: 'Âncora do complexo', description: 'Abra sua primeira loja âncora.',
    metric: 'anchors', target: 1, reward: { money: 30000, xp: 300 },
  },
  {
    id: 'complexo-de-ancoras', category: 'comercial', icon: 'crown',
    title: 'Complexo de âncoras', description: 'Tenha 3 lojas âncora abertas ao mesmo tempo.',
    metric: 'anchors', target: 3, reward: { money: 60000, xp: 450 },
  },
  {
    id: 'setor-comercial-forte', category: 'comercial', icon: 'grid',
    title: 'Setor comercial forte', description: 'Alcance desenvolvimento 60/100 num setor comercial por categoria.',
    metric: 'commercialDevelopment', target: 60, reward: { money: 20000, xp: 220 },
  },
  // Finanças avançadas (Etapa 19)
  {
    id: 'primeira-reserva', category: 'financas', icon: 'money',
    title: 'Dinheiro guardado', description: 'Crie sua primeira reserva com objetivo na central financeira.',
    metric: 'reservesCreated', target: 1, reward: { money: 1000, xp: 20 },
  },
  {
    id: 'meta-de-reserva', category: 'financas', icon: 'target',
    title: 'Meta alcançada', description: 'Complete o objetivo de uma reserva.',
    metric: 'reserveGoalsReached', target: 1, reward: { money: 3000, xp: 50 },
  },
  {
    id: 'credito-responsavel', category: 'financas', icon: 'check',
    title: 'Crédito responsável', description: 'Pague 4 parcelas de empréstimo em dia ou antecipadas.',
    metric: 'installmentsPaid', target: 4, reward: { money: 2500, xp: 40 },
  },
  {
    id: 'divida-quitada', category: 'financas', icon: 'trophy',
    title: 'Dívida quitada', description: 'Quite um empréstimo por completo.',
    metric: 'loansSettled', target: 1, reward: { money: 5000, xp: 80 },
  },
  {
    id: 'investidor-do-shopping', category: 'financas', icon: 'bolt',
    title: 'Investidor do shopping', description: 'Faça 10 investimentos registrados (obras, melhorias, infraestrutura…).',
    metric: 'investmentsMade', target: 10, reward: { money: 6000, xp: 90 },
  },
  {
    id: 'saude-financeira-excelente', category: 'financas', icon: 'crown',
    title: 'Saúde financeira excelente', description: 'Alcance saúde financeira 95/100 na central financeira (margem, caixa, reserva e sem dívida pesada).',
    metric: 'financeHealthScore', target: 95, reward: { money: 10000, xp: 140 },
  },
  // Produtos, estoque e abastecimento (Etapa 20)
  {
    id: 'primeiro-pedido', category: 'estoque', icon: 'store',
    title: 'Primeiro pedido', description: 'Faça seu primeiro pedido a um fornecedor (manual ou pela reposição automática).',
    metric: 'supplyOrders', target: 1, reward: { money: 800, xp: 25 },
  },
  {
    id: 'prateleiras-cheias', category: 'estoque', icon: 'check',
    title: 'Prateleiras cheias', description: 'Receba 10 entregas de fornecedores.',
    metric: 'deliveriesReceived', target: 10, reward: { money: 3000, xp: 70 },
  },
  {
    id: 'mil-produtos', category: 'estoque', icon: 'bolt',
    title: 'Mil produtos vendidos', description: 'Venda 1.000 produtos nas lojas do shopping.',
    metric: 'productsSold', target: 1000, reward: { money: 2500, xp: 60 },
  },
  {
    id: 'maquina-de-vendas', category: 'estoque', icon: 'trophy',
    title: 'Máquina de vendas', description: 'Venda 25.000 produtos nas lojas do shopping.',
    metric: 'productsSold', target: 25000, reward: { money: 15000, xp: 220 },
  },
  {
    id: 'reposicao-inteligente', category: 'estoque', icon: 'target',
    title: 'Reposição inteligente', description: 'Complete 25 pedidos pela reposição automática.',
    metric: 'autoRestocks', target: 25, reward: { money: 6000, xp: 110 },
  },
  {
    id: 'estoque-ampliado', category: 'estoque', icon: 'expand',
    title: 'Estoque ampliado', description: 'Compre 5 melhorias de armazenamento ou exposição.',
    metric: 'storageUpgrades', target: 5, reward: { money: 8000, xp: 130 },
  },
  // Carreira e treinamento (Etapa 21)
  {
    id: 'primeiro-curso', category: 'carreira', icon: 'star',
    title: 'Primeiro curso', description: 'Conclua o primeiro treinamento de um funcionário.',
    metric: 'trainingsCompleted', target: 1, reward: { money: 1000, xp: 30 },
  },
  {
    id: 'equipe-treinada', category: 'carreira', icon: 'staff',
    title: 'Equipe treinada', description: 'Conclua 10 treinamentos da equipe.',
    metric: 'trainingsCompleted', target: 10, reward: { money: 6000, xp: 120 },
  },
  {
    id: 'primeira-promocao', category: 'carreira', icon: 'crown',
    title: 'Promoção merecida', description: 'Promova um funcionário de carreira.',
    metric: 'promotions', target: 1, reward: { money: 1500, xp: 40 },
  },
  {
    id: 'especialistas', category: 'carreira', icon: 'target',
    title: 'Time de especialistas', description: 'Tenha 5 especialistas ou acima trabalhando ao mesmo tempo.',
    metric: 'specialists', target: 5, reward: { money: 12000, xp: 200 },
  },
  {
    id: 'equipe-feliz', category: 'carreira', icon: 'check',
    title: 'Equipe feliz', description: 'Alcance moral média de 85 na equipe.',
    metric: 'moraleAvg', target: 85, reward: { money: 8000, xp: 140 },
  },
  // Mobilidade urbana (Etapa 23)
  {
    id: 'primeiro-ponto', category: 'mobilidade', icon: 'bus',
    title: 'Primeiro ponto de ônibus', description: 'Construa um ponto de ônibus no entorno do shopping.',
    metric: 'mobilityStops', target: 1, reward: { money: 1200, xp: 35 },
  },
  {
    id: 'primeira-linha', category: 'mobilidade', icon: 'bus',
    title: 'Linha inaugurada', description: 'Ative sua primeira linha de ônibus.',
    metric: 'mobilityLines', target: 1, reward: { money: 2500, xp: 60 },
  },
  {
    id: 'mil-passageiros', category: 'mobilidade', icon: 'visitors',
    title: 'Mil passageiros', description: 'Transporte 1.000 passageiros de ônibus.',
    metric: 'busPassengers', target: 1000, reward: { money: 4000, xp: 100 },
  },
  {
    id: 'rede-de-transporte', category: 'mobilidade', icon: 'expand',
    title: 'Rede de transporte', description: 'Tenha 3 linhas de ônibus operando ao mesmo tempo.',
    metric: 'mobilityLines', target: 3, reward: { money: 12000, xp: 200 },
  },
  {
    id: 'cidade-conectada', category: 'mobilidade', icon: 'trophy',
    title: 'Cidade conectada', description: 'Compre 10 melhorias de mobilidade (táxi, bike, vias…).',
    metric: 'mobilityUpgrades', target: 10, reward: { money: 15000, xp: 240 },
  },
  {
    id: 'transporte-alternativo', category: 'mobilidade', icon: 'bike',
    title: 'Jeito alternativo de chegar', description: 'Receba 2.000 visitantes de bicicleta, moto ou a pé.',
    metric: 'alternativeVisitors', target: 2000, reward: { money: 6000, xp: 130 },
  },
  // Concorrência e mercado regional (Etapa 24)
  {
    id: 'no-mapa-regional', category: 'concorrencia', icon: 'target',
    title: 'No mapa regional', description: 'Alcance 15% de participação no mercado regional.',
    metric: 'marketSharePeak', target: 15, reward: { money: 3000, xp: 70 },
  },
  {
    id: 'disputa-aberta', category: 'concorrencia', icon: 'megaphone',
    title: 'Disputa aberta', description: 'Lance sua primeira campanha competitiva regional.',
    metric: 'competitionCampaigns', target: 1, reward: { money: 2500, xp: 60 },
  },
  {
    id: 'podio-regional', category: 'concorrencia', icon: 'trophy',
    title: 'Pódio regional', description: 'Entre no top 3 do ranking regional de shoppings.',
    metric: 'regionalPositionScore', target: 5, reward: { money: 10000, xp: 180 },
  },
  {
    id: 'premio-regional', category: 'concorrencia', icon: 'trophy',
    title: 'Prêmio regional', description: 'Vença um evento competitivo da região.',
    metric: 'regionalAwards', target: 1, reward: { money: 6000, xp: 120 },
  },
  {
    id: 'referencia-da-regiao', category: 'concorrencia', icon: 'crown',
    title: 'Referência da região', description: 'Alcance 25% de participação no mercado regional.',
    metric: 'marketSharePeak', target: 25, reward: { money: 20000, xp: 320 },
  },
  {
    id: 'lider-do-mercado', category: 'concorrencia', icon: 'crown',
    title: 'Líder do mercado', description: 'Chegue ao 1º lugar do ranking regional.',
    metric: 'regionalPositionScore', target: 7, reward: { money: 40000, xp: 500 },
  },
  // Clientes VIP e relacionamento (Etapa 25)
  {
    id: 'primeiro-especial', category: 'relacionamento', icon: 'people',
    title: 'Rosto conhecido', description: 'Receba 5 visitas de clientes especiais nomeados.',
    metric: 'specialVisits', target: 5, reward: { money: 2000, xp: 50 },
  },
  {
    id: 'clientela-fiel', category: 'relacionamento', icon: 'people',
    title: 'Clientela fiel', description: 'Tenha 3 clientes no nível Fiel ou acima.',
    metric: 'loyalCustomers', target: 3, reward: { money: 6000, xp: 130 },
  },
  {
    id: 'bem-avaliado', category: 'relacionamento', icon: 'star',
    title: 'Bem avaliado', description: 'Receba 10 avaliações positivas de visitantes especiais.',
    metric: 'positiveReviews', target: 10, reward: { money: 7000, xp: 150 },
  },
  {
    id: 'evento-vip', category: 'relacionamento', icon: 'spark',
    title: 'Noite de gala', description: 'Realize um evento com visitante especial.',
    metric: 'specialEvents', target: 1, reward: { money: 5000, xp: 110 },
  },
  {
    id: 'oportunidade-fechada', category: 'relacionamento', icon: 'finance',
    title: 'Oportunidade fechada', description: 'Conclua uma oportunidade de visitante especial.',
    metric: 'opportunitiesClaimed', target: 1, reward: { money: 6000, xp: 130 },
  },
  {
    id: 'clube-vip', category: 'relacionamento', icon: 'crown',
    title: 'Clube VIP', description: 'Tenha 6 clientes fiéis ou acima frequentando o shopping.',
    metric: 'loyalCustomers', target: 6, reward: { money: 18000, xp: 320 },
  },
  // Calendário sazonal (Etapa 26)
  {
    id: 'primeira-comemoracao', category: 'sazonal', icon: 'star',
    title: 'Primeira comemoração', description: 'Organize uma data comemorativa do calendário.',
    metric: 'seasonalEvents', target: 1, reward: { money: 2500, xp: 60 },
  },
  {
    id: 'ano-festivo', category: 'sazonal', icon: 'star',
    title: 'Ano festivo', description: 'Organize 6 datas comemorativas.',
    metric: 'seasonalEvents', target: 6, reward: { money: 12000, xp: 240 },
  },
  {
    id: 'praca-animada', category: 'sazonal', icon: 'spark',
    title: 'Praça animada', description: 'Realize 5 atividades temáticas (feiras, shows, desfiles…).',
    metric: 'seasonalActivities', target: 5, reward: { money: 8000, xp: 170 },
  },
  {
    id: 'vitrine-tematica', category: 'sazonal', icon: 'store',
    title: 'Vitrine temática', description: 'Venda 500 produtos temáticos das datas comemorativas.',
    metric: 'thematicUnits', target: 500, reward: { money: 9000, xp: 190 },
  },
  {
    id: 'colecionador-sazonal', category: 'sazonal', icon: 'trophy',
    title: 'Colecionador sazonal', description: 'Desbloqueie 4 cosméticos permanentes de datas comemorativas.',
    metric: 'seasonalCosmetics', target: 4, reward: { money: 15000, xp: 300 },
  },
  {
    id: 'aniversario-celebrado', category: 'sazonal', icon: 'trophy',
    title: 'Aniversário celebrado', description: 'Organize o aniversário do shopping.',
    metric: 'anniversaries', target: 1, reward: { money: 10000, xp: 220 },
  },
  {
    id: 'fluxo-100', category: 'carreira', icon: 'visitors',
    title: 'Shopping bombando', description: 'Alcance 100 clientes/min entrando no shopping (lojas, marketing e beleza).',
    metric: 'customerFlowPerMin', target: 100, reward: { money: 15000, xp: 220 },
  },
];

export const achievementById = (id) => ACHIEVEMENTS.find((a) => a.id === id) ?? null;

/** Itens decorativos reais concedidos por conquistas (aparecem no mapa). */
export const MISSION_DECORATIONS = [
  {
    id: 'trofeu-complexo',
    label: 'Troféu do Complexo',
    description: 'Troféu dourado na praça central, prêmio por liberar todo o mapa.',
  },
];

export const VALID_DECOR_IDS = new Set(MISSION_DECORATIONS.map((d) => d.id));

// ── Recompensa por nível do shopping ─────────────────────────────────────────
// Dinheiro resgatável uma vez por nível alcançado (2–10). Valores crescentes,
// proporcionais ao custo das expansões/lojas daquele estágio.

export const LEVEL_REWARDS = {
  2: 1500, 3: 3000, 4: 5000, 5: 8000, 6: 12000,
  7: 18000, 8: 26000, 9: 38000, 10: 55000,
};

// ── Missões diárias ──────────────────────────────────────────────────────────
// 3 por dia (fácil, média, difícil), seleção determinística pela data local.
// `scale` descreve como a meta nasce do estágio do jogador no momento em que
// o dia é gerado; a missão concreta (meta + recompensa) fica gravada no save,
// então recarregar nunca troca nem reescala as missões do dia.
// `requires` evita pedir o impossível naquele estágio (sem lote livre, sem
// setor viável, sem vaga…): nesse caso outra missão do mesmo nível entra.

export const DAILY_TEMPLATES = [
  // Fáceis — cabem em poucos minutos de jogo
  {
    id: 'clientes-facil', difficulty: 'facil', icon: 'visitors',
    title: 'Movimento do dia', metric: 'customersServed',
    scale: { kind: 'customersPerMin', minutes: 12, min: 50 },
    describe: (t) => `Atenda ${t} clientes hoje.`,
  },
  {
    id: 'receita-facil', difficulty: 'facil', icon: 'money',
    title: 'Caixa do dia', metric: 'revenueTotal',
    scale: { kind: 'grossPerMin', minutes: 15, min: 800 },
    describe: (t) => `Fature ${t} hoje.`,
  },
  {
    id: 'contratar-facil', difficulty: 'facil', icon: 'staff',
    title: 'Reforço rápido', metric: 'hires', target: 1, requires: 'vacancy',
    describe: () => 'Contrate 1 funcionário hoje.',
  },
  {
    id: 'melhorar-facil', difficulty: 'facil', icon: 'upgrade',
    title: 'Pequena reforma', metric: 'storeUpgrades', target: 1,
    requires: 'upgradableStore',
    describe: () => 'Suba o nível de uma loja hoje.',
  },
  {
    id: 'treinar-facil', difficulty: 'facil', icon: 'star',
    title: 'Treinamento', metric: 'staffUpgrades', target: 1,
    requires: 'staff',
    describe: () => 'Evolua um funcionário hoje.',
  },
  {
    id: 'decorar-facil', difficulty: 'facil', icon: 'spark',
    title: 'Toque de beleza', metric: 'decorationsPlaced', target: 1,
    requires: 'decorationSpace',
    describe: () => 'Coloque 1 decoração nova hoje.',
  },
  {
    id: 'departamento-facil', difficulty: 'facil', icon: 'admin',
    title: 'Reforço no departamento', metric: 'departmentHires', target: 1,
    requires: 'departmentVacancy',
    describe: () => 'Contrate 1 pessoa para um departamento hoje.',
  },
  {
    id: 'reserva-facil', difficulty: 'facil', icon: 'money',
    title: 'Guardando para o futuro', metric: 'reserveDeposits',
    scale: { kind: 'grossPerMin', minutes: 10, min: 500 },
    requires: 'reservePossible',
    describe: (t) => `Guarde ${t} numa reserva hoje.`,
  },
  {
    id: 'estoque-facil', difficulty: 'facil', icon: 'store',
    title: 'Prateleira do dia', metric: 'productsSold',
    scale: { kind: 'customersPerMin', minutes: 8, min: 40 },
    describe: (target) => `Venda ${target} produtos nas lojas hoje.`,
  },
  {
    id: 'carreira-facil', difficulty: 'facil', icon: 'star',
    title: 'Capacitação do dia', metric: 'trainingsCompleted', target: 1,
    requires: 'staff',
    describe: () => 'Conclua 1 treinamento de funcionário hoje.',
  },
  {
    id: 'onibus-facil', difficulty: 'facil', icon: 'bus',
    title: 'Passageiros do dia', metric: 'busPassengers',
    scale: { kind: 'customersPerMin', minutes: 6, min: 30 },
    requires: 'busLineActive',
    describe: (target) => `Transporte ${target} passageiros de ônibus hoje.`,
  },
  {
    id: 'mercado-facil', difficulty: 'facil', icon: 'trophy',
    title: 'Disputa do dia', metric: 'competitionCampaigns', target: 1,
    requires: 'competitionReady',
    describe: () => 'Lance 1 campanha competitiva na Central de Mercado hoje.',
  },
  {
    id: 'clientes-facil', difficulty: 'facil', icon: 'crown',
    title: 'Clientes do dia', metric: 'specialVisits', target: 2,
    requires: 'specialVisitorsReady',
    describe: () => 'Receba 2 visitas de clientes especiais hoje (veja o botão Clientes).',
  },
  {
    id: 'eventos-facil', difficulty: 'facil', icon: 'star',
    title: 'Data comemorativa', metric: 'seasonalActivities', target: 1,
    requires: 'seasonalReady',
    describe: () => 'Realize 1 atividade temática da data organizada hoje (botão Eventos).',
  },
  {
    id: 'satisfacao-facil', difficulty: 'facil', icon: 'reputation',
    title: 'Visitantes mais felizes', metric: 'visitorSatisfaction', target: 3,
    requires: 'satisfactionRoom',
    describe: () => 'Aumente a satisfação dos visitantes em 3 pontos hoje.',
  },
  // Médias
  {
    id: 'clientes-media', difficulty: 'media', icon: 'visitors',
    title: 'Dia cheio', metric: 'customersServed',
    scale: { kind: 'customersPerMin', minutes: 35, min: 150 },
    describe: (t) => `Atenda ${t} clientes hoje.`,
  },
  {
    id: 'receita-media', difficulty: 'media', icon: 'money',
    title: 'Meta de vendas', metric: 'revenueTotal',
    scale: { kind: 'grossPerMin', minutes: 45, min: 2500 },
    describe: (t) => `Fature ${t} hoje.`,
  },
  {
    id: 'contratar-media', difficulty: 'media', icon: 'staff',
    title: 'Contratações do dia', metric: 'hires', target: 2, requires: 'vacancy',
    describe: () => 'Contrate 2 funcionários hoje.',
  },
  {
    id: 'melhorar-media', difficulty: 'media', icon: 'upgrade',
    title: 'Dia de reformas', metric: 'storeUpgrades', target: 2,
    requires: 'upgradableStore',
    describe: () => 'Suba o nível de lojas 2 vezes hoje.',
  },
  {
    id: 'construir-media', difficulty: 'media', icon: 'store',
    title: 'Obra do dia', metric: 'storesBuilt', target: 1, requires: 'freeLot',
    describe: () => 'Construa uma loja hoje.',
  },
  {
    id: 'especial-media', difficulty: 'media', icon: 'spark',
    title: 'Toque especial', metric: 'specials', target: 1,
    requires: 'specialAvailable',
    describe: () => 'Compre uma melhoria especial hoje.',
  },
  {
    id: 'infraestrutura-media', difficulty: 'media', icon: 'parking',
    title: 'Obra urbana', metric: 'infraUpgrades', target: 1,
    requires: 'infraUpgradeAvailable',
    describe: () => 'Compre 1 melhoria de infraestrutura hoje.',
  },
  {
    id: 'arquitetura-media', difficulty: 'media', icon: 'expand',
    title: 'Obra no shopping', metric: 'architectureUpgrades', target: 1,
    requires: 'architectureUpgradeAvailable',
    describe: () => 'Compre 1 melhoria arquitetônica hoje.',
  },
  {
    id: 'atracao-media', difficulty: 'media', icon: 'film',
    title: 'Sessão do dia', metric: 'attractionVisitors',
    scale: { kind: 'attractionVisitorsPerMin', minutes: 25, min: 60 },
    requires: 'hasAttraction',
    describe: (t) => `Receba ${t} visitantes nas atrações hoje.`,
  },
  {
    id: 'melhoria-departamento-media', difficulty: 'media', icon: 'operations',
    title: 'Departamento equipado', metric: 'departmentUpgrades', target: 1,
    requires: 'departmentUpgradeAffordable',
    describe: () => 'Compre 1 melhoria de departamento hoje.',
  },
  {
    id: 'problema-media', difficulty: 'media', icon: 'shield',
    title: 'Problema resolvido', metric: 'problemsResolved', target: 1,
    requires: 'activeProblem',
    describe: () => 'Resolva 1 problema operacional hoje.',
  },
  {
    id: 'campanha-media', difficulty: 'media', icon: 'megaphone',
    title: 'Campanha do dia', metric: 'campaignsStarted', target: 1,
    requires: 'campaignAvailable',
    describe: () => 'Contrate 1 campanha publicitária hoje.',
  },
  {
    id: 'qualidade-media', difficulty: 'media', icon: 'shield',
    title: 'Qualidade do dia', metric: 'qualityResolved', target: 1,
    requires: 'activeQualityIssue',
    describe: () => 'Resolva 1 ocorrência ou manutenção pendente hoje.',
  },
  {
    id: 'contrato-media', difficulty: 'media', icon: 'store',
    title: 'Contrato do dia', metric: 'contractsSigned', target: 1,
    requires: 'contractOpportunity',
    describe: () => 'Assine ou renove 1 contrato comercial hoje.',
  },
  {
    id: 'parcela-media', difficulty: 'media', icon: 'money',
    title: 'Parcela em dia', metric: 'installmentsPaid', target: 1,
    requires: 'activeLoan',
    describe: () => 'Pague ou antecipe 1 parcela de empréstimo hoje.',
  },
  {
    id: 'reputacao-media', difficulty: 'media', icon: 'reputation',
    title: 'Nome crescendo', metric: 'reputation', target: 4,
    requires: 'reputationRoom',
    describe: () => 'Aumente a reputação do shopping em 4 pontos hoje.',
  },
  // Difíceis — pedem uma sessão mais longa ou um investimento
  {
    id: 'clientes-dificil', difficulty: 'dificil', icon: 'visitors',
    title: 'Shopping lotado', metric: 'customersServed',
    scale: { kind: 'customersPerMin', minutes: 80, min: 400 },
    describe: (t) => `Atenda ${t} clientes hoje.`,
  },
  {
    id: 'receita-dificil', difficulty: 'dificil', icon: 'money',
    title: 'Recorde de vendas', metric: 'revenueTotal',
    scale: { kind: 'grossPerMin', minutes: 100, min: 6000 },
    describe: (t) => `Fature ${t} hoje.`,
  },
  {
    id: 'construir-dificil', difficulty: 'dificil', icon: 'store',
    title: 'Grande obra', metric: 'storesBuilt', target: 2, requires: 'twoFreeLots',
    describe: () => 'Construa 2 lojas hoje.',
  },
  {
    id: 'expandir-dificil', difficulty: 'dificil', icon: 'expand',
    title: 'Terreno novo', metric: 'expansions', target: 1, requires: 'viableExpansion',
    describe: () => 'Desbloqueie um setor hoje.',
  },
  {
    id: 'melhorar-dificil', difficulty: 'dificil', icon: 'upgrade',
    title: 'Reforma geral', metric: 'storeUpgrades', target: 3,
    requires: 'upgradableStore',
    describe: () => 'Suba o nível de lojas 3 vezes hoje.',
  },
  {
    id: 'contratar-dificil', difficulty: 'dificil', icon: 'staff',
    title: 'Mutirão de contratações', metric: 'hires', target: 3, requires: 'vacancy',
    describe: () => 'Contrate 3 funcionários hoje.',
  },
];

export const dailyTemplateById = (id) => DAILY_TEMPLATES.find((t) => t.id === id) ?? null;

/** Recompensa-base das diárias por dificuldade (escalada pelo estágio). */
export const DAILY_REWARDS = {
  facil: { money: 400, xp: 10 },
  media: { money: 900, xp: 20 },
  dificil: { money: 2000, xp: 40 },
};

export const DAILY_DIFFICULTY_LABEL = {
  facil: 'Fácil', media: 'Média', dificil: 'Difícil',
};
