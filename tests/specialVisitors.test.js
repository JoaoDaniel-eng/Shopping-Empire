// Etapa 25: clientes VIP, personalidades e visitantes especiais —
// categorias, fidelidade, programa de relacionamento, eventos, avaliações
// reais, oportunidades, tetos, offline e save v24. Os 12 cenários pedidos
// por Joao estão cobertos: gerar VIP, loja compatível, compra do estoque
// real, receita/despesa, influenciador e impacto, fidelidade, evento,
// avaliação, recompensas, salvar/carregar e desempenho (pool com teto).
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
  chooseStoreForSpecial, claimOpportunity, loyaltyTierOf,
  personUnlocked, processSpecialVisitors, reviewScores, specialFlow,
  specialVisitorsReport, startSpecialEvent, storeSpecialFactor,
  toggleRelationshipBenefit,
} from '../src/systems/specialVisitors.js';
import {
  PERSONALITIES, RELATIONSHIP_BENEFITS, SPECIAL_EVENTS, SPECIAL_PEOPLE,
  VISITOR_KINDS,
} from '../src/data/specialVisitorsConfig.js';
import { ALL_LOTS, storeDefById } from '../src/data/catalog.js';
import {
  collectOfflineEarnings, prepareOfflineAbsence,
} from '../src/systems/offline.js';
import { metricValue } from '../src/systems/missions.js';
import { popularityFor } from '../src/systems/reputation.js';
import { simulateSession } from '../src/systems/sessionSimulation.js';

const T0 = Date.UTC(2026, 11, 19, 12, 0, 0);

function stateWithStores(count = 3, money = 600000) {
  const state = createInitialState(T0);
  state.stats.money = money;
  const types = ['cafeteria', 'hamburgueria', 'sorveteria', 'restaurante', 'roupas',
    'cosmeticos', 'calcados', 'celulares', 'pizzaria', 'barbearia',
    'eletronicos', 'fliperama'];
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

function developedState() {
  const state = stateWithStores(10);
  state.stats.mallLevel = 7;
  state.stats.reputation = 80;
  state.reputation = { ...(state.reputation ?? {}), score: 80 };
  for (const store of state.stores) store.level = 6;
  return state;
}

function accrueMinutes(state, minutes, from = T0) {
  state.economy.lastAccrualAt = from;
  return accrueEconomy(state, from + minutes * 60000);
}

test('categorias, personalidades e pessoas nomeadas com identidade própria', () => {
  assert.equal(SAVE_VERSION, 25);
  assert.deepEqual(Object.keys(VISITOR_KINDS).sort(), [
    'celebridade', 'empresario', 'frequente', 'influenciador', 'turista', 'vip',
  ]);
  assert.equal(Object.keys(PERSONALITIES).length, 8);
  assert.ok(SPECIAL_PEOPLE.length >= 16);
  for (const kind of Object.keys(VISITOR_KINDS)) {
    assert.ok(
      SPECIAL_PEOPLE.filter((p) => p.kind === kind).length >= 2,
      `categoria ${kind} com pelo menos 2 pessoas`,
    );
  }
  for (const person of SPECIAL_PEOPLE) {
    assert.ok(person.name && person.ageLabel && person.style);
    assert.ok(PERSONALITIES[person.personality], person.id);
    assert.ok(person.favorites.length >= 1 && person.purchasingPower > 0);
    assert.ok(person.look?.model && person.spendCap > 0 && person.stayMinutes > 0);
  }
  // Modelos distintos por categoria (não é recolorido).
  const models = new Set(SPECIAL_PEOPLE.map((p) => p.look.model));
  assert.ok(models.size >= 12, `modelos: ${[...models].join(',')}`);
  // Exclusivos exigem shopping desenvolvido; frequente entra cedo.
  const start = stateWithStores(1);
  const cleusa = SPECIAL_PEOPLE.find((p) => p.id === 'dona-cleusa');
  const aurora = SPECIAL_PEOPLE.find((p) => p.id === 'aurora-estrela');
  assert.equal(personUnlocked(start, cleusa), true);
  assert.equal(personUnlocked(start, aurora), false);
  assert.equal(personUnlocked(developedState(), aurora), false); // falta atração
});

test('início protegido: sem fidelidade/programa, fluxo não muda nem pune', () => {
  const state = stateWithStores(1);
  const flow = customerFlowReport(state, undefined, T0);
  const parcel = flow.parts.find((p) => p.id === 'especiais');
  assert.ok(parcel, 'parcela visível na conta de clientes/min');
  assert.equal(parcel.value, 0);
  const sum = flow.parts.reduce((acc, p) => acc + p.value, 0);
  assert.ok(Math.abs(sum - flow.totalPerMin) < 0.05, `soma ${sum} × ${flow.totalPerMin}`);
  assert.equal(specialFlow(state, T0).factor, 1);
});

test('gera VIP, escolhe loja compatível e compra do estoque real', () => {
  const state = developedState();
  const helena = SPECIAL_PEOPLE.find((p) => p.id === 'helena-prado');
  const choice = chooseStoreForSpecial(state, helena);
  assert.ok(choice, 'VIP encontra loja');
  const def = storeDefById(choice.instance.typeId);
  assert.ok(
    helena.favorites.includes(def.category) || (def.prestige ?? 0) >= 50,
    `loja ${def.name} compatível com VIP de moda/beleza premium`,
  );
  const stockBefore = Object.values(
    state.inventory.stores[choice.instance.id].products,
  ).reduce((acc, row) => acc + row.qty, 0);
  const moneyBefore = state.stats.money;
  const result = accrueMinutes(state, 120);
  const report = specialVisitorsReport(state, T0 + 120 * 60000);
  assert.ok(report.stats.vipVisits >= 1, 'VIP visitou');
  assert.ok(report.stats.attributedSpend > 0, 'gasto atribuído às vendas reais');
  // O gasto atribuído nunca passa das vendas reais do período.
  assert.ok(report.stats.attributedSpend <= result.sales);
  // Estoque real foi consumido pelas vendas (VIP incluso, sem duplicar).
  const stockAfter = Object.values(
    state.inventory.stores[choice.instance.id].products,
  ).reduce((acc, row) => acc + row.qty, 0);
  assert.ok(stockAfter < stockBefore || state.inventory.stats.soldUnits > 0);
  // Dinheiro creditado uma vez: delta ≈ líquido do accrue.
  assert.ok(Math.abs((state.stats.money - moneyBefore) - result.net) < 1.5);
});

test('receita e despesa do programa: ativação uma vez, operação por minuto', () => {
  const state = developedState();
  const moneyBefore = state.stats.money;
  const on = toggleRelationshipBenefit(state, 'clube-fidelidade', T0);
  assert.equal(on.ok, true);
  assert.equal(state.stats.money, moneyBefore - 2500);
  assert.equal(state.economy.totalRelationshipCosts, 2500);
  const again = toggleRelationshipBenefit(state, 'clube-fidelidade', T0);
  assert.equal(again.active, false); // pausar não cobra de novo
  assert.equal(state.stats.money, moneyBefore - 2500);
  const reactivated = toggleRelationshipBenefit(state, 'clube-fidelidade', T0);
  assert.equal(reactivated.setupCost, 0, 'reativar não repaga a implantação');
  const report = computeEconomy(state, undefined, T0);
  assert.equal(report.totals.relationshipCostPerMin, 1.6);
  const result = accrueMinutes(state, 60);
  assert.ok(result.relationshipCost > 90 && result.relationshipCost <= 96.01);
  assert.ok(state.economy.totalRelationshipCosts >= 2500 + 90);
  // Fluxo ganha a parcela do programa dentro do teto.
  const flow = specialFlow(state, T0 + 60 * 60000);
  assert.ok(flow.programBonus > 0 && flow.bonus <= 0.06);
});

test('influenciador visita, publica avaliação e gera visibilidade com teto', () => {
  const state = developedState();
  accrueMinutes(state, 240);
  const report = specialVisitorsReport(state, T0 + 240 * 60000);
  assert.ok(report.stats.influencerVisits >= 1);
  const influencerReviews = report.reviews.filter((r) => r.kindLabel === 'Influenciador');
  assert.ok(influencerReviews.length >= 1, 'influenciador publicou avaliação');
  assert.ok(report.flow.temporaryPercent <= 3.5, 'visibilidade temporária com teto');
  assert.ok(report.flow.bonusPercent <= 6, 'teto total +6%');
});

test('fidelidade desenvolve com visitas satisfatórias e sobe de nível', () => {
  const state = developedState();
  accrueMinutes(state, 240);
  let report = specialVisitorsReport(state, T0 + 240 * 60000);
  const cleusa = report.people.find((p) => p.def.id === 'dona-cleusa');
  assert.ok(cleusa.visits >= 2 && cleusa.loyaltyPoints > 0);
  // Simula relacionamento longo: pontos acumulam e o nível sobe na ordem.
  assert.equal(loyaltyTierOf(0).id, 'visitante');
  assert.equal(loyaltyTierOf(45).id, 'recorrente');
  assert.equal(loyaltyTierOf(130).id, 'fiel');
  assert.equal(loyaltyTierOf(300).id, 'especial');
  assert.equal(loyaltyTierOf(600).id, 'vip');
  state.specialVisitors.people['dona-cleusa'].loyaltyPoints = 600;
  report = specialVisitorsReport(state, T0 + 240 * 60000);
  assert.equal(
    report.people.find((p) => p.def.id === 'dona-cleusa').tier.id, 'vip',
  );
  assert.ok(metricValue(state, 'loyalCustomers') >= 1);
  assert.ok(metricValue(state, 'specialVisits') >= 5);
});

test('evento especial: custo uma vez, visibilidade, XP e cooldown', () => {
  const state = developedState();
  const moneyBefore = state.stats.money;
  const xpBefore = state.missions.bonusXp ?? 0;
  const started = startSpecialEvent(state, 'encontro-colecionadores', T0);
  assert.equal(started.ok, true);
  assert.equal(state.stats.money, moneyBefore - 2200);
  assert.equal(startSpecialEvent(state, 'encontro-colecionadores', T0).ok, false);
  const flowDuring = specialFlow(state, T0 + 10 * 60000);
  assert.ok(flowDuring.temporaryBonus > 0 && flowDuring.temporaryBonus <= 0.035);
  processSpecialVisitors(state, 90, T0 + 90 * 60000, { offline: true });
  assert.ok((state.missions.bonusXp ?? 0) >= xpBefore + 55, 'XP do evento uma vez');
  const after = specialVisitorsReport(state, T0 + 90 * 60000);
  assert.equal(after.activeEvent, null);
  const entry = after.events.find((e) => e.def.id === 'encontro-colecionadores');
  assert.ok(entry.cooldownMinutes > 0, 'cooldown depois do evento');
  assert.equal(metricValue(state, 'specialEvents'), 1);
});

test('avaliação nasce das condições reais e aponta o problema corrigível', () => {
  const weak = stateWithStores(2);
  weak.stats.mallLevel = 3;
  weak.stats.reputation = 45;
  const weakScores = reviewScores(weak);
  const strongScores = reviewScores(developedState());
  assert.ok(strongScores.avg > weakScores.avg);
  assert.ok(weakScores.weakest, 'ponto fraco identificado');
  const state = developedState();
  accrueMinutes(state, 240);
  const report = specialVisitorsReport(state, T0 + 240 * 60000);
  assert.ok(report.reviews.length >= 1);
  for (const review of report.reviews) {
    assert.ok(review.stars >= 0.5 && review.stars <= 5);
    assert.ok(review.comment.length > 5);
    if (review.weakestLabel) {
      assert.ok(review.fix && review.route, 'atalho para corrigir');
    }
  }
  // Popularidade recebe no máximo +4 (e no mínimo −1) dos especiais.
  const popularity = popularityFor(state);
  assert.ok(popularity.parts.specialVisitors >= -1);
  assert.ok(popularity.parts.specialVisitors <= 4);
});

test('oportunidade com recompensa de resgate único', () => {
  const state = developedState();
  accrueMinutes(state, 240);
  let report = specialVisitorsReport(state, T0 + 240 * 60000);
  assert.ok(report.opportunities.length >= 1, 'oportunidade gerada');
  assert.ok(report.opportunities.length <= 4, 'sem spam de oportunidades');
  const ready = report.opportunities.find((o) => o.ready)
    ?? report.opportunities[0];
  if (!ready.ready) {
    // Força a condição real da métrica para testar o resgate.
    const opp = state.specialVisitors.opportunities.find((o) => o.id === ready.id);
    opp.metric = 'reputation';
    opp.target = 10;
    report = specialVisitorsReport(state, T0 + 240 * 60000);
  }
  const target = report.opportunities.find((o) => o.ready);
  const moneyBefore = state.stats.money;
  const claimed = claimOpportunity(state, target.id, T0 + 240 * 60000);
  assert.equal(claimed.ok, true);
  assert.equal(state.stats.money, moneyBefore + target.rewardMoney);
  assert.equal(claimOpportunity(state, target.id, T0 + 240 * 60000).ok, false);
  assert.equal(state.stats.money, moneyBefore + target.rewardMoney);
  assert.equal(metricValue(state, 'opportunitiesClaimed'), 1);
});

test('tetos: fluxo, ticket premium e desconto do programa', () => {
  const state = developedState();
  // Todos fiéis no máximo + todos os benefícios + boosts ativos.
  for (const person of SPECIAL_PEOPLE) {
    state.specialVisitors.people[person.id].loyaltyPoints = 900;
    state.specialVisitors.people[person.id].visits = 30;
    state.specialVisitors.people[person.id].presentUntil = T0 + 3600000;
    state.specialVisitors.people[person.id].currentStoreId = state.stores[0].id;
  }
  state.specialVisitors.program.active = RELATIONSHIP_BENEFITS.map((b) => b.id);
  state.specialVisitors.program.setupPaid = RELATIONSHIP_BENEFITS.map((b) => b.id);
  state.specialVisitors.boosts.influencerUntil = T0 + 3600000;
  state.specialVisitors.boosts.celebrityUntil = T0 + 3600000;
  const flow = specialFlow(state, T0);
  assert.ok(flow.bonus <= 0.06 + 1e-9, `bônus ${flow.bonus}`);
  assert.ok(flow.temporaryBonus <= 0.035 + 1e-9);
  const def = storeDefById(state.stores[0].typeId);
  const factor = storeSpecialFactor(state, def, T0);
  assert.ok(factor >= 0.96 && factor <= 1.06, `fator de ticket ${factor}`);
  assert.equal(SPECIAL_EVENTS.length, 8);
});

test('salvar e carregar preserva fidelidade, avaliações e programa', () => {
  const state = developedState();
  toggleRelationshipBenefit(state, 'clube-fidelidade', T0);
  accrueMinutes(state, 180);
  const saved = JSON.parse(JSON.stringify(state));
  assert.equal(saved.version, 25);
  const loaded = sanitizeState(saved, T0 + 180 * 60000);
  assert.equal(loaded.specialVisitors.stats.visits, state.specialVisitors.stats.visits);
  assert.ok(loaded.specialVisitors.program.active.includes('clube-fidelidade'));
  assert.ok(loaded.specialVisitors.reviews.length >= 1);
  const cleusa = loaded.specialVisitors.people['dona-cleusa'];
  assert.ok(cleusa.visits >= 1 && cleusa.loyaltyPoints > 0);
  // Save v23 migra sem histórico inventado nem custo retroativo.
  const old = JSON.parse(JSON.stringify(stateWithStores(3)));
  old.version = 23;
  delete old.specialVisitors;
  const migrated = sanitizeState(old, T0);
  assert.equal(migrated.specialVisitors.stats.visits, 0);
  assert.equal(migrated.specialVisitors.reviews.length, 0);
  assert.equal(migrated.economy.totalRelationshipCosts ?? 0, 0);
  // Adulteração é saneada (pontos negativos, benefício desconhecido).
  const tampered = JSON.parse(JSON.stringify(state));
  tampered.specialVisitors.people['dona-cleusa'].loyaltyPoints = -50;
  tampered.specialVisitors.program.active.push('beneficio-falso');
  tampered.specialVisitors.stats.visits = 'muitas';
  const clean = sanitizeState(tampered, T0);
  assert.ok(clean.specialVisitors.people['dona-cleusa'].loyaltyPoints >= 0);
  assert.ok(!clean.specialVisitors.program.active.includes('beneficio-falso'));
  assert.ok(Number.isFinite(clean.specialVisitors.stats.visits));
});

test('offline progride visitas com teto, sem gasto inventado nem duplicar', () => {
  const state = developedState();
  accrueMinutes(state, 30);
  const visitsBefore = state.specialVisitors.stats.visits;
  const spendBefore = state.specialVisitors.stats.attributedSpend;
  prepareOfflineAbsence(state, T0 + 30 * 60000);
  const collected = collectOfflineEarnings(state, T0 + 30 * 60000 + 4 * 3600000);
  assert.ok(collected);
  assert.ok(state.specialVisitors.stats.visits >= visitsBefore);
  assert.equal(state.specialVisitors.stats.attributedSpend, spendBefore);
  const visitsAfter = state.specialVisitors.stats.visits;
  collectOfflineEarnings(state, T0 + 30 * 60000 + 4 * 3600000);
  assert.equal(state.specialVisitors.stats.visits, visitsAfter);
});

test('desempenho: no máximo 6 especiais simultâneos no mapa', () => {
  const state = developedState();
  accrueMinutes(state, 180);
  const report = specialVisitorsReport(state, T0 + 180 * 60000);
  assert.ok(report.present.length <= 6, `presentes ${report.present.length}`);
});

test('ritmo inicial da sessão preservado', () => {
  const sim = simulateSession({ minutes: 200 });
  assert.ok(sim.milestones.segundaLoja.minute <= 8, JSON.stringify(sim.milestones));
  assert.ok(sim.milestones.terceiraLoja.minute <= 14);
  assert.ok(sim.milestones.nivel2.minute <= 20);
});
