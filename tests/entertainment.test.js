// Etapa 14 — entretenimento, lazer e atrações especiais.
// Catálogo/desbloqueios, sessão/capacidade/ingresso, fila e espera,
// equipe/especiais reduzindo a espera, satisfação, diversidade com tetos,
// eventos (iniciar/objetivo/recompensa única/expirar/resfriamento),
// migração do cinema existente, saneamento e projeção = resultado real.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STORE_CATALOG, storeDefById } from '../src/data/catalog.js';
import {
  ATTRACTION_META, ENTERTAINMENT_EVENTS, attractionMetaOf, isAttractionType,
} from '../src/data/entertainmentConfig.js';
import {
  buildStore, catalogWithStatus, isUnlocked, requirementLabel,
  storeStatus, validatePlacement,
} from '../src/systems/construction.js';
import {
  accrueEconomy, computeEconomy, estimateCandidate, projectStoreChange,
} from '../src/systems/economy.js';
import {
  attractionInstances, entertainmentDiversity, eventCatalogReport,
  eventObjectiveTarget, eventProgress, eventSalesFactor,
  sanitizeEntertainmentState, startEntertainmentEvent,
  syncEntertainmentEvent,
} from '../src/systems/entertainment.js';
import { buySpecialUpgrade, specialsForStore } from '../src/systems/upgrades.js';
import { visitorSatisfaction, popularityFor } from '../src/systems/reputation.js';
import { metricValue } from '../src/systems/missions.js';
import { createInitialState as createEmptyInitialState, sanitizeState, SAVE_VERSION } from '../src/state/gameState.js';
import { baseRoster } from '../src/systems/staff.js';

const approx = (a, b, tol, msg) => assert.ok(
  Math.abs(a - b) <= tol, `${msg ?? ''} ${a} != ${b} (tol ${tol})`,
);

/** Estado com os tipos dados abertos (equipe base, nível 1). */
function stateWith(typeIds, { money = 500000, mallLevel = 8, reputation = 80 } = {}) {
  const state = createInitialState();
  state.stats.money = money;
  state.stats.mallLevel = mallLevel;
  state.reputation = { ...state.reputation, score: reputation };
  state.stats.reputation = reputation;
  state.expansionsUnlocked = [
    'expansao-oeste', 'expansao-leste', 'expansao-norte',
    'expansao-noroeste', 'expansao-nordeste',
  ];
  state.architecture.floorsUnlocked = 3;
  const lots = [
    'lote-cafe', 'lote-2', 'lote-3', 'lote-4', 'lote-5',
    'lote-oeste-1', 'lote-oeste-2', 'lote-oeste-3',
    'lote-leste-1', 'lote-leste-2', 'lote-leste-3',
    'lote-norte-1', 'lote-norte-2', 'lote-norte-3',
    'lote-nordeste-1', 'lote-nordeste-2', 'lote-nordeste-3',
  ];
  state.stores = typeIds.map((typeId, i) => {
    const def = storeDefById(typeId);
    return {
      id: `${typeId}-teste`, typeId, lotId: lots[i], level: 1,
      employees: def.staffBase, staff: baseRoster(def, `${typeId}-teste`),
      specialUpgrades: [], floor: 0, builtAt: null,
    };
  });
  return state;
}

const metricsOf = (state) => ({
  customers: state.missions?.stats?.customersServed ?? 0,
  attractionVisitors: state.entertainment?.stats?.attractionVisitors ?? 0,
  revenue: (state.economy?.totalSales ?? 0) + (state.economy?.totalRent ?? 0),
});

test('catálogo: 13 atrações nas 4 frentes, com sessão/ingresso/capacidade próprios', () => {
  const attractions = STORE_CATALOG.filter((d) => isAttractionType(d.id));
  assert.equal(attractions.length, 13);
  const groups = new Set(attractions.map((d) => attractionMetaOf(d.id).group));
  assert.deepEqual([...groups].sort(), ['alimentacao', 'cinema', 'diversao', 'experiencias']);
  for (const def of attractions) {
    const meta = attractionMetaOf(def.id);
    assert.ok(meta.sessionCapacity > 0, def.id);
    assert.ok(meta.sessionMinutes >= 5, def.id);
    assert.ok(meta.ticketPrice > 0, def.id);
    assert.equal(def.capacity, meta.sessionCapacity, `${def.id} capacidade = sessão`);
    assert.equal(def.avgTicket, meta.ticketPrice, `${def.id} ticket = ingresso`);
    assert.equal(meta.specials.length, 3, `${def.id} especiais próprios`);
    assert.deepEqual(meta.specials.map((s) => s.unlockLevel), [2, 4, 6], def.id);
    assert.ok(def.model.style && def.model.icon && def.model.accent, def.id);
  }
  // Cinema Luz e Fliperama Neon existentes viraram atrações (sem duplicar).
  assert.ok(isAttractionType('cinema') && isAttractionType('fliperama'));
  assert.equal(Object.keys(ATTRACTION_META).length, 13);
});

test('desbloqueio distribuído: parque cedo, centro de experiências no alto nível', () => {
  const start = createInitialState();
  // Início: nenhuma atração disponível de cara; parque pede 2 estabelecimentos.
  assert.equal(storeStatus(storeDefById('parque-infantil'), start), 'bloqueada');
  start.stores.push({
    id: 'x', typeId: 'sorveteria', lotId: 'lote-2', level: 1,
    employees: 3, staff: [], specialUpgrades: [], floor: 0,
  });
  assert.equal(isUnlocked(storeDefById('parque-infantil'), start), true);
  // Praça de alimentação no nível 2; boliche nível 4 + reputação 35.
  assert.equal(isUnlocked(storeDefById('praca-alimentacao'), start), false);
  start.stats.mallLevel = 2;
  assert.equal(isUnlocked(storeDefById('praca-alimentacao'), start), true);
  const boliche = storeDefById('boliche');
  start.stats.mallLevel = 4;
  start.reputation = { score: 20 };
  assert.equal(isUnlocked(boliche, start), false, 'reputação segura o boliche');
  start.reputation = { score: 40 };
  assert.equal(isUnlocked(boliche, start), true);
  assert.match(requirementLabel(boliche), /Shopping nível 4/);
  assert.match(requirementLabel(boliche), /reputação 35/);
  // Sala VIP e Centro Prisma: pavimento superior obrigatório.
  const rich = stateWith(['cafeteria'], { mallLevel: 9, reputation: 90 });
  assert.equal(isUnlocked(storeDefById('cinema-vip'), rich), true);
  assert.equal(storeStatus(storeDefById('cinema-vip'), rich, 0), 'andar-bloqueado');
  assert.equal(validatePlacement(rich, 'cinema-vip', 'lote-2').reason, 'andar-bloqueado');
  const upperLot = catalogWithStatus(rich, 1)
    .find((e) => e.def.id === 'cinema-vip');
  assert.equal(upperLot.status, 'disponivel');
  // Construir atração pelo sistema existente cobra e registra a instância.
  const moneyBefore = rich.stats.money;
  // Praça de alimentação é porte grande (Etapa 18): precisa de setor/andar.
  assert.equal(validatePlacement(rich, 'praca-alimentacao', 'lote-2').reason, 'sem-espaco');
  rich.expansionsUnlocked = ['expansao-oeste'];
  const result = buildStore(rich, 'praca-alimentacao', 'lote-oeste-1');
  assert.equal(result.ok, true);
  assert.equal(rich.stats.money, moneyBefore - storeDefById('praca-alimentacao').cost);
  assert.equal(attractionInstances(rich).length, 1);
});

test('sessão: capacidade, ocupação e ingresso mandam na receita da atração', () => {
  const state = stateWith(['cafeteria', 'cinema']);
  const report = computeEconomy(state);
  const cinema = report.stores.find((s) => s.typeId === 'cinema');
  assert.equal(cinema.isAttraction, true);
  assert.ok(cinema.attraction.sessionCapacity >= 60, 'capacidade da sessão + bônus da equipe');
  assert.equal(cinema.attraction.sessionMinutes, 14);
  assert.equal(cinema.attraction.ticketPrice, 38);
  assert.ok(cinema.attraction.occupancy <= cinema.attraction.sessionCapacity);
  assert.ok(cinema.attraction.occupancyPercent > 50, 'sessão bem ocupada com demanda');
  // Vazão da sessão ≈ capacidade ÷ tempo de sessão (equipe base acelera um pouco).
  approx(cinema.customersPerMin, cinema.attraction.throughputPerMin, 0.01);
  assert.ok(cinema.customersPerMin > 3.5 && cinema.customersPerMin < 6);
  // Ingressos entram nas vendas e são reportados à parte, sem somar 2×.
  approx(report.totals.attractionRevenuePerMin, cinema.salesPerMin, 0.01);
  approx(
    report.totals.storeRevenuePerMin + report.totals.attractionRevenuePerMin,
    report.totals.salesPerMin, 0.01,
  );
  assert.ok(report.totals.attractionSharePercent > 0
    && report.totals.attractionSharePercent < 100);
});

test('fila funcional: demanda alta gera espera e derruba satisfação; demanda baixa, não', () => {
  const busy = stateWith(['cafeteria', 'boliche']);
  const busyStore = computeEconomy(busy).stores.find((s) => s.typeId === 'boliche');
  assert.ok(busyStore.attraction.queueVisitors > 5, `fila ${busyStore.attraction.queueVisitors}`);
  assert.ok(busyStore.attraction.waitMinutes > 2, `espera ${busyStore.attraction.waitMinutes}`);

  // Mesmo boliche num shopping com muitas lojas: demanda dilui, fila some.
  const diluted = stateWith([
    'cafeteria', 'restaurante', 'hamburgueria', 'sorveteria', 'roupas',
    'calcados', 'acessorios', 'celulares', 'eletronicos', 'cosmeticos',
    'perfumaria', 'banco', 'petshop', 'boliche',
  ]);
  const calmStore = computeEconomy(diluted).stores.find((s) => s.typeId === 'boliche');
  assert.ok(
    calmStore.attraction.waitMinutes < busyStore.attraction.waitMinutes,
    `espera diluída ${calmStore.attraction.waitMinutes} < ${busyStore.attraction.waitMinutes}`,
  );
  assert.ok(
    calmStore.satisfaction > busyStore.satisfaction,
    'fila menor, satisfação maior',
  );
});

test('equipe maior e especiais próprios reduzem a espera da fila', () => {
  const base = stateWith(['cafeteria', 'cinema']);
  const before = computeEconomy(base).stores.find((s) => s.typeId === 'cinema');
  assert.ok(before.attraction.waitMinutes > 1);

  // Equipe reforçada (mais atendentes) acelera o giro da sessão.
  const staffed = stateWith(['cafeteria', 'cinema']);
  const cinemaInst = staffed.stores.find((s) => s.typeId === 'cinema');
  for (let i = 0; i < 4; i++) {
    cinemaInst.staff.push({
      id: `extra-${i}`, name: `Extra ${i}`, role: 'atendente', level: 3,
    });
  }
  const afterStaff = computeEconomy(staffed).stores.find((s) => s.typeId === 'cinema');
  assert.ok(
    afterStaff.attraction.waitMinutes < before.attraction.waitMinutes,
    `equipe: ${afterStaff.attraction.waitMinutes} < ${before.attraction.waitMinutes}`,
  );
  assert.ok(afterStaff.customersPerMin >= before.customersPerMin);

  // Especial próprio do cinema (nova sala) aumenta a capacidade da sessão.
  const upgraded = stateWith(['cafeteria', 'cinema']);
  const inst = upgraded.stores.find((s) => s.typeId === 'cinema');
  inst.level = 2;
  const specials = specialsForStore(storeDefById('cinema'));
  assert.equal(specials[0].id, 'cinema-novas-salas');
  const bought = buySpecialUpgrade(upgraded, inst.id, 'cinema-novas-salas');
  assert.equal(bought.ok, true);
  const afterSpecial = computeEconomy(upgraded).stores.find((s) => s.typeId === 'cinema');
  assert.ok(afterSpecial.attraction.sessionCapacity > before.attraction.sessionCapacity);
  assert.ok(afterSpecial.attraction.waitMinutes < before.attraction.waitMinutes);
  // Especial de outra atração não compra aqui.
  assert.equal(
    buySpecialUpgrade(upgraded, inst.id, 'boliche-mais-pistas').ok, false,
  );
});

test('diversidade: efeitos reais com teto em fluxo, satisfação e popularidade', () => {
  const none = stateWith(['cafeteria', 'roupas']);
  const d0 = entertainmentDiversity(none);
  assert.equal(d0.count, 0);
  assert.equal(d0.trafficFactor, 1);
  assert.equal(d0.satisfactionBonus, 0);

  const some = stateWith(['cafeteria', 'roupas', 'cinema', 'praca-alimentacao']);
  const d1 = entertainmentDiversity(some);
  assert.equal(d1.groupCount, 2);
  assert.ok(d1.trafficFactor > 1 && d1.trafficFactor <= 1.12);
  assert.ok(d1.satisfactionBonus > 0 && d1.satisfactionBonus <= 6);
  assert.ok(d1.popularityBonus > 0 && d1.popularityBonus <= 6);
  assert.ok(d1.stayBonusMinutes > 0 && d1.avgStayMinutes > 0);

  // Todas as frentes/tipos: tetos seguram (atração não substitui loja).
  const all = stateWith([
    'cafeteria', 'cinema', 'cinema-complexo', 'praca-alimentacao',
    'restaurante-especial', 'fliperama', 'parque-infantil', 'boliche',
    'realidade-virtual', 'academia', 'espaco-eventos', 'galeria-exposicoes',
  ]);
  const dAll = entertainmentDiversity(all);
  assert.equal(dAll.groupCount, 4);
  assert.ok(dAll.trafficBonus <= 0.12, `fluxo +${dAll.trafficBonus}`);
  assert.ok(dAll.satisfactionBonus <= 6);
  assert.ok(dAll.popularityBonus <= 6);
  assert.ok(dAll.stayBonusMinutes <= 30);

  // Satisfação/popularidade reais sobem com atrações (mesmos fatores).
  const reportSome = computeEconomy(some);
  const satSome = visitorSatisfaction(some, reportSome);
  const entertainmentComponent = satSome.components
    .find((c) => c.id === 'entertainment');
  assert.ok(entertainmentComponent, 'componente de entretenimento visível');
  assert.ok(satSome.entertainmentBonus > 0);
  assert.ok(popularityFor(some).parts.entertainment > 0);
  assert.equal(popularityFor(none).parts.entertainment, 0);
});

test('equilíbrio: atrações complementam as lojas sem dominar a receita', () => {
  const developed = stateWith([
    'cafeteria', 'restaurante', 'hamburgueria', 'sorveteria', 'roupas',
    'calcados', 'eletronicos', 'cosmeticos', 'banco', 'petshop',
    'cinema', 'fliperama', 'praca-alimentacao', 'boliche',
  ]);
  const report = computeEconomy(developed);
  assert.ok(report.totals.attractionSharePercent > 8,
    `participação ${report.totals.attractionSharePercent}%`);
  assert.ok(report.totals.attractionSharePercent < 45,
    `participação ${report.totals.attractionSharePercent}% não domina`);
  assert.ok(report.totals.storeRevenuePerMin > report.totals.attractionRevenuePerMin);
  for (const store of report.stores) {
    assert.ok(store.netPerMin > 0, `${store.name} líquido positivo`);
  }
});

test('tick credita ingressos no livro-caixa e visitantes nas estatísticas', () => {
  const state = stateWith(['cafeteria', 'cinema', 'parque-infantil']);
  const now = Date.now();
  state.economy.lastAccrualAt = now;
  const result = accrueEconomy(state, now + 10 * 60000);
  assert.ok(result.attractionRevenue > 0);
  assert.ok(result.attractionVisitors > 0);
  approx(state.economy.totalAttractionRevenue, result.attractionRevenue, 0.01);
  approx(
    state.entertainment.stats.attractionVisitors, result.attractionVisitors, 0.01,
  );
  // Ingressos já estão dentro das vendas (não somam de novo).
  assert.ok(state.economy.totalAttractionRevenue <= state.economy.totalSales);
  // Idempotente no mesmo instante.
  const again = accrueEconomy(state, now + 10 * 60000);
  assert.equal(again.attractionRevenue ?? 0, 0);
});

test('eventos: catálogo configurável com os 7 eventos do Joao', () => {
  assert.equal(ENTERTAINMENT_EVENTS.length, 7);
  const ids = ENTERTAINMENT_EVENTS.map((e) => e.id);
  for (const id of [
    'festival-gastronomico', 'semana-descontos', 'evento-tecnologia',
    'apresentacao-musical', 'exposicao-especial', 'festival-infantil',
    'semana-cinema',
  ]) assert.ok(ids.includes(id), id);
  for (const def of ENTERTAINMENT_EVENTS) {
    assert.ok(def.cost > 0 && def.durationMinutes > 0 && def.cooldownMinutes > 0);
    assert.ok(def.trafficBonus > 0 && def.popularityBonus > 0);
    assert.ok(def.reward.money > 0 && def.reward.xp > 0);
    assert.ok(def.objective.base > 0);
  }
});

test('evento: iniciar cobra, exige requisitos e bloqueia segundo evento', () => {
  const state = stateWith(['cafeteria', 'cinema']);
  const now = Date.now();
  // Festival gastronômico exige atração de alimentação.
  const denied = startEntertainmentEvent(state, 'festival-gastronomico', metricsOf(state), now);
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'requisitos');
  const moneyBefore = state.stats.money;
  const started = startEntertainmentEvent(state, 'semana-cinema', metricsOf(state), now);
  assert.equal(started.ok, true);
  assert.equal(state.stats.money, moneyBefore - started.def.cost);
  assert.equal(state.economy.totalEventCosts, started.def.cost);
  assert.equal(started.active.target, eventObjectiveTarget(state, started.def));
  assert.equal(state.entertainment.stats.eventsStarted, 1);
  // Segundo evento ao mesmo tempo: recusado sem cobrar.
  const second = startEntertainmentEvent(state, 'semana-descontos', metricsOf(state), now);
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'evento-ativo');
  // Bônus temporário real: cinema vende mais durante a semana de cinema.
  assert.ok(eventSalesFactor(state, storeDefById('cinema'), now) > 1);
  assert.equal(eventSalesFactor(state, storeDefById('cafeteria'), now), 1);
  const withEvent = computeEconomy(state);
  const cinemaSales = withEvent.stores.find((s) => s.typeId === 'cinema').salesPerMin;
  state.entertainment.activeEvent = null;
  const without = computeEconomy(state)
    .stores.find((s) => s.typeId === 'cinema').salesPerMin;
  assert.ok(cinemaSales > without, 'evento aumenta a receita da frente');
});

test('evento: objetivo cumprido paga uma única vez, mesmo recarregando', () => {
  const state = stateWith(['cafeteria', 'cinema', 'fliperama']);
  const now = Date.now();
  const started = startEntertainmentEvent(state, 'semana-cinema', metricsOf(state), now);
  assert.equal(started.ok, true);
  // Progresso real: visitantes de atrações acumulados pelo tick.
  state.entertainment.stats.attractionVisitors += started.active.target + 10;
  const progress = eventProgress(state, metricsOf(state), now + 60000);
  assert.equal(progress.complete, true);
  const moneyBefore = state.stats.money;
  const xpBefore = state.missions.bonusXp;
  const notices = syncEntertainmentEvent(state, metricsOf(state), now + 60000);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].type, 'event-complete');
  assert.equal(state.stats.money, moneyBefore + started.def.reward.money);
  assert.equal(state.missions.bonusXp, xpBefore + started.def.reward.xp);
  assert.equal(state.entertainment.stats.eventsCompleted, 1);
  // Sincronizar de novo não paga de novo.
  assert.equal(syncEntertainmentEvent(state, metricsOf(state), now + 120000).length, 0);
  assert.equal(state.stats.money, moneyBefore + started.def.reward.money);
  // Recarregar (sanitize) preserva o evento e a recompensa já paga.
  const reloaded = sanitizeState(JSON.parse(JSON.stringify(state)), now + 180000);
  assert.ok(reloaded.entertainment.activeEvent);
  assert.equal(reloaded.entertainment.activeEvent.rewardClaimed, true);
  const moneyReloaded = reloaded.stats.money;
  syncEntertainmentEvent(reloaded, metricsOf(reloaded), now + 240000);
  assert.equal(reloaded.stats.money, moneyReloaded, 'sem recompensa duplicada');
});

test('evento: expira sem punir, entra em resfriamento e depois libera', () => {
  const state = stateWith(['cafeteria', 'cinema']);
  const now = Date.now();
  const started = startEntertainmentEvent(state, 'semana-cinema', metricsOf(state), now);
  const endsAt = started.active.endsAt;
  const moneyBefore = state.stats.money;
  const notices = syncEntertainmentEvent(state, metricsOf(state), endsAt + 1000);
  assert.equal(notices[0].type, 'event-ended');
  assert.equal(state.entertainment.activeEvent, null);
  assert.equal(state.stats.money, moneyBefore, 'expirar não cobra nada');
  assert.ok(state.entertainment.cooldownUntil > endsAt);
  // Durante o resfriamento não inicia outro.
  const cooling = startEntertainmentEvent(
    state, 'semana-cinema', metricsOf(state), endsAt + 60000,
  );
  assert.equal(cooling.ok, false);
  assert.equal(cooling.reason, 'resfriamento');
  const report = eventCatalogReport(state, metricsOf(state), endsAt + 60000);
  assert.ok(report.cooldownRemainingMs > 0);
  assert.equal(
    report.events.find((e) => e.def.id === 'semana-cinema').status, 'resfriamento',
  );
  // Depois do resfriamento, inicia normalmente.
  const again = startEntertainmentEvent(
    state, 'semana-cinema', metricsOf(state), state.entertainment.cooldownUntil + 1000,
  );
  assert.equal(again.ok, true);
});

test('migração v12 → v14: cinema/fliperama viram atrações sem perder nada', () => {
  assert.equal(SAVE_VERSION, 24);
  const old = stateWith(['cafeteria', 'cinema', 'fliperama']);
  old.version = 12;
  delete old.entertainment;
  const cinema = old.stores.find((s) => s.typeId === 'cinema');
  cinema.level = 5;
  cinema.specialUpgrades = ['salas-premium']; // especial de categoria antigo
  const staffCount = cinema.staff.length;
  const migrated = sanitizeState(JSON.parse(JSON.stringify(old)));
  assert.equal(migrated.version, 24);
  const migratedCinema = migrated.stores.find((s) => s.typeId === 'cinema');
  assert.ok(migratedCinema, 'cinema preservado');
  assert.equal(migratedCinema.level, 5);
  assert.equal(migratedCinema.staff.length, staffCount);
  assert.deepEqual(migratedCinema.specialUpgrades, ['salas-premium'],
    'especial antigo não é apagado');
  assert.ok(migrated.entertainment);
  assert.equal(migrated.entertainment.activeEvent, null);
  const report = computeEconomy(migrated);
  assert.equal(report.stores.find((s) => s.typeId === 'cinema').isAttraction, true);
  assert.equal(report.stores.find((s) => s.typeId === 'fliperama').isAttraction, true);
});

test('saneamento: evento inválido/expirado/adulterado é descartado', () => {
  const state = stateWith(['cafeteria', 'cinema']);
  const now = Date.now();
  sanitizeEntertainmentState(state, {
    activeEvent: { id: 'evento-inventado', startedAt: now, endsAt: now + 60000, target: 10 },
    cooldownUntil: 'abc',
    stats: { attractionVisitors: -50, eventsCompleted: 999999999 },
  }, now);
  assert.equal(state.entertainment.activeEvent, null);
  assert.equal(state.entertainment.stats.attractionVisitors, 0);
  assert.ok(state.entertainment.stats.eventsCompleted <= 1e6);
  // Expirado sai; válido fica com objetivo/linha de base.
  sanitizeEntertainmentState(state, {
    activeEvent: {
      id: 'semana-cinema', startedAt: now - 3600000, endsAt: now - 1000,
      target: 100, baseline: { attractionVisitors: 5 },
    },
  }, now);
  assert.equal(state.entertainment.activeEvent, null);
  sanitizeEntertainmentState(state, {
    activeEvent: {
      id: 'semana-cinema', startedAt: now, endsAt: now + 900000,
      target: 100, baseline: { attractionVisitors: 5 }, rewardClaimed: true,
    },
  }, now);
  assert.equal(state.entertainment.activeEvent.target, 100);
  assert.equal(state.entertainment.activeEvent.baseline.attractionVisitors, 5);
  assert.equal(state.entertainment.activeEvent.rewardClaimed, true);
});

test('projeção = resultado real também para atrações', () => {
  const state = stateWith(['cafeteria', 'roupas', 'cinema']);
  const estimate = estimateCandidate(state, 'boliche', 'lote-4');
  const moneyBefore = state.stats.money;
  const built = buildStore(state, 'boliche', 'lote-4');
  assert.equal(built.ok, true);
  assert.ok(state.stats.money < moneyBefore);
  const actual = computeEconomy(state).stores.find((s) => s.typeId === 'boliche');
  approx(actual.netPerMin, estimate.netPerMin, 0.01, 'líquido projetado');
  approx(actual.salesPerMin, estimate.salesPerMin, 0.01, 'vendas projetadas');
  approx(
    actual.attraction.waitMinutes, estimate.attraction.waitMinutes, 0.01, 'espera',
  );
  // Projeção de melhoria especial da atração também bate.
  const cinema = state.stores.find((s) => s.typeId === 'cinema');
  cinema.level = 2;
  const projection = projectStoreChange(state, cinema.id, (cloned) => {
    const inst = cloned.stores.find((s) => s.id === cinema.id);
    inst.specialUpgrades = ['cinema-novas-salas'];
  });
  buySpecialUpgrade(state, cinema.id, 'cinema-novas-salas');
  const after = computeEconomy(state).stores.find((s) => s.storeId === cinema.id);
  approx(after.netPerMin, projection.afterNetPerMin, 0.01, 'especial projetado');
});

test('métricas de missões/conquistas de entretenimento são reais', () => {
  const state = stateWith(['cafeteria', 'cinema', 'praca-alimentacao', 'boliche']);
  assert.equal(metricValue(state, 'attractions'), 3);
  assert.equal(metricValue(state, 'attractionGroups'), 3);
  state.entertainment.stats.attractionVisitors = 1234;
  state.entertainment.stats.eventsCompleted = 2;
  assert.equal(metricValue(state, 'attractionVisitors'), 1234);
  assert.equal(metricValue(state, 'eventsCompleted'), 2);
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

