// ─────────────────────────────────────────────────────────────────────────────
// Catálogo do jogo (dados puros, sem Three.js e sem DOM).
//
// Tudo que descreve "o que existe" no Shopping Empire mora aqui: categorias,
// estabelecimentos (custo, ticket médio, atratividade, equipe base,
// capacidade, desbloqueio), lotes construíveis, áreas de expansão e valores
// iniciais. Os sistemas (src/systems/) leem estes dados; a cena (src/scene/)
// só desenha a partir deles. Os valores econômicos ajustáveis (aluguel,
// salários, manutenção, fluxo de clientes…) moram em
// src/data/economyConfig.js; o cálculo em si, em src/systems/economy.js.
// ─────────────────────────────────────────────────────────────────────────────

import { SECTORS } from './expansionConfig.js';
import { UPPER_LOTS } from './floorsConfig.js';
import { ATTRACTION_DEFS } from './entertainmentConfig.js';

/** Valores iniciais de uma partida nova. */
export const INITIAL_STATS = Object.freeze({
  money: 25000, // R$ para as primeiras construções: dá para 2–3 lojas, não todas
  mallLevel: 1,
  reputation: 21, // 0–100 (Prompt 09); valor derivado do estado na criação
});

/** Categorias de estabelecimentos (abas do menu de construção). */
export const CATEGORIES = Object.freeze([
  { id: 'alimentacao', label: 'Alimentação' },
  { id: 'moda', label: 'Moda' },
  { id: 'tecnologia', label: 'Tecnologia' },
  { id: 'beleza', label: 'Beleza' },
  { id: 'lazer', label: 'Lazer' },
  { id: 'servicos', label: 'Serviços' },
  // Etapa 18: novas categorias da expansão comercial.
  { id: 'casa', label: 'Casa & Mercado' },
  { id: 'saude', label: 'Saúde & Bem-estar' },
]);

export const categoryLabel = (categoryId) =>
  CATEGORIES.find((c) => c.id === categoryId)?.label ?? categoryId;

/**
 * Catálogo de estabelecimentos (Prompt 02).
 *
 * Cada definição é um TIPO de loja (uma unidade por tipo nesta fase):
 * - `cost`: custo de construção em R$ (deduzido ao confirmar) e valor
 *   comercial da loja (base do aluguel e da manutenção).
 * - `avgTicket`: gasto médio de um cliente atendido, em R$ (vendas reais
 *   desde o Prompt 03 — ver src/systems/economy.js).
 * - `attractiveness`: peso na divisão do fluxo de clientes do shopping.
 * - `staffBase`: tamanho da equipe base da loja (a instância guarda o
 *   quadro individual em `staff`, Prompt 05).
 * - `capacity`: clientes simultâneos que a loja comporta.
 * - `unlock`: requisito de desbloqueio. Tipos:
 *     { type: 'start' }                 → disponível desde o início
 *     { type: 'built' }                 → já construída (loja inicial)
 *     { type: 'stores', count: N }      → ter N lojas no shopping
 *     { type: 'mallLevel', level: N }   → shopping no nível N
 * - `model`: chave do modelo 3D em src/scene/stores.js (+ ícone/cor da placa).
 */
export const STORE_CATALOG = Object.freeze([
  // ── Alimentação ──────────────────────────────────────────────────────────
  {
    id: 'cafeteria', name: 'Café Aurora', kind: 'Cafeteria', category: 'alimentacao',
    description: 'Cafeteria acolhedora na praça principal, com mesas ao ar livre e vista para a fonte.',
    cost: 6000, avgTicket: 11, attractiveness: 1.0, staffBase: 3, capacity: 24,
    unlock: { type: 'built' },
    model: { style: 'cafe', icon: 'cup', accent: '#d96c4f' },
  },
  {
    id: 'restaurante', name: 'Sabor & Brasa', kind: 'Restaurante', category: 'alimentacao',
    description: 'Restaurante de família com pergolado, cozinha aparente e cheirinho de brasa na praça.',
    cost: 12000, avgTicket: 21, attractiveness: 1.25, staffBase: 6, capacity: 40,
    unlock: { type: 'start' },
    model: { style: 'restaurante', icon: 'fork', accent: '#b9502f' },
  },
  {
    id: 'hamburgueria', name: 'Burger da Praça', kind: 'Hamburgueria', category: 'alimentacao',
    description: 'Hambúrgueres artesanais, balcão rápido e o letreiro mais fotografado do shopping.',
    cost: 8000, avgTicket: 17, attractiveness: 1.15, staffBase: 5, capacity: 30,
    unlock: { type: 'start' },
    model: { style: 'hamburgueria', icon: 'burger', accent: '#e2603f' },
  },
  {
    id: 'sorveteria', name: 'Gelato do Sol', kind: 'Sorveteria', category: 'alimentacao',
    description: 'Sorvetes artesanais em casquinha crocante, com vitrine colorida para a criançada.',
    cost: 5500, avgTicket: 14, attractiveness: 0.9, staffBase: 3, capacity: 18,
    unlock: { type: 'start' },
    model: { style: 'sorveteria', icon: 'icecream', accent: '#e98aa8' },
  },
  // ── Moda ─────────────────────────────────────────────────────────────────
  {
    id: 'roupas', name: 'Vitrine Viva', kind: 'Loja de roupas', category: 'moda',
    description: 'Moda para toda a família, com manequins na vitrine e araras sempre renovadas.',
    cost: 9000, avgTicket: 31, attractiveness: 1.05, staffBase: 4, capacity: 26,
    unlock: { type: 'start' },
    model: { style: 'roupas', icon: 'shirt', accent: '#7a5fb0' },
  },
  {
    id: 'calcados', name: 'Passo Certo', kind: 'Loja de calçados', category: 'moda',
    description: 'Tênis, sandálias e sapatos sociais em prateleiras que convidam a experimentar.',
    cost: 7500, avgTicket: 28, attractiveness: 0.95, staffBase: 3, capacity: 22,
    unlock: { type: 'stores', count: 3 },
    model: { style: 'calcados', icon: 'shoe', accent: '#e07b39' },
  },
  {
    id: 'acessorios', name: 'Brilho & Cia', kind: 'Loja de acessórios', category: 'moda',
    description: 'Boutique de joias, relógios e acessórios com vitrines que brilham de longe.',
    cost: 10000, avgTicket: 52, attractiveness: 0.8, staffBase: 2, capacity: 16,
    unlock: { type: 'stores', count: 4 },
    model: { style: 'acessorios', icon: 'gem', accent: '#1f5c5a' },
  },
  // ── Tecnologia ───────────────────────────────────────────────────────────
  {
    id: 'celulares', name: 'Fone Fácil', kind: 'Loja de celulares', category: 'tecnologia',
    description: 'Celulares, capas e acessórios com bancada de testes e troca rápida de película.',
    cost: 11000, avgTicket: 56, attractiveness: 0.95, staffBase: 3, capacity: 20,
    unlock: { type: 'stores', count: 3 },
    model: { style: 'celulares', icon: 'phone', accent: '#3a9ad9' },
  },
  {
    id: 'eletronicos', name: 'TechPoint', kind: 'Loja de eletrônicos', category: 'tecnologia',
    description: 'TVs, games e gadgets na fachada de vidro escuro com faixa luminosa.',
    cost: 16000, avgTicket: 78, attractiveness: 1.1, staffBase: 4, capacity: 28,
    unlock: { type: 'mallLevel', level: 2 },
    model: { style: 'eletronicos', icon: 'chip', accent: '#2fb7c9' },
  },
  // ── Beleza ───────────────────────────────────────────────────────────────
  {
    id: 'cosmeticos', name: 'Beleza Pura', kind: 'Loja de cosméticos', category: 'beleza',
    description: 'Maquiagem e cuidados com a pele, testadores na vitrine e floreiras na porta.',
    cost: 7000, avgTicket: 26, attractiveness: 0.9, staffBase: 3, capacity: 20,
    unlock: { type: 'stores', count: 2 },
    model: { style: 'cosmeticos', icon: 'lipstick', accent: '#d96c9e' },
  },
  {
    id: 'perfumaria', name: 'Essência Flor', kind: 'Perfumaria', category: 'beleza',
    description: 'Perfumes importados e nacionais sob arcos elegantes e frascos em destaque.',
    cost: 9500, avgTicket: 42, attractiveness: 0.85, staffBase: 3, capacity: 18,
    unlock: { type: 'stores', count: 4 },
    model: { style: 'perfumaria', icon: 'perfume', accent: '#b76a8a' },
  },
  // ── Lazer (Prompt 07) ────────────────────────────────────────────────────
  {
    id: 'cinema', name: 'Cinema Luz', kind: 'Cinema', category: 'lazer',
    description: 'Salas de cinema com marquise luminosa e cartazes — o ímã de público do complexo.',
    cost: 22000, avgTicket: 38, attractiveness: 1.35, staffBase: 6, capacity: 60,
    unlock: { type: 'mallLevel', level: 4 },
    model: { style: 'cinema', icon: 'film', accent: '#f2b544' },
  },
  {
    id: 'fliperama', name: 'Fliperama Neon', kind: 'Fliperama e parque kids', category: 'lazer',
    description: 'Games, prêmios e área kids colorida para a família ficar mais tempo no shopping.',
    cost: 14000, avgTicket: 24, attractiveness: 1.1, staffBase: 4, capacity: 42,
    unlock: { type: 'stores', count: 5 },
    model: { style: 'fliperama', icon: 'gamepad', accent: '#ff5d8f' },
  },
  // ── Serviços (Prompt 07) ─────────────────────────────────────────────────
  {
    id: 'banco', name: 'Banco Aurora', kind: 'Banco e serviços financeiros', category: 'servicos',
    description: 'Agência bancária com colunas e caixas eletrônicos: ticket alto, fluxo constante.',
    cost: 18000, avgTicket: 65, attractiveness: 0.75, staffBase: 4, capacity: 24,
    unlock: { type: 'mallLevel', level: 3 },
    model: { style: 'banco', icon: 'bank', accent: '#c9a227' },
  },
  {
    id: 'petshop', name: 'Pet Feliz', kind: 'Pet shop', category: 'servicos',
    description: 'Pet shop com banho, tosa e vitrine de filhotes — queridinho das famílias.',
    cost: 12000, avgTicket: 36, attractiveness: 0.95, staffBase: 4, capacity: 28,
    unlock: { type: 'stores', count: 6 },
    model: { style: 'petshop', icon: 'paw', accent: '#e8873a' },
  },

  // ── Novas lojas da expansão comercial (Etapa 18) ─────────────────────────
  // Marca/porte/prestígio/potencial de cada uma vivem em
  // src/data/commercialConfig.js (BRANDS). Desbloqueio 'commercial' combina
  // nível do shopping, reputação, estabelecimentos, setores e receita
  // acumulada — o shopping atrai marcas maiores conforme cresce.
  {
    id: 'pizzaria', name: 'Forno da Praça', kind: 'Pizzaria', category: 'alimentacao',
    description: 'Pizzas de forno a lenha com massa fermentada na casa e mesas para a família.',
    cost: 9500, avgTicket: 19, attractiveness: 1.05, staffBase: 5, capacity: 34,
    unlock: { type: 'stores', count: 2 },
    model: { style: 'pizzaria', icon: 'pizza', accent: '#d94f30' },
  },
  {
    id: 'joalheria', name: 'Lume Joias', kind: 'Joalheria', category: 'moda',
    description: 'Joias autorais em vitrines de veludo escuro, com ourives trabalhando à vista.',
    cost: 14000, avgTicket: 95, attractiveness: 0.72, staffBase: 2, capacity: 14,
    unlock: { type: 'commercial', mallLevel: 3, reputation: 35, stores: 6 },
    model: { style: 'joalheria', icon: 'ring', accent: '#b8860b' },
  },
  {
    id: 'bolsas', name: 'Trama & Couro', kind: 'Loja de bolsas', category: 'moda',
    description: 'Bolsas de couro tramado e acessórios artesanais em prateleiras de madeira.',
    cost: 8500, avgTicket: 44, attractiveness: 0.85, staffBase: 3, capacity: 18,
    unlock: { type: 'stores', count: 4 },
    model: { style: 'bolsas', icon: 'bag', accent: '#8a5a2b' },
  },
  {
    id: 'esportivos', name: 'Ritmo Livre', kind: 'Artigos esportivos', category: 'moda',
    description: 'Loja grande de esportes: parede de tênis, bicicletas e pista de teste interna.',
    cost: 18000, avgTicket: 48, attractiveness: 1.0, staffBase: 5, capacity: 36,
    unlock: { type: 'commercial', mallLevel: 4, stores: 8 },
    model: { style: 'esportivos', icon: 'ball', accent: '#2e7d4f' },
  },
  {
    id: 'computadores', name: 'Núcleo PC', kind: 'Loja de computadores', category: 'tecnologia',
    description: 'PCs gamer montados à vista, monitores em parede luminosa e bancada de upgrades.',
    cost: 17000, avgTicket: 88, attractiveness: 0.95, staffBase: 4, capacity: 24,
    unlock: { type: 'commercial', mallLevel: 3, stores: 6 },
    model: { style: 'computadores', icon: 'monitor', accent: '#2e6fd8' },
  },
  {
    id: 'videogames', name: 'Pixel Play', kind: 'Loja de videogames', category: 'tecnologia',
    description: 'Consoles, jogos e estações de teste com neon roxo: o ponto da turma gamer.',
    cost: 12000, avgTicket: 52, attractiveness: 1.05, staffBase: 3, capacity: 26,
    unlock: { type: 'stores', count: 5 },
    model: { style: 'videogames', icon: 'controller', accent: '#7a3fd1' },
  },
  {
    id: 'assistencia', name: 'ResolveTech', kind: 'Assistência técnica', category: 'tecnologia',
    description: 'Conserto de celulares e notebooks com bancada visível e peças organizadas.',
    cost: 7000, avgTicket: 38, attractiveness: 0.8, staffBase: 3, capacity: 16,
    unlock: { type: 'stores', count: 3 },
    model: { style: 'assistencia', icon: 'wrench', accent: '#2e7d7b' },
  },
  {
    id: 'barbearia', name: 'Barba & Navalha', kind: 'Barbearia', category: 'beleza',
    description: 'Barbearia clássica com poste listrado, cadeiras de couro e navalha afiada.',
    cost: 6500, avgTicket: 30, attractiveness: 0.85, staffBase: 3, capacity: 16,
    unlock: { type: 'stores', count: 2 },
    model: { style: 'barbearia', icon: 'scissors', accent: '#3a2e35' },
  },
  {
    id: 'salao', name: 'Studio Véu', kind: 'Salão de beleza', category: 'beleza',
    description: 'Salão com espelhos em arco, cadeiras rosé e bancada de produtos profissionais.',
    cost: 11000, avgTicket: 46, attractiveness: 0.9, staffBase: 5, capacity: 22,
    unlock: { type: 'stores', count: 5 },
    model: { style: 'salao', icon: 'comb', accent: '#b76a8a' },
  },
  {
    id: 'clinica-estetica', name: 'Clínica Serena', kind: 'Clínica estética', category: 'saude',
    description: 'Clínica estética serena com jardim interno, cabines claras e recepção acolhedora.',
    cost: 19000, avgTicket: 92, attractiveness: 0.8, staffBase: 5, capacity: 20,
    unlock: { type: 'commercial', mallLevel: 4, reputation: 45, stores: 8 },
    model: { style: 'clinica-estetica', icon: 'leaf', accent: '#2e7d7b' },
  },
  {
    id: 'viagens', name: 'Rota Livre', kind: 'Agência de viagens', category: 'servicos',
    description: 'Agência com mapa-múndi na parede, globo girando e pacotes para todo destino.',
    cost: 9000, avgTicket: 70, attractiveness: 0.75, staffBase: 3, capacity: 16,
    unlock: { type: 'stores', count: 4 },
    model: { style: 'viagens', icon: 'plane', accent: '#2e6fd8' },
  },
  {
    id: 'lavanderia', name: 'Bolha Azul', kind: 'Lavanderia', category: 'servicos',
    description: 'Lavanderia express com fileira de máquinas azuis e balcão de entrega rápida.',
    cost: 6000, avgTicket: 22, attractiveness: 0.8, staffBase: 3, capacity: 20,
    unlock: { type: 'stores', count: 2 },
    model: { style: 'lavanderia', icon: 'washer', accent: '#3a9ad9' },
  },
  {
    id: 'farmacia', name: 'Vida Clara', kind: 'Farmácia', category: 'saude',
    description: 'Farmácia clara e organizada, cruz verde luminosa e prateleiras de cuidado diário.',
    cost: 13000, avgTicket: 34, attractiveness: 1.0, staffBase: 4, capacity: 30,
    unlock: { type: 'stores', count: 4 },
    model: { style: 'farmacia', icon: 'cross', accent: '#2e9e6b' },
  },
  {
    id: 'casa-decor', name: 'Casa Aconchego', kind: 'Casa e decoração', category: 'casa',
    description: 'Móveis, luminárias e objetos de casa em ambientes montados como uma casinha.',
    cost: 12000, avgTicket: 54, attractiveness: 0.9, staffBase: 4, capacity: 26,
    unlock: { type: 'stores', count: 5 },
    model: { style: 'casa-decor', icon: 'lamp', accent: '#c47a3a' },
  },
  // ── Lojas âncora (Etapa 18) ──────────────────────────────────────────────
  // Destinos do complexo: custo alto, capacidade/receita grandes, atração
  // extra de visitantes com teto e limite de âncoras (commercialConfig).
  // A âncora de cinema é o Cineplex Horizonte (Etapa 14), sem duplicar.
  {
    id: 'supermercado', name: 'Mercado Vale Verde', kind: 'Supermercado âncora', category: 'casa',
    description: 'Supermercado âncora com carrinhos na entrada, hortifruti colorido e corredores largos.',
    cost: 90000, avgTicket: 33, attractiveness: 1.7, staffBase: 16, capacity: 120,
    unlock: { type: 'commercial', mallLevel: 5, reputation: 50, stores: 12, sectors: 2 },
    model: { style: 'supermercado', icon: 'cart', accent: '#2e7d4f' },
  },
  {
    id: 'departamentos', name: 'Vitrine Central', kind: 'Loja de departamentos âncora', category: 'moda',
    description: 'Loja de departamentos âncora com vitrines em dois pisos e escada rolante interna.',
    cost: 110000, avgTicket: 58, attractiveness: 1.55, staffBase: 18, capacity: 110,
    unlock: { type: 'commercial', mallLevel: 6, reputation: 58, stores: 14, sectors: 3 },
    model: { style: 'departamentos', icon: 'building', accent: '#7a3f8c' },
  },
  {
    id: 'grande-tecnologia', name: 'MegaTech Horizonte', kind: 'Grande loja de tecnologia âncora', category: 'tecnologia',
    description: 'Mega loja de tecnologia âncora: telão curvo, ilhas de teste e lançamento toda semana.',
    cost: 100000, avgTicket: 96, attractiveness: 1.5, staffBase: 14, capacity: 90,
    unlock: { type: 'commercial', mallLevel: 6, reputation: 55, stores: 12, sectors: 3 },
    model: { style: 'grande-tecnologia', icon: 'circuit', accent: '#123a5c' },
  },
  {
    id: 'centro-moda', name: 'Alameda Moda', kind: 'Centro de moda âncora', category: 'moda',
    description: 'Centro de moda âncora com passarela interna, araras em alameda e provadores amplos.',
    cost: 95000, avgTicket: 64, attractiveness: 1.5, staffBase: 16, capacity: 100,
    unlock: { type: 'commercial', mallLevel: 5, reputation: 52, stores: 12, sectors: 2 },
    model: { style: 'centro-moda', icon: 'hanger', accent: '#c94f7c' },
  },
  // ── Atrações de entretenimento (Etapa 14) ────────────────────────────────
  // Definições em entertainmentConfig.js; Cinema Luz e Fliperama Neon acima
  // também são atrações (metadados de sessão/fila/ingresso lá).
  ...ATTRACTION_DEFS,
]);

export const storeDefById = (typeId) => STORE_CATALOG.find((s) => s.id === typeId) ?? null;

/**
 * Loja inicial já construída (compatibilidade com o Prompt 01).
 * A instância dela no estado é { id: 'cafe-aurora', typeId: 'cafeteria', … }.
 */
export const FIRST_STORE = Object.freeze({
  id: 'cafe-aurora',
  typeId: 'cafeteria',
  name: 'Café Aurora',
  category: 'Cafeteria',
  level: 1,
  status: 'Aberta',
  description: storeDefById('cafeteria').description,
  lotId: 'lote-cafe',
});

/**
 * Lotes construíveis do mapa completo (Prompt 07): 5 na praça inicial
 * (mista) + 3 em cada um dos 5 setores de expansão = 20 lotes.
 * Coordenadas em unidades de mundo (1 ≈ 1 m), origem no centro da praça;
 * +z aponta para a entrada principal (sul). `sectorId` liga o lote ao setor
 * (bônus de categoria e desbloqueio) e `floor` prepara pavimentos futuros
 * (0 = térreo). `occupiedBy` é só o estado INICIAL.
 */
export const LOTS = Object.freeze([
  // Praça inicial (mista, sem bônus de setor).
  { id: 'lote-cafe', label: 'Lote do Café Aurora', sectorId: 'praca-inicial', floor: 0, x: -17, z: -9, w: 15, d: 12, occupiedBy: 'cafe-aurora' },
  { id: 'lote-2', label: 'Lote 2', sectorId: 'praca-inicial', floor: 0, x: 17, z: -9, w: 15, d: 12, occupiedBy: null },
  { id: 'lote-3', label: 'Lote 3', sectorId: 'praca-inicial', floor: 0, x: -17, z: 9, w: 15, d: 12, occupiedBy: null },
  { id: 'lote-4', label: 'Lote 4', sectorId: 'praca-inicial', floor: 0, x: 17, z: 9, w: 15, d: 12, occupiedBy: null },
  { id: 'lote-5', label: 'Lote 5', sectorId: 'praca-inicial', floor: 0, x: 0, z: -19, w: 16, d: 11, occupiedBy: null },
  // Setor Oeste — Alimentação.
  { id: 'lote-oeste-1', label: 'Lote Oeste 1', sectorId: 'expansao-oeste', floor: 0, x: -39, z: -16, w: 15, d: 12, occupiedBy: null },
  { id: 'lote-oeste-2', label: 'Lote Oeste 2', sectorId: 'expansao-oeste', floor: 0, x: -39, z: 0, w: 15, d: 12, occupiedBy: null },
  { id: 'lote-oeste-3', label: 'Lote Oeste 3', sectorId: 'expansao-oeste', floor: 0, x: -39, z: 16, w: 15, d: 12, occupiedBy: null },
  // Setor Leste — Moda.
  { id: 'lote-leste-1', label: 'Lote Leste 1', sectorId: 'expansao-leste', floor: 0, x: 39, z: -16, w: 15, d: 12, occupiedBy: null },
  { id: 'lote-leste-2', label: 'Lote Leste 2', sectorId: 'expansao-leste', floor: 0, x: 39, z: 0, w: 15, d: 12, occupiedBy: null },
  { id: 'lote-leste-3', label: 'Lote Leste 3', sectorId: 'expansao-leste', floor: 0, x: 39, z: 16, w: 15, d: 12, occupiedBy: null },
  // Setor Norte — Beleza.
  { id: 'lote-norte-1', label: 'Lote Norte 1', sectorId: 'expansao-norte', floor: 0, x: -18, z: -36, w: 15, d: 12, occupiedBy: null },
  { id: 'lote-norte-2', label: 'Lote Norte 2', sectorId: 'expansao-norte', floor: 0, x: 0, z: -36, w: 15, d: 12, occupiedBy: null },
  { id: 'lote-norte-3', label: 'Lote Norte 3', sectorId: 'expansao-norte', floor: 0, x: 18, z: -36, w: 15, d: 12, occupiedBy: null },
  // Setor Noroeste — Tecnologia.
  { id: 'lote-noroeste-1', label: 'Lote Noroeste 1', sectorId: 'expansao-noroeste', floor: 0, x: -45, z: -52, w: 13, d: 11, occupiedBy: null },
  { id: 'lote-noroeste-2', label: 'Lote Noroeste 2', sectorId: 'expansao-noroeste', floor: 0, x: -31, z: -52, w: 13, d: 11, occupiedBy: null },
  { id: 'lote-noroeste-3', label: 'Lote Noroeste 3', sectorId: 'expansao-noroeste', floor: 0, x: -38, z: -64, w: 13, d: 11, occupiedBy: null },
  // Setor Nordeste — Lazer e Serviços.
  { id: 'lote-nordeste-1', label: 'Lote Nordeste 1', sectorId: 'expansao-nordeste', floor: 0, x: 31, z: -52, w: 13, d: 11, occupiedBy: null },
  { id: 'lote-nordeste-2', label: 'Lote Nordeste 2', sectorId: 'expansao-nordeste', floor: 0, x: 45, z: -52, w: 13, d: 11, occupiedBy: null },
  { id: 'lote-nordeste-3', label: 'Lote Nordeste 3', sectorId: 'expansao-nordeste', floor: 0, x: 38, z: -64, w: 13, d: 11, occupiedBy: null },
]);

export const ALL_LOTS = Object.freeze([...LOTS, ...UPPER_LOTS]);
export const lotById = (lotId) => ALL_LOTS.find((l) => l.id === lotId) ?? null;
export const lotsOfFloor = (floor) => ALL_LOTS.filter((lot) => (lot.floor ?? 0) === floor);
export const lotsOfSector = (sectorId) => LOTS.filter((lot) => lot.sectorId === sectorId);

/**
 * Áreas de expansão compráveis (Prompt 07), derivadas dos setores de
 * expansionConfig.js. Mantido para compatibilidade com a cena/save.
 */
export const EXPANSION_ZONES = Object.freeze(
  SECTORS.filter((sector) => sector.id !== 'praca-inicial').map((sector) => ({
    id: sector.id,
    label: sector.name,
    x: sector.rect.x,
    z: sector.rect.z,
    w: sector.rect.w,
    d: sector.rect.d,
    floor: sector.floor,
  })),
);

/** Visitantes decorativos que passeiam pelos caminhos nesta fase. */
export const AMBIENT_VISITORS = 14;

/**
 * Conteúdo honesto dos painéis informativos. Construir virou o menu de
 * construção de verdade (Prompt 02); os demais explicam o que já existe e
 * o que chega depois — nada de sistema fingido. A HUD pode sobrescrever
 * `facts` com números reais do estado atual.
 */
export const PANEL_CONTENT = Object.freeze({
  melhorias: {
    title: 'Melhorias',
    body: 'Evolua o nível de cada loja e compre melhorias especiais da categoria: receita, capacidade, velocidade, eficiência e satisfação sobem de verdade, e a fachada ganha marcos visuais nos níveis 2, 4, 6, 8 e 10.',
    facts: ['Nível do shopping: 1', 'Reputação calculada da satisfação dos clientes'],
  },
  funcionarios: {
    title: 'Funcionários',
    body: 'Contrate atendentes, vendedores, caixas, supervisores e gerentes especializados para cada loja, evolua a equipe e complete as cinco funções para automatizar a loja com bônus de vendas.',
    facts: ['Funcionários: 0', 'Salários: R$ 0/min'],
  },
  expansao: {
    title: 'Expansão',
    body: 'Desbloqueie setores ao redor da praça inicial para abrir novos lotes. Loja da categoria do setor ganha bônus de vendas e satisfação — mas qualquer loja pode ocupar qualquer lote livre.',
    facts: ['Setores compráveis: 5', 'Lotes por setor: 3'],
  },
});
