// Etapa 19 — finanças avançadas: histórico/baldes/arquivamento,
// empréstimos (contratar/parcela/antecipar/quitar/atraso/limite),
// reservas não gastáveis, saúde/recomendações, relatórios, migração
// v18→v19, saneamento e simulação de sessão com/sem empréstimo.
import assert from 'node:assert/strict';
import test from 'node:test';

import { createInitialState as createEmptyInitialState, sanitizeState, SAVE_VERSION } from '../src/state/gameState.js';
import { accrueEconomy, computeEconomy, ledgerTotals } from '../src/systems/economy.js';
import { buildStore } from '../src/systems/construction.js';
import {
  creditLimit, financeCenterReport, financeHistory, financialHealth,
  investmentOpportunities, loanOffers, payNextInstallmentEarly,
  periodReport, settleLoan, syncFinance, takeLoan, totalDebt,
  createReserve, depositReserve, withdrawReserve,
} from '../src/systems/finance.js';
import {
  recordFinanceEvent, reservedTotal, spendableMoney,
} from '../src/systems/financeCore.js';
import { simulateSession } from '../src/systems/sessionSimulation.js';
import { metricValue } from '../src/systems/missions.js';
import { nextObjective } from '../src/systems/guidance.js';

const T0 = Date.UTC(2026, 11, 18, 12, 0, 0);
const fresh = (money = 25000) => {
  const state = createInitialState(T0);
  state.stats.money = money;
  state.economy.lastAccrualAt = T0;
  return state;
};

test('save v19: migração v18 sem perda, histórico começa agora, sem dívida inventada', () => {
  assert.equal(SAVE_VERSION, 24);
  const v18 = fresh(43210);
  delete v18.finance;
  v18.version = 18;
  const migrated = sanitizeState(JSON.parse(JSON.stringify(v18)), T0 + 60000);
  assert.equal(migrated.version, 24);
  assert.equal(migrated.stats.money, 43210);
  assert.equal(migrated.stores.length, v18.stores.length);
  assert.deepEqual(migrated.finance.loans, []);
  assert.deepEqual(migrated.finance.reserves, []);
  assert.deepEqual(migrated.finance.events, []);
  assert.equal(migrated.finance.startedAt, T0 + 60000);
});

test('histórico: operação contínua vira baldes e relatório bate com o livro-caixa', () => {
  const state = fresh();
  accrueEconomy(state, T0 + 10 * 60000);
  assert.ok(state.finance.buckets.length >= 10);
  const report = periodReport(state, 'tudo', T0 + 10 * 60000);
  const ledger = ledgerTotals(state.economy);
  assert.ok(report.hasData);
  assert.ok(Math.abs(report.detail.revenue - ledger.totalRevenue) < 1,
    `${report.detail.revenue} vs ${ledger.totalRevenue}`);
  assert.ok(Math.abs(report.detail.expenses - ledger.totalExpenses) < 1);
  assert.ok(report.series.length > 0);
  const history = financeHistory(state, { category: 'salarios', now: T0 + 10 * 60000 });
  assert.ok(history.entries.length > 0);
  assert.ok(history.entries.every((e) => e.category === 'salarios' && e.amount < 0));
});

test('histórico: evento discreto de construção, filtro e arquivamento com teto', () => {
  const state = fresh(60000);
  const built = buildStore(state, 'sorveteria', 'lote-2', T0);
  assert.equal(built.ok, true, built.message);
  const history = financeHistory(state, { category: 'construcao', now: T0 });
  assert.ok(history.entries.some((e) => e.amount === -5500));
  assert.equal(state.finance.investments.length, 1);
  // Teto de eventos: arquiva os antigos em totais por categoria.
  for (let i = 0; i < 450; i++) {
    recordFinanceEvent(state, {
      category: 'outros', label: `Evento ${i}`, amount: -1, now: T0 + i * 1000,
    });
  }
  assert.ok(state.finance.events.length <= 400);
  assert.ok(state.finance.archive.eventsArchived >= 50);
  assert.ok(state.finance.archive.byCategory.outros.outflow >= 50);
  // Baldes também têm teto (minuto → hora → arquivo).
  accrueEconomy(state, T0 + 5000 * 60000);
  assert.ok(state.finance.buckets.length <= 720);
  assert.ok(state.finance.hourBuckets.length <= 336);
});

test('empréstimo: portes, juros pelo desempenho e custo total maior que o principal', () => {
  const state = fresh();
  const offers = loanOffers(state, null, T0);
  assert.deepEqual(offers.map((o) => o.tierId), ['pequeno', 'medio', 'grande']);
  for (const offer of offers) {
    assert.ok(offer.available, offer.blockedReason);
    assert.ok(offer.amount >= 500);
    assert.ok(offer.totalDue > offer.amount, 'empréstimo não é dinheiro grátis');
    assert.ok(Math.abs(offer.installmentAmount * offer.installments - offer.totalDue) < 1);
  }
  assert.ok(offers[0].amount < offers[1].amount && offers[1].amount < offers[2].amount);
  const credit = creditLimit(state, null, T0);
  assert.ok(credit.limit > 5000 && credit.limit < 20000, `limite inicial ${credit.limit}`);
  // Shopping maior/reputado tem limite maior.
  const bigger = fresh(200000);
  bigger.stats.reputation = 90;
  buildStore(bigger, 'sorveteria', 'lote-2', T0);
  buildStore(bigger, 'roupas', 'lote-3', T0);
  assert.ok(creditLimit(bigger, null, T0).limit > credit.limit);
});

test('empréstimo: contratar credita uma vez, parcela no prazo debita uma vez', () => {
  const state = fresh();
  const before = state.stats.money;
  const result = takeLoan(state, 'medio', T0);
  assert.equal(result.ok, true, result.message);
  assert.equal(state.stats.money, before + result.loan.principal);
  assert.equal(state.economy.totalLoanReceived, result.loan.principal);
  assert.equal(totalDebt(state), result.loan.totalDue);
  // Antes do vencimento: nada debita.
  assert.equal(syncFinance(state, T0 + 14 * 60000).changed, false);
  // No vencimento: debita exatamente uma parcela; repetir não cobra de novo.
  const dueAt = T0 + 15 * 60000;
  const moneyBefore = state.stats.money;
  const sync = syncFinance(state, dueAt);
  assert.equal(sync.notices.length, 1);
  assert.equal(state.stats.money, moneyBefore - result.loan.installmentAmount);
  assert.equal(result.loan.paidInstallments, 1);
  assert.equal(syncFinance(state, dueAt).changed, false);
  assert.equal(state.stats.money, moneyBefore - result.loan.installmentAmount);
  assert.equal(state.finance.stats.installmentsPaid, 1);
});

test('empréstimo: antecipar empurra o vencimento e quitar não paga duas vezes', () => {
  const state = fresh(80000);
  const { loan } = takeLoan(state, 'pequeno', T0);
  const early = payNextInstallmentEarly(state, loan.id, T0 + 60000);
  assert.equal(early.ok, true, early.message);
  assert.equal(loan.paidInstallments, 1);
  assert.ok(loan.nextDueAt > T0 + 15 * 60000);
  assert.equal(syncFinance(state, T0 + 15 * 60000).changed, false);
  const moneyBefore = state.stats.money;
  const settled = settleLoan(state, loan.id, T0 + 2 * 60000);
  assert.equal(settled.ok, true, settled.message);
  assert.equal(state.finance.loans.length, 0);
  assert.equal(state.finance.settledLoans.length, 1);
  assert.equal(totalDebt(state), 0);
  // Repetir quitação/antecipação não cobra de novo.
  const moneyAfter = state.stats.money;
  assert.equal(settleLoan(state, loan.id, T0 + 3 * 60000).ok, false);
  assert.equal(payNextInstallmentEarly(state, loan.id, T0 + 3 * 60000).ok, false);
  assert.equal(state.stats.money, moneyAfter);
  assert.ok(moneyBefore > moneyAfter);
  assert.ok(state.economy.totalLoanPayments > loan.principal);
  assert.ok(state.economy.totalLoanInterest > 0);
});

test('empréstimo: atraso sem falência, mora limitada e bloqueio temporário', () => {
  const state = fresh();
  const { loan } = takeLoan(state, 'grande', T0);
  state.stats.money = 10; // gastou tudo: parcela não cabe
  const storesBefore = state.stores.length;
  const sync = syncFinance(state, T0 + 15 * 60000);
  assert.equal(sync.notices[0].kind, 'parcela-atrasada');
  assert.ok(loan.overdueSince);
  assert.equal(state.stores.length, storesBefore, 'nenhuma loja fecha');
  assert.ok(state.stats.money >= 0, 'saldo nunca negativo');
  // Novo crédito bloqueado durante o atraso.
  assert.ok(loanOffers(state, null, T0 + 16 * 60000).every((o) => !o.available));
  // Mora tem teto mesmo após muito tempo.
  syncFinance(state, T0 + 100000 * 60000);
  const maxCharges = loan.installmentAmount * (0.02 + 0.10) + 0.01;
  assert.ok(loan.lateCharges <= maxCharges, `mora ${loan.lateCharges} <= ${maxCharges}`);
  assert.equal(state.finance.stats.installmentsLate, 1, 'atraso conta uma vez por parcela');
  // Regulariza: paga a parcela, crédito volta após o resfriamento.
  state.stats.money = 50000;
  const paid = payNextInstallmentEarly(state, loan.id, T0 + 100001 * 60000);
  assert.equal(paid.ok, true, paid.message);
  assert.equal(loan.overdueSince, null);
  assert.ok(loanOffers(state, null, T0 + 100002 * 60000)
    .some((o) => !o.available && /liberado em/.test(o.blockedReason ?? '')));
  const health = financialHealth(state, null, T0 + 100002 * 60000);
  assert.ok(health.score >= 0 && health.score <= 100);
});

test('empréstimo: limite total de dívida e comprometimento barram empilhar crédito', () => {
  const state = fresh();
  const limitBefore = creditLimit(state, null, T0).limit;
  assert.equal(takeLoan(state, 'grande', T0).ok, true);
  const offers = loanOffers(state, null, T0);
  // Depois do grande, sobra pouco limite: nenhum porte grande de novo.
  assert.equal(offers.find((o) => o.tierId === 'grande').available, false);
  const credit = creditLimit(state, null, T0);
  assert.ok(totalDebt(state) <= limitBefore + 1,
    'custo total contratado cabe no limite calculado antes');
  assert.ok(credit.available < credit.limit * 0.2);
});

test('reserva: guardado não é gastável, retirar libera, objetivo registra', () => {
  const state = fresh(20000);
  const created = createReserve(state, { name: 'Expansão', goal: 10000, deposit: 16000 }, T0);
  assert.equal(created.ok, true, created.message);
  assert.equal(reservedTotal(state), 16000);
  assert.equal(spendableMoney(state), 4000);
  assert.equal(state.stats.money, 20000, 'guardar não muda o saldo total');
  // Construção de R$ 5.500 não cabe no saldo livre, mesmo com total maior.
  const blocked = buildStore(state, 'sorveteria', 'lote-2', T0);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'sem-saldo');
  // Depositar além do livre é recusado.
  assert.equal(depositReserve(state, created.reserve.id, 5000, T0).ok, false);
  // Retirar libera e a construção passa.
  const withdrawn = withdrawReserve(state, created.reserve.id, 2000, T0);
  assert.equal(withdrawn.ok, true);
  assert.equal(spendableMoney(state), 6000);
  assert.equal(buildStore(state, 'sorveteria', 'lote-2', T0).ok, true);
  // Objetivo alcançado conta uma vez.
  const state2 = fresh(30000);
  const reserve = createReserve(state2, { name: 'Meta', goal: 5000 }, T0).reserve;
  depositReserve(state2, reserve.id, 5000, T0);
  depositReserve(state2, reserve.id, 1000, T0);
  assert.equal(state2.finance.stats.reserveGoalsReached, 1);
  assert.equal(metricValue(state2, 'reserveGoalsReached'), 1);
});

test('reserva: obrigação contínua pode entrar na reserva de forma registrada', () => {
  const state = fresh(1000);
  createReserve(state, { name: 'Tudo', goal: 5000, deposit: 1000 }, T0);
  assert.equal(spendableMoney(state), 0);
  // Força despesa maior que a receita zerando a equipe da loja.
  state.stores[0].staff = [];
  state.stores[0].employees = 0;
  accrueEconomy(state, T0 + 60 * 60000);
  assert.ok(state.stats.money >= 0);
  assert.ok(reservedTotal(state) <= state.stats.money + 0.01,
    'reserva nunca passa do saldo');
});

test('saúde financeira: fatores, rótulos e recomendações acionáveis', () => {
  const healthy = fresh(80000);
  const health = financialHealth(healthy, null, T0);
  assert.ok(['Excelente', 'Estável'].includes(health.label), health.label);
  assert.equal(health.factors.length, 5);
  assert.ok(health.recommendations.length >= 1);
  assert.ok(health.recommendations.every((r) => r.route && r.text));
  // Dívida pesada + atraso derruba para crítico/atenção.
  const troubled = fresh();
  takeLoan(troubled, 'grande', T0);
  troubled.stats.money = 0;
  syncFinance(troubled, T0 + 15 * 60000);
  const troubledHealth = financialHealth(troubled, null, T0 + 15 * 60000);
  assert.ok(troubledHealth.score < health.score);
  assert.ok(['Atenção', 'Crítico'].includes(troubledHealth.label));
  assert.ok(troubledHealth.recommendations.some((r) => r.route === 'emprestimos'));
  // Guia aponta a parcela atrasada.
  const objective = nextObjective(troubled, null, T0 + 15 * 60000);
  assert.equal(objective.route, 'financas');
  assert.match(objective.title, /parcela/i);
});

test('investimentos: oportunidades reais com custo, payback e rota existente', () => {
  const state = fresh(80000);
  const opportunities = investmentOpportunities(state, null, T0);
  assert.ok(opportunities.length >= 4);
  for (const opp of opportunities) {
    assert.ok(opp.cost > 0 && opp.title && opp.route);
    if (opp.deltaPerMin > 0) assert.ok(opp.paybackMinutes > 0);
  }
  assert.ok(opportunities.some((o) => o.id === 'ampliar-loja'));
  assert.ok(opportunities.some((o) => o.id === 'nova-loja'));
  assert.ok(opportunities.some((o) => o.id === 'marketing'));
  const center = financeCenterReport(state, { now: T0 });
  assert.ok(center.health && center.credit && center.offers.length === 3);
  assert.ok(center.profitability.stores.length >= 1);
  assert.ok(center.profitability.sectors.length >= 1);
});

test('saneamento: empréstimo/reserva/histórico adulterados não quebram nem duplicam', () => {
  const state = fresh(5000);
  const raw = JSON.parse(JSON.stringify(state));
  raw.version = 19;
  raw.finance = {
    startedAt: T0,
    nextSeq: 'x',
    events: [
      { id: 'a', t: T0, category: 'invalida', label: 'x', amount: 10 },
      { id: 'a', t: T0, category: 'outros', label: 'dup', amount: 10 },
      { id: 'b', t: -5, category: 'outros', label: 'sem data', amount: 10 },
    ],
    buckets: [[Math.floor(T0 / 60000), 100, 10, 0, 0, 20, 5, 5, 0, 0, 5000], 'lixo'],
    hourBuckets: [],
    loans: [
      {
        id: 'ok', tierId: 'medio', principal: 5000, totalDue: 5500,
        installments: 12, installmentAmount: 458.33, paidInstallments: 2,
        paidAmount: 916.66, takenAt: T0, nextDueAt: T0 + 60000,
      },
      { id: 'negativo', tierId: 'medio', principal: -100, totalDue: -50 },
      { id: 'quitado', tierId: 'pequeno', principal: 1000, totalDue: 1060, installments: 8, paidInstallments: 8, paidAmount: 1060 },
      { id: 'ok', tierId: 'grande', principal: 9000, totalDue: 9900 },
    ],
    reserves: [
      { id: 'r1', name: 'Maior que o saldo', goal: 999999, amount: 999999 },
      { id: 'r1', name: 'Duplicada', goal: 100, amount: 100 },
    ],
    investments: [],
    stats: { loansTaken: -3, totalBorrowed: 'x' },
  };
  const clean = sanitizeState(raw, T0 + 60000);
  assert.equal(clean.finance.loans.length, 1);
  assert.equal(totalDebt(clean), 4583.34);
  assert.ok(reservedTotal(clean) <= clean.stats.money);
  assert.equal(clean.finance.events.length, 1);
  assert.equal(clean.finance.stats.loansTaken, 0);
  // Recarregar o saneado é estável (sem duplicar dívida/reserva).
  const again = sanitizeState(JSON.parse(JSON.stringify(clean)), T0 + 120000);
  assert.equal(totalDebt(again), totalDebt(clean));
  assert.equal(reservedTotal(again), reservedTotal(clean));
});

test('simulação de sessão: empréstimo dá fôlego de caixa e custa juros (não é grátis)', () => {
  const without = simulateSession({ maxMinutes: 90, stopAtFloor: false });
  const withLoan = simulateSession({ maxMinutes: 90, stopAtFloor: false, loanTier: 'grande' });
  assert.ok(withLoan.loan.principal > 0);
  assert.ok(withLoan.loan.totalDue > withLoan.loan.principal);
  assert.equal(withLoan.loan.installmentsLate, 0);
  assert.ok(
    withLoan.milestones.segundaLoja.minute <= without.milestones.segundaLoja.minute,
    `2ª loja com empréstimo ${withLoan.milestones.segundaLoja.minute} vs sem ${without.milestones.segundaLoja.minute}`,
  );
  // O custo aparece: dívida restante ou juros pagos reduzem o caixa final
  // em relação a um mundo onde o dinheiro fosse grátis.
  assert.ok(withLoan.loan.debtRemaining > 0 || withLoan.loan.totalInterestPaid > 0);
  assert.ok(withLoan.final.netPerMin > 0 && without.final.netPerMin > 0);
});

test('empréstimo: última parcela inclui multa/mora e encerra sem resíduo', () => {
  const state = fresh(80000);
  const { loan } = takeLoan(state, 'pequeno', T0);
  // Atrasa a primeira parcela, regulariza e paga o resto antecipando.
  state.stats.money = 0;
  syncFinance(state, T0 + 15 * 60000);
  assert.ok(loan.lateCharges > 0);
  state.stats.money = 80000;
  for (let i = 0; i < loan.installments; i++) {
    const result = payNextInstallmentEarly(state, loan.id, T0 + (16 + i) * 60000);
    assert.equal(result.ok, true, result.message);
  }
  assert.equal(state.finance.loans.length, 0, 'sem empréstimo pendurado com resíduo de mora');
  assert.equal(totalDebt(state), 0);
  assert.equal(state.finance.settledLoans.length, 1);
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

