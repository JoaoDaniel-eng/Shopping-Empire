// ─────────────────────────────────────────────────────────────────────────────
// Segurança, limpeza, manutenção e qualidade operacional (Etapa 17) —
// lógica pura e testável.
//
// Aprofunda os departamentos de Segurança e Limpeza/manutenção da Etapa 15
// para qualidade por ÁREA: praça/entrada, cada setor desbloqueado,
// estacionamento e cada andar superior têm nível de limpeza, cobertura de
// segurança e conservação que evoluem com o tempo de jogo. NÃO há segunda
// estrutura de contratação: contratar/demitir/salário/gestor continuam em
// administration.js (salário cobrado uma única vez pela economia); aqui os
// funcionários desses departamentos ganham nome, produtividade, experiência
// e área de atuação, e o jogador os distribui entre as áreas.
//
// Relação ocorrência × problema (Etapa 15): o problema de departamento é a
// eficiência baixa sustentada da estrutura inteira; a ocorrência da Etapa 17
// é o evento leve e localizado numa área (objeto perdido, equipamento
// danificado, trecho interditado…), com probabilidade ligada a limpeza/
// cobertura/conservação reais daquela área.
//
// Efeitos sem dupla contagem: os componentes de limpeza (±5) e segurança
// (±2) do bônus de satisfação de departamento da Etapa 15 são substituídos
// pelos componentes medidos por área daqui (reputation.js faz a troca), e a
// reputação de segurança passa a vir da cobertura real das áreas.
// ─────────────────────────────────────────────────────────────────────────────

import { lotById, storeDefById } from '../data/catalog.js';
import { sectorById } from '../data/expansionConfig.js';
import { floorLabel } from '../data/floorsConfig.js';
import { attractionMetaOf } from '../data/entertainmentConfig.js';
import { departmentById, departmentRoleById } from '../data/administrationConfig.js';
import { administrationReport } from './administration.js';
import {
  MAINTENANCE_STRUCTURES, OCCURRENCE_TYPES, OPERATIONS_CONFIG,
  OPERATION_AREAS, OPERATION_FUNCTIONS, OPERATION_STAFF_NAMES,
  SECURITY_INFRA, maintenanceStructureById, occurrenceTypeById,
  securityInfraById,
} from '../data/operationsConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';
import { careerFactor, defaultCareerFields, skillEffects } from './career.js';

const CFG = OPERATIONS_CONFIG;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;
const finite = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const int = (v, min, max, fallback = min) => clamp(Math.round(finite(v, fallback)), min, max);

function hashText(text) {
  let hash = 2166136261;
  for (let i = 0; i < String(text).length; i += 1) {
    hash ^= String(text).charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

const emptyStats = () => ({
  occurrencesAppeared: 0,
  occurrencesResolved: 0,
  occurrencesAutoResolved: 0,
  maintenancesDone: 0,
  preventiveMaintenances: 0,
  infraBought: 0,
  redistributions: 0,
  qualitySpent: 0,
});

/** Estado operacional novo/migrado: níveis honestos, sem penalidade retroativa. */
export function createOperationsState(now = Date.now()) {
  return {
    areas: {}, // areaId -> { cleanliness, coverage }
    structures: {}, // structureId -> conservação 0–100
    people: [], // indivíduos nomeados dos departamentos operacionais
    nextPersonSeq: 1,
    securityInfra: Object.fromEntries(SECURITY_INFRA.map((item) => [item.id, 0])),
    occurrences: [],
    nextOccurrenceSeq: 1,
    occurrenceCooldownUntil: 0,
    automation: {
      autoDistribute: false,
      autoResolve: false,
      preventive: false,
      budgetPerCycle: 3000,
    },
    stats: emptyStats(),
    lastSyncAt: now,
    lastTrafficPerMin: null,
    lastAutomationSummary: null,
  };
}

export function ensureOperations(state, now = Date.now()) {
  if (!state.operations || typeof state.operations !== 'object') {
    state.operations = createOperationsState(now);
  }
  const ops = state.operations;
  ops.areas ??= {};
  ops.structures ??= {};
  ops.people = Array.isArray(ops.people) ? ops.people : [];
  ops.securityInfra ??= {};
  for (const item of SECURITY_INFRA) {
    ops.securityInfra[item.id] = int(ops.securityInfra[item.id], 0, 3, 0);
  }
  ops.occurrences = Array.isArray(ops.occurrences) ? ops.occurrences : [];
  ops.automation = {
    autoDistribute: ops.automation?.autoDistribute === true,
    autoResolve: ops.automation?.autoResolve === true,
    preventive: ops.automation?.preventive === true,
    budgetPerCycle: int(ops.automation?.budgetPerCycle, 0, CFG.automation.maxBudgetPerCycle, 3000),
  };
  ops.stats = { ...emptyStats(), ...(ops.stats ?? {}) };
  ops.nextPersonSeq = int(ops.nextPersonSeq, 1, 1e9, 1);
  ops.nextOccurrenceSeq = int(ops.nextOccurrenceSeq, 1, 1e9, 1);
  if (!Number.isFinite(ops.lastSyncAt)) ops.lastSyncAt = now;
  return ops;
}

function charge(state, cost, label = 'Qualidade operacional', category = 'operacional') {
  state.stats.money = round2(Math.max(0, finite(state.stats.money) - cost));
  if (state.economy) {
    state.economy.totalOperationalQualityCosts = round2(
      finite(state.economy.totalOperationalQualityCosts) + cost,
    );
  }
  if (state.operations?.stats) {
    state.operations.stats.qualitySpent = round2(
      finite(state.operations.stats.qualitySpent) + cost,
    );
  }
  recordFinanceEvent(state, {
    category, label, amount: -cost,
    investment: category === 'infraestrutura',
  });
}

const fail = (reason, message, extra = {}) => ({ ok: false, reason, message, ...extra });

// ── Áreas operacionais ───────────────────────────────────────────────────────

function areaIdForStore(instance) {
  const floor = instance.floor ?? 0;
  if (floor > 0) return `andar-${floor}`;
  const sectorId = lotById(instance.lotId)?.sectorId;
  if (!sectorId || sectorId === 'praca-inicial') return 'praca';
  return sectorId;
}

/**
 * Áreas reais de cobertura do shopping atual: praça/entrada, estacionamento,
 * cada setor desbloqueado e cada andar superior. Movimento estimado por área
 * a partir das lojas reais (alimentação/atração suja mais) e do fluxo total.
 */
export function operationAreas(state, trafficPerMin = null) {
  const stores = (state?.stores ?? []).filter((s) => storeDefById(s.typeId));
  const areas = OPERATION_AREAS.map((area) => ({ ...area }));
  for (const sectorId of state?.expansionsUnlocked ?? []) {
    const sector = sectorById(sectorId);
    if (!sector) continue;
    areas.push({
      id: sector.id, name: sector.name, shortName: sector.shortName,
      kind: 'setor', floor: 0, sectorId: sector.id,
      center: { x: sector.rect.x, z: sector.rect.z },
      radius: Math.max(sector.rect.w, sector.rect.d) / 2.6,
      size: 0.95,
    });
  }
  const floors = int(state?.architecture?.floorsUnlocked, 0, 3, 0);
  for (let floor = 1; floor <= floors; floor += 1) {
    areas.push({
      id: `andar-${floor}`, name: floorLabel(floor), shortName: floorLabel(floor),
      kind: 'andar', floor, sectorId: `pavimento-${floor}`,
      center: { x: 0, z: -2 }, radius: 16, size: 1.05,
    });
  }
  const totalTraffic = Number.isFinite(trafficPerMin)
    ? Math.max(0, trafficPerMin)
    : Number.isFinite(state?.operations?.lastTrafficPerMin)
      ? Math.max(0, state.operations.lastTrafficPerMin)
      : 8 + stores.length * 4.5;
  for (const area of areas) {
    area.stores = stores.filter((s) => areaIdForStore(s) === area.id);
    area.storeCount = area.stores.length;
    area.attractions = area.stores.filter((s) => attractionMetaOf(s.typeId)).length;
    area.dirtyStores = area.stores.filter((s) => {
      const def = storeDefById(s.typeId);
      const meta = attractionMetaOf(s.typeId);
      return def.category === 'alimentacao' || meta?.group === 'alimentacao'
        || meta?.group === 'diversao';
    }).length;
    area.weight = (area.kind === 'praca' ? 3 : area.kind === 'estacionamento' ? 2 : 1)
      + area.storeCount * 1.15 + area.attractions * 0.7;
  }
  const totalWeight = areas.reduce((sum, a) => sum + a.weight, 0) || 1;
  for (const area of areas) {
    area.trafficShare = area.weight / totalWeight;
    area.trafficPerMin = round1(totalTraffic * area.trafficShare);
    area.dirtFactor = area.dirtyStores > 0
      ? 1 + (CFG.dirt.foodAttractionMultiplier - 1)
        * Math.min(1, area.dirtyStores / Math.max(1, area.storeCount))
      : 1;
    area.cleaningNeed = round2(area.size * (
      0.85 + area.trafficPerMin / 38 + area.storeCount * 0.16
      + area.dirtyStores * 0.18
    ));
    area.securityNeed = round2(area.size * (
      0.8 + area.trafficPerMin / 48 + area.storeCount * 0.14
      + (area.kind === 'estacionamento' ? 0.2 : 0)
    ));
    area.maintenanceNeed = round2(area.size * (
      0.45 + area.storeCount * 0.1 + area.attractions * 0.3
    ));
  }
  return areas;
}

export const operationAreaById = (state, areaId) =>
  operationAreas(state).find((a) => a.id === areaId) ?? null;

// ── Pessoas nomeadas dos departamentos operacionais ─────────────────────────

function functionOfRole(departmentId, roleId) {
  if (departmentId === 'seguranca') return 'seguranca';
  if (roleId === 'auxiliar-limpeza') return 'limpeza';
  if (roleId === 'tecnico-manutencao') return 'manutencao';
  if (roleId === 'supervisor-manutencao') return 'supervisao';
  return null;
}

const OPERATIONAL_DEPARTMENTS = ['seguranca', 'limpeza-manutencao'];

function personCapacity(person) {
  const role = departmentRoleById(person.departmentId, person.roleId);
  if (!role) return 0;
  const level = clamp(1 + Math.floor(finite(person.expMinutes) / 240), 1, 5);
  // Etapa 21: XP/moral/habilidades de segurança/limpeza entram na capacidade.
  return role.capacity * finite(person.productivity, 1) * (1 + (level - 1) * 0.04)
    * careerFactor(person) * (1 + Math.min(0.2, skillEffects(person).operations));
}

function personView(person, areas) {
  const role = departmentRoleById(person.departmentId, person.roleId);
  const dept = departmentById(person.departmentId);
  const level = clamp(1 + Math.floor(finite(person.expMinutes) / 240), 1, 5);
  return {
    ...person,
    roleLabel: role?.label ?? person.roleId,
    departmentName: dept?.name ?? person.departmentId,
    salaryPerMin: role?.salaryPerMin ?? 0,
    capacity: round2(personCapacity(person)),
    level,
    experienceLabel: ['iniciante', 'adaptado', 'experiente', 'veterano', 'referência'][level - 1],
    areaName: areas.find((a) => a.id === person.areaId)?.name ?? 'Sem área',
    functionLabel: person.functionId === 'supervisao'
      ? 'Supervisão (limpeza + manutenção)'
      : OPERATION_FUNCTIONS[person.functionId]?.label ?? person.functionId,
  };
}

/**
 * Reconcilia os indivíduos nomeados com a contagem por cargo dos
 * departamentos (fonte única de contratação/salário). Contratar no
 * departamento faz nascer uma pessoa nomeada aqui; demitir remove. Novos
 * entram distribuídos pela necessidade das áreas.
 */
export function reconcileOperationPeople(state, now = Date.now()) {
  const ops = ensureOperations(state, now);
  const areas = operationAreas(state);
  const areaIds = new Set(areas.map((a) => a.id));
  const admin = state.administration?.departments ?? {};
  let changed = false;

  // Remove quem não existe mais no quadro (demissão) ou cargo inválido.
  const wanted = new Map(); // dept:role -> count
  for (const deptId of OPERATIONAL_DEPARTMENTS) {
    const deptState = admin[deptId];
    if (!deptState?.activated) continue;
    for (const [roleId, count] of Object.entries(deptState.staff ?? {})) {
      if (departmentRoleById(deptId, roleId)) {
        wanted.set(`${deptId}:${roleId}`, int(count, 0, 30, 0));
      }
    }
  }
  const keptIds = new Set();
  const keptCounts = new Map();
  // Mantém os mais experientes quando o quadro encolhe, mas preserva a
  // ordem original da lista (painel/cena não reordenam a cada ciclo).
  const sorted = [...ops.people].sort(
    (a, b) => finite(b.expMinutes) - finite(a.expMinutes),
  );
  for (const person of sorted) {
    const key = `${person.departmentId}:${person.roleId}`;
    const limit = wanted.get(key) ?? 0;
    const used = keptCounts.get(key) ?? 0;
    if (used >= limit || !functionOfRole(person.departmentId, person.roleId)) {
      changed = true;
      continue;
    }
    keptCounts.set(key, used + 1);
    if (!areaIds.has(person.areaId)) {
      person.areaId = 'praca';
      changed = true;
    }
    keptIds.add(person.id);
  }
  ops.people = ops.people.filter((person) => keptIds.has(person.id));

  // Cria quem foi contratado (nome/aparência/produtividade próprios).
  const usedNames = new Set(ops.people.map((p) => p.name));
  for (const [key, count] of wanted.entries()) {
    const [deptId, roleId] = key.split(':');
    let have = ops.people.filter(
      (p) => p.departmentId === deptId && p.roleId === roleId,
    ).length;
    while (have < count) {
      const seq = ops.nextPersonSeq;
      ops.nextPersonSeq += 1;
      const name = OPERATION_STAFF_NAMES.find((n) => !usedNames.has(n))
        ?? `${OPERATION_STAFF_NAMES[seq % OPERATION_STAFF_NAMES.length]} ${Math.floor(seq / OPERATION_STAFF_NAMES.length) + 1}`;
      usedNames.add(name);
      const person = {
        id: `op-${seq}`,
        name,
        departmentId: deptId,
        roleId,
        functionId: functionOfRole(deptId, roleId),
        areaId: 'praca',
        productivity: round2(0.9 + (hashText(`op-${seq}`) % 23) / 100),
        expMinutes: 0,
        ...defaultCareerFields(`op-${seq}`),
        appearanceSeed: hashText(`op-${seq}-visual`),
        hiredAt: now,
      };
      person.areaId = bestAreaFor(state, person.functionId, areas);
      ops.people.push(person);
      have += 1;
      changed = true;
    }
  }
  return changed;
}

function allocatedCapacity(state, areas) {
  // areaId -> { limpeza, manutencao, seguranca, people: [] }
  const map = new Map(areas.map((a) => [a.id, {
    limpeza: 0, manutencao: 0, seguranca: 0, people: [],
  }]));
  for (const person of state.operations?.people ?? []) {
    const slot = map.get(person.areaId) ?? map.get('praca');
    if (!slot) continue;
    const capacity = personCapacity(person);
    if (person.functionId === 'supervisao') {
      slot.limpeza += capacity * OPERATION_FUNCTIONS.limpeza.supervisorShare;
      slot.manutencao += capacity * OPERATION_FUNCTIONS.manutencao.supervisorShare;
    } else if (slot[person.functionId] !== undefined) {
      slot[person.functionId] += capacity;
    }
    slot.people.push(person);
  }
  return map;
}

function bestAreaFor(state, functionId, areas) {
  const allocated = allocatedCapacity(state, areas);
  let best = areas[0];
  let bestDeficit = -Infinity;
  for (const area of areas) {
    const slot = allocated.get(area.id);
    const need = functionId === 'seguranca' ? area.securityNeed
      : functionId === 'manutencao' ? area.maintenanceNeed
        : functionId === 'supervisao'
          ? area.cleaningNeed + area.maintenanceNeed
          : area.cleaningNeed;
    const have = functionId === 'supervisao'
      ? slot.limpeza + slot.manutencao
      : slot[functionId] ?? 0;
    const deficit = need - have;
    if (deficit > bestDeficit) {
      bestDeficit = deficit;
      best = area;
    }
  }
  return best?.id ?? 'praca';
}

// ── Estruturas de manutenção ─────────────────────────────────────────────────

function derivedStructures(state, areas) {
  const floors = int(state?.architecture?.floorsUnlocked, 0, 3, 0);
  const structures = MAINTENANCE_STRUCTURES
    .filter((def) => floors >= def.requiresFloor)
    .map((def) => ({ ...def, kind: 'estrutura' }));
  for (const instance of state?.stores ?? []) {
    const def = storeDefById(instance.typeId);
    if (!def || !attractionMetaOf(def.id)) continue;
    structures.push({
      id: `atracao:${instance.id}`,
      name: `Equipamentos · ${def.name}${(instance.floor ?? 0) > 0 ? ` (${floorLabel(instance.floor)})` : ''}`,
      icon: 'film',
      areaId: areaIdForStore(instance),
      baseCost: Math.round(def.cost * 0.045 / 10) * 10,
      kind: 'atracao',
      storeId: instance.id,
      typeId: def.id,
      effectText: 'Equipamento desgastado atende menos visitantes por sessão.',
    });
  }
  return structures.filter((s) => areas.some((a) => a.id === s.areaId));
}

function initialLevelFor(state, kind) {
  // Migração/nascimento honesto: nível conforme a eficiência atual do
  // departamento correspondente, sem sujeira nem penalidade retroativa.
  try {
    const report = administrationReport(state);
    const eff = kind === 'seguranca'
      ? report.byId.seguranca?.efficiency ?? 62
      : report.byId['limpeza-manutencao']?.efficiency ?? 62;
    return clamp(58 + eff * 0.38, 62, 94);
  } catch {
    return 82;
  }
}

function ensureAreaLevels(state, areas) {
  const ops = state.operations;
  for (const area of areas) {
    if (!ops.areas[area.id]) {
      ops.areas[area.id] = {
        cleanliness: round1(initialLevelFor(state, 'limpeza')),
        coverage: round1(initialLevelFor(state, 'seguranca') - 18),
      };
    }
    ops.areas[area.id].cleanliness = clamp(
      finite(ops.areas[area.id].cleanliness, 82), 0, 100,
    );
    ops.areas[area.id].coverage = clamp(
      finite(ops.areas[area.id].coverage, 70), 0, 100,
    );
  }
}

function ensureStructureLevels(state, structures) {
  const ops = state.operations;
  const valid = new Set(structures.map((s) => s.id));
  for (const id of Object.keys(ops.structures)) {
    if (!valid.has(id)) delete ops.structures[id];
  }
  for (const structure of structures) {
    if (!Number.isFinite(ops.structures[structure.id])) {
      ops.structures[structure.id] = round1(initialLevelFor(state, 'manutencao'));
    }
    ops.structures[structure.id] = clamp(finite(ops.structures[structure.id], 85), 0, 100);
  }
}

/**
 * Capacidade efetiva numa área: equipe alocada nela + transbordo de
 * patrulha/limpeza das outras áreas (equipe circula, não fica presa).
 */
function effectiveCapacity(allocated, areas, areaId, functionId) {
  const own = allocated.get(areaId)?.[functionId] ?? 0;
  const total = areas.reduce(
    (sum, a) => sum + (allocated.get(a.id)?.[functionId] ?? 0), 0,
  );
  return own + CFG.security.patrolSpillover * total / Math.max(1, areas.length);
}

function upgradeLevel(state, departmentId, upgradeId) {
  return int(
    state?.administration?.departments?.[departmentId]?.upgrades?.[upgradeId],
    0, 3, 0,
  );
}

function managerOf(state, departmentId) {
  return state?.administration?.departments?.[departmentId]?.managerId ?? null;
}

/** Multiplicadores reais das melhorias existentes dos departamentos. */
function departmentMultipliers(state) {
  return {
    // Equipamentos de limpeza + central técnica: recuperação mais rápida.
    cleaning: 1
      + upgradeLevel(state, 'limpeza-manutencao', 'equipamentos-limpeza') * 0.14
      + upgradeLevel(state, 'limpeza-manutencao', 'central-tecnica') * 0.05,
    // Rádios/patrulha + treinamento: cobertura mais eficiente.
    security: 1
      + upgradeLevel(state, 'seguranca', 'radios-patrulha') * 0.1
      + upgradeLevel(state, 'seguranca', 'treinamento-seguranca') * 0.07
      + upgradeLevel(state, 'seguranca', 'cameras-inteligentes') * 0.06,
    // Preventiva + central técnica: restaura mais e desgasta menos.
    maintenance: 1
      + upgradeLevel(state, 'limpeza-manutencao', 'manutencao-preventiva') * 0.16
      + upgradeLevel(state, 'limpeza-manutencao', 'central-tecnica') * 0.08,
    wearFactor: clamp(
      1 - upgradeLevel(state, 'limpeza-manutencao', 'manutencao-preventiva') * 0.14
        - upgradeLevel(state, 'limpeza-manutencao', 'equipamentos-limpeza') * 0.04,
      0.5, 1,
    ),
    maintenanceCostFactor: clamp(
      1 - upgradeLevel(state, 'limpeza-manutencao', 'manutencao-preventiva') * 0.08
        - upgradeLevel(state, 'limpeza-manutencao', 'central-tecnica') * 0.05,
      0.65, 1,
    ),
  };
}

function securityInfraBonus(state) {
  const ops = state.operations;
  const cameras = int(ops?.securityInfra?.cameras, 0, 3, 0)
    + upgradeLevel(state, 'seguranca', 'cameras-inteligentes');
  const postos = int(ops?.securityInfra?.postos, 0, 3, 0);
  const central = int(ops?.securityInfra?.['central-monitoramento'], 0, 3, 0);
  const raw = cameras * SECURITY_INFRA[0].coveragePerLevel * 0.55
    + postos * SECURITY_INFRA[1].coveragePerLevel
    + central * SECURITY_INFRA[2].coveragePerLevel;
  // Central multiplica o conjunto, com teto total de infraestrutura.
  return clamp(raw * (1 + central * 0.12), 0, 34);
}

function securityOperatingPerMin(state) {
  return round2(SECURITY_INFRA.reduce(
    (sum, item) => sum + int(state.operations?.securityInfra?.[item.id], 0, 3, 0)
      * item.operatingPerLevel,
    0,
  ));
}

// ── Relatório e efeitos ──────────────────────────────────────────────────────

/**
 * Relatório completo da qualidade operacional. Não cobra nada; garante os
 * níveis das áreas/estruturas atuais (nascimento honesto) e reconcilia as
 * pessoas nomeadas com o quadro dos departamentos.
 */
export function operationsReport(state, options = {}) {
  const now = options.now ?? Date.now();
  const ops = ensureOperations(state, now);
  reconcileOperationPeople(state, now);
  const areas = operationAreas(state, options.trafficPerMin ?? null);
  ensureAreaLevels(state, areas);
  const structures = derivedStructures(state, areas);
  ensureStructureLevels(state, structures);
  const allocated = allocatedCapacity(state, areas);
  const multipliers = departmentMultipliers(state);
  const infraBonus = securityInfraBonus(state);
  const lightingConservation = finite(ops.structures.iluminacao, 85);

  const areaRows = areas.map((area) => {
    const slot = allocated.get(area.id);
    const levels = ops.areas[area.id];
    const coverageTarget = clamp(
      CFG.security.baseCoverage
        + (effectiveCapacity(allocated, areas, area.id, 'seguranca')
          * multipliers.security / Math.max(0.2, area.securityNeed))
          * CFG.security.perCapacity
        + infraBonus
        + (lightingConservation - 70) * 0.08,
      5, 100,
    );
    const areaStructures = structures.filter((s) => s.areaId === area.id);
    const conservation = areaStructures.length
      ? areaStructures.reduce((sum, s) => sum + finite(ops.structures[s.id], 85), 0)
        / areaStructures.length
      : 86;
    const occurrences = ops.occurrences.filter((o) => o.areaId === area.id);
    return {
      ...area,
      cleanliness: round1(levels.cleanliness),
      coverage: round1(levels.coverage),
      coverageTarget: round1(coverageTarget),
      conservation: round1(conservation),
      quality: round1(
        levels.cleanliness * 0.42 + levels.coverage * 0.33 + conservation * 0.25,
      ),
      allocated: {
        limpeza: round2(slot.limpeza),
        manutencao: round2(slot.manutencao),
        seguranca: round2(slot.seguranca),
        people: slot.people.length,
      },
      people: slot.people.map((p) => personView(p, areas)),
      occurrences,
      status: levels.cleanliness < 45 || levels.coverage < 40
        ? 'precisa de atenção'
        : levels.cleanliness >= 80 && levels.coverage >= 75
          ? 'impecável'
          : levels.cleanliness >= 65 && levels.coverage >= 58
            ? 'sob controle' : 'apertada',
    };
  });

  const structureRows = structures.map((structure) => {
    const conservation = round1(finite(ops.structures[structure.id], 85));
    const pending = conservation < CFG.conservation.pendingThreshold;
    const critical = conservation < CFG.conservation.criticalThreshold;
    return {
      ...structure,
      conservation,
      pending,
      critical,
      areaName: areas.find((a) => a.id === structure.areaId)?.name ?? structure.areaId,
      maintenanceCost: maintenanceCostFor(state, structure, conservation),
      status: critical ? 'crítica' : pending ? 'manutenção pendente'
        : conservation >= 80 ? 'conservada' : 'desgastando',
    };
  });

  const people = ops.people.map((p) => personView(p, areas));
  const byFunction = { limpeza: 0, manutencao: 0, seguranca: 0, supervisao: 0 };
  for (const person of people) byFunction[person.functionId] = (byFunction[person.functionId] ?? 0) + 1;

  const weighted = (key) => round1(areaRows.reduce(
    (sum, a) => sum + a[key] * a.trafficShare, 0,
  ));
  const totals = {
    cleanliness: weighted('cleanliness'),
    coverage: weighted('coverage'),
    conservation: structureRows.length
      ? round1(structureRows.reduce((sum, s) => sum + s.conservation, 0) / structureRows.length)
      : 86,
    people: people.length,
    byFunction,
    occurrences: ops.occurrences.length,
    pendingMaintenances: structureRows.filter((s) => s.pending).length,
    infraLevels: SECURITY_INFRA.reduce(
      (sum, item) => sum + int(ops.securityInfra[item.id], 0, 3, 0), 0,
    ),
    operatingPerMin: securityOperatingPerMin(state),
    qualitySpent: round2(finite(ops.stats.qualitySpent)),
  };
  totals.quality = round1(
    totals.cleanliness * 0.42 + totals.coverage * 0.33 + totals.conservation * 0.25,
  );

  const admin = administrationReport(state);
  const effects = qualityEffects(state, { areaRows, structureRows, totals });
  return {
    areas: areaRows,
    structures: structureRows,
    pendingMaintenances: structureRows.filter((s) => s.pending),
    occurrences: ops.occurrences.map((o) => ({
      ...o,
      areaName: areas.find((a) => a.id === o.areaId)?.name ?? o.areaId,
    })),
    people,
    securityInfra: SECURITY_INFRA.map((item) => {
      const level = int(ops.securityInfra[item.id], 0, 3, 0);
      return {
        ...item,
        level,
        nextCost: level >= 3 ? null : item.costs[level],
        canAfford: level < 3 && spendableMoney(state) >= item.costs[level],
      };
    }),
    infraBonus: round1(infraBonus),
    multipliers,
    totals,
    effects,
    automation: {
      ...ops.automation,
      unlocked: admin.effects.automationUnlocked,
      preventiveUnlocked: admin.effects.preventiveMaintenanceUnlocked,
      autoResolveUnlocked: int(ops.securityInfra['central-monitoramento'], 0, 3, 0) >= 1
        || Boolean(managerOf(state, 'seguranca'))
        || Boolean(managerOf(state, 'limpeza-manutencao')),
      lastSummary: ops.lastAutomationSummary,
    },
    departments: {
      seguranca: admin.byId.seguranca,
      limpezaManutencao: admin.byId['limpeza-manutencao'],
    },
    stats: { ...ops.stats },
    money: spendableMoney(state),
  };
}

function normalizedScore(score) {
  return clamp((score - CFG.effects.neutralScore) / 38, -1, 1);
}

function qualityEffects(state, precomputed = null) {
  const report = precomputed ?? (() => {
    const r = operationsReport(state);
    return { areaRows: r.areas, structureRows: r.structures, totals: r.totals };
  })();
  const { totals } = report;
  const occurrencePenalty = clamp(
    (state.operations?.occurrences ?? []).reduce(
      (sum, o) => sum + 0.35 * clamp(finite(o.severity, 1), 1, 3), 0,
    ),
    0, CFG.effects.occurrenceSatisfactionCap,
  );
  const parts = {
    cleanliness: round2(
      CFG.effects.cleanlinessSatisfactionCap * normalizedScore(totals.cleanliness),
    ),
    security: round2(
      CFG.effects.securitySatisfactionCap * normalizedScore(totals.coverage),
    ),
    conservation: round2(
      CFG.effects.conservationSatisfactionCap * normalizedScore(totals.conservation),
    ),
    occurrences: round2(-occurrencePenalty),
  };
  const satisfactionBonus = round2(clamp(
    parts.cleanliness + parts.security + parts.conservation + parts.occurrences,
    -CFG.effects.totalQualitySatisfactionCap,
    CFG.effects.totalQualitySatisfactionCap,
  ));
  const qualityDelta = (totals.quality - CFG.effects.neutralScore) / 38;
  return {
    cleanliness: totals.cleanliness,
    coverage: totals.coverage,
    conservation: totals.conservation,
    quality: totals.quality,
    satisfactionBonus,
    satisfactionParts: parts,
    securityReputation: round2(
      CFG.effects.securityReputationCap * normalizedScore(totals.coverage),
    ),
    trafficFactor: round2(clamp(
      1 + (qualityDelta >= 0 ? qualityDelta * 0.02 : qualityDelta * 0.03),
      CFG.effects.trafficFactorMin, CFG.effects.trafficFactorMax,
    )),
    operatingPerMin: securityOperatingPerMin(state),
    occurrences: totals.occurrences,
    pendingMaintenances: totals.pendingMaintenances,
  };
}

/** Efeitos leves para economia/reputação/circulação (sem relatório completo). */
export function operationsEffects(state) {
  ensureOperations(state);
  return qualityEffects(state);
}

/** Fator de funcionamento de uma estrutura conforme a conservação. */
export function conservationFactor(state, structureId, floorFactor = 0.7) {
  const conservation = finite(state?.operations?.structures?.[structureId], 85);
  if (conservation >= 70) return 1;
  return round2(clamp(
    floorFactor + (conservation / 70) * (1 - floorFactor), floorFactor, 1,
  ));
}

/** Fator de atendimento de uma atração conforme os equipamentos dela. */
export function attractionConservationFactor(state, storeId) {
  return conservationFactor(state, `atracao:${storeId}`, 0.72);
}

function maintenanceCostFor(state, structure, conservation) {
  const multipliers = departmentMultipliers(state);
  return Math.max(100, Math.round(
    structure.baseCost * (1.25 - conservation / 100)
      * multipliers.maintenanceCostFactor / 10,
  ) * 10);
}

// ── Sincronização/evolução ───────────────────────────────────────────────────

/**
 * Evolui limpeza/cobertura/conservação pelo tempo de jogo, gera ocorrências
 * leves conforme o risco real e roda a automação operacional dentro dos
 * limites do jogador. Chamado em ciclos (não por frame).
 */
export function syncOperations(state, now = Date.now(), options = {}) {
  const ops = ensureOperations(state, now);
  reconcileOperationPeople(state, now);
  const notices = [];
  const traffic = Number.isFinite(options.trafficPerMin)
    ? options.trafficPerMin : null;
  if (traffic !== null) ops.lastTrafficPerMin = round1(traffic);
  const areas = operationAreas(state, traffic);
  ensureAreaLevels(state, areas);
  const structures = derivedStructures(state, areas);
  ensureStructureLevels(state, structures);

  let minutes;
  if (Number.isFinite(options.minutes)) {
    minutes = clamp(options.minutes, 0, CFG.offlineMaxMinutes);
  } else {
    minutes = clamp((now - finite(ops.lastSyncAt, now)) / 60000, 0, CFG.maxSyncMinutes);
  }
  ops.lastSyncAt = now;
  const offline = options.offline === true;

  // Automação de distribuição antes da evolução do ciclo.
  const automationSpent = { total: 0 };
  if (!offline) runOperationsAutomation(state, now, notices, automationSpent, 'pre');

  if (minutes > 0) {
    const allocated = allocatedCapacity(state, areas);
    const multipliers = departmentMultipliers(state);
    const infraBonus = securityInfraBonus(state);
    const lighting = finite(ops.structures.iluminacao, 85);
    for (const area of areas) {
      const slot = allocated.get(area.id);
      const levels = ops.areas[area.id];
      const dirt = (CFG.dirt.basePerMin + area.trafficPerMin * CFG.dirt.perTrafficPerMin)
        * area.size * area.dirtFactor;
      const recovery = effectiveCapacity(allocated, areas, area.id, 'limpeza')
        * multipliers.cleaning
        * CFG.dirt.recoveryPerCapacity
        * clamp((100 - levels.cleanliness) / 55, 0.12, 1.4)
        / Math.max(0.55, area.cleaningNeed);
      levels.cleanliness = round1(clamp(
        levels.cleanliness + (recovery - dirt) * minutes,
        offline ? CFG.offlineCleanlinessFloor : CFG.dirt.minCleanliness,
        100,
      ));
      const coverageTarget = clamp(
        CFG.security.baseCoverage
          + (effectiveCapacity(allocated, areas, area.id, 'seguranca')
            * multipliers.security / Math.max(0.2, area.securityNeed))
            * CFG.security.perCapacity
          + infraBonus + (lighting - 70) * 0.08,
        5, 100,
      );
      const step = clamp(minutes * CFG.security.smoothingPerMin, 0, 1);
      levels.coverage = round1(clamp(
        levels.coverage + (coverageTarget - levels.coverage) * step, 0, 100,
      ));
    }
    // Conservação: desgaste pelo uso, técnicos da área restauram devagar.
    for (const structure of structures) {
      const slot = allocated.get(structure.areaId);
      const decay = (structure.kind === 'atracao'
        ? CFG.conservation.attractionDecayPerMin
        : CFG.conservation.decayPerMin) * multipliers.wearFactor;
      const restore = effectiveCapacity(allocated, areas, structure.areaId, 'manutencao')
        * multipliers.maintenance
        * CFG.conservation.restorePerCapacity
        * clamp((100 - finite(ops.structures[structure.id], 85)) / 60, 0.1, 1.2)
        / Math.max(0.4, areas.find((a) => a.id === structure.areaId)?.maintenanceNeed ?? 0.6);
      ops.structures[structure.id] = round1(clamp(
        finite(ops.structures[structure.id], 85) + (restore - decay) * minutes,
        offline ? CFG.offlineConservationFloor : CFG.conservation.minConservation,
        100,
      ));
    }
    // Experiência de quem está alocado trabalhando (XP de carreira avança
    // em processCareer; expMinutes é só deste sistema, sem duplicar).
    for (const person of ops.people) {
      if (person.areaId) {
        person.expMinutes = clamp(finite(person.expMinutes) + minutes, 0, 1e7);
      }
    }
    if (!offline) maybeSpawnOccurrence(state, now, minutes, areas, notices);
  }

  if (!offline) runOperationsAutomation(state, now, notices, automationSpent, 'post');
  return { notices, report: operationsReport(state, { now, trafficPerMin: traffic }) };
}

/** Evolução offline limitada: sem enxurrada de ocorrências nem penalidade. */
export function applyOfflineOperations(state, absenceMs, now = Date.now()) {
  const minutes = clamp(finite(absenceMs) / 60000, 0, CFG.offlineMaxMinutes);
  if (minutes < 1) {
    ensureOperations(state, now).lastSyncAt = now;
    return { applied: false, minutes: 0, message: null };
  }
  syncOperations(state, now, { minutes, offline: true });
  return {
    applied: true,
    minutes: round1(minutes),
    message: 'Limpeza, segurança e conservação evoluíram de forma limitada na ausência, sem ocorrências novas.',
  };
}

function areaRisk(state, area) {
  const levels = state.operations.areas[area.id] ?? { cleanliness: 82, coverage: 70 };
  const structures = derivedStructures(state, [area]);
  const conservation = structures.length
    ? structures.reduce(
      (sum, s) => sum + finite(state.operations.structures[s.id], 85), 0,
    ) / structures.length
    : 86;
  return {
    cleanliness: clamp((62 - levels.cleanliness) / 50, 0, 1),
    security: clamp((60 - levels.coverage) / 50, 0, 1),
    conservation: clamp((62 - conservation) / 50, 0, 1),
  };
}

function maybeSpawnOccurrence(state, now, minutes, areas, notices) {
  const ops = state.operations;
  if (ops.occurrences.length >= CFG.occurrences.maxActive) return;
  if (now < finite(ops.occurrenceCooldownUntil)) return;
  // Área de maior risco ponderado pelo movimento.
  let worst = null;
  let worstRisk = 0;
  let worstKind = 'security';
  for (const area of areas) {
    const risk = areaRisk(state, area);
    const [kind, value] = Object.entries(risk).sort((a, b) => b[1] - a[1])[0];
    const weighted = value * (0.55 + area.trafficShare);
    if (weighted > worstRisk) {
      worstRisk = weighted;
      worst = area;
      worstKind = kind;
    }
  }
  if (!worst) return;
  const perCycle = CFG.occurrences.baseChancePerCycle
    + clamp(worstRisk, 0, 1) * CFG.occurrences.riskChancePerCycle;
  const cycles = clamp(minutes * (60000 / CFG.cycleMs), 0, 240);
  const chance = 1 - (1 - perCycle) ** cycles;
  const roll = (hashText(`occ-${Math.floor(now / CFG.cycleMs)}-${ops.nextOccurrenceSeq}`) % 1000) / 1000;
  if (roll > chance) return;
  const lastType = ops.occurrences[ops.occurrences.length - 1]?.typeId;
  const candidates = OCCURRENCE_TYPES.filter(
    (t) => t.risk === worstKind && t.id !== lastType,
  );
  const pool = candidates.length ? candidates
    : OCCURRENCE_TYPES.filter((t) => t.risk === worstKind);
  const def = pool[hashText(`occ-type-${now}-${ops.nextOccurrenceSeq}`) % pool.length]
    ?? OCCURRENCE_TYPES[0];
  const severity = worstRisk > 0.62 ? Math.min(3, def.severity + 1) : def.severity;
  const occurrence = {
    id: `ocorrencia-${ops.nextOccurrenceSeq}`,
    typeId: def.id,
    title: def.title,
    description: def.description,
    solution: def.solution,
    departmentId: def.departmentId,
    areaId: worst.id,
    severity,
    createdAt: now,
    resolveCost: Math.round(
      (def.baseCost + severity * 120 + worst.storeCount * 60) / 10,
    ) * 10,
  };
  ops.nextOccurrenceSeq += 1;
  ops.occurrences.push(occurrence);
  ops.stats.occurrencesAppeared += 1;
  ops.occurrenceCooldownUntil = now + CFG.occurrences.cooldownMs;
  notices.push({
    type: 'occurrence',
    occurrence,
    message: `Ocorrência em ${worst.name}: ${def.title}. ${def.solution}`,
  });
}

function runOperationsAutomation(state, now, notices, spent, phase) {
  const ops = state.operations;
  const automation = ops.automation;
  if (!automation.autoDistribute && !automation.autoResolve && !automation.preventive) {
    return;
  }
  const admin = administrationReport(state);
  const budget = automation.budgetPerCycle;
  const actions = [];

  if (phase === 'pre' && automation.autoDistribute && admin.effects.automationUnlocked) {
    const areas = operationAreas(state);
    let moved = 0;
    for (const person of ops.people) {
      const best = bestAreaFor(state, person.functionId, areas);
      if (best !== person.areaId) {
        // Só redistribui se o déficit da área alvo for relevante.
        const allocated = allocatedCapacity(state, areas);
        const target = areas.find((a) => a.id === best);
        const slot = allocated.get(best);
        const need = person.functionId === 'seguranca' ? target.securityNeed
          : person.functionId === 'manutencao' ? target.maintenanceNeed
            : target.cleaningNeed;
        const have = slot[person.functionId] ?? slot.limpeza;
        if (need - have > 0.45) {
          person.areaId = best;
          moved += 1;
        }
      }
    }
    if (moved) {
      ops.stats.redistributions += moved;
      actions.push(`${moved} funcionário(s) redistribuído(s) para as áreas mais necessitadas`);
    }
  }

  if (phase === 'post') {
    if (automation.autoResolve) {
      const unlocked = int(ops.securityInfra['central-monitoramento'], 0, 3, 0) >= 1
        || managerOf(state, 'seguranca') || managerOf(state, 'limpeza-manutencao');
      if (unlocked) {
        for (const occurrence of [...ops.occurrences]) {
          if (now - finite(occurrence.createdAt, now) < CFG.occurrences.autoResolveDelayMs) continue;
          if (spent.total + occurrence.resolveCost > budget) continue;
          const result = resolveOccurrence(state, occurrence.id, now, { automatic: true });
          if (result.ok) {
            spent.total += result.cost;
            actions.push(`ocorrência resolvida pela equipe (${occurrence.title})`);
          }
        }
      }
    }
    if (automation.preventive && admin.effects.preventiveMaintenanceUnlocked) {
      const report = operationsReport(state, { now });
      for (const structure of report.pendingMaintenances) {
        const discounted = Math.round(structure.maintenanceCost * 0.8 / 10) * 10;
        if (spent.total + discounted > budget) continue;
        const result = performMaintenance(state, structure.id, now, {
          automatic: true, costFactor: 0.8,
        });
        if (result.ok) {
          spent.total += result.cost;
          actions.push(`manutenção preventiva em ${structure.name}`);
        }
      }
    }
  }

  if (actions.length) {
    const message = `Qualidade operacional automática: ${actions.join('; ')}${spent.total ? ` por R$ ${spent.total.toLocaleString('pt-BR')}, dentro do orçamento` : ''}.`;
    ops.lastAutomationSummary = { at: now, spent: spent.total, message };
    notices.push({ type: 'operations-automation', message });
  }
}

// ── Ações do jogador ─────────────────────────────────────────────────────────

/** Move 1 funcionário da função para a área (+1) ou tira da área (−1). */
export function assignOperationStaff(state, functionId, areaId, delta, now = Date.now()) {
  ensureOperations(state, now);
  reconcileOperationPeople(state, now);
  const areas = operationAreas(state);
  const target = areas.find((a) => a.id === areaId);
  if (!target || !OPERATION_FUNCTIONS[functionId]) {
    return fail('inexistente', 'Área ou função inexistente.');
  }
  const matches = (person) => person.functionId === functionId
    || (person.functionId === 'supervisao'
      && (functionId === 'limpeza' || functionId === 'manutencao'));
  if (delta > 0) {
    const candidates = state.operations.people
      .filter((p) => matches(p) && p.areaId !== areaId)
      .sort((a, b) => {
        // Tira de onde sobra mais / supervisão por último.
        const aSuper = a.functionId === 'supervisao' ? 1 : 0;
        const bSuper = b.functionId === 'supervisao' ? 1 : 0;
        return aSuper - bSuper;
      });
    if (!candidates.length) {
      return fail('sem-equipe', `Não há ${OPERATION_FUNCTIONS[functionId].label.toLowerCase()} fora de ${target.name} para mover. Contrate no departamento.`);
    }
    const person = candidates[0];
    const from = areas.find((a) => a.id === person.areaId)?.name ?? person.areaId;
    person.areaId = areaId;
    return {
      ok: true, personId: person.id, areaId, functionId,
      message: `${person.name} (${OPERATION_FUNCTIONS[functionId].label.toLowerCase()}) movido(a) de ${from} para ${target.name}.`,
    };
  }
  const inArea = state.operations.people.filter(
    (p) => matches(p) && p.areaId === areaId,
  );
  if (!inArea.length) {
    return fail('sem-equipe', `Não há ${OPERATION_FUNCTIONS[functionId].label.toLowerCase()} em ${target.name} para mover.`);
  }
  const person = inArea[inArea.length - 1];
  person.areaId = bestAreaFor(state, person.functionId, areas.filter((a) => a.id !== areaId));
  const to = areas.find((a) => a.id === person.areaId)?.name ?? person.areaId;
  return {
    ok: true, personId: person.id, areaId: person.areaId, functionId,
    message: `${person.name} saiu de ${target.name} para ${to}, onde a necessidade é maior.`,
  };
}

/** Atribui uma pessoa nomeada a uma área específica. */
export function assignPersonArea(state, personId, areaId, now = Date.now()) {
  ensureOperations(state, now);
  reconcileOperationPeople(state, now);
  const person = state.operations.people.find((p) => p.id === personId);
  const areas = operationAreas(state);
  const target = areas.find((a) => a.id === areaId);
  if (!person || !target) return fail('inexistente', 'Funcionário ou área inexistente.');
  person.areaId = areaId;
  return {
    ok: true, personId, areaId,
    message: `${person.name} agora atua em ${target.name}.`,
  };
}

export function buySecurityInfra(state, infraId, now = Date.now()) {
  ensureOperations(state, now);
  const def = securityInfraById(infraId);
  if (!def) return fail('inexistente', 'Infraestrutura de segurança inexistente.');
  const level = int(state.operations.securityInfra[infraId], 0, 3, 0);
  if (level >= 3) return fail('nivel-maximo', `${def.name} já está no nível máximo.`);
  const cost = def.costs[level];
  if (spendableMoney(state) < cost) {
    return fail('sem-saldo', `Saldo insuficiente para ${def.name}.`, { cost });
  }
  charge(state, cost, `Segurança: ${def.name} nível ${level + 1}`, 'infraestrutura');
  state.operations.securityInfra[infraId] = level + 1;
  state.operations.stats.infraBought += 1;
  return {
    ok: true, infraId, level: level + 1, cost,
    message: `${def.name} nível ${level + 1} instalada: cobertura de segurança ampliada no mapa.`,
  };
}

export function resolveOccurrence(state, occurrenceId, now = Date.now(), options = {}) {
  ensureOperations(state, now);
  const index = state.operations.occurrences.findIndex((o) => o.id === occurrenceId);
  if (index < 0) return fail('inexistente', 'Ocorrência não encontrada (talvez já resolvida).');
  const occurrence = state.operations.occurrences[index];
  const cost = Math.round(occurrence.resolveCost * finite(options.costFactor, 1) / 10) * 10;
  if (spendableMoney(state) < cost) {
    return fail('sem-saldo', 'Saldo insuficiente para resolver a ocorrência agora.', { cost });
  }
  charge(state, cost, 'Resolução de ocorrência operacional');
  state.operations.occurrences.splice(index, 1);
  if (options.automatic) state.operations.stats.occurrencesAutoResolved += 1;
  else state.operations.stats.occurrencesResolved += 1;
  // Resolver melhora um pouco o nível da área afetada.
  const levels = state.operations.areas[occurrence.areaId];
  if (levels) {
    const def = occurrenceTypeById(occurrence.typeId);
    if (def?.risk === 'cleanliness') {
      levels.cleanliness = round1(clamp(levels.cleanliness + 6, 0, 100));
    } else if (def?.risk === 'security') {
      levels.coverage = round1(clamp(levels.coverage + 4, 0, 100));
    }
  }
  return {
    ok: true, occurrence, cost,
    message: `${occurrence.title} resolvido${cost ? ` por R$ ${cost.toLocaleString('pt-BR')}` : ' sem custo'}.`,
  };
}

export function performMaintenance(state, structureId, now = Date.now(), options = {}) {
  ensureOperations(state, now);
  const areas = operationAreas(state);
  const structures = derivedStructures(state, areas);
  ensureStructureLevels(state, structures);
  const structure = structures.find((s) => s.id === structureId);
  if (!structure) return fail('inexistente', 'Estrutura inexistente ou ainda não construída.');
  const conservation = finite(state.operations.structures[structureId], 85);
  const baseCost = maintenanceCostFor(state, structure, conservation);
  const cost = Math.round(baseCost * finite(options.costFactor, 1) / 10) * 10;
  if (spendableMoney(state) < cost) {
    return fail('sem-saldo', `Saldo insuficiente para manter ${structure.name}.`, { cost });
  }
  charge(state, cost, `Manutenção de ${structure.name}`, 'manutencao');
  state.operations.structures[structureId] = CFG.conservation.restoredTo;
  if (options.automatic) state.operations.stats.preventiveMaintenances += 1;
  else state.operations.stats.maintenancesDone += 1;
  return {
    ok: true, structureId, cost, conservationBefore: round1(conservation),
    message: `Manutenção concluída em ${structure.name}: conservação ${Math.round(conservation)} → ${CFG.conservation.restoredTo}/100 por R$ ${cost.toLocaleString('pt-BR')}.`,
  };
}

export function setOperationsAutomation(state, settings, now = Date.now()) {
  ensureOperations(state, now);
  const admin = administrationReport(state);
  const current = state.operations.automation;
  const next = {
    autoDistribute: settings?.autoDistribute === undefined
      ? current.autoDistribute : Boolean(settings.autoDistribute),
    autoResolve: settings?.autoResolve === undefined
      ? current.autoResolve : Boolean(settings.autoResolve),
    preventive: settings?.preventive === undefined
      ? current.preventive : Boolean(settings.preventive),
    budgetPerCycle: int(
      settings?.budgetPerCycle ?? current.budgetPerCycle,
      0, CFG.automation.maxBudgetPerCycle, 3000,
    ),
  };
  if (next.autoDistribute && !admin.effects.automationUnlocked) {
    return fail(
      'automacao-bloqueada',
      'Redistribuição automática libera junto da automação administrativa (shopping nível 3, administração eficiente).',
    );
  }
  if (next.autoResolve
    && int(state.operations.securityInfra['central-monitoramento'], 0, 3, 0) < 1
    && !managerOf(state, 'seguranca')
    && !managerOf(state, 'limpeza-manutencao')) {
    return fail(
      'ocorrencias-bloqueada',
      'Resolução automática libera com gestor de segurança/limpeza ou central de monitoramento.',
    );
  }
  if (next.preventive && !admin.effects.preventiveMaintenanceUnlocked) {
    return fail(
      'preventiva-bloqueada',
      'Manutenção preventiva automática libera com a melhoria correspondente ou shopping nível 5.',
    );
  }
  state.operations.automation = next;
  return {
    ok: true, automation: next,
    message: `Automação operacional atualizada: orçamento de R$ ${next.budgetPerCycle.toLocaleString('pt-BR')} por ciclo, sem gastar acima do definido.`,
  };
}

// ── Saneamento/migração ──────────────────────────────────────────────────────

/**
 * Saneia/migra a qualidade operacional. Save anterior à Etapa 17 (raw null)
 * nasce com níveis honestos conforme a eficiência dos departamentos, sem
 * sujeira, ocorrência ou custo retroativo.
 */
export function sanitizeOperationsState(state, raw, now = Date.now()) {
  const ops = createOperationsState(now);
  state.operations = ops;
  const areas = operationAreas(state);
  const areaIds = new Set(areas.map((a) => a.id));
  if (raw && typeof raw === 'object') {
    if (raw.areas && typeof raw.areas === 'object') {
      for (const [areaId, levels] of Object.entries(raw.areas)) {
        if (!areaIds.has(areaId) || !levels || typeof levels !== 'object') continue;
        ops.areas[areaId] = {
          cleanliness: clamp(finite(levels.cleanliness, 82), 0, 100),
          coverage: clamp(finite(levels.coverage, 70), 0, 100),
        };
      }
    }
    if (raw.structures && typeof raw.structures === 'object') {
      for (const [id, value] of Object.entries(raw.structures)) {
        if (typeof id === 'string' && id.length <= 80) {
          ops.structures[id] = clamp(finite(value, 85), 0, 100);
        }
      }
    }
    ops.nextPersonSeq = int(raw.nextPersonSeq, 1, 1e9, 1);
    ops.people = (Array.isArray(raw.people) ? raw.people : [])
      .filter((p) => p && OPERATIONAL_DEPARTMENTS.includes(p.departmentId)
        && departmentRoleById(p.departmentId, p.roleId))
      .slice(0, 60)
      .map((p) => ({
        id: typeof p.id === 'string' && p.id ? p.id.slice(0, 40) : `op-${ops.nextPersonSeq++}`,
        name: typeof p.name === 'string' && p.name
          ? p.name.slice(0, 40) : 'Funcionário operacional',
        departmentId: p.departmentId,
        roleId: p.roleId,
        functionId: functionOfRole(p.departmentId, p.roleId),
        areaId: areaIds.has(p.areaId) ? p.areaId : 'praca',
        productivity: clamp(finite(p.productivity, 1), 0.8, 1.25),
        expMinutes: clamp(finite(p.expMinutes), 0, 1e7),
        appearanceSeed: int(p.appearanceSeed, 0, 1e9, 0),
        hiredAt: Number.isFinite(p.hiredAt) ? Math.min(p.hiredAt, now) : now,
      }));
    if (raw.securityInfra && typeof raw.securityInfra === 'object') {
      for (const item of SECURITY_INFRA) {
        ops.securityInfra[item.id] = int(raw.securityInfra[item.id], 0, 3, 0);
      }
    }
    ops.nextOccurrenceSeq = int(raw.nextOccurrenceSeq, 1, 1e9, 1);
    ops.occurrences = (Array.isArray(raw.occurrences) ? raw.occurrences : [])
      .filter((o) => o && occurrenceTypeById(o.typeId) && areaIds.has(o.areaId))
      .slice(0, CFG.occurrences.maxActive)
      .map((o) => {
        const def = occurrenceTypeById(o.typeId);
        const severity = int(o.severity, 1, 3, def.severity);
        return {
          id: typeof o.id === 'string' && o.id ? o.id.slice(0, 60) : `ocorrencia-${ops.nextOccurrenceSeq++}`,
          typeId: def.id,
          title: def.title,
          description: def.description,
          solution: def.solution,
          departmentId: def.departmentId,
          areaId: o.areaId,
          severity,
          createdAt: Number.isFinite(o.createdAt) ? Math.min(o.createdAt, now) : now,
          resolveCost: clamp(Math.round(finite(o.resolveCost, def.baseCost) / 10) * 10, 0, 100000),
        };
      });
    ops.occurrenceCooldownUntil = Number.isFinite(raw.occurrenceCooldownUntil)
      ? clamp(raw.occurrenceCooldownUntil, 0, now + 24 * 3600000) : 0;
    ops.automation = {
      autoDistribute: raw.automation?.autoDistribute === true,
      autoResolve: raw.automation?.autoResolve === true,
      preventive: raw.automation?.preventive === true,
      budgetPerCycle: int(
        raw.automation?.budgetPerCycle, 0, CFG.automation.maxBudgetPerCycle, 3000,
      ),
    };
    ops.stats = Object.fromEntries(Object.keys(emptyStats()).map((key) => [
      key, clamp(finite(raw.stats?.[key]), 0, 1e12),
    ]));
    ops.lastTrafficPerMin = Number.isFinite(raw.lastTrafficPerMin)
      ? clamp(raw.lastTrafficPerMin, 0, 100000) : null;
    ops.lastAutomationSummary = raw.lastAutomationSummary
      && typeof raw.lastAutomationSummary === 'object'
      ? {
        at: finite(raw.lastAutomationSummary.at, now),
        spent: clamp(finite(raw.lastAutomationSummary.spent), 0, 1e9),
        message: String(raw.lastAutomationSummary.message ?? '').slice(0, 300),
      } : null;
  }
  ops.lastSyncAt = now;
  ensureAreaLevels(state, areas);
  ensureStructureLevels(state, derivedStructures(state, areas));
  reconcileOperationPeople(state, now);
  // Automação ligada antes do desbloqueio não age.
  try {
    const admin = administrationReport(state);
    if (!admin.effects.automationUnlocked) {
      ops.automation.autoDistribute = false;
      ops.automation.autoResolve = false;
      ops.automation.preventive = false;
    } else if (!admin.effects.preventiveMaintenanceUnlocked) {
      ops.automation.preventive = false;
    }
  } catch {
    // Estado parcial durante migração: automação fica como saneada.
  }
  return state.operations;
}
