import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeDefById } from '../src/data/catalog.js';
import { MANAGER_CANDIDATES, STAFF_ROLES } from '../src/data/staffConfig.js';
import { buildStore } from '../src/systems/construction.js';
import { computeEconomy, projectStaffChange } from '../src/systems/economy.js';
import {
  candidatePool, effectScale, employeeSalary, fireEmployee, hireCandidate,
  isRoleUnlocked, maxStaffFor, salaryScale, staffEffects, storeStaffSummary,
  upgradeCostFor, upgradeEmployee, validateHire,
} from '../src/systems/staff.js';
import { createInitialState as createEmptyInitialState, sanitizeState } from '../src/state/gameState.js';

const approx = (actual, expected, tolerance = 0.01) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≈ ${expected}`);

const candidate = (state, role, level = 1) =>
  candidatePool(state).find((c) => c.role === role && c.level === level);
const managerCandidate = (state, managerId) =>
  candidatePool(state).find((c) => c.managerId === managerId);
const cafeNet = (state) => computeEconomy(state).stores
  .find((s) => s.storeId === 'cafe-aurora').netPerMin;

/** Estado com Café + sorveteria + hamburgueria (supervisor e gerente liberados). */
function stateWithThreeStores() {
  const state = createInitialState(0);
  buildStore(state, 'sorveteria', 'lote-2');
  buildStore(state, 'hamburgueria', 'lote-3');
  return state;
}

test('equipe base vira quadro individual com composição sensata e Café na mesma faixa', () => {
  const state = createInitialState(0);
  const cafe = state.stores[0];
  assert.deepEqual(cafe.staff.map((e) => e.role), ['atendente', 'atendente', 'caixa']);
  assert.ok(cafe.staff.every((e) => e.id && e.name && e.level === 1));
  const report = computeEconomy(state).stores[0];
  assert.ok(report.netPerMin >= 45 && report.netPerMin <= 70,
    `Café lucra R$ ${report.netPerMin.toFixed(2)}/min, na faixa dos ~53 anteriores`);
  assert.ok(report.salariesPerMin >= 10 && report.salariesPerMin <= 16,
    'salários próximos dos R$ 13,50/min anteriores');
  // Loja nova também abre com quadro individual.
  const built = buildStore(state, 'restaurante', 'lote-2');
  assert.equal(built.store.staff.length, 6);
  assert.equal(built.store.employees, 6);
});

test('cinco funções com efeitos distintos e reais na economia', () => {
  assert.deepEqual(STAFF_ROLES.map((r) => r.id),
    ['atendente', 'vendedor', 'caixa', 'supervisor', 'gerente']);
  const def = storeDefById('cafeteria');
  const base = createInitialState(0).stores[0].staff;
  const baseFx = staffEffects(base, def);
  const withRole = (role, extra = {}) => staffEffects(
    [...base, { id: 'x', name: 'Teste', role, level: 1, managerId: null, specialty: null, ...extra }],
    def,
  );
  // Atendente: velocidade (peso de atendimento) sobe mais que as outras.
  assert.ok(withRole('atendente').serviceWeight > withRole('vendedor').serviceWeight);
  assert.ok(withRole('atendente').serviceWeight > baseFx.serviceWeight);
  // Vendedor: só ele mexe no ticket entre as funções comuns.
  assert.ok(withRole('vendedor').ticketBonus > 0);
  assert.equal(withRole('atendente').ticketBonus, 0);
  assert.equal(withRole('caixa').ticketBonus, 0);
  // Caixa: capacidade sobe.
  assert.ok(withRole('caixa').capacityBonus > baseFx.capacityBonus);
  // Supervisor: produtividade da equipe.
  assert.ok(withRole('supervisor').teamBonus > 0);
  assert.equal(withRole('atendente').teamBonus, 0);
  // Gerente: vendas + capacidade + atendimento + especialidade.
  const managerFx = withRole('gerente', { managerId: 'marina-duarte', specialty: 'vendas' });
  assert.ok(managerFx.salesBonus > 0 && managerFx.capacityBonus > baseFx.capacityBonus);
  assert.ok(managerFx.serviceBonus > 0 && managerFx.ticketBonus > 0);
  assert.equal(managerFx.hasManager, true);
  // Na economia de verdade: cada contratação muda o lucro (nada decorativo).
  const state = stateWithThreeStores();
  const before = cafeNet(state);
  for (const role of ['atendente', 'vendedor', 'caixa', 'supervisor']) {
    const cand = candidate(state, role);
    const projection = projectStaffChange(state, 'cafe-aurora', (cloned) => {
      cloned.stores[0].staff.push({
        id: 'proj', name: cand.name, role, level: 1, managerId: null, specialty: null,
      });
    });
    assert.ok(Math.abs(projection.storeNetDeltaPerMin) > 0.5, `${role} muda o lucro`);
  }
  assert.ok(before > 0);
});

test('desbloqueios: supervisor com 2 lojas, gerente com 3, resto desde o início', () => {
  const state = createInitialState(0);
  const role = (id) => STAFF_ROLES.find((r) => r.id === id);
  assert.equal(isRoleUnlocked(role('atendente'), state), true);
  assert.equal(isRoleUnlocked(role('vendedor'), state), true);
  assert.equal(isRoleUnlocked(role('caixa'), state), true);
  assert.equal(isRoleUnlocked(role('supervisor'), state), false);
  assert.equal(isRoleUnlocked(role('gerente'), state), false);
  const lockedSupervisor = validateHire(state, 'cafe-aurora', candidate(state, 'supervisor').candidateId);
  assert.equal(lockedSupervisor.ok, false);
  assert.equal(lockedSupervisor.reason, 'bloqueado');
  assert.match(lockedSupervisor.message, /2 lojas/);
  buildStore(state, 'sorveteria', 'lote-2');
  assert.equal(isRoleUnlocked(role('supervisor'), state), true);
  assert.equal(isRoleUnlocked(role('gerente'), state), false);
  buildStore(state, 'hamburgueria', 'lote-3');
  assert.equal(isRoleUnlocked(role('gerente'), state), true);
});

test('contratar deduz, ocupa vaga, entra no livro-caixa e a projeção bate com o real', () => {
  const state = createInitialState(0);
  const cand = candidate(state, 'vendedor');
  const beforeNet = cafeNet(state);
  const projection = projectStaffChange(state, 'cafe-aurora', (cloned) => {
    cloned.stores[0].staff.push({
      id: 'proj', name: cand.name, role: cand.role, level: cand.level,
      managerId: null, specialty: null,
    });
  });
  assert.ok(projection.storeNetDeltaPerMin > 5, 'vendedor compensa no Café');
  const moneyBefore = state.stats.money;
  const result = hireCandidate(state, 'cafe-aurora', cand.candidateId, 5000);
  assert.equal(result.ok, true);
  assert.equal(state.stats.money, moneyBefore - cand.hireCost);
  assert.equal(state.economy.totalStaffing, cand.hireCost);
  assert.equal(state.stores[0].staff.length, 4);
  assert.equal(state.stores[0].employees, 4);
  approx(cafeNet(state) - beforeNet, projection.storeNetDeltaPerMin, 0.001);
  // Payback razoável para a primeira contratação típica.
  const payback = cand.hireCost / projection.storeNetDeltaPerMin;
  assert.ok(payback >= 10 && payback <= 90, `payback ${payback.toFixed(0)} min`);
});

test('vagas e limites por função bloqueiam sem cobrar', () => {
  const state = stateWithThreeStores();
  state.stats.money = 100000;
  // Supervisor: no máximo 1 por loja.
  assert.equal(hireCandidate(state, 'cafe-aurora', candidate(state, 'supervisor').candidateId).ok, true);
  const secondSupervisor = hireCandidate(state, 'cafe-aurora', candidate(state, 'supervisor').candidateId);
  assert.equal(secondSupervisor.ok, false);
  assert.equal(secondSupervisor.reason, 'limite-funcao');
  // Gerente: no máximo 1 por loja.
  assert.equal(hireCandidate(state, 'cafe-aurora', managerCandidate(state, 'marina-duarte').candidateId).ok, true);
  const secondManager = hireCandidate(state, 'cafe-aurora', managerCandidate(state, 'rafael-costa').candidateId);
  assert.equal(secondManager.ok, false);
  assert.equal(secondManager.reason, 'limite-funcao');
  // Quadro cheio: Café (porte médio, Etapa 18) tem 7 vagas (3 base + 3 + 1 do porte).
  assert.equal(maxStaffFor(storeDefById('cafeteria'), 1), 7);
  assert.equal(state.stores[0].staff.length, 5);
  assert.equal(hireCandidate(state, 'cafe-aurora', candidate(state, 'vendedor').candidateId).ok, true);
  assert.equal(hireCandidate(state, 'cafe-aurora', candidate(state, 'atendente').candidateId).ok, true);
  assert.equal(state.stores[0].staff.length, 7);
  const moneyBefore = state.stats.money;
  const overflow = hireCandidate(state, 'cafe-aurora', candidate(state, 'atendente').candidateId);
  assert.equal(overflow.ok, false);
  assert.equal(overflow.reason, 'sem-vaga');
  assert.equal(state.stats.money, moneyBefore, 'tentativa inválida não cobra');
});

test('sem saldo bloqueia contratação e evolução sem cobrar', () => {
  const state = createInitialState(0);
  state.stats.money = 100;
  const hire = hireCandidate(state, 'cafe-aurora', candidate(state, 'vendedor').candidateId);
  assert.equal(hire.ok, false);
  assert.equal(hire.reason, 'sem-saldo');
  assert.equal(state.stats.money, 100);
  state.stats.money = 50;
  const upgrade = upgradeEmployee(state, 'cafe-aurora', state.stores[0].staff[0].id);
  assert.equal(upgrade.ok, false);
  assert.equal(upgrade.reason, 'sem-saldo');
  assert.equal(state.stores[0].staff[0].level, 1);
  assert.ok(state.stats.money >= 0, 'saldo nunca negativo');
});

test('demitir libera vaga, corta salário e gerente volta ao mercado no nível dele', () => {
  const state = stateWithThreeStores();
  state.stats.money = 100000;
  const hired = hireCandidate(state, 'cafe-aurora', managerCandidate(state, 'diego-almeida').candidateId);
  assert.equal(hired.ok, true);
  assert.equal(managerCandidate(state, 'diego-almeida'), undefined, 'gerente contratado sai do mercado');
  upgradeEmployee(state, 'cafe-aurora', hired.employee.id);
  const salariesWith = computeEconomy(state).totals.salariesPerMin;
  const fired = fireEmployee(state, 'cafe-aurora', hired.employee.id);
  assert.equal(fired.ok, true);
  assert.ok(computeEconomy(state).totals.salariesPerMin < salariesWith, 'salário cortado');
  const back = managerCandidate(state, 'diego-almeida');
  assert.ok(back, 'gerente demitido volta aos candidatos');
  assert.equal(back.level, 4, 'nível preservado ao voltar');
  // Demitir quem não existe não quebra nada.
  assert.equal(fireEmployee(state, 'cafe-aurora', 'nao-existe').ok, false);
});

test('evolução: custo progressivo, atributo sobe mais que salário, marcos e teto', () => {
  assert.ok(effectScale(2) > 1 && effectScale(3) > effectScale(2));
  assert.ok(effectScale(5) > 2, 'nível 5 mais que dobra o atributo');
  assert.ok(salaryScale(5) < effectScale(5), 'salário cresce menos que o atributo');
  const state = createInitialState(0);
  state.stats.money = 100000;
  const employee = state.stores[0].staff[2]; // caixa
  const costs = [];
  const beforeNet = cafeNet(state);
  for (let level = 1; level < 5; level++) {
    costs.push(upgradeCostFor(employee));
    assert.equal(upgradeEmployee(state, 'cafe-aurora', employee.id).ok, true);
  }
  assert.equal(employee.level, 5);
  assert.ok(costs.every((c, i) => i === 0 || c > costs[i - 1]), 'custo progressivo');
  assert.ok(cafeNet(state) > beforeNet, 'evoluir aumenta o lucro de verdade');
  assert.equal(upgradeCostFor(employee), null);
  assert.equal(upgradeEmployee(state, 'cafe-aurora', employee.id).reason, 'nivel-maximo');
  assert.ok(state.economy.totalStaffing > 0, 'treinamentos no livro-caixa');
});

test('gerentes nomeados com especialidades distintas e bônus reais', () => {
  assert.equal(MANAGER_CANDIDATES.length, 4);
  assert.deepEqual(
    MANAGER_CANDIDATES.map((m) => m.specialty).sort(),
    ['atendimento', 'capacidade', 'equipe', 'vendas'],
  );
  for (const manager of MANAGER_CANDIDATES) {
    assert.ok(manager.name && manager.trait && manager.appearance.color, manager.id);
    assert.ok(manager.hireCost > 0 && manager.level >= 2, manager.id);
  }
  // Cada gerente muda o lucro do Café de um jeito próprio (valores distintos).
  const state = stateWithThreeStores();
  const deltas = MANAGER_CANDIDATES.map((manager) => {
    const cand = managerCandidate(state, manager.id);
    return projectStaffChange(state, 'cafe-aurora', (cloned) => {
      cloned.stores[0].staff.push({
        id: 'proj', name: cand.name, role: 'gerente', level: cand.level,
        managerId: cand.managerId, specialty: cand.specialty,
      });
    }).storeNetDeltaPerMin;
  });
  assert.ok(deltas.every((d) => d > 10), `gerentes compensam: ${deltas.map((d) => d.toFixed(1))}`);
  assert.equal(new Set(deltas.map((d) => d.toFixed(1))).size, 4, 'efeitos não são clones');
});

test('equipe completa automatiza a loja com bônus real e visível no resumo', () => {
  const state = stateWithThreeStores();
  state.stats.money = 100000;
  let summary = storeStaffSummary(state, state.stores[0]);
  assert.equal(summary.automationComplete, false);
  hireCandidate(state, 'cafe-aurora', candidate(state, 'vendedor').candidateId);
  hireCandidate(state, 'cafe-aurora', candidate(state, 'supervisor').candidateId);
  summary = storeStaffSummary(state, state.stores[0]);
  assert.equal(summary.automationComplete, false, 'ainda falta o gerente');
  const netBeforeManager = cafeNet(state);
  hireCandidate(state, 'cafe-aurora', managerCandidate(state, 'marina-duarte').candidateId);
  summary = storeStaffSummary(state, state.stores[0]);
  assert.equal(summary.automationComplete, true);
  assert.equal(summary.automationSalesBonus, 0.10);
  const report = computeEconomy(state).stores[0];
  assert.equal(report.automationComplete, true);
  assert.ok(report.netPerMin > netBeforeManager + 20, 'automação + gerente rendem de verdade');
});

test('salários individuais somam no painel financeiro', () => {
  const state = stateWithThreeStores();
  state.stats.money = 100000;
  hireCandidate(state, 'cafe-aurora', candidate(state, 'vendedor', 2).candidateId);
  hireCandidate(state, 'sorveteria-lote-2', candidate(state, 'supervisor').candidateId);
  const report = computeEconomy(state);
  let manual = 0;
  for (const store of state.stores) {
    const def = storeDefById(store.typeId);
    for (const employee of store.staff) manual += employeeSalary(employee, def);
  }
  approx(report.totals.storeSalariesPerMin, manual, 0.001);
  const sumStores = report.stores.reduce((a, s) => a + s.salariesPerMin, 0);
  approx(sumStores, report.totals.storeSalariesPerMin, 0.001);
  // Etapa 15: total geral soma lojas + departamentos, sem duplicar.
  approx(report.totals.salariesPerMin,
    report.totals.storeSalariesPerMin + report.totals.departmentSalariesPerMin, 0.001);
  assert.equal(report.totals.storeEmployees, state.stores.reduce((a, s) => a + s.staff.length, 0));
  assert.equal(report.totals.employees,
    report.totals.storeEmployees + report.totals.departmentEmployees);
});

test('migração v3 → v14 converte a contagem em quadro sem perder progresso', () => {
  const v3 = {
    version: 3,
    stats: { money: 11500, mallLevel: 1, reputation: 4.6 },
    stores: [
      { id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 1, employees: 3, builtAt: null },
      { id: 'hamburgueria-lote-3', typeId: 'hamburgueria', lotId: 'lote-3', level: 1, employees: 5, builtAt: 10 },
      { id: 'sorveteria-lote-2', typeId: 'sorveteria', lotId: 'lote-2', level: 1, employees: 4, builtAt: 20 },
    ],
    economy: {
      totalSales: 1000, totalRent: 100, totalSalaries: 300, totalMaintenance: 50,
      totalOperational: 80, totalConstruction: 13500, lastAccrualAt: 1, lastSeenAt: 3000,
    },
    camera: { targetX: 0, targetZ: 2, distance: 54 },
    settings: { quality: 'media' },
    selectedStoreId: 'hamburgueria-lote-3',
    createdAt: 1,
    updatedAt: 3000,
  };
  const state = sanitizeState(v3, 9000);
  assert.equal(state.version, 24);
  assert.equal(state.stats.money, 11500);
  assert.equal(state.settings.quality, 'media');
  assert.equal(state.economy.totalConstruction, 13500);
  assert.equal(state.economy.totalStaffing, 0);
  assert.deepEqual(state.stores.map((s) => s.staff.length), [3, 5, 4],
    'contagem antiga preservada como quadro (sorveteria tinha 4)');
  assert.ok(state.stores.every((s) => s.employees === s.staff.length));
  assert.ok(computeEconomy(state).totals.netPerMin > 0);
});

test('saneamento de quadro adulterado: função inválida, duplicados, nível absurdo', () => {
  const state = sanitizeState({
    version: 4,
    stats: { money: 5000 },
    stores: [
      {
        id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 1,
        staff: [
          { id: 'a', name: 'Ana', role: 'atendente', level: 99 },
          { id: 'a', name: 'Clone', role: 'caixa', level: 1 },
          { id: 'b', name: 'Zé', role: 'faxineiro', level: 1 },
          { id: 'c', name: 'Marina Duarte', role: 'gerente', level: 2, managerId: 'marina-duarte' },
          { id: 'd', name: 'Outro', role: 'supervisor', level: 1 },
          { id: 'e', name: 'Extra', role: 'supervisor', level: 1 },
          { id: 'f', name: 'Sem identidade', role: 'gerente', level: 1 },
        ],
      },
      {
        id: 'sorveteria-lote-2', typeId: 'sorveteria', lotId: 'lote-2', level: 1,
        staff: [
          { id: 'g', name: 'Marina Duarte', role: 'gerente', level: 2, managerId: 'marina-duarte' },
        ],
      },
    ],
    managerLevels: { 'marina-duarte': 99, 'gerente-falso': 3 },
    nextStaffSeq: -5,
  }, 9000);
  const cafe = state.stores[0];
  assert.ok(cafe.staff.every((e) => e.level <= 5), 'nível limitado');
  assert.equal(new Set(cafe.staff.map((e) => e.id)).size, cafe.staff.length, 'ids únicos');
  assert.equal(cafe.staff.filter((e) => e.role === 'supervisor').length, 1, 'limite por função');
  assert.equal(cafe.staff.some((e) => e.role === 'faxineiro'), false);
  assert.equal(state.stores[1].staff.length, 0, 'mesmo gerente em duas lojas é removido');
  assert.equal(state.managerLevels['marina-duarte'], 5);
  assert.equal(state.managerLevels['gerente-falso'], undefined);
  assert.equal(state.nextStaffSeq, 1);
});

test('lucro positivo com equipes reforçadas e projeção honesta quando não compensa', () => {
  const state = stateWithThreeStores();
  state.stats.money = 100000;
  // Reforça todas as lojas com vendedor + supervisor onde couber.
  for (const store of [...state.stores]) {
    hireCandidate(state, store.id, candidate(state, 'vendedor').candidateId);
  }
  const report = computeEconomy(state);
  assert.ok(report.totals.netPerMin > 0);
  for (const store of report.stores) assert.ok(store.netPerMin > 0, store.name);
  // Loja sem equipe não vende; projeção de demitir o último atendente
  // mostra a queda sem esconder (delta negativo).
  const solo = createInitialState(0);
  for (const employee of [...solo.stores[0].staff]) {
    fireEmployee(solo, 'cafe-aurora', employee.id);
  }
  const empty = computeEconomy(solo).stores[0];
  assert.equal(empty.salesPerMin, 0, 'sem equipe, sem vendas');
  assert.ok(empty.netPerMin > -12, 'aluguel cobre boa parte das despesas fixas e dos departamentos');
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

