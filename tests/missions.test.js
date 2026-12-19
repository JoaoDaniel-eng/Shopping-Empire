// Prompt 08 — missões principais/diárias, conquistas, recompensas e XP bônus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACHIEVEMENTS, ACHIEVEMENT_CATEGORIES, DAILY_TEMPLATES, LEVEL_REWARDS,
  MAIN_MISSIONS,
} from '../src/data/missionsConfig.js';
import { createInitialState as createEmptyInitialState, sanitizeState } from '../src/state/gameState.js';
import { buildStore } from '../src/systems/construction.js';
import { accrueEconomy, computeEconomy } from '../src/systems/economy.js';
import {
  claimMissionReward, collectMissionNotifications, currentMainMission,
  dailyEligibility, dateKeyLocal, ensureDailyMissions, generateDailyMissions,
  metricValue, missionReport, recordMissionEvent,
} from '../src/systems/missions.js';
import { mallProgress, mallXpBreakdown } from '../src/systems/progression.js';

const DAY1 = new Date(2026, 11, 16, 12, 0, 0);
const DAY2 = new Date(2026, 11, 17, 12, 0, 0);
const approx = (actual, expected, tolerance = 0.01) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `esperado ~${expected}, veio ${actual}`);
};

test('configuração: 22 principais, 123 conquistas nas categorias, diárias variadas', () => {
  assert.equal(MAIN_MISSIONS.length, 22);
  assert.equal(ACHIEVEMENTS.length, 123); // +6 estoque (20) +6 carreira (21) +6 mobilidade (23) +6 concorrência (24) +6 relacionamento (25) +6 sazonal (26)
  for (const category of ACHIEVEMENT_CATEGORIES) {
    assert.ok(
      ACHIEVEMENTS.some((a) => a.category === category.id),
      `categoria ${category.id} sem conquista`,
    );
  }
  for (const difficulty of ['facil', 'media', 'dificil']) {
    assert.ok(DAILY_TEMPLATES.filter((t) => t.difficulty === difficulty).length >= 5);
  }
  const ids = new Set([...MAIN_MISSIONS, ...ACHIEVEMENTS].map((m) => m.id));
  assert.ok(ids.size >= 40);
  for (const mission of [...MAIN_MISSIONS, ...ACHIEVEMENTS]) {
    assert.ok(mission.title && mission.description && mission.target > 0);
    assert.ok(mission.reward.money > 0 && mission.reward.xp >= 0);
  }
});

test('partida nova: primeira missão ativa, 3 diárias (fácil/média/difícil), selo zerado', () => {
  const state = createInitialState(DAY1.getTime());
  const report = missionReport(state, computeEconomy(state), DAY1);
  assert.equal(report.main[0].id, 'primeira-loja-nova');
  assert.equal(report.main[0].status, 'active');
  assert.equal(report.main[0].current, 0);
  assert.equal(report.main[1].status, 'upcoming');
  assert.deepEqual(report.daily.map((d) => d.difficulty), ['facil', 'media', 'dificil']);
  assert.equal(report.dailyDateKey, '2026-12-16');
  assert.equal(report.readyCount, 0);
  assert.equal(currentMainMission(state).id, 'primeira-loja-nova');
});

test('progresso real: construir completa a missão, resgate paga uma vez e avança a sequência', () => {
  const state = createInitialState(DAY1.getTime());
  const built = buildStore(state, 'hamburgueria', 'lote-2');
  assert.equal(built.ok, true);
  recordMissionEvent(state, 'build'); // mesmo registro que o main faz
  const moneyBefore = state.stats.money;
  const report = missionReport(state, computeEconomy(state), DAY1);
  assert.equal(report.main[0].status, 'ready');
  assert.equal(report.main[0].current, 1);

  const claim = claimMissionReward(state, 'main', 'primeira-loja-nova', computeEconomy(state), DAY1);
  assert.equal(claim.ok, true);
  assert.equal(claim.money, 800);
  assert.equal(claim.xp, 15);
  approx(state.stats.money, moneyBefore + 800);
  assert.equal(state.economy.totalRewards, 800);
  assert.equal(state.missions.bonusXp, 15);
  assert.equal(currentMainMission(state).id, 'primeiro-funcionario');

  const again = claimMissionReward(state, 'main', 'primeira-loja-nova', computeEconomy(state), DAY1);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'ja-resgatada');
  approx(state.stats.money, moneyBefore + 800);
  assert.equal(state.missions.bonusXp, 15);
});

test('sequência principal: missão futura não resgata fora de ordem, mesmo completa', () => {
  const state = createInitialState(DAY1.getTime());
  recordMissionEvent(state, 'hire', { role: 'vendedor' });
  const claim = claimMissionReward(state, 'main', 'primeiro-funcionario', computeEconomy(state), DAY1);
  assert.equal(claim.ok, false);
  assert.equal(claim.reason, 'fora-de-sequencia');
  const incomplete = claimMissionReward(state, 'main', 'primeira-loja-nova', computeEconomy(state), DAY1);
  assert.equal(incomplete.ok, false);
  assert.equal(incomplete.reason, 'incompleta');
});

test('clientes atendidos vêm do tick econômico real e não duplicam no mesmo instante', () => {
  const state = createInitialState(DAY1.getTime());
  const report = computeEconomy(state);
  const start = state.economy.lastAccrualAt;
  const result = accrueEconomy(state, start + 10 * 60000);
  approx(result.customersServed, report.totals.customersPerMin * 10, 0.5);
  approx(state.missions.stats.customersServed, result.customersServed, 0.01);
  assert.ok(state.missions.stats.bestNetPerMin >= report.totals.netPerMin - 0.01);
  const again = accrueEconomy(state, start + 10 * 60000);
  assert.equal(again.customersServed, 0);
  approx(state.missions.stats.customersServed, result.customersServed, 0.01);

  const missions = missionReport(state, computeEconomy(state), DAY1);
  const firstCustomer = missions.achievements.find((a) => a.id === 'primeiro-cliente');
  assert.equal(firstCustomer.status, 'ready');
  const moneyBefore = state.stats.money;
  const claim = claimMissionReward(state, 'achievement', 'primeiro-cliente', computeEconomy(state), DAY1);
  assert.equal(claim.ok, true);
  approx(state.stats.money, moneyBefore + 100);
  assert.equal(
    claimMissionReward(state, 'achievement', 'primeiro-cliente', computeEconomy(state), DAY1).ok,
    false,
  );
});

test('diárias: determinísticas por data, estáveis ao recarregar e renovam na virada do dia', () => {
  const a = createInitialState(DAY1.getTime());
  const b = createInitialState(DAY1.getTime());
  const dailyA = ensureDailyMissions(a, DAY1, computeEconomy(a)).daily;
  const dailyB = ensureDailyMissions(b, DAY1, computeEconomy(b)).daily;
  assert.deepEqual(
    dailyA.missions.map((m) => [m.templateId, m.target, m.reward.money]),
    dailyB.missions.map((m) => [m.templateId, m.target, m.reward.money]),
  );
  // Recarregar (sanitize) no mesmo dia mantém exatamente as mesmas missões.
  const reloaded = sanitizeState(JSON.parse(JSON.stringify(a)), DAY1.getTime());
  const afterReload = ensureDailyMissions(reloaded, DAY1, computeEconomy(reloaded));
  assert.equal(afterReload.changed, false);
  assert.deepEqual(
    afterReload.daily.missions.map((m) => m.templateId),
    dailyA.missions.map((m) => m.templateId),
  );
  // Virada do dia: conjunto novo, sem punição pela não cumprida.
  const nextDay = ensureDailyMissions(a, DAY2, computeEconomy(a));
  assert.equal(nextDay.changed, true);
  assert.equal(nextDay.daily.dateKey, '2026-12-17');
  assert.equal(nextDay.daily.missions.length, 3);
  assert.ok(nextDay.daily.missions.every((m) => !m.claimed));
});

test('diária mede progresso desde a linha de base do dia e resgata uma vez', () => {
  const state = createInitialState(DAY1.getTime());
  state.missions.stats.customersServed = 1000; // progresso de dias anteriores
  ensureDailyMissions(state, DAY1, computeEconomy(state));
  const report = missionReport(state, computeEconomy(state), DAY1);
  for (const daily of report.daily) assert.equal(daily.current, 0);

  // Cumpre a diária fácil pelo contador real correspondente.
  const easy = state.missions.daily.missions[0];
  const statByMetric = {
    customersServed: 'customersServed', hires: 'hires',
    storeUpgrades: 'storeUpgrades', staffUpgrades: 'staffUpgrades',
    departmentHires: 'departmentHires',
  };
  if (easy.metric === 'departmentHires') {
    state.administration.stats.departmentHires += easy.target;
  } else if (easy.metric === 'trainingsCompleted') {
    state.career.stats.trainingsCompleted += easy.target;
  } else if (easy.metric === 'revenueTotal') {
    state.economy.totalSales += easy.target;
  } else if (easy.metric === 'visitorSatisfaction' || easy.metric === 'reputation') {
    // Indicador subiu desde a linha de base do início do dia (Prompt 09).
    state.missions.daily.baseline[easy.metric] -= easy.target;
  } else {
    state.missions.stats[statByMetric[easy.metric]] += easy.target;
  }
  const ready = missionReport(state, computeEconomy(state), DAY1)
    .daily.find((d) => d.id === easy.templateId);
  assert.equal(ready.status, 'ready');
  const moneyBefore = state.stats.money;
  const claim = claimMissionReward(state, 'daily', easy.templateId, computeEconomy(state), DAY1);
  assert.equal(claim.ok, true);
  approx(state.stats.money, moneyBefore + easy.reward.money);
  assert.equal(
    claimMissionReward(state, 'daily', easy.templateId, computeEconomy(state), DAY1).reason,
    'ja-resgatada',
  );
});

test('diárias não pedem o impossível: sem lote livre nem setor viável, nada de construir/expandir', () => {
  const state = createInitialState(DAY1.getTime());
  // Ocupa os 5 lotes iniciais e mantém nível 1 (nenhum setor viável).
  const types = ['restaurante', 'hamburgueria', 'sorveteria', 'roupas'];
  const lots = ['lote-2', 'lote-3', 'lote-4', 'lote-5'];
  types.forEach((typeId, i) => {
    state.stores.push({
      id: `${typeId}-${lots[i]}`, typeId, lotId: lots[i], level: 1,
      employees: 0, staff: [], specialUpgrades: [], floor: 0, builtAt: null,
    });
  });
  state.stats.reputation = 0; // mantém o nível derivado em 1 neste cenário
  const eligibility = dailyEligibility(state, computeEconomy(state));
  assert.equal(eligibility.freeLot, false);
  assert.equal(eligibility.viableExpansion, false);
  for (let day = 1; day <= 28; day++) {
    const dateKey = dateKeyLocal(new Date(2026, 0, day, 12));
    const daily = generateDailyMissions(state, dateKey, computeEconomy(state));
    for (const mission of daily.missions) {
      assert.ok(
        !['storesBuilt', 'expansions'].includes(mission.metric),
        `${dateKey} pediu ${mission.metric} sem viabilidade`,
      );
    }
  }
});

test('metas e recompensas diárias escalam com o estágio do jogador', () => {
  const small = createInitialState(DAY1.getTime());
  const big = createInitialState(DAY1.getTime());
  big.stats.mallLevel = 6;
  for (let i = 0; i < 9; i++) {
    big.stores.push({ ...big.stores[0], id: `clone-${i}`, lotId: `lote-x-${i}` });
  }
  const reportSmall = {
    totals: { customersPerMin: 6, grossPerMin: 80, netPerMin: 58 },
  };
  const reportBig = {
    totals: { customersPerMin: 90, grossPerMin: 2400, netPerMin: 1500 },
  };
  const dailySmall = generateDailyMissions(small, '2026-12-16', reportSmall);
  const dailyBig = generateDailyMissions(big, '2026-12-16', reportBig);
  const sumReward = (daily) => daily.missions.reduce((s, m) => s + m.reward.money, 0);
  assert.ok(sumReward(dailyBig) > sumReward(dailySmall) * 2);
  const customersTarget = (daily) => daily.missions
    .filter((m) => m.metric === 'customersServed')
    .reduce((s, m) => s + m.target, 0);
  if (customersTarget(dailySmall) > 0) {
    assert.ok(customersTarget(dailyBig) > customersTarget(dailySmall));
  }
});

test('conquista do complexo concede troféu decorativo real, uma única vez', () => {
  const state = createInitialState(DAY1.getTime());
  state.expansionsUnlocked = [
    'expansao-oeste', 'expansao-leste', 'expansao-norte',
    'expansao-noroeste', 'expansao-nordeste',
  ];
  recordMissionEvent(state, 'expansion');
  const moneyBefore = state.stats.money;
  const claim = claimMissionReward(
    state, 'achievement', 'complexo-completo', computeEconomy(state), DAY1,
  );
  assert.equal(claim.ok, true);
  assert.equal(claim.decor, 'trofeu-complexo');
  assert.deepEqual(state.missions.decorations, ['trofeu-complexo']);
  approx(state.stats.money, moneyBefore + 30000);
  const again = claimMissionReward(
    state, 'achievement', 'complexo-completo', computeEconomy(state), DAY1,
  );
  assert.equal(again.ok, false);
  assert.deepEqual(state.missions.decorations, ['trofeu-complexo']);
  // Persiste no save saneado.
  const reloaded = sanitizeState(JSON.parse(JSON.stringify(state)), DAY1.getTime());
  assert.deepEqual(reloaded.missions.decorations, ['trofeu-complexo']);
  assert.ok(reloaded.missions.claimedAchievements.includes('complexo-completo'));
});

test('XP bônus entra no nível do shopping sem duplicar o XP derivado', () => {
  const state = createInitialState(DAY1.getTime());
  const before = mallXpBreakdown(state);
  assert.equal(before.parts.missionBonus, 0);
  state.missions.bonusXp = 200;
  const after = mallXpBreakdown(state);
  approx(after.total, before.total + 200);
  assert.equal(after.parts.missionBonus, 200);
  assert.equal(after.parts.stores, before.parts.stores);
  assert.ok(mallProgress(state).level >= 2);
});

test('recompensa por nível: pronta ao alcançar, resgata uma vez, bloqueada não paga', () => {
  const state = createInitialState(DAY1.getTime());
  const locked = claimMissionReward(state, 'level', 2, computeEconomy(state), DAY1);
  assert.equal(locked.ok, false);
  state.missions.bonusXp = 500; // XP de missões sobe o nível de verdade
  const report = missionReport(state, computeEconomy(state), DAY1);
  assert.equal(report.levelRewards.find((r) => r.level === 2).status, 'ready');
  const moneyBefore = state.stats.money;
  const claim = claimMissionReward(state, 'level', 2, computeEconomy(state), DAY1);
  assert.equal(claim.ok, true);
  assert.equal(claim.money, LEVEL_REWARDS[2]);
  approx(state.stats.money, moneyBefore + LEVEL_REWARDS[2]);
  assert.equal(
    claimMissionReward(state, 'level', 2, computeEconomy(state), DAY1).reason,
    'ja-resgatada',
  );
  approx(state.stats.money, moneyBefore + LEVEL_REWARDS[2]);
});

test('migração v6 → v14: veterano mantém progresso e encontra recompensas prontas', () => {
  const veteran = sanitizeState({
    version: 6,
    stats: { money: 90000, mallLevel: 3, reputation: 4.8 },
    stores: [
      { id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 3, employees: 5, specialUpgrades: ['menu-degustacao'] },
      { id: 'hamburgueria-lote-2', typeId: 'hamburgueria', lotId: 'lote-2', level: 2, employees: 4 },
      { id: 'roupas-lote-3', typeId: 'roupas', lotId: 'lote-3', level: 1, employees: 3 },
    ],
    economy: {
      totalSales: 120000, totalRent: 8000, totalSalaries: 10000,
      totalMaintenance: 2000, totalOperational: 3000, totalConstruction: 17000,
      totalStaffing: 4000, totalUpgrades: 3000, totalExpansion: 15000,
      lastAccrualAt: DAY1.getTime(), lastSeenAt: DAY1.getTime(),
    },
    expansionsUnlocked: ['expansao-oeste'],
    camera: { targetX: 0, targetZ: 2, distance: 54 },
    settings: { quality: 'alta' },
    createdAt: DAY1.getTime() - 86400000,
    updatedAt: DAY1.getTime(),
  }, DAY1.getTime());
  assert.equal(veteran.version, 25);
  assert.equal(veteran.missions.stats.storesBuilt, 2);
  assert.equal(veteran.missions.stats.expansions, 1);
  assert.ok(veteran.missions.stats.storeUpgrades >= 3);
  assert.equal(metricValue(veteran, 'revenueTotal'), 128000);
  const report = missionReport(veteran, computeEconomy(veteran), DAY1);
  assert.equal(report.main[0].status, 'ready'); // já construiu loja nova
  assert.equal(
    report.achievements.find((a) => a.id === 'faturamento-100k').status, 'ready',
  );
  assert.equal(
    report.achievements.find((a) => a.id === 'primeiro-setor').status, 'ready',
  );
  assert.ok(report.levelRewards.some((r) => r.status === 'ready'));
  assert.ok(report.readyCount >= 3);
});

test('saneamento: resgate duplicado/fora de ordem, ids inválidos e contadores absurdos', () => {
  const raw = JSON.parse(JSON.stringify(createInitialState(DAY1.getTime())));
  raw.missions = {
    stats: { customersServed: 1e30, hires: -5, storesBuilt: 'muito' },
    bonusXp: 1e12,
    claimedMain: ['primeira-melhoria', 'primeira-loja-nova', 'primeira-loja-nova', 'inventada'],
    claimedAchievements: ['primeiro-cliente', 'primeiro-cliente', 'nao-existe'],
    claimedLevelRewards: [2, 2, 99, 'x'],
    daily: { dateKey: 'ontem', missions: [] },
    decorations: ['trofeu-complexo', 'trofeu-complexo', 'castelo'],
    notifiedKeys: ['main:x', 42, 'main:x'],
  };
  const state = sanitizeState(raw, DAY1.getTime());
  // Prefixo válido da sequência: só a primeira (a segunda estava fora de ordem
  // no save adulterado e volta a ser jogável, sem pagar a primeira de novo).
  assert.deepEqual(state.missions.claimedMain, ['primeira-loja-nova']);
  assert.deepEqual(state.missions.claimedAchievements, ['primeiro-cliente']);
  assert.deepEqual(state.missions.claimedLevelRewards, [2]);
  assert.ok(state.missions.stats.customersServed <= 1e12);
  assert.equal(state.missions.stats.hires, 0);
  assert.ok(state.missions.bonusXp <= 1e6);
  assert.deepEqual(state.missions.decorations, ['trofeu-complexo']);
  assert.equal(state.missions.daily, null);
  const regenerated = ensureDailyMissions(state, DAY1, computeEconomy(state));
  assert.equal(regenerated.daily.missions.length, 3);
});

test('notificações: avisa uma vez por recompensa pronta e resume na abertura', () => {
  const state = createInitialState(DAY1.getTime());
  recordMissionEvent(state, 'build');
  state.missions.stats.customersServed = 5;
  const first = collectMissionNotifications(state, computeEconomy(state), DAY1);
  assert.ok(first.some((m) => m.includes('Primeira loja nova')));
  assert.ok(first.some((m) => m.includes('Primeiro cliente')));
  const second = collectMissionNotifications(state, computeEconomy(state), DAY1);
  assert.deepEqual(second, []);

  const veteran = createInitialState(DAY1.getTime());
  recordMissionEvent(veteran, 'build');
  veteran.missions.stats.customersServed = 5;
  const summarized = collectMissionNotifications(
    veteran, computeEconomy(veteran), DAY1, { summarize: true },
  );
  assert.equal(summarized.length, 1);
  assert.ok(summarized[0].includes('recompensas esperando'));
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

