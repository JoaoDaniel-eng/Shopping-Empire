// Etapa 13: shopping fechado, pavimentos, filiais, circulação vertical,
// melhorias arquitetônicas, decoração por andar e save v12.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialState as createEmptyInitialState, sanitizeState, saveState, loadState } from '../src/state/gameState.js';
import {
  architectureEffects, architectureReport, architectureStage, buyArchitectureUpgrade,
  buyFloor, circulationReport, floorAttractivenessFactor, floorUnlockStatus,
  sanitizeArchitectureState, validateFloorUnlock,
} from '../src/systems/floors.js';
import { FLOOR_UNLOCKS, UPPER_LOTS, upperLotsOfFloor } from '../src/data/floorsConfig.js';
import {
  buildStore, catalogWithStatus, freeLots, storeDisplayName, validatePlacement,
} from '../src/systems/construction.js';
import { computeEconomy, estimateCandidate } from '../src/systems/economy.js';
import { buyDecoration, decorationSectorBonus, validateDecorationPlacement } from '../src/systems/decoration.js';
import { popularityFor, visitorSatisfaction } from '../src/systems/reputation.js';
import { dailyEligibility, metricValue } from '../src/systems/missions.js';
import { mallXpBreakdown } from '../src/systems/progression.js';

function richState({ floors = 0, money = 3_000_000 } = {}) {
  const state = createInitialState(1000);
  state.stats.money = money;
  state.stats.mallLevel = 9;
  state.stats.reputation = 80;
  state.reputation.score = 80;
  state.expansionsUnlocked = [
    'expansao-oeste', 'expansao-leste', 'expansao-norte',
    'expansao-noroeste', 'expansao-nordeste',
  ];
  state.architecture.floorsUnlocked = floors;
  return state;
}

test('configuração: 3 andares sequenciais, 6 lotes por andar, custos de conquista', () => {
  assert.deepEqual(FLOOR_UNLOCKS.map((f) => f.floor), [1, 2, 3]);
  assert.deepEqual(FLOOR_UNLOCKS.map((f) => f.cost), [300000, 700000, 1400000]);
  for (const floor of [1, 2, 3]) assert.equal(upperLotsOfFloor(floor).length, 6);
  assert.equal(UPPER_LOTS.length, 18);
  assert.ok(UPPER_LOTS.every((lot) => lot.floor > 0 && lot.sectorId === `pavimento-${lot.floor}`));
});

test('desbloqueio exige sequência, nível, setores, reputação e saldo — sem cobrar ao falhar', () => {
  const poor = createInitialState(1000);
  const blocked = validateFloorUnlock(poor, 1, 1);
  assert.equal(blocked.ok, false);
  assert.match(blocked.message, /nível 5/);
  assert.equal(buyFloor(poor, 1, 1).ok, false);
  assert.equal(poor.stats.money, 25000);
  assert.equal(poor.architecture.floorsUnlocked, 0);

  const state = richState();
  assert.equal(floorUnlockStatus(state, 2, 9).status, 'bloqueado'); // sequência
  const first = buyFloor(state, 1, 9);
  assert.equal(first.ok, true);
  assert.equal(state.stats.money, 3_000_000 - 300000);
  assert.equal(state.economy.totalArchitecture, 300000);
  assert.equal(buyFloor(state, 1, 9).ok, false); // já desbloqueado
  assert.equal(buyFloor(state, 2, 9).ok, true);
  assert.equal(buyFloor(state, 3, 9).ok, true);
  assert.equal(state.architecture.floorsUnlocked, 3);

  const broke = richState({ money: 1000 });
  assert.equal(floorUnlockStatus(broke, 1, 9).status, 'sem-saldo');
  assert.equal(buyFloor(broke, 1, 9).ok, false);
  assert.equal(broke.stats.money, 1000);
});

test('não constrói em andar bloqueado; filial do mesmo tipo em outro andar tem dados próprios', () => {
  const state = richState();
  assert.equal(validatePlacement(state, 'hamburgueria', 'lote-andar1-oeste').reason, 'andar-bloqueado');
  assert.equal(freeLots(state, 1).length, 0);

  buyFloor(state, 1, 9);
  assert.equal(freeLots(state, 1).length, 6);
  const ground = buildStore(state, 'hamburgueria', 'lote-2');
  assert.equal(ground.ok, true);
  const branch = buildStore(state, 'hamburgueria', 'lote-andar1-oeste');
  assert.equal(branch.ok, true);
  assert.equal(branch.store.floor, 1);
  assert.equal(storeDisplayName(branch.store), 'Burger da Praça · 1º andar');
  assert.notEqual(branch.store.id, ground.store.id);
  assert.notEqual(branch.store.staff[0].id, ground.store.staff[0].id);
  // Mesmo tipo duas vezes no mesmo pavimento continua proibido.
  assert.equal(validatePlacement(state, 'hamburgueria', 'lote-andar1-leste').reason, 'ja-construida');
  // Catálogo por andar: construída no térreo, filial disponível no 1º.
  const catalogFloor1 = catalogWithStatus(state, 1).find((e) => e.def.id === 'sorveteria');
  assert.equal(catalogFloor1.branch, false);
  const catalogGround = catalogWithStatus(state, 0).find((e) => e.def.id === 'hamburgueria');
  assert.equal(catalogGround.status, 'construida');
});

test('atratividade do andar é menor que o térreo e projeção bate com o resultado', () => {
  const state = richState({ floors: 1 });
  assert.ok(floorAttractivenessFactor(state, 1) < 1);
  assert.ok(floorAttractivenessFactor(state, 1) > 0.6);
  const estimate = estimateCandidate(state, 'sorveteria', 'lote-andar1-noroeste');
  assert.equal(estimate.floor, 1);
  const built = buildStore(state, 'sorveteria', 'lote-andar1-noroeste');
  assert.equal(built.ok, true);
  const actual = computeEconomy(state).stores.find((s) => s.storeId === built.store.id);
  assert.ok(Math.abs(actual.netPerMin - estimate.netPerMin) < 0.01,
    `projeção ${estimate.netPerMin} vs real ${actual.netPerMin}`);
  assert.equal(actual.name, 'Gelato do Sol · 1º andar');
});

test('circulação vertical: capacidade vs demanda, fila e satisfação com limites', () => {
  const state = richState({ floors: 1 });
  const empty = circulationReport(state, 100);
  assert.equal(empty.capacity, 42);
  assert.equal(empty.status, 'folgada');
  // Enche o andar: demanda sobe e a circulação aperta.
  for (const lot of upperLotsOfFloor(1)) {
    const type = ['hamburgueria', 'sorveteria', 'restaurante', 'roupas', 'cosmeticos', 'calcados']
      [upperLotsOfFloor(1).indexOf(lot)];
    assert.equal(buildStore(state, type, lot.id).ok, true);
  }
  const busy = circulationReport(state, 220);
  assert.ok(busy.demand > busy.capacity, `demanda ${busy.demand} capacidade ${busy.capacity}`);
  assert.ok(['apertada', 'insuficiente'].includes(busy.status));
  assert.ok(busy.queueLevel > 0);
  assert.ok(busy.satisfactionBonus < empty.satisfactionBonus);
  assert.ok(busy.efficiency < 1);
  // Melhorar escadas/elevadores aumenta a capacidade de verdade.
  state.architecture.upgrades.escadasRolantes = 3;
  state.architecture.upgrades.elevadores = 3;
  const improved = circulationReport(state, 220);
  assert.ok(improved.capacity > busy.capacity);
  assert.ok(improved.escalatorCapacity > busy.escalatorCapacity);
  assert.ok(improved.elevatorCapacity > busy.elevatorCapacity);
});

test('melhorias arquitetônicas: custo progressivo, tetos e benefício real', () => {
  const state = richState({ floors: 1 });
  const before = architectureEffects(state);
  const result = buyArchitectureUpgrade(state, 'fachada');
  assert.equal(result.ok, true);
  assert.equal(result.cost, 18000);
  assert.equal(state.economy.totalArchitecture, 18000);
  const after = architectureEffects(state);
  assert.ok(after.satisfactionBonus >= before.satisfactionBonus);
  assert.ok(after.popularityBonus > before.popularityBonus);
  // Popularidade e satisfação dos visitantes enxergam a arquitetura.
  const report = computeEconomy(state);
  const satisfaction = visitorSatisfaction(state, report);
  assert.ok(satisfaction.components.some((c) => c.id === 'architecture'));
  assert.ok(popularityFor(state).parts.architecture > 0);
  // Teto: tudo no máximo não passa dos limites declarados.
  for (const track of Object.keys(state.architecture.upgrades)) {
    state.architecture.upgrades[track] = 3;
  }
  state.architecture.floorsUnlocked = 3;
  const maxed = architectureEffects(state);
  assert.ok(maxed.satisfactionBonus <= 6);
  assert.ok(maxed.popularityBonus <= 5);
  assert.equal(buyArchitectureUpgrade(state, 'fachada').ok, false);
  assert.equal(buyArchitectureUpgrade(state, 'inexistente').ok, false);
});

test('estágio arquitetônico evolui com setores e andares sem substituir o mapa', () => {
  const state = createInitialState(1000);
  assert.equal(architectureStage(state).name, 'Praça comercial aberta');
  state.expansionsUnlocked = ['expansao-oeste', 'expansao-leste'];
  assert.equal(architectureStage(state).name, 'Centro comercial parcialmente coberto');
  state.expansionsUnlocked.push('expansao-norte');
  assert.equal(architectureStage(state).name, 'Shopping fechado de pequeno porte');
  state.architecture.floorsUnlocked = 1;
  assert.equal(architectureStage(state).name, 'Shopping moderno com múltiplos andares');
  state.expansionsUnlocked.push('expansao-noroeste', 'expansao-nordeste');
  state.architecture.floorsUnlocked = 2;
  assert.equal(architectureStage(state).name, 'Shopping sofisticado de grande porte');
});

test('decoração em andar superior: área própria, salva com floor e bônus do pavimento', () => {
  const state = richState({ floors: 1 });
  assert.equal(validateDecorationPlacement(state, 'banco-madeira', -9.5, 9, 0, { floor: 1 }).ok, true);
  // Sobre lote/átrio não cabe.
  assert.equal(validateDecorationPlacement(state, 'banco-madeira', -18, -17, 0, { floor: 1 }).ok, false);
  assert.equal(validateDecorationPlacement(state, 'banco-madeira', 0, -2, 0, { floor: 1 }).ok, false);
  // Andar bloqueado não aceita.
  assert.equal(validateDecorationPlacement(state, 'banco-madeira', -9.5, 9, 0, { floor: 2 }).ok, false);
  const bought = buyDecoration(state, 'banco-madeira', -9.5, 9, 0, Date.now(), 1);
  assert.equal(bought.ok, true);
  assert.equal(bought.placed.floor, 1);
  const bonus = decorationSectorBonus(state, 'pavimento-1', undefined, 1);
  assert.equal(bonus.count, 1);
  assert.equal(decorationSectorBonus(state, 'praca-inicial', undefined, 0).count, 0);
});

test('XP de andares/arquitetura entra no nível sem regredir', () => {
  const state = richState({ floors: 2 });
  state.architecture.upgrades.fachada = 2;
  const breakdown = mallXpBreakdown(state);
  assert.equal(breakdown.parts.floors, 350 + 600);
  assert.equal(breakdown.parts.architecture, 50);
  assert.equal(breakdown.counts.floors, 2);
});

test('missões: métricas de andares/arquitetura e diária elegível', () => {
  const state = richState({ floors: 1 });
  buildStore(state, 'hamburgueria', 'lote-andar1-oeste');
  assert.equal(metricValue(state, 'floorsUnlocked'), 1);
  assert.equal(metricValue(state, 'upperStores'), 1);
  assert.equal(metricValue(state, 'architectureLevel'), 0);
  assert.equal(dailyEligibility(state, computeEconomy(state)).architectureUpgradeAvailable, true);
});

test('save v14: migração v11 sem perda e saneamento de andar bloqueado/inválido', () => {
  const v11 = createInitialState(1000);
  delete v11.architecture;
  v11.version = 11;
  v11.stats.money = 123456;
  const migrated = sanitizeState(JSON.parse(JSON.stringify(v11)), 2000);
  assert.equal(migrated.version, 23);
  assert.equal(migrated.stats.money, 123456);
  assert.equal(migrated.architecture.floorsUnlocked, 0);
  assert.equal(migrated.stores.length, 1);
  assert.equal(migrated.stores[0].floor, 0);

  const tampered = richState({ floors: 1 });
  buildStore(tampered, 'hamburgueria', 'lote-andar1-oeste');
  const raw = JSON.parse(JSON.stringify(tampered));
  raw.architecture = { floorsUnlocked: 99, upgrades: { fachada: 99, lixo: 5 } };
  raw.stores.push({
    id: 'fantasma', typeId: 'sorveteria', lotId: 'lote-andar3-leste',
    level: 1, staff: [], specialUpgrades: [], floor: 3,
  });
  raw.decorations = [{
    id: 'decor-1', typeId: 'banco-madeira', x: -10, z: 9, rotation: 0, floor: 3,
  }];
  const clean = sanitizeState(raw, 3000);
  assert.equal(clean.architecture.floorsUnlocked, 3); // limitado ao máximo real
  assert.equal(clean.architecture.upgrades.fachada, 3);
  assert.equal(clean.architecture.upgrades.lixo, undefined);
  // Loja do 3º andar só entra porque o saneamento limitou para 3 (desbloqueado);
  // com floorsUnlocked 1 ela é descartada:
  const raw2 = JSON.parse(JSON.stringify(raw));
  raw2.architecture.floorsUnlocked = 1;
  const clean2 = sanitizeState(raw2, 3000);
  assert.ok(!clean2.stores.some((s) => s.id === 'fantasma'));
  assert.equal(clean2.decorations.length, 0);
  assert.ok(clean2.stores.some((s) => s.floor === 1));

  // Persistência completa ida e volta.
  const storage = {
    data: {},
    getItem(k) { return this.data[k] ?? null; },
    setItem(k, v) { this.data[k] = v; },
  };
  saveState(storage, clean2);
  const loaded = loadState(storage);
  assert.equal(loaded.architecture.floorsUnlocked, 1);
  assert.ok(loaded.stores.some((s) => s.floor === 1));
});

test('relatório de arquitetura reúne andares, circulação e trilhas', () => {
  const state = richState({ floors: 1 });
  const report = architectureReport(state, 9, 120);
  assert.equal(report.floors.length, 4);
  assert.equal(report.floors[1].lotCount, 6);
  assert.equal(report.floors[1].freeLots, 6);
  assert.equal(report.tracks.length, 8);
  assert.equal(report.nextFloor.floor, 2);
  assert.ok(report.circulation.capacity > 0);
  assert.deepEqual(sanitizeArchitectureState(null).floorsUnlocked, 0);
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

