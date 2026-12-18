// Etapa 20 — produtos, estoque e abastecimento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STORE_CATALOG, storeDefById } from '../src/data/catalog.js';
import {
  CATEGORY_SUPPLY, SUPPLIERS, productsForType, supplierById,
} from '../src/data/productsConfig.js';
import { createInitialState as createEmptyInitialState, sanitizeState, SAVE_VERSION } from '../src/state/gameState.js';
import { buildStore } from '../src/systems/construction.js';
import { accrueEconomy, computeEconomy, ledgerTotals } from '../src/systems/economy.js';
import {
  bestSupplierFor, buyDisplayUpgrade, buyStorageUpgrade, inventoryAlerts,
  inventoryReport, placeOrder, processDeliveries, setAutoRestock,
  setProductPrice, startStorePromo, storeInventoryEntry, supplierUnlocked,
  syncAutoRestock,
} from '../src/systems/inventory.js';
import {
  collectOfflineEarnings, prepareOfflineAbsence,
} from '../src/systems/offline.js';
import { metricValue } from '../src/systems/missions.js';
import { nextObjective } from '../src/systems/guidance.js';

const NOW = Date.UTC(2026, 11, 18, 12, 0, 0);
const MIN = 60000;
const approx = (actual, expected, tol = 0.02, msg = '') => {
  assert.ok(Math.abs(actual - expected) <= tol,
    `${msg} esperado ~${expected}, veio ${actual}`);
};

function richState() {
  const state = createInitialState(NOW);
  state.stats.money = 500000;
  return state;
}

test('catálogo de produtos: toda loja vende produtos próprios, atração vende ingresso', () => {
  let total = 0;
  for (const def of STORE_CATALOG) {
    const products = productsForType(def);
    total += products.length;
    if (products.length) {
      assert.ok(products.length >= 4, def.id);
      for (const product of products) {
        assert.ok(product.name && product.defaultPrice > 0, product.id);
        assert.ok(product.baseUnitCost > 0 && product.baseUnitCost < product.defaultPrice);
        assert.ok(product.space > 0 && product.unitsPerCustomer > 0);
      }
      // Cesta decompõe o ticket: Σ unidades × preço = ticket × basketFactor.
      const basket = products.reduce(
        (sum, p) => sum + p.unitsPerCustomer * p.defaultPrice, 0,
      );
      approx(basket, def.avgTicket * CATEGORY_SUPPLY[def.category].basketFactor,
        def.avgTicket * 0.02, `${def.id} cesta`);
    }
  }
  assert.equal(total, 132, '132 produtos no catálogo');
  assert.equal(productsForType(storeDefById('cinema')).length, 0);
  assert.equal(productsForType(storeDefById('academia')).length, 0);
  assert.equal(SUPPLIERS.length, 8);
});

test('construir loja desbloqueia produtos com estoque inicial e reposição ligada', () => {
  const state = richState();
  const built = buildStore(state, 'roupas', 'lote-2', NOW);
  assert.equal(built.ok, true);
  const entry = storeInventoryEntry(state, built.store.id);
  assert.ok(entry, 'entrada de estoque criada');
  assert.equal(entry.auto.enabled, true);
  const products = productsForType(storeDefById('roupas'));
  assert.ok(entry.products[products[0].id].qty > 0, 'estoque inicial incluso');
  assert.equal(entry.products[products[3].id].qty, 0, 'premium bloqueado sem estoque');
  const report = inventoryReport(state, computeEconomy(state), NOW);
  const store = report.stores.find((s) => s.storeId === built.store.id);
  assert.equal(store.products.length, 4);
  assert.equal(store.products[3].status, 'bloqueado');
  // Nível 3 desbloqueia o premium.
  built.store.level = 3;
  const after = inventoryReport(state, computeEconomy(state), NOW);
  assert.notEqual(
    after.stores.find((s) => s.storeId === built.store.id).products[3].status,
    'bloqueado',
  );
});

test('comprar de fornecedor cobra uma vez e entrega após o prazo', () => {
  const state = richState();
  const cafe = state.stores[0];
  const product = productsForType(storeDefById('cafeteria'))[0];
  const entry = storeInventoryEntry(state, cafe.id);
  entry.products[product.id].qty = 10;
  const moneyBefore = state.stats.money;
  const result = placeOrder(state, {
    storeId: cafe.id, supplierId: 'distribuidora-praca',
    items: { [product.id]: 40 },
  }, NOW);
  assert.equal(result.ok, true);
  assert.ok(result.cost > 0);
  approx(state.stats.money, moneyBefore - result.cost);
  approx(ledgerTotals(state.economy).totalSupplyCosts, result.cost);
  assert.ok(state.finance.events.some((e) => e.category === 'estoque'),
    'custo no histórico financeiro');
  // Antes do prazo: nada entregue. Depois: entrega uma vez só.
  assert.equal(processDeliveries(state, NOW + 2 * MIN).length, 0);
  assert.equal(entry.products[product.id].qty, 10);
  const delivered = processDeliveries(state, result.order.deliverAt + 1);
  assert.equal(delivered.length, 1);
  assert.equal(entry.products[product.id].qty, 50);
  assert.equal(processDeliveries(state, result.order.deliverAt + 2 * MIN).length, 0,
    'entrega idempotente');
  assert.equal(entry.products[product.id].qty, 50);
  approx(state.stats.money, moneyBefore - result.cost, 0.01, 'sem cobrança duplicada');
});

test('visitantes vendem produtos: estoque consome e receita é da cesta', () => {
  const state = createInitialState(NOW);
  const before = computeEconomy(state);
  const cafeEcon = before.stores[0];
  assert.ok(cafeEcon.inventory.rows.length >= 3);
  const entry = storeInventoryEntry(state, 'cafe-aurora');
  const qtyBefore = Object.values(entry.products).reduce((s, r) => s + r.qty, 0);
  const result = accrueEconomy(state, NOW + 5 * MIN);
  const qtyAfter = Object.values(entry.products).reduce((s, r) => s + r.qty, 0);
  assert.ok(qtyAfter < qtyBefore, 'estoque consumido pelas vendas');
  assert.ok(result.unitsSold > 0);
  approx(result.sales, cafeEcon.salesPerMin * 5, cafeEcon.salesPerMin * 0.05,
    'receita = cesta de produtos, sem receita genérica somada');
  assert.ok(state.inventory.stats.productRevenue > 0);
  assert.ok(metricValue(state, 'productsSold') > 0);
});

test('esgotar produto para a venda dele, perde oportunidade e alerta', () => {
  const state = createInitialState(NOW);
  const entry = storeInventoryEntry(state, 'cafe-aurora');
  for (const row of Object.values(entry.products)) row.qty = 0;
  entry.auto.enabled = false;
  const econ = computeEconomy(state);
  assert.equal(econ.stores[0].salesPerMin, 0, 'sem estoque, sem venda');
  assert.ok(econ.stores[0].satisfaction < 73, 'satisfação cai com prateleira vazia');
  const result = accrueEconomy(state, NOW + 3 * MIN);
  assert.equal(result.sales, 0);
  assert.ok(result.lostRevenue > 0, 'oportunidade perdida registrada');
  for (const row of Object.values(entry.products)) assert.ok(row.qty >= 0);
  const alerts = inventoryAlerts(state, NOW);
  assert.ok(alerts.some((a) => a.storeId === 'cafe-aurora'));
  const objective = nextObjective(state, null, NOW);
  assert.equal(objective.route, 'estoque', 'guia aponta o esgotado');
});

test('reposição automática pede abaixo do mínimo e respeita saldo/capacidade', () => {
  const state = richState();
  const entry = storeInventoryEntry(state, 'cafe-aurora');
  for (const row of Object.values(entry.products)) row.qty = 1;
  const placed = syncAutoRestock(state, NOW);
  assert.equal(placed.length, 1, 'pedido automático feito');
  assert.equal(placed[0].auto, true);
  assert.ok(placed[0].cost > 0, 'nunca gratuita');
  // Sem saldo: não pede fiado, registra bloqueio.
  const broke = createInitialState(NOW);
  broke.stats.money = 0;
  const brokeEntry = storeInventoryEntry(broke, 'cafe-aurora');
  for (const row of Object.values(brokeEntry.products)) row.qty = 0;
  assert.equal(syncAutoRestock(broke, NOW).length, 0);
  assert.equal(brokeEntry.auto.blockedReason, 'sem-saldo');
  assert.ok(broke.stats.money >= 0);
  // Desligada: não pede.
  const off = richState();
  setAutoRestock(off, 'cafe-aurora', { enabled: false }, NOW);
  for (const row of Object.values(storeInventoryEntry(off, 'cafe-aurora').products)) row.qty = 0;
  assert.equal(syncAutoRestock(off, NOW).length, 0);
});

test('custos e lucros no financeiro: abastecimento é despesa, venda é receita', () => {
  const state = richState();
  accrueEconomy(state, NOW + 30 * MIN);
  const totals = ledgerTotals(state.economy);
  assert.ok(totals.totalSales > 0);
  assert.ok(totals.totalSupplyCosts > 0, 'reposição automática pagou fornecedor');
  approx(totals.totalNetProfit, totals.totalRevenue - totals.totalExpenses, 0.01);
  assert.ok(state.finance.events.some((e) => e.category === 'estoque' && e.amount < 0));
  const econ = computeEconomy(state);
  assert.ok(econ.totals.cogsPerMin > 0);
  approx(econ.totals.netPerMin, econ.totals.cashNetPerMin - econ.totals.cogsPerMin, 0.001,
    'líquido verdadeiro = caixa − mercadoria');
});

test('preço influencia demanda e promoção corta preço sem duplicar bônus', () => {
  const state = createInitialState(NOW);
  const base = computeEconomy(state).stores[0];
  const product = productsForType(storeDefById('cafeteria'))[1];
  const row = (store) => store.inventory.rows.find((r) => r.productId === product.id);
  setProductPrice(state, 'cafe-aurora', product.id, product.defaultPrice * 2, NOW);
  const expensive = computeEconomy(state).stores[0];
  assert.ok(row(expensive).potentialUnitsPerMin < row(base).potentialUnitsPerMin,
    'preço maior, demanda menor');
  setProductPrice(state, 'cafe-aurora', product.id, product.defaultPrice, NOW);
  const promo = startStorePromo(state, 'cafe-aurora', 0.2, NOW);
  assert.equal(promo.ok, true);
  const promoted = computeEconomy(state).stores[0];
  approx(row(promoted).effectivePrice, product.defaultPrice * 0.8, 0.01);
  assert.ok(row(promoted).potentialUnitsPerMin > row(base).potentialUnitsPerMin,
    'promoção aumenta a demanda pelo preço');
});

test('fornecedores desbloqueiam com a evolução e têm preço/prazo próprios', () => {
  const state = createInitialState(NOW);
  assert.equal(supplierUnlocked(state, supplierById('distribuidora-praca')), true);
  assert.equal(supplierUnlocked(state, supplierById('premium-imports')), false);
  assert.equal(bestSupplierFor(state, 'alimentacao').id, 'distribuidora-praca');
  state.stats.mallLevel = 7;
  state.reputation.score = 60;
  assert.equal(supplierUnlocked(state, supplierById('premium-imports')), true);
  const blocked = placeOrder(createInitialState(NOW), {
    storeId: 'cafe-aurora', supplierId: 'premium-imports',
    items: { [productsForType(storeDefById('cafeteria'))[0].id]: 10 },
  }, NOW);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'fornecedor-bloqueado');
});

test('fechar e voltar: offline vende, repõe e entrega dentro do teto', () => {
  const state = richState();
  const entry = storeInventoryEntry(state, 'cafe-aurora');
  const qtyBefore = Object.values(entry.products).reduce((s, r) => s + r.qty, 0);
  const moneyBefore = state.stats.money;
  const prepared = prepareOfflineAbsence(state, NOW, NOW + 60 * MIN, 'retorno');
  assert.equal(prepared.status, 'pending');
  assert.ok(prepared.pending.unitsSold > 0, 'vendeu na ausência');
  assert.ok(prepared.pending.supplyCost > 0, 'repôs na ausência pagando');
  const qtyAfter = Object.values(entry.products).reduce((s, r) => s + r.qty, 0);
  assert.ok(qtyAfter !== qtyBefore, 'estoque mexeu na ausência');
  for (const row of Object.values(entry.products)) assert.ok(row.qty >= 0);
  const collected = collectOfflineEarnings(state, NOW + 60 * MIN);
  assert.equal(collected.ok, true);
  approx(state.stats.money,
    moneyBefore - prepared.pending.supplyCost + prepared.pending.net, 0.05,
    'sem receita/despesa duplicada no retorno');
  assert.equal(collectOfflineEarnings(state, NOW + 60 * MIN).ok, false);
});

test('estoque e pedidos preservados no save v20; save antigo migra abastecido', () => {
  assert.equal(SAVE_VERSION, 22);
  const state = richState();
  const product = productsForType(storeDefById('cafeteria'))[0];
  placeOrder(state, {
    storeId: 'cafe-aurora', supplierId: 'distribuidora-praca',
    items: { [product.id]: 25 },
  }, NOW);
  setProductPrice(state, 'cafe-aurora', product.id, product.defaultPrice * 1.5, NOW);
  const raw = JSON.parse(JSON.stringify(state));
  const loaded = sanitizeState(raw, NOW + MIN);
  assert.equal(loaded.version, 22);
  assert.equal(loaded.inventory.orders.length, 1, 'pedido pendente preservado');
  assert.equal(loaded.inventory.orders[0].status, 'pendente');
  approx(
    loaded.inventory.stores['cafe-aurora'].products[product.id].price,
    product.defaultPrice * 1.5, 0.01, 'preço preservado',
  );
  // Save v19 sem inventory: migra com estoque inicial e reposição ligada.
  const old = JSON.parse(JSON.stringify(state));
  old.version = 19;
  delete old.inventory;
  const migrated = sanitizeState(old, NOW);
  const entry = migrated.inventory.stores['cafe-aurora'];
  assert.ok(entry && entry.auto.enabled);
  assert.ok(Object.values(entry.products).some((r) => r.qty > 0));
  assert.equal(migrated.stats.money, state.stats.money, 'sem custo retroativo');
  // Save adulterado: estoque negativo/absurdo é saneado.
  const tampered = JSON.parse(JSON.stringify(state));
  tampered.inventory.stores['cafe-aurora'].products[product.id].qty = -50;
  const clean = sanitizeState(tampered, NOW);
  assert.ok(clean.inventory.stores['cafe-aurora'].products[product.id].qty >= 0);
});

test('melhorias de armazenamento e exposição têm custo e efeito reais', () => {
  const state = richState();
  const before = inventoryReport(state, computeEconomy(state), NOW).stores[0];
  const storage = buyStorageUpgrade(state, 'cafe-aurora', NOW);
  assert.equal(storage.ok, true);
  const after = inventoryReport(state, computeEconomy(state), NOW).stores[0];
  assert.ok(after.space.capacity > before.space.capacity, 'capacidade maior');
  const salesBefore = computeEconomy(state).stores[0].salesPerMin;
  const display = buyDisplayUpgrade(state, 'cafe-aurora', NOW);
  assert.equal(display.ok, true);
  assert.ok(computeEconomy(state).stores[0].salesPerMin > salesBefore,
    'exposição aumenta a demanda');
});

import { initialStores } from '../src/systems/construction.js';
// Fixture pré-Etapa 21: mundo com Café Aurora já construído (save veterano).
// O jogo novo de verdade nasce vazio — isso é testado em career/gameState.
function createInitialState(now) {
  const state = createEmptyInitialState(now);
  state.stores.push(...initialStores());
  const loaded = sanitizeState(JSON.parse(JSON.stringify(state)));
  if (Number.isFinite(now)) {
    loaded.economy.lastAccrualAt = now;
    loaded.economy.lastSeenAt = now;
    if (loaded.offline) loaded.offline.lastAccessAt = now;
  }
  return loaded;
}

