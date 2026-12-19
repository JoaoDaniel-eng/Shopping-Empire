// ─────────────────────────────────────────────────────────────────────────────
// Sistema de missões, objetivos e conquistas (Prompt 08) — lógica pura.
//
// Base única de progresso: estatísticas de vida persistentes
// (state.missions.stats) alimentadas pelos eventos reais do jogo
// (recordMissionEvent) e pelo tick econômico (clientes atendidos = clientes/
// min × tempo, gravado em economy.accrueEconomy), combinadas com métricas
// derivadas do estado (lojas, categorias, receita do livro-caixa, nível do
// shopping…). Nada é inventado: sem registro histórico (ex.: clientes de um
// save antigo), o contador começa do que dá para derivar.
//
// Recompensas: dinheiro pelo livro-caixa (economy.totalRewards) + XP bônus
// persistente (state.missions.bonusXp), que progression.js soma ao XP
// derivado — sem duplicar nem regredir o XP que construir/melhorar/expandir
// já rendia. Resgate é idempotente: cada missão/conquista/nível/diária paga
// uma única vez, mesmo com clique duplo ou recarregamento.
//
// Diárias: 3 por dia (fácil/média/difícil), seleção determinística pela data
// local, missão concreta gravada no save (recarregar não troca), progresso
// medido contra a linha de base do início do dia; não cumprida expira sem
// punição na virada do dia.
// ─────────────────────────────────────────────────────────────────────────────

import { ALL_LOTS, storeDefById } from '../data/catalog.js';
import { architectureLevel, architectureTrackStates, circulationReport, unlockedFloor } from './floors.js';
import { EXPANSIONS, sectorById } from '../data/expansionConfig.js';
import {
  ACHIEVEMENTS, DAILY_DIFFICULTY_LABEL, DAILY_REWARDS, DAILY_TEMPLATES,
  LEVEL_REWARDS, MAIN_MISSIONS, METRIC_FORMAT, VALID_DECOR_IDS,
  achievementById, dailyTemplateById, mainMissionById,
} from '../data/missionsConfig.js';
import { specialsForStore } from './upgrades.js';
import { attractionInstances, entertainmentDiversity } from './entertainment.js';
import { effectiveMallLevel } from './progression.js';
import {
  reputationScoreOf, storeRatings, visitorSatisfaction,
} from './reputation.js';
import { maxStaffFor } from './staff.js';
import { decorationBeauty, placedDecorations } from './decoration.js';
import {
  infrastructureLevel, parkingCapacity, parkingTrackStates,
} from './parking.js';
import { administrationReport } from './administration.js';
import { marketingReport } from './marketing.js';
import { operationsEffects, operationsReport } from './operations.js';
import {
  anchorCount, brandTierOf, commercialSectorsReport, contractEffects,
  contractRequiredFor,
} from './commercial.js';
import { recordFinanceEvent, reservedTotal, spendableMoney } from './financeCore.js';
import { financialHealth } from './finance.js';

const round2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

const STAT_CAPS = {
  customersServed: 1e12,
  storesBuilt: 1e6,
  hires: 1e6,
  staffUpgrades: 1e6,
  storeUpgrades: 1e6,
  specials: 1e6,
  expansions: 1e6,
  managersHired: 1e6,
  supervisorsHired: 1e6,
  sectorBonusBuilds: 1e6,
  automatedPeak: 1e6,
  employeesPeak: 1e6,
  bestNetPerMin: 1e9,
  // Prompt 10: retornos offline coletados (alimentados por offline.js).
  offlineCollections: 1e6,
  offlineEarnings: 1e15,
  offlineMinutes: 1e9,
  // Etapa 11: decorações colocadas ao longo da vida do shopping.
  decorationsPlaced: 1e6,
  // Etapa 12: melhorias de infraestrutura compradas.
  infraUpgrades: 1e6,
  // Etapa 13: andares, filiais e melhorias arquitetônicas.
  floorsBuilt: 1e6,
  architectureUpgrades: 1e6,
  upperStoresBuilt: 1e6,
};

const emptyStats = () => Object.fromEntries(Object.keys(STAT_CAPS).map((k) => [k, 0]));

/** Data local no formato AAAA-MM-DD (a virada do dia é a do jogador). */
export function dateKeyLocal(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const validDateKey = (key) => typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key);

// ── Métricas derivadas do estado ─────────────────────────────────────────────

function rosterOf(instance) {
  return Array.isArray(instance.staff) ? instance.staff : [];
}

function roleSet(instance) {
  return new Set(rosterOf(instance).map((m) => m.role));
}

export function isAutomated(instance) {
  const roles = roleSet(instance);
  return ['atendente', 'vendedor', 'caixa', 'supervisor', 'gerente']
    .every((role) => roles.has(role));
}

function sectorBonusActive(state, instance) {
  const def = storeDefById(instance.typeId);
  const lot = ALL_LOTS.find((l) => l.id === instance.lotId);
  const sector = lot ? sectorById(lot.sectorId) : null;
  return Boolean(def && sector && sector.id !== 'praca-inicial'
    && (sector.categories ?? []).includes(def.category));
}

/** Estatísticas deriváveis do estado atual (migração retroativa). */
export function retroactiveStats(state, report = null) {
  const stats = emptyStats();
  const stores = state.stores ?? [];
  let employees = 0;
  let baseEmployees = 0;
  for (const instance of stores) {
    const def = storeDefById(instance.typeId);
    if (instance.id !== 'cafe-aurora') stats.storesBuilt += 1;
    stats.storeUpgrades += Math.max(0, (instance.level ?? 1) - 1);
    stats.specials += (instance.specialUpgrades ?? []).length;
    if (sectorBonusActive(state, instance)) stats.sectorBonusBuilds += 1;
    if (isAutomated(instance)) stats.automatedPeak += 1;
    baseEmployees += def?.staffBase ?? 0;
    for (const member of rosterOf(instance)) {
      employees += 1;
      stats.staffUpgrades += Math.max(0, (member.level ?? 1) - 1);
      if (member.role === 'gerente') stats.managersHired += 1;
      if (member.role === 'supervisor') stats.supervisorsHired += 1;
    }
  }
  stats.hires = Math.max(0, employees - baseEmployees);
  stats.employeesPeak = employees;
  stats.expansions = (state.expansionsUnlocked ?? []).length;
  stats.decorationsPlaced = placedDecorations(state).length;
  stats.infraUpgrades = infrastructureLevel(state);
  stats.floorsBuilt = unlockedFloor(state);
  stats.architectureUpgrades = architectureLevel(state);
  stats.upperStoresBuilt = stores.filter((s) => (s.floor ?? 0) > 0).length;
  if (report?.totals?.netPerMin > 0) stats.bestNetPerMin = report.totals.netPerMin;
  return stats;
}

/** Valor atual de uma métrica (contador persistente ou derivado do estado). */
export function metricValue(state, metric, report = null) {
  const stats = state.missions?.stats ?? emptyStats();
  const stores = state.stores ?? [];
  switch (metric) {
    case 'stores': return stores.length;
    case 'categories': return new Set(
      stores.map((s) => storeDefById(s.typeId)?.category).filter(Boolean),
    ).size;
    case 'expansions': return Math.max(
      stats.expansions ?? 0, (state.expansionsUnlocked ?? []).length,
    );
    case 'revenueTotal': return round2(
      (state.economy?.totalSales ?? 0) + (state.economy?.totalRent ?? 0),
    );
    case 'automatedStores': return Math.max(
      stats.automatedPeak ?? 0, stores.filter(isAutomated).length,
    );
    case 'sectorBonusStores': return stores
      .filter((s) => sectorBonusActive(state, s)).length;
    case 'highestStoreLevel': return stores
      .reduce((max, s) => Math.max(max, s.level ?? 1), 0);
    case 'highestStaffLevel': return stores.reduce(
      (max, s) => rosterOf(s).reduce((m, member) => Math.max(m, member.level ?? 1), max),
      0,
    );
    case 'employees': return stores.reduce((sum, s) => sum + rosterOf(s).length, 0);
    case 'mallLevel': return effectiveMallLevel(state);
    case 'netPerMin': return report?.totals?.netPerMin ?? stats.bestNetPerMin ?? 0;
    case 'bestNetPerMin': return Math.max(
      stats.bestNetPerMin ?? 0, report?.totals?.netPerMin ?? 0,
    );
    // Prompt 09: reputação suavizada persistida; satisfação dos visitantes
    // e melhor avaliação de loja vêm do relatório econômico atual.
    case 'reputation': return round2(reputationScoreOf(state));
    case 'visitorSatisfaction': return report
      ? visitorSatisfaction(state, report).score
      : 0;
    case 'bestStoreRating': return report
      ? (storeRatings(state, report)[0]?.score ?? 0)
      : 0;
    // Etapa 11: beleza e decorações derivadas do estado real.
    case 'decorations': return placedDecorations(state).length;
    case 'beauty': return decorationBeauty(state).score;
    case 'decorationCategories': return decorationBeauty(state).categoryCount;
    // Etapa 12: infraestrutura derivada do estado/livro-caixa reais.
    case 'infraLevel': return infrastructureLevel(state);
    case 'parkingCapacity': return parkingCapacity(state);
    case 'parkingRevenue': return round2(state.economy?.totalParkingRevenue ?? 0);
    // Etapa 13: pavimentos/arquitetura derivados do estado real.
    case 'floorsUnlocked': return unlockedFloor(state);
    case 'upperStores': return stores.filter((s) => (s.floor ?? 0) > 0).length;
    case 'architectureLevel': return architectureLevel(state);
    case 'circulationCapacity': return circulationReport(state).capacity;
    // Etapa 14: atrações/eventos derivados do estado real.
    case 'attractions': return attractionInstances(state).length;
    case 'attractionGroups': return entertainmentDiversity(state).groupCount;
    case 'attractionVisitors':
      return round2(state.entertainment?.stats?.attractionVisitors ?? 0);
    case 'eventsCompleted': return state.entertainment?.stats?.eventsCompleted ?? 0;
    case 'attractionRevenue': return round2(state.economy?.totalAttractionRevenue ?? 0);
    // Etapa 15: administração derivada do estado/estatísticas reais.
    case 'departmentsUnlocked':
      return administrationReport(state).totals.departmentsUnlocked;
    case 'departmentEmployees':
      return administrationReport(state).totals.employees;
    case 'departmentManagers':
      return administrationReport(state).totals.managers;
    case 'adminEfficiency':
      return administrationReport(state).totals.averageEfficiency;
    case 'departmentHires':
      return state.administration?.stats?.departmentHires ?? 0;
    case 'departmentManagersHired':
      return state.administration?.stats?.managerHires ?? 0;
    case 'departmentUpgrades':
      return Math.max(
        state.administration?.stats?.upgradesBought ?? 0,
        administrationReport(state).totals.upgrades,
      );
    case 'problemsResolved':
      return (state.administration?.stats?.problemsResolved ?? 0)
        + (state.administration?.stats?.problemsAutoResolved ?? 0);
    case 'automationHires':
      return state.administration?.stats?.automationHires ?? 0;
    case 'campaignsStarted':
      return state.marketing?.stats?.campaignsStarted ?? 0;
    case 'marketingExtraRevenue':
      return round2(Math.max(
        state.marketing?.stats?.totalExtraRevenue ?? 0,
        state.economy?.totalMarketingRevenue ?? 0,
      ));
    case 'marketingExtraVisitors':
      return Math.round(state.marketing?.stats?.totalExtraVisitors ?? 0);
    case 'openingsDone':
      return state.marketing?.stats?.openingsDone ?? 0;
    case 'adSpaceLevels':
      return Object.values(state.marketing?.adSpaces ?? {})
        .reduce((sum, n) => sum + Math.max(0, Math.round(Number(n) || 0)), 0);
    case 'promoEventsCompleted':
      return state.marketing?.stats?.promoEventsCompleted ?? 0;
    // Etapa 17: qualidade operacional derivada do estado/estatísticas reais.
    case 'occurrencesResolved':
      return (state.operations?.stats?.occurrencesResolved ?? 0)
        + (state.operations?.stats?.occurrencesAutoResolved ?? 0);
    case 'maintenancesDone':
      return (state.operations?.stats?.maintenancesDone ?? 0)
        + (state.operations?.stats?.preventiveMaintenances ?? 0);
    case 'qualityResolved':
      return metricValue(state, 'occurrencesResolved', report)
        + metricValue(state, 'maintenancesDone', report);
    case 'securityInfraLevels':
      return Object.values(state.operations?.securityInfra ?? {})
        .reduce((sum, n) => sum + Math.max(0, Math.round(Number(n) || 0)), 0);
    case 'qualityCleanliness':
      return operationsEffects(state).cleanliness;
    case 'operationalQuality':
      return operationsEffects(state).quality;
    // Etapa 18: marcas/contratos/âncoras/setores derivados do estado real.
    case 'anchors': return anchorCount(state);
    case 'prestigeBrands':
      return stores.filter((s) => brandTierOf(s.typeId).index >= 3).length;
    case 'contractsSigned':
      return state.commercial?.stats?.contractsSigned ?? 0;
    case 'contractsRenewed':
      return state.commercial?.stats?.contractsRenewed ?? 0;
    case 'commercialDevelopment':
      return commercialSectorsReport(state, report)
        .reduce((max, sector) => Math.max(max, sector.development), 0);
    // Etapa 19: finanças derivadas das estatísticas financeiras reais.
    case 'reservesCreated': return state.finance?.stats?.reservesCreated ?? 0;
    case 'reserveGoalsReached': return state.finance?.stats?.reserveGoalsReached ?? 0;
    case 'reserveDeposits': return round2(state.finance?.stats?.reserveDeposits ?? 0);
    case 'loansSettled': return state.finance?.stats?.loansSettled ?? 0;
    case 'installmentsPaid': return state.finance?.stats?.installmentsPaid ?? 0;
    case 'investmentsMade': return state.finance?.stats?.investmentsMade ?? 0;
    case 'reserveTotal': return reservedTotal(state);
    case 'financeHealthScore':
      return report ? financialHealth(state, report).score : 0;
    // Etapa 20: produtos/estoque derivados das estatísticas reais.
    case 'productsSold': return Math.floor(state.inventory?.stats?.unitsSold ?? 0);
    case 'supplyOrders': return state.inventory?.stats?.ordersPlaced ?? 0;
    case 'deliveriesReceived': return state.inventory?.stats?.ordersDelivered ?? 0;
    case 'productRevenue': return round2(state.inventory?.stats?.productRevenue ?? 0);
    case 'autoRestocks': return state.inventory?.stats?.autoOrders ?? 0;
    case 'storageUpgrades':
      return (state.inventory?.stats?.storageUpgrades ?? 0)
        + (state.inventory?.stats?.displayUpgrades ?? 0);
    // Etapa 21: carreira/clientes derivados do estado real.
    case 'trainingsCompleted': return state.career?.stats?.trainingsCompleted ?? 0;
    case 'promotions': return state.career?.stats?.promotions ?? 0;
    case 'specialists': {
      const people = [
        ...stores.flatMap((store) => rosterOf(store)),
        ...(state.operations?.people ?? []),
      ];
      return people.filter((person) => (person.careerTier ?? 0) >= 3).length;
    }
    case 'moraleAvg': {
      const people = [
        ...stores.flatMap((store) => rosterOf(store)),
        ...(state.operations?.people ?? []),
      ];
      return people.length
        ? Math.round(people.reduce((sum, person) => sum + (person.morale ?? 68), 0) / people.length)
        : 0;
    }
    case 'customerFlowPerMin':
      return Math.round(report?.customerFlow?.totalPerMin ?? report?.footTrafficPerMin ?? 0);
    // Etapa 23: mobilidade derivada do estado/estatísticas reais.
    case 'busPassengers': return Math.floor(state.mobility?.stats?.busPassengers ?? 0);
    case 'mobilityStops':
      return Object.values(state.mobility?.stops ?? {}).filter((n) => n > 0).length;
    case 'mobilityLines': return Object.keys(state.mobility?.lines ?? {}).length;
    case 'mobilityUpgrades': return state.mobility?.stats?.purchases ?? 0;
    case 'mobilityEfficiency': return report?.mobility?.efficiency ?? 0;
    // Etapa 24: concorrência regional derivada das estatísticas reais.
    case 'marketSharePeak':
      return Math.floor(state.competition?.stats?.peakShare ?? 0);
    case 'competitionCampaigns':
      return state.competition?.stats?.campaignsStarted ?? 0;
    case 'regionalAwards': return state.competition?.stats?.awardsWon ?? 0;
    case 'regionalPositionScore':
      return Math.max(0, 8 - (state.competition?.stats?.bestRank ?? 7));
    // Etapa 25: relacionamento derivado das estatísticas reais.
    case 'specialVisits': return state.specialVisitors?.stats?.visits ?? 0;
    case 'positiveReviews': return state.specialVisitors?.stats?.positiveReviews ?? 0;
    case 'specialEvents': return state.specialVisitors?.stats?.eventsStarted ?? 0;
    case 'opportunitiesClaimed':
      return state.specialVisitors?.stats?.opportunitiesClaimed ?? 0;
    // Etapa 26: calendário sazonal derivado das estatísticas reais.
    case 'seasonalEvents': return state.seasonal?.stats?.eventsOrganized ?? 0;
    case 'seasonalActivities': return state.seasonal?.stats?.activities ?? 0;
    case 'thematicUnits': return Math.floor(state.seasonal?.stats?.thematicUnits ?? 0);
    case 'seasonalCosmetics': return (state.seasonal?.cosmetics ?? []).length;
    case 'anniversaries': return state.seasonal?.stats?.anniversaries ?? 0;
    case 'loyalCustomers':
      return Object.values(state.specialVisitors?.people ?? {})
        .filter((entry) => (entry.loyaltyPoints ?? 0) >= 120).length;
    case 'alternativeVisitors': return Math.floor(
      (state.mobility?.stats?.bikeVisitors ?? 0)
      + (state.mobility?.stats?.motoVisitors ?? 0)
      + (state.mobility?.stats?.walkVisitors ?? 0),
    );
    default: return stats[metric] ?? 0;
  }
}

/** Atualiza picos derivados (automatizadas, equipe, melhor líquido/min). */
export function syncMissionStats(state, report = null) {
  if (!state.missions?.stats) return;
  const stats = state.missions.stats;
  stats.automatedPeak = Math.max(
    stats.automatedPeak ?? 0, (state.stores ?? []).filter(isAutomated).length,
  );
  stats.employeesPeak = Math.max(
    stats.employeesPeak ?? 0, metricValue(state, 'employees', report),
  );
  if (report?.totals?.netPerMin > (stats.bestNetPerMin ?? 0)) {
    stats.bestNetPerMin = round2(report.totals.netPerMin);
  }
  stats.expansions = Math.max(
    stats.expansions ?? 0, (state.expansionsUnlocked ?? []).length,
  );
}

const EVENT_TO_STAT = {
  build: 'storesBuilt',
  hire: 'hires',
  staffUpgrade: 'staffUpgrades',
  storeUpgrade: 'storeUpgrades',
  special: 'specials',
  expansion: 'expansions',
  sectorBonusBuild: 'sectorBonusBuilds',
  decoration: 'decorationsPlaced',
  infrastructure: 'infraUpgrades',
  floor: 'floorsBuilt',
  architecture: 'architectureUpgrades',
  upperStore: 'upperStoresBuilt',
};

/** Registra um evento real do jogo nos contadores de vida. */
export function recordMissionEvent(state, type, detail = {}) {
  if (!state.missions?.stats) return;
  const stats = state.missions.stats;
  const key = EVENT_TO_STAT[type];
  if (key) stats[key] = clamp((stats[key] ?? 0) + 1, 0, STAT_CAPS[key]);
  if (type === 'hire' && detail.role === 'gerente') {
    stats.managersHired = clamp((stats.managersHired ?? 0) + 1, 0, STAT_CAPS.managersHired);
  }
  if (type === 'hire' && detail.role === 'supervisor') {
    stats.supervisorsHired = clamp(
      (stats.supervisorsHired ?? 0) + 1, 0, STAT_CAPS.supervisorsHired,
    );
  }
  syncMissionStats(state);
}

// ── Estado de missões: criação, saneamento e migração ───────────────────────

function sanitizeIdList(raw, validIds) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const clean = [];
  for (const id of raw) {
    if (validIds.has(id) && !seen.has(id)) {
      seen.add(id);
      clean.push(id);
    }
  }
  return clean;
}

function sanitizeStats(state, rawStats, report) {
  const retro = retroactiveStats(state, report);
  const stats = emptyStats();
  for (const key of Object.keys(STAT_CAPS)) {
    const raw = Number(rawStats?.[key]);
    const value = Number.isFinite(raw) && raw > 0 ? raw : 0;
    // Nunca abaixo do que o estado atual prova (veterano não perde progresso).
    stats[key] = clamp(Math.max(value, retro[key] ?? 0), 0, STAT_CAPS[key]);
  }
  return stats;
}

function sanitizeDaily(raw) {
  if (!raw || !validDateKey(raw.dateKey) || !Array.isArray(raw.missions)) return null;
  const missions = [];
  const seen = new Set();
  for (const entry of raw.missions.slice(0, 3)) {
    const template = dailyTemplateById(entry?.templateId);
    if (!template || seen.has(template.id)) return null;
    seen.add(template.id);
    const target = Number(entry.target);
    const money = Number(entry.reward?.money);
    const xp = Number(entry.reward?.xp);
    if (!Number.isFinite(target) || target <= 0 || target > 1e12) return null;
    if (!Number.isFinite(money) || money < 0 || money > 1e9) return null;
    if (!Number.isFinite(xp) || xp < 0 || xp > 1e6) return null;
    missions.push({
      templateId: template.id,
      difficulty: template.difficulty,
      title: template.title,
      description: typeof entry.description === 'string' && entry.description
        ? entry.description.slice(0, 160)
        : template.describe(Math.round(target)),
      metric: template.metric,
      target: round2(target),
      reward: { money: round2(money), xp: Math.round(xp) },
      claimed: entry.claimed === true,
    });
  }
  if (missions.length !== 3) return null;
  const baseline = {};
  for (const [key, value] of Object.entries(raw.baseline ?? {})) {
    const n = Number(value);
    if (Number.isFinite(n) && n >= 0 && n <= 1e15) baseline[key] = round2(n);
  }
  return { dateKey: raw.dateKey, missions, baseline };
}

/**
 * Saneia/cria state.missions a partir do save (ou do zero, com progresso
 * retroativo derivado do estado). Ids inexistentes, resgates duplicados e
 * contadores absurdos são descartados/limitados.
 */
export function sanitizeMissionState(state, raw, report = null) {
  const bonusXpRaw = Number(raw?.bonusXp);
  const missions = {
    stats: sanitizeStats(state, raw?.stats, report),
    bonusXp: Number.isFinite(bonusXpRaw) ? clamp(Math.round(bonusXpRaw), 0, 1e6) : 0,
    claimedMain: sanitizeIdList(raw?.claimedMain, new Set(MAIN_MISSIONS.map((m) => m.id))),
    claimedAchievements: sanitizeIdList(
      raw?.claimedAchievements, new Set(ACHIEVEMENTS.map((a) => a.id)),
    ),
    claimedLevelRewards: sanitizeIdList(
      (Array.isArray(raw?.claimedLevelRewards) ? raw.claimedLevelRewards : [])
        .map((level) => Number(level)),
      new Set(Object.keys(LEVEL_REWARDS).map(Number)),
    ),
    daily: sanitizeDaily(raw?.daily),
    decorations: sanitizeIdList(raw?.decorations, VALID_DECOR_IDS),
    notifiedKeys: Array.isArray(raw?.notifiedKeys)
      ? [...new Set(raw.notifiedKeys.filter((k) => typeof k === 'string')
        .map((k) => k.slice(0, 80)))].slice(-200)
      : [],
  };
  // A sequência principal é ordenada: resgates fora de ordem (save adulterado)
  // só valem como prefixo — o resto volta a ser jogável, sem pagar duas vezes
  // o que já foi pago dentro do prefixo.
  const prefix = [];
  for (const mission of MAIN_MISSIONS) {
    if (!missions.claimedMain.includes(mission.id)) break;
    prefix.push(mission.id);
  }
  missions.claimedMain = prefix;
  state.missions = missions;
  return missions;
}

/** Garante state.missions (cria com progresso retroativo se não existir). */
export function ensureMissionState(state, report = null) {
  if (!state.missions?.stats) sanitizeMissionState(state, state.missions, report);
  return state.missions;
}

// ── Missões diárias ──────────────────────────────────────────────────────────

function hashText(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash * 31) + text.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function unlockedFreeLots(state) {
  const occupied = new Set((state.stores ?? []).map((s) => s.lotId));
  const unlocked = new Set(state.expansionsUnlocked ?? []);
  return ALL_LOTS.filter((lot) => {
    if (occupied.has(lot.id)) return false;
    if ((lot.floor ?? 0) > 0) return lot.floor <= unlockedFloor(state);
    const sector = sectorById(lot.sectorId);
    return sector && (sector.id === 'praca-inicial' || unlocked.has(sector.id));
  });
}

/** O que é viável pedir hoje, dado o estágio real do jogador. */
export function dailyEligibility(state, report = null) {
  const stores = state.stores ?? [];
  const mallLevel = effectiveMallLevel(state);
  const freeLots = unlockedFreeLots(state).length;
  return {
    freeLot: freeLots >= 1,
    twoFreeLots: freeLots >= 2,
    vacancy: stores.some((instance) => {
      const def = storeDefById(instance.typeId);
      return def && rosterOf(instance).length
        < maxStaffFor(def, instance.level ?? 1, undefined, mallLevel);
    }),
    upgradableStore: stores.some((s) => (s.level ?? 1) < 10),
    staff: stores.some((s) => rosterOf(s).length > 0),
    specialAvailable: stores.some((instance) => {
      const def = storeDefById(instance.typeId);
      if (!def) return false;
      const owned = new Set(instance.specialUpgrades ?? []);
      return specialsForStore(def).some(
        (special) => !owned.has(special.id)
          && (instance.level ?? 1) >= special.unlockLevel,
      );
    }),
    viableExpansion: EXPANSIONS.some(
      (expansion) => !(state.expansionsUnlocked ?? []).includes(expansion.id)
        && mallLevel >= expansion.mallLevel,
    ),
    // Prompt 09: diárias de satisfação/reputação só quando há espaço real
    // para subir hoje (indicador longe do teto e alvo acima do atual).
    satisfactionRoom: report
      ? visitorSatisfaction(state, report).score < 92
      : false,
    // Etapa 11: diária de decorar só com espaço no limite e saldo para a
    // decoração mais barata do catálogo.
    decorationSpace: placedDecorations(state).length < 80
      && (state.stats?.money ?? 0) >= 180,
    // Etapa 12: diária de infraestrutura só se houver melhoria comprável
    // com o saldo atual (sem pedir o impossível).
    infraUpgradeAvailable: parkingTrackStates(state).some(
      (track) => track.nextCost !== null && track.canAfford
        && !track.blockedByDecorations.length,
    ),
    architectureUpgradeAvailable: architectureTrackStates(state).some(
      (track) => track.nextCost !== null && track.canAfford,
    ),
    hasAttraction: attractionInstances(state).length > 0,
    // Etapa 15: diárias administrativas só com vaga/melhoria/problema real.
    departmentVacancy: (() => {
      const admin = administrationReport(state);
      return admin.departments.some((dept) => dept.activated
        && dept.vacanciesFree > 0
        && dept.staff.some((row) => row.count < row.cap
          && (state.stats?.money ?? 0) >= row.hireCost));
    })(),
    departmentUpgradeAffordable: administrationReport(state).departments
      .some((dept) => dept.activated
        && dept.upgrades.some((upgrade) => upgrade.nextCost !== null
          && upgrade.canAfford)),
    activeProblem: (state.administration?.problems?.length ?? 0) > 0,
    // Etapa 16: diária de campanha só com campanha realmente contratável.
    campaignAvailable: marketingReport(state).campaigns
      .some((c) => c.status === 'disponivel'),
    // Etapa 17: diária de qualidade só com ocorrência/manutenção real.
    activeQualityIssue: (() => {
      const quality = operationsReport(state);
      return quality.occurrences.length > 0
        || quality.pendingMaintenances.some(
          (s) => (state.stats?.money ?? 0) >= s.maintenanceCost,
        );
    })(),
    // Etapa 18: diária de contrato só com marca que exige contrato sem
    // contrato vigente (assinar/renovar é realmente possível hoje).
    contractOpportunity: stores.some((instance) => contractRequiredFor(instance.typeId)
      && !contractEffects(instance).active),
    // Etapa 19: diária de reserva com saldo livre; de parcela só com
    // empréstimo ativo (nunca pedir o impossível).
    reservePossible: spendableMoney(state) >= 500,
    // Etapa 23: diária de passageiros só com linha de ônibus operando.
    busLineActive: Object.keys(state.mobility?.lines ?? {}).length > 0,
    // Etapa 24: diária competitiva só com shopping já no mercado (3+ lojas).
    competitionReady: stores.length >= 3 && spendableMoney(state) >= 1800,
    // Etapa 25: diária de especiais só com movimento para recebê-los.
    specialVisitorsReady: stores.length >= 2,
    // Etapa 26: diária sazonal só com comemoração organizada vigente.
    seasonalReady: Boolean(state.seasonal?.organized) && stores.length >= 1,
    activeLoan: (state.finance?.loans?.length ?? 0) > 0,
    reputationRoom: reputationScoreOf(state) < 90
      && (state.reputation?.target ?? 0) > reputationScoreOf(state) + 2,
  };
}

const formatTarget = (metric, target) => {
  if (METRIC_FORMAT[metric] === 'money') {
    return `R$ ${Math.round(target).toLocaleString('pt-BR')}`;
  }
  return Math.round(target).toLocaleString('pt-BR');
};

function dailyTarget(template, state, report) {
  if (!template.scale) return template.target;
  const stores = Math.max(1, (state.stores ?? []).length);
  if (template.scale.kind === 'attractionVisitorsPerMin') {
    const perMin = report?.totals?.attractionVisitorsPerMin ?? 2;
    return Math.max(template.scale.min, Math.ceil((perMin * template.scale.minutes) / 10) * 10);
  }
  if (template.scale.kind === 'customersPerMin') {
    const perMin = report?.totals?.customersPerMin ?? stores * 6;
    return Math.max(template.scale.min, Math.ceil((perMin * template.scale.minutes) / 10) * 10);
  }
  const gross = report?.totals?.grossPerMin ?? stores * 80;
  return Math.max(template.scale.min, Math.ceil((gross * template.scale.minutes) / 100) * 100);
}

function dailyReward(template, state) {
  const base = DAILY_REWARDS[template.difficulty];
  const factor = 1 + (effectiveMallLevel(state) - 1) * 0.45
    + Math.max(0, (state.stores ?? []).length - 1) * 0.12;
  return {
    money: Math.round((base.money * factor) / 10) * 10,
    xp: Math.round(base.xp * (1 + (effectiveMallLevel(state) - 1) * 0.25)),
  };
}

const BASELINE_METRICS = [
  'customersServed', 'revenueTotal', 'hires', 'staffUpgrades',
  'storeUpgrades', 'storesBuilt', 'specials', 'expansions',
  'visitorSatisfaction', 'reputation', 'decorationsPlaced', 'infraUpgrades',
  'architectureUpgrades', 'floorsBuilt', 'upperStoresBuilt', 'attractionVisitors',
  'departmentHires', 'departmentUpgrades', 'problemsResolved',
  'campaignsStarted', 'qualityResolved', 'contractsSigned',
  'reserveDeposits', 'installmentsPaid', 'productsSold', 'trainingsCompleted',
  'promotions', 'specialVisits', 'positiveReviews',
];

/** Gera as 3 missões concretas do dia (determinístico pela data local). */
export function generateDailyMissions(state, dateKey, report = null) {
  const eligibility = dailyEligibility(state, report);
  const usedMetrics = new Set();
  const missions = [];
  for (const difficulty of ['facil', 'media', 'dificil']) {
    const pool = DAILY_TEMPLATES.filter(
      (t) => t.difficulty === difficulty && (!t.requires || eligibility[t.requires]),
    );
    const fallback = DAILY_TEMPLATES.filter((t) => t.difficulty === difficulty);
    const candidates = pool.length ? pool : fallback;
    const start = hashText(`${dateKey}:${difficulty}`) % candidates.length;
    let chosen = null;
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[(start + i) % candidates.length];
      if (!usedMetrics.has(candidate.metric)) { chosen = candidate; break; }
    }
    chosen ??= candidates[start];
    usedMetrics.add(chosen.metric);
    const target = dailyTarget(chosen, state, report);
    missions.push({
      templateId: chosen.id,
      difficulty,
      title: chosen.title,
      description: chosen.describe(formatTarget(chosen.metric, target)),
      metric: chosen.metric,
      target,
      reward: dailyReward(chosen, state),
      claimed: false,
    });
  }
  const baseline = {};
  for (const metric of BASELINE_METRICS) {
    baseline[metric] = round2(metricValue(state, metric, report));
  }
  return { dateKey, missions, baseline };
}

/**
 * Garante as diárias do dia: gera na primeira abertura e na virada do dia
 * (missão não cumprida expira sem punição). Recarregar no mesmo dia mantém
 * exatamente as mesmas missões, metas e recompensas.
 */
export function ensureDailyMissions(state, now = new Date(), report = null) {
  ensureMissionState(state, report);
  const dateKey = dateKeyLocal(now);
  if (state.missions.daily?.dateKey === dateKey
    && state.missions.daily.missions.length === 3) {
    return { changed: false, daily: state.missions.daily };
  }
  state.missions.daily = generateDailyMissions(state, dateKey, report);
  return { changed: true, daily: state.missions.daily };
}

function dailyProgress(state, entry, report) {
  const baseline = state.missions.daily?.baseline?.[entry.metric] ?? 0;
  return Math.max(0, round2(metricValue(state, entry.metric, report) - baseline));
}

// ── Relatório para a interface ───────────────────────────────────────────────

function progressEntry(state, def, report, status, currentOverride = null) {
  const current = currentOverride ?? metricValue(state, def.metric, report);
  const ready = status === 'ready'
    || (status === 'active' && current >= def.target);
  return {
    ...def,
    current: round2(current),
    percent: clamp((current / def.target) * 100, 0, 100),
    format: METRIC_FORMAT[def.metric] ?? 'count',
    status: ready && status !== 'claimed' ? 'ready' : status,
  };
}

/** Missão principal ativa (primeira não resgatada), ou null se acabou. */
export function currentMainMission(state) {
  const claimed = new Set(state.missions?.claimedMain ?? []);
  return MAIN_MISSIONS.find((m) => !claimed.has(m.id)) ?? null;
}

/** Relatório completo: principais, diárias, conquistas e recompensas de nível. */
export function missionReport(state, report = null, now = new Date()) {
  ensureDailyMissions(state, now, report);
  syncMissionStats(state, report);
  const missions = state.missions;
  const claimedMain = new Set(missions.claimedMain);
  const current = currentMainMission(state);

  const main = MAIN_MISSIONS.map((def) => {
    const status = claimedMain.has(def.id)
      ? 'claimed'
      : def.id === current?.id ? 'active' : 'upcoming';
    return progressEntry(state, def, report, status);
  });

  const daily = missions.daily.missions.map((entry) => {
    const template = dailyTemplateById(entry.templateId);
    const currentValue = dailyProgress(state, entry, report);
    return progressEntry(state, {
      ...entry,
      id: entry.templateId,
      icon: template?.icon ?? 'target',
      difficultyLabel: DAILY_DIFFICULTY_LABEL[entry.difficulty],
    }, report, entry.claimed ? 'claimed' : 'active', currentValue);
  });

  const claimedAchievements = new Set(missions.claimedAchievements);
  const achievements = ACHIEVEMENTS.map((def) => progressEntry(
    state, def, report, claimedAchievements.has(def.id) ? 'claimed' : 'active',
  ));

  const mallLevel = effectiveMallLevel(state);
  const claimedLevels = new Set(missions.claimedLevelRewards);
  const levelRewards = Object.entries(LEVEL_REWARDS).map(([level, money]) => {
    const levelNumber = Number(level);
    return {
      level: levelNumber,
      money,
      status: claimedLevels.has(levelNumber)
        ? 'claimed'
        : mallLevel >= levelNumber ? 'ready' : 'locked',
    };
  });

  const readyCount = [
    ...main.filter((m) => m.status === 'ready'),
    ...daily.filter((m) => m.status === 'ready'),
    ...achievements.filter((a) => a.status === 'ready'),
    ...levelRewards.filter((l) => l.status === 'ready'),
  ].length;

  return {
    main,
    daily,
    dailyDateKey: missions.daily.dateKey,
    achievements,
    levelRewards,
    readyCount,
    bonusXp: missions.bonusXp,
    decorations: [...missions.decorations],
    stats: { ...missions.stats },
    mainClaimed: missions.claimedMain.length,
    mainTotal: MAIN_MISSIONS.length,
    achievementsClaimed: missions.claimedAchievements.length,
    achievementsTotal: ACHIEVEMENTS.length,
  };
}

// ── Resgate (idempotente) ────────────────────────────────────────────────────

function grantReward(state, reward) {
  const money = round2(reward.money ?? 0);
  const xp = Math.round(reward.xp ?? 0);
  if (money > 0) {
    state.stats.money = round2(state.stats.money + money);
    state.economy.totalRewards = round2((state.economy.totalRewards ?? 0) + money);
    recordFinanceEvent(state, {
      category: 'recompensas', label: 'Recompensa de missão/conquista', amount: money,
    });
  }
  if (xp > 0) {
    state.missions.bonusXp = clamp(state.missions.bonusXp + xp, 0, 1e6);
  }
  let decor = null;
  if (reward.decor && VALID_DECOR_IDS.has(reward.decor)
    && !state.missions.decorations.includes(reward.decor)) {
    state.missions.decorations.push(reward.decor);
    decor = reward.decor;
  }
  return { money, xp, decor };
}

/**
 * Resgata uma recompensa pronta. kind: 'main' | 'daily' | 'achievement' |
 * 'level'. Retorna { ok, money, xp, decor, title } ou { ok:false, reason }.
 * Clicar duas vezes / recarregar nunca paga de novo.
 */
export function claimMissionReward(state, kind, id, report = null, now = new Date()) {
  ensureDailyMissions(state, now, report);
  syncMissionStats(state, report);
  const missions = state.missions;

  if (kind === 'main') {
    const def = mainMissionById(id);
    if (!def) return { ok: false, reason: 'missao-inexistente' };
    if (missions.claimedMain.includes(id)) return { ok: false, reason: 'ja-resgatada' };
    if (currentMainMission(state)?.id !== id) return { ok: false, reason: 'fora-de-sequencia' };
    if (metricValue(state, def.metric, report) < def.target) {
      return { ok: false, reason: 'incompleta' };
    }
    missions.claimedMain.push(id);
    return { ok: true, title: def.title, ...grantReward(state, def.reward) };
  }

  if (kind === 'daily') {
    const entry = missions.daily.missions.find((m) => m.templateId === id);
    if (!entry) return { ok: false, reason: 'missao-inexistente' };
    if (entry.claimed) return { ok: false, reason: 'ja-resgatada' };
    if (dailyProgress(state, entry, report) < entry.target) {
      return { ok: false, reason: 'incompleta' };
    }
    entry.claimed = true;
    return { ok: true, title: entry.title, ...grantReward(state, entry.reward) };
  }

  if (kind === 'achievement') {
    const def = achievementById(id);
    if (!def) return { ok: false, reason: 'conquista-inexistente' };
    if (missions.claimedAchievements.includes(id)) {
      return { ok: false, reason: 'ja-resgatada' };
    }
    if (metricValue(state, def.metric, report) < def.target) {
      return { ok: false, reason: 'incompleta' };
    }
    missions.claimedAchievements.push(id);
    return { ok: true, title: def.title, ...grantReward(state, def.reward) };
  }

  if (kind === 'level') {
    const level = Number(id);
    const money = LEVEL_REWARDS[level];
    if (!money) return { ok: false, reason: 'nivel-inexistente' };
    if (missions.claimedLevelRewards.includes(level)) {
      return { ok: false, reason: 'ja-resgatada' };
    }
    if (effectiveMallLevel(state) < level) return { ok: false, reason: 'incompleta' };
    missions.claimedLevelRewards.push(level);
    return {
      ok: true, title: `Shopping nível ${level}`,
      ...grantReward(state, { money, xp: 0 }),
    };
  }

  return { ok: false, reason: 'tipo-inexistente' };
}

// ── Notificações discretas ───────────────────────────────────────────────────

/** Recompensas prontas para resgatar agora (chave estável + título). */
export function readyRewards(state, report = null, now = new Date()) {
  const reportData = missionReport(state, report, now);
  const ready = [];
  for (const mission of reportData.main) {
    if (mission.status === 'ready') {
      ready.push({ key: `main:${mission.id}`, kind: 'main', title: mission.title });
    }
  }
  for (const mission of reportData.daily) {
    if (mission.status === 'ready') {
      ready.push({
        key: `daily:${reportData.dailyDateKey}:${mission.id}`,
        kind: 'daily', title: mission.title,
      });
    }
  }
  for (const achievement of reportData.achievements) {
    if (achievement.status === 'ready') {
      ready.push({
        key: `achievement:${achievement.id}`, kind: 'achievement',
        title: achievement.title,
      });
    }
  }
  for (const levelReward of reportData.levelRewards) {
    if (levelReward.status === 'ready') {
      ready.push({
        key: `level:${levelReward.level}`, kind: 'level',
        title: `Shopping nível ${levelReward.level}`,
      });
    }
  }
  return ready;
}

/**
 * Mensagens de notificação para recompensas que ficaram prontas e ainda não
 * foram avisadas. Marca como avisadas (não repete). Com `summarize`, junta
 * várias num aviso só (abertura do jogo com progresso retroativo).
 */
export function collectMissionNotifications(state, report = null, now = new Date(), {
  summarize = false,
} = {}) {
  ensureMissionState(state, report);
  const ready = readyRewards(state, report, now);
  const notified = new Set(state.missions.notifiedKeys);
  const fresh = ready.filter((entry) => !notified.has(entry.key));
  for (const entry of ready) notified.add(entry.key);
  state.missions.notifiedKeys = [...notified].slice(-200);
  if (!fresh.length) return [];
  if (summarize && fresh.length > 1) {
    return [`${fresh.length} recompensas esperando resgate em Missões`];
  }
  return fresh.map((entry) => {
    if (entry.kind === 'achievement') return `Conquista desbloqueada: ${entry.title}`;
    if (entry.kind === 'level') return `Recompensa do nível ${entry.title.replace('Shopping nível ', '')} disponível`;
    if (entry.kind === 'daily') return `Missão diária concluída: ${entry.title}`;
    return `Missão concluída: ${entry.title}`;
  });
}
