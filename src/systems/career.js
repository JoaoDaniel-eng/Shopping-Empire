// Etapa 21 — evolução profissional sobre as equipes existentes.
// Não cria contratação/salário paralelos: enriquece o funcionário da loja
// (Prompt 05) e a pessoa operacional (Etapa 17) com XP, carreira,
// habilidades, treinamento, moral e turno. Efeitos entram nos cálculos
// que já existem (staffEffects, operações, reposição) com tetos.

import {
  CAREER_CONFIG, CAREER_TIERS, SKILL_TRACKS, TRAININGS,
  skillDefOf, trainingById,
} from '../data/careerConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const finite = (v, fb = 0) => (Number.isFinite(v) ? v : fb);
const round2 = (v) => Math.round(v * 100) / 100;

export function defaultCareerFields(seed = '') {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = ((hash * 31) + seed.charCodeAt(i)) >>> 0;
  return {
    xp: 0,
    careerTier: 0,
    skills: {},
    morale: CAREER_CONFIG.morale.start,
    shift: CAREER_CONFIG.shifts[hash % CAREER_CONFIG.shifts.length].id,
    training: null,
    careerHistory: [],
  };
}

/** Garante/saneia os campos de carreira de um funcionário/pessoa. */
export function sanitizeCareerFields(person, rawInput = person) {
  const raw = rawInput === person ? { ...person, skills: { ...(person.skills ?? {}) } } : rawInput;
  const defaults = defaultCareerFields(person?.id ?? person?.name ?? '');
  person.xp = clamp(finite(raw?.xp), 0, 1e7);
  person.careerTier = clamp(Math.round(finite(raw?.careerTier)), 0, CAREER_TIERS.length - 1);
  person.skills = {};
  if (raw?.skills && typeof raw.skills === 'object') {
    for (const [skillId, level] of Object.entries(raw.skills)) {
      const def = skillDefOf(skillId);
      if (def) person.skills[skillId] = clamp(Math.round(finite(level)), 0, def.maxLevel);
    }
  }
  person.morale = clamp(finite(raw?.morale, defaults.morale),
    CAREER_CONFIG.morale.min, CAREER_CONFIG.morale.max);
  person.shift = CAREER_CONFIG.shifts.some((s) => s.id === raw?.shift)
    ? raw.shift : defaults.shift;
  const training = raw?.training;
  person.training = training && trainingById(training.trainingId)
    && Number.isFinite(training.endsAt)
    ? { trainingId: training.trainingId, startedAt: finite(training.startedAt), endsAt: training.endsAt }
    : null;
  person.careerHistory = Array.isArray(raw?.careerHistory)
    ? raw.careerHistory.filter((h) => h && typeof h.label === 'string')
      .slice(-12).map((h) => ({ label: h.label.slice(0, 80), at: finite(h.at) || null }))
    : [];
  return person;
}

export function ensureCareer(person) {
  if (!person || typeof person !== 'object') return person;
  if (!Number.isFinite(person.xp) || !person.skills || typeof person.skills !== 'object') {
    return sanitizeCareerFields(person, person);
  }
  return person;
}

/** Nível profissional 1–5 pela XP (convive com o nível comprável antigo). */
export function professionalLevel(person) {
  const xp = finite(person?.xp);
  let level = 1;
  CAREER_CONFIG.xpThresholds.forEach((threshold, i) => {
    if (xp >= threshold) level = i + 1;
  });
  return level;
}

export function xpProgress(person) {
  const level = professionalLevel(person);
  const current = CAREER_CONFIG.xpThresholds[level - 1] ?? 0;
  const next = CAREER_CONFIG.xpThresholds[level] ?? null;
  return {
    level, xp: Math.floor(finite(person?.xp)),
    nextThreshold: next,
    percent: next ? clamp(((finite(person?.xp) - current) / (next - current)) * 100, 0, 100) : 100,
  };
}

export const careerTierOf = (person) => CAREER_TIERS[clamp(
  Math.round(finite(person?.careerTier)), 0, CAREER_TIERS.length - 1,
)];

export const skillCountOf = (person) => Object.values(person?.skills ?? {})
  .reduce((sum, level) => sum + clamp(Math.round(finite(level)), 0, 3), 0);

/** Trilha principal conforme função/categoria/departamento. */
export function trackForEmployee(employee, def = null) {
  if (employee?.departmentId === 'seguranca' || employee?.functionId === 'seguranca') return 'seguranca';
  if (employee?.departmentId === 'limpeza-manutencao'
    || ['limpeza', 'manutencao', 'supervisao'].includes(employee?.functionId)) return 'limpeza';
  if (employee?.role === 'supervisor' || employee?.role === 'gerente') return 'lideranca';
  if (employee?.role === 'vendedor') return 'vendas';
  if (employee?.role === 'caixa') return 'estoque';
  if (def?.category === 'alimentacao') return 'alimentacao';
  return 'atendimento';
}

export function moraleFactor(person) {
  const m = CAREER_CONFIG.morale;
  const morale = clamp(finite(person?.morale, m.start), m.min, m.max);
  if (morale <= m.start) {
    return m.productivityAtMin
      + (m.productivityAtStart - m.productivityAtMin) * ((morale - m.min) / (m.start - m.min));
  }
  return m.productivityAtStart
    + (m.productivityAtMax - m.productivityAtStart) * ((morale - m.start) / (m.max - m.start));
}

/** Efeitos somados das habilidades (com teto) por tipo de efeito. */
export function skillEffects(person) {
  const effects = {
    service: 0, ticket: 0, capacity: 0, sales: 0, satisfaction: 0,
    team: 0, restock: 0, discount: 0, operations: 0,
  };
  for (const [skillId, level] of Object.entries(person?.skills ?? {})) {
    const def = skillDefOf(skillId);
    if (!def) continue;
    effects[def.effect] = (effects[def.effect] ?? 0)
      + def.perLevel * clamp(Math.round(finite(level)), 0, def.maxLevel);
  }
  const total = Object.entries(effects)
    .filter(([key]) => key !== 'satisfaction')
    .reduce((sum, [, v]) => sum + v, 0);
  if (total > CAREER_CONFIG.skillEffectCap) {
    const scale = CAREER_CONFIG.skillEffectCap / total;
    for (const key of Object.keys(effects)) {
      if (key !== 'satisfaction') effects[key] *= scale;
    }
  }
  effects.satisfaction = clamp(effects.satisfaction, 0, 4);
  return effects;
}

/**
 * Fator de carreira do funcionário: experiência (XP) + moral + turno.
 * XP cheia vale +12% sobre o nível comprável — experiência rende, sem
 * atropelar contratação/treinamento pago.
 */
export function careerFactor(person) {
  const xpBonus = clamp(finite(person?.xp) / 1100, 0, 1) * 0.12;
  return (1 + xpBonus) * moraleFactor(person);
}

export function careerSalaryFactor(person) {
  return careerTierOf(person).salaryFactor;
}

/** Cobertura de turnos da equipe: distribuição × demanda de cada turno. */
export function shiftCoverage(roster) {
  const people = (roster ?? []).map(ensureCareer).filter(Boolean);
  const rows = CAREER_CONFIG.shifts.map((shift) => {
    const count = people.filter((p) => p.shift === shift.id).length;
    return {
      ...shift, count,
      share: people.length ? count / people.length : 0,
      ideal: Math.round(shift.demandShare * people.length),
    };
  });
  if (people.length < 3) {
    return { rows, factor: 1, bonusPercent: 0, covered: true, label: 'Equipe pequena: turno único ok' };
  }
  // Distância da distribuição ideal (0 = perfeita, ~1 = tudo num turno).
  const distance = rows.reduce(
    (sum, row) => sum + Math.abs(row.share - row.demandShare), 0,
  ) / 2;
  const bonus = CAREER_CONFIG.shiftCoverageBonusCap * (1 - distance * 2);
  const factor = 1 + clamp(bonus,
    -CAREER_CONFIG.shiftCoveragePenaltyCap, CAREER_CONFIG.shiftCoverageBonusCap);
  const missing = rows.filter((row) => row.count === 0).map((row) => row.label);
  return {
    rows, factor, bonusPercent: round2((factor - 1) * 100),
    covered: missing.length === 0,
    label: missing.length
      ? `Sem cobertura: ${missing.join(', ')}`
      : 'Todos os turnos cobertos',
  };
}

/** Sinergia: especialidades diferentes trabalhando juntas (teto +8%). */
export function teamSynergy(roster, def = null) {
  const people = (roster ?? []).map(ensureCareer).filter(Boolean);
  const tracks = new Set(people
    .filter((p) => skillCountOf(p) > 0)
    .map((p) => trackForEmployee(p, def)));
  const specialists = people.filter((p) => finite(p.careerTier) >= 3).length;
  const bonus = clamp(
    Math.max(0, tracks.size - 1) * 0.015 + specialists * 0.01,
    0, CAREER_CONFIG.synergyCap,
  );
  return {
    bonus, bonusPercent: round2(bonus * 100),
    tracks: [...tracks], specialists,
  };
}

function findPerson(state, ref) {
  // ref: { storeId, employeeId } ou { personId } (operacional)
  if (ref?.personId) {
    const person = (state.operations?.people ?? []).find((p) => p.id === ref.personId);
    return person ? { person: ensureCareer(person), store: null, def: null } : null;
  }
  const store = (state.stores ?? []).find((s) => s.id === ref?.storeId);
  const person = store?.staff?.find((e) => e.id === ref?.employeeId);
  return person ? { person: ensureCareer(person), store } : null;
}

export function trainingAvailability(state, person, training) {
  const skill = skillDefOf(training.skillId);
  const current = Math.round(finite(person?.skills?.[training.skillId]));
  if (person?.training) return { ok: false, reason: 'em-treinamento', message: 'Já está em treinamento.' };
  if (current >= skill.maxLevel) return { ok: false, reason: 'nivel-maximo', message: 'Habilidade no nível máximo.' };
  if (skill.requiresSkill && finite(person?.skills?.[skill.requiresSkill]) < 1) {
    return {
      ok: false, reason: 'requisito',
      message: `Exige ${skillDefOf(skill.requiresSkill)?.label} antes.`,
    };
  }
  if (professionalLevel(person) < training.minLevel) {
    return {
      ok: false, reason: 'experiencia',
      message: `Exige nível profissional ${training.minLevel} (atual ${professionalLevel(person)}).`,
    };
  }
  if (finite(state.stats?.mallLevel, 1) < training.mallLevel) {
    return {
      ok: false, reason: 'shopping',
      message: `Desbloqueia no nível ${training.mallLevel} do shopping.`,
    };
  }
  if (spendableMoney(state) < training.cost) {
    return { ok: false, reason: 'sem-saldo', message: 'Saldo insuficiente para o treinamento.' };
  }
  return { ok: true, skill, nextLevel: current + 1 };
}

/** Inicia treinamento: paga uma vez, conclui pelo tempo de jogo. */
export function startTraining(state, ref, trainingId, now = Date.now()) {
  const found = findPerson(state, ref);
  const training = trainingById(trainingId);
  if (!found || !training) {
    return { ok: false, reason: 'invalido', message: 'Funcionário ou treinamento não encontrado.' };
  }
  const availability = trainingAvailability(state, found.person, training);
  if (!availability.ok) return availability;
  state.stats.money = round2(Math.max(0, state.stats.money - training.cost));
  if (state.economy) {
    state.economy.totalStaffing = round2((state.economy.totalStaffing ?? 0) + training.cost);
  }
  recordFinanceEvent(state, {
    category: 'contratacoes',
    label: `Treinamento ${training.label} · ${found.person.name}`,
    amount: -training.cost, now,
  });
  found.person.training = {
    trainingId, startedAt: now,
    endsAt: now + training.durationMinutes * 60000,
  };
  found.person.morale = clamp(found.person.morale + 4,
    CAREER_CONFIG.morale.min, CAREER_CONFIG.morale.max);
  bumpCareerStats(state, 'trainingsStarted');
  return { ok: true, person: found.person, training, cost: training.cost };
}

function completeTraining(state, person, now) {
  const training = trainingById(person.training?.trainingId);
  person.training = null;
  if (!training) return null;
  const skill = skillDefOf(training.skillId);
  person.skills[training.skillId] = clamp(
    Math.round(finite(person.skills[training.skillId])) + 1, 0, skill.maxLevel,
  );
  person.xp = clamp(finite(person.xp) + training.xpReward, 0, 1e7);
  person.morale = clamp(person.morale + 3,
    CAREER_CONFIG.morale.min, CAREER_CONFIG.morale.max);
  person.careerHistory = [...(person.careerHistory ?? []),
    { label: `Treinamento concluído: ${training.label}`, at: now }].slice(-12);
  bumpCareerStats(state, 'trainingsCompleted');
  return { person, training, skillLevel: person.skills[training.skillId] };
}

export function promotionAvailability(person) {
  const nextTier = CAREER_TIERS[Math.round(finite(person?.careerTier)) + 1] ?? null;
  if (!nextTier) return { ok: false, reason: 'topo', message: 'Já está no topo da carreira.', nextTier };
  if (finite(person?.xp) < nextTier.xpRequired) {
    return {
      ok: false, reason: 'xp', nextTier,
      message: `Faltam ${Math.ceil(nextTier.xpRequired - finite(person?.xp))} XP para ${nextTier.label}.`,
    };
  }
  if (skillCountOf(person) < nextTier.skillsRequired) {
    return {
      ok: false, reason: 'habilidades', nextTier,
      message: `Exige ${nextTier.skillsRequired} níveis de habilidade (atual ${skillCountOf(person)}).`,
    };
  }
  if (nextTier.requiresLeadRole
    && !['supervisor', 'gerente'].includes(person?.role)
    && !person?.departmentId) {
    return {
      ok: false, reason: 'cargo', nextTier,
      message: 'Supervisor de carreira exige cargo de supervisor/gerente ou departamento.',
    };
  }
  if (nextTier.requiresManagerRole && person?.role !== 'gerente' && !person?.departmentId) {
    return {
      ok: false, reason: 'cargo', nextTier,
      message: 'Gerente de carreira exige cargo de gerente de loja ou departamento.',
    };
  }
  return { ok: true, nextTier };
}

export function promoteEmployee(state, ref, now = Date.now()) {
  const found = findPerson(state, ref);
  if (!found) return { ok: false, reason: 'invalido', message: 'Funcionário não encontrado.' };
  const availability = promotionAvailability(found.person);
  if (!availability.ok) return availability;
  found.person.careerTier += 1;
  found.person.morale = clamp(found.person.morale + 8,
    CAREER_CONFIG.morale.min, CAREER_CONFIG.morale.max);
  found.person.careerHistory = [...(found.person.careerHistory ?? []),
    { label: `Promoção: ${availability.nextTier.label}`, at: now }].slice(-12);
  bumpCareerStats(state, 'promotions');
  return { ok: true, person: found.person, tier: availability.nextTier };
}

export function setShift(state, ref, shiftId) {
  const found = findPerson(state, ref);
  if (!found || !CAREER_CONFIG.shifts.some((s) => s.id === shiftId)) {
    return { ok: false, reason: 'invalido', message: 'Turno inválido.' };
  }
  found.person.shift = shiftId;
  return { ok: true, person: found.person };
}

function bumpCareerStats(state, key) {
  state.career = state.career && typeof state.career === 'object' ? state.career : {};
  state.career.stats = state.career.stats && typeof state.career.stats === 'object'
    ? state.career.stats : {};
  state.career.stats[key] = Math.round(finite(state.career.stats[key])) + 1;
}

export function createCareerState() {
  return { stats: { trainingsStarted: 0, trainingsCompleted: 0, promotions: 0 } };
}

export function sanitizeCareerState(state, raw) {
  const career = createCareerState();
  if (raw?.stats && typeof raw.stats === 'object') {
    for (const key of Object.keys(career.stats)) {
      career.stats[key] = clamp(Math.round(finite(raw.stats[key])), 0, 1e9);
    }
  }
  state.career = career;
  // Funcionários de loja e pessoas operacionais ganham campos saneados;
  // save antigo deriva XP do nível comprável/expMinutes sem inventar bônus.
  for (const store of state.stores ?? []) {
    for (const employee of store.staff ?? []) {
      const hadXp = Number.isFinite(employee.xp);
      sanitizeCareerFields(employee, employee);
      if (!hadXp) {
        employee.xp = CAREER_CONFIG.xpThresholds[
          clamp(Math.round(finite(employee.level, 1)), 1, 5) - 1
        ] ?? 0;
        employee.careerTier = employee.role === 'gerente' ? 3
          : employee.role === 'supervisor' ? 2
            : employee.level >= 3 ? 1 : 0;
      }
    }
  }
  for (const person of state.operations?.people ?? []) {
    const hadXp = Number.isFinite(person.xp);
    sanitizeCareerFields(person, person);
    if (!hadXp) person.xp = clamp(finite(person.expMinutes) * 0.5, 0, 1e7);
  }
  return career;
}

/**
 * Avança XP/moral/treinamentos pelo tempo trabalhado. Chamado pelo tick
 * econômico (online) e pelo offline com minutos limitados — mesma regra,
 * sem duplicar. `activityByStoreId`: clientes/min atendidos por loja.
 */
export function processCareer(state, minutes, now = Date.now(), activityByStoreId = {}) {
  const completed = [];
  if (!(minutes > 0)) return { completed };
  const mentoredStores = new Set();
  for (const store of state.stores ?? []) {
    if ((store.staff ?? []).some((e) => finite(e.skills?.mentoria) > 0)) {
      mentoredStores.add(store.id);
    }
  }
  const advance = (person, activity, mentorBonus = 1) => {
    ensureCareer(person);
    person.xp = clamp(
      finite(person.xp)
        + CAREER_CONFIG.xpPerMinuteWorked * minutes * clamp(activity, 0.25, 1.6) * mentorBonus,
      0, 1e7,
    );
    // Moral deriva ao equilíbrio conforme salário/carga: equipe enxuta com
    // muita fila cansa; equipe folgada e treinada anima. Sem queda livre.
    const equilibrium = clamp(68 + (activity < 0.7 ? 6 : activity > 1.25 ? -10 : 0)
      + skillCountOf(person) * 2 + finite(person.careerTier) * 2, 45, 92);
    const drift = clamp((equilibrium - person.morale) * CAREER_CONFIG.morale.driftPerMinute * minutes,
      -2, 2);
    person.morale = clamp(person.morale + drift,
      CAREER_CONFIG.morale.min, CAREER_CONFIG.morale.max);
    if (person.training && now >= person.training.endsAt) {
      const done = completeTraining(state, person, now);
      if (done) completed.push(done);
    }
  };
  for (const store of state.stores ?? []) {
    const activity = activityByStoreId[store.id] ?? 0.8;
    for (const employee of store.staff ?? []) {
      advance(employee, activity, mentoredStores.has(store.id) ? 1.25 : 1);
    }
  }
  for (const person of state.operations?.people ?? []) {
    advance(person, 0.85);
  }
  return { completed };
}

/** Relatório de pessoas para o painel (lojas + operacionais). */
export function careerReport(state) {
  const rows = [];
  for (const store of state.stores ?? []) {
    for (const employee of store.staff ?? []) {
      ensureCareer(employee);
      rows.push({
        ref: { storeId: store.id, employeeId: employee.id },
        person: employee, place: store.id, placeKind: 'loja',
        track: trackForEmployee(employee),
      });
    }
  }
  for (const person of state.operations?.people ?? []) {
    ensureCareer(person);
    rows.push({
      ref: { personId: person.id }, person,
      place: person.departmentId, placeKind: 'departamento',
      track: trackForEmployee(person),
    });
  }
  const moraleAvg = rows.length
    ? rows.reduce((sum, r) => sum + finite(r.person.morale, 68), 0) / rows.length : 68;
  return {
    rows,
    headcount: rows.length,
    moraleAvg: round2(moraleAvg),
    inTraining: rows.filter((r) => r.person.training).length,
    promotionReady: rows.filter((r) => promotionAvailability(r.person).ok).length,
    stats: state.career?.stats ?? createCareerState().stats,
    tracks: SKILL_TRACKS,
    trainings: TRAININGS,
  };
}
