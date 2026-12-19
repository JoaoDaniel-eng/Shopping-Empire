// ─────────────────────────────────────────────────────────────────────────────
// Produtos, estoque e abastecimento (Etapa 20) — lógica pura e testável.
//
// Modelo:
// - Cada loja (exceto atrações, que vendem ingresso) tem produtos próprios
//   com preço ajustável, estoque individual, capacidade (espaço), histórico
//   de vendas/compras e consumo médio. A cesta de produtos DECOMPÕE o
//   ticket médio histórico (productsConfig.js): a receita das lojas nasce
//   das vendas reais de produtos — nunca somada à receita genérica antiga.
// - Vender consome estoque (economy.js chama consumeInventory com as taxas
//   reais por produto); produto esgotado não vende e a satisfação cai de
//   forma proporcional à cesta indisponível (teto pequeno, sem punição
//   exagerada). Estoque nunca fica negativo.
// - Fornecedores fictícios com preço/prazo/capacidade/confiabilidade e
//   desbloqueio progressivo. Pedido é pago UMA vez (idempotente pela
//   sequência), entra no livro-caixa/finanças como custo de abastecimento
//   e é entregue após o prazo em tempo de jogo.
// - Reposição automática configurável (mínimo/alvo/máximo, liga/desliga),
//   ligada por padrão com limites sãos; respeita dinheiro gastável,
//   capacidade (incl. pedidos pendentes), capacidade do fornecedor e prazo.
//   Gerente/supervisor/equipe completa melhoram a eficiência (desconto de
//   negociação e ponto de reposição mais preciso). Nunca ilimitada/grátis:
//   sem saldo, o pedido encolhe ou espera com alerta registrado.
// - Lojas novas/existentes começam com estoque inicial incluso (sem custo
//   retroativo). Save v20 guarda estoque/preços/pedidos/automação/histórico.
// ─────────────────────────────────────────────────────────────────────────────

import { storeDefById } from '../data/catalog.js';
import {
  CATEGORY_SUPPLY, DISPLAY_UPGRADES, INVENTORY_CONFIG, STORAGE_UPGRADES,
  SUPPLIERS, productsForType, supplierById,
} from '../data/productsConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';
import { skillEffects } from './career.js';
import { SEASONAL_EVENTS, seasonalProductFor } from '../data/seasonalConfig.js';
import { activeSeasonalProduct } from './seasonal.js';

/**
 * Produtos da loja agora: catálogo normal + produto temático da data
 * comemorativa organizada (Etapa 26), quando a categoria participa.
 * O temático é estoque real: entra na cesta, no pedido ao fornecedor,
 * na reposição automática, no preço ajustável e no relatório.
 */
export function storeProducts(state, def) {
  const products = productsForType(def);
  if (!products.length) return products;
  const seasonal = activeSeasonalProduct(state, def);
  return seasonal ? [...products, seasonal] : products;
}

/** Todos os produtos que uma loja pode ter tido (saneamento/espaço). */
function knownProducts(def) {
  const products = [...productsForType(def)];
  for (const eventDef of SEASONAL_EVENTS) {
    const product = seasonalProductFor(eventDef, def);
    if (product) products.push(product);
  }
  return products;
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round2 = (v) => Math.round(v * 100) / 100;
const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

export const isInventoryStore = (def) => Boolean(def && productsForType(def).length);

function emptyStats() {
  return {
    unitsSold: 0, productRevenue: 0, supplyCost: 0, ordersPlaced: 0,
    ordersDelivered: 0, autoOrders: 0, manualOrders: 0, lostUnits: 0,
    lostRevenue: 0, storageUpgrades: 0, displayUpgrades: 0, promosStarted: 0,
  };
}

export function createInventoryState() {
  return { stores: {}, orders: [], nextOrderSeq: 1, stats: emptyStats() };
}

export function ensureInventoryState(state) {
  if (!state.inventory || typeof state.inventory !== 'object') {
    state.inventory = createInventoryState();
  }
  const inv = state.inventory;
  if (!inv.stores || typeof inv.stores !== 'object') inv.stores = {};
  if (!Array.isArray(inv.orders)) inv.orders = [];
  if (!Number.isFinite(inv.nextOrderSeq) || inv.nextOrderSeq < 1) inv.nextOrderSeq = 1;
  inv.stats = { ...emptyStats(), ...(inv.stats ?? {}) };
  return inv;
}

/** Capacidade de espaço de estoque da loja (nível + armazenamento). */
export function storeStockCapacity(def, instance, entry = null) {
  const level = Math.max(1, instance?.level ?? 1);
  const storageLevel = clamp(Math.round(entry?.storageLevel ?? 0), 0, STORAGE_UPGRADES.maxLevel);
  return def.capacity * INVENTORY_CONFIG.capacityPerCapacityPoint
    * (1 + (level - 1) * INVENTORY_CONFIG.levelCapacityBonus)
    * (1 + storageLevel * STORAGE_UPGRADES.capacityPerLevel);
}

/** Quantidade-alvo de um produto (fração da capacidade pelo mix/espaço). */
export function productTargetQty(def, instance, entry, product, ratio) {
  const capacity = storeStockCapacity(def, instance, entry);
  const products = productsForType(def).filter((p) => productUnlocked(instance, p));
  const totalShare = (products.reduce((sum, p) => sum + p.share, 0)
    + (product.seasonal ? product.share : 0)) || 1;
  return Math.max(1, Math.floor((capacity * ratio * (product.share / totalShare)) / product.space));
}

export const productUnlocked = (instance, product) =>
  Math.max(1, instance?.level ?? 1) >= product.unlockStoreLevel;

function freshEntry(def, instance, now) {
  const entry = {
    products: {},
    auto: { ...INVENTORY_CONFIG.defaultAuto, supplierId: null, blockedReason: null, lastOrderAt: 0 },
    storageLevel: 0,
    displayLevel: 0,
    promo: null,
    history: [],
    createdAt: now,
  };
  for (const product of productsForType(def)) {
    entry.products[product.id] = {
      qty: productUnlocked(instance, product)
        ? productTargetQty(def, instance, entry, product, INVENTORY_CONFIG.initialFillRatio)
        : 0,
      price: product.defaultPrice,
      soldUnits: 0, soldRevenue: 0, boughtUnits: 0, boughtCost: 0,
      avgConsumptionPerMin: 0, lastSoldAt: null,
    };
  }
  return entry;
}

/**
 * Garante a entrada de estoque da loja (estoque inicial incluso, sem custo).
 * Idempotente: loja que já tem entrada mantém estoque/preços/automação.
 */
export function ensureStoreInventory(state, instance, now = Date.now()) {
  const def = storeDefById(instance?.typeId);
  if (!isInventoryStore(def)) return null;
  const inv = ensureInventoryState(state);
  let entry = inv.stores[instance.id];
  if (!entry) {
    entry = freshEntry(def, instance, now);
    inv.stores[instance.id] = entry;
    return entry;
  }
  // Produto novo desbloqueado (nível subiu): entra com estoque zero e a
  // reposição automática/manual abastece — sem inventar mercadoria grátis
  // além do estoque inicial da abertura.
  for (const product of storeProducts(state, def)) {
    if (!entry.products[product.id]) {
      entry.products[product.id] = {
        qty: 0, price: product.defaultPrice, soldUnits: 0, soldRevenue: 0,
        boughtUnits: 0, boughtCost: 0, avgConsumptionPerMin: 0, lastSoldAt: null,
      };
    }
  }
  return entry;
}

/** Garante estoque de todas as lojas do estado (migração/abertura). */
export function ensureAllStoreInventory(state, now = Date.now()) {
  for (const instance of state.stores ?? []) ensureStoreInventory(state, instance, now);
  return ensureInventoryState(state);
}

export function storeInventoryEntry(state, storeId) {
  return state.inventory?.stores?.[storeId] ?? null;
}

/** Espaço ocupado (estoque atual + pedidos pendentes da loja). */
export function storeStockSpace(state, instance, { includePending = true } = {}) {
  const def = storeDefById(instance.typeId);
  const entry = storeInventoryEntry(state, instance.id);
  if (!def || !entry) return { used: 0, pending: 0, capacity: 0, free: 0 };
  const byId = new Map(knownProducts(def).map((p) => [p.id, p]));
  let used = 0;
  for (const [pid, row] of Object.entries(entry.products)) {
    used += Math.max(0, finite(row.qty)) * (byId.get(pid)?.space ?? 1);
  }
  let pending = 0;
  if (includePending) {
    for (const order of state.inventory.orders) {
      if (order.storeId !== instance.id || order.status !== 'pendente') continue;
      for (const [pid, qty] of Object.entries(order.items)) {
        pending += Math.max(0, finite(qty)) * (byId.get(pid)?.space ?? 1);
      }
    }
  }
  const capacity = storeStockCapacity(def, instance, entry);
  return { used, pending, capacity, free: Math.max(0, capacity - used - pending) };
}

export function pendingQtyFor(state, storeId, productId) {
  let total = 0;
  for (const order of state.inventory?.orders ?? []) {
    if (order.storeId === storeId && order.status === 'pendente') {
      total += Math.max(0, finite(order.items?.[productId]));
    }
  }
  return total;
}

/** Fornecedor desbloqueado para o estágio atual do shopping? */
export function supplierUnlocked(state, supplier) {
  const req = supplier.unlock ?? {};
  const mallLevel = Math.max(1, Math.round(finite(state.stats?.mallLevel, 1)));
  const reputation = finite(state.reputation?.score ?? state.stats?.reputation);
  if (req.mallLevel && mallLevel < req.mallLevel) return false;
  if (req.stores && (state.stores ?? []).length < req.stores) return false;
  if (req.reputation && reputation < req.reputation) return false;
  return true;
}

export function supplierRequirementLabel(supplier) {
  const req = supplier.unlock ?? {};
  const parts = [];
  if (req.mallLevel) parts.push(`shopping nível ${req.mallLevel}`);
  if (req.stores) parts.push(`${req.stores} estabelecimentos`);
  if (req.reputation) parts.push(`reputação ${req.reputation}`);
  return parts.length ? parts.join(' · ') : 'disponível desde o início';
}

/** Eficiência da equipe na reposição: gerente/supervisor/automação. */
export function restockEfficiency(instance) {
  const roster = instance?.staff ?? [];
  const manager = roster.find((m) => m.role === 'gerente');
  const supervisors = roster.filter((m) => m.role === 'supervisor').length;
  const roles = new Set(roster.map((m) => m.role));
  const complete = ['atendente', 'vendedor', 'caixa', 'supervisor', 'gerente']
    .every((role) => roles.has(role));
  // Etapa 21: habilidades de estoque da equipe (desperdício/reposição).
  const stockSkills = roster.reduce((acc, e) => {
    const fx = skillEffects(e);
    acc.discount += fx.discount; acc.restock += fx.restock; return acc;
  }, { discount: 0, restock: 0 });
  const discount = clamp(
    (manager ? 0.02 + 0.01 * Math.max(0, (manager.level ?? 1) - 1) : 0)
      + Math.min(0.02, supervisors * 0.01) + (complete ? 0.02 : 0)
      + Math.min(0.045, stockSkills.discount),
    0, 0.10,
  );
  return {
    discount,
    hasManager: Boolean(manager),
    supervisors,
    automationComplete: complete,
    // Equipe eficiente repõe um pouco mais tarde sem risco (ponto preciso)
    // e com menos desperdício de capital parado.
    minRatioFactor: clamp((complete ? 0.9 : manager ? 0.95 : 1)
      - Math.min(0.08, stockSkills.restock * 0.4), 0.78, 1),
  };
}

/** Custo unitário de um produto num fornecedor (com negociação da equipe). */
export function supplierUnitCost(product, supplier, instance = null) {
  const discount = instance ? restockEfficiency(instance).discount : 0;
  return round2(product.baseUnitCost * supplier.priceFactor * (1 - discount));
}

/** Melhor fornecedor desbloqueado para a categoria (custo × prazo). */
export function bestSupplierFor(state, category, { urgent = false } = {}) {
  const candidates = SUPPLIERS.filter(
    (s) => s.categories.includes(category) && supplierUnlocked(state, s),
  );
  if (!candidates.length) return null;
  return candidates.sort((a, b) => {
    const score = (s) => s.priceFactor + (urgent ? s.leadMinutes * 0.03 : s.leadMinutes * 0.004);
    return score(a) - score(b);
  })[0];
}

function pushHistory(entry, item) {
  entry.history.push(item);
  while (entry.history.length > INVENTORY_CONFIG.maxHistoryPerStore) entry.history.shift();
}

/**
 * Faz um pedido a um fornecedor: valida desbloqueio/categoria/capacidade/
 * saldo, cobra UMA vez, registra no livro-caixa e nas finanças e agenda a
 * entrega. Quantidades são cortadas pela capacidade livre e pelo teto do
 * fornecedor — nunca vende fiado nem estoura o estoque.
 */
export function placeOrder(state, { storeId, supplierId, items }, now = Date.now(), { auto = false } = {}) {
  const instance = (state.stores ?? []).find((s) => s.id === storeId);
  const def = instance ? storeDefById(instance.typeId) : null;
  if (!instance || !isInventoryStore(def)) {
    return { ok: false, reason: 'loja-invalida', message: 'Loja sem produtos para abastecer.' };
  }
  const supplier = supplierById(supplierId);
  if (!supplier) return { ok: false, reason: 'fornecedor-invalido', message: 'Fornecedor desconhecido.' };
  if (!supplierUnlocked(state, supplier)) {
    return {
      ok: false, reason: 'fornecedor-bloqueado',
      message: `${supplier.name} desbloqueia com ${supplierRequirementLabel(supplier)}.`,
    };
  }
  if (!supplier.categories.includes(def.category)) {
    return {
      ok: false, reason: 'categoria-nao-atendida',
      message: `${supplier.name} não fornece para ${def.kind}.`,
    };
  }
  const entry = ensureStoreInventory(state, instance, now);
  const products = new Map(storeProducts(state, def).map((p) => [p.id, p]));
  const space = storeStockSpace(state, instance);
  let freeSpace = space.free;
  let unitsLeft = supplier.capacityPerOrder;
  const finalItems = {};
  let cost = 0;
  let units = 0;
  for (const [pid, rawQty] of Object.entries(items ?? {})) {
    const product = products.get(pid);
    if (!product || !productUnlocked(instance, product)) continue;
    let qty = Math.floor(finite(rawQty));
    if (qty <= 0) continue;
    qty = Math.min(qty, unitsLeft, Math.floor(freeSpace / product.space));
    if (qty <= 0) continue;
    finalItems[pid] = qty;
    units += qty;
    unitsLeft -= qty;
    freeSpace -= qty * product.space;
    cost += qty * supplierUnitCost(product, supplier, instance);
  }
  cost = round2(cost);
  if (units <= 0) {
    return {
      ok: false, reason: 'sem-espaco-ou-quantidade',
      message: 'Nada para pedir: estoque cheio, pedidos pendentes ocupando a capacidade ou quantidades zeradas.',
    };
  }
  if (spendableMoney(state) < cost) {
    return {
      ok: false, reason: 'sem-saldo', cost,
      message: `Saldo insuficiente para o pedido de R$ ${cost.toLocaleString('pt-BR')} da ${def.name}.`,
    };
  }
  const inv = ensureInventoryState(state);
  const seq = inv.nextOrderSeq;
  inv.nextOrderSeq += 1;
  // Atraso determinístico pela confiabilidade (mesmo pedido, mesmo atraso).
  const hash = ((seq * 2654435761) % 1000) / 1000;
  const delayMinutes = Math.round((1 - supplier.reliability) * supplier.leadMinutes * hash * 10) / 10;
  const order = {
    id: `pedido-${seq}`,
    storeId, supplierId, items: finalItems, units, cost,
    orderedAt: now,
    deliverAt: now + Math.round((supplier.leadMinutes + delayMinutes) * 60000),
    leadMinutes: supplier.leadMinutes,
    status: 'pendente',
    auto: Boolean(auto),
  };
  state.stats.money = round2(state.stats.money - cost);
  if (state.economy) {
    state.economy.totalSupplyCosts = round2((state.economy.totalSupplyCosts ?? 0) + cost);
  }
  recordFinanceEvent(state, {
    category: 'estoque',
    label: `${auto ? 'Reposição automática' : 'Pedido de estoque'} · ${def.name} · ${supplier.name}`,
    amount: -cost, now,
  });
  for (const [pid, qty] of Object.entries(finalItems)) {
    const row = entry.products[pid];
    row.boughtUnits = round2(finite(row.boughtUnits) + qty);
    row.boughtCost = round2(finite(row.boughtCost) + qty * supplierUnitCost(products.get(pid), supplier, instance));
  }
  inv.orders.push(order);
  inv.stats.ordersPlaced += 1;
  inv.stats.supplyCost = round2(inv.stats.supplyCost + cost);
  if (auto) inv.stats.autoOrders += 1; else inv.stats.manualOrders += 1;
  entry.auto.lastOrderAt = now;
  entry.auto.blockedReason = null;
  pushHistory(entry, { t: now, kind: 'pedido', orderId: order.id, units, cost, auto: Boolean(auto) });
  pruneOrders(inv);
  return { ok: true, order, cost, units };
}

function pruneOrders(inv) {
  const delivered = inv.orders.filter((o) => o.status === 'entregue');
  while (delivered.length > INVENTORY_CONFIG.maxOrdersKept) {
    const oldest = delivered.shift();
    inv.orders = inv.orders.filter((o) => o !== oldest);
  }
}

/** Entrega pedidos vencidos (idempotente: entregue não entrega de novo). */
export function processDeliveries(state, now = Date.now()) {
  const inv = ensureInventoryState(state);
  const delivered = [];
  for (const order of inv.orders) {
    if (order.status !== 'pendente' || order.deliverAt > now) continue;
    const instance = (state.stores ?? []).find((s) => s.id === order.storeId);
    if (!instance) { order.status = 'entregue'; order.deliveredAt = now; continue; }
    const entry = ensureStoreInventory(state, instance, now);
    if (!entry) { order.status = 'entregue'; order.deliveredAt = now; continue; }
    for (const [pid, qty] of Object.entries(order.items)) {
      const row = entry.products[pid];
      if (row) row.qty = round2(Math.max(0, finite(row.qty)) + Math.max(0, finite(qty)));
    }
    order.status = 'entregue';
    order.deliveredAt = now;
    inv.stats.ordersDelivered += 1;
    pushHistory(entry, { t: now, kind: 'entrega', orderId: order.id, units: order.units, cost: order.cost });
    delivered.push(order);
  }
  if (delivered.length) pruneOrders(inv);
  return delivered;
}

/**
 * Cesta de produtos da loja para a economia: taxas de venda por produto
 * dado o fluxo de clientes atendidos e o multiplicador comercial (equipe,
 * nível, setor, marketing…). Preço influencia a demanda (elasticidade) e
 * promoção temporária corta o preço efetivo. Produto esgotado/bloqueado
 * contribui zero — a receita é só das vendas possíveis.
 */
export function inventoryBasket(state, instance, def, customersPerMin, multiplier, now = Date.now()) {
  const entry = storeInventoryEntry(state, instance.id);
  const supply = CATEGORY_SUPPLY[def.category];
  const products = storeProducts(state, def);
  const unlocked = products.filter((p) => productUnlocked(instance, p));
  const shareTotal = unlocked.reduce((sum, p) => sum + p.share, 0) || 1;
  const promo = entry?.promo && entry.promo.endsAt > now ? entry.promo : null;
  const displayFactor = 1 + clamp(Math.round(entry?.displayLevel ?? 0), 0, DISPLAY_UPGRADES.maxLevel)
    * DISPLAY_UPGRADES.salesPerLevel;
  let salesPerMin = 0;
  let cogsPerMin = 0;
  let potentialSalesPerMin = 0;
  let unavailableShare = 0;
  const rows = unlocked.map((product) => {
    const row = entry?.products?.[product.id] ?? null;
    // Loja sem entrada (projeção/candidata ou seed de teste): estoque cheio
    // ao preço padrão — a projeção mostra a loja abastecida.
    const price = row ? clamp(finite(row.price, product.defaultPrice),
      product.defaultPrice * INVENTORY_CONFIG.priceMinFactor,
      product.defaultPrice * INVENTORY_CONFIG.priceMaxFactor) : product.defaultPrice;
    const effectivePrice = round2(price * (promo ? 1 - promo.discount : 1));
    const priceRatio = effectivePrice / product.defaultPrice;
    const demandFactor = clamp(Math.pow(priceRatio, -supply.elasticity), 0.35, 1.9);
    const unitsPerCustomer = (product.unitsPerCustomer / shareTotal) * demandFactor;
    const unitsPerMin = customersPerMin * unitsPerCustomer * multiplier * displayFactor;
    const qty = row ? Math.max(0, finite(row.qty)) : Infinity;
    const available = qty > 0;
    const revenuePerMin = available ? unitsPerMin * effectivePrice : 0;
    const potentialRevenuePerMin = unitsPerMin * effectivePrice;
    if (!available) unavailableShare += product.share / shareTotal;
    salesPerMin += revenuePerMin;
    potentialSalesPerMin += potentialRevenuePerMin;
    cogsPerMin += available ? unitsPerMin * product.baseUnitCost : 0;
    return {
      productId: product.id, name: product.name, category: product.category,
      display: product.display, service: product.service, premium: product.premium,
      seasonal: Boolean(product.seasonal),
      qty: row ? qty : null, price, effectivePrice,
      defaultPrice: product.defaultPrice, unitCost: product.baseUnitCost,
      marginPerUnit: round2(effectivePrice - product.baseUnitCost),
      unitsPerMin: available ? unitsPerMin : 0,
      potentialUnitsPerMin: unitsPerMin,
      revenuePerMin, potentialRevenuePerMin,
      demandFactor, available,
      soldUnits: row?.soldUnits ?? 0, soldRevenue: row?.soldRevenue ?? 0,
    };
  });
  return {
    rows, salesPerMin, potentialSalesPerMin, cogsPerMin,
    unavailableShare, promo: promo ? { ...promo } : null,
    displayFactor,
    lockedProducts: products.filter((p) => !productUnlocked(instance, p))
      .map((p) => ({ productId: p.id, name: p.name, unlockStoreLevel: p.unlockStoreLevel })),
  };
}

/**
 * Consome estoque pelas vendas do período (taxas da cesta × minutos),
 * limitado ao estoque real. Devolve receita realizada e oportunidade
 * perdida; atualiza histórico/consumo médio/estatísticas uma única vez.
 */
export function consumeInventory(state, instance, basketRows, minutes, now = Date.now()) {
  const def = storeDefById(instance.typeId);
  const entry = ensureStoreInventory(state, instance, now);
  if (!entry || !(minutes > 0)) {
    return { revenue: 0, units: 0, lostRevenue: 0, lostUnits: 0, cogs: 0, thematicUnits: 0 };
  }
  const inv = ensureInventoryState(state);
  let revenue = 0; let units = 0; let lostRevenue = 0; let lostUnits = 0; let cogs = 0;
  let thematicUnits = 0;
  for (const row of basketRows) {
    const stock = entry.products[row.productId];
    if (!stock) continue;
    const desired = row.potentialUnitsPerMin * minutes;
    const sold = Math.min(Math.max(0, finite(stock.qty)), desired);
    const lost = Math.max(0, desired - sold);
    stock.qty = round2(Math.max(0, finite(stock.qty) - sold));
    if (sold > 0) {
      stock.soldUnits = round2(finite(stock.soldUnits) + sold);
      stock.soldRevenue = round2(finite(stock.soldRevenue) + sold * row.effectivePrice);
      stock.lastSoldAt = now;
    }
    const rate = minutes > 0 ? sold / minutes : 0;
    stock.avgConsumptionPerMin = round2(
      finite(stock.avgConsumptionPerMin) === 0
        ? rate
        : finite(stock.avgConsumptionPerMin) * 0.8 + rate * 0.2,
    );
    revenue += sold * row.effectivePrice;
    units += sold;
    if (row.seasonal) thematicUnits += sold;
    lostUnits += lost;
    lostRevenue += lost * row.effectivePrice;
    cogs += sold * row.unitCost;
  }
  inv.stats.unitsSold = round2(inv.stats.unitsSold + units);
  inv.stats.productRevenue = round2(inv.stats.productRevenue + revenue);
  inv.stats.lostUnits = round2(inv.stats.lostUnits + lostUnits);
  inv.stats.lostRevenue = round2(inv.stats.lostRevenue + lostRevenue);
  if (units > 0 && minutes >= 0.99) {
    pushHistory(entry, { t: now, kind: 'vendas', units: round2(units), revenue: round2(revenue) });
  }
  return {
    revenue: round2(revenue), units: round2(units),
    lostRevenue: round2(lostRevenue), lostUnits: round2(lostUnits),
    cogs: round2(cogs), thematicUnits: round2(thematicUnits),
  };
}

/**
 * Reposição automática de todas as lojas: produto abaixo do mínimo (já
 * contando pendentes) gera pedido até o alvo, limitado pelo máximo, pela
 * capacidade, pelo fornecedor e pelo saldo (encolhe proporcionalmente).
 * Sem saldo/capacidade, registra o bloqueio para o alerta do painel/guia.
 */
export function syncAutoRestock(state, now = Date.now()) {
  const inv = ensureInventoryState(state);
  const placed = [];
  for (const instance of state.stores ?? []) {
    const def = storeDefById(instance.typeId);
    if (!isInventoryStore(def)) continue;
    const entry = ensureStoreInventory(state, instance, now);
    if (!entry?.auto?.enabled) continue;
    if (now - finite(entry.auto.lastOrderAt) < INVENTORY_CONFIG.autoCooldownMinutes * 60000
      && inv.orders.some((o) => o.storeId === instance.id && o.status === 'pendente')) continue;
    const efficiency = restockEfficiency(instance);
    const minRatio = clamp(finite(entry.auto.minRatio, 0.3), 0.05, 0.8) * efficiency.minRatioFactor;
    const targetRatio = clamp(finite(entry.auto.targetRatio, 0.75), minRatio + 0.05, 1);
    const maxRatio = clamp(finite(entry.auto.maxRatio, 0.95), targetRatio, 1);
    const items = {};
    let needs = false;
    let stockout = false;
    for (const product of storeProducts(state, def)) {
      if (!productUnlocked(instance, product)) continue;
      const row = entry.products[product.id];
      const current = Math.max(0, finite(row?.qty)) + pendingQtyFor(state, instance.id, product.id);
      const minQty = productTargetQty(def, instance, entry, product, minRatio);
      if (finite(row?.qty) <= 0) stockout = true;
      if (current < minQty) {
        needs = true;
        const targetQty = productTargetQty(def, instance, entry, product, Math.min(targetRatio, maxRatio));
        items[product.id] = Math.max(0, targetQty - Math.floor(current));
      }
    }
    if (!needs) { entry.auto.blockedReason = null; continue; }
    const supplier = (entry.auto.supplierId && supplierById(entry.auto.supplierId)
      && supplierUnlocked(state, supplierById(entry.auto.supplierId))
      && supplierById(entry.auto.supplierId).categories.includes(def.category))
      ? supplierById(entry.auto.supplierId)
      : bestSupplierFor(state, def.category, { urgent: stockout });
    if (!supplier) { entry.auto.blockedReason = 'sem-fornecedor'; continue; }
    // Encolhe o pedido para caber no saldo gastável (nunca fiado).
    const products = new Map(storeProducts(state, def).map((p) => [p.id, p]));
    const fullCost = Object.entries(items).reduce(
      (sum, [pid, qty]) => sum + qty * supplierUnitCost(products.get(pid), supplier, instance), 0,
    );
    const available = spendableMoney(state);
    if (fullCost > available) {
      if (available <= 0) { entry.auto.blockedReason = 'sem-saldo'; continue; }
      const scale = available / fullCost;
      for (const pid of Object.keys(items)) {
        items[pid] = Math.floor(items[pid] * scale);
        if (items[pid] <= 0) delete items[pid];
      }
      if (!Object.keys(items).length) { entry.auto.blockedReason = 'sem-saldo'; continue; }
    }
    const result = placeOrder(state, { storeId: instance.id, supplierId: supplier.id, items }, now, { auto: true });
    if (result.ok) placed.push(result.order);
    else entry.auto.blockedReason = result.reason;
  }
  return placed;
}

/** Ajusta o preço de um produto (40%–300% do padrão). */
export function setProductPrice(state, storeId, productId, price, now = Date.now()) {
  const instance = (state.stores ?? []).find((s) => s.id === storeId);
  const def = instance ? storeDefById(instance.typeId) : null;
  const product = def ? storeProducts(state, def).find((p) => p.id === productId) : null;
  if (!instance || !product) return { ok: false, reason: 'produto-invalido', message: 'Produto não encontrado.' };
  const entry = ensureStoreInventory(state, instance, now);
  const clamped = round2(clamp(finite(price, product.defaultPrice),
    product.defaultPrice * INVENTORY_CONFIG.priceMinFactor,
    product.defaultPrice * INVENTORY_CONFIG.priceMaxFactor));
  entry.products[productId].price = clamped;
  return { ok: true, price: clamped, defaultPrice: product.defaultPrice };
}

/** Promoção temporária da loja (desconto real no preço, demanda responde). */
export function startStorePromo(state, storeId, discount, now = Date.now()) {
  const instance = (state.stores ?? []).find((s) => s.id === storeId);
  const def = instance ? storeDefById(instance.typeId) : null;
  if (!instance || !isInventoryStore(def)) {
    return { ok: false, reason: 'loja-invalida', message: 'Loja sem produtos para promover.' };
  }
  if (!INVENTORY_CONFIG.promoDiscounts.includes(discount)) {
    return { ok: false, reason: 'desconto-invalido', message: 'Desconto de promoção inválido.' };
  }
  const entry = ensureStoreInventory(state, instance, now);
  entry.promo = {
    discount,
    startedAt: now,
    endsAt: now + INVENTORY_CONFIG.promoDurationMinutes * 60000,
  };
  ensureInventoryState(state).stats.promosStarted += 1;
  return { ok: true, promo: { ...entry.promo } };
}

/** Configura a reposição automática de uma loja. */
export function setAutoRestock(state, storeId, settings, now = Date.now()) {
  const instance = (state.stores ?? []).find((s) => s.id === storeId);
  const def = instance ? storeDefById(instance.typeId) : null;
  if (!instance || !isInventoryStore(def)) {
    return { ok: false, reason: 'loja-invalida', message: 'Loja sem estoque configurável.' };
  }
  const entry = ensureStoreInventory(state, instance, now);
  const auto = entry.auto;
  if (settings.enabled !== undefined) auto.enabled = Boolean(settings.enabled);
  if (settings.minRatio !== undefined) auto.minRatio = clamp(finite(settings.minRatio, auto.minRatio), 0.05, 0.8);
  if (settings.targetRatio !== undefined) auto.targetRatio = clamp(finite(settings.targetRatio, auto.targetRatio), 0.1, 1);
  if (settings.maxRatio !== undefined) auto.maxRatio = clamp(finite(settings.maxRatio, auto.maxRatio), 0.1, 1);
  if (auto.targetRatio < auto.minRatio + 0.05) auto.targetRatio = clamp(auto.minRatio + 0.05, 0, 1);
  if (auto.maxRatio < auto.targetRatio) auto.maxRatio = auto.targetRatio;
  if (settings.supplierId !== undefined) {
    auto.supplierId = settings.supplierId && supplierById(settings.supplierId)
      ? settings.supplierId : null;
  }
  auto.blockedReason = null;
  return { ok: true, auto: { ...auto } };
}

function buyUpgrade(state, storeId, kind, now) {
  const instance = (state.stores ?? []).find((s) => s.id === storeId);
  const def = instance ? storeDefById(instance.typeId) : null;
  if (!instance || !isInventoryStore(def)) {
    return { ok: false, reason: 'loja-invalida', message: 'Loja sem estoque para melhorar.' };
  }
  const entry = ensureStoreInventory(state, instance, now);
  const config = kind === 'storage' ? STORAGE_UPGRADES : DISPLAY_UPGRADES;
  const levelKey = kind === 'storage' ? 'storageLevel' : 'displayLevel';
  const level = clamp(Math.round(entry[levelKey] ?? 0), 0, config.maxLevel);
  if (level >= config.maxLevel) {
    return { ok: false, reason: 'nivel-maximo', message: 'Melhoria já está no nível máximo.' };
  }
  const cost = Math.round(def.cost * config.costFactor[level]);
  if (spendableMoney(state) < cost) {
    return { ok: false, reason: 'sem-saldo', cost, message: `Saldo insuficiente: a melhoria custa R$ ${cost.toLocaleString('pt-BR')}.` };
  }
  state.stats.money = round2(state.stats.money - cost);
  entry[levelKey] = level + 1;
  if (state.economy) {
    state.economy.totalUpgrades = round2((state.economy.totalUpgrades ?? 0) + cost);
  }
  recordFinanceEvent(state, {
    category: 'melhorias',
    label: `${kind === 'storage' ? 'Armazenamento' : 'Exposição'} · ${def.name} · nível ${level + 1}`,
    amount: -cost, now, investment: true,
  });
  const stats = ensureInventoryState(state).stats;
  if (kind === 'storage') stats.storageUpgrades += 1; else stats.displayUpgrades += 1;
  return { ok: true, cost, level: level + 1, maxLevel: config.maxLevel };
}

export const buyStorageUpgrade = (state, storeId, now = Date.now()) =>
  buyUpgrade(state, storeId, 'storage', now);
export const buyDisplayUpgrade = (state, storeId, now = Date.now()) =>
  buyUpgrade(state, storeId, 'display', now);

export function upgradeCostFor(def, entry, kind) {
  const config = kind === 'storage' ? STORAGE_UPGRADES : DISPLAY_UPGRADES;
  const level = clamp(Math.round(entry?.[kind === 'storage' ? 'storageLevel' : 'displayLevel'] ?? 0), 0, config.maxLevel);
  return level >= config.maxLevel ? null : Math.round(def.cost * config.costFactor[level]);
}

/** Situação de um produto: ok | baixo | esgotado | bloqueado. */
export function productStatus(def, instance, entry, product) {
  if (!productUnlocked(instance, product)) return 'bloqueado';
  const qty = Math.max(0, finite(entry?.products?.[product.id]?.qty));
  if (qty <= 0) return 'esgotado';
  const target = productTargetQty(def, instance, entry, product,
    clamp(finite(entry?.auto?.targetRatio, 0.75), 0.1, 1));
  return qty < target * INVENTORY_CONFIG.lowRatio / 0.75 ? 'baixo' : 'ok';
}

/**
 * Relatório completo de estoque para o painel: geral, por loja, produtos,
 * pedidos, fornecedores, gastos e mais vendidos. `report` (economia) traz
 * as taxas reais por produto quando disponível.
 */
export function inventoryReport(state, report = null, now = Date.now()) {
  ensureAllStoreInventory(state, now);
  const inv = ensureInventoryState(state);
  const econByStore = new Map((report?.stores ?? []).map((s) => [s.storeId, s]));
  const stores = [];
  let totalUnits = 0; let lowCount = 0; let outCount = 0; let stockValue = 0;
  const allProducts = [];
  for (const instance of state.stores ?? []) {
    const def = storeDefById(instance.typeId);
    if (!isInventoryStore(def)) continue;
    const entry = ensureStoreInventory(state, instance, now);
    const space = storeStockSpace(state, instance);
    const econ = econByStore.get(instance.id);
    const basketRows = new Map((econ?.inventory?.rows ?? []).map((r) => [r.productId, r]));
    const products = storeProducts(state, def).map((product) => {
      const row = entry.products[product.id];
      const status = productStatus(def, instance, entry, product);
      const basket = basketRows.get(product.id);
      const consumption = basket?.potentialUnitsPerMin ?? finite(row.avgConsumptionPerMin);
      const targetQty = productTargetQty(def, instance, entry, product,
        clamp(finite(entry.auto.targetRatio, 0.75), 0.1, 1));
      const item = {
        productId: product.id, name: product.name, category: product.category,
        display: product.display, service: product.service, premium: product.premium,
        seasonal: Boolean(product.seasonal),
        unlockStoreLevel: product.unlockStoreLevel, status,
        qty: Math.max(0, finite(row.qty)),
        pendingQty: pendingQtyFor(state, instance.id, product.id),
        targetQty, space: product.space,
        price: finite(row.price, product.defaultPrice),
        effectivePrice: basket?.effectivePrice ?? finite(row.price, product.defaultPrice),
        defaultPrice: product.defaultPrice,
        unitCost: product.baseUnitCost,
        marginPerUnit: round2((basket?.effectivePrice ?? finite(row.price, product.defaultPrice)) - product.baseUnitCost),
        marginPercent: product.defaultPrice > 0
          ? Math.round((1 - product.costRatio) * 100) : 0,
        unitsPerMin: basket?.unitsPerMin ?? 0,
        consumptionPerMin: round2(consumption * 100) / 100,
        forecastMinutes: consumption > 0
          ? Math.floor(Math.max(0, finite(row.qty)) / consumption) : null,
        soldUnits: finite(row.soldUnits), soldRevenue: finite(row.soldRevenue),
        boughtUnits: finite(row.boughtUnits), boughtCost: finite(row.boughtCost),
        profit: round2(finite(row.soldRevenue) - finite(row.boughtCost)),
        storeId: instance.id, storeName: def.name,
      };
      if (status === 'baixo') lowCount += 1;
      if (status === 'esgotado') outCount += 1;
      totalUnits += item.qty;
      stockValue += item.qty * product.baseUnitCost;
      allProducts.push(item);
      return item;
    });
    const fillRatio = space.capacity > 0 ? clamp(space.used / space.capacity, 0, 1) : 0;
    stores.push({
      storeId: instance.id, typeId: def.id, name: def.name, kind: def.kind,
      category: def.category, level: instance.level ?? 1, floor: instance.floor ?? 0,
      products, fillRatio, space,
      auto: { ...entry.auto },
      storageLevel: entry.storageLevel ?? 0, displayLevel: entry.displayLevel ?? 0,
      storageCost: upgradeCostFor(def, entry, 'storage'),
      displayCost: upgradeCostFor(def, entry, 'display'),
      promo: entry.promo && entry.promo.endsAt > now ? { ...entry.promo } : null,
      history: [...entry.history].slice(-12).reverse(),
      salesPerMin: econ?.salesPerMin ?? 0,
      cogsPerMin: econ?.cogsPerMin ?? 0,
      unavailableShare: econ?.inventory?.unavailableShare ?? 0,
      lowCount: products.filter((p) => p.status === 'baixo').length,
      outCount: products.filter((p) => p.status === 'esgotado').length,
      efficiency: restockEfficiency(instance),
    });
  }
  const orders = [...inv.orders].sort((a, b) => b.orderedAt - a.orderedAt).map((order) => ({
    ...order,
    storeName: storeDefById((state.stores ?? []).find((s) => s.id === order.storeId)?.typeId)?.name ?? order.storeId,
    supplierName: supplierById(order.supplierId)?.name ?? order.supplierId,
    remainingMinutes: order.status === 'pendente'
      ? Math.max(0, Math.ceil((order.deliverAt - now) / 60000)) : 0,
  }));
  const suppliers = SUPPLIERS.map((supplier) => ({
    ...supplier,
    unlocked: supplierUnlocked(state, supplier),
    requirement: supplierRequirementLabel(supplier),
  }));
  return {
    stores, orders, suppliers,
    totals: {
      stores: stores.length,
      products: allProducts.length,
      totalUnits: Math.round(totalUnits),
      lowCount, outCount,
      stockValue: round2(stockValue),
      pendingOrders: orders.filter((o) => o.status === 'pendente').length,
      supplyCost: round2(inv.stats.supplyCost),
      productRevenue: round2(inv.stats.productRevenue),
      unitsSold: Math.round(inv.stats.unitsSold),
      lostRevenue: round2(inv.stats.lostRevenue),
    },
    bestSellers: [...allProducts].sort((a, b) => b.soldUnits - a.soldUnits).slice(0, 8),
    stats: { ...inv.stats },
    money: state.stats?.money ?? 0,
    spendable: spendableMoney(state),
  };
}

/** Alertas acionáveis (esgotado importante / reposição bloqueada), sem spam. */
export function inventoryAlerts(state, now = Date.now()) {
  const alerts = [];
  for (const instance of state.stores ?? []) {
    const def = storeDefById(instance.typeId);
    if (!isInventoryStore(def)) continue;
    const entry = storeInventoryEntry(state, instance.id);
    if (!entry) continue;
    const out = storeProducts(state, def).filter(
      (p) => productStatus(def, instance, entry, p) === 'esgotado',
    );
    const pending = (state.inventory?.orders ?? []).some(
      (o) => o.storeId === instance.id && o.status === 'pendente',
    );
    if (out.length && !pending) {
      alerts.push({
        id: `estoque-esgotado:${instance.id}`,
        storeId: instance.id, storeName: def.name, kind: 'esgotado',
        title: `${def.name} com produto esgotado`,
        detail: `${out.map((p) => p.name).join(', ')} sem estoque — vendas perdidas até repor.`,
        blockedReason: entry.auto?.blockedReason ?? null,
      });
    } else if (entry.auto?.blockedReason === 'sem-saldo') {
      alerts.push({
        id: `estoque-sem-saldo:${instance.id}`,
        storeId: instance.id, storeName: def.name, kind: 'sem-saldo',
        title: `Reposição de ${def.name} sem saldo`,
        detail: 'A reposição automática precisa de saldo livre para pedir mercadoria.',
        blockedReason: 'sem-saldo',
      });
    }
  }
  return alerts;
}

/**
 * Simulação de estoque na ausência (offline): consome pelas taxas reais ×
 * eficiência, entrega pedidos vencidos e repõe automaticamente dentro do
 * teto, pagando com o caixa disponível (saldo + lucro do período). Muta o
 * estado quando `apply` — a versão pura roda sobre uma cópia.
 */
export function simulateInventoryOffline(state, {
  minutes, efficiency, report, fromMs, now, availableCash, apply = false,
}) {
  const work = apply ? state : JSON.parse(JSON.stringify(state));
  ensureAllStoreInventory(work, fromMs);
  const result = {
    unitsSold: 0, lostRevenue: 0, supplyCost: 0, deliveries: 0, ordersPlaced: 0,
  };
  if (!(minutes > 0) || !report) return result;
  const stepMinutes = Math.max(1, Math.min(10, minutes / 60));
  let elapsed = 0;
  let cash = Math.max(0, finite(availableCash));
  while (elapsed < minutes - 1e-9) {
    const step = Math.min(stepMinutes, minutes - elapsed);
    const atMs = fromMs + Math.round((elapsed + step) * 60000);
    result.deliveries += processDeliveries(work, atMs).length;
    for (const storeEcon of report.stores) {
      if (!storeEcon.inventory?.rows?.length) continue;
      const instance = work.stores.find((s) => s.id === storeEcon.storeId);
      if (!instance) continue;
      const scaledRows = storeEcon.inventory.rows.map((row) => ({
        ...row,
        potentialUnitsPerMin: row.potentialUnitsPerMin * efficiency,
      }));
      const consumed = consumeInventory(work, instance, scaledRows, step, atMs);
      result.unitsSold += consumed.units;
      result.lostRevenue += consumed.lostRevenue;
    }
    // Reposição na ausência: paga do caixa do período, nunca além dele.
    const spendableBefore = spendableMoney(work);
    const placed = syncAutoRestock(work, atMs);
    const spent = Math.max(0, spendableBefore - spendableMoney(work));
    if (spent > cash) {
      // Sem caixa do período para tudo: desfaz o excesso devolvendo o
      // dinheiro e cancelando os pedidos mais recentes desta rodada.
      let excess = spent - cash;
      for (const order of [...placed].reverse()) {
        if (excess <= 0) break;
        const refund = Math.min(order.cost, excess);
        work.stats.money = round2(work.stats.money + refund);
        if (work.economy) {
          work.economy.totalSupplyCosts = round2(
            Math.max(0, (work.economy.totalSupplyCosts ?? 0) - refund),
          );
        }
        if (refund >= order.cost) {
          work.inventory.orders = work.inventory.orders.filter((o) => o !== order);
          work.inventory.stats.ordersPlaced -= 1;
          work.inventory.stats.autoOrders -= 1;
        }
        work.inventory.stats.supplyCost = round2(
          Math.max(0, work.inventory.stats.supplyCost - refund),
        );
        excess -= refund;
      }
      result.supplyCost += spent - (spent - cash);
      cash = 0;
    } else {
      result.supplyCost += spent;
      cash -= spent;
    }
    result.ordersPlaced += placed.length;
    elapsed += step;
  }
  result.deliveries += processDeliveries(work, now).length;
  result.unitsSold = round2(result.unitsSold);
  result.lostRevenue = round2(result.lostRevenue);
  result.supplyCost = round2(result.supplyCost);
  // Com apply, o dinheiro dos pedidos já saiu do saldo em placeOrder
  // (custo real registrado nas finanças); a recompensa offline pendente
  // credita o lucro operacional e o painel mostra o abastecimento pago.
  return result;
}

/** Saneia state.inventory do save (v20) ou migra save antigo com estoque inicial. */
export function sanitizeInventoryState(state, raw, now = Date.now()) {
  const inv = createInventoryState();
  state.inventory = inv;
  const rawStores = raw && typeof raw === 'object' && raw.stores && typeof raw.stores === 'object'
    ? raw.stores : {};
  for (const instance of state.stores ?? []) {
    const def = storeDefById(instance.typeId);
    if (!isInventoryStore(def)) continue;
    const entry = freshEntry(def, instance, now);
    const rawEntry = rawStores[instance.id];
    if (rawEntry && typeof rawEntry === 'object') {
      entry.storageLevel = clamp(Math.round(finite(rawEntry.storageLevel)), 0, STORAGE_UPGRADES.maxLevel);
      entry.displayLevel = clamp(Math.round(finite(rawEntry.displayLevel)), 0, DISPLAY_UPGRADES.maxLevel);
      if (rawEntry.auto && typeof rawEntry.auto === 'object') {
        entry.auto.enabled = rawEntry.auto.enabled !== false;
        entry.auto.minRatio = clamp(finite(rawEntry.auto.minRatio, 0.3), 0.05, 0.8);
        entry.auto.targetRatio = clamp(finite(rawEntry.auto.targetRatio, 0.75), 0.1, 1);
        entry.auto.maxRatio = clamp(finite(rawEntry.auto.maxRatio, 0.95), 0.1, 1);
        entry.auto.supplierId = supplierById(rawEntry.auto.supplierId)?.id ?? null;
        entry.auto.lastOrderAt = finite(rawEntry.auto.lastOrderAt);
      }
      if (rawEntry.promo && INVENTORY_CONFIG.promoDiscounts.includes(rawEntry.promo.discount)
        && finite(rawEntry.promo.endsAt) > now) {
        entry.promo = {
          discount: rawEntry.promo.discount,
          startedAt: finite(rawEntry.promo.startedAt, now),
          endsAt: Math.min(finite(rawEntry.promo.endsAt), now + 24 * 3600000),
        };
      }
      for (const product of knownProducts(def)) {
        const rawRow = rawEntry.products?.[product.id];
        if (!rawRow || typeof rawRow !== 'object') continue;
        if (!entry.products[product.id]) {
          entry.products[product.id] = {
            qty: 0, price: product.defaultPrice, soldUnits: 0, soldRevenue: 0,
            boughtUnits: 0, boughtCost: 0, avgConsumptionPerMin: 0, lastSoldAt: null,
          };
        }
        const row = entry.products[product.id];
        row.qty = clamp(round2(finite(rawRow.qty)), 0, 1e7);
        row.price = round2(clamp(finite(rawRow.price, product.defaultPrice),
          product.defaultPrice * INVENTORY_CONFIG.priceMinFactor,
          product.defaultPrice * INVENTORY_CONFIG.priceMaxFactor));
        row.soldUnits = clamp(round2(finite(rawRow.soldUnits)), 0, 1e12);
        row.soldRevenue = clamp(round2(finite(rawRow.soldRevenue)), 0, 1e15);
        row.boughtUnits = clamp(round2(finite(rawRow.boughtUnits)), 0, 1e12);
        row.boughtCost = clamp(round2(finite(rawRow.boughtCost)), 0, 1e15);
        row.avgConsumptionPerMin = clamp(round2(finite(rawRow.avgConsumptionPerMin)), 0, 1e6);
        row.lastSoldAt = Number.isFinite(rawRow.lastSoldAt) ? rawRow.lastSoldAt : null;
      }
      if (Array.isArray(rawEntry.history)) {
        entry.history = rawEntry.history
          .filter((h) => h && typeof h === 'object' && Number.isFinite(h.t))
          .slice(-INVENTORY_CONFIG.maxHistoryPerStore)
          .map((h) => ({
            t: h.t, kind: String(h.kind ?? '').slice(0, 16),
            units: round2(finite(h.units)), revenue: round2(finite(h.revenue)),
            cost: round2(finite(h.cost)),
          }));
      }
      // Capacidade nunca é estourada por save adulterado: corta o excesso.
      const space = storeStockSpace(state, instance, { includePending: false });
      if (space.used > space.capacity && space.used > 0) {
        const factor = space.capacity / space.used;
        for (const row of Object.values(entry.products)) {
          row.qty = Math.floor(row.qty * factor);
        }
      }
    }
    inv.stores[instance.id] = entry;
  }
  if (raw && Array.isArray(raw.orders)) {
    const seen = new Set();
    for (const rawOrder of raw.orders) {
      if (!rawOrder || typeof rawOrder !== 'object') continue;
      const instance = (state.stores ?? []).find((s) => s.id === rawOrder.storeId);
      const supplier = supplierById(rawOrder.supplierId);
      if (!instance || !supplier || typeof rawOrder.id !== 'string' || seen.has(rawOrder.id)) continue;
      seen.add(rawOrder.id);
      const def = storeDefById(instance.typeId);
      const validIds = new Set(knownProducts(def).map((p) => p.id));
      const items = {};
      let units = 0;
      for (const [pid, qty] of Object.entries(rawOrder.items ?? {})) {
        if (!validIds.has(pid)) continue;
        const clean = clamp(Math.floor(finite(qty)), 0, supplier.capacityPerOrder);
        if (clean > 0) { items[pid] = clean; units += clean; }
      }
      if (!units) continue;
      inv.orders.push({
        id: rawOrder.id.slice(0, 40),
        storeId: instance.id, supplierId: supplier.id, items, units,
        cost: clamp(round2(finite(rawOrder.cost)), 0, 1e12),
        orderedAt: finite(rawOrder.orderedAt, now),
        deliverAt: finite(rawOrder.deliverAt, now),
        leadMinutes: clamp(finite(rawOrder.leadMinutes, supplier.leadMinutes), 0, 10080),
        status: rawOrder.status === 'entregue' ? 'entregue' : 'pendente',
        auto: Boolean(rawOrder.auto),
        ...(rawOrder.status === 'entregue'
          ? { deliveredAt: finite(rawOrder.deliveredAt, now) } : {}),
      });
    }
    inv.orders = inv.orders.slice(-INVENTORY_CONFIG.maxOrdersKept * 2);
  }
  inv.nextOrderSeq = clamp(Math.round(finite(raw?.nextOrderSeq, 1)), 1, 1e9);
  if (raw?.stats && typeof raw.stats === 'object') {
    for (const key of Object.keys(inv.stats)) {
      inv.stats[key] = clamp(round2(finite(raw.stats[key])), 0, 1e15);
    }
  }
  return inv;
}
