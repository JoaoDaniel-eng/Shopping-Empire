// Etapa 16 — marketing, publicidade e campanhas promocionais.
// Catálogo/custos/duração/alcance, limite simultâneo e sem duplicar,
// segmento com/sem afinidade, promoção por categoria, inauguração uma
// vez, evento promocional com recompensa única, espaços publicitários e
// teto, equipe/gestor afetando eficiência, relatório batendo com a
// economia (contrafactual), expiração offline, migração/saneamento e
// tetos combinados com o evento de entretenimento da Etapa 14.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeDefById } from '../src/data/catalog.js';
import {
  AD_SPACES, AUDIENCE_SEGMENTS, CAMPAIGNS, MARKETING_CAPS, PROMOTIONS,
  PROMO_EVENTS,
} from '../src/data/marketingConfig.js';
import {
  adSpaceFactor, buyAdSpace, estimateMarketingAction, marketingEffects,
  marketingReport, marketingTeamFactor, registerOpening, segmentAffinity,
  startCampaign, startOpening, startPromoEvent, startPromotion,
  syncMarketing,
} from '../src/systems/marketing.js';
import { sanitizeAdministrationState } from '../src/systems/administration.js';
import { startEntertainmentEvent } from '../src/systems/entertainment.js';
import { accrueEconomy, computeEconomy, ledgerTotals } from '../src/systems/economy.js';
import { popularityFor } from '../src/systems/reputation.js';
import { metricValue } from '../src/systems/missions.js';
import { attractionMetaOf } from '../src/data/entertainmentConfig.js';
import { baseRoster } from '../src/systems/staff.js';
import {
  createInitialState as createEmptyInitialState, sanitizeState, SAVE_VERSION,
} from '../src/state/gameState.js';

const NOW = Date.now();
const LOTS = [
  'lote-cafe', 'lote-2', 'lote-3', 'lote-4', 'lote-5',
  'lote-oeste-1', 'lote-oeste-2', 'lote-oeste-3',
  'lote-leste-1', 'lote-leste-2', 'lote-leste-3',
  'lote-norte-1', 'lote-norte-2', 'lote-norte-3',
];
const TYPES = [
  'cafeteria', 'roupas', 'celulares', 'cosmeticos', 'cinema',
  'restaurante', 'calcados', 'eletronicos', 'perfumaria', 'fliperama',
  'hamburgueria', 'acessorios', 'banco', 'sorveteria',
];

/** Shopping desenvolvido com departamento de marketing ativo. */
function developedState({ stores = 12, money = 2_000_000 } = {}) {
  const state = createInitialState(NOW);
  state.stats.money = money;
  state.stats.mallLevel = 7;
  state.stats.reputation = 75;
  state.reputation = { ...state.reputation, score: 75 };
  state.expansionsUnlocked = [
    'expansao-oeste', 'expansao-leste', 'expansao-norte',
  ];
  state.stores = TYPES.slice(0, stores).map((typeId, i) => {
    const def = storeDefById(typeId);
    return {
      id: `${typeId}-teste`, typeId, lotId: LOTS[i], level: 2,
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
      + store.salesPerMin;
    const group = attractionMetaOf(store.typeId)?.group;
    if (group) groupSalesPerMin[group] = (groupSalesPerMin[group] ?? 0) + store.salesPerMin;
  }
  return {
    trafficPerMin: report.footTrafficPerMin,
    customersPerMin: report.totals.customersPerMin,
    grossPerMin: report.totals.grossPerMin,
    salesPerMin: report.totals.salesPerMin,
    categorySalesPerMin,
    groupSalesPerMin,
  };
}

test('catálogo: 13 campanhas em 3 frentes, promoções, eventos, segmentos e espaços', () => {
  assert.equal(CAMPAIGNS.length, 13); // + campanha sazonal (Etapa 26)
  const fronts = { local: 4, digital: 5, 'grande-alcance': 4 }; // digital +sazonal
  for (const [front, count] of Object.entries(fronts)) {
    assert.equal(CAMPAIGNS.filter((c) => c.front === front).length, count, front);
  }
  for (const campaign of CAMPAIGNS) {
    assert.ok(campaign.cost > 0 && campaign.durationMinutes > 0);
    assert.ok(campaign.reach > 0 && campaign.trafficBonus > 0);
    assert.ok(campaign.popularityBonus > 0 && campaign.cooldownMinutes > 0);
  }
  // Mais caras alcançam mais, mas nem sempre o melhor custo-benefício.
  const tv = CAMPAIGNS.find((c) => c.id === 'campanha-tv');
  const panfleto = CAMPAIGNS.find((c) => c.id === 'panfletagem');
  assert.ok(tv.reach > panfleto.reach * 50);
  assert.ok(tv.cost / tv.trafficBonus > panfleto.cost / panfleto.trafficBonus,
    'TV tem pior custo por ponto de fluxo que panfletagem');
  assert.equal(PROMOTIONS.length, 7);
  assert.equal(PROMO_EVENTS.length, 7);
  assert.equal(AUDIENCE_SEGMENTS.length, 7);
  assert.equal(AD_SPACES.length, 6);
  for (const space of AD_SPACES) assert.equal(space.costs.length, 3);
});

test('sem departamento só campanha básica, com eficiência menor e limite 1', () => {
  const state = createInitialState(NOW);
  state.stats.money = 100_000;
  assert.equal(marketingTeamFactor(state).departmentActive, false);
  assert.equal(marketingTeamFactor(state).factor, MARKETING_CAPS.noDepartmentFactor);
  const basic = startCampaign(state, 'panfletagem', 'geral', baselineOf(state), NOW);
  assert.equal(basic.ok, true);
  const second = startCampaign(state, 'redes-sociais', 'geral', baselineOf(state), NOW);
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'limite');
  const advanced = startCampaign(state, 'outdoors-bairro', 'geral', baselineOf(state), NOW);
  assert.equal(advanced.ok, false);
});

test('limite simultâneo, sem duplicar e resfriamento após terminar', () => {
  const state = developedState();
  const baseline = baselineOf(state);
  assert.equal(startCampaign(state, 'panfletagem', 'geral', baseline, NOW).ok, true);
  const duplicate = startCampaign(state, 'panfletagem', 'geral', baseline, NOW);
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.reason, 'duplicada');
  assert.equal(startCampaign(state, 'anuncios-pontos-comerciais', 'geral', baseline, NOW).ok, true);
  assert.equal(startCampaign(state, 'outdoors-bairro', 'geral', baseline, NOW).ok, true);
  const fourth = startCampaign(state, 'redes-sociais', 'geral', baseline, NOW);
  assert.equal(fourth.ok, false);
  assert.equal(fourth.reason, 'limite');
  // Termina a panfletagem: entra em resfriamento e histórico com resultado.
  const notices = syncMarketing(state, null, NOW + 21 * 60000);
  assert.ok(notices.some((n) => n.kind === 'campanha'));
  assert.equal(state.marketing.history.length, 1);
  const cooling = startCampaign(state, 'panfletagem', 'geral', baseline, NOW + 21 * 60000);
  assert.equal(cooling.ok, false);
  assert.equal(cooling.reason, 'resfriamento');
});

test('segmento com afinidade rende mais que sem afinidade', () => {
  const state = developedState();
  const moda = segmentAffinity(state, 'moda');
  assert.ok(moda.matching >= 3, 'shopping tem moda/beleza');
  assert.ok(moda.factor > 0.9);
  const empty = createInitialState(NOW); // só cafeteria
  const techEmpty = segmentAffinity(empty, 'tecnologia');
  assert.equal(techEmpty.matching, 0);
  assert.ok(techEmpty.factor < moda.factor);
  const baseline = baselineOf(state);
  const def = CAMPAIGNS.find((c) => c.id === 'redes-sociais');
  const withAffinity = estimateMarketingAction(state, def, {
    kind: 'campanha', segmentId: 'moda', baseline,
  });
  const general = estimateMarketingAction(state, def, {
    kind: 'campanha', segmentId: 'geral', baseline,
  });
  assert.ok(withAffinity.extraVisitors !== general.extraVisitors);
  assert.ok(withAffinity.extraRevenueLow < withAffinity.extraRevenue);
  assert.ok(withAffinity.extraRevenueHigh > withAffinity.extraRevenue);
});

test('promoção por categoria mexe só nas vendas da frente', () => {
  const state = developedState();
  const before = computeEconomy(state);
  const result = startPromotion(state, 'liquidacao-roupas', baselineOf(state), NOW);
  assert.equal(result.ok, true);
  const after = computeEconomy(state);
  const modaBefore = before.stores.filter((s) => s.category === 'moda')
    .reduce((sum, s) => sum + s.salesPerMin, 0);
  const modaAfter = after.stores.filter((s) => s.category === 'moda')
    .reduce((sum, s) => sum + s.salesPerMin, 0);
  assert.ok(modaAfter > modaBefore, 'moda vende mais na liquidação');
  const effects = marketingEffects(state, NOW);
  assert.ok(effects.salesFactorFor(storeDefById('roupas')) > 1.1);
  assert.equal(effects.salesFactorFor(storeDefById('celulares')), 1);
  assert.ok(effects.salesFactorFor(storeDefById('roupas'))
    <= MARKETING_CAPS.salesFactorCap);
});

test('inauguração: uma vez por construção, janela e XP', () => {
  const state = developedState();
  const opening = registerOpening(state, {
    key: 'loja:cinema-teste', label: 'Cinema Luz', kind: 'atracao',
  }, NOW);
  assert.ok(opening);
  assert.equal(registerOpening(state, {
    key: 'loja:cinema-teste', label: 'Cinema Luz', kind: 'atracao',
  }, NOW), null, 'não duplica a mesma inauguração');
  const xpBefore = state.missions.bonusXp;
  const result = startOpening(state, 'loja:cinema-teste', baselineOf(state), NOW);
  assert.equal(result.ok, true);
  assert.equal(state.missions.bonusXp, xpBefore + MARKETING_CAPS.openingXp);
  assert.ok(marketingEffects(state, NOW).entries
    .some((e) => e.kind === 'abertura'));
  assert.equal(startOpening(state, 'loja:cinema-teste', baselineOf(state), NOW).ok, false);
  // Janela expirada não organiza.
  registerOpening(state, { key: 'andar:1', label: '1º andar', kind: 'andar' }, NOW);
  const expired = startOpening(
    state, 'andar:1', baselineOf(state),
    NOW + (MARKETING_CAPS.openingWindowMinutes + 1) * 60000,
  );
  assert.equal(expired.ok, false);
});

test('evento promocional: objetivo paga uma única vez, mesmo recarregando', () => {
  const state = developedState();
  const metrics = { customers: 0, attractionVisitors: 0, revenue: 0 };
  const result = startPromoEvent(
    state, 'semana-consumidor', metrics, baselineOf(state), NOW,
  );
  assert.equal(result.ok, true);
  const moneyAfterCost = state.stats.money;
  const target = result.entry.target;
  const done = { customers: 0, attractionVisitors: 0, revenue: target + 1000 };
  const notices = syncMarketing(state, done, NOW + 60000);
  assert.ok(notices.some((n) => n.type === 'marketing-event-complete'));
  assert.equal(state.stats.money, moneyAfterCost + result.def.reward.money);
  // Recarregar (sanitize) e sincronizar de novo não paga duas vezes.
  const reloaded = sanitizeState(JSON.parse(JSON.stringify(state)), NOW + 120000);
  const moneyReloaded = reloaded.stats.money;
  syncMarketing(reloaded, done, NOW + 180000);
  assert.equal(reloaded.stats.money, moneyReloaded);
  assert.equal(reloaded.marketing.activePromoEvent.rewardClaimed, true);
});

test('espaços publicitários ampliam alcance com teto', () => {
  const state = developedState();
  assert.equal(adSpaceFactor(state).factor, 1);
  for (const space of AD_SPACES) {
    for (let level = 0; level < 3; level += 1) {
      assert.equal(buyAdSpace(state, space.id, NOW).ok, true, space.id);
    }
    assert.equal(buyAdSpace(state, space.id, NOW).ok, false, 'nível máximo');
  }
  const factor = adSpaceFactor(state);
  assert.ok(factor.factor > 1.1);
  assert.ok(factor.factor <= MARKETING_CAPS.adSpaceFactorCap);
  assert.equal(metricValue(state, 'adSpaceLevels'), 18);
});

test('equipe e gestor de marketing aumentam a eficiência da campanha', () => {
  const weak = developedState();
  weak.administration.departments.marketing.staff = {};
  weak.administration.departments.marketing.managerId = null;
  weak.administration.departments.marketing.upgrades = {};
  const strong = developedState();
  const dept = strong.administration.departments.marketing;
  dept.staff = {
    'assistente-marketing': 4, 'analista-marketing': 3,
    'gerente-marketing-equipe': 2,
  };
  dept.managerId = 'thiago-brandao';
  dept.managerLevel = 4;
  dept.upgrades = { 'identidade-visual': 2, 'pesquisa-publico': 2, 'estudio-conteudo': 1 };
  assert.ok(marketingTeamFactor(strong).factor > marketingTeamFactor(weak).factor);
  assert.ok(marketingTeamFactor(strong).factor <= MARKETING_CAPS.teamFactorMax);
  const def = CAMPAIGNS.find((c) => c.id === 'anuncios-digitais');
  const baseline = baselineOf(strong);
  const weakEstimate = estimateMarketingAction(weak, def, { kind: 'campanha', baseline });
  const strongEstimate = estimateMarketingAction(strong, def, { kind: 'campanha', baseline });
  assert.ok(strongEstimate.extraVisitors > weakEstimate.extraVisitors);
});

test('relatório bate com a economia: atribuição contrafactual no tick', () => {
  const state = developedState();
  state.economy.lastAccrualAt = NOW;
  const baseline = baselineOf(state);
  const started = startCampaign(state, 'anuncios-digitais', 'jovens', baseline, NOW);
  assert.equal(started.ok, true);
  const moneyBefore = state.stats.money;
  const result = accrueEconomy(state, NOW + 10 * 60000);
  assert.ok(result.marketingAttribution, 'atribuição calculada');
  assert.ok(result.marketingAttribution.extraVisitors > 0);
  assert.ok(result.marketingAttribution.extraRevenue > 0);
  const entry = state.marketing.activeCampaigns[0];
  assert.ok(entry.accrued.extraVisitors > 0);
  assert.ok(entry.accrued.extraRevenue > 0);
  // Livro-caixa: custo uma vez, receita adicional é parte das vendas.
  const totals = ledgerTotals(state.economy);
  assert.equal(totals.totalMarketingCosts, started.def.cost);
  assert.ok(totals.totalMarketingRevenue > 0);
  assert.ok(state.stats.money > moneyBefore, 'shopping continua lucrando');
  // Ao terminar, histórico traz estimativa vs resultado real.
  syncMarketing(state, null, NOW + 26 * 60000);
  const report = marketingReport(state, { baseline, now: NOW + 26 * 60000 });
  assert.equal(report.history.length, 1);
  assert.ok(report.history[0].estimateExtraRevenue > 0);
  assert.ok(report.history[0].extraRevenue > 0);
  assert.equal(report.historyTotals.invested, started.def.cost);
  assert.ok(report.historyTotals.costPerVisitor > 0);
});

test('tetos combinados com evento de entretenimento da Etapa 14', () => {
  const state = developedState();
  const baseline = baselineOf(state);
  startCampaign(state, 'campanha-tv', 'geral', baseline, NOW);
  startCampaign(state, 'influenciadores', 'jovens', baseline, NOW);
  startCampaign(state, 'grandes-paineis', 'geral', baseline, NOW);
  startPromotion(state, 'semana-descontos-lojas', baseline, NOW);
  startPromoEvent(state, 'black-friday',
    { customers: 0, attractionVisitors: 0, revenue: 0 }, baseline, NOW);
  const ent = startEntertainmentEvent(state, 'semana-descontos',
    { customers: 0, attractionVisitors: 0, revenue: 0 }, NOW);
  assert.equal(ent.ok, true);
  const effects = marketingEffects(state, NOW);
  assert.ok(effects.trafficBonus <= MARKETING_CAPS.trafficBonusCap);
  assert.ok(effects.popularityBonus <= MARKETING_CAPS.popularityBonusCap);
  assert.ok(effects.salesFactorFor(storeDefById('roupas'))
    <= MARKETING_CAPS.salesFactorCap);
  // Fluxo total não explode: teto combinado de bônus temporário.
  const withAll = computeEconomy(state);
  const clean = developedState();
  const without = computeEconomy(clean);
  assert.ok(withAll.footTrafficPerMin
    <= without.footTrafficPerMin * (1 + MARKETING_CAPS.combinedTemporaryTrafficCap) * 1.25,
  'fluxo dentro do teto combinado (+ popularidade temporária)');
  const pop = popularityFor(state);
  assert.ok(pop.parts.marketing <= MARKETING_CAPS.popularityBonusCap);
  assert.ok(pop.score <= 100);
});

test('migração v14 sem custo retroativo e saneamento de ação adulterada/expirada', () => {
  const state = developedState();
  const raw = JSON.parse(JSON.stringify(state));
  raw.version = 14;
  delete raw.marketing;
  const migrated = sanitizeState(raw, NOW);
  assert.equal(migrated.version, SAVE_VERSION);
  assert.equal(SAVE_VERSION, 25);
  assert.deepEqual(migrated.marketing.activeCampaigns, []);
  assert.equal(migrated.economy.totalMarketingCosts ?? 0, 0);

  const tampered = JSON.parse(JSON.stringify(developedState()));
  tampered.version = 15;
  tampered.marketing = {
    activeCampaigns: [
      { id: 'campanha-tv', segmentId: 'jovens', startedAt: NOW - 3600000, endsAt: NOW - 60000, cost: 48000, accrued: { extraVisitors: 500, extraRevenue: 9000, extraNet: 7000 } },
      { id: 'campanha-inexistente', startedAt: NOW, endsAt: NOW + 60000 },
      { id: 'panfletagem', segmentId: 'segmento-falso', startedAt: NOW, endsAt: NOW + 20 * 60000, cost: 900 },
      { id: 'panfletagem', segmentId: 'geral', startedAt: NOW, endsAt: NOW + 20 * 60000, cost: 900 },
    ],
    activePromotions: [],
    activePromoEvent: { id: 'black-friday', startedAt: NOW, endsAt: NOW + 60000, target: -5 },
    adSpaces: { 'totem-entrada': 99, 'espaco-falso': 2 },
    cooldowns: { 'campanha:panfletagem': NOW + 999 * 86400000 },
    history: [{ name: 'Campanha antiga', kind: 'campanha', cost: 1000, result: 500 }],
    stats: { campaignsStarted: 3 },
  };
  const clean = sanitizeState(tampered, NOW);
  // Expirada offline encerra com relatório; duplicada/inválida sai.
  assert.equal(clean.marketing.activeCampaigns.length, 1);
  assert.equal(clean.marketing.activeCampaigns[0].segmentId, 'geral');
  assert.ok(clean.marketing.history.some((h) => h.id === 'campanha-tv'));
  assert.equal(clean.marketing.activePromoEvent, null);
  assert.equal(clean.marketing.adSpaces['totem-entrada'], 3);
  assert.equal(clean.marketing.adSpaces['espaco-falso'], undefined);
  assert.deepEqual(clean.marketing.cooldowns, {});
});

test('missões enxergam o marketing e diária só com campanha contratável', () => {
  const state = developedState();
  const baseline = baselineOf(state);
  startCampaign(state, 'panfletagem', 'geral', baseline, NOW);
  assert.equal(metricValue(state, 'campaignsStarted'), 1);
  registerOpening(state, { key: 'loja:x', label: 'Loja X', kind: 'loja' }, NOW);
  startOpening(state, 'loja:x', baseline, NOW);
  assert.equal(metricValue(state, 'openingsDone'), 1);
  const report = marketingReport(state, { baseline, now: NOW });
  assert.ok(report.campaigns.some((c) => c.status === 'disponivel'));
  assert.ok(report.segments.length === 7);
  assert.ok(report.adSpaces.length === 6);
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

