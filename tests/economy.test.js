import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STORE_CATALOG, storeDefById } from '../src/data/catalog.js';
import { ECONOMY_CONFIG } from '../src/data/economyConfig.js';
import {
  accrueEconomy, computeEconomy, estimateCandidate, footTrafficPerMin,
  formatMoney, formatMoneyCompact, formatMoneyPerMin, ledgerTotals,
  productivityFor,
} from '../src/systems/economy.js';
import { buildStore } from '../src/systems/construction.js';
import { createInitialState as createEmptyInitialState, loadState, saveState } from '../src/state/gameState.js';

const approx = (actual, expected, tolerance = 0.51) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≈ ${expected}`);

/** Estado com as lojas pedidas (equipe base, nível 1) num instante fixo. */
function stateWith(typeIds, { money = 25000, mallLevel = 1, now = 1000000 } = {}) {
  const state = createInitialState(now);
  state.stats.money = money;
  state.stats.mallLevel = mallLevel;
  state.stores = typeIds.map((typeId, i) => ({
    id: `${typeId}-${i}`, typeId, lotId: `lote-${i}`, level: 1,
    employees: storeDefById(typeId).staffBase, builtAt: null,
  }));
  return state;
}

test('formatação abreviada: mil/mi/bi/tri e fronteiras', () => {
  assert.equal(formatMoneyCompact(0), 'R$ 0');
  assert.equal(formatMoneyCompact(999), 'R$ 999');
  assert.equal(formatMoneyCompact(1000), 'R$ 1 mil');
  assert.equal(formatMoneyCompact(1250), 'R$ 1,25 mil');
  assert.equal(formatMoneyCompact(25000), 'R$ 25 mil');
  assert.equal(formatMoneyCompact(999499), 'R$ 999,5 mil');
  assert.equal(formatMoneyCompact(999999), 'R$ 1 mi', 'fronteira promove de unidade');
  assert.equal(formatMoneyCompact(1000000), 'R$ 1 mi');
  assert.equal(formatMoneyCompact(1250000), 'R$ 1,25 mi');
  assert.equal(formatMoneyCompact(1000000000), 'R$ 1 bi');
  assert.equal(formatMoneyCompact(2500000000), 'R$ 2,5 bi');
  assert.equal(formatMoneyCompact(1e12), 'R$ 1 tri');
  assert.equal(formatMoneyCompact(-1500), '-R$ 1,5 mil');
  assert.equal(formatMoney(25000), 'R$ 25.000');
  assert.equal(formatMoney(-1234), '-R$ 1.234');
  assert.equal(formatMoneyPerMin(52.9), 'R$ 52,90/min');
  assert.equal(formatMoneyPerMin(1500), 'R$ 1,5 mil/min');
});

test('Café Aurora sozinho já dá lucro líquido visível por minuto', () => {
  const report = computeEconomy(stateWith(['cafeteria']));
  const cafe = report.stores[0];
  assert.ok(cafe.salesPerMin > 0 && cafe.rentPerMin > 0, 'vendas e aluguel separados');
  assert.ok(cafe.expensesPerMin > 0, 'despesas existem');
  assert.ok(cafe.netPerMin >= 40, `líquido ${cafe.netPerMin}/min é visível`);
  assert.ok(cafe.expensesPerMin < cafe.grossPerMin * 0.45, 'despesas não são punitivas');
  // Etapa 12: o líquido do shopping soma as lojas + o estacionamento pago
  // (complementar: bem abaixo do líquido da loja sozinha).
  approx(report.totals.netPerMin,
    cafe.netPerMin + report.totals.parkingPerMin - report.totals.administrationPerMin);
  approx(report.totals.netPerHour, report.totals.netPerMin * 60);
  assert.ok(report.totals.parkingPerMin > 0
    && report.totals.parkingPerMin < cafe.netPerMin * 0.15,
  `estacionamento complementar: ${report.totals.parkingPerMin}/min`);
});

test('lucro positivo em todos os cenários e lojas + estacionamento = total', () => {
  const scenarios = [
    ['cafeteria'],
    ['cafeteria', 'sorveteria'],
    ['cafeteria', 'hamburgueria', 'sorveteria'],
    ['cafeteria', 'restaurante', 'roupas'],
    ['cafeteria', 'sorveteria', 'hamburgueria', 'roupas', 'cosmeticos'],
    ['cafeteria', 'restaurante', 'roupas', 'hamburgueria', 'sorveteria'],
    ['cafeteria', 'acessorios', 'perfumaria', 'celulares', 'calcados'],
  ];
  for (const ids of scenarios) {
    const report = computeEconomy(stateWith(ids));
    assert.ok(report.totals.netPerMin > 0, ids.join('+'));
    const sumNet = report.stores.reduce((a, s) => a + s.netPerMin, 0);
    const sumGross = report.stores.reduce((a, s) => a + s.grossPerMin, 0);
    const sumExp = report.stores.reduce((a, s) => a + s.expensesPerMin, 0);
    approx(sumNet + report.totals.parkingPerMin - report.totals.administrationPerMin,
      report.totals.netPerMin, 0.001);
    // Etapa 20: bruto − despesas − custo de mercadoria = líquido verdadeiro.
    approx(sumGross + report.totals.parkingPerMin - sumExp
      - report.totals.cogsPerMin
      - report.totals.administrationPerMin, report.totals.netPerMin, 0.001);
    for (const store of report.stores) {
      assert.ok(store.netPerMin > 0, `${store.name} em ${ids.join('+')}`);
    }
  }
});

test('ritmo: com 3–4 lojas, a próxima loja junta em dezenas de minutos', () => {
  const three = computeEconomy(stateWith(['cafeteria', 'sorveteria', 'hamburgueria']));
  const minutesFor7000 = 7000 / three.totals.netPerMin;
  assert.ok(minutesFor7000 >= 15 && minutesFor7000 <= 60, `${minutesFor7000} min`);
  const four = computeEconomy(stateWith(['cafeteria', 'sorveteria', 'hamburgueria', 'roupas']));
  assert.ok(four.totals.netPerMin > three.totals.netPerMin, 'crescimento perceptível');
  // Payback de cada loja (estimativa a partir do início) sem inflação:
  // nem instantâneo, nem as 2h+ da receita demonstrativa antiga.
  const base = stateWith(['cafeteria']);
  for (const def of STORE_CATALOG) {
    const estimate = estimateCandidate(base, def.id);
    // Etapa 20: payback honesto inclui o custo de mercadoria da cesta.
    const payback = def.cost / estimate.economicNetPerMin;
    assert.ok(payback >= 30 && payback <= 130, `${def.name}: payback ${payback.toFixed(0)} min`);
  }
});

test('fatores: nível, funcionários, produtividade e clientes limitam a receita', () => {
  const base = stateWith(['cafeteria']);
  const baseNet = computeEconomy(base).stores[0].netPerMin;

  const leveled = stateWith(['cafeteria']);
  leveled.stores[0].level = 3;
  const leveledStore = computeEconomy(leveled).stores[0];
  assert.ok(leveledStore.salesPerMin > computeEconomy(base).stores[0].salesPerMin);
  assert.ok(leveledStore.rentPerMin > computeEconomy(base).stores[0].rentPerMin);
  assert.ok(leveledStore.netPerMin > baseNet);

  const understaffed = stateWith(['restaurante']);
  understaffed.stores[0].employees = 1;
  const full = computeEconomy(stateWith(['restaurante'])).stores[0];
  const under = computeEconomy(understaffed).stores[0];
  assert.ok(under.customersPerMin < full.customersPerMin, 'equipe curta atende menos');
  assert.ok(under.productivity < 1 && under.salesPerMin < full.salesPerMin);
  assert.ok(under.salariesPerMin < full.salariesPerMin, 'salário acompanha a equipe');

  assert.equal(productivityFor(3, 3), 1);
  assert.ok(productivityFor(6, 3) <= ECONOMY_CONFIG.productivity.cap);
  assert.ok(productivityFor(0, 3) >= ECONOMY_CONFIG.productivity.floor);

  // Mais lojas = mais fluxo de clientes no shopping.
  assert.ok(
    footTrafficPerMin(stateWith(['cafeteria', 'roupas', 'cosmeticos']))
      > footTrafficPerMin(stateWith(['cafeteria'])),
  );
  // Potencial é o teto físico/equipe, nunca menor que o atual.
  for (const store of computeEconomy(stateWith(['cafeteria', 'restaurante', 'roupas'])).stores) {
    assert.ok(store.potentialSalesPerMin >= store.salesPerMin - 0.001, store.name);
    assert.ok(store.customersPerMin <= store.capacityThroughputPerMin + 0.001, store.name);
    assert.ok(store.customersPerMin <= store.staffThroughputPerMin + 0.001, store.name);
  }
});

test('aluguel varia por categoria, nível e valor comercial, separado das vendas', () => {
  const report = computeEconomy(stateWith(['cafeteria', 'eletronicos'], { mallLevel: 2 }));
  const [cafe, tech] = report.stores;
  assert.ok(tech.rentPerMin > cafe.rentPerMin, 'loja mais valiosa paga mais aluguel');
  approx(
    tech.rentPerMin,
    tech.cost * ECONOMY_CONFIG.categories.tecnologia.rentRatePerMin, 0.001,
  );
  const leveled = stateWith(['cafeteria']);
  leveled.stores[0].level = 2;
  approx(
    computeEconomy(leveled).stores[0].rentPerMin,
    cafe.rentPerMin * 1.12, 0.001, // +12% de aluguel por nível (upgradesConfig)
  );
});

test('tick credita pelo tempo real, sem duplicar e sem ganho com relógio voltando', () => {
  const state = stateWith(['cafeteria'], { now: 1000000 });
  // Etapa 20: o caixa do tick é o líquido antes do abastecimento (o custo
  // de mercadoria sai nos pedidos); netPerMin já é o lucro verdadeiro.
  const netPerMin = computeEconomy(state).totals.cashNetPerMin;

  const first = accrueEconomy(state, 1000000 + 60000); // +1 minuto
  approx(first.net, netPerMin);
  approx(state.stats.money, 25000 + netPerMin);
  assert.equal(first.perStore.length, 1);
  // Por loja é só a loja; o estacionamento entra como linha própria.
  approx(first.perStore[0].net + first.parking - first.administration, netPerMin);
  assert.ok(first.parking > 0, 'receita do estacionamento creditada no tick');

  const duplicate = accrueEconomy(state, 1000000 + 60000); // mesmo instante
  assert.equal(duplicate.net, 0);
  approx(state.stats.money, 25000 + netPerMin);

  const rollback = accrueEconomy(state, 500000); // relógio voltou
  assert.equal(rollback.net, 0);
  approx(state.stats.money, 25000 + netPerMin);
  const afterRollback = accrueEconomy(state, 500000 + 60000);
  approx(afterRollback.net, netPerMin, 0.51);

  const totals = ledgerTotals(state.economy);
  approx(totals.totalRevenue, totals.totalSales + totals.totalRent + totals.totalParkingRevenue, 0.01);
  approx(totals.totalNetProfit, totals.totalRevenue - totals.totalExpenses, 0.01);
  approx(totals.totalNetProfit, netPerMin * 2, 0.02);
});

test('saldo nunca fica negativo, mesmo com despesas maiores que a receita', () => {
  const state = stateWith(['cafeteria'], { money: 0, now: 0 });
  state.stores[0].employees = 50; // folha salarial absurda de propósito
  const result = accrueEconomy(state, 60000);
  assert.ok(state.stats.money >= 0);
  assert.ok(result.expenses <= result.gross, 'só cobra o que existe');
  const totals = ledgerTotals(state.economy);
  approx(state.stats.money, totals.totalNetProfit, 0.02);
});

test('construir deduz pelo mesmo livro-caixa e a loja nova já fatura', () => {
  const state = stateWith(['cafeteria'], { now: 0 });
  const before = computeEconomy(state).totals.netPerMin;
  const built = buildStore(state, 'sorveteria', 'lote-2', 1000);
  assert.equal(built.ok, true);
  assert.equal(state.stats.money, 25000 - 5500);
  assert.equal(state.economy.totalConstruction, 5500);
  assert.equal(built.store.employees, 3);
  const after = computeEconomy(state).totals.cashNetPerMin;
  assert.ok(computeEconomy(state).totals.netPerMin > before, 'shopping fatura mais com a loja nova');
  const tick = accrueEconomy(state, 60000);
  assert.equal(tick.perStore.length, 2);
  approx(state.stats.money, 19500 + after);
});

test('recarregar não duplica ganho pelo tick online (ausência é do offline)', () => {
  const data = new Map();
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
  const state = stateWith(['cafeteria'], { now: 1000000 });
  accrueEconomy(state, 1060000); // 1 minuto jogando
  const moneyAfterMinute = state.stats.money;
  saveState(storage, state);

  // "Reabre" muito depois: saldo igual, sem salto de ausência.
  const loaded = loadState(storage);
  approx(loaded.stats.money, moneyAfterMinute, 0.001);
  const tick = accrueEconomy(loaded, Date.now());
  assert.ok(tick.elapsedMs < 5000, 'marco parte do carregamento, não da ausência');
});

test('estimativa do menu é a economia real da loja se ela abrir agora', () => {
  const state = stateWith(['cafeteria']);
  const estimate = estimateCandidate(state, 'hamburgueria');
  assert.ok(estimate.netPerMin > 0 && estimate.salesPerMin > 0);
  buildStore(state, 'hamburgueria', 'lote-2');
  const actual = computeEconomy(state).stores.find((s) => s.typeId === 'hamburgueria');
  approx(actual.netPerMin, estimate.netPerMin, 0.001);
  approx(actual.salesPerMin, estimate.salesPerMin, 0.001);
  // Loja já construída: estimativa é o valor atual dela.
  approx(estimateCandidate(state, 'cafeteria').netPerMin,
    computeEconomy(state).stores[0].netPerMin, 0.001);
});

import { initialStores } from '../src/systems/construction.js';
// Fixture pré-Etapa 21: mundo com Café Aurora já construído (save veterano).
// O jogo novo de verdade nasce vazio — isso é testado em career/gameState.
function createInitialState(now) {
  const state = createEmptyInitialState(now);
  state.stores.push(...initialStores());
  return state;
}

