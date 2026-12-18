// Etapa 15 — administração, departamentos e gestão automatizada.
// Desbloqueio progressivo, gestores especializados, equipes/vagas,
// eficiência vs demanda, efeitos com tetos, salários uma vez só no
// livro-caixa/offline, problemas leves, automação com limites,
// migração/saneamento e projeção = resultado real.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeDefById } from '../src/data/catalog.js';
import {
  ADMINISTRATION_CONFIG, DEPARTMENTS, DEPARTMENT_MANAGERS,
  managersForDepartment,
} from '../src/data/administrationConfig.js';
import {
  administrationEffects, administrationReport, administrationReturnSummary,
  buyDepartmentUpgrade, departmentUnlockStatus, fireDepartmentManager,
  fireDepartmentStaff, hireDepartmentManager, hireDepartmentStaff,
  projectAdministrationChange, resolveAdministrationProblem,
  runAdministrationAutomation, sanitizeAdministrationState,
  setDepartmentAutomation, syncAdministration, syncAdministrationUnlocks,
  upgradeDepartmentManager,
} from '../src/systems/administration.js';
import {
  accrueEconomy, computeEconomy, ledgerTotals,
} from '../src/systems/economy.js';
import {
  calculateOfflineEarnings, collectOfflineEarnings, prepareOfflineAbsence,
} from '../src/systems/offline.js';
import { popularityFor, visitorSatisfaction } from '../src/systems/reputation.js';
import { metricValue } from '../src/systems/missions.js';
import { baseRoster } from '../src/systems/staff.js';
import {
  createInitialState as createEmptyInitialState, sanitizeState, SAVE_VERSION,
} from '../src/state/gameState.js';

const approx = (a, b, tol, msg) => assert.ok(
  Math.abs(a - b) <= tol, `${msg ?? ''} ${a} != ${b} (tol ${tol})`,
);
const NOW = 1_800_000_000_000;
const LOTS = [
  'lote-cafe', 'lote-2', 'lote-3', 'lote-4', 'lote-5',
  'lote-oeste-1', 'lote-oeste-2', 'lote-oeste-3',
  'lote-leste-1', 'lote-leste-2', 'lote-leste-3',
  'lote-norte-1', 'lote-norte-2', 'lote-norte-3',
  'lote-noroeste-1', 'lote-noroeste-2', 'lote-noroeste-3',
  'lote-nordeste-1', 'lote-nordeste-2', 'lote-nordeste-3',
];
const TYPES = [
  'cafeteria', 'roupas', 'celulares', 'cosmeticos', 'cinema',
  'restaurante', 'calcados', 'eletronicos', 'perfumaria', 'fliperama',
  'hamburgueria', 'acessorios', 'banco', 'petshop', 'sorveteria',
];

/** Shopping desenvolvido com os departamentos já merecidos ativados. */
function developedState({
  stores = 12, mallLevel = 7, reputation = 75, money = 2_000_000,
  sectors = 5, floors = 2,
} = {}) {
  const state = createInitialState(NOW);
  state.stats.money = money;
  state.stats.mallLevel = mallLevel;
  state.stats.reputation = reputation;
  state.reputation = { ...state.reputation, score: reputation };
  state.expansionsUnlocked = [
    'expansao-oeste', 'expansao-leste', 'expansao-norte',
    'expansao-noroeste', 'expansao-nordeste',
  ].slice(0, sectors);
  state.architecture.floorsUnlocked = floors;
  state.stores = TYPES.slice(0, stores).map((typeId, i) => {
    const def = storeDefById(typeId);
    return {
      id: `${typeId}-teste`, typeId, lotId: LOTS[i], level: 2,
      employees: def.staffBase, staff: baseRoster(def, `${typeId}-teste`),
      specialUpgrades: [], floor: 0, builtAt: null,
    };
  });
  // Como na migração: departamentos merecidos abrem com equipe mínima
  // proporcional ao tamanho atual, incluindo os três básicos.
  sanitizeAdministrationState(state, null, NOW);
  return state;
}

/** Reforça um departamento até eficiência alta (equipe + gestor + melhorias). */
function reinforce(state, departmentId) {
  const dept = state.administration.departments[departmentId];
  dept.activated = true;
  const report = administrationReport(state).byId[departmentId];
  dept.staff = {};
  let remaining = report.vacancy;
  for (const row of [...report.staff].reverse()) {
    const count = Math.min(row.cap, remaining);
    if (count) dept.staff[row.id] = count;
    remaining -= count;
  }
  for (const upgrade of report.upgrades) dept.upgrades[upgrade.id] = 3;
  const manager = managersForDepartment(departmentId)[0];
  dept.managerId = manager.id;
  dept.managerLevel = 5;
  state.administration.managerLevels[manager.id] = 5;
  return administrationReport(state).byId[departmentId];
}

test('catálogo: oito departamentos com função, equipe, melhorias e gestor próprios', () => {
  assert.equal(DEPARTMENTS.length, 8);
  assert.equal(DEPARTMENT_MANAGERS.length, 24);
  assert.deepEqual(DEPARTMENTS.map((d) => d.id), [
    'administracao', 'seguranca', 'limpeza-manutencao', 'atendimento',
    'marketing', 'financeiro', 'recursos-humanos', 'operacoes',
  ]);
  for (const def of DEPARTMENTS) {
    assert.equal(def.roles.length, 3, def.id);
    assert.equal(def.upgrades.length, 3, def.id);
    assert.equal(managersForDepartment(def.id).length, 3, def.id);
    assert.ok(def.functionLabel && def.blurb && def.problem.title, def.id);
    assert.equal(def.indicators.length, 3, def.id);
    for (const role of def.roles) {
      assert.ok(role.hireCost > 0 && role.salaryPerMin > 0 && role.capacity > 0);
    }
    for (const manager of managersForDepartment(def.id)) {
      assert.ok(manager.name && manager.title && manager.specialty && manager.trait);
      assert.ok(manager.appearance.color && manager.appearance.initials);
      assert.ok(manager.attributes.leadership > 0);
    }
  }
});

test('início: administração, segurança e limpeza com equipe mínima honesta', () => {
  const state = createInitialState(NOW);
  const report = administrationReport(state, {
    grossPerMin: computeEconomy(state).totals.grossPerMin,
  });
  assert.equal(report.totals.departmentsUnlocked, 3);
  assert.equal(report.totals.employees, 3);
  assert.equal(report.totals.managers, 0);
  for (const id of ['administracao', 'seguranca', 'limpeza-manutencao']) {
    const dept = report.byId[id];
    assert.equal(dept.activated, true, id);
    assert.equal(dept.headcount, 1, id);
    assert.ok(dept.efficiency >= 58 && dept.efficiency <= 72, `${id} ${dept.efficiency}`);
    assert.ok(dept.totalCostPerMin > 0, id);
  }
  for (const id of ['atendimento', 'marketing', 'financeiro', 'recursos-humanos', 'operacoes']) {
    const dept = report.byId[id];
    assert.equal(dept.activated, false, id);
    assert.equal(dept.totalCostPerMin, 0, `${id} bloqueado não cobra`);
    assert.equal(dept.efficiency, 0, id);
  }
  // Custo inicial transparente e pequeno frente à receita do Café Aurora.
  assert.ok(report.totals.costShareOfGrossPercent < 12,
    `custo inicial ${report.totals.costShareOfGrossPercent}% da receita bruta`);
  assert.ok(computeEconomy(state).totals.netPerMin > 40, 'lucro inicial segue positivo');
});

test('desbloqueio progressivo por nível, reputação, lojas e setores', () => {
  const state = developedState({
    stores: 3, mallLevel: 2, reputation: 30, sectors: 0, floors: 0,
  });
  let report = administrationReport(state);
  assert.equal(report.byId.atendimento.activated, true);
  assert.equal(report.byId.marketing.activated, false);
  assert.equal(departmentUnlockStatus(state, 'marketing').requirementsMet, false);

  state.stats.mallLevel = 3;
  state.reputation.score = 38;
  state.stats.reputation = 38;
  state.stores = developedState({ stores: 5 }).stores;
  const notices = syncAdministrationUnlocks(state, NOW + 1000);
  report = administrationReport(state);
  assert.equal(report.byId.marketing.activated, true);
  assert.ok(report.byId.marketing.headcount >= 1, 'marketing abre com equipe mínima');
  assert.ok(notices.some((n) => n.departmentId === 'marketing'));

  const large = developedState();
  report = administrationReport(large);
  assert.equal(report.totals.departmentsUnlocked, 8);
  for (const dept of report.departments) {
    assert.ok(dept.headcount >= 1, `${dept.id} equipe mínima`);
    assert.ok(dept.efficiency > 45, `${dept.id} eficiência ${dept.efficiency}`);
  }
  // Departamento ativado não relocka se a reputação cair depois.
  large.reputation.score = 10;
  large.stats.reputation = 10;
  assert.equal(administrationReport(large).totals.departmentsUnlocked, 8);
});

test('gestor: contratar, evoluir, substituir e demitir preservando o nível', () => {
  const state = createInitialState(NOW);
  state.stats.money = 200_000;
  const moneyBefore = state.stats.money;
  const hired = hireDepartmentManager(state, 'helena-vasques', NOW);
  assert.equal(hired.ok, true);
  assert.ok(hired.efficiencyAfter > hired.efficiencyBefore);
  approx(state.stats.money, moneyBefore - hired.cost, 0.01);
  approx(state.economy.totalAdministration, hired.cost, 0.01);
  let dept = administrationReport(state).byId.administracao;
  assert.equal(dept.manager.name, 'Helena Vasques');
  assert.ok(dept.managerSalaryPerMin > 0);
  // Mesmo gestor não duplica; gestor de departamento bloqueado não entra.
  assert.equal(hireDepartmentManager(state, 'helena-vasques', NOW).ok, false);
  assert.equal(hireDepartmentManager(state, 'gustavo-leal', NOW).ok, false);

  const upgraded = upgradeDepartmentManager(state, 'administracao', NOW);
  assert.equal(upgraded.ok, true);
  assert.equal(upgraded.level, hired.level + 1);
  dept = administrationReport(state).byId.administracao;
  assert.ok(dept.manager.bonusPercent > 0);
  assert.ok(dept.manager.upgradeCost > upgraded.cost, 'custo de evolução progressivo');

  const replaced = hireDepartmentManager(state, 'ricardo-menezes', NOW);
  assert.equal(replaced.ok, true);
  assert.equal(replaced.replaced.name, 'Helena Vasques');
  assert.equal(state.administration.managerLevels['helena-vasques'], upgraded.level);
  const fired = fireDepartmentManager(state, 'administracao', NOW);
  assert.equal(fired.ok, true);
  assert.equal(administrationReport(state).byId.administracao.manager, null);
  // Helena volta no nível preservado.
  const rehired = hireDepartmentManager(state, 'helena-vasques', NOW);
  assert.equal(rehired.level, upgraded.level);
});

test('equipes: contratar/demitir dentro de vagas e limites de cargo', () => {
  const state = createInitialState(NOW);
  state.stats.money = 200_000;
  const role = administrationReport(state).byId.seguranca.staff[0];
  const before = administrationReport(state).byId.seguranca;
  const hired = hireDepartmentStaff(state, 'seguranca', role.id, NOW);
  assert.equal(hired.ok, true);
  assert.ok(hired.efficiencyAfter > hired.efficiencyBefore);
  let dept = administrationReport(state).byId.seguranca;
  assert.equal(dept.headcount, before.headcount + 1);
  assert.ok(dept.salariesPerMin > before.salariesPerMin);

  // Enche as vagas: a próxima contratação é recusada sem cobrar.
  while (administrationReport(state).byId.seguranca.headcount
    < administrationReport(state).byId.seguranca.vacancy) {
    const result = hireDepartmentStaff(state, 'seguranca', role.id, NOW);
    assert.equal(result.ok, true);
  }
  const moneyFull = state.stats.money;
  const refused = hireDepartmentStaff(state, 'seguranca', role.id, NOW);
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, 'sem-vaga');
  assert.equal(state.stats.money, moneyFull);

  const fired = fireDepartmentStaff(state, 'seguranca', role.id, NOW);
  assert.equal(fired.ok, true);
  dept = administrationReport(state).byId.seguranca;
  assert.equal(dept.headcount, dept.vacancy - 1);
  // Departamento bloqueado e cargo inexistente não contratam.
  assert.equal(hireDepartmentStaff(state, 'marketing', 'assistente-marketing', NOW).ok, false);
  assert.equal(hireDepartmentStaff(state, 'seguranca', 'inexistente', NOW).ok, false);
});

test('melhorias por departamento: custo progressivo, capacidade e vagas reais', () => {
  const state = createInitialState(NOW);
  state.stats.money = 500_000;
  const before = administrationReport(state).byId['limpeza-manutencao'];
  const upgrade = before.upgrades[0];
  const first = buyDepartmentUpgrade(state, 'limpeza-manutencao', upgrade.id, NOW);
  assert.equal(first.ok, true);
  let dept = administrationReport(state).byId['limpeza-manutencao'];
  assert.ok(dept.capacity > before.capacity);
  assert.ok(dept.vacancy > before.vacancy);
  assert.ok(dept.efficiency >= before.efficiency);
  const second = buyDepartmentUpgrade(state, 'limpeza-manutencao', upgrade.id, NOW);
  assert.ok(second.cost > first.cost, 'custo progressivo');
  buyDepartmentUpgrade(state, 'limpeza-manutencao', upgrade.id, NOW);
  dept = administrationReport(state).byId['limpeza-manutencao'];
  assert.equal(dept.upgrades[0].level, 3);
  assert.equal(dept.upgrades[0].nextCost, null);
  assert.equal(buyDepartmentUpgrade(state, 'limpeza-manutencao', upgrade.id, NOW).ok, false);
});

test('demanda cresce com o shopping: equipe inicial fica apertada depois', () => {
  const small = administrationReport(createInitialState(NOW));
  const largeState = developedState();
  // Mesma equipe mínima inicial nos três básicos, shopping muito maior.
  for (const id of ['administracao', 'seguranca', 'limpeza-manutencao']) {
    const def = DEPARTMENTS.find((d) => d.id === id);
    largeState.administration.departments[id].staff = { [def.roles[0].id]: 1 };
    largeState.administration.departments[id].managerId = null;
    largeState.administration.departments[id].upgrades = {};
  }
  const large = administrationReport(largeState);
  for (const id of ['administracao', 'seguranca', 'limpeza-manutencao']) {
    assert.ok(large.byId[id].demand > small.byId[id].demand * 2,
      `${id} demanda ${small.byId[id].demand} -> ${large.byId[id].demand}`);
    assert.ok(large.byId[id].efficiency < small.byId[id].efficiency - 15,
      `${id} eficiência cai sem reforço`);
    assert.ok(large.byId[id].vacancy > small.byId[id].vacancy, `${id} vagas crescem`);
  }
});

test('efeitos reais com tetos: satisfação, marketing, financeiro, RH e operações', () => {
  const state = developedState();
  for (const def of DEPARTMENTS) reinforce(state, def.id);
  const effects = administrationEffects(state);
  const caps = ADMINISTRATION_CONFIG.effects;
  assert.ok(effects.satisfactionBonus <= caps.totalSatisfactionCap);
  assert.ok(effects.satisfactionBonus > 4, 'departamentos fortes ajudam a satisfação');
  assert.ok(effects.marketingPopularity <= caps.marketingPopularityCap);
  assert.ok(effects.marketingPopularity > 3);
  assert.ok(effects.operationsSalesFactor <= 1 + caps.operationsSalesCap + 0.001);
  assert.ok(effects.operationsSalesFactor > 1.02);
  assert.ok(effects.maintenanceExpenseFactor >= caps.combinedExpenseFactorMin);
  assert.ok(effects.maintenanceExpenseFactor < 1);
  assert.ok(effects.hrHireDiscount <= caps.hrHireDiscountCap + 0.001);
  assert.ok(effects.hrHireDiscount > 0.05);
  assert.ok(effects.coordinationPoints <= caps.coordinationEfficiencyCap + 0.001);
  assert.ok(effects.offlineEfficiencyBonus <= caps.offlineEfficiencyCap + 0.001);

  // Marketing forte aumenta popularidade/potencial sem explodir o fluxo.
  const weak = developedState();
  weak.administration.departments.marketing.staff = {};
  weak.administration.departments.marketing.managerId = null;
  const strongPopularity = popularityFor(state).score;
  const weakPopularity = popularityFor(weak).score;
  assert.ok(strongPopularity > weakPopularity);
  assert.ok(strongPopularity - weakPopularity <= 14,
    'diferença de popularidade contida pelos tetos');

  // Satisfação do visitante enxerga o componente administrativo.
  const satisfaction = visitorSatisfaction(state, computeEconomy(state));
  assert.ok(satisfaction.components.some((c) => c.id === 'administration'));
  assert.ok(satisfaction.administrationBonus > 0);
});

test('salários e operação entram uma vez só na economia e no livro-caixa', () => {
  const state = developedState();
  hireDepartmentManager(state, 'helena-vasques', NOW);
  const econ = computeEconomy(state);
  const admin = administrationReport(state);
  approx(econ.totals.departmentSalariesPerMin, admin.totals.salariesPerMin, 0.01);
  approx(econ.totals.departmentOperatingPerMin, admin.totals.operatingPerMin, 0.01);
  approx(econ.totals.salariesPerMin,
    econ.totals.storeSalariesPerMin + econ.totals.departmentSalariesPerMin, 0.01);
  approx(econ.totals.employees,
    econ.totals.storeEmployees + econ.totals.departmentEmployees, 0.01);
  approx(econ.totals.netPerMin,
    econ.totals.storesNetPerMin + econ.totals.parkingPerMin
      - econ.totals.administrationPerMin, 0.01);

  state.economy.lastAccrualAt = NOW;
  const ledgerBefore = ledgerTotals(state.economy);
  const result = accrueEconomy(state, NOW + 10 * 60000);
  const ledgerAfter = ledgerTotals(state.economy);
  assert.ok(result.administration > 0);
  approx(ledgerAfter.totalDepartmentSalaries - ledgerBefore.totalDepartmentSalaries,
    econ.totals.departmentSalariesPerMin * 10, 1);
  approx(ledgerAfter.totalDepartmentOperations - ledgerBefore.totalDepartmentOperations,
    econ.totals.departmentOperatingPerMin * 10, 1);
  // Subconjuntos: já estão dentro de salários/operacional, sem dupla cobrança.
  assert.ok(ledgerAfter.totalSalaries - ledgerBefore.totalSalaries
    >= ledgerAfter.totalDepartmentSalaries - ledgerBefore.totalDepartmentSalaries);
  // Idempotente no mesmo instante.
  const again = accrueEconomy(state, NOW + 10 * 60000);
  assert.equal(again.elapsedMs, 0);
});

test('offline inclui departamentos uma vez e automação não age fechada', () => {
  const state = developedState();
  state.stats.money = 500_000;
  setDepartmentAutomation(state, 'seguranca', {
    enabled: true, targetEfficiency: 95, budget: 20000, maxHires: 5,
  }, NOW);
  const headcountBefore = administrationReport(state).totals.employees;
  const calc = calculateOfflineEarnings(state, NOW, NOW + 2 * 3600000);
  assert.ok(calc.departmentSalaries > 0);
  assert.ok(calc.departmentOperations > 0);
  assert.ok(calc.salaries >= calc.departmentSalaries);
  assert.ok(calc.operational >= calc.departmentOperations);

  const summary = administrationReturnSummary(state, NOW + 2 * 3600000);
  assert.match(summary.message, /não contratou com o jogo fechado/);
  assert.equal(administrationReport(state).totals.employees, headcountBefore);

  const prepared = prepareOfflineAbsence(state, NOW, NOW + 2 * 3600000, 'teste');
  assert.equal(prepared.showPanel, true);
  const ledgerBefore = ledgerTotals(state.economy);
  const collected = collectOfflineEarnings(state, NOW + 2 * 3600000);
  assert.equal(collected.ok, true);
  const ledgerAfter = ledgerTotals(state.economy);
  approx(ledgerAfter.totalDepartmentSalaries - ledgerBefore.totalDepartmentSalaries,
    collected.collected.departmentSalaries, 0.01);
  approx(ledgerAfter.totalDepartmentOperations - ledgerBefore.totalDepartmentOperations,
    collected.collected.departmentOperations, 0.01);
});

test('problemas leves: surgem com eficiência baixa sustentada e resolvem', () => {
  const state = developedState();
  // Esvazia segurança/limpeza/atendimento: eficiência despenca.
  for (const id of ['seguranca', 'limpeza-manutencao', 'atendimento']) {
    state.administration.departments[id].staff = {};
    state.administration.departments[id].managerId = null;
  }
  let result = syncAdministration(state, NOW, { forceAutomation: false });
  assert.equal(result.report.problems.length, 0, 'sem problema instantâneo');
  result = syncAdministration(state, NOW + 100_000);
  assert.equal(result.report.problems.length, 1, 'no máximo um novo por sync');
  const problem = result.report.problems[0];
  assert.ok(problem.title && problem.cause && problem.solution);
  assert.ok(problem.resolveCost > 0);
  result = syncAdministration(state, NOW + 200_000);
  assert.ok(result.report.problems.length <= ADMINISTRATION_CONFIG.maxProblems);

  const moneyBefore = state.stats.money;
  const resolved = resolveAdministrationProblem(state, problem.id, NOW + 210_000);
  assert.equal(resolved.ok, true);
  approx(state.stats.money, moneyBefore - resolved.cost, 0.01);
  assert.ok(!administrationReport(state).problems.some((p) => p.id === problem.id));
  // Resfriamento: o mesmo departamento não gera outro problema na hora.
  const deptState = state.administration.departments[problem.departmentId];
  assert.ok(deptState.problemCooldownUntil > NOW + 210_000);
});

test('problema se resolve sozinho quando a equipe recupera a eficiência', () => {
  const state = developedState();
  state.administration.departments.seguranca.staff = {};
  syncAdministration(state, NOW);
  let result = syncAdministration(state, NOW + 100_000);
  const problem = result.report.problems.find((p) => p.departmentId === 'seguranca');
  assert.ok(problem, 'problema de segurança apareceu');
  reinforce(state, 'seguranca');
  result = syncAdministration(state, NOW + 120_000);
  assert.ok(!result.report.problems.some((p) => p.departmentId === 'seguranca'));
  assert.ok(result.notices.some((n) => n.type === 'problem-auto-resolved'));
  assert.ok(state.administration.stats.problemsAutoResolved >= 1);
});

test('automação respeita meta, orçamento, vagas e nunca contrata gestor', () => {
  const state = developedState();
  state.stats.money = 500_000;
  // Segurança apertada, sem gestor: automação só contrata equipe comum.
  state.administration.departments.seguranca.staff = { seguranca: 1 };
  state.administration.departments.seguranca.managerId = null;
  const set = setDepartmentAutomation(state, 'seguranca', {
    enabled: true, targetEfficiency: 90, budget: 1200, maxHires: 5,
  }, NOW);
  assert.equal(set.ok, true);
  const moneyBefore = state.stats.money;
  const result = runAdministrationAutomation(state, NOW + 61_000, { force: true });
  assert.equal(result.ok, true);
  assert.ok(result.hires.length >= 1);
  assert.ok(result.spent <= 1200, `gastou ${result.spent} dentro do orçamento`);
  approx(state.stats.money, moneyBefore - result.spent, 0.01);
  assert.equal(administrationReport(state).byId.seguranca.manager, null,
    'automação não contrata gestor');
  assert.ok(state.administration.stats.automationHires >= 1);

  // Desligada não age; orçamento zero não gasta.
  setDepartmentAutomation(state, 'seguranca', { enabled: false }, NOW);
  const headcount = administrationReport(state).byId.seguranca.headcount;
  const off = runAdministrationAutomation(state, NOW + 180_000, { force: true });
  assert.equal(off.hires.length, 0);
  assert.equal(administrationReport(state).byId.seguranca.headcount, headcount);
  setDepartmentAutomation(state, 'seguranca', {
    enabled: true, targetEfficiency: 95, budget: 0, maxHires: 5,
  }, NOW);
  const zero = runAdministrationAutomation(state, NOW + 240_000, { force: true });
  assert.equal(zero.spent, 0);
  assert.equal(zero.hires.length, 0);
});

test('automação bloqueada no shopping pequeno e manutenção preventiva', () => {
  const small = createInitialState(NOW);
  small.stats.money = 100_000;
  const blocked = setDepartmentAutomation(small, 'seguranca', { enabled: true }, NOW);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'automacao-bloqueada');

  const state = developedState();
  state.stats.money = 500_000;
  state.administration.departments['limpeza-manutencao'].staff = {};
  syncAdministration(state, NOW);
  const withProblem = syncAdministration(state, NOW + 100_000);
  assert.ok(withProblem.report.byId['limpeza-manutencao'].problem);
  setDepartmentAutomation(state, 'limpeza-manutencao', {
    enabled: true, targetEfficiency: 60, budget: 20000, maxHires: 0,
  }, NOW + 100_000);
  const result = runAdministrationAutomation(state, NOW + 161_000, { force: true });
  assert.equal(result.resolvedProblems.length, 1, 'manutenção preventiva resolveu');
  assert.equal(administrationReport(state).byId['limpeza-manutencao'].problem, null);
});

test('projeção administrativa = resultado real da contratação', () => {
  const state = createInitialState(NOW);
  state.stats.money = 200_000;
  const role = administrationReport(state).byId.seguranca.staff[0];
  const projection = projectAdministrationChange(state, (cloned) => {
    const dept = cloned.administration.departments.seguranca;
    dept.staff[role.id] = (dept.staff[role.id] ?? 0) + 1;
  });
  const projectedEfficiency = projection.after.byId.seguranca.efficiency;
  const projectedCost = projection.costDeltaPerMin;
  const hired = hireDepartmentStaff(state, 'seguranca', role.id, NOW);
  assert.equal(hired.ok, true);
  approx(hired.efficiencyAfter, projectedEfficiency, 0.01);
  approx(
    administrationReport(state).totals.totalCostPerMin
      - projection.before.totals.totalCostPerMin,
    projectedCost, 0.01,
  );
});

test('migração v13: departamentos merecidos com equipe mínima, sem custo retroativo', () => {
  const developed = developedState();
  const raw = JSON.parse(JSON.stringify(developed));
  raw.version = 13;
  delete raw.administration;
  raw.economy.totalDepartmentSalaries = undefined;
  raw.economy.totalDepartmentOperations = undefined;
  raw.economy.totalAdministration = undefined;
  const moneyBefore = raw.stats.money;
  const migrated = sanitizeState(raw, NOW);
  assert.equal(migrated.version, SAVE_VERSION);
  assert.equal(SAVE_VERSION, 23);
  assert.equal(migrated.stats.money, moneyBefore, 'sem cobrança retroativa');
  const report = administrationReport(migrated);
  assert.equal(report.totals.departmentsUnlocked, 8);
  assert.ok(report.totals.employees >= 8);
  assert.equal(migrated.economy.totalAdministration, 0);
  // Equipes/gerentes de loja do Prompt 05 intactos.
  assert.equal(migrated.stores.length, developed.stores.length);
  assert.ok(migrated.stores.every((s) => Array.isArray(s.staff)));
});

test('saneamento: gestor duplicado, equipe absurda e automação adulterada', () => {
  const state = developedState();
  const raw = JSON.parse(JSON.stringify(state.administration));
  raw.departments.administracao.managerId = 'helena-vasques';
  raw.departments.administracao.managerLevel = 99;
  raw.departments.seguranca.managerId = 'helena-vasques'; // departamento errado
  raw.departments.seguranca.staff = { seguranca: 999, supervisor: 999, coordenador: 999 };
  raw.departments.marketing.upgrades = { 'identidade-visual': 99 };
  raw.departments.marketing.automation = {
    enabled: true, targetEfficiency: 999, budget: 999999999, maxHires: 999,
  };
  raw.problems = Array.from({ length: 8 }, (_, i) => ({
    id: `p${i}`, departmentId: 'seguranca', severity: 99, resolveCost: 1,
  }));
  raw.stats = { departmentHires: -5, automationSpent: 'lixo' };
  sanitizeAdministrationState(state, raw, NOW);
  const report = administrationReport(state);
  assert.equal(report.byId.administracao.manager.id, 'helena-vasques');
  assert.equal(report.byId.administracao.manager.level, 5);
  assert.equal(report.byId.seguranca.manager, null);
  assert.ok(report.byId.seguranca.headcount <= report.byId.seguranca.vacancy + 3);
  assert.ok(report.byId.marketing.upgrades.every((u) => u.level <= 3));
  const automation = report.byId.marketing.automation;
  assert.ok(automation.targetEfficiency <= 95);
  assert.ok(automation.budget <= ADMINISTRATION_CONFIG.automationMaxBudget);
  assert.ok(automation.maxHires <= ADMINISTRATION_CONFIG.automationMaxHiresPerCycle);
  assert.ok(report.problems.length <= ADMINISTRATION_CONFIG.maxProblems);
  assert.ok(report.problems.every((p) => p.severity <= 3 && p.resolveCost > 1));
  assert.ok(report.stats.departmentHires >= 0);
});

test('missões e conquistas enxergam a administração; marketing com central real', () => {
  const state = developedState();
  state.stats.money = 500_000;
  hireDepartmentManager(state, 'gustavo-leal', NOW);
  hireDepartmentStaff(state, 'marketing',
    administrationReport(state).byId.marketing.staff[0].id, NOW);
  const econ = computeEconomy(state);
  assert.equal(metricValue(state, 'departmentsUnlocked', econ), 8);
  assert.ok(metricValue(state, 'departmentManagers', econ) >= 1);
  assert.ok(metricValue(state, 'departmentEmployees', econ) >= 8);
  assert.ok(metricValue(state, 'adminEfficiency', econ) > 0);
  assert.ok(metricValue(state, 'departmentHires', econ) >= 1);
  assert.ok(metricValue(state, 'departmentManagersHired', econ) >= 1);
  // Etapa 16: o departamento alimenta a Central de Marketing de verdade.
  assert.ok(state.marketing && Array.isArray(state.marketing.activeCampaigns));
  const marketing = administrationReport(state).byId.marketing;
  assert.ok(marketing.manager && marketing.headcount >= 1);
  assert.match(marketing.effectText, /Central de Marketing/);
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

