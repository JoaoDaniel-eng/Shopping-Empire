// Prompt 10 — ganhos offline: cálculo real, teto progressivo, eficiência
// por equipe/gerente, painel de retorno, coleta única, segundo plano,
// migração sem ganho retroativo e saneamento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ECONOMY_CONFIG } from '../src/data/economyConfig.js';
import {
  createInitialState as createEmptyInitialState, sanitizeState, saveState, loadState,
} from '../src/state/gameState.js';
import { computeEconomy, ledgerTotals } from '../src/systems/economy.js';
import {
  buyOfflineUpgrade, calculateOfflineEarnings, collectOfflineEarnings,
  formatOfflineDuration, offlineCapHours, offlineEfficiencyReport,
  offlineReport, prepareOfflineAbsence, prepareOfflineReturn,
} from '../src/systems/offline.js';
import { claimMissionReward, missionReport } from '../src/systems/missions.js';

const HOUR = 3600000;
const MIN = 60000;
const approx = (actual, expected, tolerance = 0.51) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≈ ${expected}`);

function automateCafe(state, managerLevel = 1) {
  const cafe = state.stores[0];
  cafe.staff.push(
    { id: 'ven-1', name: 'Vendedora', role: 'vendedor', level: 1, hiredAt: null },
    { id: 'sup-1', name: 'Supervisora', role: 'supervisor', level: 1, hiredAt: null },
    {
      id: 'ger-1', name: 'Marina Duarte', role: 'gerente', level: managerLevel,
      managerId: 'marina-duarte', specialty: 'vendas', hiredAt: null,
    },
  );
  cafe.employees = cafe.staff.length;
  return cafe;
}

test('configuração: teto 2h→4h→6h→8h→12h→24h, custos progressivos, painel e carência', () => {
  const off = ECONOMY_CONFIG.offline;
  assert.equal(off.enabled, true);
  assert.deepEqual([...off.capHoursByLevel], [2, 4, 6, 8, 12, 24]);
  assert.equal(off.capUpgradeCosts.length, 5);
  assert.equal(off.efficiencyUpgradeCosts.length, 5);
  for (const costs of [off.capUpgradeCosts, off.efficiencyUpgradeCosts]) {
    for (let i = 1; i < costs.length; i++) assert.ok(costs[i] > costs[i - 1]);
  }
  assert.equal(off.panelMinMs, 5 * MIN);
  assert.equal(off.backgroundGraceMs, 2 * MIN);
  assert.ok(off.baseEfficiency >= 0.45 && off.baseEfficiency <= 0.55);
  assert.ok(off.efficiencyCap < 1, 'ausência nunca rende como presença');
});

test('cálculo de 1h: decomposição honesta a partir da economia real', () => {
  const state = createInitialState(0);
  const econ = computeEconomy(state);
  const calc = calculateOfflineEarnings(state, 0, HOUR);
  assert.equal(calc.absenceMs, HOUR);
  assert.equal(calc.countedMs, HOUR);
  assert.equal(calc.capped, false);
  // Café com equipe base: 50% base + 5 pontos de equipe = 55%.
  approx(calc.efficiency, 0.55, 0.001);
  approx(calc.gross, econ.totals.grossPerMin * 60);
  approx(calc.expenses, econ.totals.expensesPerMin * 60);
  approx(calc.netOnline, econ.totals.cashNetPerMin * 60);
  approx(calc.net, calc.netOnline * 0.55);
  assert.ok(calc.net > 0 && calc.net < calc.netOnline, 'relevante, mas presente rende mais');
  // A decomposição fecha: bruta − despesas − ajuste = lucro final.
  approx(calc.gross - calc.expenses - calc.efficiencyAdjustment, calc.net);
  // Componentes proporcionais: vendas + aluguel + estacionamento − despesas = lucro.
  approx(
    calc.sales + calc.rent + calc.parking - calc.salaries - calc.maintenance - calc.operational,
    calc.net,
  );
  approx(calc.customersServed, econ.totals.customersPerMin * 60 * 0.55);
  assert.equal(state.stats.money, 25000, 'cálculo puro não credita nada');
});

test('teto inicial de 2h: 9h fora contabiliza 2h e diz que atingiu o teto', () => {
  const state = createInitialState(0);
  const calc = calculateOfflineEarnings(state, 0, 9 * HOUR);
  assert.equal(calc.absenceMs, 9 * HOUR);
  assert.equal(calc.countedMs, 2 * HOUR);
  assert.equal(calc.capped, true);
  assert.equal(calc.capHours, 2);
  const twoHours = calculateOfflineEarnings(state, 0, 2 * HOUR);
  approx(calc.net, twoHours.net, 0.001);
});

test('trilha do teto: cada compra sobe o limite e cobra o custo progressivo', () => {
  const state = createInitialState(0);
  state.stats.money = 1000000;
  const expectedHours = [4, 6, 8, 12, 24];
  let spent = 0;
  for (const hours of expectedHours) {
    const result = buyOfflineUpgrade(state, 'cap');
    assert.equal(result.ok, true);
    assert.equal(result.capHours, hours);
    assert.equal(offlineCapHours(state), hours);
    spent += result.cost;
    const calc = calculateOfflineEarnings(state, 0, 72 * HOUR);
    assert.equal(calc.countedMs, hours * HOUR);
  }
  assert.equal(state.stats.money, 1000000 - spent);
  assert.equal(ledgerTotals(state.economy).totalOfflineUpgrades, spent);
  const maxed = buyOfflineUpgrade(state, 'cap');
  assert.equal(maxed.ok, false);
  assert.equal(maxed.reason, 'nivel-maximo');
  assert.equal(state.stats.money, 1000000 - spent, 'nível máximo não cobra');
});

test('eficiência: sem equipe rende menos, automatizada com gerente rende mais', () => {
  const unstaffed = createInitialState(0);
  unstaffed.stores[0].staff = [];
  unstaffed.stores[0].employees = 0;
  const unstaffedEff = offlineEfficiencyReport(unstaffed).efficiency;
  approx(unstaffedEff, 0.3, 0.001); // 50 − 20, mas continua funcionando
  assert.ok(calculateOfflineEarnings(unstaffed, 0, HOUR).net >= 0);

  const base = createInitialState(0);
  approx(offlineEfficiencyReport(base).efficiency, 0.55, 0.001);

  const automated = createInitialState(0);
  automateCafe(automated, 1);
  // 50 base + 5 equipe + 10 automação + 5 gerente = 70%.
  approx(offlineEfficiencyReport(automated).efficiency, 0.7, 0.001);

  const managerLevel4 = createInitialState(0);
  automateCafe(managerLevel4, 4);
  // Gerente nível 4: +3 pontos extras (teto do bônus de nível).
  approx(offlineEfficiencyReport(managerLevel4).efficiency, 0.73, 0.001);
});

test('trilha de eficiência: +4 pontos por nível, teto absoluto de 85%', () => {
  const state = createInitialState(0);
  state.stats.money = 1000000;
  automateCafe(state, 5);
  const before = offlineEfficiencyReport(state).efficiency;
  const first = buyOfflineUpgrade(state, 'efficiency');
  assert.equal(first.ok, true);
  approx(offlineEfficiencyReport(state).efficiency, before + 0.04, 0.001);
  for (let i = 0; i < 4; i++) assert.equal(buyOfflineUpgrade(state, 'efficiency').ok, true);
  const report = offlineEfficiencyReport(state);
  assert.equal(report.efficiency, ECONOMY_CONFIG.offline.efficiencyCap);
  assert.ok(report.capAdjustment < 0, 'o teto corta o excedente');
  assert.equal(buyOfflineUpgrade(state, 'efficiency').reason, 'nivel-maximo');
});

test('compra sem saldo ou trilha inválida não cobra nada', () => {
  const state = createInitialState(0);
  state.stats.money = 100;
  const result = buyOfflineUpgrade(state, 'cap');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'sem-saldo');
  assert.equal(state.stats.money, 100);
  assert.equal(state.offline.capLevel, 0);
  assert.equal(buyOfflineUpgrade(state, 'outra').ok, false);
  assert.equal(state.stats.money, 100);
});

test('retorno após 1h: pendente única, coleta credita uma vez só', () => {
  const state = createInitialState(0);
  const moneyBefore = state.stats.money;
  const result = prepareOfflineReturn(state, 0);
  assert.equal(result.status, 'none', 'sem ausência, sem recompensa');

  state.offline.lastAccessAt = 0;
  const prepared = prepareOfflineAbsence(state, 0, HOUR, 'retorno');
  assert.equal(prepared.status, 'pending');
  assert.equal(prepared.showPanel, true);
  assert.equal(prepared.created, true);
  assert.ok(prepared.pending.net > 0);
  // Etapa 20: a recompensa ainda não creditou, mas a reposição feita na
  // ausência já foi paga de verdade (pedido ao fornecedor).
  approx(state.stats.money, moneyBefore - (prepared.pending.supplyCost ?? 0), 0.01,
    'pendente ainda não creditou; abastecimento da ausência já pago');

  const customersBefore = state.missions.stats.customersServed;
  const collected = collectOfflineEarnings(state, HOUR);
  assert.equal(collected.ok, true);
  approx(state.stats.money, moneyBefore - (prepared.pending.supplyCost ?? 0) + prepared.pending.net);
  approx(ledgerTotals(state.economy).totalOfflineEarnings, prepared.pending.net);
  approx(
    state.missions.stats.customersServed,
    customersBefore + prepared.pending.customersServed,
  );
  assert.equal(state.missions.stats.offlineCollections, 1);
  approx(state.missions.stats.offlineEarnings, prepared.pending.net);
  assert.equal(state.offline.pending, null);

  const again = collectOfflineEarnings(state, HOUR);
  assert.equal(again.ok, false, 'clique duplo não duplica');
  approx(state.stats.money, moneyBefore - (prepared.pending.supplyCost ?? 0) + prepared.pending.net);
});

test('fechar sem coletar: reabrir mantém a mesma recompensa, sem somar', () => {
  const data = new Map();
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
  const state = createInitialState(0);
  const prepared = prepareOfflineAbsence(state, 0, 9 * HOUR, 'retorno');
  assert.equal(prepared.pending.capped, true);
  saveState(storage, state);

  // Reabre 3 dias depois sem ter coletado: mesma pendente, mesmo valor.
  const raw = JSON.parse(data.get('shopping-empire-save'));
  const loaded = sanitizeState(raw, 9 * HOUR + 3 * 24 * HOUR);
  assert.ok(loaded.offline.pending);
  assert.equal(loaded.offline.pending.id, prepared.pending.id);
  approx(loaded.offline.pending.net, prepared.pending.net, 0.001);
  const again = prepareOfflineReturn(loaded, 9 * HOUR + 3 * 24 * HOUR);
  assert.equal(again.status, 'pending');
  assert.equal(again.created, false);
  approx(again.pending.net, prepared.pending.net, 0.001);

  const moneyBefore = loaded.stats.money;
  assert.equal(collectOfflineEarnings(loaded, 9 * HOUR + 3 * 24 * HOUR).ok, true);
  approx(loaded.stats.money, moneyBefore + prepared.pending.net);
  assert.equal(collectOfflineEarnings(loaded).ok, false);
  void loadState;
});

test('ausência curta credita em silêncio; recarregamento rápido não credita', () => {
  const state = createInitialState(0);
  const moneyBefore = state.stats.money;
  const silent = prepareOfflineAbsence(state, 0, 3 * MIN, 'retorno');
  assert.equal(silent.status, 'collected-silent');
  assert.equal(silent.showPanel, false);
  assert.ok(silent.collected.net > 0);
  approx(state.stats.money, moneyBefore - (silent.collected.supplyCost ?? 0) + silent.collected.net);
  assert.equal(state.offline.pending, null);

  const quick = prepareOfflineAbsence(state, 3 * MIN, 3 * MIN + 10000, 'retorno');
  assert.equal(quick.status, 'none');
  approx(state.stats.money, moneyBefore - (silent.collected.supplyCost ?? 0) + silent.collected.net);
});

test('relógio voltando, futuro e ausência absurda são validados', () => {
  const state = createInitialState(10 * HOUR);
  const moneyBefore = state.stats.money;
  const rollback = prepareOfflineAbsence(state, 10 * HOUR, 5 * HOUR, 'retorno');
  assert.equal(rollback.status, 'clock-adjusted');
  assert.equal(state.stats.money, moneyBefore);
  assert.equal(state.offline.lastAccessAt, 5 * HOUR);

  const absurd = calculateOfflineEarnings(state, 0, 10 * 365 * 24 * HOUR);
  assert.equal(absurd.absenceMs, ECONOMY_CONFIG.offline.maxAbsenceMs);
  assert.equal(absurd.countedMs, 2 * HOUR, 'ganho limitado pelo teto');
  assert.equal(absurd.clockAdjusted, true);

  const raw = JSON.parse(JSON.stringify(createInitialState(0)));
  raw.offline.lastAccessAt = 9999999999999; // futuro
  const loaded = sanitizeState(raw, 50000);
  assert.equal(loaded.offline.lastAccessAt, 50000);
  assert.equal(loaded.offline.pending, null);
});

test('segundo plano longo segue a regra offline (ausência explícita)', () => {
  const state = createInitialState(0);
  const result = prepareOfflineAbsence(state, 0, 30 * MIN, 'segundo-plano');
  assert.equal(result.status, 'pending');
  assert.equal(result.pending.source, 'segundo-plano');
  assert.equal(result.pending.countedMs, 30 * MIN);
  assert.ok(result.pending.efficiency < 1, 'não credita 100% escondido');
  // A carência de troca rápida é configuração do main (visibilitychange).
  assert.equal(ECONOMY_CONFIG.offline.backgroundGraceMs, 2 * MIN);
});

test('migração v8 → v14: sem ganho retroativo pelo tempo anterior', () => {
  const raw = JSON.parse(JSON.stringify(createInitialState(0)));
  raw.version = 8;
  delete raw.offline;
  raw.economy.lastSeenAt = 0;
  raw.updatedAt = 0;
  const now = 7 * 24 * HOUR;
  const loaded = sanitizeState(raw, now);
  assert.equal(loaded.version, 23);
  assert.equal(loaded.offline.lastAccessAt, now);
  assert.equal(loaded.offline.pending, null);
  assert.equal(loaded.offline.capLevel, 0);
  const moneyBefore = loaded.stats.money;
  const result = prepareOfflineReturn(loaded, now);
  assert.equal(result.status, 'none');
  assert.equal(loaded.stats.money, moneyBefore, 'nada retroativo creditado');
});

test('save adulterado: pendente limitada ao que o shopping produziria no teto', () => {
  const raw = JSON.parse(JSON.stringify(createInitialState(0)));
  raw.offline.pending = {
    id: 'fraude', source: 'retorno', createdAt: 0, fromAt: 0, toAt: 999 * HOUR,
    absenceMs: 999 * HOUR, countedMs: 999 * HOUR, capHours: 999, capped: false,
    efficiency: 5, gross: 1e12, expenses: 0, efficiencyAdjustment: 0,
    net: 1e12, sales: 1e12, rent: 0, salaries: 0, maintenance: 0,
    operational: 0, customersServed: 1e12,
  };
  raw.offline.capLevel = 99;
  raw.offline.efficiencyLevel = -3;
  const loaded = sanitizeState(raw, 1000 * HOUR);
  assert.equal(loaded.offline.capLevel, 5);
  assert.equal(loaded.offline.efficiencyLevel, 0);
  const pending = loaded.offline.pending;
  assert.ok(pending);
  assert.equal(pending.countedMs, 24 * HOUR);
  const econ = computeEconomy(loaded);
  const maxNet = econ.totals.cashNetPerMin * 24 * 60
    * ECONOMY_CONFIG.offline.efficiencyCap;
  assert.ok(pending.net <= maxNet + 0.01, `${pending.net} <= ${maxNet}`);
  assert.ok(pending.efficiency <= ECONOMY_CONFIG.offline.efficiencyCap);
  approx(
    pending.sales + pending.rent + pending.parking - pending.salaries
      - pending.maintenance - pending.operational,
    pending.net,
  );
});

test('coleta alimenta conquista de retorno e não move a reputação', () => {
  const state = createInitialState(0);
  const reputationBefore = state.stats.reputation;
  prepareOfflineAbsence(state, 0, HOUR, 'retorno');
  collectOfflineEarnings(state, HOUR);
  assert.equal(state.stats.reputation, reputationBefore);
  const report = missionReport(state, computeEconomy(state), new Date(HOUR));
  const achievement = report.achievements.find((a) => a.id === 'primeiro-retorno');
  assert.equal(achievement.status, 'ready');
  const claimed = claimMissionReward(
    state, 'achievement', 'primeiro-retorno', computeEconomy(state), new Date(HOUR),
  );
  assert.equal(claimed.ok, true);
  const again = claimMissionReward(
    state, 'achievement', 'primeiro-retorno', computeEconomy(state), new Date(HOUR),
  );
  assert.equal(again.ok, false);
});

test('relatório offline: estimativas, próximos níveis e formatação de duração', () => {
  const state = createInitialState(0);
  const report = offlineReport(state);
  assert.equal(report.capHours, 2);
  assert.equal(report.capNextHours, 4);
  assert.equal(report.capNextCost, ECONOMY_CONFIG.offline.capUpgradeCosts[0]);
  assert.equal(report.capCanAfford, true, 'primeira melhoria alcançável no início');
  approx(report.estimatedFullCap, report.estimatedPerHour * 2);
  assert.ok(report.estimatedPerHour > 0);
  assert.equal(formatOfflineDuration(45 * MIN), '45min');
  assert.equal(formatOfflineDuration(HOUR), '1h');
  assert.equal(formatOfflineDuration(9 * HOUR + 12 * MIN), '9h 12min');
  assert.equal(formatOfflineDuration(2 * 24 * HOUR + 3 * HOUR), '2 dias e 3h');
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

