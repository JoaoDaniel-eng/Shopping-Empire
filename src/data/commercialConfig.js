// ─────────────────────────────────────────────────────────────────────────────
// Expansão comercial, marcas e contratos (Etapa 18) — dados puros.
//
// Cada estabelecimento do catálogo (lojas, atrações e âncoras) tem uma MARCA
// fictícia própria: nome exclusivo, logotipo (monograma + forma desenhados na
// fachada e no catálogo), cores de identidade, prestígio (0–100, em 6 faixas)
// e potencial comercial (0–100). Nenhuma marca real é usada.
//
// PORTE (pequeno/médio/grande/âncora): o custo, a capacidade, a equipe base e
// a receita potencial já vivem nos campos da definição no catálogo; o porte
// soma vagas de equipe, escala visual no lote, fator de custo das melhorias
// e a exigência de espaço (grande/âncora só em setor desbloqueado ou andar
// superior — o modelo maior ocupa o lote inteiro, sem roubar lote vizinho).
//
// PRESTÍGIO atrai: marcas reconhecidas+ exigem contrato comercial simples
// (3 opções legíveis, duração longa, renovação com condições melhores quando
// o shopping evolui; vencido volta à condição base sem fechar a loja).
// Todos os parâmetros ajustáveis da etapa moram aqui.
// ─────────────────────────────────────────────────────────────────────────────

/** Faixas de prestígio da marca (índice 0–5). */
export const PRESTIGE_TIERS = Object.freeze([
  Object.freeze({ id: 'desconhecida', label: 'Desconhecida', min: 0 }),
  Object.freeze({ id: 'local', label: 'Local', min: 20 }),
  Object.freeze({ id: 'regional', label: 'Regional', min: 40 }),
  Object.freeze({ id: 'reconhecida', label: 'Reconhecida', min: 60 }),
  Object.freeze({ id: 'prestigio', label: 'Prestígio', min: 76 }),
  Object.freeze({ id: 'referencia', label: 'Referência', min: 90 }),
]);

export function prestigeTierOf(score) {
  const value = Math.min(100, Math.max(0, Number(score) || 0));
  let index = 0;
  PRESTIGE_TIERS.forEach((tier, i) => { if (value >= tier.min) index = i; });
  return { ...PRESTIGE_TIERS[index], index };
}

/** Portes: vagas extras, escala visual, custo de melhoria e espaço exigido. */
export const STORE_SIZES = Object.freeze({
  pequeno: Object.freeze({
    id: 'pequeno', label: 'Pequeno', slotBonus: 0, upgradeCostFactor: 0.9,
    visualScale: Object.freeze({ x: 0.88, y: 0.94, z: 0.92 }),
    needsSpace: false,
    blurb: 'Loja compacta: cabe em qualquer lote, custo e equipe enxutos.',
  }),
  medio: Object.freeze({
    id: 'medio', label: 'Médio', slotBonus: 1, upgradeCostFactor: 1,
    visualScale: Object.freeze({ x: 1, y: 1, z: 1 }),
    needsSpace: false,
    blurb: 'Porte padrão do shopping: equilíbrio de custo, equipe e receita.',
  }),
  grande: Object.freeze({
    id: 'grande', label: 'Grande', slotBonus: 3, upgradeCostFactor: 1.15,
    visualScale: Object.freeze({ x: 1.13, y: 1.1, z: 1.06 }),
    needsSpace: true,
    blurb: 'Loja grande: modelo maior no lote, mais equipe e capacidade. Exige lote de setor desbloqueado ou andar superior.',
  }),
  ancora: Object.freeze({
    id: 'ancora', label: 'Âncora', slotBonus: 6, upgradeCostFactor: 1.3,
    visualScale: Object.freeze({ x: 1.2, y: 1.18, z: 1.1 }),
    needsSpace: true,
    blurb: 'Loja âncora: destino do complexo, atrai visitantes para todo o shopping. Exige lote de setor desbloqueado ou andar superior.',
  }),
});

export const sizeOf = (sizeId) => STORE_SIZES[sizeId] ?? STORE_SIZES.medio;

/** Tetos e forças dos efeitos comerciais (anti-inflação, sem dupla contagem). */
export const COMMERCIAL_EFFECTS = Object.freeze({
  // Prestígio por loja (faixas acima de "local"): peso no fluxo, vendas e
  // satisfação da própria loja — tudo com teto.
  prestigeWeightPerTier: 0.025, // +2,5% de peso na divisão do fluxo/faixa
  prestigeWeightCap: 0.10,
  prestigeSalesPerTier: 0.015, // +1,5% de vendas/faixa
  prestigeSalesCap: 0.06,
  prestigeSatisfactionPerTier: 0.8, // pontos de satisfação/faixa
  prestigeSatisfactionCap: 3.2,
  // Prestígio médio das marcas abertas → popularidade (teto próprio).
  prestigePopularityCap: 5,
  // Âncoras: fluxo extra e popularidade, com teto (não multiplicam sem fim).
  anchorTrafficPerAnchor: 0.03, // +3% de demanda por âncora…
  anchorTrafficCap: 0.10, // …até +10%
  anchorPopularityPerAnchor: 1.6,
  anchorPopularityCap: 6,
  anchorLimit: 4, // no máximo 4 âncoras no complexo (escolha estratégica)
  // Setores comerciais por categoria: concentração coerente no mesmo
  // setor/andar rende bônus pequeno com teto, somando ao bônus territorial
  // existente (que continua sendo o principal) sem duplicá-lo.
  clusterMinStores: 2, // a partir de 2 lojas da categoria juntas
  clusterSalesPerExtra: 0.02, // +2% de vendas por loja extra da categoria…
  clusterSalesCap: 0.06, // …até +6%
  clusterSatisfactionPerExtra: 0.7,
  clusterSatisfactionCap: 2.1,
  // Contrato: exigido a partir da faixa "reconhecida" (índice 3) ou âncora.
  contractRequiredTier: 3,
  contractDurationMinutes: 240, // 4h de jogo por contrato (longo, sem burocracia)
});

/**
 * Opções de contrato comercial. Efeitos sobre a loja contratada enquanto o
 * contrato vale (escalados pela faixa de prestígio: reconhecida ×1,
 * prestígio ×1,25, referência ×1,5 — só a parte do bônus escala).
 * - rentFactor: multiplicador do aluguel que a marca paga ao shopping.
 * - salesFactor: multiplicador das vendas creditadas (participação/parceria).
 * - attractivenessFactor/satisfactionPoints: benefício comercial da marca.
 * - installationFactor: taxa de instalação única (fração do custo da loja).
 */
export const CONTRACT_OPTIONS = Object.freeze([
  Object.freeze({
    id: 'aluguel-garantido', name: 'Aluguel garantido',
    description: 'A marca paga aluguel bem maior e previsível; sem participação nas vendas.',
    rentFactor: 1.35, salesFactor: 1, attractivenessFactor: 1,
    satisfactionPoints: 0, installationFactor: 0.04,
  }),
  Object.freeze({
    id: 'participacao-vendas', name: 'Participação nas vendas',
    description: 'Aluguel menor, mas o shopping participa do faturamento da marca: vendas valem mais.',
    rentFactor: 0.9, salesFactor: 1.09, attractivenessFactor: 1.03,
    satisfactionPoints: 1, installationFactor: 0.02,
  }),
  Object.freeze({
    id: 'parceria-comercial', name: 'Parceria comercial',
    description: 'Instalação mais cara em troca de vitrine, divulgação da marca e benefício comercial forte.',
    rentFactor: 1.15, salesFactor: 1.04, attractivenessFactor: 1.1,
    satisfactionPoints: 3, installationFactor: 0.08,
  }),
]);

export const contractOptionById = (id) =>
  CONTRACT_OPTIONS.find((o) => o.id === id) ?? null;

/** Escala dos bônus do contrato pela faixa de prestígio da marca. */
export const contractTierScale = (tierIndex) =>
  (tierIndex >= 5 ? 1.5 : tierIndex >= 4 ? 1.25 : 1);

// ─────────────────────────────────────────────────────────────────────────────
// Marcas por tipo de estabelecimento: nome, logotipo (monograma + forma),
// cores, prestígio, potencial, porte e slogan. Atrações mantêm o nome como
// marca. `anchor: true` marca as lojas âncora (Cineplex Horizonte é a âncora
// de cinema — evolução natural do Cinema Luz, sem duplicar).
// ─────────────────────────────────────────────────────────────────────────────
const brand = (name, logo, shape, primary, secondary, prestige, potential, size, slogan, anchor = false) =>
  Object.freeze({
    name, logo, shape, primary, secondary, prestige, potential, size, slogan, anchor,
  });

export const BRANDS = Object.freeze({
  // Existentes (Prompts 02–07) — identidade preservada, porte coerente.
  cafeteria: brand('Café Aurora', 'CA', 'sol', '#d96c4f', '#f2b544', 34, 62, 'medio', 'O café da praça principal'),
  restaurante: brand('Sabor & Brasa', 'SB', 'chama', '#b9502f', '#f2a03d', 48, 74, 'medio', 'Brasa de família, todo dia'),
  hamburgueria: brand('Burger da Praça', 'BP', 'circulo', '#e2603f', '#f7c948', 38, 70, 'medio', 'O letreiro mais fotografado'),
  sorveteria: brand('Gelato do Sol', 'GS', 'sol', '#e98aa8', '#f7c948', 30, 58, 'pequeno', 'Casquinha crocante, sabor de verão'),
  roupas: brand('Vitrine Viva', 'VV', 'losango', '#7a5fb0', '#e98aa8', 52, 78, 'medio', 'Moda para toda a família'),
  calcados: brand('Passo Certo', 'PC', 'arco', '#e07b39', '#3a9ad9', 36, 64, 'medio', 'O passo certo para você'),
  acessorios: brand('Brilho & Cia', 'BC', 'losango', '#1f5c5a', '#54d8c9', 64, 80, 'pequeno', 'Brilho que se vê de longe'),
  celulares: brand('Fone Fácil', 'FF', 'escudo', '#3a9ad9', '#54e0f0', 50, 76, 'pequeno', 'Tecnologia sem complicação'),
  eletronicos: brand('TechPoint', 'TP', 'hexagono', '#2fb7c9', '#123a5c', 68, 86, 'medio', 'O ponto da tecnologia'),
  cosmeticos: brand('Beleza Pura', 'BPU', 'folha', '#d96c9e', '#f6bcc9', 38, 66, 'pequeno', 'Cuidado puro, todo dia'),
  perfumaria: brand('Essência Flor', 'EF', 'folha', '#b76a8a', '#f2b544', 56, 74, 'pequeno', 'Fragrâncias que marcam presença'),
  cinema: brand('Cinema Luz', 'CL', 'estrela', '#33265c', '#f2b544', 66, 84, 'grande', 'A magia da tela grande'),
  fliperama: brand('Fliperama Neon', 'FN', 'circulo', '#ff5d8f', '#54e0f0', 46, 72, 'medio', 'Diversão neon para a família'),
  banco: brand('Banco Aurora', 'BA', 'escudo', '#8a6d1f', '#f2b544', 62, 78, 'medio', 'Confiança desde a praça'),
  petshop: brand('Pet Feliz', 'PF', 'circulo', '#e8873a', '#6fba57', 48, 72, 'medio', 'Seu pet, nossa alegria'),
  // Atrações (Etapa 14) — nome mantido como marca.
  'parque-infantil': brand('Parque Arco-Íris', 'PA', 'arco', '#6fba57', '#f7c948', 36, 66, 'medio', 'A criançada não quer ir embora'),
  'praca-alimentacao': brand('Praça Sabor & Arte', 'PS', 'circulo', '#e8873a', '#b9502f', 54, 82, 'grande', 'O coração do passeio'),
  academia: brand('Academia Ritmo', 'AR', 'hexagono', '#2e7d7b', '#54e0f0', 52, 76, 'medio', 'Treine no seu ritmo'),
  boliche: brand('Boliche Strike', 'BS', 'circulo', '#7a5fb0', '#f2b544', 50, 74, 'medio', 'Programa de grupo garantido'),
  'galeria-exposicoes': brand('Galeria Aurora', 'GA', 'losango', '#8a6d1f', '#f7e3c2', 64, 78, 'medio', 'Arte no roteiro do passeio'),
  'realidade-virtual': brand('Arena VR Prisma', 'VR', 'hexagono', '#2e6fd8', '#54e0f0', 66, 84, 'pequeno', 'Entre em outro mundo'),
  'espaco-eventos': brand('Palco Central', 'PCE', 'estrela', '#e94f64', '#f2b544', 64, 84, 'grande', 'Shows toda semana'),
  'restaurante-especial': brand('Mesa do Chef', 'MC', 'chama', '#8a3b2e', '#f2b544', 80, 88, 'medio', 'Cozinha autoral premiada'),
  'cinema-complexo': brand('Cineplex Horizonte', 'CH', 'estrela', '#33265c', '#f2b544', 92, 96, 'ancora', 'O cinema da cidade inteira', true),
  'cinema-vip': brand('Sala VIP Estrela', 'SV', 'estrela', '#5c4a1f', '#f2b544', 84, 90, 'medio', 'Cinema de luxo'),
  'centro-experiencias': brand('Centro Prisma', 'CP', 'losango', '#2e6fd8', '#b388eb', 90, 95, 'grande', 'A atração-assinatura do complexo'),
  // Novas lojas (Etapa 18).
  pizzaria: brand('Forno da Praça', 'FP', 'chama', '#d94f30', '#f7c948', 40, 72, 'medio', 'Pizza de forno a lenha'),
  joalheria: brand('Lume Joias', 'LJ', 'losango', '#8a6d1f', '#54d8c9', 72, 84, 'pequeno', 'Joias que guardam histórias'),
  bolsas: brand('Trama & Couro', 'TC', 'arco', '#8a5a2b', '#d9a05b', 44, 68, 'pequeno', 'Couro tramado à mão'),
  esportivos: brand('Ritmo Livre', 'RL', 'arco', '#2e7d4f', '#f7c948', 58, 82, 'grande', 'Movimento sem limites'),
  computadores: brand('Núcleo PC', 'NP', 'hexagono', '#2e6fd8', '#54e0f0', 70, 86, 'medio', 'Performance de verdade'),
  videogames: brand('Pixel Play', 'PP', 'hexagono', '#7a3fd1', '#ff5d8f', 56, 80, 'pequeno', 'Jogue, colecione, vença'),
  assistencia: brand('ResolveTech', 'RT', 'escudo', '#2e7d7b', '#f2b544', 32, 62, 'pequeno', 'Conserto rápido e garantido'),
  barbearia: brand('Barba & Navalha', 'BN', 'escudo', '#3a2e35', '#d9a05b', 30, 60, 'pequeno', 'Tradição e estilo'),
  salao: brand('Studio Véu', 'STV', 'folha', '#b76a8a', '#f6bcc9', 54, 76, 'medio', 'Beleza com assinatura'),
  'clinica-estetica': brand('Clínica Serena', 'CS', 'folha', '#2e7d7b', '#bfe6d8', 74, 86, 'medio', 'Cuidado que acalma'),
  viagens: brand('Rota Livre', 'RO', 'arco', '#2e6fd8', '#f2a03d', 50, 72, 'pequeno', 'Sua próxima viagem começa aqui'),
  lavanderia: brand('Bolha Azul', 'BO', 'circulo', '#3a9ad9', '#bfe6f5', 28, 56, 'pequeno', 'Roupa limpa sem esforço'),
  farmacia: brand('Vida Clara', 'VCL', 'escudo', '#2e9e6b', '#bfe6d8', 58, 80, 'medio', 'Saúde clara e perto'),
  'casa-decor': brand('Casa Aconchego', 'CAC', 'arco', '#c47a3a', '#f7e3c2', 52, 76, 'medio', 'Sua casa, seu aconchego'),
  // Âncoras novas (Etapa 18).
  supermercado: brand('Mercado Vale Verde', 'MV', 'folha', '#2e7d4f', '#f7c948', 82, 94, 'ancora', 'O mercado do bairro inteiro', true),
  departamentos: brand('Vitrine Central', 'VC', 'losango', '#7a3f8c', '#f2b544', 86, 95, 'ancora', 'Tudo em um só lugar', true),
  'grande-tecnologia': brand('MegaTech Horizonte', 'MT', 'hexagono', '#123a5c', '#54e0f0', 84, 94, 'ancora', 'Tecnologia em grande escala', true),
  'centro-moda': brand('Alameda Moda', 'AM', 'arco', '#c94f7c', '#f6bcc9', 80, 93, 'ancora', 'A alameda da moda', true),
});

/** Marca de um tipo (com reserva segura para tipo desconhecido). */
export function brandOf(typeId) {
  return BRANDS[typeId] ?? brand(
    typeId ?? 'Loja', 'SE', 'circulo', '#888888', '#cccccc', 25, 50, 'medio', '',
  );
}

/** Faixa de prestígio da marca de um tipo. */
export const brandTierOf = (typeId) => prestigeTierOf(brandOf(typeId).prestige);

/** A marca exige contrato comercial para abrir (prestígio alto ou âncora)? */
export function contractRequiredFor(typeId) {
  const b = brandOf(typeId);
  return b.anchor || prestigeTierOf(b.prestige).index >= COMMERCIAL_EFFECTS.contractRequiredTier;
}

export const isAnchorType = (typeId) => Boolean(BRANDS[typeId]?.anchor);
