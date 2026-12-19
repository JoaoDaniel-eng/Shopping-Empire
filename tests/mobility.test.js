// Etapa 23: mobilidade urbana — um fluxo repartido por meio de transporte,
// pontos/linhas de ônibus, táxi/aplicativo, alternativas, trânsito com teto,
// finanças uma vez só, save v22 e offline dentro dos tetos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialState, sanitizeState, SAVE_VERSION,
} from '../src/state/gameState.js';
import { buildStore } from '../src/systems/construction.js';
import {
  accrueEconomy, computeEconomy, customerFlowReport, ledgerTotals,
} from '../src/systems/economy.js';
import {
  buyMobility, mobilityReport, peakInfo, roadCapacity,
} from '../src/systems/mobility.js';
import { financeHistory, periodReport } from '../src/systems/finance.js';
import {
  collectOfflineEarnings, prepareOfflineAbsence,
} from '../src/systems/offline.js';
import { metricValue } from '../src/systems/missions.js';
import { ALL_LOTS } from '../src/data/catalog.js';

const T0 = Date.UTC(2026, 11, 18, 12, 0, 0);

function stateWithStores(count = 3, money = 400000) {
  const state = createInitialState(T0);
  state.stats.money = money;
  const types = ['cafeteria', 'hamburgueria', 'sorveteria', 'restaurante', 'roupas',
    'cosmeticos', 'calcados', 'celulares', 'pizzaria', 'barbearia'];
  if (count > 5) state.expansionsUnlocked = ['expansao-oeste', 'expansao-leste'];
  const lots = ALL_LOTS.filter((lot) => (lot.floor ?? 0) === 0
    && (lot.sectorId === 'praca-inicial' || state.expansionsUnlocked.includes(lot.sectorId)));
  for (let i = 0; i < Math.min(count, lots.length); i++) {
    buildStore(state, types[i], lots[i].id);
  }
  state.stats.money = money;
  return state;
}

function stateWithBusLine() {
  const state = stateWithStores(3);
  assert.equal(buyMobility(state, 'stop', 'ponto-entrada').ok, true);
  assert.equal(buyMobility(state, 'stop', 'ponto-leste').ok, true);
  assert.equal(buyMobility(state, 'line', 'circular-praca').ok, true);
  return state;
}

test('sem mobilidade construída, fluxo e repartição são os de antes', () => {
  const state = stateWithStores(1);
  const report = computeEconomy(state);
  assert.equal(SAVE_VERSION, 25);
  assert.equal(report.mobility.accessBonus, 0);
  assert.equal(report.mobility.congestionPenalty, 0);
  assert.equal(report.mobility.modePerMin.onibus, 0);
  const shares = Object.fromEntries(
    report.mobility.modes.map((m) => [m.id, m.sharePercent]),
  );
  assert.deepEqual(shares, {
    carro: 62, onibus: 0, taxi: 8, moto: 8, bicicleta: 4, ape: 18,
  });
  // Parcelas da conta aberta somam o fluxo total (projeção = real).
  const partsSum = report.customerFlow.parts.reduce((sum, p) => sum + p.value, 0);
  assert.ok(Math.abs(partsSum - report.customerFlow.totalPerMin) < 0.05);
});

test('construir ponto, criar linha e ônibus atrai quem não tem carro', () => {
  const state = stateWithStores(3);
  const before = computeEconomy(state);
  assert.equal(buyMobility(state, 'line', 'circular-praca').ok, false,
    'linha sem pontos é recusada');
  assert.equal(buyMobility(state, 'stop', 'ponto-entrada').ok, true);
  assert.equal(buyMobility(state, 'stop', 'ponto-entrada').ok, false,
    'ponto duplicado é recusado');
  assert.equal(buyMobility(state, 'stop', 'ponto-leste').ok, true);
  const line = buyMobility(state, 'line', 'circular-praca');
  assert.equal(line.ok, true);
  const after = computeEconomy(state);
  assert.ok(after.mobility.modePerMin.onibus > 0.5,
    `passageiros/min ${after.mobility.modePerMin.onibus}`);
  assert.ok(after.mobility.accessBonus > 0, 'bônus de acesso positivo');
  assert.ok(after.footTrafficPerMin > before.footTrafficPerMin,
    'fluxo total cresce com transporte');
  assert.ok(after.mobility.carShare < before.mobility.carShare,
    'fatia do carro cai');
  assert.ok(after.parking.demandVehicles < before.parking.demandVehicles * 1.02,
    'demanda de vagas alivia');
  // Repartição soma o fluxo estimado: ninguém contado duas vezes.
  const modalSum = after.mobility.modes.reduce((sum, m) => sum + m.perMin, 0);
  assert.ok(Math.abs(modalSum - after.mobility.estimatedTotalPerMin) < 0.05);
});

test('capacidade do ônibus limita passageiros; mais ônibus e porte maior ampliam', () => {
  const state = stateWithBusLine();
  const small = mobilityReport(state, 200, T0);
  assert.ok(small.modePerMin.onibus <= small.busCapacityPerMin + 0.01,
    'não embarca além da capacidade');
  assert.equal(buyMobility(state, 'add-bus', 'circular-praca').ok, true);
  assert.equal(buyMobility(state, 'bus-size', 'circular-praca').ok, true);
  const bigger = mobilityReport(state, 200, T0);
  assert.ok(bigger.busCapacityPerMin > small.busCapacityPerMin * 2);
  assert.ok(bigger.modePerMin.onibus > small.modePerMin.onibus);
  const line = bigger.lines.find((l) => l.def.id === 'circular-praca');
  assert.equal(line.buses, 2);
  assert.equal(line.size.id, 'convencional');
  assert.ok(line.popularity > 0 && line.costPerMin > 0);
});

test('táxi/aplicativo, bicicleta, moto e calçadas deslocam a repartição', () => {
  const state = stateWithStores(6);
  state.stats.mallLevel = 4;
  const before = mobilityReport(state, 60, T0);
  for (const track of ['taxi', 'aplicativo', 'bicicletario', 'motos', 'calcadas']) {
    assert.equal(buyMobility(state, 'track', track).ok, true, track);
  }
  const after = mobilityReport(state, 60, T0);
  assert.ok(after.modePerMin.taxi > before.modePerMin.taxi);
  assert.ok(after.modePerMin.bicicleta > before.modePerMin.bicicleta);
  assert.ok(after.modePerMin.ape > before.modePerMin.ape);
  assert.ok(after.carShare < before.carShare);
  assert.ok(after.revenuePerMin > 0, 'concessão/comissão/taxas rendem');
  assert.ok(after.satisfactionBonus > 0);
});

test('congestionamento freia com teto e vias/transporte aliviam', () => {
  const state = stateWithStores(8);
  const jammed = mobilityReport(state, 110, T0);
  assert.ok(jammed.congestionPenalty > 0, 'shopping grande sem vias congestiona');
  assert.ok(jammed.congestionPenalty <= 0.07, 'teto de 7%');
  assert.ok(['congestionado', 'muito congestionado', 'moderado']
    .includes(jammed.congestion.status));
  const capacityBefore = roadCapacity(state);
  state.stats.mallLevel = 5;
  state.expansionsUnlocked = ['expansao-oeste'];
  for (const track of ['vias', 'nova-entrada', 'rotatoria', 'sinalizacao']) {
    assert.equal(buyMobility(state, 'track', track).ok, true, track);
  }
  assert.ok(roadCapacity(state) > capacityBefore + 10);
  const relieved = mobilityReport(state, 110, T0);
  assert.ok(relieved.congestionPenalty < jammed.congestionPenalty,
    'melhorias viárias reduzem a penalidade');
  // Pico piora, fora de pico alivia — sem travar nunca.
  const peakMinute = 60;
  const peak = peakInfo(peakMinute * 60000);
  assert.equal(peak.isPeak, true);
  const atPeak = mobilityReport(stateWithStores(8), 110, peakMinute * 60000);
  assert.ok(atPeak.congestionPenalty >= jammed.congestionPenalty);
});

test('custos e receitas de mobilidade entram uma vez nas finanças', () => {
  const state = stateWithBusLine();
  const moneyBefore = state.stats.money;
  const result = accrueEconomy(state, T0 + 20 * 60000);
  assert.ok(result.mobilityRevenue > 0, 'tarifa de ônibus entra');
  assert.ok(result.mobilityCost > 0, 'operação do ônibus sai');
  assert.equal(state.economy.totalMobilityRevenue,
    Math.round(result.mobilityRevenue * 100) / 100);
  assert.ok(state.mobility.stats.busPassengers > 5, 'passageiros acumulam');
  const totals = ledgerTotals(state.economy);
  assert.ok(totals.totalMobilityRevenue > 0 && totals.totalMobilityCosts > 0);
  assert.ok(totals.totalMobilityInvestment > 0, 'investimento registrado');
  const history = financeHistory(state, { category: 'mobilidade', now: T0 + 20 * 60000 });
  assert.ok(history.entries.length > 0, 'histórico financeiro tem mobilidade');
  const period = periodReport(state, '60min', T0 + 20 * 60000);
  assert.ok(period.detail.mobilityRevenue > 0);
  assert.ok(state.stats.money > moneyBefore, 'shopping continua lucrando');
  // Chamar de novo no mesmo instante não duplica.
  const again = accrueEconomy(state, T0 + 20 * 60000);
  assert.equal(again.mobilityRevenue, 0);
});

test('requisitos e saldo insuficiente recusam sem cobrar', () => {
  const state = stateWithStores(1, 1000);
  const money = state.stats.money;
  const noMoney = buyMobility(state, 'stop', 'ponto-entrada');
  assert.equal(noMoney.ok, false);
  assert.equal(state.stats.money, money);
  state.stats.money = 100000;
  const noRequirement = buyMobility(state, 'stop', 'ponto-leste');
  assert.equal(noRequirement.ok, false);
  assert.equal(noRequirement.reason, 'requisito');
  assert.equal(state.stats.money, 100000);
});

test('save v22 preserva mobilidade; save antigo migra zerado; adulterado saneia', () => {
  const state = stateWithBusLine();
  buyMobility(state, 'track', 'bicicletario');
  accrueEconomy(state, T0 + 10 * 60000);
  const loaded = sanitizeState(JSON.parse(JSON.stringify(state)), T0 + 11 * 60000);
  assert.equal(loaded.version, 25);
  assert.equal(loaded.mobility.stops['ponto-entrada'], 1);
  assert.equal(loaded.mobility.lines['circular-praca'].buses, 1);
  assert.equal(loaded.mobility.tracks.bicicletario, 1);
  assert.ok(loaded.mobility.stats.busPassengers > 0);
  const migrated = sanitizeState({ version: 21, stores: [] }, T0);
  assert.deepEqual(migrated.mobility.stops, {});
  assert.deepEqual(migrated.mobility.lines, {});
  const tampered = sanitizeState({
    version: 22,
    stores: [],
    mobility: {
      stops: { 'ponto-entrada': 99, inventado: 3 },
      lines: { 'circular-praca': { buses: 99, sizeId: 'foguete' } },
      tracks: { vias: 99, taxi: -5 },
      stats: { busPassengers: -10 },
    },
  }, T0);
  assert.equal(tampered.mobility.stops['ponto-entrada'], 3);
  assert.equal(tampered.mobility.stops.inventado, undefined);
  assert.equal(tampered.mobility.lines['circular-praca'], undefined,
    'linha sem os pontos do trajeto não opera');
  assert.equal(tampered.mobility.tracks.vias, 3);
  assert.equal(tampered.mobility.tracks.taxi, 0);
  assert.equal(tampered.mobility.stats.busPassengers, 0);
});

test('offline respeita tetos e conta passageiros uma vez na coleta', () => {
  const state = stateWithBusLine();
  const before = state.mobility.stats.busPassengers;
  const prepared = prepareOfflineAbsence(state, T0, T0 + 3 * 3600000, 'teste');
  assert.ok(prepared.pending, 'recompensa pendente preparada');
  assert.ok(prepared.pending.busPassengers > 0);
  const collected = collectOfflineEarnings(state, T0 + 3 * 3600000);
  assert.equal(collected.ok, true);
  assert.ok(state.mobility.stats.busPassengers > before);
  const again = collectOfflineEarnings(state, T0 + 3 * 3600000);
  assert.equal(again.ok, false, 'segunda coleta não duplica');
});

test('métricas de missões e conta aberta refletem a mobilidade', () => {
  const state = stateWithBusLine();
  accrueEconomy(state, T0 + 15 * 60000);
  assert.equal(metricValue(state, 'mobilityStops'), 2);
  assert.equal(metricValue(state, 'mobilityLines'), 1);
  assert.ok(metricValue(state, 'busPassengers') > 0);
  assert.ok(metricValue(state, 'mobilityUpgrades') >= 3);
  const flow = customerFlowReport(state, undefined, T0 + 15 * 60000);
  const mobilityPart = flow.parts.find((p) => p.id === 'mobilidade');
  const trafficPart = flow.parts.find((p) => p.id === 'transito');
  assert.ok(mobilityPart.value > 0);
  assert.ok(trafficPart.value <= 0);
  assert.match(mobilityPart.detail, /Ônibus/);
});

test('desempenho do cálculo: relatório completo é barato', () => {
  const state = stateWithBusLine();
  const start = performance.now();
  for (let i = 0; i < 200; i++) mobilityReport(state, 80, T0 + i * 60000);
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 1500, `200 relatórios em ${Math.round(elapsed)}ms`);
});
