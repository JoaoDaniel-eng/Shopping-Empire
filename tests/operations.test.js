// Etapa 17 — segurança, limpeza, manutenção e qualidade operacional.
// Áreas de cobertura reais, sujeira acumulando/recuperando, distribuição
// de equipes nomeadas sem salário duplicado, cobertura com câmeras,
// conservação/manutenção com efeito real, ocorrências leves com limite,
// satisfação com tetos sem dupla contagem, automação dentro do orçamento,
// offline limitado e migração/saneamento do save v16.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeDefById } from '../src/data/catalog.js';
import { OPERATIONS_CONFIG } from '../src/data/operationsConfig.js';
import {
  applyOfflineOperations, assignOperationStaff, assignPersonArea,
  attractionConservationFactor, buySecurityInfra, conservationFactor,
  operationsEffects, operationsReport, performMaintenance,
  resolveOccurrence, setOperationsAutomation, syncOperations,
} from '../src/systems/operations.js';
import {
  hireDepartmentStaff, sanitizeAdministrationState,
} from '../src/systems/administration.js';
import { accrueEconomy, computeEconomy, ledgerTotals } from '../src/systems/economy.js';
import { circulationReport } from '../src/systems/floors.js';
import { visitorSatisfaction } from '../src/systems/reputation.js';
import { metricValue } from '../src/systems/missions.js';
import { baseRoster } from '../src/systems/staff.js';
import {
  createInitialState as createEmptyInitialState, sanitizeState, SAVE_VERSION,
} from '../src/state/gameState.js';

const NOW = 1_800_000_000_000;
const MIN = 60000;
const approx = (a, b, tol, msg) => assert.ok(
  Math.abs(a - b) <= tol, `${msg ?? ''} ${a} != ${b} (tol ${tol})`,
);

function developedState({ stores = 12, floors = 2, money = 2_000_000 } = {}) {
  const lots = [
    'lote-cafe', 'lote-2', 'lote-3', 'lote-4', 'lote-5',
    'lote-oeste-1', 'lote-oeste-2', 'lote-oeste-3',
    'lote-leste-1', 'lote-leste-2', 'lote-leste-3',
    'lote-norte-1',
  ];
  const types = [
    'cafeteria', 'roupas', 'celulares', 'cosmeticos', 'cinema',
    'restaurante', 'calcados', 'eletronicos', 'perfumaria', 'fliperama',
    'hamburgueria', 'acessorios',
  ];
  const state = createInitialState(NOW);
  state.stats.money = money;
  state.stats.mallLevel = 7;
  state.stats.reputation = 75;
  state.reputation = { ...state.reputation, score: 75 };
  state.expansionsUnlocked = [
    'expansao-oeste', 'expansao-leste', 'expansao-norte',
    'expansao-noroeste', 'expansao-nordeste',
  ];
  state.architecture.floorsUnlocked = floors;
  state.stores = types.slice(0, stores).map((typeId, i) => {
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

/** Avança a qualidade em ciclos de 30 min (teto de sincronização). */
function advance(state, minutes, trafficPerMin = 40) {
  let now = state.operations.lastSyncAt;
  let result;
  for (let done = 0; done < minutes; done += 30) {
    now += 30 * MIN;
    result = syncOperations(state, now, { trafficPerMin });
  }
  return result;
}

test('áreas reais: praça, estacionamento, setores e andares com níveis 0–100', () => {
  const inicio = operationsReport(createInitialState(NOW));
  assert.deepEqual(inicio.areas.map((a) => a.id), ['praca', 'estacionamento']);
  const developed = operationsReport(developedState());
  const ids = developed.areas.map((a) => a.id);
  for (const id of [
    'praca', 'estacionamento', 'expansao-oeste', 'expansao-nordeste',
    'andar-1', 'andar-2',
  ]) assert.ok(ids.includes(id), id);
  for (const area of developed.areas) {
    for (const key of ['cleanliness', 'coverage', 'conservation', 'quality']) {
      assert.ok(area[key] >= 0 && area[key] <= 100, `${area.id}.${key}`);
    }
    assert.ok(area.cleaningNeed > 0 && area.securityNeed > 0);
  }
});

test('sujeira acumula com fluxo sem equipe e recupera com equipe alocada', () => {
  const sujo = createInitialState(NOW);
  sujo.administration.departments['limpeza-manutencao'].staff = {};
  const antes = operationsReport(sujo).areas[0].cleanliness;
  advance(sujo, 240, 60);
  const depois = operationsReport(sujo).areas[0].cleanliness;
  assert.ok(depois < antes - 15, `sem equipe: ${antes} -> ${depois}`);

  const limpo = createInitialState(NOW);
  limpo.operations.areas.praca.cleanliness = 40;
  advance(limpo, 240, 14);
  const recuperado = operationsReport(limpo).areas[0].cleanliness;
  assert.ok(recuperado > 65, `com equipe: 40 -> ${recuperado}`);
});

test('distribuição por área/andar move pessoa nomeada e a área responde', () => {
  const state = developedState();
  const report = operationsReport(state);
  assert.ok(report.people.length >= 2);
  for (const person of report.people) {
    assert.ok(person.name && person.roleLabel && person.salaryPerMin > 0);
    assert.ok(person.productivity >= 0.85 && person.productivity <= 1.2);
    assert.ok(person.level >= 1 && person.level <= 5);
  }
  const guard = report.people.find((p) => p.functionId === 'seguranca');
  const target = [...report.areas]
    .filter((a) => a.id !== guard.areaId)
    .sort((a, b) => a.coverageTarget - b.coverageTarget)[0];
  const coverageBefore = target.coverageTarget;
  const result = assignPersonArea(state, guard.id, target.id, NOW);
  assert.ok(result.ok, result.message);
  const after = operationsReport(state).areas.find((a) => a.id === target.id);
  assert.ok(after.allocated.seguranca > 0);
  assert.ok(after.coverageTarget > coverageBefore);
  // Mover por função (+/−) também funciona e respeita quem existe.
  const moved = assignOperationStaff(state, 'limpeza', 'estacionamento', 1, NOW);
  assert.ok(moved.ok, moved.message);
  const nobody = assignOperationStaff(state, 'manutencao', 'andar-2', 1, NOW);
  assert.equal(nobody.ok, operationsReport(state).people
    .some((p) => p.functionId === 'manutencao' && p.areaId !== 'andar-2'));
});

test('contratar no departamento cria pessoa nomeada; demitir remove; salário uma vez', () => {
  const state = createInitialState(NOW);
  state.stats.money = 500000;
  const before = operationsReport(state).people.length;
  const hired = hireDepartmentStaff(state, 'seguranca', 'seguranca');
  assert.ok(hired.ok, hired.message);
  const people = operationsReport(state).people;
  assert.equal(people.length, before + 1);
  assert.equal(new Set(people.map((p) => p.name)).size, people.length);
  // Salário dos departamentos entra uma vez só nas despesas.
  const economy = computeEconomy(state);
  const deptSalaries = economy.administration.totals.salariesPerMin;
  approx(economy.totals.departmentSalariesPerMin, deptSalaries, 0.01);
  const peopleSalaries = people.reduce((sum, p) => sum + p.salaryPerMin, 0);
  assert.ok(peopleSalaries <= deptSalaries + 0.01,
    'pessoas nomeadas não somam salário novo');
});

test('cobertura de segurança sobe com equipe e infraestrutura comprável', () => {
  const state = developedState();
  const base = operationsReport(state).totals.coverage;
  const moneyBefore = state.stats.money;
  for (const infraId of ['cameras', 'postos', 'central-monitoramento']) {
    const result = buySecurityInfra(state, infraId, NOW);
    assert.ok(result.ok, result.message);
  }
  const report = operationsReport(state);
  assert.equal(report.totals.infraLevels, 3);
  assert.ok(report.totals.operatingPerMin > 0);
  assert.ok(state.stats.money < moneyBefore);
  assert.ok(state.economy.totalOperationalQualityCosts > 0);
  advance(state, 120, 80);
  assert.ok(operationsReport(state).totals.coverage > base,
    'cobertura responde à infraestrutura');
  // Operação da infraestrutura entra nas despesas uma vez.
  const economy = computeEconomy(state);
  approx(
    economy.totals.qualityOperatingPerMin,
    report.totals.operatingPerMin, 0.01,
  );
});

test('conservação cai com uso, manutenção restaura e cobra no livro-caixa', () => {
  const state = developedState();
  state.operations.structures.iluminacao = 50;
  const pending = operationsReport(state).pendingMaintenances
    .find((s) => s.id === 'iluminacao');
  assert.ok(pending && pending.maintenanceCost > 0);
  const moneyBefore = state.stats.money;
  const result = performMaintenance(state, 'iluminacao', NOW);
  assert.ok(result.ok, result.message);
  assert.equal(state.operations.structures.iluminacao, 95);
  approx(moneyBefore - state.stats.money, result.cost, 0.01);
  approx(state.economy.totalOperationalQualityCosts, result.cost, 0.01);
  // Sem técnico, a conservação volta a cair com o tempo.
  state.administration.departments['limpeza-manutencao'].staff = {
    'auxiliar-limpeza': 2,
  };
  advance(state, 240, 80);
  assert.ok(state.operations.structures.iluminacao < 90);
});

test('manutenção pendente tem efeito real: circulação e atração atendem menos', () => {
  const state = developedState();
  const circulationOk = circulationReport(state, 200).capacity;
  state.operations.structures['escadas-rolantes'] = 25;
  state.operations.structures.elevadores = 25;
  const circulationBad = circulationReport(state, 200).capacity;
  assert.ok(circulationBad < circulationOk * 0.85,
    `${circulationOk} -> ${circulationBad}`);
  assert.ok(conservationFactor(state, 'escadas-rolantes', 0.55) < 0.75);

  const cinema = state.stores.find((s) => s.typeId === 'cinema');
  const throughputOk = computeEconomy(state).stores
    .find((s) => s.storeId === cinema.id).capacityThroughputPerMin;
  state.operations.structures[`atracao:${cinema.id}`] = 20;
  assert.ok(attractionConservationFactor(state, cinema.id) < 0.85);
  const throughputBad = computeEconomy(state).stores
    .find((s) => s.storeId === cinema.id).capacityThroughputPerMin;
  assert.ok(throughputBad < throughputOk);
});

test('ocorrência surge por risco real, tem limite e resolve com custo/solução', () => {
  const state = createInitialState(NOW);
  state.stats.money = 500000;
  state.administration.departments.seguranca.staff = {};
  state.administration.departments['limpeza-manutencao'].staff = {};
  state.operations.areas.praca.cleanliness = 15;
  state.operations.areas.praca.coverage = 20;
  advance(state, 60 * 12, 90);
  const report = operationsReport(state);
  assert.ok(report.occurrences.length >= 1, 'risco alto gera ocorrência');
  assert.ok(report.occurrences.length <= OPERATIONS_CONFIG.occurrences.maxActive);
  const occurrence = report.occurrences[0];
  assert.ok(occurrence.title && occurrence.description && occurrence.solution);
  assert.ok(occurrence.areaName && occurrence.severity >= 1);
  const moneyBefore = state.stats.money;
  const result = resolveOccurrence(state, occurrence.id, NOW);
  assert.ok(result.ok, result.message);
  approx(moneyBefore - state.stats.money, occurrence.resolveCost, 0.01);
  assert.equal(metricValue(state, 'occurrencesResolved'), 1);
});

test('satisfação: tetos por componente, sem dupla contagem e sem colapso', () => {
  const state = developedState();
  const effects = operationsEffects(state);
  assert.ok(Math.abs(effects.satisfactionParts.cleanliness) <= 5);
  assert.ok(Math.abs(effects.satisfactionParts.security) <= 2.5);
  assert.ok(Math.abs(effects.satisfactionParts.conservation) <= 3);
  assert.ok(Math.abs(effects.satisfactionBonus) <= 9);
  assert.ok(Math.abs(effects.securityReputation) <= 2.5);
  assert.ok(effects.trafficFactor >= 0.97 && effects.trafficFactor <= 1.02);

  const economy = computeEconomy(state);
  const calm = visitorSatisfaction(state, economy).score;
  state.operations.occurrences.push({
    id: 'ocorrencia-teste', typeId: 'pequeno-incidente',
    title: 'Pequeno incidente', description: 'Teste', solution: 'Resolver',
    departmentId: 'seguranca', areaId: 'praca', severity: 3,
    createdAt: NOW, resolveCost: 500,
  });
  const withOccurrence = visitorSatisfaction(state, computeEconomy(state)).score;
  assert.ok(calm - withOccurrence <= 2.01,
    `uma ocorrência derrubou ${calm - withOccurrence} pontos`);
  // Componente operacional presente e legível no painel de reputação.
  const components = visitorSatisfaction(state, economy).components;
  assert.ok(components.some((c) => c.id === 'operational-quality'));
});

test('automação redistribui, resolve e faz preventiva dentro do orçamento', () => {
  const state = developedState();
  state.stats.mallLevel = 8;
  state.operations.securityInfra['central-monitoramento'] = 1;
  state.administration.departments['limpeza-manutencao'].upgrades['manutencao-preventiva'] = 1;
  const settings = setOperationsAutomation(state, {
    autoDistribute: true, autoResolve: true, preventive: true, budgetPerCycle: 3000,
  }, NOW);
  assert.ok(settings.ok, settings.message);
  state.operations.structures.iluminacao = 40;
  state.operations.occurrences.push({
    id: 'ocorrencia-auto', typeId: 'objeto-perdido',
    title: 'Objeto perdido', description: 'Teste', solution: 'Entregar',
    departmentId: 'seguranca', areaId: 'praca', severity: 1,
    createdAt: NOW - 10 * MIN, resolveCost: 0,
  });
  const moneyBefore = state.stats.money;
  const result = syncOperations(state, NOW + 30 * MIN, { trafficPerMin: 60 });
  assert.ok(state.operations.occurrences.length === 0, 'ocorrência resolvida');
  assert.ok(state.operations.structures.iluminacao > 90, 'preventiva feita');
  assert.ok(moneyBefore - state.stats.money <= 3000,
    'automação não gastou acima do orçamento');
  assert.ok(result.notices.length >= 1);
  // Orçamento zero: nada é gasto automaticamente.
  const broke = developedState();
  broke.stats.mallLevel = 8;
  broke.operations.securityInfra['central-monitoramento'] = 1;
  setOperationsAutomation(broke, { autoResolve: true, budgetPerCycle: 0 }, NOW);
  broke.operations.occurrences.push({
    id: 'ocorrencia-cara', typeId: 'area-interditada',
    title: 'Área interditada', description: 'Teste', solution: 'Isolar',
    departmentId: 'limpeza-manutencao', areaId: 'praca', severity: 3,
    createdAt: NOW - 10 * MIN, resolveCost: 1500,
  });
  syncOperations(broke, NOW + 30 * MIN, { trafficPerMin: 60 });
  assert.equal(broke.operations.occurrences.length, 1);
});

test('offline limitado: sem ocorrência nova e sem penalidade desproporcional', () => {
  const state = createInitialState(NOW);
  state.operations.areas.praca.cleanliness = 80;
  const result = applyOfflineOperations(state, 24 * 60 * MIN, NOW + 24 * 60 * MIN);
  assert.ok(result.applied);
  assert.equal(result.minutes, OPERATIONS_CONFIG.offlineMaxMinutes);
  assert.equal(state.operations.occurrences.length, 0);
  assert.ok(state.operations.areas.praca.cleanliness
    >= OPERATIONS_CONFIG.offlineCleanlinessFloor);
  for (const value of Object.values(state.operations.structures)) {
    assert.ok(value >= OPERATIONS_CONFIG.offlineConservationFloor);
  }
});

test('livro-caixa: operação da segurança acumula uma vez, sem duplicar', () => {
  const state = developedState();
  buySecurityInfra(state, 'cameras', NOW);
  buySecurityInfra(state, 'postos', NOW);
  const economy = computeEconomy(state);
  state.economy.lastAccrualAt = NOW;
  const moneyBefore = state.stats.money;
  accrueEconomy(state, NOW + 60 * MIN);
  const totals = ledgerTotals(state.economy);
  approx(
    totals.totalOperationalQualityOperations,
    economy.totals.qualityOperatingPerMin * 60, 0.05,
  );
  assert.ok(state.stats.money > moneyBefore, 'shopping desenvolvido lucra');
  // Recarregar no mesmo instante não credita de novo.
  const moneyAfter = state.stats.money;
  accrueEconomy(state, NOW + 60 * MIN);
  approx(state.stats.money, moneyAfter, 0.01);
});

test('migração v15 → v16 sem sujeira/custo retroativo e saneamento', () => {
  assert.equal(SAVE_VERSION, 24);
  const veteran = developedState();
  const raw = JSON.parse(JSON.stringify(veteran));
  raw.version = 15;
  delete raw.operations;
  const moneyBefore = raw.stats.money;
  const migrated = sanitizeState(raw, NOW);
  assert.equal(migrated.version, 24);
  assert.equal(migrated.stats.money, moneyBefore);
  assert.equal(migrated.operations.occurrences.length, 0);
  assert.equal(migrated.economy.totalOperationalQualityCosts ?? 0, 0);
  const report = operationsReport(migrated);
  assert.ok(report.totals.cleanliness >= 55, 'nível honesto na migração');
  assert.ok(report.people.length >= 2, 'equipe existente vira pessoas nomeadas');

  const corrupted = JSON.parse(JSON.stringify(migrated));
  corrupted.operations.areas.praca.cleanliness = 9999;
  corrupted.operations.structures.iluminacao = -50;
  corrupted.operations.people = [{ id: 'x', name: 42 }, null, 'lixo'];
  corrupted.operations.occurrences = Array.from({ length: 9 }, (_, i) => ({
    id: `oc-${i}`, typeId: 'inexistente', areaId: 'praca', severity: 99,
    resolveCost: -10, createdAt: NOW,
  }));
  corrupted.operations.securityInfra = { cameras: 99, postos: -2 };
  const clean = sanitizeState(corrupted, NOW);
  assert.ok(clean.operations.areas.praca.cleanliness <= 100);
  assert.ok(clean.operations.structures.iluminacao >= 0);
  assert.ok(clean.operations.occurrences.length
    <= OPERATIONS_CONFIG.occurrences.maxActive);
  assert.ok(clean.operations.securityInfra.cameras <= 3);
  assert.ok(clean.operations.securityInfra.postos >= 0);
});

test('conquistas e métricas de qualidade derivam do estado real', () => {
  const state = developedState();
  buySecurityInfra(state, 'cameras', NOW);
  buySecurityInfra(state, 'cameras', NOW);
  assert.equal(metricValue(state, 'securityInfraLevels'), 2);
  assert.ok(metricValue(state, 'qualityCleanliness') > 0);
  assert.ok(metricValue(state, 'operationalQuality') > 0);
  state.operations.structures.iluminacao = 40;
  performMaintenance(state, 'iluminacao', NOW);
  assert.equal(metricValue(state, 'maintenancesDone'), 1);
  assert.equal(metricValue(state, 'qualityResolved'), 1);
});

test('experiência sobe com tempo alocado e supervisor apoia as duas frentes', () => {
  const state = developedState();
  state.administration.departments['limpeza-manutencao'].staff = {
    'auxiliar-limpeza': 1, 'tecnico-manutencao': 1, 'supervisor-manutencao': 1,
  };
  const report = operationsReport(state);
  const supervisor = report.people.find((p) => p.functionId === 'supervisao');
  assert.ok(supervisor, 'supervisor nomeado');
  const area = report.areas.find((a) => a.id === supervisor.areaId);
  assert.ok(area.allocated.limpeza > 0 && area.allocated.manutencao > 0);
  advance(state, 60 * 20, 50);
  const veteran = operationsReport(state).people
    .find((p) => p.id === supervisor.id);
  assert.ok(veteran.expMinutes > 0);
  assert.ok(veteran.level >= 2, `nível ${veteran.level}`);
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

