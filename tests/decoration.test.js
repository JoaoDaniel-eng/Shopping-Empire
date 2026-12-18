// Testes da Etapa 11: catálogo de decoração, posicionamento livre com
// sobreposição proibida, compra/mover/vender no livro-caixa, beleza 0–100
// com tetos anti-abuso, efeitos reais (satisfação, popularidade, setor),
// desbloqueios progressivos, conquistas/diária e save v10 com saneamento.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DECORATION_CATEGORIES, DECORATION_CATALOG, DECORATION_CONFIG,
  decorationDefById,
} from '../src/data/decorationConfig.js';
import {
  SAVE_VERSION, createInitialState as createEmptyInitialState, loadState, sanitizeState, saveState,
} from '../src/state/gameState.js';
import { computeEconomy, ledgerTotals } from '../src/systems/economy.js';
import {
  buyDecoration, decorationBeauty, decorationCatalogWithStatus,
  decorationEffects, decorationReport, decorationSectorBonus,
  effectiveBeautyPoints, isDecorationUnlocked, moveDecoration,
  sellDecoration, snapDecorationPosition, validateDecorationPlacement,
} from '../src/systems/decoration.js';
import {
  claimMissionReward, ensureDailyMissions, metricValue, missionReport,
  recordMissionEvent, syncMissionStats,
} from '../src/systems/missions.js';
import {
  popularityFor, reputationTarget, visitorSatisfaction,
} from '../src/systems/reputation.js';

const ALL_SECTORS = [
  'expansao-oeste', 'expansao-leste', 'expansao-norte',
  'expansao-noroeste', 'expansao-nordeste',
];

function richState({ mallLevel = 1, sectors = [] } = {}) {
  const state = createInitialState(1000000);
  state.stats.money = 1000000;
  state.stats.mallLevel = mallLevel;
  state.expansionsUnlocked = [...sectors];
  return state;
}

/** Sete decorações variadas na praça inicial (posições válidas conhecidas). */
function decoratedPlaza() {
  const state = richState();
  const spots = [
    ['canteiro-flores', -12, 18], ['banco-madeira', 12, 18],
    ['arvore-sombra', -12, -19], ['poste-luminaria', 12, -19],
    ['lixeira-parque', -20, 19], ['placa-boas-vindas', 20, 19],
    ['pedra-jardim', -7, 23],
  ];
  for (const [typeId, x, z] of spots) {
    const result = buyDecoration(state, typeId, x, z, 0);
    assert.equal(result.ok, true, `${typeId} em (${x},${z}): ${result.message ?? ''}`);
  }
  return state;
}

test('catálogo: 23 objetos nas 10 categorias do Joao, preços e pegadas reais', () => {
  assert.equal(DECORATION_CATALOG.length, 23);
  assert.equal(DECORATION_CATEGORIES.length, 10);
  for (const category of DECORATION_CATEGORIES) {
    const items = DECORATION_CATALOG.filter((d) => d.category === category.id);
    assert.ok(items.length >= 2 && items.length <= 3, category.id);
  }
  const ids = new Set();
  for (const def of DECORATION_CATALOG) {
    assert.ok(!ids.has(def.id), def.id);
    ids.add(def.id);
    assert.ok(def.price > 0 && def.beauty > 0, def.id);
    assert.ok(def.footprint.w > 0 && def.footprint.d > 0, def.id);
    assert.ok(def.name.length > 2 && def.description.length > 10, def.id);
  }
  // Primeira decoração acessível no início; monumento é investimento.
  const prices = DECORATION_CATALOG.map((d) => d.price);
  assert.ok(Math.min(...prices) <= 200);
  assert.equal(decorationDefById('monumento-imperial').price, Math.max(...prices));
});

test('desbloqueios progressivos: básicas no início, especiais por nível/reputação/conquista', () => {
  const start = richState();
  const basics = DECORATION_CATALOG.filter((d) => d.unlock.type === 'start');
  assert.ok(basics.length >= 7);
  for (const def of basics) assert.equal(isDecorationUnlocked(def, start), true, def.id);
  assert.equal(isDecorationUnlocked(decorationDefById('fonte-pequena'), start), false);
  assert.equal(isDecorationUnlocked(decorationDefById('escultura-esfera'), start), false);

  const mid = richState({ mallLevel: 3 });
  assert.equal(isDecorationUnlocked(decorationDefById('fonte-pequena'), mid), true);
  assert.equal(isDecorationUnlocked(decorationDefById('palmeira-imperial'), mid), false);

  const prestigious = richState({ mallLevel: 10 });
  prestigious.reputation.peakCategoryIndex = 4;
  assert.equal(isDecorationUnlocked(decorationDefById('escultura-estrela'), prestigious), true);
  assert.equal(isDecorationUnlocked(decorationDefById('monumento-imperial'), prestigious), false);
  prestigious.reputation.peakCategoryIndex = 5;
  assert.equal(isDecorationUnlocked(decorationDefById('monumento-imperial'), prestigious), true);

  const achiever = richState({ mallLevel: 10 });
  assert.equal(isDecorationUnlocked(decorationDefById('arco-floral'), achiever), false);
  achiever.missions.claimedAchievements = ['beleza-50'];
  assert.equal(isDecorationUnlocked(decorationDefById('arco-floral'), achiever), true);

  // Requisito sempre visível no item bloqueado do catálogo.
  const catalog = decorationCatalogWithStatus(start);
  const fountain = catalog.find((e) => e.def.id === 'fonte-pequena');
  assert.equal(fountain.status, 'bloqueada');
  assert.match(fountain.requirement, /nível 3/);
});

test('posicionamento: válido na praça e no espaço reservado; inválidos recusados', () => {
  const state = richState({ sectors: ['expansao-oeste'] });
  assert.equal(validateDecorationPlacement(state, 'banco-madeira', 12, 18, 0).ok, true);
  // Espaço reservado do Setor Oeste.
  const pad = validateDecorationPlacement(state, 'fonte-pequena', -46.8, 20.8, 0);
  assert.equal(pad.ok, true, pad.message);
  assert.equal(pad.area.id, 'expansao-oeste');
  // Fonte central, caminho principal, lote com loja, setor bloqueado, fora do mapa.
  assert.equal(validateDecorationPlacement(state, 'banco-madeira', 0, 0, 0).ok, false);
  assert.equal(validateDecorationPlacement(state, 'arvore-sombra', 0, 16, 0).ok, false);
  assert.equal(validateDecorationPlacement(state, 'arvore-sombra', -17, -9, 0).ok, false);
  assert.equal(validateDecorationPlacement(state, 'arvore-sombra', 39, 0, 0).ok, false);
  assert.equal(validateDecorationPlacement(state, 'arvore-sombra', 60, 60, 0).ok, false);
  // Grade fina de encaixe.
  assert.deepEqual(snapDecorationPosition(12.24, 18.26), { x: 12, z: 18.5 });
});

test('sobreposição com decoração existente é proibida; encostar lado a lado pode', () => {
  const state = richState();
  assert.equal(buyDecoration(state, 'banco-madeira', 12, 18, 0).ok, true);
  const overlap = validateDecorationPlacement(state, 'banco-madeira', 12.5, 18, 0);
  assert.equal(overlap.ok, false);
  assert.match(overlap.message, /sobrepõe/);
  assert.equal(validateDecorationPlacement(state, 'banco-madeira', 14.5, 18, 0).ok, true);
});

test('rotação muda a pegada e a validade de objeto alongado', () => {
  const state = richState();
  // Placa 2,8×1,2 ao sul do Lote 4: deitada cabe, girada invade o lote.
  const flat = validateDecorationPlacement(state, 'placa-boas-vindas', 20, 16.5, 0);
  const rotated = validateDecorationPlacement(state, 'placa-boas-vindas', 20, 16.5, 90);
  assert.notEqual(flat.ok, rotated.ok);
});

test('comprar cobra uma vez e entra no livro-caixa; recusas não cobram', () => {
  const state = richState();
  const moneyBefore = state.stats.money;
  const result = buyDecoration(state, 'banco-madeira', 12, 18, 45);
  assert.equal(result.ok, true);
  assert.equal(state.stats.money, moneyBefore - 400);
  assert.equal(result.placed.rotation, 45);
  assert.equal(ledgerTotals(state.economy).totalDecorations, 400);

  const poor = createInitialState(1000000);
  poor.stats.money = 100;
  assert.equal(buyDecoration(poor, 'banco-madeira', 12, 18, 0).ok, false);
  assert.equal(poor.stats.money, 100);
  assert.equal(poor.decorations.length, 0);

  const locked = richState();
  assert.equal(buyDecoration(locked, 'fonte-pequena', 12, 18, 0).ok, false);
  assert.equal(locked.decorations.length, 0);

  const invalid = richState();
  assert.equal(buyDecoration(invalid, 'banco-madeira', 0, 0, 0).ok, false);
  assert.equal(invalid.stats.money, 1000000);
});

test('mover é grátis e vender devolve 50% no livro-caixa', () => {
  const state = richState();
  const bought = buyDecoration(state, 'arvore-sombra', -12, -19, 0);
  const moneyAfterBuy = state.stats.money;
  const moved = moveDecoration(state, bought.placed.id, 12, -19, 90);
  assert.equal(moved.ok, true);
  assert.equal(state.stats.money, moneyAfterBuy);
  assert.equal(state.decorations[0].x, 12);
  assert.equal(state.decorations[0].rotation, 90);
  // Mover para cima da fonte é recusado e mantém o lugar.
  assert.equal(moveDecoration(state, bought.placed.id, 0, 0, 0).ok, false);
  assert.equal(state.decorations[0].x, 12);

  const sold = sellDecoration(state, bought.placed.id);
  assert.equal(sold.ok, true);
  assert.equal(sold.refund, 225); // 50% de R$ 450
  assert.equal(state.stats.money, moneyAfterBuy + 225);
  assert.equal(state.decorations.length, 0);
  assert.equal(ledgerTotals(state.economy).totalDecorationSales, 225);
  assert.equal(sellDecoration(state, 'decor-999').ok, false);
  assert.equal(moveDecoration(state, 'decor-999', 0, 18, 0).ok, false);
});

test('beleza: base do paisagismo, praça decorada e complexo bem decorado', () => {
  const start = richState();
  assert.equal(decorationBeauty(start).score, 15);

  const plaza = decoratedPlaza();
  const plazaBeauty = decorationBeauty(plaza);
  assert.ok(plazaBeauty.score > 45 && plazaBeauty.score < 55, plazaBeauty.score);
  assert.equal(plazaBeauty.categoryCount, 7);
  assert.equal(plazaBeauty.placedCount, 7);

  // Complexo: todos os setores, objetos variados espalhados.
  const complex = richState({ mallLevel: 10, sectors: ALL_SECTORS });
  complex.reputation.peakCategoryIndex = 5;
  complex.missions.claimedAchievements = ['beleza-50'];
  const spots = [
    ['canteiro-flores', -12, 18], ['banco-madeira', 12, 18],
    ['arvore-sombra', -12, -19], ['poste-luminaria', 12, -19],
    ['lixeira-parque', -20, 19], ['placa-boas-vindas', 20, 19],
    ['pedra-jardim', -7, 23], ['arvore-florida', 20, -19],
    ['jardim-borboletas', -46.8, 20.8], ['fonte-pequena', 46.8, 20.8],
    ['pergolado-videira', 24.5, -29.4], ['escultura-esfera', -27.2, -66.6],
    ['monumento-imperial', 27.2, -66.6], ['espelho-dagua', 5.8, -57],
    ['bandeirolas-festa', -20, -19], ['luminaria-dupla', -39, -23],
    ['lixeira-reciclagem', 39, -23], ['palmeira-imperial', -25, 18],
    ['totem-direcional', 25.5, -12], ['arco-floral', 12, 23.5],
  ];
  for (const [typeId, x, z] of spots) {
    const result = buyDecoration(complex, typeId, x, z, 0);
    assert.equal(result.ok, true, `${typeId} em (${x},${z}): ${result.message ?? ''}`);
  }
  const complexBeauty = decorationBeauty(complex);
  assert.ok(complexBeauty.score > 80, complexBeauty.score);
  assert.ok(complexBeauty.score <= 100);
  assert.ok(complexBeauty.areaCount >= 6, complexBeauty.areaCount);
});

test('anti-abuso: repetir o objeto mais barato rende cada vez menos e tem teto', () => {
  const state = richState();
  let placed = 0;
  for (let x = -26; x <= 26 && placed < DECORATION_CONFIG.maxPlaced; x += 1.5) {
    for (let z = -25; z <= 25 && placed < DECORATION_CONFIG.maxPlaced; z += 1.5) {
      if (buyDecoration(state, 'lixeira-parque', x, z, 0).ok) placed += 1;
    }
  }
  assert.equal(placed, DECORATION_CONFIG.maxPlaced);
  const spamBeauty = decorationBeauty(state).score;
  assert.ok(spamBeauty < 40, `spam de lixeiras: ${spamBeauty}`);
  // Limite total protege a performance e é recusado sem cobrar.
  const moneyBefore = state.stats.money;
  const over = buyDecoration(state, 'lixeira-parque', 0, 23, 0);
  assert.equal(over.ok, false);
  assert.equal(over.reason, 'limite');
  assert.equal(state.stats.money, moneyBefore);
  const catalog = decorationCatalogWithStatus(state);
  assert.equal(catalog.find((e) => e.def.id === 'banco-madeira').status, 'limite');

  // Retorno decrescente por tipo: a 2ª igual vale menos que a 1ª.
  const one = effectiveBeautyPoints([{ typeId: 'banco-madeira' }]);
  const two = effectiveBeautyPoints([{ typeId: 'banco-madeira' }, { typeId: 'banco-madeira' }]);
  assert.ok(two - one < one);
});

test('efeitos reais com teto: satisfação, popularidade e reputação sem duplicar', () => {
  const plain = richState();
  const decorated = decoratedPlaza();
  const effects = decorationEffects(decorated);
  assert.ok(effects.satisfactionBonus > 2 && effects.satisfactionBonus <= 6);
  assert.ok(effects.popularityBonus > 2 && effects.popularityBonus <= 6);

  const satisfactionPlain = visitorSatisfaction(plain).score;
  const satisfactionDecorated = visitorSatisfaction(decorated).score;
  assert.ok(satisfactionDecorated > satisfactionPlain);
  assert.ok(satisfactionDecorated - satisfactionPlain <= 6.5);

  assert.ok(popularityFor(decorated).score > popularityFor(plain).score);
  assert.ok(popularityFor(decorated).trafficFactor > popularityFor(plain).trafficFactor);
  // Reputação sobe pela satisfação (fator existente), sem passar de 100.
  assert.ok(reputationTarget(decorated).target > reputationTarget(plain).target);
  assert.ok(reputationTarget(decorated).target <= 100);
});

test('setor decorado vende mais: bônus visível, com teto e projeção = real', () => {
  const plain = richState();
  const decorated = decoratedPlaza();
  const bonus = decorationSectorBonus(decorated, 'praca-inicial');
  assert.ok(bonus.salesPercent > 2 && bonus.salesPercent <= 5, bonus.salesPercent);
  assert.ok(bonus.satisfactionPoints > 0 && bonus.satisfactionPoints <= 2);

  const cafePlain = computeEconomy(plain).stores[0];
  const cafeDecorated = computeEconomy(decorated).stores[0];
  assert.ok(cafeDecorated.salesPerMin > cafePlain.salesPerMin);
  assert.equal(cafeDecorated.decorCountInSector, 7);
  assert.ok(Math.abs(cafeDecorated.decorSalesBonusPercent - bonus.salesPercent) < 0.01);
  // Projeção é o mesmo cálculo: recomputar dá o mesmo número.
  const again = computeEconomy(decorated).stores[0];
  assert.equal(again.salesPerMin, cafeDecorated.salesPerMin);
});

test('conquistas de decoração e diária elegível, sem quebrar resgates', () => {
  const state = decoratedPlaza();
  recordMissionEvent(state, 'decoration');
  syncMissionStats(state);
  assert.equal(metricValue(state, 'decorations'), 7);
  assert.ok(metricValue(state, 'beauty') > 45);
  assert.equal(metricValue(state, 'decorationCategories'), 7);

  const report = missionReport(state);
  const first = report.achievements.find((a) => a.id === 'primeira-decoracao');
  assert.equal(first.status, 'ready');
  const moneyBefore = state.stats.money;
  const claim = claimMissionReward(state, 'achievement', 'primeira-decoracao');
  assert.equal(claim.ok, true);
  assert.equal(state.stats.money, moneyBefore + 500);
  assert.equal(claimMissionReward(state, 'achievement', 'primeira-decoracao').ok, false);

  // Diária de decoração só entra se há espaço e saldo para a mais barata.
  const dailyState = richState();
  ensureDailyMissions(dailyState);
  const templateIds = [];
  for (let day = 0; day < 60; day++) {
    ensureDailyMissions(dailyState, new Date(2026, 0, 1 + day, 12));
    templateIds.push(...dailyState.missions.daily.missions.map((i) => i.templateId));
  }
  assert.ok(templateIds.includes('decorar-facil'));
});

test('save v14: decorações persistem; migração v9 sem perda nem ganho inventado', () => {
  assert.equal(SAVE_VERSION, 21);
  const state = decoratedPlaza();
  const storage = new Map();
  const fakeStorage = {
    getItem: (k) => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, v),
  };
  saveState(fakeStorage, state);
  const loaded = loadState(fakeStorage);
  assert.equal(loaded.version, 21);
  assert.equal(loaded.decorations.length, 7);
  assert.equal(decorationBeauty(loaded).score, decorationBeauty(state).score);

  const old = createInitialState(1000000);
  const raw = JSON.parse(JSON.stringify(old));
  raw.version = 9;
  delete raw.decorations;
  delete raw.nextDecorationSeq;
  const migrated = sanitizeState(raw);
  assert.equal(migrated.version, 21);
  assert.deepEqual(migrated.decorations, []);
  assert.equal(migrated.stats.money, old.stats.money);
  assert.equal(migrated.stores.length, old.stores.length);
});

test('saneamento: tipo inválido, sobreposição, fora de área, duplicado e excesso caem', () => {
  const state = richState();
  const raw = JSON.parse(JSON.stringify(state));
  raw.decorations = [
    { id: 'decor-1', typeId: 'banco-madeira', x: 12, z: 18, rotation: 0 },
    { id: 'decor-2', typeId: 'objeto-inventado', x: -12, z: 18, rotation: 0 },
    { id: 'decor-3', typeId: 'banco-madeira', x: 12.5, z: 18, rotation: 0 },
    { id: 'decor-4', typeId: 'arvore-sombra', x: -39, z: 0, rotation: 0 },
    { id: 'decor-1', typeId: 'poste-luminaria', x: -12, z: -19, rotation: 0 },
    { id: 'decor-5', typeId: 'arvore-sombra', x: 'abc', z: null, rotation: 720 },
  ];
  const sanitized = sanitizeState(raw);
  // Sobram o banco válido e o poste (id duplicado é renomeado, sem roubar
  // progresso); tipo inválido, sobreposição, setor bloqueado e coordenada
  // inválida caem.
  assert.equal(sanitized.decorations.length, 2);
  assert.equal(new Set(sanitized.decorations.map((d) => d.id)).size, 2);
  assert.ok(sanitized.nextDecorationSeq > 1);

  // Decoração em setor desbloqueado sobrevive; no bloqueado, cai.
  const withSector = richState({ sectors: ['expansao-oeste'] });
  const rawSector = JSON.parse(JSON.stringify(withSector));
  rawSector.decorations = [
    { id: 'decor-1', typeId: 'fonte-pequena', x: -46.8, z: 20.8, rotation: 0 },
    { id: 'decor-2', typeId: 'fonte-pequena', x: 46.8, z: 20.8, rotation: 0 },
  ];
  const sanitizedSector = sanitizeState(rawSector);
  assert.equal(sanitizedSector.decorations.length, 1);
  assert.equal(sanitizedSector.decorations[0].x, -47); // encaixe na grade
});

test('relatório do catálogo: beleza, contagem/limite e áreas com bônus', () => {
  const state = decoratedPlaza();
  const report = decorationReport(state);
  assert.equal(report.placedCount, 7);
  assert.equal(report.maxPlaced, DECORATION_CONFIG.maxPlaced);
  assert.equal(report.catalog.length, 23);
  assert.equal(report.placed.length, 7);
  assert.equal(report.placed[0].sellValue, Math.floor(report.placed[0].def.price * 0.5));
  const plaza = report.areas.find((a) => a.id === 'praca-inicial');
  assert.equal(plaza.count, 7);
  assert.ok(plaza.salesPercent > 0);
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

