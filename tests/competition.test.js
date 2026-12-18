// Etapa 24: concorrência comercial e mercado regional — rivais com perfis
// próprios, participação com piso/tetos, evolução justa, campanhas,
// disputa por marcas, ranking, eventos, offline e save v23.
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
  brandFeeFactor, claimCompetitiveEvent, competitionFlow,
  competitionReport, disputedBrands, processCompetition,
  regionalRanking, startCompetitiveCampaign,
} from '../src/systems/competition.js';
import { contractInstallationFee } from '../src/systems/commercial.js';
import { storeDefById, ALL_LOTS } from '../src/data/catalog.js';
import { RIVALS } from '../src/data/competitionConfig.js';
import {
  collectOfflineEarnings, prepareOfflineAbsence,
} from '../src/systems/offline.js';
import { metricValue } from '../src/systems/missions.js';
import { simulateSession } from '../src/systems/sessionSimulation.js';

const T0 = Date.UTC(2026, 11, 18, 12, 0, 0);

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
  state.reputation = { ...(state.reputation ?? {}), score: 78 };
  state.stats.reputation = 78;
  for (const store of state.stores) store.level = 6;
  return state;
}

test('gera seis concorrentes com perfis e estratégias diferentes', () => {
  const state = stateWithStores(3);
  const report = competitionReport(state, 40, T0);
  assert.equal(SAVE_VERSION, 23);
  assert.equal(report.rivals.length, 6);
  assert.deepEqual(
    report.rivals.map((r) => r.def.profile).sort(),
    ['entretenimento', 'familiar', 'luxo', 'popular', 'tecnologia', 'tradicional'],
  );
  for (const rival of report.rivals) {
    assert.ok(rival.def.logo && rival.def.primary && rival.def.slogan);
    assert.ok(rival.stores > 0 && rival.reputation > 0 && rival.popularity > 0);
    assert.ok(rival.def.strengths.length && rival.def.weaknesses.length);
    assert.ok(rival.sharePercent > 0 && rival.visitorsPerMin > 0);
  }
  const luxo = RIVALS.find((r) => r.profile === 'luxo');
  const popular = RIVALS.find((r) => r.profile === 'popular');
  assert.ok(luxo.dims.reputation > popular.dims.reputation);
  assert.ok(popular.dims.price > luxo.dims.price);
  // Participações somam 100%: ninguém contado duas vezes.
  const total = report.flow.sharePercent
    + report.rivals.reduce((sum, r) => sum + r.sharePercent, 0);
  assert.ok(Math.abs(total - 100) < 0.6, `soma ${total}`);
  assert.ok(report.market.population > 100000);
  assert.ok(report.market.categoryDemand.length === 8);
  assert.ok(report.recommendations.length >= 1);
});

test('início protegido: menos de 3 lojas, concorrência não tira cliente', () => {
  for (const count of [1, 2]) {
    const state = stateWithStores(count);
    const flow = customerFlowReport(state);
    const part = flow.parts.find((p) => p.id === 'concorrencia');
    assert.ok(part, 'parcela visível na conta aberta');
    assert.equal(part.value, 0);
    assert.equal(flow.competition.factor, 1);
    assert.equal(flow.competition.protectedStart, true);
  }
});

test('participação sobe com melhorias reais e fator respeita tetos', () => {
  const weak = stateWithStores(4);
  weak.reputation = { ...(weak.reputation ?? {}), score: 25 };
  weak.stats.reputation = 25;
  const strong = developedState();
  const weakFlow = competitionFlow(weak, T0);
  const strongFlow = competitionFlow(strong, T0);
  assert.ok(strongFlow.sharePercent > weakFlow.sharePercent,
    `${strongFlow.sharePercent} > ${weakFlow.sharePercent}`);
  assert.ok(strongFlow.factor >= weakFlow.factor);
  for (const flow of [weakFlow, strongFlow]) {
    assert.ok(flow.factor >= 0.94 && flow.factor <= 1.10,
      `fator ${flow.factor} dentro dos tetos −6%/+10%`);
  }
  // Parcelas da conta aberta somam o fluxo total (projeção = real).
  const report = computeEconomy(strong);
  const partsSum = report.customerFlow.parts.reduce((sum, p) => sum + p.value, 0);
  assert.ok(Math.abs(partsSum - report.customerFlow.totalPerMin) < 0.06);
  assert.ok(report.customerFlow.parts.some((p) => p.id === 'concorrencia'));
});

test('rivais evoluem devagar, na faixa do jogador, sem fugir nem desabar', () => {
  const state = developedState();
  const before = competitionFlow(state, T0);
  processCompetition(state, 600, T0 + 600 * 60000, 80);
  const after = competitionFlow(state, T0 + 600 * 60000);
  for (const rival of after.rivals) {
    const previous = before.rivals.find((r) => r.def.id === rival.def.id);
    assert.ok(Math.abs(rival.score - previous.score) <= 12,
      `${rival.def.short} moveu ${rival.score - previous.score} em 10h`);
    assert.ok(rival.score <= after.player.score + 20,
      'rival não foge do estágio do jogador');
    assert.ok(rival.score >= after.player.score - 32,
      'mercado continua vivo');
    assert.ok(rival.entry.actions > 0, 'IA tomou decisões');
    assert.ok(rival.lastAction.length > 3);
  }
  assert.ok(state.competition.market.ageMinutes >= 600);
  assert.ok(state.competition.market.growth > 0);
  assert.ok(state.competition.history.length >= 1);
  assert.ok(state.competition.stats.visitorsWon > 0);
});

test('campanha competitiva cobra uma vez, reforça atratividade e tem cooldown', () => {
  const state = stateWithStores(4);
  const moneyBefore = state.stats.money;
  const shareBefore = competitionFlow(state, T0).sharePercent;
  const result = startCompetitiveCampaign(state, 'semana-descontos', T0);
  assert.equal(result.ok, true);
  assert.equal(state.stats.money, moneyBefore - result.cost);
  assert.equal(state.economy.totalCompetitionCosts, result.cost);
  const shareDuring = competitionFlow(state, T0 + 60000).sharePercent;
  assert.ok(shareDuring > shareBefore, 'participação sobe durante a campanha');
  assert.equal(startCompetitiveCampaign(state, 'semana-descontos', T0 + 60000).ok,
    false, 'duplicada recusada sem cobrar');
  assert.equal(state.stats.money, moneyBefore - result.cost);
  // Sem requisito / sem saldo: recusa sem cobrar.
  const poor = stateWithStores(4, 100);
  assert.equal(startCompetitiveCampaign(poor, 'semana-descontos', T0).ok, false);
  assert.equal(poor.stats.money, 100);
  const small = stateWithStores(2);
  assert.equal(startCompetitiveCampaign(small, 'grande-liquidacao', T0).ok, false);
});

test('disputa por marcas ajusta a taxa, nunca bloqueia a marca', () => {
  const weak = stateWithStores(3);
  weak.reputation = { ...(weak.reputation ?? {}), score: 20 };
  weak.stats.reputation = 20;
  const strong = developedState();
  const brands = disputedBrands(strong, T0);
  assert.ok(brands.length > 0);
  for (const brand of brands) {
    assert.ok(brand.prestige >= 60);
    assert.ok(brand.feeFactor >= 0.85 && brand.feeFactor <= 1.25);
    assert.ok(brand.statusLabel.length > 3);
  }
  const def = storeDefById('joalheria');
  const feeWeak = contractInstallationFee(weak, def, 'parceria-comercial');
  const feeStrong = contractInstallationFee(strong, def, 'parceria-comercial');
  assert.ok(feeWeak > 0 && feeStrong > 0, 'taxa sempre existe (sem bloqueio)');
  assert.ok(feeStrong <= feeWeak,
    `shopping forte paga menos ou igual: ${feeStrong} <= ${feeWeak}`);
  assert.ok(brandFeeFactor(strong, 'cafeteria', T0) === 1,
    'marca comum fora da disputa');
});

test('ranking regional ordena os sete e classifica o jogador', () => {
  const state = developedState();
  const ranking = regionalRanking(state, T0);
  assert.equal(ranking.rows.length, 7);
  assert.deepEqual(ranking.rows.map((r) => r.position), [1, 2, 3, 4, 5, 6, 7]);
  for (let i = 1; i < ranking.rows.length; i++) {
    assert.ok(ranking.rows[i - 1].composite >= ranking.rows[i].composite);
  }
  assert.ok(ranking.playerPosition >= 1 && ranking.playerPosition <= 7);
  assert.ok(ranking.tier.label.length > 3);
  const beginner = regionalRanking(stateWithStores(1), T0);
  assert.equal(beginner.tier.id, 'iniciante');
});

test('evento competitivo premia mérito uma única vez por ciclo', () => {
  const state = developedState();
  // Shopping desenvolvido vence ao menos um evento medido.
  const report = competitionReport(state, 90, T0);
  const winnable = report.events.find((e) => e.winning && !e.claimed);
  assert.ok(winnable, 'há evento vencível no cenário desenvolvido');
  const moneyBefore = state.stats.money;
  const result = claimCompetitiveEvent(state, winnable.def.id, T0);
  assert.equal(result.ok, true);
  assert.equal(state.stats.money, moneyBefore + result.reward);
  assert.equal(claimCompetitiveEvent(state, winnable.def.id, T0).ok, false,
    'resgate duplicado recusado');
  assert.equal(state.stats.money, moneyBefore + result.reward);
  assert.equal(metricValue(state, 'regionalAwards'), 1);
  // Quem não vence não recebe.
  const weak = stateWithStores(3);
  weak.reputation = { ...(weak.reputation ?? {}), score: 15 };
  weak.stats.reputation = 15;
  const weakReport = competitionReport(weak, 20, T0);
  const losing = weakReport.events.find((e) => !e.winning);
  if (losing) {
    assert.equal(claimCompetitiveEvent(weak, losing.def.id, T0).ok, false);
  }
});

test('offline: rivais evoluem proporcionalmente, sem punir ausência', () => {
  const state = developedState();
  state.economy.lastAccrualAt = T0;
  state.offline.lastAccessAt = T0;
  const shareBefore = competitionFlow(state, T0).sharePercent;
  const prepared = prepareOfflineAbsence(state, T0, T0 + 4 * 3600000);
  assert.ok(prepared.pending || prepared.status === 'collected-silent');
  if (prepared.pending) collectOfflineEarnings(state, T0 + 4 * 3600000);
  assert.ok(state.competition.market.ageMinutes > 0, 'mercado andou na ausência');
  assert.ok(state.competition.market.ageMinutes <= 720, 'dentro do teto');
  const shareAfter = competitionFlow(state, T0 + 4 * 3600000).sharePercent;
  assert.ok(Math.abs(shareAfter - shareBefore) < 6,
    `participação não desabou offline: ${shareBefore} → ${shareAfter}`);
  // Coletar de novo não evolui de novo.
  const age = state.competition.market.ageMinutes;
  collectOfflineEarnings(state, T0 + 5 * 3600000);
  assert.equal(state.competition.market.ageMinutes, age);
});

test('save v23 migra sem penalidade retroativa e saneia adulteração', () => {
  const veteran = developedState();
  const raw = JSON.parse(JSON.stringify(veteran));
  raw.version = 22;
  delete raw.competition;
  const migrated = sanitizeState(raw, T0 + 1000);
  assert.equal(migrated.version, 23);
  assert.equal(migrated.stores.length, veteran.stores.length);
  assert.equal(migrated.stats.money, veteran.stats.money);
  const flow = competitionFlow(migrated, T0 + 1000);
  assert.ok(flow.factor >= 0.97 && flow.factor <= 1.06,
    `migração sem choque: fator ${flow.factor}`);
  // Save adulterado: dimensões absurdas são limitadas.
  const tampered = JSON.parse(JSON.stringify(migrated));
  tampered.competition.rivals['reserva-luxo'].dims.reputation = 99999;
  tampered.competition.stats.peakShare = -50;
  tampered.competition.campaigns.active = [{ id: 'inexistente', endsAt: T0 + 999999 }];
  const clean = sanitizeState(tampered, T0 + 2000);
  assert.ok(clean.competition.rivals['reserva-luxo'].dims.reputation <= 98);
  assert.ok(clean.competition.stats.peakShare >= 0);
  assert.equal(clean.competition.campaigns.active.length, 0);
  // Round-trip preserva rivais/campanhas/estatísticas.
  const again = sanitizeState(JSON.parse(JSON.stringify(clean)), T0 + 3000);
  assert.equal(
    again.competition.rivals['reserva-luxo'].dims.reputation,
    clean.competition.rivals['reserva-luxo'].dims.reputation,
  );
});

test('ritmo inicial preservado e economia credita com concorrência', () => {
  const state = stateWithStores(1);
  state.economy.lastAccrualAt = T0;
  const result = accrueEconomy(state, T0 + 10 * 60000);
  assert.ok(result.net > 0, 'primeira loja lucra como antes');
  assert.ok(state.competition.market.ageMinutes >= 10);
  const session = simulateSession({ maxMinutes: 90 });
  assert.ok(session.milestones.segundaLoja.minute <= 12,
    `2ª loja aos ${session.milestones.segundaLoja.minute} min`);
  assert.ok(session.milestones.terceiraLoja.minute <= 20,
    `3ª loja aos ${session.milestones.terceiraLoja.minute} min`);
});
