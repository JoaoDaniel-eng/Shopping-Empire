// Testes do Prompt 06: melhorias das lojas, melhorias especiais por
// categoria, nível geral do shopping (XP/desbloqueios) e reputação calculada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeDefById } from '../src/data/catalog.js';
import {
  SPECIAL_UPGRADES, UPGRADES_CONFIG, specialsForCategory,
} from '../src/data/upgradesConfig.js';
import { computeEconomy, ledgerTotals, projectStoreChange } from '../src/systems/economy.js';
import { buildStore, catalogWithStatus, isUnlocked } from '../src/systems/construction.js';
import {
  buySpecialUpgrade, levelUpgradeCost, specialUpgradeCost, specialUpgradeStates,
  storeUpgradeEffects, upgradeStoreLevel, visualMilestonesFor, MAX_STORE_LEVEL,
} from '../src/systems/upgrades.js';
import {
  effectiveMallLevel, mallLevelFromXp, mallProgress,
  mallStaffSlotBonus, mallXp, syncMallProgression,
} from '../src/systems/progression.js';
import {
  categoryForScore, popularityFor, reputationTarget,
} from '../src/systems/reputation.js';
import { maxStaffFor } from '../src/systems/staff.js';
import { createInitialState as createEmptyInitialState, sanitizeState } from '../src/state/gameState.js';

const approx = (actual, expected, tolerance = 0.51) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≈ ${expected}`);

const cafeEcon = (state) => computeEconomy(state).stores
  .find((s) => s.storeId === 'cafe-aurora');

test('custo de melhoria é progressivo, acessível no início e tem teto de nível', () => {
  const cafe = storeDefById('cafeteria');
  const costs = [];
  for (let level = 1; level < MAX_STORE_LEVEL; level++) {
    costs.push(levelUpgradeCost(cafe, level));
  }
  assert.equal(costs[0], 780, 'primeira melhoria do Café Aurora');
  for (let i = 1; i < costs.length; i++) {
    assert.ok(costs[i] > costs[i - 1], `custo sobe: ${costs[i - 1]} -> ${costs[i]}`);
  }
  assert.equal(levelUpgradeCost(cafe, MAX_STORE_LEVEL), null, 'nível máximo não tem custo');
  // Loja mais valiosa custa mais para evoluir.
  assert.ok(levelUpgradeCost(storeDefById('eletronicos'), 1) > costs[0]);
});

test('subir de nível deduz, registra no livro-caixa e aumenta o lucro de verdade', () => {
  const state = createInitialState(1000000);
  const before = cafeEcon(state);
  const projection = projectStoreChange(state, 'cafe-aurora', (cloned) => {
    cloned.stores[0].level += 1;
  });
  const result = upgradeStoreLevel(state, 'cafe-aurora');
  assert.equal(result.ok, true);
  assert.equal(result.fromLevel, 1);
  assert.equal(result.toLevel, 2);
  assert.equal(state.stores[0].level, 2);
  assert.equal(state.stats.money, 25000 - 780);
  assert.equal(state.economy.totalUpgrades, 780);
  assert.equal(ledgerTotals(state.economy).totalUpgrades, 780);
  const after = cafeEcon(state);
  assert.ok(after.netPerMin > before.netPerMin, 'líquido sobe');
  assert.ok(after.salesPerMin > before.salesPerMin, 'vendas sobem');
  assert.ok(after.rentPerMin > before.rentPerMin, 'aluguel sobe');
  assert.ok(after.maintenancePerMin > before.maintenancePerMin, 'manutenção sobe');
  assert.ok(after.satisfaction > before.satisfaction, 'satisfação sobe');
  // Projeção = resultado real (mesma economia simulada).
  approx(after.netPerMin - before.netPerMin, projection.storeNetDeltaPerMin, 0.001);
  approx(after.netPerMin, projection.afterNetPerMin, 0.001);
  // Payback da primeira melhoria é razoável (dezenas de minutos).
  const payback = result.cost / (after.netPerMin - before.netPerMin);
  assert.ok(payback > 15 && payback < 90, `payback ${payback.toFixed(0)} min`);
  // Marco visual do nível 2 e especial desbloqueada vêm no resultado.
  assert.equal(result.visualMilestone.level, 2);
  assert.deepEqual(result.unlockedSpecials.map((s) => s.id), ['cozinha-aprimorada']);
});

test('sem saldo não melhora nem cobra; nível máximo bloqueia', () => {
  const state = createInitialState(1000000);
  state.stats.money = 100;
  const poor = upgradeStoreLevel(state, 'cafe-aurora');
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'sem-saldo');
  assert.equal(state.stores[0].level, 1);
  assert.equal(state.stats.money, 100);
  assert.equal(state.economy.totalUpgrades, 0);

  state.stats.money = 999999;
  state.stores[0].level = MAX_STORE_LEVEL;
  const maxed = upgradeStoreLevel(state, 'cafe-aurora');
  assert.equal(maxed.ok, false);
  assert.equal(maxed.reason, 'nivel-maximo');
  assert.equal(state.stats.money, 999999);
});

test('benefícios por nível variam por categoria (ênfase própria)', () => {
  const at = (typeId, level) => storeUpgradeEffects(
    storeDefById(typeId), { level, specialUpgrades: [] },
  );
  const food = at('cafeteria', 5);
  const fashion = at('roupas', 5);
  const tech = at('eletronicos', 5);
  const beauty = at('perfumaria', 5);
  // Alimentação: velocidade/capacidade lideram.
  assert.ok(food.serviceSpeedFactor > fashion.serviceSpeedFactor);
  assert.ok(food.capacityFactor > fashion.capacityFactor);
  // Moda: ticket/atratividade lideram.
  assert.ok(fashion.ticketFactor > food.ticketFactor);
  assert.ok(fashion.attractivenessFactor > tech.attractivenessFactor);
  // Tecnologia: eficiência da equipe lidera.
  assert.ok(tech.staffEfficiencyFactor > beauty.staffEfficiencyFactor);
  // Beleza: satisfação lidera.
  assert.ok(beauty.satisfactionBonus > food.satisfactionBonus);
  // Nível 1 sem especiais é neutro.
  const neutral = at('cafeteria', 1);
  assert.equal(neutral.ticketFactor, 1);
  assert.equal(neutral.capacityFactor, 1);
  assert.equal(neutral.rentFactor, 1);
});

test('melhorias especiais: 3 por categoria, desbloqueio por nível e efeito real', () => {
  for (const category of ['alimentacao', 'moda', 'tecnologia', 'beleza', 'casa', 'saude']) {
    const specials = specialsForCategory(category);
    assert.equal(specials.length, 3, category);
    assert.deepEqual(specials.map((s) => s.unlockLevel), [2, 4, 6], category);
    for (const special of specials) {
      assert.ok(special.costFactor > 0 && special.visual, special.id);
      assert.ok(Object.keys(special.effects).length >= 1, special.id);
    }
  }
  assert.equal(SPECIAL_UPGRADES.length, 24, '3 por categoria × 8 categorias');

  const state = createInitialState(1000000);
  // Nível 1: tudo bloqueado.
  let states = specialUpgradeStates(state, state.stores[0]);
  assert.ok(states.every((e) => e.status === 'bloqueada'));
  const locked = buySpecialUpgrade(state, 'cafe-aurora', 'cozinha-aprimorada');
  assert.equal(locked.ok, false);
  assert.equal(locked.reason, 'bloqueada');
  assert.equal(state.stats.money, 25000, 'não cobrou');

  // Nível 2 libera a cozinha aprimorada; comprar aumenta o ticket de verdade.
  upgradeStoreLevel(state, 'cafe-aurora');
  states = specialUpgradeStates(state, state.stores[0]);
  assert.equal(states[0].status, 'disponivel');
  assert.equal(states[1].status, 'bloqueada');
  const before = cafeEcon(state);
  const projection = projectStoreChange(state, 'cafe-aurora', (cloned) => {
    cloned.stores[0].specialUpgrades = ['cozinha-aprimorada'];
  });
  const bought = buySpecialUpgrade(state, 'cafe-aurora', 'cozinha-aprimorada');
  assert.equal(bought.ok, true);
  assert.equal(bought.cost, specialUpgradeCost(storeDefById('cafeteria'), bought.special));
  assert.deepEqual(state.stores[0].specialUpgrades, ['cozinha-aprimorada']);
  const after = cafeEcon(state);
  assert.ok(after.salesPerMin > before.salesPerMin, 'vendas sobem com a cozinha');
  approx(after.netPerMin - before.netPerMin, projection.storeNetDeltaPerMin, 0.001);
  assert.equal(
    specialUpgradeStates(state, state.stores[0])[0].status, 'comprada',
  );
  // Comprar de novo e especial de outra categoria são recusados sem cobrar.
  const money = state.stats.money;
  assert.equal(buySpecialUpgrade(state, 'cafe-aurora', 'cozinha-aprimorada').reason, 'ja-comprada');
  assert.equal(buySpecialUpgrade(state, 'cafe-aurora', 'provadores').reason, 'melhoria-invalida');
  assert.equal(state.stats.money, money);
  // Livro-caixa soma nível + especial.
  assert.equal(state.economy.totalUpgrades, 780 + bought.cost);
});

test('marcos visuais nos níveis 2, 4, 6, 8 e 10', () => {
  assert.deepEqual(
    UPGRADES_CONFIG.visualMilestones.map((m) => m.level), [2, 4, 6, 8, 10],
  );
  assert.equal(visualMilestonesFor(1).next.level, 2);
  assert.equal(visualMilestonesFor(1).reached.length, 0);
  assert.equal(visualMilestonesFor(5).reached.length, 2);
  assert.equal(visualMilestonesFor(5).next.level, 6);
  assert.equal(visualMilestonesFor(10).reached.length, 5);
  assert.equal(visualMilestonesFor(10).next, null);
});

test('satisfação é calculada e responde a fila, nível e equipe completa', () => {
  const state = createInitialState(1000000);
  const base = cafeEcon(state);
  assert.ok(base.satisfaction >= 35 && base.satisfaction <= 99);
  // Loja evoluída atende melhor e satisfaz mais.
  state.stores[0].level = 6;
  const leveled = cafeEcon(state);
  assert.ok(leveled.satisfaction > base.satisfaction);
  assert.ok(leveled.customersPerMin > base.customersPerMin);
  // Sem equipe, ninguém é atendido e a satisfação despenca.
  state.stores[0].level = 1;
  state.stores[0].staff = [];
  state.stores[0].employees = 0;
  const empty = cafeEcon(state);
  assert.equal(empty.customersPerMin, 0);
  assert.ok(empty.satisfaction < base.satisfaction);
  // Média do shopping existe e é ponderada.
  const report = computeEconomy(createInitialState(1000000));
  assert.ok(report.totals.satisfaction > 0);
});

test('XP do shopping soma lojas, níveis, especiais, receita e reputação', () => {
  const state = createInitialState(1000000);
  const startXp = mallXp(state);
  assert.ok(startXp > 0 && startXp < 170, `XP inicial ${startXp}`);
  assert.equal(effectiveMallLevel(state), 1);
  assert.equal(mallLevelFromXp(169), 1);
  assert.equal(mallLevelFromXp(170), 2);
  assert.equal(mallLevelFromXp(999999), 10);

  buildStore(state, 'sorveteria', 'lote-2');
  buildStore(state, 'hamburgueria', 'lote-3');
  assert.ok(mallXp(state) > startXp, 'construir rende XP');
  assert.equal(effectiveMallLevel(state), 1, 'ainda não é nível 2 só construindo');
  upgradeStoreLevel(state, 'cafe-aurora');
  upgradeStoreLevel(state, 'cafe-aurora');
  state.economy.totalSales = 9500; // receita acumulada de uma sessão (XP de receita recalibrado no polimento)
  const sync = syncMallProgression(state);
  assert.equal(sync.level, 2, 'nível 2 alcançável numa sessão');
  assert.equal(sync.leveledUp, true);
  assert.ok(sync.unlocks.some((u) => u.includes('TechPoint')));
  const progress = mallProgress(state);
  assert.equal(progress.level, 2);
  assert.ok(progress.xpMissing > 0, 'falta XP para o nível 3');
  assert.ok(progress.percent >= 0 && progress.percent <= 1);
});

test('nível 2 do shopping desbloqueia a TechPoint de verdade', () => {
  const state = createInitialState(1000000);
  const tech = storeDefById('eletronicos');
  assert.equal(isUnlocked(tech, state), false);
  assert.equal(
    catalogWithStatus(state).find((e) => e.def.id === 'eletronicos').status,
    'bloqueada',
  );
  // Progresso real até o nível 2 (lojas + níveis + receita).
  buildStore(state, 'sorveteria', 'lote-2');
  buildStore(state, 'hamburgueria', 'lote-3');
  upgradeStoreLevel(state, 'cafe-aurora');
  upgradeStoreLevel(state, 'cafe-aurora');
  state.economy.totalSales = 9500;
  syncMallProgression(state);
  assert.equal(state.stats.mallLevel, 2);
  assert.equal(isUnlocked(tech, state), true);
  state.stats.money = 99999;
  const built = buildStore(state, 'eletronicos', 'lote-4');
  assert.equal(built.ok, true, 'TechPoint construível após o nível 2');
});

test('reputação 0–100 alimenta XP/fluxo e nunca regride o nível guardado', () => {
  const state = createInitialState(1000000);
  const report = computeEconomy(state);
  const { target } = reputationTarget(state, report);
  assert.ok(target >= 15 && target <= 30, `alvo inicial ${target} (Local)`);
  assert.equal(categoryForScore(state.stats.reputation).id, 'local');
  // Reputação maior → popularidade maior → mais fluxo potencial.
  const popular = popularityFor({ ...state, reputation: { score: 80 } });
  const unknown = popularityFor({ ...state, reputation: { score: 10 } });
  assert.ok(popular.trafficFactor > unknown.trafficFactor);
  assert.ok(Math.abs(popularityFor(state).trafficFactor - 1) < 0.03,
    'início aproximadamente neutro no fluxo');
  // Save com nível guardado alto não regride mesmo com XP baixo.
  state.stats.mallLevel = 5;
  const sync = syncMallProgression(state);
  assert.equal(sync.level, 5);
  assert.equal(sync.leveledUp, false);
  assert.equal(effectiveMallLevel(state), 5);
});

test('níveis do shopping dão vagas extras de equipe', () => {
  const cafe = storeDefById('cafeteria');
  assert.equal(mallStaffSlotBonus(1), 0);
  assert.equal(mallStaffSlotBonus(4), 1);
  assert.equal(mallStaffSlotBonus(7), 2);
  // Porte médio do Café soma +1 vaga (Etapa 18).
  assert.equal(maxStaffFor(cafe, 1, undefined, 1), 7);
  assert.equal(maxStaffFor(cafe, 1, undefined, 4), 8);
  assert.equal(maxStaffFor(cafe, 1, undefined, 7), 9);
  // E subir o nível da loja continua abrindo vagas.
  assert.ok(maxStaffFor(cafe, 3, undefined, 1) > maxStaffFor(cafe, 1, undefined, 1));
});

test('migração v4 → v14 preserva lojas/equipe/dinheiro e saneia especiais', () => {
  const v4 = {
    version: 4,
    stats: { money: 12345, mallLevel: 1, reputation: 4.6 },
    stores: [{
      id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 3,
      employees: 3,
      staff: [
        { id: 'f1', name: 'Ana Beatriz', role: 'atendente', level: 2 },
        { id: 'f2', name: 'Lucas Silva', role: 'atendente', level: 1 },
        { id: 'f3', name: 'Maria Clara', role: 'caixa', level: 1 },
      ],
      specialUpgrades: ['cozinha-aprimorada', 'cozinha-aprimorada', 'provadores', 'lixo'],
      builtAt: null,
    }],
    economy: {
      totalSales: 5000, totalRent: 800, totalSalaries: 900,
      totalMaintenance: 200, totalOperational: 300, totalConstruction: 0,
      totalStaffing: 250, lastAccrualAt: 10, lastSeenAt: 10,
    },
    camera: { targetX: 0, targetZ: 2, distance: 54 },
    settings: { quality: 'alta' },
    selectedStoreId: null,
    nextStaffSeq: 4,
    managerLevels: {},
    createdAt: 1,
    updatedAt: 2,
  };
  const s = sanitizeState(v4, 1000000);
  assert.equal(s.version, 22);
  assert.equal(s.stats.money, 12345);
  assert.equal(s.stores[0].level, 3, 'nível da loja preservado');
  assert.equal(s.stores[0].staff.length, 3, 'equipe preservada');
  assert.deepEqual(
    s.stores[0].specialUpgrades, ['cozinha-aprimorada'],
    'duplicada, de outra categoria e lixo são removidos',
  );
  assert.equal(s.economy.totalUpgrades, 0, 'livro-caixa novo começa zerado');
  assert.equal(s.economy.totalStaffing, 250);
  assert.deepEqual(s.expansionsUnlocked, []);
  // A loja migrada já fatura com nível + especial aplicados.
  assert.ok(cafeEcon(s).netPerMin > cafeEcon(createInitialState(1000000)).netPerMin);
});

test('save adulterado: nível absurdo e expansões inválidas são saneados', () => {
  const s = sanitizeState({
    version: 5,
    stats: { money: 1000, mallLevel: 1, reputation: 4.6 },
    stores: [{
      id: 'x', typeId: 'sorveteria', lotId: 'lote-2', level: 99,
      specialUpgrades: ['mais-mesas', 'mais-mesas'], builtAt: 5,
    }],
    expansionsUnlocked: ['expansao-oeste', 'expansao-oeste', 'narnia'],
  }, 1000000);
  const gelato = s.stores.find((store) => store.typeId === 'sorveteria');
  assert.equal(gelato.level, MAX_STORE_LEVEL);
  assert.deepEqual(gelato.specialUpgrades, ['mais-mesas']);
  assert.deepEqual(s.expansionsUnlocked, ['expansao-oeste']);
  assert.ok(s.stats.mallLevel >= 1);
});

test('lucro continua positivo evoluindo lojas e comprando especiais', () => {
  const state = createInitialState(1000000);
  state.stats.money = 999999;
  buildStore(state, 'restaurante', 'lote-2');
  buildStore(state, 'hamburgueria', 'lote-3');
  buildStore(state, 'roupas', 'lote-4');
  buildStore(state, 'sorveteria', 'lote-5');
  for (const store of [...state.stores]) {
    for (let i = 0; i < 5; i++) upgradeStoreLevel(state, store.id);
    for (const entry of specialUpgradeStates(state, store)) {
      if (entry.status === 'disponivel') buySpecialUpgrade(state, store.id, entry.special.id);
    }
  }
  const report = computeEconomy(state);
  assert.ok(report.totals.netPerMin > 0, `líquido ${report.totals.netPerMin}`);
  for (const store of report.stores) {
    assert.ok(store.netPerMin > 0, `${store.name} lucrando no nível ${store.level}`);
    assert.ok(store.satisfaction >= 35 && store.satisfaction <= 99, store.name);
  }
  assert.ok(state.economy.totalUpgrades > 0, 'melhorias no livro-caixa');
  assert.ok(state.stats.money >= 0, 'saldo nunca negativo');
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

