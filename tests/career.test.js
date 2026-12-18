// Etapa 21: carreira/treinamento/moral/turnos + começar do zero +
// tutorial guiado + padrão de clientes visível.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, sanitizeState, SAVE_VERSION } from '../src/state/gameState.js';
import { buildStore } from '../src/systems/construction.js';
import { accrueEconomy, computeEconomy, customerFlowReport } from '../src/systems/economy.js';
import { hireCandidate, candidatePool, employeeSalary, staffEffects } from '../src/systems/staff.js';
import {
  careerFactor, moraleFactor, processCareer, promoteEmployee,
  promotionAvailability, setShift, shiftCoverage, skillEffects,
  startTraining, teamSynergy, trackForEmployee,
} from '../src/systems/career.js';
import { restockEfficiency } from '../src/systems/inventory.js';
import { recordTutorialAction, tutorialReport } from '../src/systems/guidance.js';
import { collectOfflineEarnings, prepareOfflineAbsence } from '../src/systems/offline.js';
import { storeDefById } from '../src/data/catalog.js';

const T0 = Date.UTC(2026, 11, 18, 12, 0, 0);
function stateWithCafe() {
  const state = createInitialState(T0);
  buildStore(state, 'cafeteria', 'lote-cafe');
  return state;
}

test('jogo novo nasce do zero: praça vazia, sem Café pré-construído', () => {
  const state = createInitialState(T0);
  assert.equal(state.version, 23);
  assert.equal(SAVE_VERSION, 23);
  assert.equal(state.stores.length, 0);
  assert.equal(state.stats.money, 25000);
  assert.equal(computeEconomy(state).customerFlow.totalPerMin, 0);
  // Save v21 vazio continua vazio; save antigo sem lojas restaura o Café.
  assert.equal(sanitizeState({ version: 21, stores: [] }).stores.length, 0);
  assert.deepEqual(
    sanitizeState({ version: 20, stores: [] }).stores.map((s) => s.typeId),
    ['cafeteria'],
  );
});

test('tutorial guiado: balão avança a cada ação real até a primeira loja', () => {
  const state = createInitialState(T0);
  let report = tutorialReport(state);
  assert.equal(report.step.id, 'abrir-construir');
  recordTutorialAction(state, 'choose-store'); // fora de ordem não avança
  assert.equal(tutorialReport(state).step.id, 'abrir-construir');
  recordTutorialAction(state, 'open-build');
  report = tutorialReport(state);
  assert.equal(report.step.id, 'escolher-loja');
  assert.equal(report.step.suggestedStoreId, 'cafeteria');
  recordTutorialAction(state, 'choose-store');
  report = tutorialReport(state);
  assert.equal(report.step.id, 'escolher-lote');
  assert.equal(report.step.suggestedLotId, 'lote-cafe');
  recordTutorialAction(state, 'choose-lot');
  assert.equal(tutorialReport(state).step.id, 'confirmar-loja');
  buildStore(state, 'cafeteria', 'lote-cafe');
  recordTutorialAction(state, 'store-built');
  assert.equal(tutorialReport(state).step.id, 'contratar');
});

test('contratar, atribuir e ganhar XP trabalhando', () => {
  const state = stateWithCafe();
  const cafe = state.stores[0];
  const candidate = candidatePool(state).find((c) => c.role === 'vendedor' && c.level === 1);
  const hired = hireCandidate(state, cafe.id, candidate.candidateId);
  assert.equal(hired.ok, true);
  const employee = cafe.staff.find((e) => e.id === hired.employee.id);
  assert.equal(employee.xp, 0);
  assert.equal(employee.careerTier, 0);
  accrueEconomy(state, T0 + 30 * 60000);
  assert.ok(employee.xp > 20, `XP após 30 min trabalhando: ${employee.xp}`);
  assert.ok(careerFactor(employee) > 1);
});

test('treinar cobra uma vez, completa no prazo e desbloqueia habilidade', () => {
  const state = stateWithCafe();
  const cafe = state.stores[0];
  const employee = cafe.staff.find((e) => e.role === 'caixa');
  const moneyBefore = state.stats.money;
  const result = startTraining(state, { storeId: cafe.id, employeeId: employee.id }, 'gestao-estoque', T0);
  assert.equal(result.ok, true);
  assert.equal(state.stats.money, moneyBefore - 550);
  const again = startTraining(state, { storeId: cafe.id, employeeId: employee.id }, 'gestao-estoque', T0);
  assert.equal(again.ok, false); // já em treinamento: não cobra de novo
  assert.equal(state.stats.money, moneyBefore - 550);
  processCareer(state, 12, T0 + 12 * 60000);
  assert.equal(employee.training, null);
  assert.equal(employee.skills['reposicao-rapida'], 1);
  assert.ok(employee.xp >= 110);
  assert.equal(state.career.stats.trainingsCompleted, 1);
  // Estoque especializado melhora reposição/desconto de verdade.
  const eff = restockEfficiency(cafe);
  assert.ok(eff.discount > 0 || eff.minRatioFactor < 1);
});

test('promoção exige XP/habilidades, sobe salário e moral', () => {
  const state = stateWithCafe();
  const cafe = state.stores[0];
  const def = storeDefById('cafeteria');
  const employee = cafe.staff[0];
  assert.equal(promotionAvailability(employee).ok, false);
  employee.xp = 500;
  employee.skills = { 'atendimento-cliente': 1 };
  const salaryBefore = employeeSalary(employee, def);
  // Aprendiz→Funcionário (120 XP) e depois →Experiente (420 XP + 1 hab.)
  assert.equal(promoteEmployee(state, { storeId: cafe.id, employeeId: employee.id }, T0).ok, true);
  assert.equal(promoteEmployee(state, { storeId: cafe.id, employeeId: employee.id }, T0).ok, true);
  assert.equal(employee.careerTier, 2);
  assert.ok(employeeSalary(employee, def) > salaryBefore);
  assert.ok(employee.morale > 68);
  // Sem cargo de liderança não vira supervisor.
  employee.xp = 5000;
  employee.skills = { a: 1 };
  employee.skills = { 'atendimento-cliente': 1, persuasao: 1, 'velocidade-vendas': 1 };
  promoteEmployee(state, { storeId: cafe.id, employeeId: employee.id }, T0); // especialista
  const blocked = promotionAvailability(employee);
  assert.equal(blocked.ok, false);
  assert.match(blocked.message, /supervisor|gerente/);
});

test('moral limitada, sem demissão automática; sinergia e turnos com teto', () => {
  assert.ok(moraleFactor({ morale: 25 }) >= 0.94);
  assert.ok(moraleFactor({ morale: 98 }) <= 1.05);
  const state = stateWithCafe();
  const cafe = state.stores[0];
  for (const e of cafe.staff) { e.careerTier = 3; e.skills = { persuasao: 2 }; }
  const synergy = teamSynergy(cafe.staff, storeDefById('cafeteria'));
  assert.ok(synergy.bonus <= 0.08);
  const coverage = shiftCoverage(cafe.staff);
  assert.ok(coverage.factor >= 0.96 && coverage.factor <= 1.04);
  const emp = cafe.staff[0];
  assert.equal(setShift(state, { storeId: cafe.id, employeeId: emp.id }, 'noite').ok, true);
  assert.equal(emp.shift, 'noite');
  assert.equal(setShift(state, { storeId: cafe.id, employeeId: emp.id }, 'madrugada').ok, false);
  // Habilidades têm teto total.
  const fx = skillEffects({ skills: { persuasao: 3, premium: 3, 'velocidade-vendas': 3 } });
  assert.ok(fx.ticket + fx.sales + fx.service <= 0.3001);
  assert.equal(trackForEmployee({ role: 'caixa' }, storeDefById('cafeteria')), 'estoque');
  const effects = staffEffects(cafe.staff, storeDefById('cafeteria'));
  assert.ok(effects.synergy && effects.shiftCoverage);
});

test('padrão de clientes: conta aberta soma e cresce com lojas/marketing/beleza', () => {
  const state = stateWithCafe();
  const one = customerFlowReport(state);
  const sum = one.parts.reduce((acc, part) => acc + part.value, 0);
  assert.ok(Math.abs(sum - one.totalPerMin) < 0.6, `${sum} ≈ ${one.totalPerMin}`);
  buildStore(state, 'sorveteria', 'lote-2');
  assert.equal(buildStore(state, 'roupas', 'lote-3').ok, true);
  const three = customerFlowReport(state);
  assert.ok(three.totalPerMin > one.totalPerMin + 8,
    `1 loja ${one.totalPerMin.toFixed(1)} → 3 lojas ${three.totalPerMin.toFixed(1)}`);
  assert.ok(three.parts.find((p) => p.id === 'variedade').value > 0);
  const beautyPart = three.parts.find((p) => p.id === 'beleza');
  assert.ok(beautyPart && /teto \+6%/.test(beautyPart.detail));
  const marketingPart = three.parts.find((p) => p.id === 'marketing');
  assert.ok(marketingPart && marketingPart.value === 0);
  const report = computeEconomy(state);
  assert.ok(Math.abs(report.customerFlow.totalPerMin - three.totalPerMin) < 0.01);
  assert.ok(report.customerFlow.servedPerMin <= report.customerFlow.totalPerMin + 0.01);
});

test('save v21 preserva carreira; migração v20 deriva sem perda', () => {
  const state = stateWithCafe();
  const employee = state.stores[0].staff[0];
  employee.xp = 777; employee.careerTier = 2; employee.morale = 81;
  employee.skills = { persuasao: 2 }; employee.shift = 'noite';
  const loaded = sanitizeState(JSON.parse(JSON.stringify(state)));
  const restored = loaded.stores[0].staff[0];
  assert.equal(restored.xp, 777);
  assert.equal(restored.careerTier, 2);
  assert.equal(restored.morale, 81);
  assert.equal(restored.skills.persuasao, 2);
  assert.equal(restored.shift, 'noite');
  // Save antigo sem campos de carreira: XP derivado do nível comprável.
  const old = JSON.parse(JSON.stringify(state));
  old.version = 20;
  delete old.career;
  for (const e of old.stores[0].staff) {
    delete e.xp; delete e.careerTier; delete e.skills; delete e.morale; delete e.shift;
  }
  old.stores[0].staff[0].level = 3;
  const migrated = sanitizeState(old);
  assert.equal(migrated.version, 23);
  assert.ok(migrated.stores[0].staff[0].xp >= 320);
  // Adulterado é saneado.
  const tampered = JSON.parse(JSON.stringify(state));
  tampered.stores[0].staff[0].xp = -50;
  tampered.stores[0].staff[0].morale = 500;
  tampered.stores[0].staff[0].skills = { inexistente: 9 };
  const clean = sanitizeState(tampered).stores[0].staff[0];
  assert.equal(clean.xp, 0);
  assert.ok(clean.morale <= 98);
  assert.deepEqual(clean.skills, {});
});

test('offline: XP e treinamento avançam uma vez, com teto', () => {
  const state = stateWithCafe();
  const cafe = state.stores[0];
  const employee = cafe.staff[0];
  startTraining(state, { storeId: cafe.id, employeeId: employee.id }, 'atendimento-avancado', T0);
  const xpBefore = employee.xp;
  const prepared = prepareOfflineAbsence(state, T0, T0 + 2 * 3600000, 'retorno');
  assert.equal(prepared.status, 'pending');
  const result = collectOfflineEarnings(state, T0 + 2 * 3600000);
  assert.ok(employee.xp > xpBefore);
  assert.equal(employee.training, null); // curso de 10 min concluiu offline
  const xpAfter = employee.xp;
  collectOfflineEarnings(state, T0 + 2 * 3600000); // de novo: sem duplicar
  assert.equal(employee.xp, xpAfter);
  assert.ok(result);
});
