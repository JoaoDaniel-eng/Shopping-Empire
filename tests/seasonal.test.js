// Etapa 26: calendário sazonal, datas comemorativas e grandes eventos —
// calendário interno acelerado, decoração temática, atividades, produtos
// temáticos no estoque real, campanha no marketing existente, recompensas
// e cosméticos permanentes, aniversário, tetos combinados, offline e save
// v25. Os 12 cenários pedidos por Joao estão cobertos: iniciar evento,
// aplicar decoração (tema da cena), campanha, atrair visitantes, vender
// temático, organizar atividade, concluir objetivos, recompensas, encerrar,
// preservar decoração desbloqueada, offline e repetir em outro ano.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialState, sanitizeState, SAVE_VERSION,
} from '../src/state/gameState.js';
import { buildStore } from '../src/systems/construction.js';
import {
  accrueEconomy, computeEconomy, customerFlowReport,
} from '../src/systems/economy.js';
import {
  claimSeasonalReward, currentSeasonalEvents, organizeSeasonalEvent,
  processSeasonal, seasonalEffects, seasonalReport, seasonalSalesFactor,
  seasonalSceneState, startSeasonalActivity, startSeasonalCampaign,
  toggleSeasonalCosmetic, upcomingSeasonalEvents,
} from '../src/systems/seasonal.js';
import {
  SEASONAL_CONFIG, SEASONAL_EVENTS, SEASONAL_TIERS,
} from '../src/data/seasonalConfig.js';
import { ALL_LOTS, storeDefById } from '../src/data/catalog.js';
import { inventoryReport, setProductPrice } from '../src/systems/inventory.js';
import {
  collectOfflineEarnings, prepareOfflineAbsence,
} from '../src/systems/offline.js';
import { metricValue } from '../src/systems/missions.js';
import { simulateSession } from '../src/systems/sessionSimulation.js';

const T0 = Date.UTC(2026, 11, 19, 12, 0, 0);

function stateWithStores(count = 5, money = 600000) {
  const state = createInitialState(T0);
  state.stats.money = money;
  const types = ['cafeteria', 'roupas', 'celulares', 'cosmeticos', 'calcados',
    'hamburgueria', 'sorveteria', 'restaurante', 'pizzaria', 'barbearia',
    'eletronicos', 'fliperama', 'joalheria', 'livraria'];
  if (count > 5) state.expansionsUnlocked = ['expansao-oeste', 'expansao-leste'];
  const lots = ALL_LOTS.filter((lot) => (lot.floor ?? 0) === 0
    && (lot.sectorId === 'praca-inicial'
      || state.expansionsUnlocked.includes(lot.sectorId)));
  for (let i = 0; i < Math.min(count, lots.length); i++) {
    buildStore(state, types[i], lots[i].id);
  }
  state.stats.money = money;
  return state;
}

/** Avança o calendário interno (minutos de jogo processados). */
function advanceCalendar(state, minutes) {
  processSeasonal(state, minutes, T0, {});
}

function accrueMinutes(state, minutes, from = T0) {
  state.economy.lastAccrualAt = from;
  return accrueEconomy(state, from + minutes * 60000);
}

test('calendário anual completo com durações variadas e ano jogável', () => {
  assert.equal(SAVE_VERSION, 25);
  assert.equal(SEASONAL_EVENTS.length, 25);
  const byMonth = new Map();
  for (const def of SEASONAL_EVENTS) {
    byMonth.set(def.month, (byMonth.get(def.month) ?? 0) + 1);
    assert.ok(def.durationDays >= 3 && def.durationDays <= 21, def.id);
    assert.ok(def.activity.name && def.productName && def.cosmetic.label, def.id);
  }
  for (let month = 1; month <= 12; month++) {
    assert.ok(byMonth.get(month) >= 2, `mês ${month} com datas`);
  }
  const ids = SEASONAL_EVENTS.map((e) => e.id);
  for (const expected of ['carnaval', 'pascoa', 'dia-das-maes', 'festa-junina',
    'dia-dos-pais', 'dia-das-criancas', 'halloween', 'black-friday', 'natal',
    'reveillon', 'aniversario-shopping']) {
    assert.ok(ids.includes(expected), expected);
  }
  // Ano de jogo: 360 dias × 5 min = 1.800 min (30h); mês = 150 min.
  assert.equal(SEASONAL_CONFIG.minutesPerDay * 30, 150);
  assert.equal(SEASONAL_CONFIG.minutesPerDay * 360, 1800);
  assert.equal(SEASONAL_TIERS.length, 5);
  assert.deepEqual(SEASONAL_TIERS.map((t) => t.id),
    ['basico', 'local', 'festival', 'regional', 'prestigio']);
});

test('save novo nasce em novembro sem choque: Black Friday e Natal à frente', () => {
  const state = stateWithStores(3);
  const report = seasonalReport(state, T0);
  assert.equal(report.date.label, '15 de Novembro · Ano 1');
  assert.equal(report.organized, null);
  assert.equal(report.effects.active, false);
  const upcoming = upcomingSeasonalEvents(state, 3).map((i) => i.def.id);
  assert.deepEqual(upcoming, ['black-friday', 'semana-grandes-descontos', 'natal']);
  // Sem organizar, a data não move fluxo nem cobra nada.
  const flow = customerFlowReport(state, undefined, T0);
  const part = flow.parts.find((p) => p.id === 'sazonal');
  assert.equal(part.value, 0);
});

test('iniciar evento aplica decoração, atrai visitantes com teto e cobra uma vez', () => {
  const state = stateWithStores(5);
  advanceCalendar(state, 15); // 18 de novembro: Black Friday
  assert.deepEqual(currentSeasonalEvents(state).map((i) => i.def.id), ['black-friday']);
  const flowBefore = customerFlowReport(state, undefined, T0).totalPerMin;
  const moneyBefore = state.stats.money;
  const result = organizeSeasonalEvent(state, 'black-friday', 'basico', T0, { flowPerMin: flowBefore });
  assert.equal(result.ok, true);
  assert.equal(state.stats.money, moneyBefore - result.cost);
  assert.equal(state.economy.totalSeasonalCosts, result.cost);
  // Decoração temática ativa na cena.
  const scene = seasonalSceneState(state, T0);
  assert.equal(scene.theme, 'blackfriday');
  // Fluxo sobe na parcela sazonal, dentro do teto +12%.
  const flowAfter = customerFlowReport(state, undefined, T0);
  const part = flowAfter.parts.find((p) => p.id === 'sazonal');
  assert.ok(part.value > 0);
  assert.ok(seasonalEffects(state, T0).bonus <= SEASONAL_CONFIG.flowCap);
  assert.ok(flowAfter.totalPerMin > flowBefore);
  // Conta aberta continua somando o total.
  const partsSum = flowAfter.parts.reduce((sum, p) => sum + p.value, 0);
  assert.ok(Math.abs(partsSum - flowAfter.totalPerMin) < 0.6);
  // Não organiza duas comemorações ao mesmo tempo nem repete a edição.
  assert.equal(organizeSeasonalEvent(state, 'black-friday', 'basico', T0).ok, false);
});

test('níveis de qualidade exigem infraestrutura, equipe e investimento', () => {
  const state = stateWithStores(3);
  advanceCalendar(state, 15);
  const prestige = organizeSeasonalEvent(state, 'black-friday', 'prestigio', T0);
  assert.equal(prestige.ok, false);
  assert.match(prestige.reason, /requer/i);
  const basic = organizeSeasonalEvent(state, 'black-friday', 'basico', T0);
  assert.equal(basic.ok, true);
});

test('produto temático vende do estoque real, tem preço e reposição', () => {
  const state = stateWithStores(5);
  advanceCalendar(state, 15);
  organizeSeasonalEvent(state, 'black-friday', 'basico', T0, { flowPerMin: 30 });
  const roupas = state.stores.find((s) => s.typeId === 'roupas');
  const row = state.inventory.stores[roupas.id].products['sazonal:black-friday'];
  assert.ok(row.qty > 0, 'kit inicial entregue');
  const qtyBefore = row.qty;
  accrueMinutes(state, 10);
  const after = state.inventory.stores[roupas.id].products['sazonal:black-friday'];
  assert.ok(after.soldUnits > 0, 'vendeu unidades temáticas');
  assert.ok(after.qty < qtyBefore || after.boughtUnits > 0, 'estoque consumido/reposto');
  const report = seasonalReport(state, T0);
  assert.ok(report.organized.edition.thematicUnits > 0);
  assert.ok(report.organized.edition.visitors > 0);
  assert.ok(report.organized.edition.revenue > 0);
  // Preço ajustável e relatório de estoque enxergam o temático.
  const price = setProductPrice(state, roupas.id, 'sazonal:black-friday', 40, T0);
  assert.equal(price.ok, true);
  const inv = inventoryReport(state, computeEconomy(state, undefined, T0), T0);
  const invStore = inv.stores.find((s) => s.storeId === roupas.id);
  assert.ok(invStore.products.some((p) => p.productId === 'sazonal:black-friday' && p.seasonal));
  // Fator de vendas das categorias do evento com teto próprio.
  const factor = seasonalSalesFactor(state, storeDefById('roupas'), T0);
  assert.ok(factor > 1 && factor <= SEASONAL_CONFIG.salesFactorCap);
  assert.equal(seasonalSalesFactor(state, storeDefById('cafeteria'), T0), 1);
});

test('atividade temática e campanha sazonal pelo marketing existente', () => {
  const state = stateWithStores(5);
  advanceCalendar(state, 15);
  organizeSeasonalEvent(state, 'black-friday', 'basico', T0, { flowPerMin: 30 });
  const moneyBefore = state.stats.money;
  const activity = startSeasonalActivity(state, T0);
  assert.equal(activity.ok, true);
  assert.ok(activity.capacity > 0);
  assert.ok(state.stats.money < moneyBefore);
  assert.equal(startSeasonalActivity(state, T0).ok, false, 'uma atividade por vez');
  assert.equal(seasonalEffects(state, T0).activityActive, true);
  assert.ok(seasonalEffects(state, T0).bonus <= SEASONAL_CONFIG.flowCap);
  const campaign = startSeasonalCampaign(state, T0, computeEconomy(state, undefined, T0));
  assert.equal(campaign.ok, true, campaign.message ?? campaign.reason);
  // É uma campanha comum do centro de marketing (sem sistema paralelo).
  const active = state.marketing.activeCampaigns ?? [];
  assert.ok(JSON.stringify(active).includes('campanha-sazonal'));
  assert.equal(seasonalReport(state, T0).stats.campaigns, 1);
  assert.equal(metricValue(state, 'seasonalActivities'), 1);
});

test('objetivo, recompensa uma vez, encerramento e cosmético preservado', () => {
  const state = stateWithStores(5);
  advanceCalendar(state, 15);
  organizeSeasonalEvent(state, 'black-friday', 'basico', T0, { flowPerMin: 20 });
  // Black Friday dura 7 dias de jogo = 35 min reais de jogo.
  accrueMinutes(state, 34);
  let report = seasonalReport(state, T0);
  assert.equal(report.organized.edition.objectiveMet, true);
  const moneyBefore = state.stats.money;
  const claim = claimSeasonalReward(state, 'black-friday@1', T0);
  assert.equal(claim.ok, true);
  assert.ok(state.stats.money > moneyBefore);
  assert.equal(claim.cosmeticUnlocked.id, 'portal-black-friday');
  assert.equal(claimSeasonalReward(state, 'black-friday@1', T0).ok, false, 'sem resgate duplo');
  // Encerra ao fechar a janela; histórico registra e cosmético fica.
  advanceCalendar(state, 10);
  report = seasonalReport(state, T0);
  assert.equal(report.organized, null);
  assert.equal(report.history.length, 1);
  assert.equal(report.history[0].eventId, 'black-friday');
  assert.ok(report.cosmetics.find((c) => c.cosmetic.id === 'portal-black-friday').unlocked);
  const toggle = toggleSeasonalCosmetic(state, 'portal-black-friday');
  assert.equal(toggle.ok, true);
  assert.equal(seasonalSceneState(state, T0).equippedCosmetic, 'portal-black-friday');
  assert.equal(metricValue(state, 'seasonalCosmetics'), 1);
});

test('recompensa pendente sobrevive ao encerramento e ao save', () => {
  const state = stateWithStores(5);
  advanceCalendar(state, 15);
  organizeSeasonalEvent(state, 'black-friday', 'basico', T0, { flowPerMin: 20 });
  accrueMinutes(state, 34);
  advanceCalendar(state, 10); // encerra sem resgatar
  let report = seasonalReport(state, T0);
  assert.equal(report.pending.length, 1);
  const restored = sanitizeState(JSON.parse(JSON.stringify(state)), T0);
  report = seasonalReport(restored, T0);
  assert.equal(report.pending.length, 1);
  assert.equal(claimSeasonalReward(restored, 'black-friday@1', T0).ok, true);
  assert.equal(seasonalReport(restored, T0).pending.length, 0);
});

test('evento repete no ano seguinte e concluído não reinicia na mesma edição', () => {
  const state = stateWithStores(5);
  advanceCalendar(state, 15);
  organizeSeasonalEvent(state, 'black-friday', 'basico', T0, { flowPerMin: 20 });
  accrueMinutes(state, 34);
  advanceCalendar(state, 10);
  // Ainda em novembro do ano 1 (semana de descontos): Black Friday só ano 2.
  const upcoming = upcomingSeasonalEvents(state, 30);
  const bf = upcoming.find((i) => i.def.id === 'black-friday');
  assert.equal(bf.year, 2);
  // Avança até a Black Friday do ano 2 e organiza de novo.
  advanceCalendar(state, bf.startsInMinutes);
  assert.deepEqual(currentSeasonalEvents(state).map((i) => i.def.id), ['black-friday']);
  const again = organizeSeasonalEvent(state, 'black-friday', 'basico', T0, { flowPerMin: 20 });
  assert.equal(again.ok, true);
  assert.equal(seasonalReport(state, T0).stats.eventsOrganized, 2);
});

test('Natal, Halloween e Junina têm tema próprio na cena', () => {
  const state = stateWithStores(5);
  // Dezembro: Natal (1–21).
  advanceCalendar(state, 80); // 15 nov + 16 dias = 1 dez
  assert.ok(currentSeasonalEvents(state).some((i) => i.def.id === 'natal'));
  organizeSeasonalEvent(state, 'natal', 'basico', T0, { flowPerMin: 30 });
  assert.equal(seasonalSceneState(state, T0).theme, 'natal');
  const roupas = state.stores.find((s) => s.typeId === 'roupas');
  assert.ok(state.inventory.stores[roupas.id].products['sazonal:natal'].qty > 0);
});

test('aniversário do shopping entra no calendário de dezembro', () => {
  const state = stateWithStores(5);
  advanceCalendar(state, 80 + 22 * 5); // 23 de dezembro
  const current = currentSeasonalEvents(state).map((i) => i.def.id);
  assert.ok(current.includes('aniversario-shopping'), current.join(','));
  const result = organizeSeasonalEvent(state, 'aniversario-shopping', 'basico', T0, { flowPerMin: 30 });
  assert.equal(result.ok, true);
  assert.equal(seasonalReport(state, T0).anniversary.celebrated, 1);
  assert.equal(metricValue(state, 'anniversaries'), 1);
});

test('offline respeita o calendário dentro do teto, sem recompensa ilimitada', () => {
  const state = stateWithStores(5);
  advanceCalendar(state, 15);
  organizeSeasonalEvent(state, 'black-friday', 'basico', T0, { flowPerMin: 20 });
  const calendarBefore = state.seasonal.calendarMinutes;
  prepareOfflineAbsence(state, T0, T0 + 48 * 3600000);
  const collected = collectOfflineEarnings(state, T0 + 48 * 3600000);
  assert.equal(collected.ok, true);
  const advanced = state.seasonal.calendarMinutes - calendarBefore;
  assert.ok(advanced > 0 && advanced <= 720, `avançou ${advanced} min`);
  // Coletar de novo não avança nem duplica.
  const again = collectOfflineEarnings(state, T0 + 49 * 3600000);
  assert.equal(again.ok, false);
  assert.equal(state.seasonal.calendarMinutes - calendarBefore, advanced);
});

test('migração v24 sem perda e saneamento de save adulterado', () => {
  const state = stateWithStores(3);
  const raw = JSON.parse(JSON.stringify(state));
  raw.version = 24;
  delete raw.seasonal;
  const money = raw.stats.money;
  const migrated = sanitizeState(raw, T0);
  assert.equal(migrated.version, 25);
  assert.equal(migrated.stats.money, money);
  assert.equal(migrated.stores.length, raw.stores.length);
  assert.equal(seasonalReport(migrated, T0).date.label, '15 de Novembro · Ano 1');
  assert.equal(migrated.seasonal.stats.eventsOrganized, 0);
  // Adulterado: cosmético falso, edição impossível e recompensa duplicada.
  const tampered = JSON.parse(JSON.stringify(state));
  tampered.seasonal = {
    calendarMinutes: 1e12,
    cosmetics: ['portal-black-friday', 'cosmetico-falso'],
    equippedCosmetic: 'cosmetico-falso',
    editions: {
      'black-friday@1': {
        eventId: 'black-friday', year: 1, organizedTier: 'basico',
        objectiveTarget: 10, visitors: 999999, objectiveMet: true,
        rewardClaimed: false, finished: true,
      },
      'evento-falso@1': { eventId: 'evento-falso', year: 1 },
    },
    pendingRewards: ['black-friday@1', 'black-friday@1', 'nada@9'],
    organized: { eventId: 'evento-falso', year: 1, tierId: 'basico' },
    stats: { eventsOrganized: -5 },
  };
  const clean = sanitizeState(tampered, T0);
  assert.ok(clean.seasonal.calendarMinutes <= 1e8);
  assert.deepEqual(clean.seasonal.cosmetics, ['portal-black-friday']);
  assert.equal(clean.seasonal.equippedCosmetic, null);
  assert.equal(clean.seasonal.organized, null);
  assert.deepEqual(clean.seasonal.pendingRewards, ['black-friday@1']);
  assert.equal(clean.seasonal.stats.eventsOrganized, 0);
});

test('tetos combinados: sazonal + marketing + especiais não explodem o fluxo', () => {
  const state = stateWithStores(10);
  state.stats.mallLevel = 7;
  state.stats.reputation = 80;
  advanceCalendar(state, 80); // Natal
  const flowBefore = customerFlowReport(state, undefined, T0).totalPerMin;
  organizeSeasonalEvent(state, 'natal', 'festival', T0, { flowPerMin: flowBefore });
  startSeasonalActivity(state, T0);
  startSeasonalCampaign(state, T0, computeEconomy(state, undefined, T0));
  const effects = seasonalEffects(state, T0);
  assert.ok(effects.bonus <= SEASONAL_CONFIG.flowCap, `bônus ${effects.bonus}`);
  assert.ok(effects.popularityBonus <= SEASONAL_CONFIG.popularityCap);
  const flow = customerFlowReport(state, undefined, T0);
  assert.ok(flow.totalPerMin < flowBefore * 1.45,
    `fluxo ${flowBefore} -> ${flow.totalPerMin}`);
});

test('ritmo inicial da simulação não muda (jogador simulado não organiza)', () => {
  const sim = simulateSession({ minutes: 60 });
  assert.ok(sim.milestones.segundaLoja.minute <= 8, JSON.stringify(sim.milestones));
  assert.ok(sim.milestones.terceiraLoja.minute <= 14, JSON.stringify(sim.milestones));
});
