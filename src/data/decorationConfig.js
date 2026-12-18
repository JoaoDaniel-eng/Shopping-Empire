// ─────────────────────────────────────────────────────────────────────────────
// Decoração e personalização (Etapa 11) — parâmetros centralizados.
//
// Catálogo de objetos que o jogador compra com o dinheiro principal do jogo
// (sem segunda moeda) e posiciona livremente nas áreas desbloqueadas.
// Cada item tem modelo 3D próprio (src/scene/decorationModels.js), pegada
// (footprint, em unidades de mundo), valor de beleza e requisito de
// desbloqueio. Os efeitos reais (beleza → satisfação/reputação/popularidade
// e atratividade do setor) são calculados em src/systems/decoration.js com
// retorno decrescente e tetos anti-abuso: repetir o objeto mais barato rende
// cada vez menos e nunca passa dos limites abaixo.
// ─────────────────────────────────────────────────────────────────────────────

/** Categorias do catálogo de decoração (abas da interface). */
export const DECORATION_CATEGORIES = Object.freeze([
  { id: 'plantas', label: 'Árvores e plantas' },
  { id: 'jardins', label: 'Jardins e canteiros' },
  { id: 'bancos', label: 'Bancos e descanso' },
  { id: 'iluminacao', label: 'Iluminação' },
  { id: 'fontes', label: 'Fontes e água' },
  { id: 'lixeiras', label: 'Lixeiras' },
  { id: 'placas', label: 'Placas e sinalização' },
  { id: 'esculturas', label: 'Esculturas e monumentos' },
  { id: 'tematicas', label: 'Temáticas' },
  { id: 'paisagismo', label: 'Paisagismo' },
]);

export const decorationCategoryLabel = (categoryId) =>
  DECORATION_CATEGORIES.find((c) => c.id === categoryId)?.label ?? categoryId;

/**
 * Requisitos de desbloqueio:
 *   { type: 'start' }                                  → desde o início
 *   { type: 'mallLevel', level: N }                    → nível do shopping
 *   { type: 'reputation', categoryIndex: N, label }    → categoria de
 *     reputação já alcançada (nunca retirada, Prompt 09)
 *   { type: 'achievement', id, label }                 → conquista resgatada
 */
export const DECORATION_CATALOG = Object.freeze([
  // ── Árvores e plantas ────────────────────────────────────────────────────
  {
    id: 'arvore-sombra', name: 'Árvore de sombra', category: 'plantas',
    description: 'Copa cheia e tronco retorcido para sombrear bancos e caminhos.',
    price: 450, beauty: 6, footprint: { w: 2, d: 2 }, unlock: { type: 'start' },
  },
  {
    id: 'arvore-florida', name: 'Árvore florida', category: 'plantas',
    description: 'Copa rosada de flores que vira ponto de foto na primavera.',
    price: 900, beauty: 8, footprint: { w: 2, d: 2 },
    unlock: { type: 'mallLevel', level: 2 },
  },
  {
    id: 'palmeira-imperial', name: 'Palmeira imperial', category: 'plantas',
    description: 'Tronco alto e leque de folhas: ar de resort no passeio.',
    price: 1800, beauty: 10, footprint: { w: 2, d: 2 },
    unlock: { type: 'mallLevel', level: 4 },
  },
  // ── Jardins e canteiros ──────────────────────────────────────────────────
  {
    id: 'canteiro-flores', name: 'Canteiro de flores', category: 'jardins',
    description: 'Borda de pedra, terra fofa e flores coloridas o ano todo.',
    price: 350, beauty: 6, footprint: { w: 3, d: 2 }, unlock: { type: 'start' },
  },
  {
    id: 'jardim-borboletas', name: 'Jardim das borboletas', category: 'jardins',
    description: 'Canteiro amplo com arbustos floridos, pedras e borboletas decorativas.',
    price: 1600, beauty: 13, footprint: { w: 4, d: 3 },
    unlock: { type: 'mallLevel', level: 3 },
  },
  // ── Bancos e áreas de descanso ───────────────────────────────────────────
  {
    id: 'banco-madeira', name: 'Banco de madeira', category: 'bancos',
    description: 'Ripas de madeira com encosto e braços de ferro. Visitantes sentam aqui.',
    price: 400, beauty: 5, footprint: { w: 2.2, d: 1.2 }, unlock: { type: 'start' },
    seats: 2,
  },
  {
    id: 'banco-curvo', name: 'Banco curvo de praça', category: 'bancos',
    description: 'Assento curvo ao redor de um vaso florido, para conversar em roda.',
    price: 1100, beauty: 9, footprint: { w: 3.4, d: 2 },
    unlock: { type: 'mallLevel', level: 2 }, seats: 3,
  },
  {
    id: 'banco-balanco', name: 'Banco balanço', category: 'bancos',
    description: 'Balanço de madeira sob um pórtico com trepadeira. Descanso com vista.',
    price: 2200, beauty: 12, footprint: { w: 3, d: 1.6 },
    unlock: { type: 'mallLevel', level: 4 }, seats: 2,
  },
  // ── Iluminação ───────────────────────────────────────────────────────────
  {
    id: 'poste-luminaria', name: 'Poste luminária', category: 'iluminacao',
    description: 'Globo aceso sobre poste verde-escuro, no padrão das pracinhas.',
    price: 500, beauty: 5, footprint: { w: 1, d: 1 }, unlock: { type: 'start' },
  },
  {
    id: 'luminaria-dupla', name: 'Luminária dupla', category: 'iluminacao',
    description: 'Dois globos em braços curvos e base com floreira.',
    price: 1300, beauty: 9, footprint: { w: 1.4, d: 1.4 },
    unlock: { type: 'mallLevel', level: 3 },
  },
  // ── Fontes e elementos aquáticos ─────────────────────────────────────────
  {
    id: 'fonte-pequena', name: 'Fonte dos desejos', category: 'fontes',
    description: 'Bacia de pedra com jatos suaves e moedas brilhando no fundo.',
    price: 2800, beauty: 15, footprint: { w: 3.4, d: 3.4 },
    unlock: { type: 'mallLevel', level: 3 },
  },
  {
    id: 'espelho-dagua', name: 'Espelho d’água', category: 'fontes',
    description: 'Lâmina d’água com pedras, vitórias-régias e queda suave.',
    price: 4500, beauty: 18, footprint: { w: 4.4, d: 3.2 },
    unlock: { type: 'mallLevel', level: 5 },
  },
  // ── Lixeiras ─────────────────────────────────────────────────────────────
  {
    id: 'lixeira-parque', name: 'Lixeira do parque', category: 'lixeiras',
    description: 'Cesto de ripas com tampa: praça limpa também é beleza.',
    price: 180, beauty: 2, footprint: { w: 1, d: 1 }, unlock: { type: 'start' },
  },
  {
    id: 'lixeira-reciclagem', name: 'Estação de reciclagem', category: 'lixeiras',
    description: 'Três coletores coloridos com placa — organização que se vê.',
    price: 520, beauty: 5, footprint: { w: 2, d: 1 },
    unlock: { type: 'mallLevel', level: 2 },
  },
  // ── Placas e sinalização ─────────────────────────────────────────────────
  {
    id: 'placa-boas-vindas', name: 'Placa de boas-vindas', category: 'placas',
    description: 'Placa de madeira com floreiras recebendo quem chega.',
    price: 650, beauty: 6, footprint: { w: 2.8, d: 1.2 }, unlock: { type: 'start' },
  },
  {
    id: 'totem-direcional', name: 'Totem direcional', category: 'placas',
    description: 'Setas coloridas apontando as alas do shopping.',
    price: 1200, beauty: 8, footprint: { w: 1.4, d: 1.4 },
    unlock: { type: 'mallLevel', level: 3 },
  },
  // ── Esculturas e monumentos ──────────────────────────────────────────────
  {
    id: 'escultura-esfera', name: 'Escultura Esfera', category: 'esculturas',
    description: 'Esfera vazada de metal sobre pedestal de pedra polida.',
    price: 5200, beauty: 17, footprint: { w: 2.4, d: 2.4 },
    unlock: { type: 'mallLevel', level: 6 },
  },
  {
    id: 'escultura-estrela', name: 'Escultura Estrela', category: 'esculturas',
    description: 'Estrela dourada girando sobre pedestal — prêmio de shopping prestigiado.',
    price: 8000, beauty: 22, footprint: { w: 2.8, d: 2.8 },
    unlock: { type: 'reputation', categoryIndex: 4, label: 'Prestigiado' },
  },
  {
    id: 'monumento-imperial', name: 'Monumento Imperial', category: 'esculturas',
    description: 'Obelisco com estrela e fonte na base: o marco de uma referência comercial.',
    price: 18000, beauty: 30, footprint: { w: 4.4, d: 4.4 },
    unlock: { type: 'reputation', categoryIndex: 5, label: 'Referência comercial' },
  },
  // ── Decorações temáticas ─────────────────────────────────────────────────
  {
    id: 'bandeirolas-festa', name: 'Mastros de bandeirolas', category: 'tematicas',
    description: 'Quatro mastros com bandeirolas coloridas cruzando o passeio.',
    price: 1700, beauty: 11, footprint: { w: 4, d: 4 },
    unlock: { type: 'mallLevel', level: 4 },
  },
  {
    id: 'arco-floral', name: 'Arco floral', category: 'tematicas',
    description: 'Arco coberto de flores e luzinhas — liberado ao deixar o shopping bonito de verdade.',
    price: 3400, beauty: 16, footprint: { w: 4.4, d: 1.6 },
    unlock: { type: 'achievement', id: 'beleza-50', label: 'conquista Beleza 50' },
  },
  // ── Paisagismo ───────────────────────────────────────────────────────────
  {
    id: 'pedra-jardim', name: 'Pedras do jardim', category: 'paisagismo',
    description: 'Conjunto de pedras arredondadas com tufos de grama e flores.',
    price: 700, beauty: 6, footprint: { w: 2.4, d: 1.8 }, unlock: { type: 'start' },
  },
  {
    id: 'pergolado-videira', name: 'Pergolado com videira', category: 'paisagismo',
    description: 'Estrutura de madeira com trepadeira, bancos e sombra fresca.',
    price: 3600, beauty: 17, footprint: { w: 4.4, d: 3.4 },
    unlock: { type: 'mallLevel', level: 4 }, seats: 4,
  },
]);

export const decorationDefById = (id) =>
  DECORATION_CATALOG.find((d) => d.id === id) ?? null;

/** Parâmetros do sistema de beleza/efeitos/posicionamento. */
export const DECORATION_CONFIG = Object.freeze({
  // Limite total de decorações colocadas (desempenho + anti-abuso).
  maxPlaced: 80,
  // Grade fina de encaixe do posicionamento (unidades de mundo).
  gridStep: 0.5,
  // Rotação em passos de 45°.
  rotationStepDeg: 45,
  // Reembolso ao vender uma decoração colocada.
  sellRefundRatio: 0.5,

  beauty: Object.freeze({
    // Paisagismo que o shopping já tem (praça, fonte, árvores): a beleza
    // nasce aqui e as decorações do jogador sobem a partir dela.
    baseLandscaping: 15,
    // Quantidade: pontos efetivos com retorno decrescente por tipo repetido
    // (o k-ésimo objeto do mesmo tipo vale beauty × repeatDecay^k).
    quantityMax: 30,
    quantityScale: 190,
    repeatDecay: 0.7,
    // Variedade de categorias presentes (das 10).
    varietyMax: 18,
    varietyExponent: 1.05,
    // Distribuição: áreas (praça/setores/parque) com decoração.
    distributionMax: 14,
    distributionAreasForMax: 6,
    // Jardins/verde e iluminação presentes.
    gardenLightMax: 12,
    gardenMax: 7,
    gardenPointsForMax: 42,
    lightMax: 5,
    lightPointsForMax: 26,
    // Equilíbrio comércio × convivência (decorações por loja + concentração).
    balanceMax: 11,
    balanceDecorPerStore: 2,
    balanceConcentrationPenalty: 0.35,
  }),

  effects: Object.freeze({
    // Bônus calculados sobre a beleza ACIMA do paisagismo base, com teto:
    // satisfação dos visitantes (pontos), popularidade (pontos) — a
    // reputação sobe pela satisfação (fator existente, sem dupla contagem).
    satisfactionBonusMax: 6,
    popularityBonusMax: 6,
    // Atratividade do setor decorado: bônus de vendas das lojas da área,
    // proporcional aos pontos efetivos de decoração nela, com teto.
    sectorSalesBonusPerPoint: 0.0008, // fração (0,08% por ponto)
    sectorSalesBonusMax: 0.05, // +5% de vendas no máximo
    sectorSatisfactionPerPoint: 0.04,
    sectorSatisfactionMax: 2,
  }),
});
