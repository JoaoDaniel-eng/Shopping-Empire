// ─────────────────────────────────────────────────────────────────────────────
// Sistema de funcionários, gerentes e automação (Prompt 05) — lógica pura.
//
// Cada loja tem um quadro individual (`instance.staff`): funcionários com
// id, nome, função, nível e salário. As cinco funções têm efeitos distintos
// e reais na economia (staffEffects agrega; economy.js aplica):
// atendente = velocidade, vendedor = ticket, caixa = capacidade,
// supervisor = produtividade da equipe, gerente = desempenho geral +
// especialidade. Equipe com as 5 funções = loja automatizada (bônus).
//
// Contratar/evoluir deduz do saldo e registra no livro-caixa
// (economy.totalStaffing); demitir libera a vaga e corta o salário, sem
// reembolso. Nada aqui conhece Three.js nem DOM — a HUD mostra candidatos,
// projeções e quadro; quem decide é este módulo. As projeções de impacto
// (simular a economia antes/depois) ficam em economy.js: projectStaffChange.
// ─────────────────────────────────────────────────────────────────────────────

import { storeDefById } from '../data/catalog.js';
import { ECONOMY_CONFIG } from '../data/economyConfig.js';
import {
  MANAGER_CANDIDATES, STAFF_CONFIG, STAFF_NAMES, STAFF_ROLES,
  managerDefById, staffRoleById,
} from '../data/staffConfig.js';
import { effectiveMallLevel, mallStaffSlotBonus } from './progression.js';
import { brandOf, sizeOf } from '../data/commercialConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';
import {
  careerFactor, careerSalaryFactor, defaultCareerFields, ensureCareer,
  sanitizeCareerFields, shiftCoverage, skillEffects, teamSynergy,
} from './career.js';

const round2 = (v) => Math.round(v * 100) / 100;
const round10 = (v) => Math.round(v / 10) * 10;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** Hash simples e estável de texto (nomes/aparência determinísticos). */
export function hashText(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = ((hash * 31) + text.charCodeAt(i)) >>> 0;
  return hash;
}

/** Vagas de equipe da loja (cresce com o nível dela e do shopping). */
export function maxStaffFor(def, storeLevel = 1, config = STAFF_CONFIG, mallLevel = 1) {
  // Porte (Etapa 18): loja grande/âncora tem mais vagas e teto maior —
  // ninguém perde vaga que já tinha (o bônus só soma).
  const size = sizeOf(brandOf(def.id).size);
  const slots = def.staffBase + config.slots.extraSlots + size.slotBonus
    + Math.max(0, storeLevel - 1) * config.slots.slotsPerStoreLevel
    + mallStaffSlotBonus(mallLevel);
  const cap = Math.max(config.slots.maxSlots, def.staffBase + size.slotBonus + config.slots.extraSlots + 8);
  return Math.min(cap, slots);
}

/** Limite por função conforme o porte (âncora precisa de equipe grande). */
export function roleLimitFor(def, role) {
  const sizeId = brandOf(def?.id).size;
  if (sizeId === 'ancora') {
    return role.roleLimit + (role.id === 'atendente' ? 6 : role.id === 'gerente' ? 0 : 3);
  }
  if (sizeId === 'grande') {
    return role.roleLimit + (role.id === 'atendente' ? 3 : role.id === 'gerente' || role.id === 'supervisor' ? 0 : 2);
  }
  return role.roleLimit;
}

/** Multiplicador de atributo pelo nível (com bônus de marco 3/5). */
export function effectScale(level, config = STAFF_CONFIG) {
  const lvl = clamp(Math.round(level) || 1, 1, config.progression.maxLevel);
  let scale = 1 + config.progression.attributePerLevel * (lvl - 1);
  for (const [milestone, bonus] of Object.entries(config.progression.milestoneBonus)) {
    if (lvl >= Number(milestone)) scale += bonus;
  }
  return scale;
}

/** Multiplicador de salário pelo nível (cresce menos que o atributo). */
export function salaryScale(level, config = STAFF_CONFIG) {
  const lvl = clamp(Math.round(level) || 1, 1, config.progression.maxLevel);
  return 1 + config.progression.salaryPerLevel * (lvl - 1);
}

/** Custo para subir do nível atual para o próximo (progressivo). */
export function upgradeCostFor(employee, config = STAFF_CONFIG) {
  const role = staffRoleById(employee.role);
  if (!role || employee.level >= config.progression.maxLevel) return null;
  const base = employee.role === 'gerente'
    ? (managerDefById(employee.managerId)?.hireCost ?? role.hireCost)
    : role.hireCost;
  const factor = config.progression.upgradeCostBase
    + config.progression.upgradeCostStep * (employee.level - 1);
  return round10(base * factor);
}

/** Salário/min de um funcionário na loja (categoria × função × nível). */
export function employeeSalary(employee, def, config = ECONOMY_CONFIG) {
  const role = staffRoleById(employee.role);
  if (!role || !def) return 0;
  const categorySalary = config.categories[def.category].salaryPerEmployeePerMin;
  const managerFactor = employee.role === 'gerente'
    ? (managerDefById(employee.managerId)?.salaryFactor ?? 1)
    : 1;
  // Etapa 21: promoção de carreira sobe o salário (uma vez só, aqui).
  return categorySalary * role.salaryMultiplier * salaryScale(employee.level)
    * managerFactor * careerSalaryFactor(employee);
}

/** Força do bônus de um gerente nomeado (1 para funcionários comuns). */
const strengthOf = (employee) => (employee.role === 'gerente'
  ? (managerDefById(employee.managerId)?.strength ?? 1)
  : 1);

/**
 * Efeitos agregados da equipe de uma loja — é isto que a economia aplica.
 * Devolve contagens, pesos de atendimento/produtividade, bônus percentuais,
 * salários e o status de automação (equipe completa).
 */
export function staffEffects(roster, def, config = ECONOMY_CONFIG, staffConfig = STAFF_CONFIG) {
  const effects = {
    headcount: 0,
    roleCounts: Object.fromEntries(STAFF_ROLES.map((r) => [r.id, 0])),
    serviceWeight: 0, // × atendimento por funcionário da categoria
    productivityWeight: 0, // em relação à equipe base (produtividade)
    ticketBonus: 0, // vendedor + gerente de vendas
    capacityBonus: 0, // caixa + gerente (geral/capacidade) + automação
    serviceBonus: 0, // gerente (geral/atendimento)
    teamBonus: 0, // supervisor + gerente de equipe (produtividade)
    salesBonus: 0, // gerente (geral) + automação
    salariesPerMin: 0,
    automationComplete: false,
    automationSalesBonus: 0,
    automationCapacityBonus: 0,
    hasManager: false,
    managerName: null,
  };
  for (const employee of roster ?? []) {
    const role = staffRoleById(employee.role);
    if (!role) continue;
    ensureCareer(employee);
    const skills = skillEffects(employee);
    const scale = effectScale(employee.level, staffConfig) * strengthOf(employee)
      * careerFactor(employee);
    effects.headcount += 1;
    effects.roleCounts[role.id] += 1;
    effects.serviceWeight += role.serviceWeight * scale;
    effects.productivityWeight += role.productivityWeight * scale;
    effects.salariesPerMin += employeeSalary(employee, def, config);
    effects.ticketBonus += skills.ticket;
    effects.capacityBonus += skills.capacity;
    effects.serviceBonus += skills.service;
    effects.salesBonus += skills.sales;
    effects.teamBonus += skills.team;
    effects.satisfactionBonus = (effects.satisfactionBonus ?? 0) + skills.satisfaction;
    if (role.ticketBonus) effects.ticketBonus += role.ticketBonus * scale;
    if (role.capacityBonus) effects.capacityBonus += role.capacityBonus * scale;
    if (role.teamBonus) effects.teamBonus += role.teamBonus * scale;
    if (role.salesBonus) effects.salesBonus += role.salesBonus * scale;
    if (role.serviceBonus) effects.serviceBonus += role.serviceBonus * scale;
    if (employee.role === 'gerente') {
      effects.hasManager = true;
      effects.managerName = employee.name;
      const specialty = staffConfig.managerSpecialties[employee.specialty];
      if (specialty?.ticketBonus) effects.ticketBonus += specialty.ticketBonus * scale;
      if (specialty?.serviceBonus) effects.serviceBonus += specialty.serviceBonus * scale;
      if (specialty?.capacityBonus) effects.capacityBonus += specialty.capacityBonus * scale;
      if (specialty?.teamBonus) effects.teamBonus += specialty.teamBonus * scale;
    }
  }
  // Etapa 21: sinergia de especialidades + cobertura de turnos (tetos).
  const synergy = teamSynergy(roster, def);
  const coverage = shiftCoverage(roster);
  effects.synergy = synergy;
  effects.shiftCoverage = coverage;
  effects.salesBonus += synergy.bonus;
  effects.serviceWeight *= coverage.factor;
  effects.satisfactionBonus = Math.min(4, effects.satisfactionBonus ?? 0);
  effects.automationComplete = STAFF_ROLES.every((r) => effects.roleCounts[r.id] >= 1);
  if (effects.automationComplete) {
    effects.automationSalesBonus = staffConfig.automation.salesBonus;
    effects.automationCapacityBonus = staffConfig.automation.capacityBonus;
    effects.salesBonus += effects.automationSalesBonus;
    effects.capacityBonus += effects.automationCapacityBonus;
  }
  return effects;
}

/** Composição sensata da equipe base por tamanho/categoria da loja. */
export function baseComposition(def) {
  switch (def.staffBase) {
    case 2: return ['vendedor', 'caixa'];
    case 3: return def.category === 'alimentacao'
      ? ['atendente', 'atendente', 'caixa']
      : ['atendente', 'vendedor', 'caixa'];
    case 4: return ['atendente', 'atendente', 'vendedor', 'caixa'];
    case 5: return ['atendente', 'atendente', 'atendente', 'vendedor', 'caixa'];
    case 6: return ['atendente', 'atendente', 'atendente', 'vendedor', 'vendedor', 'caixa'];
    default: {
      const pattern = ['atendente', 'caixa', 'vendedor', 'atendente', 'vendedor', 'caixa'];
      return Array.from({ length: def.staffBase }, (_, i) => pattern[i % pattern.length]);
    }
  }
}

function makeEmployee(id, name, role, level = 1, extra = {}) {
  return {
    id, name, role,
    level: clamp(Math.round(level) || 1, 1, STAFF_CONFIG.progression.maxLevel),
    managerId: extra.managerId ?? null,
    specialty: extra.specialty ?? null,
    hiredAt: extra.hiredAt ?? null,
    // Etapa 21: carreira nasce junto (XP do nível inicial, turno distribuído).
    ...defaultCareerFields(id),
    xp: [0, 120, 320, 650, 1100][clamp(Math.round(level) || 1, 1, 5) - 1],
    careerTier: role === 'gerente' ? 3 : role === 'supervisor' ? 2 : level >= 3 ? 1 : 0,
  };
}

/** Equipe base individual de uma loja (abertura/migração da contagem antiga). */
export function baseRoster(def, storeId) {
  const offset = hashText(def.id) % STAFF_NAMES.length;
  return baseComposition(def).map((role, i) => makeEmployee(
    `${storeId}-equipe-${i + 1}`,
    STAFF_NAMES[(offset + i * 7) % STAFF_NAMES.length],
    role,
  ));
}

/**
 * Quadro a partir de uma contagem legada (`employees` dos Prompts 03):
 * mesma composição base quando a contagem é a base; senão, padrão de
 * funções repetido até a contagem (saneamento limita às vagas depois).
 */
export function rosterForCount(def, count, storeId) {
  const total = Math.max(0, Math.round(count) || 0);
  if (total === def.staffBase) return baseRoster(def, storeId);
  const pattern = ['atendente', 'caixa', 'vendedor', 'atendente', 'vendedor', 'caixa'];
  const offset = hashText(def.id) % STAFF_NAMES.length;
  return Array.from({ length: total }, (_, i) => makeEmployee(
    `${storeId}-equipe-${i + 1}`,
    STAFF_NAMES[(offset + i * 7) % STAFF_NAMES.length],
    pattern[i % pattern.length],
  ));
}

/** Quadro da instância, convertendo a contagem legada quando preciso. */
export function rosterForInstance(instance, def) {
  if (Array.isArray(instance.staff)) return instance.staff;
  return rosterForCount(def, instance.employees ?? def.staffBase, instance.id);
}

/**
 * Saneia um quadro vindo do save: função/gerente válidos, nível 1–5,
 * limites por função e vagas respeitados, ids únicos. Devolve null se
 * `rawStaff` não for uma lista (save antigo → converter a contagem).
 */
export function sanitizeRoster(rawStaff, def, storeLevel, storeId, mallLevel = 1) {
  if (!Array.isArray(rawStaff)) return null;
  const maxStaff = maxStaffFor(def, storeLevel, STAFF_CONFIG, mallLevel);
  const roster = [];
  const roleCounts = {};
  const seenIds = new Set();
  for (const raw of rawStaff) {
    if (!raw || typeof raw !== 'object') continue;
    const role = staffRoleById(raw.role);
    if (!role) continue;
    if (roster.length >= maxStaff) break;
    if ((roleCounts[role.id] ?? 0) >= roleLimitFor(def, role)) continue;
    let managerId = null;
    let specialty = null;
    if (role.id === 'gerente') {
      const manager = managerDefById(raw.managerId);
      if (!manager) continue; // gerente sem identidade válida não entra
      managerId = manager.id;
      specialty = manager.specialty;
    }
    let id = typeof raw.id === 'string' && raw.id ? raw.id : `${storeId}-equipe-${roster.length + 1}`;
    if (seenIds.has(id)) id = `${id}-${roster.length + 1}`;
    seenIds.add(id);
    roleCounts[role.id] = (roleCounts[role.id] ?? 0) + 1;
    const employee = makeEmployee(
      id,
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 40)
        : STAFF_NAMES[hashText(id) % STAFF_NAMES.length],
      role.id,
      Number.isFinite(raw.level) ? raw.level : 1,
      {
        managerId,
        specialty,
        hiredAt: Number.isFinite(raw.hiredAt) && raw.hiredAt > 0 ? raw.hiredAt : null,
      },
    );
    // Etapa 21: campos de carreira do save (ou derivados do nível antigo).
    if (Number.isFinite(raw.xp) || raw.skills) sanitizeCareerFields(employee, raw);
    roster.push(employee);
  }
  return roster;
}

/** A função já desbloqueou com o nº de lojas abertas? */
export function isRoleUnlocked(role, state) {
  return (state.stores?.length ?? 0) >= role.unlockStores;
}

export function roleRequirementLabel(role) {
  return role.unlockStores <= 1
    ? 'Disponível desde o início'
    : `Tenha ${role.unlockStores} lojas abertas`;
}

/** Gerentes já contratados em alguma loja (não podem duplicar). */
export function hiredManagerIds(state) {
  const ids = new Set();
  for (const store of state.stores ?? []) {
    for (const employee of store.staff ?? []) {
      if (employee.role === 'gerente' && employee.managerId) ids.add(employee.managerId);
    }
  }
  return ids;
}

function candidateHireCost(role, level) {
  const factor = level > 1 ? STAFF_CONFIG.progression.experiencedHireCostFactor : 1;
  return round10(role.hireCost * factor);
}

/**
 * Candidatos disponíveis: 2 por função comum (nível 1 e experiente nível 2,
 * nomes determinísticos pela sequência de contratações) + gerentes nomeados
 * ainda não contratados. O custo/salário exibidos são os da loja escolhida.
 */
export function candidatePool(state) {
  const seq = Math.max(1, Math.round(state.nextStaffSeq) || 1);
  const candidates = [];
  STAFF_ROLES.filter((r) => r.id !== 'gerente').forEach((role, roleIndex) => {
    [1, 2].forEach((level, slot) => {
      const nameIndex = (seq * 11 + roleIndex * 17 + slot * 29) % STAFF_NAMES.length;
      candidates.push({
        candidateId: `cand-${role.id}-${seq}-${slot}`,
        name: STAFF_NAMES[nameIndex],
        role: role.id,
        level,
        managerId: null,
        specialty: null,
        hireCost: candidateHireCost(role, level),
        experienced: level > 1,
      });
    });
  });
  const hired = hiredManagerIds(state);
  for (const manager of MANAGER_CANDIDATES) {
    if (hired.has(manager.id)) continue;
    const level = clamp(
      Math.round(state.managerLevels?.[manager.id]) || manager.level,
      1, STAFF_CONFIG.progression.maxLevel,
    );
    candidates.push({
      candidateId: `cand-gerente-${manager.id}`,
      name: manager.name,
      role: 'gerente',
      level,
      managerId: manager.id,
      specialty: manager.specialty,
      hireCost: round10(manager.hireCost * (1 + 0.25 * Math.max(0, level - manager.level))),
      experienced: level > 1,
      manager,
    });
  }
  return candidates;
}

const findStore = (state, storeId) => (state.stores ?? []).find((s) => s.id === storeId) ?? null;

function syncHeadcount(store) {
  store.employees = store.staff.length;
}

function chargeStaffing(state, cost, label = 'Contratação/treinamento', now = Date.now()) {
  state.stats.money = round2(Math.max(0, state.stats.money - cost));
  if (state.economy) {
    state.economy.totalStaffing = round2((state.economy.totalStaffing ?? 0) + cost);
  }
  recordFinanceEvent(state, {
    category: 'contratacoes', label, amount: -cost, now,
  });
}

/**
 * Valida contratar `candidateId` para a loja. Devolve { ok, candidate } ou
 * { ok: false, reason, message } com mensagem exibível ao jogador.
 */
export function validateHire(state, storeId, candidateId) {
  const store = findStore(state, storeId);
  if (!store) return { ok: false, reason: 'loja-invalida', message: 'Loja não encontrada.' };
  const def = storeDefById(store.typeId);
  const candidate = candidatePool(state).find((c) => c.candidateId === candidateId);
  if (!candidate) {
    return { ok: false, reason: 'candidato-indisponivel', message: 'Este candidato não está mais disponível.' };
  }
  const role = staffRoleById(candidate.role);
  if (!isRoleUnlocked(role, state)) {
    return {
      ok: false, reason: 'bloqueado',
      message: `${role.label} desbloqueia com ${role.unlockStores} lojas abertas (você tem ${state.stores.length}).`,
    };
  }
  const roster = rosterForInstance(store, def);
  const maxStaff = maxStaffFor(def, store.level, STAFF_CONFIG, effectiveMallLevel(state));
  if (roster.length >= maxStaff) {
    return {
      ok: false, reason: 'sem-vaga',
      message: `${def.name} está com o quadro cheio (${roster.length}/${maxStaff}). Demita alguém ou suba o nível da loja.`,
    };
  }
  const roleCount = roster.filter((e) => e.role === role.id).length;
  if (roleCount >= roleLimitFor(def, role)) {
    return {
      ok: false, reason: 'limite-funcao',
      message: `${def.name} já tem o máximo de ${role.plural.toLowerCase()} (${roleLimitFor(def, role)}).`,
    };
  }
  if (spendableMoney(state) < candidate.hireCost) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente para contratar ${candidate.name}.`,
    };
  }
  return { ok: true, candidate, store, def };
}

/** Contrata o candidato para a loja: deduz, registra e ocupa a vaga. */
export function hireCandidate(state, storeId, candidateId, now = Date.now()) {
  const validation = validateHire(state, storeId, candidateId);
  if (!validation.ok) return validation;
  const { candidate, store } = validation;
  if (!Array.isArray(store.staff)) store.staff = rosterForInstance(store, validation.def);
  const seq = Math.max(1, Math.round(state.nextStaffSeq) || 1);
  const employee = makeEmployee(
    `func-${seq}`, candidate.name, candidate.role, candidate.level,
    { managerId: candidate.managerId, specialty: candidate.specialty, hiredAt: now },
  );
  chargeStaffing(state, candidate.hireCost, `Contratação de ${candidate.name} (${validation.def.name})`, now);
  store.staff.push(employee);
  syncHeadcount(store);
  state.nextStaffSeq = seq + 1;
  return { ok: true, employee, candidate, cost: candidate.hireCost, store };
}

/** Demite um funcionário: libera a vaga, corta o salário, sem reembolso. */
export function fireEmployee(state, storeId, employeeId) {
  const store = findStore(state, storeId);
  if (!store) return { ok: false, reason: 'loja-invalida', message: 'Loja não encontrada.' };
  const def = storeDefById(store.typeId);
  if (!Array.isArray(store.staff)) store.staff = rosterForInstance(store, def);
  const index = store.staff.findIndex((e) => e.id === employeeId);
  if (index < 0) return { ok: false, reason: 'nao-encontrado', message: 'Funcionário não encontrado nesta loja.' };
  const [employee] = store.staff.splice(index, 1);
  syncHeadcount(store);
  if (employee.role === 'gerente' && employee.managerId) {
    // O gerente volta ao mercado no nível em que estava.
    state.managerLevels = { ...(state.managerLevels ?? {}), [employee.managerId]: employee.level };
  }
  return { ok: true, employee, store };
}

/** Sobe o nível de um funcionário/gerente, com custo progressivo. */
export function upgradeEmployee(state, storeId, employeeId) {
  const store = findStore(state, storeId);
  if (!store) return { ok: false, reason: 'loja-invalida', message: 'Loja não encontrada.' };
  const def = storeDefById(store.typeId);
  if (!Array.isArray(store.staff)) store.staff = rosterForInstance(store, def);
  const employee = store.staff.find((e) => e.id === employeeId);
  if (!employee) return { ok: false, reason: 'nao-encontrado', message: 'Funcionário não encontrado nesta loja.' };
  const cost = upgradeCostFor(employee);
  if (cost === null) {
    return { ok: false, reason: 'nivel-maximo', message: `${employee.name} já está no nível máximo (${STAFF_CONFIG.progression.maxLevel}).` };
  }
  if (spendableMoney(state) < cost) {
    return { ok: false, reason: 'sem-saldo', message: `Saldo insuficiente para evoluir ${employee.name}.` };
  }
  chargeStaffing(state, cost, `Treinamento de ${employee.name} (${def.name})`);
  employee.level += 1;
  if (employee.role === 'gerente' && employee.managerId) {
    state.managerLevels = { ...(state.managerLevels ?? {}), [employee.managerId]: employee.level };
  }
  return { ok: true, employee, cost, store };
}

/** Resumo da equipe de uma loja para painéis (quadro, vagas, salários). */
export function storeStaffSummary(state, store) {
  const def = storeDefById(store.typeId);
  const roster = rosterForInstance(store, def);
  const effects = staffEffects(roster, def);
  return {
    storeId: store.id,
    typeId: def.id,
    name: def.name,
    kind: def.kind,
    roster,
    headcount: roster.length,
    maxStaff: maxStaffFor(def, store.level, STAFF_CONFIG, effectiveMallLevel(state)),
    vacancies: Math.max(
      0,
      maxStaffFor(def, store.level, STAFF_CONFIG, effectiveMallLevel(state)) - roster.length,
    ),
    salariesPerMin: effects.salariesPerMin,
    roleCounts: effects.roleCounts,
    automationComplete: effects.automationComplete,
    automationSalesBonus: effects.automationSalesBonus,
    hasManager: effects.hasManager,
    managerName: effects.managerName,
    effects,
  };
}
