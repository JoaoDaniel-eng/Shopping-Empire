// Etapa 12 — estacionamento, acessos e infraestrutura: capacidade por
// área/expansão, adequação e efeito limitado no fluxo, receita paga por
// preço/eficiência, compra de melhorias, bloqueio por decoração sobre a
// próxima fileira, integração com economia/satisfação/reputação/missões e
// save v11 com migração/saneamento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState as createEmptyInitialState, sanitizeState, SAVE_VERSION } from '../src/state/gameState.js';
import { computeEconomy, accrueEconomy, ledgerTotals } from '../src/systems/economy.js';
import {
  adequacyTrafficFactor, buyParkingUpgrade, collectionEfficiency,
  decorationsBlockingExpansion, infrastructureLevel, parkingCapacity,
  parkingCapacityAtLevel, parkingReport, parkingSlots, parkingTrackStates,
  setParkingPrice,
} from '../src/systems/parking.js';
import { buyDecoration, validateDecorationPlacement } from '../src/systems/decoration.js';
import { visitorSatisfaction, reputationTarget } from '../src/systems/reputation.js';
import {
  ensureDailyMissions, metricValue, missionReport, recordMissionEvent,
} from '../src/systems/missions.js';
import { PARKING_AREAS } from '../src/data/parkingConfig.js';

const ALL_SECTORS = [
  'expansao-oeste', 'expansao-leste', 'expansao-norte',
  'expansao-noroeste', 'expansao-nordeste',
];
const approx = (actual, expected, tolerance = 0.01) => {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `esperado ~${expected}, veio ${actual}`);
};

test('capacidade inicial é a fileira da rua; cada setor soma suas vagas', () => {
  const state = createInitialState(1000);
  assert.equal(parkingCapacity(state), 14);
  const report = parkingReport(state, 13.2);
  assert.equal(report.areas.reduce((s, a) => s + a.capacity, 0), 14);
  assert.deepEqual(
    report.lockedAreas.map((a) => a.capacity), [8, 8, 10, 5, 5],
  );
  state.expansionsUnlocked = [...ALL_SECTORS];
  assert.equal(parkingCapacity(state), 50);
  // Vagas únicas, sem sobreposição de pegadas entre vagas da mesma área.
  const slots = parkingSlots(state);
  assert.equal(new Set(slots.map((s) => s.id)).size, slots.length);
  for (const area of PARKING_AREAS) {
    const areaSlots = slots.filter((s) => s.areaId === area.id);
    for (let i = 0; i < areaSlots.length; i++) {
      for (let j = i + 1; j < areaSlots.length; j++) {
        const a = areaSlots[i].rect;
        const b = areaSlots[j].rect;
        const overlap = Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.01
          && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.01;
        assert.equal(overlap, false, `${a} x ${b} em ${area.id}`);
      }
    }
  }
});

test('expansão de vagas: cada nível soma fileiras reais até o bolsão sul', () => {
  const state = createInitialState(1000);
  state.stats.money = 1000000;
  const expectedPrincipal = [14, 18, 22, 24, 30, 36];
  for (let level = 1; level <= 5; level++) {
    const result = buyParkingUpgrade(state, 'vagas');
    assert.equal(result.ok, true);
    assert.equal(parkingCapacity(state), expectedPrincipal[level]);
    assert.equal(result.capacity, expectedPrincipal[level]);
  }
  assert.equal(buyParkingUpgrade(state, 'vagas').ok, false, 'nível máximo');
  state.expansionsUnlocked = [...ALL_SECTORS];
  assert.equal(parkingCapacity(state), 91, 'mapa completo expandido');
  assert.equal(parkingCapacityAtLevel(state, 0), 50);
  // Gasto no livro-caixa, sem cobrar no nível máximo.
  const spent = 5000 + 12000 + 25000 + 50000 + 90000;
  assert.equal(state.economy.totalInfrastructure, spent);
  assert.equal(state.stats.money, 1000000 - spent);
});

test('adequação: folgado dá bônus pequeno, apertado reduz — sempre limitado', () => {
  assert.equal(adequacyTrafficFactor(2), 1.03);
  assert.equal(adequacyTrafficFactor(1.25), 1.03);
  approx(adequacyTrafficFactor(1), 1.015, 0.001);
  approx(adequacyTrafficFactor(0.8), 1, 0.001);
  assert.ok(adequacyTrafficFactor(0.5) < 1 && adequacyTrafficFactor(0.5) > 0.95);
  assert.equal(adequacyTrafficFactor(0), 0.92);
  // Início: 14 vagas para ~10 veículos de demanda = folgado, +3% de fluxo.
  const state = createInitialState(1000);
  const report = computeEconomy(state);
  assert.equal(report.parking.status, 'folgado');
  approx(report.parking.trafficPercent, 3, 0.01);
  assert.ok(report.footTrafficPerMin > report.demandTrafficPerMin);
  // Demanda enorme sem expandir: lotado, redução limitada a −8%.
  const crowded = parkingReport(state, 400);
  assert.equal(crowded.status, 'lotado');
  assert.ok(crowded.trafficFactor >= 0.92);
  assert.equal(crowded.occupiedTarget, crowded.capacity);
});

test('receita paga: ocupados × preço ÷ permanência × eficiência, no livro-caixa', () => {
  const state = createInitialState(1000);
  const report = computeEconomy(state);
  const parking = report.parking;
  approx(
    parking.revenuePerMin,
    parking.occupiedTarget * 5 / 12 * 0.75,
    0.01,
  );
  // Complementar: bem abaixo do líquido das lojas no cenário inicial.
  assert.ok(parking.revenuePerMin < report.totals.storesNetPerMin * 0.15);
  // Tick credita a receita do estacionamento como linha própria.
  const result = accrueEconomy(state, 1000 + 60000);
  approx(result.parking, parking.revenuePerMin);
  approx(state.economy.totalParkingRevenue, parking.revenuePerMin);
  const totals = ledgerTotals(state.economy);
  approx(
    totals.totalRevenue,
    totals.totalSales + totals.totalRent + totals.totalParkingRevenue,
  );
  // Preço maior rende mais por carro; grátis zera a receita.
  setParkingPrice(state, 25);
  const expensive = computeEconomy(state).parking;
  assert.ok(expensive.revenuePerMin > parking.revenuePerMin * 3);
  assert.ok(expensive.demandVehicles < parking.demandVehicles,
    'preço alto reduz um pouco a procura');
  setParkingPrice(state, 0);
  const free = computeEconomy(state).parking;
  assert.equal(free.revenuePerMin, 0);
  assert.ok(free.satisfactionBonus > parking.satisfactionBonus,
    'grátis agrada mais');
  assert.equal(setParkingPrice(state, 7).ok, false, 'preço fora das faixas');
});

test('trilhas de melhoria: custo progressivo, benefício real, sem saldo não cobra', () => {
  const state = createInitialState(1000);
  state.stats.money = 100000;
  const before = parkingReport(state, 13.2);
  assert.equal(buyParkingUpgrade(state, 'cobranca').ok, true);
  approx(collectionEfficiency(state), 0.83, 0.001);
  assert.ok(parkingReport(state, 13.2).revenuePerMin > before.revenuePerMin);
  assert.equal(buyParkingUpgrade(state, 'fluxo').ok, true);
  const flow = parkingReport(state, 13.2);
  approx(flow.effectiveCapacity, flow.capacity * 1.05, 0.1);
  approx(flow.vehicleSpeedFactor, 1.15, 0.001);
  assert.equal(buyParkingUpgrade(state, 'pavimentacao').ok, true);
  assert.equal(buyParkingUpgrade(state, 'iluminacao').ok, true);
  assert.ok(parkingReport(state, 13.2).satisfactionBonus
    > before.satisfactionBonus + 1);
  assert.equal(infrastructureLevel(state), 4);
  // Sem saldo: recusa sem cobrar nem subir nível.
  state.stats.money = 10;
  const moneyBefore = state.stats.money;
  const denied = buyParkingUpgrade(state, 'pavimentacao');
  assert.equal(denied.ok, false);
  assert.equal(state.stats.money, moneyBefore);
  assert.equal(state.parking.tracks.pavimentacao, 1);
  assert.equal(buyParkingUpgrade(state, 'inexistente').ok, false);
  // Estados das trilhas para a interface.
  const tracks = parkingTrackStates(state);
  assert.equal(tracks.length, 5);
  assert.ok(tracks.every((t) => t.label && t.description && t.benefitText));
});

test('decoração sobre a próxima fileira bloqueia a expansão sem apagar nada', () => {
  const state = createInitialState(1000);
  state.stats.money = 100000;
  state.expansionsUnlocked = ['expansao-oeste'];
  state.parking.tracks.vagas = 4;
  // Espaço reservado de decoração do Oeste encosta na fileira do nível 5:
  // banco colocado ali hoje bloqueia a próxima expansão de vagas.
  const placed = buyDecoration(state, 'banco-madeira', -46.8, 22.1, 0);
  assert.equal(placed.ok, true, placed.message);
  const blocking = decorationsBlockingExpansion(state);
  assert.equal(blocking.length, 1);
  assert.equal(blocking[0].name, 'Banco de madeira');
  const moneyBefore = state.stats.money;
  const denied = buyParkingUpgrade(state, 'vagas');
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'decoracao-no-caminho');
  assert.match(denied.message, /Banco de madeira/);
  assert.equal(state.stats.money, moneyBefore, 'não cobrou');
  assert.equal(state.decorations.length, 1, 'decoração intacta');
  // Depois de expandir (sem a decoração), colocar sobre a vaga é proibido.
  state.decorations = [];
  assert.equal(buyParkingUpgrade(state, 'vagas').ok, true);
  const validation = validateDecorationPlacement(
    state, 'banco-madeira', -46.8, 22.1, 0,
  );
  assert.equal(validation.ok, false);
  assert.match(validation.message, /estacionamento/);
});

test('satisfação e reputação: conveniência legível dentro dos tetos existentes', () => {
  const state = createInitialState(1000);
  const report = computeEconomy(state);
  const satisfaction = visitorSatisfaction(state, report);
  const parkingComponent = satisfaction.components.find((c) => c.id === 'parking');
  assert.ok(parkingComponent, 'componente de estacionamento legível');
  assert.match(parkingComponent.detail, /14 vaga/);
  assert.ok(satisfaction.parkingBonus > 0, 'folgado e preço justo agradam');
  const target = reputationTarget(state, report);
  const infra = target.factors.find((f) => f.id === 'infrastructure');
  assert.equal(infra.max, 12, 'fator infraestrutura continua com teto 12');
  assert.ok(infra.points > 0 && infra.points <= 12);
  assert.match(infra.detail, /vaga/);
  // Estacionamento lotado pesa: demanda alta sem vagas reduz satisfação.
  const crowded = createInitialState(1000);
  crowded.stores = state.stores;
  const crowdedReport = {
    ...report,
    parking: parkingReport(crowded, 300),
  };
  assert.ok(visitorSatisfaction(crowded, crowdedReport).score
    < satisfaction.score);
});

test('missões: conquistas e diária de infraestrutura com métricas reais', () => {
  const state = createInitialState(1000);
  state.stats.money = 100000;
  assert.equal(metricValue(state, 'parkingCapacity'), 14);
  assert.equal(metricValue(state, 'infraLevel'), 0);
  buyParkingUpgrade(state, 'cobranca');
  recordMissionEvent(state, 'infrastructure');
  assert.equal(metricValue(state, 'infraLevel'), 1);
  const report = missionReport(state, computeEconomy(state), new Date(2026, 11, 16, 12));
  const achievement = report.achievements.find(
    (a) => a.id === 'primeira-infraestrutura',
  );
  assert.equal(achievement.category, 'infraestrutura');
  assert.equal(achievement.status, 'ready');
  // Diária de infraestrutura é elegível com saldo e aparece no mês.
  let found = false;
  for (let day = 1; day <= 31 && !found; day++) {
    state.missions.daily = null;
    const { daily } = ensureDailyMissions(
      state, new Date(2027, 0, day, 12), computeEconomy(state),
    );
    if (daily.missions.some((m) => m.templateId === 'infraestrutura-media')) {
      found = true;
      assert.ok('infraUpgrades' in daily.baseline);
    }
  }
  assert.ok(found, 'diária de infraestrutura aparece');
});

test('save v14: trilhas/preço persistem; migração v10 sem receita retroativa', () => {
  assert.equal(SAVE_VERSION, 21);
  const state = createInitialState(1000);
  state.stats.money = 100000;
  buyParkingUpgrade(state, 'vagas');
  buyParkingUpgrade(state, 'iluminacao');
  setParkingPrice(state, 10);
  const loaded = sanitizeState(JSON.parse(JSON.stringify(state)), 2000);
  assert.equal(loaded.version, 21);
  assert.equal(loaded.parking.tracks.vagas, 1);
  assert.equal(loaded.parking.tracks.iluminacao, 1);
  assert.equal(loaded.parking.price, 10);
  assert.equal(parkingCapacity(loaded), 18);
  // Save v10 (sem bloco parking): migra zerado, preço padrão, sem receita.
  const v10 = JSON.parse(JSON.stringify(createInitialState(1000)));
  v10.version = 10;
  delete v10.parking;
  delete v10.economy.totalParkingRevenue;
  delete v10.economy.totalInfrastructure;
  const migrated = sanitizeState(v10, 5000);
  assert.equal(migrated.version, 21);
  assert.equal(infrastructureLevel(migrated), 0);
  assert.equal(migrated.parking.price, 5);
  assert.equal(migrated.economy.totalParkingRevenue, 0);
  assert.equal(migrated.economy.lastAccrualAt, 5000, 'sem crédito retroativo');
  // Save adulterado: níveis e preço limitados ao válido.
  const tampered = JSON.parse(JSON.stringify(state));
  tampered.parking = {
    tracks: { vagas: 99, pavimentacao: -2, fluxo: 'x', cobranca: 2.6 },
    price: 999,
  };
  const sanitized = sanitizeState(tampered, 6000);
  assert.equal(sanitized.parking.tracks.vagas, 5);
  assert.equal(sanitized.parking.tracks.pavimentacao, 0);
  assert.equal(sanitized.parking.tracks.fluxo, 0);
  assert.equal(sanitized.parking.tracks.cobranca, 3);
  assert.equal(sanitized.parking.price, 5);
});

test('projeção bate com o resultado: preço e vagas mudam a economia de verdade', () => {
  const state = createInitialState(1000);
  state.stats.money = 100000;
  const before = computeEconomy(state);
  setParkingPrice(state, 15);
  const afterPrice = computeEconomy(state);
  assert.ok(afterPrice.totals.parkingPerMin > before.totals.parkingPerMin);
  assert.ok(afterPrice.footTrafficPerMin <= before.footTrafficPerMin + 0.001);
  // Comprar vagas quando apertado alivia o fator de fluxo.
  const crowded = createInitialState(1000);
  crowded.stats.money = 100000;
  const demand = 60;
  const tight = parkingReport(crowded, demand);
  buyParkingUpgrade(crowded, 'vagas');
  buyParkingUpgrade(crowded, 'vagas');
  const relieved = parkingReport(crowded, demand);
  assert.ok(relieved.capacity > tight.capacity);
  assert.ok(relieved.trafficFactor > tight.trafficFactor);
  assert.ok(relieved.adequacyRatio > tight.adequacyRatio);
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

