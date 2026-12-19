// Etapa de polimento — balanceamento com simulação de sessão, tutorial e
// guia de objetivos, descoberta de sistemas e parâmetros recalibrados
// (marketing, fila de atração, custo administrativo, estruturas tardias).
// Performance/LOD é verificada no headless (scripts/verify-polimento.mjs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeDefById } from '../src/data/catalog.js';
import { EXPANSIONS } from '../src/data/expansionConfig.js';
import { FLOOR_UNLOCKS } from '../src/data/floorsConfig.js';
import { campaignById } from '../src/data/marketingConfig.js';
import { attractionMetaOf } from '../src/data/entertainmentConfig.js';
import {
  createInitialState, sanitizeState, SAVE_VERSION,
} from '../src/state/gameState.js';
import { accrueEconomy, computeEconomy } from '../src/systems/economy.js';
import { baseRoster } from '../src/systems/staff.js';
import { buildStore } from '../src/systems/construction.js';
import { sanitizeAdministrationState } from '../src/systems/administration.js';
import {
  estimateMarketingAction, startCampaign,
} from '../src/systems/marketing.js';
import { missionReport } from '../src/systems/missions.js';
import { simulateSession } from '../src/systems/sessionSimulation.js';
import {
  collectDiscoveryNotices, nextObjective, recordTutorialAction,
  restartTutorial, skipTutorial, tutorialReport, TUTORIAL_STEPS,
} from '../src/systems/guidance.js';

const NOW = Date.now();

test('save v17: partida nova tem tutorial ativo e qualidade automática', () => {
  const state = createInitialState(NOW);
  assert.equal(SAVE_VERSION, 25);
  assert.equal(state.version, 25);
  assert.equal(state.settings.quality, 'automatica');
  const tutorial = tutorialReport(state);
  assert.equal(tutorial.active, true);
  assert.equal(tutorial.step.id, 'abrir-construir');
  assert.equal(tutorial.totalSteps, 8);
});

test('save veterano migra sem tutorial, sem enxurrada e preservando qualidade manual', () => {
  const veteran = sanitizeState({
    version: 16,
    stats: { money: 123456, mallLevel: 7 },
    settings: { quality: 'media' },
    expansionsUnlocked: ['expansao-oeste', 'expansao-leste'],
  }, NOW);
  assert.equal(veteran.version, 25);
  assert.equal(veteran.stats.money, 123456);
  assert.equal(veteran.settings.quality, 'media', 'escolha manual preservada');
  assert.equal(tutorialReport(veteran).active, false);
  assert.equal(tutorialReport(veteran).status, 'concluido');
  assert.deepEqual(collectDiscoveryNotices(veteran), [],
    'descobertas antigas já marcadas, sem spam na migração');
});

test('tutorial avança pela ação real, salva progresso e pode ser pulado/revisto', () => {
  const state = createInitialState(NOW);
  // Ação errada não avança.
  recordTutorialAction(state, 'open-missions');
  assert.equal(tutorialReport(state).step.id, 'abrir-construir');
  // Construir de verdade avança (condição real do estado).
  state.stores.push({
    id: 'nova', typeId: 'sorveteria', lotId: 'lote-2', level: 1,
    employees: 3, staff: [], specialUpgrades: [], floor: 0, builtAt: NOW,
  });
  assert.equal(tutorialReport(state).step.id, 'contratar');
  recordTutorialAction(state, 'staff-hired');
  assert.equal(tutorialReport(state).step.id, 'melhorar');
  recordTutorialAction(state, 'store-upgraded');
  assert.equal(tutorialReport(state).step.id, 'missoes');
  recordTutorialAction(state, 'open-missions');
  assert.equal(tutorialReport(state).step.id, 'expandir');
  recordTutorialAction(state, 'open-expansion');
  assert.equal(tutorialReport(state).active, false);
  assert.equal(tutorialReport(state).status, 'concluido');
  // Progresso persiste no save.
  const reloaded = sanitizeState(JSON.parse(JSON.stringify(state)), NOW);
  assert.equal(tutorialReport(reloaded).status, 'concluido');
  // Rever: volta ao passo 1 em modo revisão e avança abrindo as telas.
  restartTutorial(reloaded);
  assert.equal(tutorialReport(reloaded).stepIndex, 0);
  recordTutorialAction(reloaded, 'open-build');
  assert.equal(tutorialReport(reloaded).step.id, 'escolher-loja');
  recordTutorialAction(reloaded, 'open-build');
  recordTutorialAction(reloaded, 'open-build');
  recordTutorialAction(reloaded, 'open-build');
  assert.equal(tutorialReport(reloaded).step.id, 'contratar');
  skipTutorial(reloaded);
  assert.equal(tutorialReport(reloaded).status, 'pulado');
  assert.equal(TUTORIAL_STEPS.length, 8);
});

test('guia de objetivo reusa missão principal e leva à tela certa', () => {
  const state = createInitialState(NOW);
  const objective = nextObjective(state, missionReport(state, computeEconomy(state)));
  assert.equal(objective.kind, 'missao');
  assert.equal(objective.title, 'Primeira loja nova');
  assert.equal(objective.route, 'construir');
  assert.ok(objective.progress >= 0 && objective.progress <= 1);
  assert.match(objective.progressLabel, /0\/1/);
});

test('guia prioriza recompensa pronta e desbloqueio comprável', () => {
  const state = createInitialState(NOW);
  state.stats.money = 50000;
  state.stats.mallLevel = 2;
  state.missions.claimedLevelRewards = [2];
  const objective = nextObjective(state, missionReport(state, computeEconomy(state)));
  assert.equal(objective.kind, 'setor');
  assert.equal(objective.route, 'expansao');
  // Missão pronta ganha do desbloqueio.
  state.missions.stats.storesBuilt = 1;
  const ready = nextObjective(state, missionReport(state, computeEconomy(state)));
  assert.equal(ready.kind, 'recompensa');
  assert.equal(ready.route, 'missoes');
});

test('descoberta avisa marketing/qualidade uma única vez, com rota direta', () => {
  const state = createInitialState(NOW);
  // Shopping com tamanho para marketing (nível 3, reputação 38, 5 lojas).
  state.stats.mallLevel = 3;
  state.stats.reputation = 45;
  state.reputation = { ...state.reputation, score: 45 };
  const types = ['cafeteria', 'sorveteria', 'roupas', 'cosmeticos', 'hamburgueria'];
  const lots = ['lote-cafe', 'lote-2', 'lote-3', 'lote-4', 'lote-5'];
  types.forEach((typeId, i) => {
    state.stores.push({
      id: `${typeId}-x`, typeId, lotId: lots[i], level: 1,
      employees: 3, staff: [], specialUpgrades: [], floor: 0, builtAt: NOW,
    });
  });
  sanitizeAdministrationState(state, null, NOW);
  const notices = collectDiscoveryNotices(state);
  const marketing = notices.find((n) => n.id === 'departamento:marketing');
  assert.ok(marketing, 'marketing descoberto');
  assert.equal(marketing.route, 'marketing');
  const quality = notices.find((n) => n.id === 'sistema:qualidade');
  assert.ok(quality, 'qualidade descoberta');
  assert.equal(quality.route, 'qualidade');
  assert.deepEqual(collectDiscoveryNotices(state), [], 'não repete aviso');
});

test('ritmo da sessão: decisões frequentes e primeira expansão em ~20–30 min', () => {
  const result = simulateSession({ maxMinutes: 40, stopAtFloor: false });
  const { milestones, decisions } = result;
  assert.ok(milestones.segundaLoja.minute <= 10,
    `2ª loja aos ${milestones.segundaLoja.minute} min`);
  assert.ok(milestones.terceiraLoja.minute <= 15,
    `3ª loja aos ${milestones.terceiraLoja.minute} min`);
  assert.ok(milestones.nivel2.minute >= 8 && milestones.nivel2.minute <= 25,
    `nível 2 aos ${milestones.nivel2.minute} min`);
  const expansionDecision = decisions.find((d) => d.kind === 'expansion');
  assert.ok(expansionDecision, 'expandiu na sessão');
  assert.ok(expansionDecision.minute >= 20 && expansionDecision.minute <= 35,
    `primeira expansão decidida aos ${expansionDecision.minute} min`);
  assert.ok(decisions.length >= 5, 'decisões frequentes no início');
  assert.ok(result.longestWait.minutes <= 10, 'sem parede longa no início');
});

test('estruturas tardias custam mais; primeira expansão ficou mais acessível', () => {
  assert.deepEqual(
    EXPANSIONS.map((e) => e.cost),
    [14000, 36000, 60000, 100000, 150000],
  );
  assert.deepEqual(
    FLOOR_UNLOCKS.map((f) => f.cost),
    [300000, 700000, 1400000],
  );
});

test('custo administrativo inicial pesa menos que 8,5% da receita bruta', () => {
  const state = createInitialState(NOW);
  buildStore(state, 'cafeteria', 'lote-cafe'); // primeira loja do tutorial
  const report = computeEconomy(state);
  const adminCost = report.totals.administrationPerMin;
  const share = adminCost / report.totals.grossPerMin;
  assert.ok(share < 0.085, `administração ${(share * 100).toFixed(1)}% da receita bruta`);
  // Etapa 20: líquido já desconta o custo de mercadoria da cesta.
  assert.ok(report.totals.netPerMin > 40, 'Café Aurora segue lucrativo');
});

function developedState() {
  const state = createInitialState(NOW);
  buildStore(state, 'cafeteria', 'lote-cafe');
  state.stats.money = 2_000_000;
  state.stats.mallLevel = 7;
  state.stats.reputation = 75;
  state.reputation = { ...state.reputation, score: 75 };
  state.expansionsUnlocked = ['expansao-oeste', 'expansao-leste', 'expansao-norte'];
  const lots = [
    'lote-cafe', 'lote-2', 'lote-3', 'lote-4', 'lote-5',
    'lote-oeste-1', 'lote-oeste-2', 'lote-oeste-3',
    'lote-leste-1', 'lote-leste-2', 'lote-leste-3', 'lote-norte-1',
  ];
  const types = [
    'cafeteria', 'roupas', 'celulares', 'cosmeticos', 'cinema',
    'restaurante', 'calcados', 'eletronicos', 'perfumaria', 'fliperama',
    'hamburgueria', 'acessorios',
  ];
  state.stores = types.map((typeId, i) => {
    const def = storeDefById(typeId);
    return {
      id: `${typeId}-teste`, typeId, lotId: lots[i], level: 2,
      employees: def.staffBase, staff: baseRoster(def, `${typeId}-teste`),
      specialUpgrades: [], floor: 0, builtAt: null,
    };
  });
  sanitizeAdministrationState(state, null, NOW);
  return state;
}

function baselineOf(state) {
  const report = computeEconomy(state);
  const categorySalesPerMin = {};
  const groupSalesPerMin = {};
  for (const store of report.stores) {
    categorySalesPerMin[store.category] = (categorySalesPerMin[store.category] ?? 0)
      + store.salesPerMin - store.cogsPerMin;
    const group = attractionMetaOf(store.typeId)?.group;
    if (group) groupSalesPerMin[group] = (groupSalesPerMin[group] ?? 0) + store.salesPerMin;
  }
  return {
    trafficPerMin: report.footTrafficPerMin,
    customersPerMin: report.totals.customersPerMin,
    grossPerMin: report.totals.grossPerMin - report.totals.cogsPerMin,
    salesPerMin: report.totals.salesPerMin - report.totals.cogsPerMin,
    categorySalesPerMin,
    groupSalesPerMin,
    potentialCustomersPerMin: report.stores.reduce(
      (sum, s) => sum + Math.min(s.capacityThroughputPerMin, s.staffThroughputPerMin), 0,
    ),
  };
}

function campaignReturn(campaignId) {
  const state = developedState();
  const baseline = baselineOf(state);
  const def = campaignById(campaignId);
  const estimate = estimateMarketingAction(state, def, { kind: 'campanha', baseline });
  const started = startCampaign(state, campaignId, 'geral', baseline, NOW);
  assert.equal(started.ok, true, campaignId);
  let revenue = 0;
  for (let minute = 1; minute <= def.durationMinutes; minute += 1) {
    const result = accrueEconomy(state, NOW + minute * 60000);
    revenue += result.marketingAttribution?.extraRevenue ?? 0;
  }
  return { def, estimate, revenue, ratio: revenue / def.cost };
}

test('marketing recalibrado: campanha boa rende 1,5–3x e TV é o pior custo-benefício', () => {
  const panfleto = campaignReturn('panfletagem');
  assert.ok(panfleto.ratio >= 1.5 && panfleto.ratio <= 3.2,
    `panfletagem rendeu ${panfleto.ratio.toFixed(2)}x`);
  const redes = campaignReturn('redes-sociais');
  assert.ok(redes.ratio >= 1.5 && redes.ratio <= 3.2,
    `redes sociais rendeu ${redes.ratio.toFixed(2)}x`);
  const tv = campaignReturn('campanha-tv');
  assert.ok(tv.ratio < panfleto.ratio && tv.ratio < redes.ratio,
    `TV ${tv.ratio.toFixed(2)}x é pior custo-benefício`);
  assert.ok(tv.ratio > 0.7, 'TV não virou inútil (alcance/popularidade)');
  // Estimativa continua honesta: dentro de ±35% do realizado.
  for (const result of [panfleto, redes, tv]) {
    const error = Math.abs(result.estimate.extraRevenue - result.revenue)
      / Math.max(1, result.revenue);
    assert.ok(error <= 0.35,
      `${result.def.id}: estimativa errou ${(error * 100).toFixed(0)}%`);
  }
});

test('fila de atração menos punitiva, mas ainda pressiona por capacidade', () => {
  const state = developedState();
  const report = computeEconomy(state);
  const cinema = report.stores.find((s) => s.typeId === 'cinema');
  assert.ok(cinema.attraction.queueVisitors > 0, 'fila existe sob demanda alta');
  assert.ok(cinema.attraction.waitMinutes < 5,
    `espera do cinema ${cinema.attraction.waitMinutes.toFixed(1)} min (antes ~6,2)`);
  assert.ok(cinema.satisfaction > 75,
    `satisfação do cinema ${cinema.satisfaction.toFixed(0)}/100`);
});
