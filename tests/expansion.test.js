// Prompt 07 — expansão do mapa, setores, bônus, novas categorias e estágios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES, LOTS, STORE_CATALOG, lotById, lotsOfSector, storeDefById,
} from '../src/data/catalog.js';
import { EXPANSIONS, MALL_STAGES, SECTORS } from '../src/data/expansionConfig.js';
import { ECONOMY_CONFIG } from '../src/data/economyConfig.js';
import { UPGRADES_CONFIG, specialsForCategory } from '../src/data/upgradesConfig.js';
import { createInitialState as createEmptyInitialState, sanitizeState } from '../src/state/gameState.js';
import {
  buildStore, freeLots, isUnlocked, storeStatus, validatePlacement,
} from '../src/systems/construction.js';
import { computeEconomy, estimateCandidate } from '../src/systems/economy.js';
import {
  buyExpansion, cameraBoundsFor, expansionReport, expansionStatus,
  isLotUnlocked, mallStage, overviewFor, sanitizeExpansions, sectorBonusFor,
  validateExpansionPurchase,
} from '../src/systems/expansion.js';
import { mallProgress, mallXpBreakdown } from '../src/systems/progression.js';
import { clampDistance, clampTarget } from '../src/camera/cameraMath.js';

const approx = (actual, expected, tolerance = 0.01, message = '') => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message} esperado ~${expected}, veio ${actual}`,
  );
};

function richState(mallLevel = 10) {
  const state = createInitialState();
  state.stats.money = 500000;
  state.stats.mallLevel = mallLevel;
  return state;
}

test('mapa completo: 5 setores compráveis + praça, 20 lotes, identidades cobertas', () => {
  assert.equal(EXPANSIONS.length, 5);
  assert.equal(SECTORS.length, 6);
  assert.equal(LOTS.length, 20);
  assert.equal(lotsOfSector('praca-inicial').length, 5);
  for (const expansion of EXPANSIONS) {
    assert.equal(lotsOfSector(expansion.id).length, 3, expansion.id);
  }
  const identities = new Set(SECTORS.flatMap((s) => s.categories));
  assert.deepEqual(
    [...identities].sort(),
    CATEGORIES.map((c) => c.id).sort(),
    'toda categoria tem um setor com bônus',
  );
  // Pavimentos futuros preparados: tudo no térreo por enquanto.
  assert.ok(SECTORS.every((s) => s.floor === 0));
  assert.ok(LOTS.every((lot) => lot.floor === 0 && lot.sectorId));
  // Custos e requisitos progressivos.
  const costs = EXPANSIONS.map((e) => e.cost);
  assert.deepEqual(costs, [...costs].sort((a, b) => a - b));
  assert.deepEqual(EXPANSIONS.map((e) => e.mallLevel), [2, 3, 4, 5, 6]);
});

test('comprar expansão deduz pelo livro-caixa, libera lotes e rende 150 XP', () => {
  const state = richState(2);
  const xpBefore = mallXpBreakdown(state).parts.expansions;
  assert.equal(freeLots(state).length, 4);
  const result = buyExpansion(state, 'expansao-oeste', 2);
  assert.equal(result.ok, true);
  assert.equal(result.cost, 14000);
  assert.equal(result.xp, 150);
  assert.equal(state.stats.money, 500000 - 14000);
  assert.equal(state.economy.totalExpansion, 14000);
  assert.deepEqual(state.expansionsUnlocked, ['expansao-oeste']);
  assert.equal(freeLots(state).length, 7, '3 lotes novos livres');
  assert.equal(mallXpBreakdown(state).parts.expansions - xpBefore, 150);
  assert.equal(expansionStatus(state, 'expansao-oeste', 2).status, 'desbloqueada');
  // Comprar de novo não cobra.
  const again = buyExpansion(state, 'expansao-oeste', 2);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'ja-desbloqueada');
  assert.equal(state.stats.money, 500000 - 14000);
});

test('expansão exige nível e saldo com avisos claros, sem cobrar', () => {
  const state = createInitialState(); // nível 1, R$ 25 mil
  const noLevel = validateExpansionPurchase(state, 'expansao-oeste', 1);
  assert.equal(noLevel.ok, false);
  assert.equal(noLevel.reason, 'sem-nivel');
  assert.match(noLevel.message, /nível 2/);
  state.stats.money = 1000;
  const noMoney = buyExpansion(state, 'expansao-oeste', 2);
  assert.equal(noMoney.ok, false);
  assert.equal(noMoney.reason, 'sem-saldo');
  assert.match(noMoney.message, /faltam R\$ 13\.000/);
  assert.equal(state.stats.money, 1000, 'saldo intacto');
  assert.deepEqual(state.expansionsUnlocked, []);
  const invalid = buyExpansion(state, 'expansao-lua', 10);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.reason, 'invalida');
  // Relatório lista os 5 setores com estado/custo/requisito/lotes.
  const report = expansionReport(state, 1);
  assert.equal(report.length, 5);
  assert.ok(report.every((r) => r.lotCount === 3 && r.expansion.cost > 0));
});

test('lote de setor bloqueado não constrói; desbloqueado constrói no mesmo sistema', () => {
  const state = richState(2);
  const blocked = validatePlacement(state, 'restaurante', 'lote-oeste-1');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'setor-bloqueado');
  assert.equal(buildStore(state, 'restaurante', 'lote-oeste-1').ok, false);
  buyExpansion(state, 'expansao-oeste', 2);
  const built = buildStore(state, 'restaurante', 'lote-oeste-1');
  assert.equal(built.ok, true);
  assert.equal(built.store.floor, 0);
  // Sobreposição continua impossível no lote novo.
  assert.equal(validatePlacement(state, 'hamburgueria', 'lote-oeste-1').reason, 'lote-ocupado');
  assert.equal(isLotUnlocked(state, lotById('lote-leste-1')), false);
});

test('bônus de setor é real (+12% vendas, +4 satisfação) sem obrigar posição', () => {
  const state = richState(3);
  buyExpansion(state, 'expansao-oeste', 3); // Alimentação
  buyExpansion(state, 'expansao-leste', 3); // Moda
  // Restaurante (alimentação) no setor oeste: bônus ativo.
  const bonus = sectorBonusFor(storeDefById('restaurante'), lotById('lote-oeste-2'));
  assert.equal(bonus.active, true);
  assert.equal(bonus.salesPercent, 12);
  assert.equal(bonus.satisfactionPoints, 4);
  // O mesmo restaurante no setor leste (moda) pode construir, sem bônus.
  assert.equal(sectorBonusFor(storeDefById('restaurante'), lotById('lote-leste-2')).active, false);
  assert.equal(validatePlacement(state, 'restaurante', 'lote-leste-2').ok, true);

  // Projeção do menu com o lote-alvo bate com o resultado real após construir.
  const estimate = estimateCandidate(state, 'restaurante', 'lote-oeste-2');
  assert.equal(estimate.sectorBonusActive, true);
  assert.equal(estimate.sectorName, 'Setor Oeste');
  buildStore(state, 'restaurante', 'lote-oeste-2');
  const actual = computeEconomy(state).stores.find((s) => s.typeId === 'restaurante');
  approx(actual.netPerMin, estimate.netPerMin, 0.01, 'projeção com bônus = real');
  approx(actual.salesPerMin, estimate.salesPerMin, 0.01, 'vendas projetadas = reais');
  assert.equal(actual.sectorBonusActive, true);

  // Comparação honesta: mesma loja fora do setor vende menos.
  const other = richState(3);
  buyExpansion(other, 'expansao-oeste', 3);
  buyExpansion(other, 'expansao-leste', 3);
  buildStore(other, 'restaurante', 'lote-leste-2');
  const outside = computeEconomy(other).stores.find((s) => s.typeId === 'restaurante');
  assert.equal(outside.sectorBonusActive, false);
  approx(actual.salesPerMin / outside.salesPerMin, 1.12, 0.001, 'vendas +12% no setor');
  approx(actual.satisfaction - outside.satisfaction, 4, 0.001, 'satisfação +4 no setor');
});

test('novas categorias Lazer e Serviços: lojas, economia, melhorias e desbloqueio', () => {
  for (const category of ['lazer', 'servicos']) {
    assert.ok(ECONOMY_CONFIG.categories[category], `economia de ${category}`);
    assert.ok(UPGRADES_CONFIG.categoryProfiles[category], `perfil de ${category}`);
    const specials = specialsForCategory(category);
    assert.equal(specials.length, 3, category);
    assert.deepEqual(specials.map((s) => s.unlockLevel), [2, 4, 6], category);
    assert.equal(STORE_CATALOG.filter((d) => d.category === category).length,
      category === 'lazer' ? 10 : 5, category); // Etapa 14 + Etapa 18 (viagens/lavanderia em serviços)
  }
  const state = createInitialState();
  // No início, as 4 novas estão bloqueadas com requisito progressivo.
  for (const typeId of ['cinema', 'fliperama', 'banco', 'petshop']) {
    assert.equal(storeStatus(storeDefById(typeId), state), 'bloqueada', typeId);
  }
  // Banco no nível 3, cinema no nível 4.
  state.stats.mallLevel = 3;
  assert.equal(isUnlocked(storeDefById('banco'), state), true);
  assert.equal(isUnlocked(storeDefById('cinema'), state), false);
  state.stats.mallLevel = 4;
  assert.equal(isUnlocked(storeDefById('cinema'), state), true);
});

test('estágios do shopping avançam com as expansões', () => {
  const state = richState(10);
  assert.equal(mallStage(state).name, 'Pequena Praça Comercial');
  assert.equal(mallStage(state).next.name, 'Praça Comercial Ampliada');
  const names = [mallStage(state).name];
  for (const expansion of EXPANSIONS) {
    buyExpansion(state, expansion.id, 10);
    names.push(mallStage(state).name);
  }
  assert.deepEqual(names, MALL_STAGES.map((s) => s.name));
  assert.equal(mallStage(state).next, null);
  assert.equal(mallStage(state).index, 5);
});

test('limites de câmera acompanham os setores desbloqueados', () => {
  const state = createInitialState();
  const initial = cameraBoundsFor(state);
  assert.ok(initial.minX >= -42 && initial.maxX <= 42, 'praça + margem');
  assert.ok(initial.minZ >= -41, 'margem para ver o setor norte cercado');
  const west = richState(2);
  buyExpansion(west, 'expansao-oeste', 2);
  const westBounds = cameraBoundsFor(west);
  assert.ok(westBounds.minX < initial.minX - 8, 'oeste desbloqueado amplia o limite');
  assert.equal(clampTarget({ x: -999, z: 0 }, westBounds).x, westBounds.minX);
  const full = richState(10);
  for (const expansion of EXPANSIONS) buyExpansion(full, expansion.id, 10);
  const fullBounds = cameraBoundsFor(full);
  assert.ok(fullBounds.minZ <= -70, 'alcança os setores do fundo');
  assert.ok(fullBounds.maxDistance > initial.maxDistance, 'zoom out cresce com o complexo');
  assert.equal(clampDistance(9999, fullBounds.maxDistance), fullBounds.maxDistance);
  const overview = overviewFor(full);
  assert.ok(overview.distance >= 120, 'visão geral afasta o bastante');
  assert.ok(overview.z < -15, 'centro da visão geral vai para o fundo do mapa');
});

test('migração v5 → v14 preserva tudo e expansões persistem com lotes ocupáveis', () => {
  const v5 = {
    version: 5,
    stats: { money: 43210, mallLevel: 3, reputation: 4.5 },
    stores: [
      { id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 3, employees: 3, specialUpgrades: ['cozinha-aprimorada'], builtAt: null },
      { id: 'roupas-lote-2', typeId: 'roupas', lotId: 'lote-2', level: 2, employees: 4, specialUpgrades: [], builtAt: 123 },
    ],
    economy: { totalSales: 9000, totalRent: 500, totalConstruction: 9000, totalUpgrades: 1000, lastSeenAt: 999 },
    expansionsUnlocked: ['expansao-oeste', 'expansao-oeste', 'invalida', 42],
    camera: { targetX: -36, targetZ: 0, distance: 58 },
    settings: { quality: 'media' },
  };
  const s = sanitizeState(v5, 100000);
  assert.equal(s.version, 23);
  assert.equal(s.stats.money, 43210);
  assert.equal(s.stores.length, 2);
  assert.equal(s.stores[0].level, 3);
  assert.deepEqual(s.expansionsUnlocked, ['expansao-oeste'], 'duplicada/inválida saneadas');
  assert.equal(s.camera.targetX, -36, 'câmera em setor distante não é puxada de volta');
  assert.ok(freeLots(s).some((lot) => lot.id === 'lote-oeste-1'), 'lote novo ocupável após recarregar');
  assert.equal(buildStore(s, 'restaurante', 'lote-oeste-1').ok, true);
  assert.ok(s.stats.mallLevel >= 3, 'nível nunca regride');
});

test('saneamento de expansões e loja em setor implica setor desbloqueado', () => {
  assert.deepEqual(sanitizeExpansions(null), []);
  assert.deepEqual(sanitizeExpansions(['x', 'expansao-leste', 'expansao-leste']), ['expansao-leste']);
  const tampered = sanitizeState({
    version: 6,
    stats: { money: 1000, mallLevel: 1, reputation: 4.4 },
    stores: [
      { id: 'cinema-lote-nordeste-3', typeId: 'cinema', lotId: 'lote-nordeste-3', level: 1, employees: 6, builtAt: 5 },
    ],
    expansionsUnlocked: [],
  }, 50000);
  assert.ok(tampered.expansionsUnlocked.includes('expansao-nordeste'),
    'progresso conquistado não é roubado pelo saneamento');
});

test('mapa completo com 15 lojas fatura positivo e XP de expansão conta', () => {
  const state = richState(10);
  state.missions.bonusXp = 2000; // shopping desenvolvido (XP recalibrado no polimento)
  state.stats.money = 2_000_000; // setores tardios mais caros no polimento
  for (const expansion of EXPANSIONS) buyExpansion(state, expansion.id, 10);
  const placements = [
    ['restaurante', 'lote-oeste-1'], ['hamburgueria', 'lote-oeste-2'],
    ['sorveteria', 'lote-oeste-3'], ['roupas', 'lote-leste-1'],
    ['calcados', 'lote-leste-2'], ['acessorios', 'lote-leste-3'],
    ['cosmeticos', 'lote-norte-1'], ['perfumaria', 'lote-norte-2'],
    ['celulares', 'lote-noroeste-1'], ['eletronicos', 'lote-noroeste-2'],
    ['cinema', 'lote-nordeste-3'], ['fliperama', 'lote-nordeste-1'],
    ['banco', 'lote-nordeste-2'], ['petshop', 'lote-2'],
  ];
  for (const [typeId, lotId] of placements) {
    assert.equal(buildStore(state, typeId, lotId).ok, true, `${typeId} em ${lotId}`);
  }
  assert.equal(state.stores.length, 15);
  const report = computeEconomy(state);
  assert.ok(report.totals.netPerMin > 0, `líquido positivo: ${report.totals.netPerMin}`);
  for (const store of report.stores) {
    assert.ok(store.netPerMin > 0, `${store.name} positivo (${store.netPerMin})`);
  }
  assert.equal(mallXpBreakdown(state).parts.expansions, 750);
  assert.ok(mallProgress(state).level >= 6);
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

