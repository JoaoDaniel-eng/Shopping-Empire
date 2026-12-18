// ─────────────────────────────────────────────────────────────────────────────
// Marketing, publicidade e campanhas promocionais (Etapa 16) — lógica pura.
//
// A central de marketing mora no painel administrativo e usa o departamento
// de Marketing da Etapa 15 (equipe/gestor/melhorias afetam a eficiência das
// campanhas). Campanhas básicas (panfletagem e redes sociais) podem rodar
// sem o departamento, com eficiência menor; as demais exigem o departamento
// ativo — requisito sempre visível, nunca interface fingindo funcionar.
//
// Equilíbrio: bônus temporários com decaimento e tetos combinados (também
// com o evento de entretenimento da Etapa 14, aplicado na economia), limite
// de ações simultâneas, sem duplicar a mesma ação e resfriamento por ação.
// O fluxo extra continua passando por capacidade das lojas/atrações, filas,
// estacionamento e circulação vertical — marketing atrai, não ignora limite.
//
// Retorno honesto: antes de contratar, estimativa com faixa a partir da
// linha de base econômica atual; durante a ação, a economia atribui o
// resultado real comparando o shopping com e sem marketing (contrafactual
// do mesmo computeEconomy, ver accrueEconomy) e reparte entre as ações
// ativas pelo peso de cada uma. O relatório usa esses números, sem inventar.
// ─────────────────────────────────────────────────────────────────────────────

import { storeDefById } from '../data/catalog.js';
import { attractionMetaOf } from '../data/entertainmentConfig.js';
import {
  AD_SPACES, AUDIENCE_SEGMENTS, CAMPAIGNS, CAMPAIGN_FRONTS, MARKETING_CAPS,
  PROMOTIONS, PROMO_EVENTS, adSpaceById, campaignById, promoEventById,
  promotionById, segmentById,
} from '../data/marketingConfig.js';
import { effectiveMallLevel } from './progression.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';

const CAPS = MARKETING_CAPS;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round2 = (v) => Math.round(v * 100) / 100;
const round1 = (v) => Math.round(v * 10) / 10;
const finiteOr = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

export { CAMPAIGN_FRONTS };

// ── Estado persistido ────────────────────────────────────────────────────────

const emptyStats = () => ({
  campaignsStarted: 0,
  campaignsCompleted: 0,
  promotionsStarted: 0,
  promoEventsStarted: 0,
  promoEventsCompleted: 0,
  openingsDone: 0,
  adSpacesBought: 0,
  totalInvested: 0,
  totalExtraVisitors: 0,
  totalExtraRevenue: 0,
});

export function createMarketingState() {
  return {
    activeCampaigns: [], // { id, segmentId, startedAt, endsAt, cost, estimate, accrued }
    activePromotions: [],
    activePromoEvent: null, // { id, startedAt, endsAt, target, baseline, rewardClaimed, ... }
    activeOpening: null, // { key, label, kind, startedAt, endsAt, cost, accrued }
    pendingOpenings: [], // { key, label, kind, cost, createdAt, expiresAt }
    doneOpeningKeys: [],
    cooldowns: {}, // `${kind}:${id}` -> timestamp
    adSpaces: {}, // id -> nível 0–3
    history: [], // ações concluídas com resultado atribuído (mais recentes primeiro)
    stats: emptyStats(),
  };
}

export function ensureMarketingState(state) {
  if (!state.marketing || typeof state.marketing !== 'object') {
    state.marketing = createMarketingState();
  }
  const m = state.marketing;
  m.activeCampaigns = Array.isArray(m.activeCampaigns) ? m.activeCampaigns : [];
  m.activePromotions = Array.isArray(m.activePromotions) ? m.activePromotions : [];
  m.pendingOpenings = Array.isArray(m.pendingOpenings) ? m.pendingOpenings : [];
  m.doneOpeningKeys = Array.isArray(m.doneOpeningKeys) ? m.doneOpeningKeys : [];
  m.cooldowns = m.cooldowns && typeof m.cooldowns === 'object' ? m.cooldowns : {};
  m.adSpaces = m.adSpaces && typeof m.adSpaces === 'object' ? m.adSpaces : {};
  m.history = Array.isArray(m.history) ? m.history : [];
  m.stats = { ...emptyStats(), ...(m.stats && typeof m.stats === 'object' ? m.stats : {}) };
  return m;
}

const accruedOf = (raw) => ({
  extraVisitors: clamp(finiteOr(raw?.extraVisitors), 0, 1e12),
  extraCustomers: clamp(finiteOr(raw?.extraCustomers), 0, 1e12),
  extraRevenue: clamp(finiteOr(raw?.extraRevenue), -1e12, 1e12),
  extraNet: clamp(finiteOr(raw?.extraNet), -1e12, 1e12),
  popularityMinutes: clamp(finiteOr(raw?.popularityMinutes), 0, 1e9),
});

function sanitizeActive(raw, defOf, now, { withSegment = false } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const def = defOf(raw.id);
  if (!def) return null;
  const startedAt = finiteOr(raw.startedAt);
  const endsAt = finiteOr(raw.endsAt);
  if (!(startedAt > 0) || !(endsAt > startedAt) || endsAt - startedAt > 24 * 3600000) {
    return null;
  }
  const entry = {
    id: def.id,
    startedAt,
    endsAt,
    cost: clamp(finiteOr(raw.cost, def.cost), 0, 1e9),
    estimateExtraRevenue: clamp(finiteOr(raw.estimateExtraRevenue), 0, 1e12),
    estimateExtraVisitors: clamp(finiteOr(raw.estimateExtraVisitors), 0, 1e12),
    weight: clamp(finiteOr(raw.weight, 1), 0.01, 100),
    accrued: accruedOf(raw.accrued),
  };
  if (withSegment) entry.segmentId = segmentById(raw.segmentId).id;
  if (endsAt <= now) entry.expiredOffline = true;
  return entry;
}

function historyEntryOf(kind, def, entry, endedAt, extra = {}) {
  const accrued = accruedOf(entry.accrued);
  const rewardMoney = finiteOr(extra.rewardMoney);
  return {
    kind,
    id: def?.id ?? entry.id ?? entry.key,
    name: def?.name ?? entry.label ?? 'Ação de marketing',
    segmentId: entry.segmentId ?? null,
    startedAt: entry.startedAt,
    endedAt,
    cost: round2(entry.cost ?? 0),
    estimateExtraRevenue: round2(entry.estimateExtraRevenue ?? 0),
    estimateExtraVisitors: round2(entry.estimateExtraVisitors ?? 0),
    extraVisitors: round2(accrued.extraVisitors),
    extraCustomers: round2(accrued.extraCustomers),
    extraRevenue: round2(accrued.extraRevenue),
    extraNet: round2(accrued.extraNet),
    popularityBonus: round1(def?.popularityBonus ?? entry.popularityBonus ?? 0),
    rewardMoney: round2(rewardMoney),
    result: round2(accrued.extraNet - (entry.cost ?? 0) + rewardMoney),
    objectiveComplete: extra.objectiveComplete ?? null,
  };
}

function pushHistory(state, entry) {
  const m = ensureMarketingState(state);
  m.history.unshift(entry);
  m.history = m.history.slice(0, CAPS.historyLimit);
  m.stats.totalExtraVisitors = round2(clamp(
    m.stats.totalExtraVisitors + Math.max(0, entry.extraVisitors), 0, 1e12,
  ));
  m.stats.totalExtraRevenue = round2(clamp(
    m.stats.totalExtraRevenue + entry.extraRevenue, -1e12, 1e12,
  ));
}

/**
 * Saneia o bloco de marketing do save. Ação expirada durante a ausência
 * encerra com relatório (sem punição e sem efeito retroativo: a economia
 * offline usa o retrato do retorno, já sem a ação expirada — mesmo
 * comportamento do evento da Etapa 14).
 */
export function sanitizeMarketingState(state, raw, now = Date.now()) {
  const clean = createMarketingState();
  state.marketing = clean;
  if (!raw || typeof raw !== 'object') return clean;
  const stats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
  for (const key of Object.keys(clean.stats)) {
    clean.stats[key] = clamp(finiteOr(stats[key]), 0, 1e12);
  }
  for (const [key, value] of Object.entries(
    raw.cooldowns && typeof raw.cooldowns === 'object' ? raw.cooldowns : {},
  )) {
    const until = finiteOr(value);
    if (until > now && until <= now + 7 * 24 * 3600000) clean.cooldowns[key] = until;
  }
  for (const space of AD_SPACES) {
    const level = clamp(Math.round(finiteOr(raw.adSpaces?.[space.id])), 0, space.costs.length);
    if (level > 0) clean.adSpaces[space.id] = level;
  }
  clean.history = (Array.isArray(raw.history) ? raw.history : [])
    .filter((h) => h && typeof h === 'object' && typeof h.name === 'string')
    .slice(0, CAPS.historyLimit)
    .map((h) => ({
      kind: ['campanha', 'promocao', 'evento', 'abertura'].includes(h.kind) ? h.kind : 'campanha',
      id: String(h.id ?? ''),
      name: h.name.slice(0, 80),
      segmentId: h.segmentId ? segmentById(h.segmentId).id : null,
      startedAt: clamp(finiteOr(h.startedAt), 0, now + 86400000),
      endedAt: clamp(finiteOr(h.endedAt), 0, now + 86400000),
      cost: clamp(finiteOr(h.cost), 0, 1e9),
      estimateExtraRevenue: clamp(finiteOr(h.estimateExtraRevenue), 0, 1e12),
      estimateExtraVisitors: clamp(finiteOr(h.estimateExtraVisitors), 0, 1e12),
      extraVisitors: clamp(finiteOr(h.extraVisitors), 0, 1e12),
      extraCustomers: clamp(finiteOr(h.extraCustomers), 0, 1e12),
      extraRevenue: clamp(finiteOr(h.extraRevenue), -1e12, 1e12),
      extraNet: clamp(finiteOr(h.extraNet), -1e12, 1e12),
      popularityBonus: clamp(finiteOr(h.popularityBonus), 0, 50),
      rewardMoney: clamp(finiteOr(h.rewardMoney), 0, 1e9),
      result: clamp(finiteOr(h.result), -1e12, 1e12),
      objectiveComplete: typeof h.objectiveComplete === 'boolean' ? h.objectiveComplete : null,
    }));
  clean.doneOpeningKeys = (Array.isArray(raw.doneOpeningKeys) ? raw.doneOpeningKeys : [])
    .filter((k) => typeof k === 'string').slice(-60);
  clean.pendingOpenings = (Array.isArray(raw.pendingOpenings) ? raw.pendingOpenings : [])
    .filter((o) => o && typeof o.key === 'string' && finiteOr(o.expiresAt) > now
      && !clean.doneOpeningKeys.includes(o.key))
    .slice(0, 5)
    .map((o) => ({
      key: o.key.slice(0, 80),
      label: String(o.label ?? 'Novidade').slice(0, 80),
      kind: ['loja', 'atracao', 'andar', 'setor'].includes(o.kind) ? o.kind : 'loja',
      cost: clamp(finiteOr(o.cost, 4000), 0, 1e9),
      createdAt: clamp(finiteOr(o.createdAt, now), 0, now),
      expiresAt: Math.min(finiteOr(o.expiresAt), now + CAPS.openingWindowMinutes * 60000),
    }));

  const seenCampaigns = new Set();
  for (const rawEntry of Array.isArray(raw.activeCampaigns) ? raw.activeCampaigns : []) {
    const entry = sanitizeActive(rawEntry, campaignById, now, { withSegment: true });
    if (!entry || seenCampaigns.has(entry.id)) continue;
    seenCampaigns.add(entry.id);
    if (entry.expiredOffline) {
      pushHistory(state, historyEntryOf('campanha', campaignById(entry.id), entry, entry.endsAt));
      clean.stats.campaignsCompleted += 1;
    } else if (clean.activeCampaigns.length < CAPS.maxCampaignsWithDepartment) {
      clean.activeCampaigns.push(entry);
    }
  }
  const seenPromotions = new Set();
  for (const rawEntry of Array.isArray(raw.activePromotions) ? raw.activePromotions : []) {
    const entry = sanitizeActive(rawEntry, promotionById, now);
    if (!entry || seenPromotions.has(entry.id)) continue;
    seenPromotions.add(entry.id);
    if (entry.expiredOffline) {
      pushHistory(state, historyEntryOf('promocao', promotionById(entry.id), entry, entry.endsAt));
    } else if (clean.activePromotions.length < CAPS.maxPromotions) {
      clean.activePromotions.push(entry);
    }
  }
  const promoEvent = sanitizeActive(raw.activePromoEvent, promoEventById, now);
  if (promoEvent) {
    const def = promoEventById(promoEvent.id);
    const target = finiteOr(raw.activePromoEvent.target);
    if (target > 0 && target <= 1e12) {
      const baseline = raw.activePromoEvent.baseline ?? {};
      const full = {
        ...promoEvent,
        target: round2(target),
        baseline: {
          customers: clamp(finiteOr(baseline.customers), 0, 1e15),
          attractionVisitors: clamp(finiteOr(baseline.attractionVisitors), 0, 1e15),
          revenue: clamp(finiteOr(baseline.revenue), 0, 1e15),
        },
        rewardClaimed: raw.activePromoEvent.rewardClaimed === true,
      };
      if (promoEvent.expiredOffline) {
        pushHistory(state, historyEntryOf('evento', def, full, full.endsAt, {
          objectiveComplete: full.rewardClaimed,
          rewardMoney: full.rewardClaimed ? def.reward.money : 0,
        }));
      } else {
        clean.activePromoEvent = full;
      }
    }
  }
  const opening = raw.activeOpening;
  if (opening && typeof opening === 'object' && typeof opening.key === 'string') {
    const startedAt = finiteOr(opening.startedAt);
    const endsAt = finiteOr(opening.endsAt);
    if (startedAt > 0 && endsAt > startedAt && endsAt - startedAt <= 3600000) {
      const entry = {
        key: opening.key.slice(0, 80),
        label: String(opening.label ?? 'Inauguração').slice(0, 80),
        kind: ['loja', 'atracao', 'andar', 'setor'].includes(opening.kind) ? opening.kind : 'loja',
        startedAt,
        endsAt,
        cost: clamp(finiteOr(opening.cost), 0, 1e9),
        estimateExtraRevenue: clamp(finiteOr(opening.estimateExtraRevenue), 0, 1e12),
        estimateExtraVisitors: clamp(finiteOr(opening.estimateExtraVisitors), 0, 1e12),
        weight: clamp(finiteOr(opening.weight, 1), 0.01, 100),
        accrued: accruedOf(opening.accrued),
        popularityBonus: CAPS.openingPopularityBonus,
      };
      if (endsAt <= now) {
        pushHistory(state, historyEntryOf('abertura', null, entry, endsAt));
      } else {
        clean.activeOpening = entry;
      }
    }
  }
  return clean;
}

// ── Equipe, espaços e público ────────────────────────────────────────────────

/** Departamento de marketing ativo? (estrutura da Etapa 15) */
export function marketingDepartmentActive(state) {
  return state.administration?.departments?.marketing?.activated === true;
}

/**
 * Fator de eficiência da equipe de marketing sobre as campanhas: sem
 * departamento, campanha básica roda a 65%; com departamento, equipe,
 * gestor (nível) e melhorias elevam até o teto. Leitura direta do estado
 * persistido (sem relatório pesado no caminho quente da economia).
 */
export function marketingTeamFactor(state) {
  const dept = state.administration?.departments?.marketing;
  if (!dept?.activated) {
    return {
      factor: CAPS.noDepartmentFactor, departmentActive: false,
      headcount: 0, managerLevel: 0, upgradeLevels: 0,
    };
  }
  const staff = dept.staff && typeof dept.staff === 'object' ? dept.staff : {};
  const headcount = Object.values(staff)
    .reduce((sum, n) => sum + clamp(Math.round(finiteOr(n)), 0, 30), 0);
  const managerLevel = dept.managerId
    ? clamp(Math.round(finiteOr(dept.managerLevel, 1)), 1, 5) : 0;
  const upgradeLevels = Object.values(
    dept.upgrades && typeof dept.upgrades === 'object' ? dept.upgrades : {},
  ).reduce((sum, n) => sum + clamp(Math.round(finiteOr(n)), 0, 3), 0);
  const factor = clamp(
    0.8 + Math.min(headcount, 12) * 0.015
      + (managerLevel ? 0.05 + managerLevel * 0.012 : 0)
      + upgradeLevels * 0.015,
    CAPS.teamFactorMin, CAPS.teamFactorMax,
  );
  return {
    factor: round2(factor), departmentActive: true,
    headcount, managerLevel, upgradeLevels,
  };
}

/** Fator de alcance dos espaços publicitários comprados (com teto). */
export function adSpaceFactor(state) {
  const levels = state.marketing?.adSpaces ?? {};
  let bonus = 0;
  let totalLevels = 0;
  for (const space of AD_SPACES) {
    const level = clamp(Math.round(finiteOr(levels[space.id])), 0, space.costs.length);
    bonus += level * space.reachPerLevel;
    totalLevels += level;
  }
  return {
    factor: round2(Math.min(CAPS.adSpaceFactorCap, 1 + bonus)),
    bonus: round2(Math.min(CAPS.adSpaceFactorCap - 1, bonus)),
    totalLevels,
  };
}

/**
 * Afinidade de um segmento com o shopping atual (0–100): quantos
 * estabelecimentos combinam com a preferência dele. Campanha mirando o
 * segmento rende de 75% (sem afinidade) a 125% (afinidade total).
 */
export function segmentAffinity(state, segmentId) {
  const segment = segmentById(segmentId);
  const stores = state.stores ?? [];
  if (segment.id === 'geral' || stores.length === 0) {
    return {
      segment, score: segment.id === 'geral' ? 50 : 0,
      matching: stores.length, total: stores.length, factor: 1,
    };
  }
  const matching = stores.filter((instance) => {
    const def = storeDefById(instance.typeId);
    if (!def) return false;
    if (segment.categories.includes(def.category)) return true;
    const group = attractionMetaOf(def.id)?.group;
    return group ? segment.groups.includes(group) : false;
  }).length;
  const share = matching / stores.length;
  const score = Math.round(clamp(share * 80 + Math.min(matching, 5) * 4, 0, 100));
  return {
    segment, score, matching, total: stores.length,
    factor: round2(0.75 + (score / 100) * 0.5),
  };
}

// ── Efeitos ativos ───────────────────────────────────────────────────────────

/** Força atual de uma ação (decaimento linear até o piso no fim). */
export function actionStrength(entry, now = Date.now()) {
  const span = Math.max(1, entry.endsAt - entry.startedAt);
  const progress = clamp((now - entry.startedAt) / span, 0, 1);
  return 1 - (1 - CAPS.decayFloor) * progress;
}

/** Força média ao longo da duração (entra na estimativa honesta). */
export const averageStrength = () => (1 + CAPS.decayFloor) / 2;

function activeEntries(state, now, { includeJustEnded = false } = {}) {
  const m = state.marketing;
  if (!m) return [];
  const team = marketingTeamFactor(state).factor;
  const spaces = adSpaceFactor(state).factor;
  const entries = [];
  for (const entry of m.activeCampaigns ?? []) {
    const def = campaignById(entry.id);
    if (!def || (now >= entry.endsAt && !includeJustEnded)) continue;
    const affinity = segmentAffinity(state, entry.segmentId).factor;
    const strength = actionStrength(entry, now) * team * spaces * affinity;
    entries.push({
      kind: 'campanha', def, entry, strength,
      trafficBonus: def.trafficBonus * strength,
      popularityBonus: def.popularityBonus * strength,
      // Visitante qualificado: conversão em vendas proporcional ao fluxo.
      salesBonus: { scope: 'all', key: null, factor: 1 + def.trafficBonus * 0.6 },
    });
  }
  for (const entry of m.activePromotions ?? []) {
    const def = promotionById(entry.id);
    if (!def || (now >= entry.endsAt && !includeJustEnded)) continue;
    const strength = actionStrength(entry, now) * (0.85 + 0.15 * team);
    entries.push({
      kind: 'promocao', def, entry, strength,
      trafficBonus: def.trafficBonus * strength,
      popularityBonus: def.popularityBonus * strength,
      salesBonus: def.salesBonus,
    });
  }
  if (m.activePromoEvent && (now < m.activePromoEvent.endsAt || includeJustEnded)) {
    const def = promoEventById(m.activePromoEvent.id);
    if (def) {
      const strength = actionStrength(m.activePromoEvent, now) * (0.85 + 0.15 * team);
      entries.push({
        kind: 'evento', def, entry: m.activePromoEvent, strength,
        trafficBonus: def.trafficBonus * strength,
        popularityBonus: def.popularityBonus * strength,
        salesBonus: def.salesBonus,
      });
    }
  }
  if (m.activeOpening && (now < m.activeOpening.endsAt || includeJustEnded)) {
    const strength = actionStrength(m.activeOpening, now);
    entries.push({
      kind: 'abertura',
      def: {
        id: m.activeOpening.key, name: `Inauguração: ${m.activeOpening.label}`,
        color: '#c9a227', icon: 'spark',
      },
      entry: m.activeOpening, strength,
      trafficBonus: CAPS.openingTrafficBonus * strength,
      popularityBonus: CAPS.openingPopularityBonus * strength,
      salesBonus: { scope: 'all', key: null, factor: 1 + CAPS.openingTrafficBonus * 0.5 },
    });
  }
  return entries;
}

function salesBonusMatches(bonus, def) {
  if (!bonus || !def) return false;
  if (bonus.scope === 'all') return true;
  if (bonus.scope === 'category') return def.category === bonus.key;
  if (bonus.scope === 'group') return attractionMetaOf(def.id)?.group === bonus.key;
  return false;
}

/**
 * Efeitos temporários do marketing no instante: fluxo potencial,
 * popularidade e fator de vendas por estabelecimento — tudo com teto.
 * A economia aplica o teto combinado com o evento da Etapa 14.
 */
export function marketingEffects(state, now = Date.now()) {
  const entries = activeEntries(state, now);
  const trafficBonus = Math.min(
    CAPS.trafficBonusCap,
    entries.reduce((sum, e) => sum + e.trafficBonus, 0),
  );
  const popularityBonus = Math.min(
    CAPS.popularityBonusCap,
    entries.reduce((sum, e) => sum + e.popularityBonus, 0),
  );
  return {
    active: entries.length > 0,
    entries,
    trafficBonus: round2(trafficBonus * 10000) / 10000,
    trafficFactor: 1 + trafficBonus,
    popularityBonus: round1(popularityBonus),
    reach: entries.reduce((sum, e) => sum + (e.def.reach ?? 0), 0),
    salesFactorFor(def) {
      let factor = 1;
      for (const e of entries) {
        if (salesBonusMatches(e.salesBonus, def)) {
          factor *= 1 + (e.salesBonus.factor - 1) * Math.min(e.strength, 1.15);
        }
      }
      return Math.min(CAPS.salesFactorCap, factor);
    },
  };
}

// ── Requisitos e estimativa ──────────────────────────────────────────────────

function reputationOf(state) {
  const raw = Number(state.reputation?.score ?? state.stats?.reputation);
  return Number.isFinite(raw) && raw > 5 ? Math.min(100, raw) : 0;
}

/** Requisitos faltantes de uma ação/espaço, em texto legível. */
export function marketingRequirementGaps(state, def, { basic = false } = {}) {
  const req = def.requirements ?? {};
  const gaps = [];
  if (!basic && !marketingDepartmentActive(state)) {
    gaps.push('departamento de Marketing ativo (Funcionários → Administração)');
  }
  if (req.mallLevel && effectiveMallLevel(state) < req.mallLevel) {
    gaps.push(`shopping nível ${req.mallLevel}`);
  }
  if (req.reputation && reputationOf(state) < req.reputation) {
    gaps.push(`reputação ${req.reputation}`);
  }
  const stores = state.stores ?? [];
  if (req.stores && stores.length < req.stores) {
    gaps.push(`${req.stores} estabelecimentos abertos`);
  }
  if (req.attractions) {
    const count = stores.filter((s) => attractionMetaOf(s.typeId)).length;
    if (count < req.attractions) gaps.push(`${req.attractions} atrações abertas`);
  }
  for (const [category, count] of Object.entries(req.categories ?? {})) {
    const have = stores.filter(
      (s) => storeDefById(s.typeId)?.category === category,
    ).length;
    if (have < count) gaps.push(`${count} estabelecimento(s) da categoria`);
  }
  for (const [group, count] of Object.entries(req.groups ?? {})) {
    const have = stores.filter(
      (s) => attractionMetaOf(s.typeId)?.group === group,
    ).length;
    if (have < count) gaps.push('atração da frente correspondente');
  }
  return gaps;
}

const baselineOf = (baseline) => ({
  trafficPerMin: Math.max(0, finiteOr(baseline?.trafficPerMin)),
  customersPerMin: Math.max(0, finiteOr(baseline?.customersPerMin)),
  grossPerMin: Math.max(0, finiteOr(baseline?.grossPerMin)),
  salesPerMin: Math.max(0, finiteOr(baseline?.salesPerMin)),
  categorySalesPerMin: baseline?.categorySalesPerMin ?? {},
  groupSalesPerMin: baseline?.groupSalesPerMin ?? {},
  potentialCustomersPerMin: Math.max(0, finiteOr(baseline?.potentialCustomersPerMin)),
});

/**
 * Estimativa honesta de retorno antes de contratar, a partir da linha de
 * base econômica atual (sem a ação): visitantes e receita adicionais
 * esperados no período, com faixa de ±25% (capacidade/fila podem segurar
 * parte do fluxo extra). Não promete o que a economia não entregaria.
 */
export function estimateMarketingAction(state, def, {
  kind = 'campanha', segmentId = 'geral', baseline = null,
} = {}) {
  const base = baselineOf(baseline);
  const team = marketingTeamFactor(state).factor;
  const spaces = adSpaceFactor(state).factor;
  const affinity = kind === 'campanha'
    ? segmentAffinity(state, segmentId).factor : 1;
  const strength = averageStrength()
    * (kind === 'campanha' ? team * spaces * affinity : 0.85 + 0.15 * team);
  const trafficBonus = Math.min(CAPS.trafficBonusCap, (def.trafficBonus ?? 0) * strength);
  const duration = def.durationMinutes ?? CAPS.openingDurationMinutes;
  const extraVisitors = base.trafficPerMin * trafficBonus * duration;
  // Conversão marginal honesta: visitante extra só vira receita se houver
  // capacidade ociosa (equipe/fila). Shopping saturado converte pouco —
  // marketing não ignora capacidade, e a estimativa diz isso antes.
  const headroomPerMin = base.potentialCustomersPerMin > 0
    ? Math.max(0, base.potentialCustomersPerMin - base.customersPerMin)
    : base.trafficPerMin * trafficBonus;
  const extraCustomersPerMin = Math.min(
    base.trafficPerMin * trafficBonus,
    headroomPerMin * 0.5 + base.trafficPerMin * trafficBonus * 0.03,
  );
  const extraCustomers = extraCustomersPerMin * duration;
  let salesShareBonus = kind === 'campanha'
    ? trafficBonus * 0.6
    : kind === 'abertura' ? trafficBonus * 0.5 : 0;
  const bonus = def.salesBonus;
  if (bonus) {
    const scopedSales = bonus.scope === 'all'
      ? base.salesPerMin
      : bonus.scope === 'category'
        ? finiteOr(base.categorySalesPerMin[bonus.key])
        : finiteOr(base.groupSalesPerMin[bonus.key]);
    salesShareBonus = base.salesPerMin > 0
      ? (scopedSales / base.salesPerMin) * (bonus.factor - 1) * Math.min(strength, 1.15)
      : 0;
  }
  const grossPerCustomer = base.customersPerMin > 0
    ? base.grossPerMin / base.customersPerMin : 0;
  const extraRevenue = grossPerCustomer * extraCustomers
    + base.grossPerMin * salesShareBonus * duration;
  const cost = def.cost ?? 0;
  return {
    extraVisitors: round2(extraVisitors),
    extraCustomers: round2(extraCustomers),
    extraRevenue: round2(extraRevenue),
    extraRevenueLow: round2(extraRevenue * 0.65),
    extraRevenueHigh: round2(extraRevenue * 1.35),
    cost,
    estimatedResult: round2(extraRevenue - cost),
    costPerVisitor: extraVisitors > 0 ? round2(cost / extraVisitors) : null,
    trafficBonusPercent: round1(trafficBonus * 100),
    strength: round2(strength),
  };
}

// ── Iniciar ações ────────────────────────────────────────────────────────────

function chargeMarketing(state, cost, label = 'Ação de marketing') {
  state.stats.money = round2(state.stats.money - cost);
  recordFinanceEvent(state, {
    category: 'marketing', label, amount: -cost, investment: true,
  });
  if (state.economy) {
    state.economy.totalMarketingCosts = round2(
      (state.economy.totalMarketingCosts ?? 0) + cost,
    );
  }
  const m = ensureMarketingState(state);
  m.stats.totalInvested = round2(m.stats.totalInvested + cost);
}

function cooldownRemaining(state, kind, id, now) {
  const until = state.marketing?.cooldowns?.[`${kind}:${id}`] ?? 0;
  return Math.max(0, until - now);
}

function validateStart(state, def, kind, now) {
  const gaps = marketingRequirementGaps(state, def, { basic: def.basic === true });
  if (gaps.length) {
    return { ok: false, reason: 'requisitos', message: `${def.name} exige ${gaps.join(', ')}.` };
  }
  const cooling = cooldownRemaining(state, kind, def.id, now);
  if (cooling > 0) {
    return {
      ok: false, reason: 'resfriamento',
      message: `${def.name} em resfriamento por mais ${Math.ceil(cooling / 60000)} min.`,
    };
  }
  if (spendableMoney(state) < def.cost) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente para ${def.name} (custa R$ ${def.cost.toLocaleString('pt-BR')}).`,
    };
  }
  return { ok: true };
}

export function startCampaign(state, campaignId, segmentId = 'geral', baseline = null, now = Date.now()) {
  ensureMarketingState(state);
  const def = campaignById(campaignId);
  if (!def) return { ok: false, reason: 'invalida', message: 'Campanha desconhecida.' };
  const m = state.marketing;
  if (m.activeCampaigns.some((c) => c.id === def.id && now < c.endsAt)) {
    return { ok: false, reason: 'duplicada', message: `${def.name} já está no ar.` };
  }
  const maxActive = marketingDepartmentActive(state)
    ? CAPS.maxCampaignsWithDepartment : CAPS.maxCampaignsWithoutDepartment;
  const activeCount = m.activeCampaigns.filter((c) => now < c.endsAt).length;
  if (activeCount >= maxActive) {
    return {
      ok: false, reason: 'limite',
      message: `Limite de ${maxActive} campanha(s) simultânea(s)${marketingDepartmentActive(state) ? '' : ' sem o departamento de Marketing'}.`,
    };
  }
  const valid = validateStart(state, def, 'campanha', now);
  if (!valid.ok) return valid;
  const segment = segmentById(segmentId);
  const estimate = estimateMarketingAction(state, def, {
    kind: 'campanha', segmentId: segment.id, baseline,
  });
  chargeMarketing(state, def.cost, `Campanha: ${def.name}`);
  const entry = {
    id: def.id,
    segmentId: segment.id,
    startedAt: now,
    endsAt: now + def.durationMinutes * 60000,
    cost: def.cost,
    estimateExtraRevenue: estimate.extraRevenue,
    estimateExtraVisitors: estimate.extraVisitors,
    weight: Math.max(0.01, def.trafficBonus * 100 + def.popularityBonus),
    accrued: accruedOf(null),
  };
  m.activeCampaigns.push(entry);
  m.stats.campaignsStarted += 1;
  return { ok: true, def, entry, estimate };
}

export function startPromotion(state, promotionId, baseline = null, now = Date.now()) {
  ensureMarketingState(state);
  const def = promotionById(promotionId);
  if (!def) return { ok: false, reason: 'invalida', message: 'Promoção desconhecida.' };
  const m = state.marketing;
  if (m.activePromotions.some((p) => p.id === def.id && now < p.endsAt)) {
    return { ok: false, reason: 'duplicada', message: `${def.name} já está ativa.` };
  }
  if (m.activePromotions.filter((p) => now < p.endsAt).length >= CAPS.maxPromotions) {
    return {
      ok: false, reason: 'limite',
      message: `Limite de ${CAPS.maxPromotions} promoções simultâneas.`,
    };
  }
  const valid = validateStart(state, def, 'promocao', now);
  if (!valid.ok) return valid;
  const estimate = estimateMarketingAction(state, def, { kind: 'promocao', baseline });
  chargeMarketing(state, def.cost, `Promoção: ${def.name}`);
  const entry = {
    id: def.id,
    startedAt: now,
    endsAt: now + def.durationMinutes * 60000,
    cost: def.cost,
    estimateExtraRevenue: estimate.extraRevenue,
    estimateExtraVisitors: estimate.extraVisitors,
    weight: Math.max(0.01, def.trafficBonus * 100 + (def.salesBonus.factor - 1) * 60),
    accrued: accruedOf(null),
  };
  m.activePromotions.push(entry);
  m.stats.promotionsStarted += 1;
  return { ok: true, def, entry, estimate };
}

/** Objetivo concreto do evento promocional para o tamanho do shopping. */
export function promoEventTarget(state, def) {
  const stores = Math.max(1, (state.stores ?? []).length);
  return Math.round(def.objective.base + def.objective.perStore * stores);
}

export function startPromoEvent(state, eventId, metrics = null, baseline = null, now = Date.now()) {
  ensureMarketingState(state);
  const def = promoEventById(eventId);
  if (!def) return { ok: false, reason: 'invalido', message: 'Evento promocional desconhecido.' };
  const m = state.marketing;
  if (m.activePromoEvent && (now < m.activePromoEvent.endsAt || includeJustEnded)) {
    return {
      ok: false, reason: 'evento-ativo',
      message: 'Já há um evento promocional acontecendo. Espere ele terminar.',
    };
  }
  const valid = validateStart(state, def, 'evento', now);
  if (!valid.ok) return valid;
  const estimate = estimateMarketingAction(state, def, { kind: 'evento', baseline });
  chargeMarketing(state, def.cost, `Evento promocional: ${def.name}`);
  m.activePromoEvent = {
    id: def.id,
    startedAt: now,
    endsAt: now + def.durationMinutes * 60000,
    cost: def.cost,
    estimateExtraRevenue: estimate.extraRevenue,
    estimateExtraVisitors: estimate.extraVisitors,
    weight: Math.max(0.01, def.trafficBonus * 100 + (def.salesBonus.factor - 1) * 60),
    target: promoEventTarget(state, def),
    baseline: {
      customers: finiteOr(metrics?.customers),
      attractionVisitors: finiteOr(metrics?.attractionVisitors),
      revenue: finiteOr(metrics?.revenue),
    },
    rewardClaimed: false,
    accrued: accruedOf(null),
  };
  m.stats.promoEventsStarted += 1;
  return { ok: true, def, entry: m.activePromoEvent, estimate };
}

export function promoEventProgress(state, metrics, now = Date.now()) {
  const active = state.marketing?.activePromoEvent;
  if (!active || now >= active.endsAt) return null;
  const def = promoEventById(active.id);
  if (!def) return null;
  const metric = def.objective.metric;
  const current = metric === 'customers'
    ? finiteOr(metrics?.customers)
    : metric === 'attractionVisitors'
      ? finiteOr(metrics?.attractionVisitors)
      : finiteOr(metrics?.revenue);
  const base = metric === 'customers'
    ? active.baseline.customers
    : metric === 'attractionVisitors'
      ? active.baseline.attractionVisitors
      : active.baseline.revenue;
  const progress = Math.max(0, round2(current - base));
  return {
    def, progress, target: active.target,
    percent: clamp((progress / active.target) * 100, 0, 100),
    complete: progress >= active.target,
    rewardClaimed: active.rewardClaimed,
    remainingMs: active.endsAt - now,
    label: def.objective.label,
  };
}

// ── Inaugurações ─────────────────────────────────────────────────────────────

const OPENING_COSTS = { loja: 4000, atracao: 6000, andar: 15000, setor: 10000 };

/**
 * Registra uma inauguração possível (loja importante, atração, andar ou
 * setor recém-construído). O jogador organiza se quiser, dentro da janela;
 * uma vez por construção, sem obrigar.
 */
export function registerOpening(state, { key, label, kind = 'loja' } = {}, now = Date.now()) {
  ensureMarketingState(state);
  const m = state.marketing;
  if (!key || m.doneOpeningKeys.includes(key)
    || m.pendingOpenings.some((o) => o.key === key)
    || m.activeOpening?.key === key) {
    return null;
  }
  const opening = {
    key: String(key).slice(0, 80),
    label: String(label ?? 'Novidade').slice(0, 80),
    kind: OPENING_COSTS[kind] ? kind : 'loja',
    cost: OPENING_COSTS[kind] ?? OPENING_COSTS.loja,
    createdAt: now,
    expiresAt: now + CAPS.openingWindowMinutes * 60000,
  };
  m.pendingOpenings = [opening, ...m.pendingOpenings].slice(0, 5);
  return opening;
}

export function startOpening(state, key, baseline = null, now = Date.now()) {
  ensureMarketingState(state);
  const m = state.marketing;
  const pending = m.pendingOpenings.find((o) => o.key === key);
  if (!pending) return { ok: false, reason: 'invalida', message: 'Inauguração não está mais disponível.' };
  if (now >= pending.expiresAt) {
    m.pendingOpenings = m.pendingOpenings.filter((o) => o.key !== key);
    return { ok: false, reason: 'expirada', message: 'A janela dessa inauguração já passou.' };
  }
  if (m.activeOpening && (now < m.activeOpening.endsAt || includeJustEnded)) {
    return { ok: false, reason: 'outra-ativa', message: 'Já há uma inauguração acontecendo.' };
  }
  if (spendableMoney(state) < pending.cost) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente para a inauguração (custa R$ ${pending.cost.toLocaleString('pt-BR')}).`,
    };
  }
  const def = {
    trafficBonus: CAPS.openingTrafficBonus,
    durationMinutes: CAPS.openingDurationMinutes,
    cost: pending.cost,
  };
  const estimate = estimateMarketingAction(state, def, { kind: 'abertura', baseline });
  chargeMarketing(state, pending.cost, `Inauguração: ${pending.label}`);
  m.pendingOpenings = m.pendingOpenings.filter((o) => o.key !== key);
  m.doneOpeningKeys = [...m.doneOpeningKeys, key].slice(-60);
  m.activeOpening = {
    key, label: pending.label, kind: pending.kind,
    startedAt: now,
    endsAt: now + CAPS.openingDurationMinutes * 60000,
    cost: pending.cost,
    estimateExtraRevenue: estimate.extraRevenue,
    estimateExtraVisitors: estimate.extraVisitors,
    weight: CAPS.openingTrafficBonus * 100 + CAPS.openingPopularityBonus,
    accrued: accruedOf(null),
    popularityBonus: CAPS.openingPopularityBonus,
  };
  m.stats.openingsDone += 1;
  if (state.missions) {
    state.missions.bonusXp = clamp(
      (state.missions.bonusXp ?? 0) + CAPS.openingXp, 0, 1e6,
    );
  }
  return { ok: true, entry: m.activeOpening, estimate, xp: CAPS.openingXp };
}

// ── Espaços publicitários ────────────────────────────────────────────────────

export function buyAdSpace(state, spaceId, now = Date.now()) {
  ensureMarketingState(state);
  const def = adSpaceById(spaceId);
  if (!def) return { ok: false, reason: 'invalido', message: 'Espaço publicitário desconhecido.' };
  const m = state.marketing;
  const level = clamp(Math.round(finiteOr(m.adSpaces[def.id])), 0, def.costs.length);
  if (level >= def.costs.length) {
    return { ok: false, reason: 'maximo', message: `${def.name} já está no nível máximo.` };
  }
  const gaps = marketingRequirementGaps(state, def, { basic: level === 0 && def.id === 'totem-entrada' });
  if (gaps.length) {
    return { ok: false, reason: 'requisitos', message: `${def.name} exige ${gaps.join(', ')}.` };
  }
  const cost = def.costs[level];
  if (spendableMoney(state) < cost) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente para ${def.name} (custa R$ ${cost.toLocaleString('pt-BR')}).`,
    };
  }
  chargeMarketing(state, cost, `Espaço publicitário: ${def.name}`);
  m.adSpaces[def.id] = level + 1;
  m.stats.adSpacesBought += 1;
  return { ok: true, def, level: level + 1, cost };
}

// ── Atribuição de resultado e sincronização ──────────────────────────────────

/**
 * Reparte o resultado incremental real do período (calculado pela economia
 * comparando com/sem marketing) entre as ações ativas, pelo peso de cada
 * uma. É o número que alimenta o relatório de retorno.
 */
export function accrueMarketingAttribution(state, minutes, incremental, now = Date.now()) {
  const m = state.marketing;
  if (!m || !(minutes > 0)) return;
  // includeJustEnded: tick que salta além do fim da ação ainda atribui o
  // período decorrido (a força usa o decaimento no fim da duração).
  const entries = activeEntries(state, now, { includeJustEnded: true });
  if (!entries.length) return;
  const totalWeight = entries.reduce((sum, e) => sum + (e.entry.weight ?? 1), 0) || 1;
  for (const e of entries) {
    const share = (e.entry.weight ?? 1) / totalWeight;
    const accrued = e.entry.accrued ?? accruedOf(null);
    accrued.extraVisitors = round2(accrued.extraVisitors
      + Math.max(0, finiteOr(incremental?.extraVisitors)) * share);
    accrued.extraCustomers = round2(accrued.extraCustomers
      + Math.max(0, finiteOr(incremental?.extraCustomers)) * share);
    accrued.extraRevenue = round2(accrued.extraRevenue
      + finiteOr(incremental?.extraRevenue) * share);
    accrued.extraNet = round2(accrued.extraNet
      + finiteOr(incremental?.extraNet) * share);
    accrued.popularityMinutes = round2(accrued.popularityMinutes
      + e.popularityBonus * minutes);
    e.entry.accrued = accrued;
  }
}

/**
 * Sincroniza com o relógio: objetivo do evento promocional paga uma única
 * vez; ações expiradas encerram com relatório e resfriamento, sem punição.
 * Devolve avisos para a fila de notificações.
 */
export function syncMarketing(state, metrics = null, now = Date.now()) {
  ensureMarketingState(state);
  const m = state.marketing;
  const notices = [];
  const finish = (kind, def, entry, extra = {}) => {
    const history = historyEntryOf(kind, def, entry, entry.endsAt, extra);
    pushHistory(state, history);
    if (def?.cooldownMinutes) {
      m.cooldowns[`${kind}:${def.id}`] = entry.endsAt + def.cooldownMinutes * 60000;
    }
    notices.push({
      type: 'marketing-ended', kind, def, history,
      message: `${history.name} terminou: resultado ${history.result >= 0 ? '+' : '−'}R$ ${Math.abs(Math.round(history.result)).toLocaleString('pt-BR')} (investimento R$ ${Math.round(history.cost).toLocaleString('pt-BR')}, receita adicional R$ ${Math.round(history.extraRevenue).toLocaleString('pt-BR')}).`,
    });
  };
  m.activeCampaigns = m.activeCampaigns.filter((entry) => {
    if (now < entry.endsAt) return true;
    finish('campanha', campaignById(entry.id), entry);
    m.stats.campaignsCompleted += 1;
    return false;
  });
  m.activePromotions = m.activePromotions.filter((entry) => {
    if (now < entry.endsAt) return true;
    finish('promocao', promotionById(entry.id), entry);
    return false;
  });
  if (m.activePromoEvent) {
    const def = promoEventById(m.activePromoEvent.id);
    if (!def) {
      m.activePromoEvent = null;
    } else if (now < m.activePromoEvent.endsAt) {
      const progress = promoEventProgress(state, metrics, now);
      if (progress?.complete && !m.activePromoEvent.rewardClaimed) {
        m.activePromoEvent.rewardClaimed = true;
        m.stats.promoEventsCompleted += 1;
        state.stats.money = round2(state.stats.money + def.reward.money);
        recordFinanceEvent(state, {
          category: 'recompensas', label: `Recompensa do evento promocional ${def.name}`,
          amount: def.reward.money, now,
        });
        if (state.economy) {
          state.economy.totalRewards = round2(
            (state.economy.totalRewards ?? 0) + def.reward.money,
          );
        }
        if (state.missions) {
          state.missions.bonusXp = clamp(
            (state.missions.bonusXp ?? 0) + def.reward.xp, 0, 1e6,
          );
        }
        notices.push({
          type: 'marketing-event-complete', def,
          message: `Objetivo do ${def.name} cumprido: +R$ ${def.reward.money.toLocaleString('pt-BR')} e +${def.reward.xp} XP`,
        });
      }
    } else {
      finish('evento', def, m.activePromoEvent, {
        objectiveComplete: m.activePromoEvent.rewardClaimed,
        rewardMoney: m.activePromoEvent.rewardClaimed ? def.reward.money : 0,
      });
      m.activePromoEvent = null;
    }
  }
  if (m.activeOpening && now >= m.activeOpening.endsAt) {
    finish('abertura', null, m.activeOpening);
    m.activeOpening = null;
  }
  m.pendingOpenings = m.pendingOpenings.filter((o) => now < o.expiresAt);
  for (const [key, until] of Object.entries(m.cooldowns)) {
    if (until <= now) delete m.cooldowns[key];
  }
  return notices;
}

// ── Relatório para a central de marketing ────────────────────────────────────

function actionStatus(state, def, kind, now, { activeIds = new Set(), limitReached = false } = {}) {
  if (activeIds.has(def.id)) return 'ativa';
  const gaps = marketingRequirementGaps(state, def, { basic: def.basic === true });
  if (gaps.length) return 'bloqueada';
  if (cooldownRemaining(state, kind, def.id, now) > 0) return 'resfriamento';
  if (limitReached) return 'limite';
  if (spendableMoney(state) < def.cost) return 'sem-saldo';
  return 'disponivel';
}

/**
 * Relatório completo da central: resumo, campanhas/promoções/eventos com
 * estimativa e estado, segmentos com afinidade, espaços, inaugurações,
 * histórico e totais de retorno. `baseline`/`metrics` vêm da economia real
 * (main.js); sem eles, estimativas nascem zeradas e honestas.
 */
export function marketingReport(state, {
  baseline = null, metrics = null, popularity = null, now = Date.now(),
} = {}) {
  ensureMarketingState(state);
  const m = state.marketing;
  const effects = marketingEffects(state, now);
  const team = marketingTeamFactor(state);
  const spaces = adSpaceFactor(state);
  const maxCampaigns = team.departmentActive
    ? CAPS.maxCampaignsWithDepartment : CAPS.maxCampaignsWithoutDepartment;
  const activeCampaignIds = new Set(
    m.activeCampaigns.filter((c) => now < c.endsAt).map((c) => c.id),
  );
  const activePromotionIds = new Set(
    m.activePromotions.filter((p) => now < p.endsAt).map((p) => p.id),
  );
  const describeActive = (kind, def, entry) => ({
    kind,
    def,
    entry,
    segment: entry.segmentId ? segmentById(entry.segmentId) : null,
    remainingMs: Math.max(0, entry.endsAt - now),
    strength: round2(actionStrength(entry, now)),
    accrued: accruedOf(entry.accrued),
    resultSoFar: round2(accruedOf(entry.accrued).extraNet - entry.cost),
  });
  const active = [
    ...m.activeCampaigns.filter((c) => now < c.endsAt)
      .map((c) => describeActive('campanha', campaignById(c.id), c)),
    ...m.activePromotions.filter((p) => now < p.endsAt)
      .map((p) => describeActive('promocao', promotionById(p.id), p)),
    ...(m.activePromoEvent && now < m.activePromoEvent.endsAt
      ? [{
        ...describeActive('evento', promoEventById(m.activePromoEvent.id), m.activePromoEvent),
        progress: promoEventProgress(state, metrics, now),
      }] : []),
    ...(m.activeOpening && now < m.activeOpening.endsAt
      ? [describeActive('abertura', {
        id: m.activeOpening.key, name: `Inauguração: ${m.activeOpening.label}`,
        color: '#c9a227', icon: 'spark',
      }, m.activeOpening)] : []),
  ].filter((a) => a.def);
  const historyTotals = m.history.reduce((acc, h) => ({
    invested: acc.invested + h.cost,
    extraVisitors: acc.extraVisitors + h.extraVisitors,
    extraRevenue: acc.extraRevenue + h.extraRevenue,
    result: acc.result + h.result,
  }), { invested: 0, extraVisitors: 0, extraRevenue: 0, result: 0 });
  return {
    money: spendableMoney(state),
    departmentActive: team.departmentActive,
    team,
    spaces,
    effects: {
      trafficBonusPercent: round1(effects.trafficBonus * 100),
      popularityBonus: effects.popularityBonus,
      reach: effects.reach,
    },
    popularity: popularity
      ? { score: popularity.score, trafficPercent: popularity.trafficPercent }
      : null,
    trafficPerMin: round1(baselineOf(baseline).trafficPerMin),
    customersPerMin: round1(baselineOf(baseline).customersPerMin),
    maxCampaigns,
    active,
    campaigns: CAMPAIGNS.map((def) => ({
      def,
      gaps: marketingRequirementGaps(state, def, { basic: def.basic === true }),
      status: actionStatus(state, def, 'campanha', now, {
        activeIds: activeCampaignIds,
        limitReached: activeCampaignIds.size >= maxCampaigns,
      }),
      cooldownRemainingMs: cooldownRemaining(state, 'campanha', def.id, now),
      estimate: estimateMarketingAction(state, def, { kind: 'campanha', baseline }),
    })),
    promotions: PROMOTIONS.map((def) => ({
      def,
      gaps: marketingRequirementGaps(state, def, { basic: def.basic === true }),
      status: actionStatus(state, def, 'promocao', now, {
        activeIds: activePromotionIds,
        limitReached: activePromotionIds.size >= CAPS.maxPromotions,
      }),
      cooldownRemainingMs: cooldownRemaining(state, 'promocao', def.id, now),
      estimate: estimateMarketingAction(state, def, { kind: 'promocao', baseline }),
    })),
    promoEvents: PROMO_EVENTS.map((def) => ({
      def,
      gaps: marketingRequirementGaps(state, def, { basic: def.basic === true }),
      status: m.activePromoEvent && now < m.activePromoEvent.endsAt
        ? (m.activePromoEvent.id === def.id ? 'ativa' : 'outro-ativo')
        : actionStatus(state, def, 'evento', now),
      cooldownRemainingMs: cooldownRemaining(state, 'evento', def.id, now),
      target: promoEventTarget(state, def),
      estimate: estimateMarketingAction(state, def, { kind: 'evento', baseline }),
    })),
    segments: AUDIENCE_SEGMENTS.map((segment) => segmentAffinity(state, segment.id)),
    adSpaces: AD_SPACES.map((def) => {
      const level = clamp(Math.round(finiteOr(m.adSpaces[def.id])), 0, def.costs.length);
      return {
        def,
        level,
        maxLevel: def.costs.length,
        nextCost: level < def.costs.length ? def.costs[level] : null,
        gaps: marketingRequirementGaps(state, def, {
          basic: level === 0 && def.id === 'totem-entrada',
        }),
        reachBonusPercent: round1(level * def.reachPerLevel * 100),
      };
    }),
    pendingOpenings: m.pendingOpenings
      .filter((o) => now < o.expiresAt)
      .map((o) => ({ ...o, remainingMs: o.expiresAt - now })),
    history: m.history,
    historyTotals: {
      invested: round2(historyTotals.invested),
      extraVisitors: Math.round(historyTotals.extraVisitors),
      extraRevenue: round2(historyTotals.extraRevenue),
      result: round2(historyTotals.result),
      costPerVisitor: historyTotals.extraVisitors > 0
        ? round2(historyTotals.invested / historyTotals.extraVisitors) : null,
    },
    stats: { ...m.stats },
  };
}
