// ─────────────────────────────────────────────────────────────────────────────
// Entretenimento, lazer e atrações especiais (Etapa 14) — dados puros.
//
// Atrações são estabelecimentos do mesmo sistema de lojas (lote, pavimento,
// equipe, nível, livro-caixa), mas com funcionamento próprio: capacidade por
// sessão/uso, tempo médio de utilização, ingresso por visitante, fila quando
// a demanda passa da capacidade de atendimento e melhorias especiais do
// próprio tipo (novas salas do cinema, mais pistas no boliche…). Cinema Luz
// e Fliperama Neon já existiam como lojas de Lazer: ganham os metadados de
// atração aqui e viram atrações de verdade sem apagar instâncias/saves.
//
// Eventos especiais também são só registros desta configuração: novo evento
// = novo objeto em ENTERTAINMENT_EVENTS, sem reescrever o sistema.
// ─────────────────────────────────────────────────────────────────────────────

export const ENTERTAINMENT_GROUPS = Object.freeze([
  { id: 'cinema', label: 'Cinema' },
  { id: 'alimentacao', label: 'Alimentação e convivência' },
  { id: 'diversao', label: 'Diversão' },
  { id: 'experiencias', label: 'Lazer e experiências' },
]);

export const entertainmentGroupLabel = (groupId) =>
  ENTERTAINMENT_GROUPS.find((g) => g.id === groupId)?.label ?? groupId;

/** Tetos dos efeitos da diversidade de entretenimento (anti-inflação). */
export const ENTERTAINMENT_EFFECTS = Object.freeze({
  trafficPerGroup: 0.02, // +2% de fluxo por frente de entretenimento
  trafficPerType: 0.004, // +0,4% por tipo de atração distinto
  trafficCap: 0.12, // teto de +12% de fluxo pela diversidade
  satisfactionPerGroup: 1.1,
  satisfactionPerType: 0.25,
  satisfactionCap: 6, // teto de +6 pontos de satisfação dos visitantes
  popularityPerGroup: 1.2,
  popularityPerType: 0.3,
  popularityCap: 6, // teto de +6 de popularidade
  stayMinutesPerGroup: 6, // permanência média extra por frente
  stayMinutesCap: 30,
  queueSatisfactionPenaltyCap: 18, // fila excessiva derruba a satisfação da atração
});

// Melhorias especiais próprias de cada atração (3 por tipo, compra única,
// desbloqueadas pelo nível da atração — mesmo mecanismo das lojas).
// Efeitos usam as chaves de upgradesConfig (capacity/serviceSpeed/ticket/
// attractiveness/satisfaction): capacidade = mais lugares por sessão,
// serviceSpeed = fila anda mais rápido.
const specials = (prefix, entries) => Object.freeze(entries.map((entry, i) => Object.freeze({
  id: `${prefix}-${entry.slug}`,
  unlockLevel: [2, 4, 6][i],
  costFactor: [0.18, 0.32, 0.55][i],
  visual: entry.visual,
  ...entry,
})));

const attractionSpecials = {
  cinema: specials('cinema', [
    { slug: 'novas-salas', name: 'Nova sala de exibição', visual: 'salas-premium', description: 'Mais uma sala com sessões simultâneas: comporta bem mais público por sessão.', effects: { capacity: 0.28 } },
    { slug: 'poltronas', name: 'Poltronas reclináveis', visual: 'programacao', description: 'Poltronas reclináveis e som imersivo: o ingresso vale mais e o público sai feliz.', effects: { ticket: 0.16, satisfaction: 5 } },
    { slug: 'projecao', name: 'Projeção a laser 4K', visual: 'familia', description: 'Projetor a laser e tela gigante: pré-estreias lotam e a fila anda com sessões extras.', effects: { attractiveness: 0.16, serviceSpeed: 0.18, ticket: 0.08 } },
  ]),
  'cinema-complexo': specials('cineplex', [
    { slug: 'salas-imax', name: 'Sala gigante', visual: 'salas-premium', description: 'Tela gigante e som de estádio: sessões maiores e ingresso mais valorizado.', effects: { capacity: 0.22, ticket: 0.10 } },
    { slug: 'bilheteria-digital', name: 'Bilheteria digital', visual: 'programacao', description: 'Compra pelo celular e entrada expressa: a fila da bilheteria some.', effects: { serviceSpeed: 0.25, satisfaction: 4 } },
    { slug: 'festival-proprio', name: 'Mostra de cinema própria', visual: 'familia', description: 'Mostra anual com pré-estreias: o complexo vira destino da cidade.', effects: { attractiveness: 0.20, satisfaction: 5 } },
  ]),
  'cinema-vip': specials('vip', [
    { slug: 'menu-chef', name: 'Menu do chef na poltrona', visual: 'salas-premium', description: 'Jantar servido durante o filme: experiência premium de verdade.', effects: { ticket: 0.18, satisfaction: 4 } },
    { slug: 'lounge', name: 'Lounge VIP', visual: 'programacao', description: 'Lounge com drinques antes da sessão: espera vira parte do passeio.', effects: { satisfaction: 7, attractiveness: 0.08 } },
    { slug: 'sala-privada', name: 'Sala privada', visual: 'familia', description: 'Sala privativa para grupos: mais lugares sem perder exclusividade.', effects: { capacity: 0.30, ticket: 0.08 } },
  ]),
  fliperama: specials('fliperama', [
    { slug: 'novas-maquinas', name: 'Novas máquinas', visual: 'salas-premium', description: 'Fliperamas e simuladores novos: mais gente jogando ao mesmo tempo.', effects: { capacity: 0.24 } },
    { slug: 'torneios', name: 'Torneios semanais', visual: 'programacao', description: 'Campeonatos com prêmios que puxam a turma toda semana.', effects: { attractiveness: 0.18, ticket: 0.06 } },
    { slug: 'area-premios', name: 'Área de prêmios ampliada', visual: 'familia', description: 'Prêmios maiores e troca rápida de fichas: a fila anda e o gasto sobe.', effects: { serviceSpeed: 0.20, ticket: 0.10, satisfaction: 4 } },
  ]),
  'parque-infantil': specials('parque', [
    { slug: 'novos-brinquedos', name: 'Novos brinquedos', visual: 'familia', description: 'Escorregador gigante e circuito de aventura: cabe mais criança brincando.', effects: { capacity: 0.26 } },
    { slug: 'monitores', name: 'Monitores animadores', visual: 'programacao', description: 'Recreação guiada o dia todo: pais tranquilos, crianças felizes.', effects: { satisfaction: 7, serviceSpeed: 0.12 } },
    { slug: 'festas', name: 'Salão de festas infantis', visual: 'salas-premium', description: 'Aniversários no shopping: famílias inteiras ficam o dia todo.', effects: { attractiveness: 0.16, ticket: 0.12 } },
  ]),
  boliche: specials('boliche', [
    { slug: 'mais-pistas', name: 'Mais pistas', visual: 'salas-premium', description: 'Pistas novas com placar eletrônico: mais grupos jogando por vez.', effects: { capacity: 0.28 } },
    { slug: 'equipamentos', name: 'Equipamentos modernos', visual: 'programacao', description: 'Bolas e sapatos novos, pista encerada: jogo melhor, fila menor.', effects: { serviceSpeed: 0.18, satisfaction: 4 } },
    { slug: 'liga', name: 'Liga de boliche', visual: 'familia', description: 'Campeonato amador com noites temáticas: casa cheia toda semana.', effects: { attractiveness: 0.18, ticket: 0.08 } },
  ]),
  'realidade-virtual': specials('vr', [
    { slug: 'novas-capsulas', name: 'Novas cápsulas VR', visual: 'imersiva', description: 'Mais estações de realidade virtual: a espera cai e a receita sobe.', effects: { capacity: 0.30 } },
    { slug: 'jogos-novos', name: 'Catálogo de jogos novo', visual: 'programacao', description: 'Lançamentos toda semana: quem já veio volta para jogar de novo.', effects: { attractiveness: 0.18, ticket: 0.08 } },
    { slug: 'arena-multiplayer', name: 'Arena multiplayer', visual: 'familia', description: 'Partidas em grupo em arena livre: a experiência vira evento.', effects: { capacity: 0.18, satisfaction: 6 } },
  ]),
  'praca-alimentacao': specials('praca', [
    { slug: 'mais-mesas', name: 'Mais mesas', visual: 'mesas', description: 'Mesas e bancos novos na convivência: ninguém come em pé.', effects: { capacity: 0.26, satisfaction: 3 } },
    { slug: 'variedade', name: 'Mais variedade de restaurantes', visual: 'cozinha', description: 'Balcões novos de cozinhas do mundo: cada um acha seu prato.', effects: { ticket: 0.14, attractiveness: 0.10 } },
    { slug: 'pedido-mesa', name: 'Pedido na mesa', visual: 'express', description: 'Peça pelo totem e receba na mesa: a fila do balcão anda rápido.', effects: { serviceSpeed: 0.24, satisfaction: 4 } },
  ]),
  'restaurante-especial': specials('chef', [
    { slug: 'menu-degustacao', name: 'Menu degustação', visual: 'cozinha', description: 'Menu fechado do chef em etapas: ticket de restaurante premiado.', effects: { ticket: 0.20 } },
    { slug: 'reserva-digital', name: 'Reserva digital', visual: 'express', description: 'Reserva e fila de espera pelo celular: ninguém fica na porta.', effects: { serviceSpeed: 0.20, satisfaction: 5 } },
    { slug: 'terraco', name: 'Terraço do chef', visual: 'mesas', description: 'Mesas no terraço com vista para o átrio: mais lugares, mais charme.', effects: { capacity: 0.24, attractiveness: 0.10 } },
  ]),
  academia: specials('academia', [
    { slug: 'novos-equipamentos', name: 'Novos equipamentos', visual: 'estrutura', description: 'Esteiras e estações novas: cabe mais aluno no horário de pico.', effects: { capacity: 0.24 } },
    { slug: 'aulas-coletivas', name: 'Aulas coletivas', visual: 'programacao', description: 'Spinning, dança e funcional: a academia vira ponto de encontro.', effects: { attractiveness: 0.16, satisfaction: 4 } },
    { slug: 'spa', name: 'Espaço spa e sauna', visual: 'lounge', description: 'Recuperação premium depois do treino: plano mais caro, aluno fiel.', effects: { ticket: 0.16, satisfaction: 5 } },
  ]),
  'espaco-eventos': specials('palco', [
    { slug: 'som-iluminacao', name: 'Som e iluminação profissionais', visual: 'programacao', description: 'Palco de show de verdade: apresentações maiores e ingresso valorizado.', effects: { ticket: 0.16, attractiveness: 0.10 } },
    { slug: 'arquibancada', name: 'Arquibancada móvel', visual: 'familia', description: 'Lugares extras que montam em minutos: plateia maior por apresentação.', effects: { capacity: 0.28 } },
    { slug: 'agenda-fixa', name: 'Agenda fixa de shows', visual: 'salas-premium', description: 'Programação toda semana: o público já sabe quando voltar.', effects: { attractiveness: 0.18, satisfaction: 5 } },
  ]),
  'galeria-exposicoes': specials('galeria', [
    { slug: 'nova-ala', name: 'Nova ala de exposição', visual: 'estrutura', description: 'Salas novas para mostras simultâneas: mais visitante por vez.', effects: { capacity: 0.26 } },
    { slug: 'audioguia', name: 'Audioguia interativo', visual: 'programacao', description: 'Visita guiada pelo celular: a exposição rende mais e agrada mais.', effects: { ticket: 0.12, satisfaction: 5 } },
    { slug: 'mostra-internacional', name: 'Mostra internacional', visual: 'familia', description: 'Obras de fora em temporada: fila na porta e nome na cidade.', effects: { attractiveness: 0.20 } },
  ]),
  'centro-experiencias': specials('prisma', [
    { slug: 'novas-salas', name: 'Novas salas imersivas', visual: 'imersiva', description: 'Ambientes novos de luz, som e projeção: mais gente por sessão.', effects: { capacity: 0.26 } },
    { slug: 'experiencias-temporada', name: 'Experiências de temporada', visual: 'programacao', description: 'Instalações que mudam a cada estação: sempre um motivo para voltar.', effects: { attractiveness: 0.18, ticket: 0.08 } },
    { slug: 'mirante', name: 'Mirante panorâmico', visual: 'familia', description: 'Vista do complexo inteiro no topo: o ponto mais fotografado do shopping.', effects: { satisfaction: 7, ticket: 0.10 } },
  ]),
};

/**
 * Metadados de atração por tipo (inclui Cinema Luz e Fliperama Neon, que já
 * existiam). sessionCapacity = visitantes por sessão/uso simultâneo;
 * sessionMinutes = tempo médio de utilização (ciclo de atendimento);
 * ticketPrice = ingresso/receita média por visitante; stayMinutes =
 * permanência que a atração segura o visitante no shopping.
 */
export const ATTRACTION_META = Object.freeze({
  cinema: {
    group: 'cinema', interaction: 'cinema', sessionCapacity: 60,
    sessionMinutes: 14, ticketPrice: 38, stayMinutes: 55,
  },
  'cinema-complexo': {
    group: 'cinema', interaction: 'cinema', sessionCapacity: 140,
    sessionMinutes: 14, ticketPrice: 42, stayMinutes: 60,
  },
  'cinema-vip': {
    group: 'cinema', interaction: 'cinema', sessionCapacity: 32,
    sessionMinutes: 12, ticketPrice: 85, stayMinutes: 65,
  },
  fliperama: {
    group: 'diversao', interaction: 'arcade', sessionCapacity: 42,
    sessionMinutes: 8, ticketPrice: 24, stayMinutes: 35,
  },
  'parque-infantil': {
    group: 'diversao', interaction: 'kids', sessionCapacity: 36,
    sessionMinutes: 8, ticketPrice: 22, stayMinutes: 40,
  },
  boliche: {
    group: 'diversao', interaction: 'bowling', sessionCapacity: 48,
    sessionMinutes: 12, ticketPrice: 32, stayMinutes: 50,
  },
  'realidade-virtual': {
    group: 'diversao', interaction: 'vr', sessionCapacity: 30,
    sessionMinutes: 8, ticketPrice: 45, stayMinutes: 30,
  },
  'praca-alimentacao': {
    group: 'alimentacao', interaction: 'foodcourt', sessionCapacity: 70,
    sessionMinutes: 14, ticketPrice: 24, stayMinutes: 35,
  },
  'restaurante-especial': {
    group: 'alimentacao', interaction: 'restaurant', sessionCapacity: 36,
    sessionMinutes: 14, ticketPrice: 64, stayMinutes: 55,
  },
  academia: {
    group: 'experiencias', interaction: 'gym', sessionCapacity: 55,
    sessionMinutes: 12, ticketPrice: 28, stayMinutes: 45,
  },
  'espaco-eventos': {
    group: 'experiencias', interaction: 'stage', sessionCapacity: 90,
    sessionMinutes: 16, ticketPrice: 35, stayMinutes: 50,
  },
  'galeria-exposicoes': {
    group: 'experiencias', interaction: 'gallery', sessionCapacity: 60,
    sessionMinutes: 12, ticketPrice: 26, stayMinutes: 40,
  },
  'centro-experiencias': {
    group: 'experiencias', interaction: 'experience', sessionCapacity: 80,
    sessionMinutes: 15, ticketPrice: 72, stayMinutes: 55,
  },
});

export const attractionMetaOf = (typeId) => {
  const meta = ATTRACTION_META[typeId];
  if (!meta) return null;
  return { ...meta, specials: attractionSpecials[typeId] ?? [] };
};

export const isAttractionType = (typeId) => Boolean(ATTRACTION_META[typeId]);

/** Todas as melhorias especiais de atrações (para upgrades.js/docs). */
export const ATTRACTION_SPECIALS = Object.freeze(
  Object.values(attractionSpecials).flat(),
);

/**
 * Novas atrações construíveis (Etapa 14). Entram no catálogo geral de
 * estabelecimentos (catalog.js) com os mesmos campos das lojas; o
 * funcionamento de sessão/fila/ingresso vem de ATTRACTION_META.
 * unlock: { type:'entertainment', mallLevel?, reputation?, stores?,
 *           minFloor? } — requisitos combinados, todos visíveis no card.
 */
export const ATTRACTION_DEFS = Object.freeze([
  {
    id: 'parque-infantil', name: 'Parque Arco-Íris', kind: 'Parque infantil',
    category: 'lazer',
    description: 'Escorregador gigante, piscina de bolinhas e monitores: a criançada não quer ir embora.',
    cost: 9000, avgTicket: 22, attractiveness: 1.05, staffBase: 4, capacity: 36,
    unlock: { type: 'entertainment', stores: 2 },
    model: { style: 'parque-infantil', icon: 'kids', accent: '#6fba57' },
  },
  {
    id: 'praca-alimentacao', name: 'Praça Sabor & Arte', kind: 'Praça de alimentação',
    category: 'alimentacao',
    description: 'Balcões de várias cozinhas ao redor das mesas da convivência: o coração do passeio.',
    cost: 16000, avgTicket: 24, attractiveness: 1.25, staffBase: 8, capacity: 70,
    unlock: { type: 'entertainment', mallLevel: 2 },
    model: { style: 'praca-alimentacao', icon: 'foodcourt', accent: '#e8873a' },
  },
  {
    id: 'academia', name: 'Academia Ritmo', kind: 'Academia',
    category: 'servicos',
    description: 'Esteiras com vista para o átrio, aulas coletivas e halter gigante na fachada.',
    cost: 20000, avgTicket: 28, attractiveness: 1.0, staffBase: 6, capacity: 55,
    unlock: { type: 'entertainment', mallLevel: 3 },
    model: { style: 'academia', icon: 'gym', accent: '#2e7d7b' },
  },
  {
    id: 'boliche', name: 'Boliche Strike', kind: 'Boliche',
    category: 'lazer',
    description: 'Pistas enceradas, placar eletrônico e noites de liga: programa de grupo garantido.',
    cost: 19500, avgTicket: 32, attractiveness: 1.2, staffBase: 6, capacity: 48,
    unlock: { type: 'entertainment', mallLevel: 4, reputation: 35 },
    model: { style: 'boliche', icon: 'bowling', accent: '#7a5fb0' },
  },
  {
    id: 'galeria-exposicoes', name: 'Galeria Aurora', kind: 'Galeria de exposições',
    category: 'lazer',
    description: 'Mostras de arte e cultura com colunas de museu e escultura na entrada.',
    cost: 18000, avgTicket: 26, attractiveness: 0.95, staffBase: 4, capacity: 60,
    unlock: { type: 'entertainment', mallLevel: 4, reputation: 50 },
    model: { style: 'galeria-exposicoes', icon: 'gallery', accent: '#c9a227' },
  },
  {
    id: 'realidade-virtual', name: 'Arena VR Prisma', kind: 'Realidade virtual',
    category: 'lazer',
    description: 'Cápsulas de realidade virtual e arena multiplayer sob o anel luminoso.',
    cost: 26000, avgTicket: 45, attractiveness: 1.15, staffBase: 5, capacity: 30,
    unlock: { type: 'entertainment', mallLevel: 5, reputation: 40 },
    model: { style: 'realidade-virtual', icon: 'vr', accent: '#54e0f0' },
  },
  {
    id: 'espaco-eventos', name: 'Palco Central', kind: 'Espaço de eventos',
    category: 'lazer',
    description: 'Palco com cortina, refletores e plateia: shows e apresentações toda semana.',
    cost: 30000, avgTicket: 35, attractiveness: 1.2, staffBase: 7, capacity: 90,
    unlock: { type: 'entertainment', mallLevel: 5, reputation: 45 },
    model: { style: 'espaco-eventos', icon: 'stage', accent: '#e94f64' },
  },
  {
    id: 'restaurante-especial', name: 'Mesa do Chef', kind: 'Restaurante especial',
    category: 'alimentacao',
    description: 'Cozinha autoral com menu degustação e mesas com velas: o jantar do shopping.',
    cost: 24000, avgTicket: 64, attractiveness: 1.05, staffBase: 8, capacity: 36,
    unlock: { type: 'entertainment', mallLevel: 5, reputation: 55 },
    model: { style: 'restaurante-especial', icon: 'chef', accent: '#8a3b2e' },
  },
  {
    id: 'cinema-complexo', name: 'Cineplex Horizonte', kind: 'Complexo de salas de cinema',
    category: 'lazer',
    description: 'Várias salas, marquise gigante e sessões o dia todo: o cinema da cidade inteira.',
    cost: 65000, avgTicket: 42, attractiveness: 1.45, staffBase: 12, capacity: 140,
    unlock: { type: 'entertainment', mallLevel: 6, reputation: 55 },
    model: { style: 'cinema-complexo', icon: 'film', accent: '#f2b544' },
  },
  {
    id: 'cinema-vip', name: 'Sala VIP Estrela', kind: 'Cinema VIP',
    category: 'lazer',
    description: 'Poltronas reclináveis, tapete vermelho e menu do chef: cinema de luxo no andar superior.',
    cost: 39000, avgTicket: 85, attractiveness: 1.1, staffBase: 6, capacity: 32,
    unlock: { type: 'entertainment', mallLevel: 7, reputation: 65, minFloor: 1 },
    model: { style: 'cinema-vip', icon: 'crown', accent: '#c9a227' },
  },
  {
    id: 'centro-experiencias', name: 'Centro Prisma', kind: 'Centro de experiências',
    category: 'lazer',
    description: 'Cúpula de vidro com salas imersivas de luz e som: a atração-assinatura do complexo.',
    cost: 75000, avgTicket: 72, attractiveness: 1.4, staffBase: 10, capacity: 80,
    unlock: { type: 'entertainment', mallLevel: 8, reputation: 70, minFloor: 1 },
    model: { style: 'centro-experiencias', icon: 'prism', accent: '#54e0f0' },
  },
]);

/**
 * Eventos especiais (Etapa 14). O jogador inicia quando cumpre os
 * requisitos; dura minutos reais de jogo, atrai visitantes, dá bônus da
 * frente relacionada e tem objetivo temporário com recompensa única.
 * objective.target = base + perStore × lojas abertas (fixado no início).
 */
export const ENTERTAINMENT_EVENTS = Object.freeze([
  {
    id: 'festival-gastronomico', name: 'Festival Gastronômico', icon: 'foodcourt',
    description: 'Barracas, chefs convidados e degustações na praça de alimentação.',
    cost: 6000, durationMinutes: 15, cooldownMinutes: 45,
    trafficBonus: 0.12, popularityBonus: 5,
    salesBonus: { scope: 'category', key: 'alimentacao', factor: 1.18 },
    objective: { metric: 'customers', base: 250, perStore: 35, label: 'clientes atendidos durante o festival' },
    reward: { money: 9000, xp: 60 },
    requirements: { mallLevel: 2, groups: { alimentacao: 1 } },
  },
  {
    id: 'semana-descontos', name: 'Semana de Descontos', icon: 'money',
    description: 'Liquidação em todas as lojas: vitrines cheias e caixa girando.',
    cost: 8000, durationMinutes: 15, cooldownMinutes: 45,
    trafficBonus: 0.15, popularityBonus: 4,
    salesBonus: { scope: 'all', key: null, factor: 1.08 },
    objective: { metric: 'revenue', base: 20000, perStore: 4000, label: 'de receita durante a semana' },
    reward: { money: 12000, xp: 70 },
    requirements: { mallLevel: 3, stores: 5 },
  },
  {
    id: 'semana-cinema', name: 'Semana de Cinema', icon: 'film',
    description: 'Pré-estreias, maratonas e pipoca em dobro nas salas do shopping.',
    cost: 10000, durationMinutes: 15, cooldownMinutes: 45,
    trafficBonus: 0.12, popularityBonus: 6,
    salesBonus: { scope: 'group', key: 'cinema', factor: 1.30 },
    objective: { metric: 'attractionVisitors', base: 120, perStore: 12, label: 'visitantes em atrações durante a semana' },
    reward: { money: 14000, xp: 80 },
    requirements: { mallLevel: 4, groups: { cinema: 1 } },
  },
  {
    id: 'festival-infantil', name: 'Festival Infantil', icon: 'kids',
    description: 'Personagens, oficinas e brincadeiras para a família inteira.',
    cost: 7000, durationMinutes: 12, cooldownMinutes: 40,
    trafficBonus: 0.10, popularityBonus: 5,
    salesBonus: { scope: 'group', key: 'diversao', factor: 1.22 },
    objective: { metric: 'attractionVisitors', base: 100, perStore: 10, label: 'visitantes em atrações durante o festival' },
    reward: { money: 10000, xp: 65 },
    requirements: { mallLevel: 3, groups: { diversao: 1 } },
  },
  {
    id: 'evento-tecnologia', name: 'Evento de Tecnologia', icon: 'chip',
    description: 'Lançamentos, testes de realidade virtual e feira de gadgets.',
    cost: 12000, durationMinutes: 15, cooldownMinutes: 50,
    trafficBonus: 0.11, popularityBonus: 5,
    salesBonus: { scope: 'category', key: 'tecnologia', factor: 1.20 },
    objective: { metric: 'customers', base: 350, perStore: 40, label: 'clientes atendidos durante o evento' },
    reward: { money: 16000, xp: 90 },
    requirements: { mallLevel: 5, types: ['realidade-virtual', 'eletronicos'] },
  },
  {
    id: 'apresentacao-musical', name: 'Apresentação Musical', icon: 'stage',
    description: 'Show ao vivo no palco com plateia cheia e food trucks na saída.',
    cost: 14000, durationMinutes: 12, cooldownMinutes: 50,
    trafficBonus: 0.14, popularityBonus: 7,
    salesBonus: { scope: 'group', key: 'experiencias', factor: 1.25 },
    objective: { metric: 'attractionVisitors', base: 160, perStore: 14, label: 'visitantes em atrações durante o show' },
    reward: { money: 18000, xp: 95 },
    requirements: { mallLevel: 5, types: ['espaco-eventos'] },
  },
  {
    id: 'exposicao-especial', name: 'Exposição Especial', icon: 'gallery',
    description: 'Mostra temporária premiada que coloca o shopping no roteiro cultural.',
    cost: 16000, durationMinutes: 20, cooldownMinutes: 60,
    trafficBonus: 0.10, popularityBonus: 8,
    salesBonus: { scope: 'group', key: 'experiencias', factor: 1.20 },
    objective: { metric: 'customers', base: 500, perStore: 45, label: 'clientes atendidos durante a exposição' },
    reward: { money: 22000, xp: 120 },
    requirements: { mallLevel: 6, reputation: 55, groups: { experiencias: 1 } },
  },
]);

export const entertainmentEventById = (id) =>
  ENTERTAINMENT_EVENTS.find((e) => e.id === id) ?? null;
