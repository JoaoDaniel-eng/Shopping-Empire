// ─────────────────────────────────────────────────────────────────────────────
// Produtos, fornecedores e abastecimento (Etapa 20) — dados puros.
//
// Cada estabelecimento que vende mercadoria/serviço tem produtos próprios
// (marcas e nomes fictícios). O ticket médio histórico da loja é DECOMPOSTO
// na cesta de produtos: com estoque cheio e preço padrão, a cesta vale
// `avgTicket × basketFactor` e o custo de mercadoria é `costRatio` do preço
// de venda, de modo que a contribuição líquida da cesta fica em ~84% da
// receita genérica anterior (o custo novo é real, mas não estrangula o
// início). Atrações ficam fora: continuam vendendo ingresso (Etapa 14),
// sem receita duplicada de produtos.
// ─────────────────────────────────────────────────────────────────────────────

/** Parâmetros por categoria: custo, cesta, elasticidade e exposição. */
export const CATEGORY_SUPPLY = Object.freeze({
  alimentacao: Object.freeze({ costRatio: 0.40, basketFactor: 1.40, elasticity: 1.15, display: 'geladeira', service: false }),
  moda: Object.freeze({ costRatio: 0.42, basketFactor: 1.45, elasticity: 1.05, display: 'arara', service: false }),
  tecnologia: Object.freeze({ costRatio: 0.48, basketFactor: 1.62, elasticity: 0.85, display: 'vitrine', service: false }),
  beleza: Object.freeze({ costRatio: 0.36, basketFactor: 1.31, elasticity: 1.0, display: 'expositor', service: false }),
  lazer: Object.freeze({ costRatio: 0.38, basketFactor: 1.35, elasticity: 1.0, display: 'prateleira', service: false }),
  servicos: Object.freeze({ costRatio: 0.30, basketFactor: 1.20, elasticity: 0.7, display: 'balcao', service: true }),
  casa: Object.freeze({ costRatio: 0.42, basketFactor: 1.55, elasticity: 0.95, display: 'prateleira', service: false }),
  saude: Object.freeze({ costRatio: 0.38, basketFactor: 1.35, elasticity: 0.75, display: 'prateleira', service: false }),
});

/** Tipos atendidos como serviço (insumos/atendimento leve, sem prateleira). */
export const SERVICE_TYPES = new Set([
  'banco', 'assistencia', 'barbearia', 'salao', 'clinica-estetica',
  'viagens', 'lavanderia',
]);

/** Exposição visual por tipo (sobrescreve a da categoria quando faz sentido). */
export const DISPLAY_BY_TYPE = Object.freeze({
  cafeteria: 'balcao', restaurante: 'balcao', hamburgueria: 'balcao',
  sorveteria: 'freezer', roupas: 'arara', calcados: 'prateleira',
  acessorios: 'vitrine', celulares: 'vitrine', eletronicos: 'display',
  cosmeticos: 'expositor', perfumaria: 'vitrine', petshop: 'prateleira',
  pizzaria: 'balcao', joalheria: 'vitrine', bolsas: 'prateleira',
  esportivos: 'arara', computadores: 'display', videogames: 'display',
  farmacia: 'prateleira', 'casa-decor': 'expositor',
  supermercado: 'prateleira', departamentos: 'arara',
  'grande-tecnologia': 'display', 'centro-moda': 'manequim',
});

/**
 * Nomes dos produtos por tipo de loja. Os 3 primeiros nascem desbloqueados;
 * o 4º é premium (loja nível 3). Âncoras têm 6 (5 + premium).
 * Formato: [nome, espaço ocupado por unidade].
 */
export const PRODUCT_NAMES = Object.freeze({
  cafeteria: [['Café espresso Aurora', 0.4], ['Cappuccino da casa', 0.5], ['Croissant amanteigado', 0.6], ['Blend premium Serra Alta', 0.5]],
  restaurante: [['Prato do dia Sabor & Brasa', 0.8], ['Grelhado na brasa', 1], ['Salada da horta', 0.7], ['Menu degustação do chef', 1.2]],
  hamburgueria: [['Burger da Praça clássico', 0.7], ['Batata rústica', 0.5], ['Milk-shake de morango', 0.5], ['Burger duplo defumado', 0.9]],
  sorveteria: [['Casquinha Gelato do Sol', 0.4], ['Pote artesanal 500ml', 0.8], ['Sundae colorido', 0.6], ['Gelato premium pistache', 0.7]],
  roupas: [['Camiseta Vitrine Viva', 0.8], ['Calça jeans confort', 1.1], ['Vestido estação', 1], ['Coleção premium alfaiataria', 1.3]],
  calcados: [['Tênis Passo Certo runner', 1.2], ['Sandália verão', 0.9], ['Sapato social couro', 1.1], ['Tênis edição limitada', 1.3]],
  acessorios: [['Brinco Brilho & Cia', 0.3], ['Relógio urbano', 0.4], ['Óculos de sol praia', 0.4], ['Colar premium dourado', 0.3]],
  celulares: [['Capa protetora Fone Fácil', 0.3], ['Película de vidro', 0.2], ['Fone sem fio Lite', 0.5], ['Smartphone Aurora X2', 0.8]],
  eletronicos: [['Caixa de som TechPoint', 1], ['Smart TV 43 polegadas', 2.6], ['Console portátil PlayGo', 1.2], ['Home theater premium', 3]],
  cosmeticos: [['Batom Beleza Pura', 0.25], ['Kit skincare diário', 0.5], ['Base cobertura leve', 0.3], ['Sérum premium renovador', 0.35]],
  perfumaria: [['Colônia Essência Flor', 0.4], ['Perfume floral 50ml', 0.45], ['Kit miniaturas', 0.6], ['Perfume importado Noite', 0.5]],
  banco: [['Conta corrente Aurora', 0.3], ['Cartão Aurora Gold', 0.2], ['Crédito pessoal rápido', 0.4], ['Seguro proteção total', 0.4]],
  petshop: [['Ração Pet Feliz 3kg', 1.6], ['Brinquedo mordedor', 0.5], ['Banho e tosa completo', 0.6], ['Kit premium filhote', 1.2]],
  pizzaria: [['Pizza margherita Forno da Praça', 1], ['Pizza calabresa artesanal', 1.1], ['Esfiha da casa', 0.5], ['Pizza premium trufada', 1.2]],
  joalheria: [['Anel Lume prata', 0.2], ['Pulseira artesanal', 0.25], ['Brinco ponto de luz', 0.2], ['Colar premium safira', 0.3]],
  bolsas: [['Bolsa Trama & Couro média', 1], ['Carteira de couro', 0.4], ['Mochila urbana', 1.2], ['Bolsa premium tramada à mão', 1.1]],
  esportivos: [['Camiseta Ritmo Livre dry', 0.7], ['Tênis de corrida Pro', 1.2], ['Bicicleta urbana aro 29', 3.2], ['Kit premium treino completo', 1.6]],
  computadores: [['Mouse gamer Núcleo PC', 0.4], ['Teclado mecânico RGB', 0.9], ['Monitor 24 polegadas', 1.8], ['PC gamer montado Ultra', 3.4]],
  videogames: [['Jogo Pixel Play aventura', 0.35], ['Controle sem fio Pro', 0.5], ['Headset gamer neon', 0.8], ['Console Pixel Play 5', 1.6]],
  assistencia: [['Troca de tela ResolveTech', 0.4], ['Troca de bateria', 0.35], ['Limpeza e revisão completa', 0.3], ['Reparo premium placa-mãe', 0.5]],
  barbearia: [['Corte clássico Barba & Navalha', 0.3], ['Barba desenhada', 0.3], ['Kit pomada e óleo', 0.4], ['Ritual premium navalha quente', 0.4]],
  salao: [['Escova Studio Véu', 0.35], ['Coloração completa', 0.5], ['Manicure e pedicure', 0.3], ['Tratamento premium reconstrução', 0.5]],
  'clinica-estetica': [['Limpeza de pele Serena', 0.4], ['Massagem relaxante', 0.4], ['Peeling suave', 0.45], ['Protocolo premium rejuvenescimento', 0.6]],
  viagens: [['Pacote praia Rota Livre', 0.4], ['Passagem aérea nacional', 0.35], ['Seguro viagem completo', 0.3], ['Roteiro premium internacional', 0.5]],
  lavanderia: [['Lavagem expressa Bolha Azul', 0.5], ['Passadoria completa', 0.45], ['Lavagem edredom', 0.8], ['Kit premium roupas delicadas', 0.6]],
  farmacia: [['Vitamina diária Vida Clara', 0.35], ['Protetor solar FPS 50', 0.4], ['Kit primeiros cuidados', 0.6], ['Dermocosmético premium', 0.45]],
  'casa-decor': [['Luminária Casa Aconchego', 1.1], ['Almofada decorativa', 0.8], ['Jogo de cama algodão', 1.3], ['Poltrona premium leitura', 3]],
  supermercado: [['Cesta hortifruti Vale Verde', 1.2], ['Arroz e feijão da casa', 1.6], ['Carnes selecionadas', 1.1], ['Padaria artesanal do dia', 0.9], ['Bebidas geladas', 1], ['Linha premium importados', 1.2]],
  departamentos: [['Moda feminina Vitrine Central', 0.9], ['Moda masculina essencial', 0.9], ['Cama, mesa e banho', 1.4], ['Eletroportáteis da casa', 1.8], ['Brinquedos e games', 1], ['Coleção premium assinada', 1.1]],
  'grande-tecnologia': [['Smartphone MegaTech Pro', 0.8], ['Notebook ultrafino 14', 1.6], ['TV 65 polegadas 4K', 3.4], ['Geladeira frost free', 4], ['Console e jogos bundle', 1.8], ['Linha premium casa inteligente', 1.4]],
  'centro-moda': [['Vestido Alameda Moda', 1], ['Terno slim completo', 1.4], ['Calçados da passarela', 1.1], ['Acessórios da estação', 0.5], ['Moda praia completa', 0.8], ['Alta-costura premium', 1.5]],
});

/** Mix da cesta: participação na receita e preço relativo ao ticket. */
const MIX_4 = Object.freeze([
  Object.freeze({ share: 0.40, priceFactor: 0.55 }),
  Object.freeze({ share: 0.30, priceFactor: 1.00 }),
  Object.freeze({ share: 0.20, priceFactor: 1.70 }),
  Object.freeze({ share: 0.10, priceFactor: 2.60 }),
]);
const MIX_6 = Object.freeze([
  Object.freeze({ share: 0.28, priceFactor: 0.50 }),
  Object.freeze({ share: 0.24, priceFactor: 0.85 }),
  Object.freeze({ share: 0.18, priceFactor: 1.25 }),
  Object.freeze({ share: 0.14, priceFactor: 1.70 }),
  Object.freeze({ share: 0.10, priceFactor: 2.20 }),
  Object.freeze({ share: 0.06, priceFactor: 3.00 }),
]);

const slug = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Produtos de um tipo de loja (derivados do ticket/categoria da definição).
 * `defaultPrice` decompõe o ticket: Σ unidadesPorCliente × preço padrão =
 * avgTicket × basketFactor, com unidadesPorCliente = share/priceFactor ×
 * basketFactor.
 */
export function productsForType(def) {
  const names = PRODUCT_NAMES[def.id];
  if (!names) return [];
  const supply = CATEGORY_SUPPLY[def.category];
  const mix = names.length > 4 ? MIX_6 : MIX_4;
  return names.map(([name, space], index) => {
    const premium = index === names.length - 1;
    const defaultPrice = Math.round(def.avgTicket * mix[index].priceFactor * 100) / 100;
    return Object.freeze({
      id: `${def.id}:${slug(name)}`,
      name,
      storeTypeId: def.id,
      category: def.category,
      service: SERVICE_TYPES.has(def.id),
      display: DISPLAY_BY_TYPE[def.id] ?? supply.display,
      space,
      share: mix[index].share,
      priceFactor: mix[index].priceFactor,
      defaultPrice,
      unitsPerCustomer: (mix[index].share / mix[index].priceFactor) * supply.basketFactor,
      costRatio: supply.costRatio,
      baseUnitCost: Math.round(defaultPrice * supply.costRatio * 100) / 100,
      premium,
      unlockStoreLevel: premium ? 3 : 1,
      // Velocidade de venda de referência (unidades/cliente): giro relativo.
      velocity: Math.round(((mix[index].share / mix[index].priceFactor)) * 100) / 100,
    });
  });
}

/**
 * Fornecedores fictícios. `priceFactor` multiplica o custo-base do produto;
 * `leadMinutes` é o prazo em minutos de jogo; `capacityPerOrder` limita as
 * unidades por pedido; `reliability` (0–1) reduz o atraso aleatório
 * determinístico da entrega. Desbloqueio progressivo por nível/lojas/reputação.
 */
export const SUPPLIERS = Object.freeze([
  Object.freeze({
    id: 'distribuidora-praca', name: 'Distribuidora da Praça', icon: '📦',
    categories: ['alimentacao', 'moda', 'beleza', 'casa', 'saude', 'servicos', 'tecnologia', 'lazer'],
    priceFactor: 1.0, leadMinutes: 6, capacityPerOrder: 600, reliability: 0.9,
    unlock: Object.freeze({ mallLevel: 1 }),
    blurb: 'Fornecedor geral do bairro: preço justo e entrega rápida para começar.',
  }),
  Object.freeze({
    id: 'sabor-atacado', name: 'Sabor & Cia Atacado', icon: '🥐',
    categories: ['alimentacao', 'casa'],
    priceFactor: 0.92, leadMinutes: 8, capacityPerOrder: 900, reliability: 0.92,
    unlock: Object.freeze({ stores: 3 }),
    blurb: 'Especialista em alimentos e mercado: custo menor para praça de alimentação.',
  }),
  Object.freeze({
    id: 'moda-express', name: 'Moda Express Distribuidora', icon: '👗',
    categories: ['moda', 'beleza'],
    priceFactor: 0.93, leadMinutes: 7, capacityPerOrder: 700, reliability: 0.9,
    unlock: Object.freeze({ stores: 4 }),
    blurb: 'Coleções e cosméticos com giro rápido para vitrines sempre novas.',
  }),
  Object.freeze({
    id: 'tech-supply', name: 'TechSupply Nacional', icon: '🔌',
    categories: ['tecnologia', 'servicos'],
    priceFactor: 0.94, leadMinutes: 10, capacityPerOrder: 500, reliability: 0.94,
    unlock: Object.freeze({ mallLevel: 3 }),
    blurb: 'Eletrônicos e peças com garantia estendida e preço de atacado.',
  }),
  Object.freeze({
    id: 'vida-distribuidora', name: 'Vida Clara Distribuidora', icon: '💊',
    categories: ['saude', 'beleza', 'servicos'],
    priceFactor: 0.91, leadMinutes: 9, capacityPerOrder: 650, reliability: 0.96,
    unlock: Object.freeze({ mallLevel: 4, reputation: 40 }),
    blurb: 'Saúde e bem-estar com a entrega mais confiável do mercado.',
  }),
  Object.freeze({
    id: 'vale-logistica', name: 'Vale Logística Integrada', icon: '🚚',
    categories: ['alimentacao', 'moda', 'tecnologia', 'beleza', 'casa', 'saude', 'servicos', 'lazer'],
    priceFactor: 0.88, leadMinutes: 14, capacityPerOrder: 2000, reliability: 0.93,
    unlock: Object.freeze({ mallLevel: 5, stores: 10 }),
    blurb: 'Operação grande: desconto forte em volume, prazo um pouco maior.',
  }),
  Object.freeze({
    id: 'premium-imports', name: 'Aurora Premium Imports', icon: '✨',
    categories: ['moda', 'tecnologia', 'beleza', 'casa'],
    priceFactor: 0.85, leadMinutes: 18, capacityPerOrder: 1200, reliability: 0.95,
    unlock: Object.freeze({ mallLevel: 7, reputation: 55 }),
    blurb: 'Linhas premium e importados com o melhor custo para marcas fortes.',
  }),
  Object.freeze({
    id: 'central-rapida', name: 'Central Rápida 24h', icon: '⚡',
    categories: ['alimentacao', 'moda', 'tecnologia', 'beleza', 'casa', 'saude', 'servicos', 'lazer'],
    priceFactor: 1.12, leadMinutes: 2, capacityPerOrder: 400, reliability: 0.98,
    unlock: Object.freeze({ mallLevel: 6 }),
    blurb: 'Emergência de prateleira vazia: entrega quase imediata, preço premium.',
  }),
]);

export const supplierById = (id) => SUPPLIERS.find((s) => s.id === id) ?? null;

/** Melhorias de armazenamento/exposição por loja (progressão gradual). */
export const STORAGE_UPGRADES = Object.freeze({
  maxLevel: 5,
  capacityPerLevel: 0.35, // +35% de capacidade por nível
  costFactor: Object.freeze([0.18, 0.3, 0.45, 0.65, 0.9]), // × custo da loja
});
export const DISPLAY_UPGRADES = Object.freeze({
  maxLevel: 3,
  salesPerLevel: 0.02, // +2% de demanda por nível (teto +6%)
  costFactor: Object.freeze([0.12, 0.22, 0.35]),
});

/** Limites e padrões da reposição automática e dos preços. */
export const INVENTORY_CONFIG = Object.freeze({
  capacityPerCapacityPoint: 14, // espaço de estoque por ponto de capacidade
  levelCapacityBonus: 0.08, // +8% de capacidade por nível da loja acima de 1
  initialFillRatio: 0.75,
  defaultAuto: Object.freeze({
    enabled: true, minRatio: 0.30, targetRatio: 0.75, maxRatio: 0.95,
  }),
  lowRatio: 0.25, // abaixo disto (do alvo) = estoque baixo
  priceMinFactor: 0.4, // preço entre 40% e 300% do padrão
  priceMaxFactor: 3,
  promoDiscounts: Object.freeze([0.1, 0.2, 0.3]),
  promoDurationMinutes: 30,
  autoCooldownMinutes: 1,
  maxOrdersKept: 60,
  maxHistoryPerStore: 40,
  stockoutSatisfactionPenalty: 12, // pontos, proporcional à cesta esgotada
});
