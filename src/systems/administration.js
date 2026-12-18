// ─────────────────────────────────────────────────────────────────────────────
// Administração, departamentos e gestão automatizada (Etapa 15) — lógica
// pura e testável.
//
// Oito departamentos do shopping inteiro, separados das equipes/gerentes de
// loja do Prompt 05. Cada departamento tem demanda derivada do tamanho real
// do complexo (lojas, categorias, setores, andares, atrações e quadro das
// lojas), capacidade vinda da equipe/gestor/melhorias, eficiência 0–100,
// salários/custo operacional próprios e um efeito real com teto.
//
// Integridade econômica: este módulo calcula custos e efeitos; quem cobra
// por minuto é economy.js (salários e operação entram uma única vez no
// livro-caixa e, por consequência, nos ganhos offline). Contratações,
// melhorias e resolução de problemas são gastos únicos registrados em
// economy.totalAdministration. Automação só age com o jogo aberto, dentro
// do orçamento/vagas definidos pelo jogador, e nunca contrata gestor nem
// compra melhoria sozinha.
// ─────────────────────────────────────────────────────────────────────────────

import { storeDefById } from '../data/catalog.js';
import { attractionMetaOf } from '../data/entertainmentConfig.js';
import {
  ADMINISTRATION_CONFIG, DEPARTMENTS, departmentById,
  departmentManagerById, departmentRoleById, departmentUpgradeById,
  managersForDepartment,
} from '../data/administrationConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';

const CFG = ADMINISTRATION_CONFIG;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round2 = (v) => Math.round(v * 100) / 100;
const finite = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const int = (v, min, max, fallback = min) => clamp(Math.round(finite(v, fallback)), min, max);

const emptyDepartment = () => ({
  activated: false,
  unlockedAt: null,
  managerId: null,
  managerLevel: 0,
  staff: {},
  upgrades: {},
  automation: { enabled: false, targetEfficiency: 80, budget: 3000, maxHires: 2 },
  lowEfficiencySince: null,
  problemCooldownUntil: 0,
});

const emptyStats = () => ({
  departmentHires: 0,
  managerHires: 0,
  managerUpgrades: 0,
  upgradesBought: 0,
  problemsAppeared: 0,
  problemsResolved: 0,
  problemsAutoResolved: 0,
  automationHires: 0,
  automationSpent: 0,
  automationRuns: 0,
});

/** Estado administrativo de uma partida nova: três departamentos básicos. */
export function createAdministrationState(now = Date.now()) {
  const departments = {};
  for (const def of DEPARTMENTS) departments[def.id] = emptyDepartment();
  for (const id of ['administracao', 'seguranca', 'limpeza-manutencao']) {
    const def = departmentById(id);
    departments[id].activated = true;
    departments[id].unlockedAt = now;
    departments[id].staff = { [def.roles[0].id]: 1 };
  }
  return {
    departments,
    managerLevels: {},
    problems: [],
    stats: emptyStats(),
    lastAutomationAt: now,
    lastProblemCheckAt: now,
    lastAutomationSummary: null,
    lastReturnSummary: null,
  };
}

function reputationScoreOf(state) {
  const persisted = Number(state?.reputation?.score);
  if (Number.isFinite(persisted)) return clamp(persisted, 0, 100);
  const legacy = Number(state?.stats?.reputation);
  return Number.isFinite(legacy) && legacy > 5 ? clamp(legacy, 0, 100) : 0;
}

function structuralMetrics(state) {
  const stores = (state?.stores ?? []).filter((s) => storeDefById(s.typeId));
  const categories = new Set(stores.map((s) => storeDefById(s.typeId).category));
  const storeEmployees = stores.reduce(
    (sum, s) => sum + (Array.isArray(s.staff) ? s.staff.length : finite(s.employees)),
    0,
  );
  return {
    stores: stores.length,
    categories: categories.size,
    sectors: (state?.expansionsUnlocked ?? []).length,
    floors: int(state?.architecture?.floorsUnlocked, 0, 3, 0),
    attractions: stores.filter((s) => attractionMetaOf(s.typeId)).length,
    storeEmployees,
    mallLevel: int(state?.stats?.mallLevel, 1, 99, 1),
    reputation: reputationScoreOf(state),
    money: spendableMoney(state),
  };
}

/** Requisitos e progresso de desbloqueio de um departamento. */
export function departmentUnlockStatus(state, departmentId) {
  const def = departmentById(departmentId);
  if (!def) return null;
  const metrics = structuralMetrics(state);
  const req = def.unlock;
  const checks = [
    { id: 'mallLevel', label: `shopping nível ${req.mallLevel}`, current: metrics.mallLevel, target: req.mallLevel },
    { id: 'reputation', label: `reputação ${req.reputation}`, current: Math.round(metrics.reputation), target: req.reputation },
    { id: 'stores', label: `${req.stores} loja(s) aberta(s)`, current: metrics.stores, target: req.stores },
    { id: 'sectors', label: `${req.sectors} setor(es) desbloqueado(s)`, current: metrics.sectors, target: req.sectors },
  ].filter((check) => check.target > 0);
  const activated = Boolean(state?.administration?.departments?.[departmentId]?.activated);
  const requirementsMet = checks.every((check) => check.current >= check.target);
  return {
    departmentId,
    unlocked: activated || requirementsMet,
    activated,
    requirementsMet,
    checks,
    missing: checks.filter((check) => check.current < check.target),
    requirementText: checks.map((check) => check.label).join(' · '),
    metrics,
  };
}

function demandFor(def, metrics) {
  const d = def.demand;
  return round2(
    d.base
    + d.perStore * metrics.stores
    + d.perSector * metrics.sectors
    + d.perFloor * metrics.floors
    + d.perAttraction * metrics.attractions
    + d.perCategory * metrics.categories
    + d.perStoreEmployee * metrics.storeEmployees,
  );
}

function upgradeLevels(deptState) {
  return deptState?.upgrades ?? {};
}

function vacancyFor(def, deptState, metrics) {
  const upgradeVacancies = def.upgrades.reduce(
    (sum, upgrade) => sum + finite(upgradeLevels(deptState)[upgrade.id]) * upgrade.vacancyPerLevel,
    0,
  );
  return int(
    def.vacancyBase + Math.floor(metrics.stores / 3) + metrics.sectors
      + metrics.floors * 2 + upgradeVacancies,
    def.vacancyBase, 24, def.vacancyBase,
  );
}

function roleCapFor(def, role, vacancy) {
  const index = def.roles.findIndex((r) => r.id === role.id);
  if (index === 0) return vacancy;
  if (index === 1) return Math.max(1, Math.ceil(vacancy * 0.55));
  return Math.max(1, Math.ceil(vacancy * 0.35));
}

function managerLevelFor(state, deptState, managerDef) {
  if (!managerDef) return 0;
  return int(
    Math.max(
      finite(deptState?.managerLevel),
      finite(state?.administration?.managerLevels?.[managerDef.id]),
      managerDef.level,
    ),
    1, CFG.maxManagerLevel, managerDef.level,
  );
}

export function departmentManagerSalary(managerDef, level) {
  if (!managerDef) return 0;
  return round2(managerDef.salaryPerMin * (1 + Math.max(0, level - managerDef.level) * 0.12));
}

export function departmentManagerUpgradeCost(managerDef, level) {
  if (!managerDef || level >= CFG.maxManagerLevel) return null;
  return Math.round(managerDef.hireCost * 0.45 * (1.55 ** Math.max(0, level - 1)) / 10) * 10;
}

function managerCapacity(managerDef, level) {
  if (!managerDef) return 0;
  const quality = 1
    + (managerDef.attributes.expertise - 75) / 250
    + (managerDef.attributes.leadership - 75) / 500
    + (level - 1) * 0.035;
  return (0.72 + level * 0.13 + managerDef.attributes.expertise / 220)
    * clamp(quality, 0.94, 1.22);
}

function managerBonusPercent(managerDef, level) {
  if (!managerDef) return 0;
  return round2((managerCapacity(managerDef, level) / 1.25 - 1) * 100);
}

function departmentRaw(state, def, metrics) {
  const deptState = state?.administration?.departments?.[def.id] ?? emptyDepartment();
  const unlock = departmentUnlockStatus(state, def.id);
  const demand = demandFor(def, metrics);
  const vacancy = vacancyFor(def, deptState, metrics);
  const staffRows = def.roles.map((roleDef) => {
    const count = int(deptState.staff?.[roleDef.id], 0, 30, 0);
    return {
      ...roleDef,
      count,
      cap: roleCapFor(def, roleDef, vacancy),
      capacityTotal: round2(count * roleDef.capacity),
      salaryTotalPerMin: round2(count * roleDef.salaryPerMin),
    };
  });
  const headcount = staffRows.reduce((sum, row) => sum + row.count, 0);
  const staffCapacity = staffRows.reduce((sum, row) => sum + row.capacityTotal, 0);
  const qualification = headcount
    ? staffRows.reduce((sum, row) => sum + row.count * row.qualification, 0) / headcount
    : 0;
  const managerDef = departmentManagerById(deptState.managerId);
  const managerLevel = managerLevelFor(state, deptState, managerDef);
  const upgradeRows = def.upgrades.map((upgradeDef) => {
    const level = int(upgradeLevels(deptState)[upgradeDef.id], 0, CFG.maxUpgradeLevel, 0);
    return {
      ...upgradeDef,
      level,
      nextCost: level >= CFG.maxUpgradeLevel
        ? null
        : Math.round(upgradeDef.baseCost * (upgradeDef.costGrowth ** level) / 10) * 10,
    };
  });
  const upgradeMultiplier = 1 + upgradeRows.reduce(
    (sum, row) => sum + row.level * row.capacityBonusPerLevel, 0,
  );
  const problemReduction = clamp(upgradeRows.reduce(
    (sum, row) => sum + row.level * row.problemReductionPerLevel, 0,
  ), 0, 0.55);
  const capacity = deptState.activated
    ? (staffCapacity + managerCapacity(managerDef, managerLevel)) * upgradeMultiplier
    : 0;
  const coverage = demand > 0 ? capacity / demand : 0;
  const rawEfficiency = deptState.activated
    ? clamp((coverage / (coverage + 0.38)) * 100, 0, 100)
    : 0;
  const teamSalaries = staffRows.reduce((sum, row) => sum + row.salaryTotalPerMin, 0);
  const managerSalary = deptState.activated
    ? departmentManagerSalary(managerDef, managerLevel)
    : 0;
  const operatingPerMin = deptState.activated
    ? def.operating.base + def.operating.perEmployee * headcount
      + upgradeRows.reduce((sum, row) => sum + row.level * row.operatingPerLevel, 0)
    : 0;
  return {
    def, deptState, unlock, demand, vacancy, staffRows, headcount,
    staffCapacity, qualification, managerDef, managerLevel, upgradeRows,
    upgradeMultiplier, problemReduction, capacity, coverage, rawEfficiency,
    teamSalaries, managerSalary, operatingPerMin,
  };
}

const normalized = (efficiency, activated) => (activated
  ? clamp((efficiency - CFG.effects.neutralEfficiency) / 38, -1, 1)
  : 0);

function effectTextFor(def, efficiency, activated, effects) {
  if (!activated) return 'Departamento ainda não desbloqueado — nenhum custo nem efeito.';
  const pct = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
  const points = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ponto(s)`;
  switch (def.id) {
    case 'administracao':
      return `Coordenação ${points(effects.coordinationPoints)} de eficiência nos outros departamentos; automação ${effects.automationUnlocked ? 'liberada' : 'ainda em preparo'}.`;
    case 'seguranca':
      return `Satisfação ${points(effects.securitySatisfaction)} e reputação ${points(effects.securityReputation)}; cobertura atual ${Math.round(efficiency)}%.`;
    case 'limpeza-manutencao':
      return `Satisfação ${points(effects.cleaningSatisfaction)} e custo de manutenção ${pct(effects.maintenanceExpenseFactor - 1)} no total com o financeiro.`;
    case 'atendimento':
      return `Satisfação ${points(effects.customerSatisfaction)} e reclamações sob controle conforme a cobertura.`;
    case 'marketing':
      return `Popularidade ${points(effects.marketingPopularity)} e potencial de visitantes ${pct(effects.marketingTrafficApprox)}. Campanhas ficam na Central de Marketing (aba Marketing).`;
    case 'financeiro':
      return `Despesas operacionais e de manutenção ${pct(effects.financeExpenseFactor - 1)} pelo controle financeiro.`;
    case 'recursos-humanos':
      return `Capacidade dos departamentos ${pct(effects.hrCapacityFactor - 1)} e desconto de contratação de ${Math.round(effects.hrHireDiscount * 100)}%.`;
    case 'operacoes':
      return `Vendas de lojas e atrações ${pct(effects.operationsSalesFactor - 1)} pela produtividade operacional.`;
    default:
      return '';
  }
}

/**
 * Relatório completo da administração. Não muta o estado: departamentos que
 * atingiram os requisitos mas ainda não foram ativados aparecem como
 * desbloqueáveis; syncAdministration faz a ativação com equipe mínima.
 */
export function administrationReport(state, options = {}) {
  const metrics = structuralMetrics(state);
  const rawById = new Map(DEPARTMENTS.map((def) => [def.id, departmentRaw(state, def, metrics)]));
  const adminRaw = rawById.get('administracao');
  const hrRaw = rawById.get('recursos-humanos');
  const coordinationPoints = CFG.effects.coordinationEfficiencyCap
    * normalized(adminRaw.rawEfficiency, adminRaw.deptState.activated);
  const hrCapacityFactor = 1 + CFG.effects.hrCapacityCap
    * normalized(hrRaw.rawEfficiency, hrRaw.deptState.activated);
  const activeProblems = Array.isArray(state?.administration?.problems)
    ? state.administration.problems
    : [];
  const problemByDepartment = new Map(activeProblems.map((p) => [p.departmentId, p]));

  const departments = DEPARTMENTS.map((def) => {
    const raw = rawById.get(def.id);
    const activated = Boolean(raw.deptState.activated);
    const adjustedCapacity = raw.capacity * (def.id === 'recursos-humanos' ? 1 : hrCapacityFactor);
    const adjustedCoverage = raw.demand > 0 ? adjustedCapacity / raw.demand : 0;
    let efficiency = activated
      ? clamp((adjustedCoverage / (adjustedCoverage + 0.38)) * 100, 0, 100)
      : 0;
    if (activated && def.id !== 'administracao') {
      efficiency = clamp(efficiency + coordinationPoints, 0, 100);
    }
    const problem = problemByDepartment.get(def.id) ?? null;
    const efficiencyBeforeProblem = efficiency;
    if (problem) {
      efficiency = clamp(
        efficiency - CFG.problemEfficiencyPenalty * clamp(finite(problem.severity, 1), 1, 3),
        0, 100,
      );
    }
    const salariesPerMin = round2(raw.teamSalaries + raw.managerSalary);
    const totalCostPerMin = round2(salariesPerMin + raw.operatingPerMin);
    return {
      ...def,
      activated,
      unlocked: raw.unlock.unlocked,
      requirementsMet: raw.unlock.requirementsMet,
      unlockChecks: raw.unlock.checks,
      missingRequirements: raw.unlock.missing,
      requirementText: raw.unlock.requirementText,
      demand: raw.demand,
      capacity: round2(adjustedCapacity),
      rawCapacity: round2(raw.capacity),
      coverage: round2(adjustedCoverage),
      coveragePercent: Math.round(adjustedCoverage * 100),
      efficiency: round2(efficiency),
      efficiencyBeforeProblem: round2(efficiencyBeforeProblem),
      status: !activated
        ? (raw.unlock.requirementsMet ? 'pronto para abrir' : 'bloqueado')
        : efficiency >= 82 ? 'excelente'
          : efficiency >= 70 ? 'saudável'
            : efficiency >= 58 ? 'apertado' : 'sobrecarregado',
      headcount: raw.headcount,
      vacancy: raw.vacancy,
      vacanciesFree: Math.max(0, raw.vacancy - raw.headcount),
      qualification: round2(raw.qualification * 100),
      staff: raw.staffRows,
      manager: raw.managerDef ? {
        ...raw.managerDef,
        level: raw.managerLevel,
        salaryPerMin: raw.managerSalary,
        bonusPercent: managerBonusPercent(raw.managerDef, raw.managerLevel),
        upgradeCost: departmentManagerUpgradeCost(raw.managerDef, raw.managerLevel),
        specializationTier: raw.managerLevel >= 5 ? 'assinatura'
          : raw.managerLevel >= 4 ? 'controle de custos'
            : raw.managerLevel >= 3 ? 'prevenção de problemas'
              : raw.managerLevel >= 2 ? 'liderança ampliada' : 'especialidade base',
      } : null,
      upgrades: raw.upgradeRows.map((row) => ({
        ...row,
        canAfford: row.nextCost !== null && metrics.money >= row.nextCost,
      })),
      upgradeLevelTotal: raw.upgradeRows.reduce((sum, row) => sum + row.level, 0),
      problemReduction: raw.problemReduction,
      teamSalariesPerMin: round2(raw.teamSalaries),
      managerSalaryPerMin: round2(raw.managerSalary),
      salariesPerMin,
      operatingPerMin: round2(raw.operatingPerMin),
      totalCostPerMin,
      automation: { ...raw.deptState.automation },
      problemDefinition: def.problem,
      problem,
    };
  });

  const byId = Object.fromEntries(departments.map((d) => [d.id, d]));
  const s = Object.fromEntries(departments.map((d) => [
    d.id, normalized(d.efficiency, d.activated),
  ]));
  const satisfactionParts = {
    cleaning: CFG.effects.cleaningSatisfactionCap * s['limpeza-manutencao'],
    security: CFG.effects.securitySatisfactionCap * s.seguranca,
    customer: CFG.effects.customerSatisfactionCap * s.atendimento,
    general: CFG.effects.generalSatisfactionCap * s.administracao,
  };
  const satisfactionBonus = clamp(
    Object.values(satisfactionParts).reduce((sum, v) => sum + v, 0),
    -CFG.effects.totalSatisfactionCap, CFG.effects.totalSatisfactionCap,
  );
  const maintenanceOnlyFactor = 1 - CFG.effects.maintenanceExpenseCap * s['limpeza-manutencao'];
  const financeExpenseFactor = 1 - CFG.effects.financeExpenseCap * s.financeiro;
  const automationUnlocked = metrics.mallLevel >= CFG.automationUnlockMallLevel
    && byId.administracao.activated && byId.administracao.efficiency >= 50;
  const preventiveMaintenanceUnlocked = automationUnlocked && (
    metrics.mallLevel >= 5
    || (byId['limpeza-manutencao'].upgrades
      .find((u) => u.id === 'manutencao-preventiva')?.level ?? 0) >= 1
  );
  const distributionUnlocked = automationUnlocked && (
    byId['recursos-humanos'].activated
    || (byId.administracao.upgrades
      .find((u) => u.id === 'automacao-administrativa')?.level ?? 0) >= 2
  );
  const effects = {
    satisfactionBonus: round2(satisfactionBonus),
    satisfactionParts: Object.fromEntries(
      Object.entries(satisfactionParts).map(([k, v]) => [k, round2(v)]),
    ),
    cleaningSatisfaction: round2(satisfactionParts.cleaning),
    securitySatisfaction: round2(satisfactionParts.security),
    customerSatisfaction: round2(satisfactionParts.customer),
    securityReputation: round2(CFG.effects.securityReputationCap * s.seguranca),
    marketingPopularity: round2(CFG.effects.marketingPopularityCap * s.marketing),
    marketingTrafficApprox: round2(CFG.effects.marketingPopularityCap * s.marketing * 0.0045),
    operationsSalesFactor: round2(1 + CFG.effects.operationsSalesCap * s.operacoes),
    maintenanceOnlyFactor: round2(maintenanceOnlyFactor),
    financeExpenseFactor: round2(financeExpenseFactor),
    maintenanceExpenseFactor: round2(clamp(
      maintenanceOnlyFactor * financeExpenseFactor,
      CFG.effects.combinedExpenseFactorMin, CFG.effects.combinedExpenseFactorMax,
    )),
    operationalExpenseFactor: round2(clamp(
      financeExpenseFactor,
      CFG.effects.combinedExpenseFactorMin, CFG.effects.combinedExpenseFactorMax,
    )),
    hrCapacityFactor: round2(hrCapacityFactor),
    hrHireDiscount: round2(Math.max(0, CFG.effects.hrHireDiscountCap * s['recursos-humanos'])),
    hrHireSurcharge: round2(Math.max(0, 0.08 * -s['recursos-humanos'])),
    coordinationPoints: round2(coordinationPoints),
    offlineEfficiencyBonus: round2(clamp(
      (byId.administracao.efficiency >= 75 ? 0.015 : 0)
        + (byId['recursos-humanos'].efficiency >= 75 ? 0.015 : 0),
      0, CFG.effects.offlineEfficiencyCap,
    )),
    automationUnlocked,
    preventiveMaintenanceUnlocked,
    distributionUnlocked,
  };
  const signedPoints = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}`;
  const signedPercent = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
  for (const dept of departments) {
    dept.effectText = effectTextFor(dept, dept.efficiency, dept.activated, effects);
    const eff = `${Math.round(dept.efficiency)}/100`;
    const coverage = `${dept.coveragePercent}% da demanda`;
    const valuesByDepartment = {
      administracao: [
        `${signedPoints(effects.coordinationPoints)} pts`,
        effects.automationUnlocked ? 'liberada' : 'em preparo',
        `${activeProblems.length} problema(s) ativo(s)`,
      ],
      seguranca: [eff, coverage, `${signedPoints(effects.securitySatisfaction)} pts`],
      'limpeza-manutencao': [
        `${signedPoints(effects.cleaningSatisfaction)} pts`,
        coverage,
        signedPercent(effects.maintenanceExpenseFactor - 1),
      ],
      atendimento: [
        dept.efficiency >= 70 ? 'sob controle' : dept.efficiency >= 58 ? 'apertadas' : 'altas',
        coverage,
        `${signedPoints(effects.customerSatisfaction)} pts`,
      ],
      marketing: [
        signedPercent(effects.marketingTrafficApprox),
        `${signedPoints(effects.marketingPopularity)} pts`,
        eff,
      ],
      financeiro: [
        signedPercent(effects.financeExpenseFactor - 1),
        coverage,
        eff,
      ],
      'recursos-humanos': [
        effects.hrHireDiscount > 0
          ? `−${Math.round(effects.hrHireDiscount * 100)}%`
          : effects.hrHireSurcharge > 0
            ? `+${Math.round(effects.hrHireSurcharge * 100)}%` : 'sem ajuste',
        `${Math.round(dept.qualification)}/100`,
        `${dept.headcount}/${dept.vacancy} vagas`,
      ],
      operacoes: [
        signedPercent(effects.operationsSalesFactor - 1),
        coverage,
        `${metrics.stores} loja(s)`,
      ],
    };
    const values = valuesByDepartment[dept.id] ?? [eff, coverage, eff];
    dept.indicatorValues = dept.indicators.map((label, index) => ({
      label,
      value: dept.activated ? values[index] : '—',
    }));
  }

  const activatedDepartments = departments.filter((d) => d.activated);
  const totals = {
    departmentsUnlocked: activatedDepartments.length,
    departmentsTotal: departments.length,
    employees: activatedDepartments.reduce((sum, d) => sum + d.headcount, 0),
    managers: activatedDepartments.filter((d) => d.manager).length,
    averageEfficiency: activatedDepartments.length
      ? round2(activatedDepartments.reduce((sum, d) => sum + d.efficiency, 0)
        / activatedDepartments.length)
      : 0,
    salariesPerMin: round2(activatedDepartments.reduce((sum, d) => sum + d.salariesPerMin, 0)),
    teamSalariesPerMin: round2(activatedDepartments.reduce(
      (sum, d) => sum + d.teamSalariesPerMin, 0,
    )),
    managerSalariesPerMin: round2(activatedDepartments.reduce(
      (sum, d) => sum + d.managerSalaryPerMin, 0,
    )),
    operatingPerMin: round2(activatedDepartments.reduce((sum, d) => sum + d.operatingPerMin, 0)),
    totalCostPerMin: round2(activatedDepartments.reduce((sum, d) => sum + d.totalCostPerMin, 0)),
    problems: activeProblems.length,
    upgrades: activatedDepartments.reduce((sum, d) => sum + d.upgradeLevelTotal, 0),
  };
  if (Number.isFinite(options.grossPerMin) && options.grossPerMin > 0) {
    totals.costShareOfGrossPercent = round2(
      (totals.totalCostPerMin / options.grossPerMin) * 100,
    );
  }

  const employedManagerIds = new Set(activatedDepartments
    .map((d) => d.manager?.id).filter(Boolean));
  const managerMarket = DEPARTMENTS.flatMap((def) => managersForDepartment(def.id)
    .map((candidate) => {
      const dept = byId[def.id];
      const level = int(Math.max(
        candidate.level,
        finite(state?.administration?.managerLevels?.[candidate.id]),
      ), 1, CFG.maxManagerLevel, candidate.level);
      const employedHere = dept.manager?.id === candidate.id;
      const employedElsewhere = employedManagerIds.has(candidate.id) && !employedHere;
      const hireCost = discountedHireCost(state, candidate.hireCost, effects);
      return {
        ...candidate,
        departmentName: def.name,
        departmentColor: def.color,
        level,
        salaryPerMin: departmentManagerSalary(candidate, level),
        bonusPercent: managerBonusPercent(candidate, level),
        hireCost,
        baseHireCost: candidate.hireCost,
        employedHere,
        employedElsewhere,
        departmentUnlocked: dept.activated,
        canHire: dept.activated && !employedHere && !employedElsewhere
          && metrics.money >= hireCost,
        blockReason: !dept.activated ? 'Departamento bloqueado'
          : employedHere ? 'Já comanda este departamento'
            : employedElsewhere ? 'Já trabalha em outro departamento'
              : metrics.money < hireCost ? 'Sem saldo' : null,
      };
    }));

  const recommendations = [];
  for (const dept of departments) {
    if (!dept.activated && dept.requirementsMet) {
      recommendations.push({
        departmentId: dept.id, kind: 'unlock',
        title: `${dept.name} pronto para abrir`,
        detail: 'A equipe mínima entra automaticamente ao sincronizar a administração.',
      });
    } else if (dept.activated && dept.problem) {
      recommendations.push({
        departmentId: dept.id, kind: 'problem',
        title: dept.problem.title,
        detail: dept.problem.solution,
      });
    } else if (dept.activated && dept.efficiency < 62 && dept.vacanciesFree > 0) {
      const roleDef = dept.staff[0];
      recommendations.push({
        departmentId: dept.id, kind: 'hire',
        title: `Reforçar ${dept.shortName}`,
        detail: `Eficiência ${Math.round(dept.efficiency)}/100 para demanda ${dept.demand}; um ${roleDef.label.toLowerCase()} custa ${roleDef.hireCost} e salário de ${roleDef.salaryPerMin}/min.`,
      });
    } else if (dept.activated && !dept.manager && dept.efficiency < 78) {
      recommendations.push({
        departmentId: dept.id, kind: 'manager',
        title: `Gestor para ${dept.shortName}`,
        detail: 'Um gestor especializado aumenta capacidade e reduz problemas.',
      });
    }
  }
  if (!automationUnlocked && metrics.mallLevel < CFG.automationUnlockMallLevel) {
    recommendations.push({
      departmentId: 'administracao', kind: 'automation',
      title: 'Automação administrativa em preparo',
      detail: `Libera no shopping nível ${CFG.automationUnlockMallLevel}, com a administração eficiente.`,
    });
  }

  return {
    metrics,
    departments,
    byId,
    totals,
    effects,
    problems: activeProblems.map((problem) => ({
      ...problem,
      departmentName: byId[problem.departmentId]?.name ?? problem.departmentId,
      departmentColor: byId[problem.departmentId]?.color ?? '#2e7d7b',
    })),
    managerMarket,
    recommendations: recommendations.slice(0, 8),
    automation: {
      unlocked: automationUnlocked,
      preventiveMaintenanceUnlocked,
      distributionUnlocked,
      cycleMs: CFG.automationCycleMs,
      lastRunAt: state?.administration?.lastAutomationAt ?? null,
      lastSummary: state?.administration?.lastAutomationSummary ?? null,
      returnSummary: state?.administration?.lastReturnSummary ?? null,
    },
    stats: { ...emptyStats(), ...(state?.administration?.stats ?? {}) },
    money: metrics.money,
  };
}

/** Efeitos/custos usados pela economia, reputação e satisfação. */
export function administrationEffects(state) {
  const report = administrationReport(state);
  return {
    ...report.effects,
    departments: report.departments,
    totals: report.totals,
    salariesPerMin: report.totals.salariesPerMin,
    operatingPerMin: report.totals.operatingPerMin,
    totalCostPerMin: report.totals.totalCostPerMin,
    employees: report.totals.employees,
    averageEfficiency: report.totals.averageEfficiency,
    problems: report.problems,
  };
}

function discountedHireCost(state, baseCost, effects = null) {
  const fx = effects ?? administrationReport(state).effects;
  const factor = 1 - fx.hrHireDiscount + fx.hrHireSurcharge;
  return Math.max(10, Math.round(baseCost * factor / 10) * 10);
}

function ensureAdministration(state, now = Date.now()) {
  if (!state.administration || typeof state.administration !== 'object') {
    state.administration = createAdministrationState(now);
  }
  if (!state.administration.departments) state.administration.departments = {};
  for (const def of DEPARTMENTS) {
    if (!state.administration.departments[def.id]) {
      state.administration.departments[def.id] = emptyDepartment();
    }
  }
  if (!Array.isArray(state.administration.problems)) state.administration.problems = [];
  if (!state.administration.stats) state.administration.stats = emptyStats();
  if (!state.administration.managerLevels) state.administration.managerLevels = {};
  return state.administration;
}

function charge(state, cost, label = 'Administração do shopping', category = 'contratacoes') {
  state.stats.money = round2(Math.max(0, finite(state.stats.money) - cost));
  if (state.economy) {
    state.economy.totalAdministration = round2(
      finite(state.economy.totalAdministration) + cost,
    );
  }
  recordFinanceEvent(state, { category, label, amount: -cost });
}

function fail(reason, message, extra = {}) {
  return { ok: false, reason, message, ...extra };
}

function grantMinimalTeam(state, def, now) {
  const deptState = state.administration.departments[def.id];
  const metrics = structuralMetrics(state);
  const demand = demandFor(def, metrics);
  const vacancy = vacancyFor(def, deptState, metrics);
  const [basic, mid, senior] = def.roles;
  let seniorCount = demand >= 6.2 ? 1 : 0;
  let midCount = demand >= 3.6 ? 1 : 0;
  if (demand >= 8.5) midCount = 2;
  const target = demand * 0.88;
  const covered = seniorCount * senior.capacity + midCount * mid.capacity;
  let basicCount = demand < 2
    ? 1
    : Math.max(1, Math.ceil((target - covered) / basic.capacity));
  while (basicCount + midCount + seniorCount > vacancy && basicCount > 1) basicCount -= 1;
  while (basicCount + midCount + seniorCount > vacancy && midCount > 0) midCount -= 1;
  deptState.staff = {};
  if (basicCount) deptState.staff[basic.id] = basicCount;
  if (midCount) deptState.staff[mid.id] = midCount;
  if (seniorCount) deptState.staff[senior.id] = seniorCount;
  deptState.activated = true;
  deptState.unlockedAt = now;
  return basicCount + midCount + seniorCount;
}

/** Ativa departamentos que atingiram os requisitos, com equipe mínima. */
export function syncAdministrationUnlocks(state, now = Date.now()) {
  ensureAdministration(state, now);
  const notices = [];
  for (const def of DEPARTMENTS) {
    const deptState = state.administration.departments[def.id];
    if (deptState.activated) continue;
    const status = departmentUnlockStatus(state, def.id);
    if (!status.requirementsMet) continue;
    const headcount = grantMinimalTeam(state, def, now);
    notices.push({
      type: 'department-unlocked',
      departmentId: def.id,
      message: `Novo departamento: ${def.name}! Equipe mínima de ${headcount} pessoa(s) já trabalhando; veja em Funcionários → Administração.`,
    });
  }
  return notices;
}

function problemResolveCost(state, def, severity = 1) {
  const metrics = structuralMetrics(state);
  return Math.round((450 + metrics.stores * 90 + metrics.sectors * 180
    + metrics.floors * 350) * severity / 10) * 10;
}

/**
 * Sincroniza desbloqueios, problemas leves e automação com o jogo aberto.
 * Problemas só surgem após eficiência baixa sustentada, no máximo três por
 * vez e um por departamento; recuperar a eficiência resolve sem custo.
 */
export function syncAdministration(state, now = Date.now(), options = {}) {
  ensureAdministration(state, now);
  const notices = [...syncAdministrationUnlocks(state, now)];
  let report = administrationReport(state);
  const admin = state.administration;

  // Problemas resolvidos pela recuperação real da eficiência.
  const remaining = [];
  for (const problem of admin.problems) {
    const dept = report.byId[problem.departmentId];
    if (dept && dept.efficiencyBeforeProblem >= 72) {
      admin.stats.problemsAutoResolved += 1;
      admin.departments[problem.departmentId].problemCooldownUntil = now + CFG.problemCooldownMs;
      notices.push({
        type: 'problem-auto-resolved',
        departmentId: problem.departmentId,
        message: `${problem.title} foi resolvido pela equipe de ${dept.name}.`,
      });
    } else {
      remaining.push(problem);
    }
  }
  admin.problems = remaining;

  // Marca eficiência baixa sustentada; cria no máximo um problema por sync.
  const candidates = [];
  for (const dept of report.departments) {
    if (!dept.activated) continue;
    const deptState = admin.departments[dept.id];
    if (dept.efficiency < CFG.problemEfficiencyThreshold) {
      if (!deptState.lowEfficiencySince) deptState.lowEfficiencySince = now;
      const grace = dept.efficiency < 40 ? CFG.problemGraceMs / 3 : CFG.problemGraceMs;
      const already = admin.problems.some((p) => p.departmentId === dept.id);
      if (!already && admin.problems.length < CFG.maxProblems
        && now - deptState.lowEfficiencySince >= grace
        && now >= finite(deptState.problemCooldownUntil)) {
        candidates.push(dept);
      }
    } else if (dept.efficiency >= 66) {
      deptState.lowEfficiencySince = null;
    }
  }
  if (candidates.length && options.createProblems !== false) {
    candidates.sort((a, b) => a.efficiency - b.efficiency);
    const dept = candidates[0];
    const severity = dept.efficiency < 38 ? 3 : dept.efficiency < 50 ? 2 : 1;
    const problem = {
      id: `${dept.problemDefinition.id}-${now}`,
      departmentId: dept.id,
      typeId: dept.problemDefinition.id,
      title: dept.problemDefinition.title,
      cause: dept.problemDefinition.cause,
      solution: dept.problemDefinition.solution,
      severity,
      createdAt: now,
      resolveCost: problemResolveCost(state, dept, severity),
    };
    admin.problems.push(problem);
    admin.stats.problemsAppeared += 1;
    notices.push({
      type: 'problem',
      departmentId: dept.id,
      problem,
      message: `Administração: ${problem.title}. ${problem.solution}`,
    });
  }

  const automation = runAdministrationAutomation(state, now, {
    force: Boolean(options.forceAutomation),
  });
  if (automation.hires?.length || automation.resolvedProblems?.length) {
    notices.push({
      type: 'automation',
      message: automation.message,
      automation,
    });
  }
  admin.lastProblemCheckAt = now;
  report = administrationReport(state);
  return { notices, report, automation };
}

export function hireDepartmentStaff(state, departmentId, roleId, now = Date.now()) {
  ensureAdministration(state, now);
  syncAdministrationUnlocks(state, now);
  const def = departmentById(departmentId);
  const roleDef = departmentRoleById(departmentId, roleId);
  if (!def || !roleDef) return fail('inexistente', 'Departamento ou cargo inexistente.');
  const report = administrationReport(state);
  const dept = report.byId[departmentId];
  if (!dept.activated) return fail('bloqueado', `${def.name} ainda não foi desbloqueado.`);
  const row = dept.staff.find((r) => r.id === roleId);
  if (dept.headcount >= dept.vacancy) return fail('sem-vaga', `${def.name} está com todas as vagas preenchidas.`);
  if (row.count >= row.cap) return fail('limite-cargo', `Limite de ${roleDef.plural.toLowerCase()} atingido neste tamanho de shopping.`);
  const cost = discountedHireCost(state, roleDef.hireCost, report.effects);
  if (spendableMoney(state) < cost) {
    return fail('sem-saldo', `Saldo insuficiente para contratar: faltam R$ ${Math.ceil(cost - spendableMoney(state)).toLocaleString('pt-BR')}.`, { cost });
  }
  const before = dept.efficiency;
  charge(state, cost, `Contratação no departamento ${def.name}`);
  const deptState = state.administration.departments[departmentId];
  deptState.staff[roleId] = finite(deptState.staff[roleId]) + 1;
  state.administration.stats.departmentHires += 1;
  const after = administrationReport(state).byId[departmentId];
  return {
    ok: true, departmentId, roleId, cost,
    efficiencyBefore: before, efficiencyAfter: after.efficiency,
    message: `${roleDef.label} contratado(a) para ${def.name}: eficiência ${Math.round(before)} → ${Math.round(after.efficiency)}/100.`,
  };
}

export function fireDepartmentStaff(state, departmentId, roleId, now = Date.now()) {
  ensureAdministration(state, now);
  const def = departmentById(departmentId);
  const roleDef = departmentRoleById(departmentId, roleId);
  if (!def || !roleDef) return fail('inexistente', 'Departamento ou cargo inexistente.');
  const deptState = state.administration.departments[departmentId];
  if (!deptState.activated || finite(deptState.staff?.[roleId]) <= 0) {
    return fail('sem-funcionario', `Não há ${roleDef.label.toLowerCase()} para demitir em ${def.name}.`);
  }
  const before = administrationReport(state).byId[departmentId].efficiency;
  deptState.staff[roleId] -= 1;
  if (deptState.staff[roleId] <= 0) delete deptState.staff[roleId];
  const after = administrationReport(state).byId[departmentId].efficiency;
  return {
    ok: true, departmentId, roleId,
    efficiencyBefore: before, efficiencyAfter: after,
    message: `${roleDef.label} demitido(a) de ${def.name}; salário cortado e vaga liberada.`,
  };
}

export function hireDepartmentManager(state, managerId, now = Date.now()) {
  ensureAdministration(state, now);
  syncAdministrationUnlocks(state, now);
  const candidate = departmentManagerById(managerId);
  if (!candidate) return fail('inexistente', 'Gestor inexistente.');
  const def = departmentById(candidate.departmentId);
  const report = administrationReport(state);
  const dept = report.byId[candidate.departmentId];
  if (!dept.activated) return fail('bloqueado', `${def.name} ainda não foi desbloqueado.`);
  const employedElsewhere = report.departments.some(
    (d) => d.id !== candidate.departmentId && d.manager?.id === managerId,
  );
  if (employedElsewhere) return fail('ja-contratado', `${candidate.name} já comanda outro departamento.`);
  if (dept.manager?.id === managerId) return fail('ja-contratado', `${candidate.name} já comanda ${def.name}.`);
  const cost = discountedHireCost(state, candidate.hireCost, report.effects);
  if (spendableMoney(state) < cost) {
    return fail('sem-saldo', `Saldo insuficiente para contratar ${candidate.name}.`, { cost });
  }
  const deptState = state.administration.departments[candidate.departmentId];
  const replaced = dept.manager ? { ...dept.manager } : null;
  if (replaced) {
    state.administration.managerLevels[replaced.id] = replaced.level;
  }
  charge(state, cost, `Contratação de gestor: ${candidate.name}`);
  const level = int(Math.max(
    candidate.level,
    finite(state.administration.managerLevels[managerId]),
  ), 1, CFG.maxManagerLevel, candidate.level);
  deptState.managerId = managerId;
  deptState.managerLevel = level;
  state.administration.managerLevels[managerId] = level;
  state.administration.stats.managerHires += 1;
  const after = administrationReport(state).byId[candidate.departmentId];
  return {
    ok: true, managerId, departmentId: candidate.departmentId, cost, level,
    replaced,
    efficiencyBefore: dept.efficiency, efficiencyAfter: after.efficiency,
    message: replaced
      ? `${candidate.name} substituiu ${replaced.name} em ${def.name} (nível ${level}).`
      : `${candidate.name} assumiu ${def.name} como ${candidate.title.toLowerCase()} (nível ${level}).`,
  };
}

export function upgradeDepartmentManager(state, departmentId, now = Date.now()) {
  ensureAdministration(state, now);
  const def = departmentById(departmentId);
  if (!def) return fail('inexistente', 'Departamento inexistente.');
  const report = administrationReport(state);
  const dept = report.byId[departmentId];
  if (!dept.manager) return fail('sem-gestor', `${def.name} está sem gestor para evoluir.`);
  const cost = dept.manager.upgradeCost;
  if (cost === null) return fail('nivel-maximo', `${dept.manager.name} já está no nível máximo.`);
  if (spendableMoney(state) < cost) return fail('sem-saldo', 'Saldo insuficiente para evoluir o gestor.', { cost });
  charge(state, cost, `Treinamento do gestor ${dept.manager.name} (${def.name})`);
  const deptState = state.administration.departments[departmentId];
  deptState.managerLevel = dept.manager.level + 1;
  state.administration.managerLevels[dept.manager.id] = deptState.managerLevel;
  state.administration.stats.managerUpgrades += 1;
  const after = administrationReport(state).byId[departmentId];
  return {
    ok: true, departmentId, cost, level: deptState.managerLevel,
    efficiencyBefore: dept.efficiency, efficiencyAfter: after.efficiency,
    message: `${dept.manager.name} subiu para o nível ${deptState.managerLevel}: especialização ampliada em ${def.name}.`,
  };
}

export function fireDepartmentManager(state, departmentId, now = Date.now()) {
  ensureAdministration(state, now);
  const def = departmentById(departmentId);
  if (!def) return fail('inexistente', 'Departamento inexistente.');
  const dept = administrationReport(state).byId[departmentId];
  if (!dept.manager) return fail('sem-gestor', `${def.name} já está sem gestor.`);
  const deptState = state.administration.departments[departmentId];
  state.administration.managerLevels[dept.manager.id] = dept.manager.level;
  deptState.managerId = null;
  deptState.managerLevel = 0;
  return {
    ok: true, departmentId, managerId: dept.manager.id,
    message: `${dept.manager.name} foi demitido(a) de ${def.name}; o nível dele(a) fica preservado se voltar.`,
  };
}

export function buyDepartmentUpgrade(state, departmentId, upgradeId, now = Date.now()) {
  ensureAdministration(state, now);
  syncAdministrationUnlocks(state, now);
  const def = departmentById(departmentId);
  const upgradeDef = departmentUpgradeById(departmentId, upgradeId);
  if (!def || !upgradeDef) return fail('inexistente', 'Melhoria inexistente.');
  const dept = administrationReport(state).byId[departmentId];
  if (!dept.activated) return fail('bloqueado', `${def.name} ainda não foi desbloqueado.`);
  const row = dept.upgrades.find((u) => u.id === upgradeId);
  if (row.nextCost === null) return fail('nivel-maximo', `${upgradeDef.name} já está no nível máximo.`);
  if (spendableMoney(state) < row.nextCost) {
    return fail('sem-saldo', `Saldo insuficiente para ${upgradeDef.name}.`, { cost: row.nextCost });
  }
  charge(state, row.nextCost, `Melhoria de departamento: ${upgradeDef.name}`, 'melhorias');
  const deptState = state.administration.departments[departmentId];
  deptState.upgrades[upgradeId] = row.level + 1;
  state.administration.stats.upgradesBought += 1;
  const after = administrationReport(state).byId[departmentId];
  return {
    ok: true, departmentId, upgradeId, cost: row.nextCost, level: row.level + 1,
    efficiencyBefore: dept.efficiency, efficiencyAfter: after.efficiency,
    message: `${upgradeDef.name} nível ${row.level + 1} instalada em ${def.name}.`,
  };
}

export function resolveAdministrationProblem(state, problemId, now = Date.now(), options = {}) {
  ensureAdministration(state, now);
  const index = state.administration.problems.findIndex((p) => p.id === problemId);
  if (index < 0) return fail('inexistente', 'Problema não encontrado (talvez a equipe já tenha resolvido).');
  const problem = state.administration.problems[index];
  const cost = Math.round(problem.resolveCost * finite(options.costFactor, 1) / 10) * 10;
  if (spendableMoney(state) < cost) return fail('sem-saldo', 'Saldo insuficiente para resolver agora.', { cost });
  charge(state, cost, 'Resolução de problema operacional', 'operacional');
  state.administration.problems.splice(index, 1);
  state.administration.stats.problemsResolved += 1;
  const deptState = state.administration.departments[problem.departmentId];
  deptState.problemCooldownUntil = now + CFG.problemCooldownMs;
  deptState.lowEfficiencySince = null;
  return {
    ok: true, problem, cost,
    message: `${problem.title} resolvido por R$ ${cost.toLocaleString('pt-BR')}. Reforçar a equipe evita repetir.`,
  };
}

export function setDepartmentAutomation(state, departmentId, settings, now = Date.now()) {
  ensureAdministration(state, now);
  const def = departmentById(departmentId);
  if (!def) return fail('inexistente', 'Departamento inexistente.');
  const report = administrationReport(state);
  const dept = report.byId[departmentId];
  if (!dept.activated) return fail('bloqueado', `${def.name} ainda não foi desbloqueado.`);
  const current = state.administration.departments[departmentId].automation;
  const next = {
    enabled: settings?.enabled === undefined ? Boolean(current.enabled) : Boolean(settings.enabled),
    targetEfficiency: int(settings?.targetEfficiency ?? current.targetEfficiency, 60, 95, 80),
    budget: int(settings?.budget ?? current.budget, 0, CFG.automationMaxBudget, 3000),
    maxHires: int(settings?.maxHires ?? current.maxHires, 0, CFG.automationMaxHiresPerCycle, 2),
  };
  if (next.enabled && !report.effects.automationUnlocked) {
    return fail(
      'automacao-bloqueada',
      `Automação libera no shopping nível ${CFG.automationUnlockMallLevel}, com a administração geral eficiente.`,
    );
  }
  state.administration.departments[departmentId].automation = next;
  return {
    ok: true, departmentId, automation: next,
    message: next.enabled
      ? `Automação de ${def.name} ligada: meta ${next.targetEfficiency}/100, até ${next.maxHires} contratação(ões) e R$ ${next.budget.toLocaleString('pt-BR')} por ciclo.`
      : `Automação de ${def.name} desligada.`,
  };
}

/**
 * Um ciclo de automação (jogo aberto). Contrata apenas equipe comum, dentro
 * de vagas/orçamento/meta definidos; manutenção preventiva pode resolver o
 * problema de limpeza/manutenção com desconto se estiver liberada.
 */
export function runAdministrationAutomation(state, now = Date.now(), options = {}) {
  ensureAdministration(state, now);
  const admin = state.administration;
  const due = now - finite(admin.lastAutomationAt, now) >= CFG.automationCycleMs;
  if (!due && !options.force) return { ok: true, skipped: true, hires: [], spent: 0 };
  admin.lastAutomationAt = now;
  let report = administrationReport(state);
  if (!report.effects.automationUnlocked) {
    return { ok: true, skipped: true, reason: 'bloqueada', hires: [], spent: 0 };
  }
  const hires = [];
  const resolvedProblems = [];
  let spent = 0;
  const departments = [...report.departments]
    .filter((d) => d.activated && d.automation.enabled)
    .sort((a, b) => a.efficiency - b.efficiency);

  for (const initialDept of departments) {
    let dept = administrationReport(state).byId[initialDept.id];
    let deptSpent = 0;
    let deptHires = 0;
    const budget = dept.automation.budget;
    const maxHires = dept.automation.maxHires;

    if (dept.id === 'limpeza-manutencao'
      && report.effects.preventiveMaintenanceUnlocked
      && dept.problem) {
      const discounted = Math.round(dept.problem.resolveCost * 0.7 / 10) * 10;
      if (discounted <= budget - deptSpent && spendableMoney(state) >= discounted) {
        const result = resolveAdministrationProblem(state, dept.problem.id, now, { costFactor: 0.7 });
        if (result.ok) {
          deptSpent += result.cost;
          spent += result.cost;
          resolvedProblems.push(result.problem);
          dept = administrationReport(state).byId[dept.id];
        }
      }
    }

    while (dept.efficiency < dept.automation.targetEfficiency
      && deptHires < maxHires
      && dept.headcount < dept.vacancy) {
      const candidates = dept.staff
        .filter((row) => row.count < row.cap)
        .map((row) => ({
          row,
          cost: discountedHireCost(state, row.hireCost, administrationReport(state).effects),
          value: row.capacity / (row.hireCost + row.salaryPerMin * 45),
        }))
        .sort((a, b) => b.value - a.value);
      const chosen = candidates.find((candidate) => (
        deptSpent + candidate.cost <= budget
        && spendableMoney(state) >= candidate.cost
      ));
      if (!chosen) break;
      const result = hireDepartmentStaff(state, dept.id, chosen.row.id, now);
      if (!result.ok) break;
      deptSpent += result.cost;
      spent += result.cost;
      deptHires += 1;
      hires.push({
        departmentId: dept.id, roleId: chosen.row.id,
        roleLabel: chosen.row.label, cost: result.cost,
      });
      dept = administrationReport(state).byId[dept.id];
    }
  }

  admin.stats.automationRuns += 1;
  admin.stats.automationHires += hires.length;
  admin.stats.automationSpent = round2(admin.stats.automationSpent + spent);
  const message = hires.length || resolvedProblems.length
    ? `Automação administrativa: ${hires.length} contratação(ões)${resolvedProblems.length ? ` e ${resolvedProblems.length} manutenção(ões) preventiva(s)` : ''} por R$ ${spent.toLocaleString('pt-BR')}, dentro dos limites definidos.`
    : 'Automação administrativa revisou os departamentos e não precisou gastar.';
  admin.lastAutomationSummary = {
    at: now, hires: hires.length, resolvedProblems: resolvedProblems.length,
    spent, message,
  };
  report = administrationReport(state);
  return { ok: true, hires, resolvedProblems, spent, message, report };
}

/** Resumo ao voltar: automação não agiu fechada; mostra o que faria agora. */
export function administrationReturnSummary(state, now = Date.now()) {
  ensureAdministration(state, now);
  const report = administrationReport(state);
  const enabled = report.departments.filter((d) => d.activated && d.automation.enabled);
  const needing = enabled.filter((d) => d.efficiency < d.automation.targetEfficiency);
  const summary = {
    at: now,
    enabledDepartments: enabled.length,
    departmentsNeedingStaff: needing.map((d) => d.id),
    problems: report.problems.length,
    message: enabled.length
      ? `Automação não contratou com o jogo fechado. Ao voltar, ${needing.length} departamento(s) estão abaixo da meta e serão revisados no próximo ciclo, dentro do orçamento.`
      : 'Automação administrativa desligada: nenhuma contratação foi feita na ausência.',
  };
  state.administration.lastReturnSummary = summary;
  state.administration.lastAutomationAt = now;
  return summary;
}

/** Projeção honesta de uma mudança administrativa (mesma conta do real). */
export function projectAdministrationChange(state, mutate) {
  const before = administrationReport(state);
  const cloned = {
    ...state,
    stats: { ...state.stats },
    administration: JSON.parse(JSON.stringify(state.administration ?? createAdministrationState())),
  };
  mutate(cloned);
  const after = administrationReport(cloned);
  return {
    before,
    after,
    costDeltaPerMin: round2(after.totals.totalCostPerMin - before.totals.totalCostPerMin),
    averageEfficiencyDelta: round2(
      after.totals.averageEfficiency - before.totals.averageEfficiency,
    ),
  };
}

function sanitizeAutomation(raw) {
  return {
    enabled: raw?.enabled === true,
    targetEfficiency: int(raw?.targetEfficiency, 60, 95, 80),
    budget: int(raw?.budget, 0, CFG.automationMaxBudget, 3000),
    maxHires: int(raw?.maxHires, 0, CFG.automationMaxHiresPerCycle, 2),
  };
}

/**
 * Saneia/migra a administração. Save anterior (sem bloco) ativa os
 * departamentos já merecidos pelo tamanho do shopping com equipe mínima,
 * sem custo retroativo; save adulterado perde gestor duplicado, equipe
 * acima das vagas e automação fora dos limites.
 */
export function sanitizeAdministrationState(state, raw, now = Date.now()) {
  const admin = createAdministrationState(now);
  const hadRaw = raw && typeof raw === 'object';
  if (hadRaw) {
    const seenManagers = new Set();
    for (const def of DEPARTMENTS) {
      const rawDept = raw.departments?.[def.id] ?? {};
      const dept = admin.departments[def.id];
      dept.activated = rawDept.activated === true;
      dept.unlockedAt = Number.isFinite(rawDept.unlockedAt) && rawDept.unlockedAt > 0
        ? Math.min(rawDept.unlockedAt, now) : (dept.activated ? now : null);
      const managerDef = departmentManagerById(rawDept.managerId);
      if (dept.activated && managerDef?.departmentId === def.id
        && !seenManagers.has(managerDef.id)) {
        seenManagers.add(managerDef.id);
        dept.managerId = managerDef.id;
        dept.managerLevel = int(rawDept.managerLevel, 1, CFG.maxManagerLevel, managerDef.level);
      }
      dept.staff = {};
      if (dept.activated) {
        const metrics = structuralMetrics(state);
        const vacancy = vacancyFor(def, rawDept, metrics);
        let total = 0;
        for (const roleDef of def.roles) {
          const cap = Math.min(roleCapFor(def, roleDef, vacancy) + 2, vacancy + 3 - total);
          const count = int(rawDept.staff?.[roleDef.id], 0, Math.max(0, cap), 0);
          if (count) dept.staff[roleDef.id] = count;
          total += count;
        }
      }
      dept.upgrades = {};
      if (dept.activated) {
        for (const upgradeDef of def.upgrades) {
          const level = int(rawDept.upgrades?.[upgradeDef.id], 0, CFG.maxUpgradeLevel, 0);
          if (level) dept.upgrades[upgradeDef.id] = level;
        }
      }
      dept.automation = sanitizeAutomation(rawDept.automation);
      dept.lowEfficiencySince = Number.isFinite(rawDept.lowEfficiencySince)
        && rawDept.lowEfficiencySince > 0
        ? Math.min(rawDept.lowEfficiencySince, now) : null;
      dept.problemCooldownUntil = Number.isFinite(rawDept.problemCooldownUntil)
        ? clamp(rawDept.problemCooldownUntil, 0, now + 24 * 3600000) : 0;
    }
    if (raw.managerLevels && typeof raw.managerLevels === 'object') {
      for (const [managerId, level] of Object.entries(raw.managerLevels)) {
        if (departmentManagerById(managerId)) {
          admin.managerLevels[managerId] = int(level, 1, CFG.maxManagerLevel, 1);
        }
      }
    }
    for (const def of DEPARTMENTS) {
      const dept = admin.departments[def.id];
      if (dept.managerId) {
        admin.managerLevels[dept.managerId] = Math.max(
          finite(admin.managerLevels[dept.managerId]), dept.managerLevel,
        );
      }
    }
    const seenProblemDepartments = new Set();
    admin.problems = (Array.isArray(raw.problems) ? raw.problems : [])
      .filter((problem) => {
        const def = departmentById(problem?.departmentId);
        if (!def || seenProblemDepartments.has(def.id)) return false;
        if (!admin.departments[def.id].activated) return false;
        seenProblemDepartments.add(def.id);
        return true;
      })
      .slice(0, CFG.maxProblems)
      .map((problem) => {
        const def = departmentById(problem.departmentId);
        const severity = int(problem.severity, 1, 3, 1);
        return {
          id: typeof problem.id === 'string' && problem.id
            ? problem.id.slice(0, 80) : `${def.problem.id}-${now}`,
          departmentId: def.id,
          typeId: def.problem.id,
          title: def.problem.title,
          cause: def.problem.cause,
          solution: def.problem.solution,
          severity,
          createdAt: Number.isFinite(problem.createdAt) && problem.createdAt > 0
            ? Math.min(problem.createdAt, now) : now,
          resolveCost: problemResolveCost(state, def, severity),
        };
      });
    admin.stats = Object.fromEntries(Object.keys(emptyStats()).map((key) => [
      key, clamp(finite(raw.stats?.[key]), 0, 1e12),
    ]));
    admin.lastAutomationAt = Number.isFinite(raw.lastAutomationAt)
      ? Math.min(raw.lastAutomationAt, now) : now;
    admin.lastProblemCheckAt = Number.isFinite(raw.lastProblemCheckAt)
      ? Math.min(raw.lastProblemCheckAt, now) : now;
    admin.lastAutomationSummary = raw.lastAutomationSummary
      && typeof raw.lastAutomationSummary === 'object'
      ? {
        at: finite(raw.lastAutomationSummary.at, now),
        hires: int(raw.lastAutomationSummary.hires, 0, 100, 0),
        resolvedProblems: int(raw.lastAutomationSummary.resolvedProblems, 0, 10, 0),
        spent: clamp(finite(raw.lastAutomationSummary.spent), 0, 1e9),
        message: String(raw.lastAutomationSummary.message ?? '').slice(0, 240),
      } : null;
    admin.lastReturnSummary = raw.lastReturnSummary
      && typeof raw.lastReturnSummary === 'object'
      ? {
        at: finite(raw.lastReturnSummary.at, now),
        enabledDepartments: int(raw.lastReturnSummary.enabledDepartments, 0, 8, 0),
        departmentsNeedingStaff: Array.isArray(raw.lastReturnSummary.departmentsNeedingStaff)
          ? raw.lastReturnSummary.departmentsNeedingStaff
            .filter((id) => departmentById(id)).slice(0, 8) : [],
        problems: int(raw.lastReturnSummary.problems, 0, CFG.maxProblems, 0),
        message: String(raw.lastReturnSummary.message ?? '').slice(0, 300),
      } : null;
  }
  if (!hadRaw) {
    // Save anterior à Etapa 15: nem os três básicos existiam como estrutura
    // própria, então todos os departamentos merecidos abrem com equipe
    // mínima proporcional ao shopping atual (sem custo retroativo).
    for (const dept of Object.values(admin.departments)) {
      dept.activated = false;
      dept.unlockedAt = null;
      dept.staff = {};
    }
  }
  state.administration = admin;
  // Migração e desbloqueios já merecidos: equipe mínima proporcional, sem
  // cobrar o passado. Departamentos já ativados pelo jogador não ganham
  // equipe nova ao recarregar (mesmo se ele demitiu todo mundo).
  syncAdministrationUnlocks(state, now);
  // Automação adulterada/ligada antes do desbloqueio não age.
  const report = administrationReport(state);
  if (!report.effects.automationUnlocked) {
    for (const dept of Object.values(state.administration.departments)) {
      dept.automation.enabled = false;
    }
  }
  return state.administration;
}
