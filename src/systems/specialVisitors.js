// ─────────────────────────────────────────────────────────────────────────────
// Clientes VIP, personalidades e visitantes especiais (Etapa 25) — lógica
// pura e testável.
//
// Desenho anti-duplicação: os especiais são uma FATIA nomeada do fluxo de
// clientes/min que já existe. O gasto registrado de cada visita é uma
// atribuição limitada das vendas reais da loja escolhida (a cesta de
// produtos da Etapa 20 consome o estoque e credita o dinheiro uma única
// vez na economia); presença sozinha não gera dinheiro. Fidelidade,
// programa de relacionamento, influenciador/celebridade e eventos entram
// como UMA parcela visível e com teto (+6%) na conta aberta de clientes,
// e o afinidade premium/fiel ajusta o ticket da loja com teto próprio.
// Avaliações nascem das condições reais do shopping (equipe, variedade,
// estoque, preços, atrações, limpeza, acesso) — nada aleatório.
// ─────────────────────────────────────────────────────────────────────────────

import { CATEGORIES, categoryLabel, storeDefById } from '../data/catalog.js';
import { BRANDS } from '../data/commercialConfig.js';
import { ATTRACTION_DEFS } from '../data/entertainmentConfig.js';
import { productsForType } from '../data/productsConfig.js';
import {
  LOYALTY_TIERS, PERSONALITIES, RELATIONSHIP_BENEFITS, REVIEW_DIMS,
  SPECIAL_EVENTS, SPECIAL_PEOPLE, SPECIAL_VISITORS_CONFIG, VISITOR_KINDS,
  relationshipBenefitById, specialEventById, specialPersonById,
} from '../data/specialVisitorsConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;
const finite = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const CFG = SPECIAL_VISITORS_CONFIG;
const ATTRACTION_IDS = new Set(ATTRACTION_DEFS.map((d) => d.id));

// ── Estado persistido (save v24) ─────────────────────────────────────────────

function freshPersonEntry(def, now = 0) {
  return {
    visits: 0,
    loyaltyPoints: 0,
    satisfaction: 70,
    totalSpend: 0,
    favoriteStoreId: null,
    currentStoreId: null,
    presentUntil: 0,
    // Primeira visita escalonada pelo ritmo da pessoa (sem enxurrada).
    nextVisitAt: now + Math.round(def.intervalMinutes * 0.35) * 60000,
    lastVisitAt: 0,
    reviews: 0,
  };
}

export function createSpecialVisitorsState(now = Date.now()) {
  return {
    people: Object.fromEntries(
      SPECIAL_PEOPLE.map((def) => [def.id, freshPersonEntry(def, now)]),
    ),
    program: { active: [], setupPaid: [] },
    event: { active: null, cooldowns: {} },
    reviews: [], // { personId, storeId, score, dims, comment, at }
    opportunities: [], // { id, personId, title, ..., claimed, expiresAt }
    history: [], // visitas recentes { personId, storeId, spend, at }
    boosts: { influencerUntil: 0, influencerStoreId: null, celebrityUntil: 0 },
    stats: {
      visits: 0, vipVisits: 0, influencerVisits: 0, celebrityVisits: 0,
      touristVisits: 0, businessVisits: 0, attributedSpend: 0,
      reviewsPosted: 0, positiveReviews: 0, eventsStarted: 0,
      opportunitiesClaimed: 0, opportunityMoney: 0, programSpend: 0,
      loyaltyPeakTier: 0,
    },
    lastProcessAt: now,
  };
}

export function ensureSpecialVisitorsState(state, now = Date.now()) {
  if (!state.specialVisitors || typeof state.specialVisitors !== 'object') {
    state.specialVisitors = createSpecialVisitorsState(now);
  }
  const sv = state.specialVisitors;
  if (!sv.people || typeof sv.people !== 'object') sv.people = {};
  for (const def of SPECIAL_PEOPLE) {
    if (!sv.people[def.id] || typeof sv.people[def.id] !== 'object') {
      sv.people[def.id] = freshPersonEntry(def, now);
    }
  }
  if (!sv.program || typeof sv.program !== 'object') sv.program = { active: [], setupPaid: [] };
  if (!Array.isArray(sv.program.active)) sv.program.active = [];
  if (!Array.isArray(sv.program.setupPaid)) sv.program.setupPaid = [];
  if (!sv.event || typeof sv.event !== 'object') sv.event = { active: null, cooldowns: {} };
  if (!sv.event.cooldowns || typeof sv.event.cooldowns !== 'object') sv.event.cooldowns = {};
  if (!Array.isArray(sv.reviews)) sv.reviews = [];
  if (!Array.isArray(sv.opportunities)) sv.opportunities = [];
  if (!Array.isArray(sv.history)) sv.history = [];
  if (!sv.boosts || typeof sv.boosts !== 'object') {
    sv.boosts = { influencerUntil: 0, influencerStoreId: null, celebrityUntil: 0 };
  }
  if (!sv.stats || typeof sv.stats !== 'object') {
    sv.stats = createSpecialVisitorsState(now).stats;
  }
  return sv;
}

/** Saneia o bloco (save v24); save anterior migra sem histórico inventado. */
export function sanitizeSpecialVisitorsState(state, raw, now = Date.now()) {
  const sv = createSpecialVisitorsState(now);
  if (raw && typeof raw === 'object') {
    for (const def of SPECIAL_PEOPLE) {
      const entry = raw.people?.[def.id];
      if (!entry || typeof entry !== 'object') continue;
      const target = sv.people[def.id];
      target.visits = clamp(Math.round(finite(entry.visits)), 0, 1e7);
      target.loyaltyPoints = clamp(finite(entry.loyaltyPoints), 0, 1e7);
      target.satisfaction = clamp(finite(entry.satisfaction, 70), 0, 100);
      target.totalSpend = clamp(finite(entry.totalSpend), 0, 1e12);
      target.reviews = clamp(Math.round(finite(entry.reviews)), 0, 1e6);
      const storeIds = new Set((state.stores ?? []).map((s) => s.id));
      target.favoriteStoreId = storeIds.has(entry.favoriteStoreId)
        ? entry.favoriteStoreId : null;
      target.currentStoreId = storeIds.has(entry.currentStoreId)
        && finite(entry.presentUntil) > now ? entry.currentStoreId : null;
      target.presentUntil = target.currentStoreId
        ? clamp(finite(entry.presentUntil), now, now + 240 * 60000) : 0;
      target.nextVisitAt = clamp(
        finite(entry.nextVisitAt, target.nextVisitAt), 0, now + 7 * 24 * 3600000,
      );
      target.lastVisitAt = clamp(finite(entry.lastVisitAt), 0, now);
    }
    sv.program.active = (Array.isArray(raw.program?.active) ? raw.program.active : [])
      .filter((id) => relationshipBenefitById(id));
    sv.program.setupPaid = (Array.isArray(raw.program?.setupPaid)
      ? raw.program.setupPaid : [])
      .filter((id) => relationshipBenefitById(id));
    const activeEvent = raw.event?.active;
    if (activeEvent && specialEventById(activeEvent.id)
      && finite(activeEvent.endsAt) > now) {
      sv.event.active = {
        id: activeEvent.id,
        startedAt: clamp(finite(activeEvent.startedAt, now), 0, now),
        endsAt: finite(activeEvent.endsAt),
        cost: clamp(finite(activeEvent.cost), 0, 1e9),
        rewarded: Boolean(activeEvent.rewarded),
      };
    }
    for (const def of SPECIAL_EVENTS) {
      const until = finite(raw.event?.cooldowns?.[def.id]);
      if (until > now) sv.event.cooldowns[def.id] = until;
    }
    sv.reviews = (Array.isArray(raw.reviews) ? raw.reviews : [])
      .filter((r) => r && specialPersonById(r.personId))
      .slice(-CFG.reviewCap)
      .map((r) => ({
        personId: r.personId,
        storeId: typeof r.storeId === 'string' ? r.storeId : null,
        score: clamp(finite(r.score, 70), 0, 100),
        weakest: REVIEW_DIMS.some((d) => d.id === r.weakest) ? r.weakest : null,
        comment: typeof r.comment === 'string' ? r.comment.slice(0, 220) : '',
        at: clamp(finite(r.at), 0, now),
      }));
    sv.opportunities = (Array.isArray(raw.opportunities) ? raw.opportunities : [])
      .filter((o) => o && typeof o.id === 'string' && specialPersonById(o.personId))
      .slice(-12)
      .map((o) => ({
        id: o.id.slice(0, 80),
        personId: o.personId,
        title: String(o.title ?? '').slice(0, 120),
        description: String(o.description ?? '').slice(0, 240),
        metric: String(o.metric ?? ''),
        target: clamp(finite(o.target), 0, 1e9),
        rewardMoney: clamp(finite(o.rewardMoney), 0, 1e9),
        rewardXp: clamp(Math.round(finite(o.rewardXp)), 0, 1e6),
        claimed: Boolean(o.claimed),
        expiresAt: finite(o.expiresAt),
        createdAt: clamp(finite(o.createdAt), 0, now),
      }));
    sv.history = (Array.isArray(raw.history) ? raw.history : [])
      .filter((h) => h && specialPersonById(h.personId))
      .slice(-CFG.historyCap)
      .map((h) => ({
        personId: h.personId,
        storeId: typeof h.storeId === 'string' ? h.storeId : null,
        spend: clamp(finite(h.spend), 0, 1e9),
        at: clamp(finite(h.at), 0, now),
      }));
    sv.boosts.influencerUntil = clamp(
      finite(raw.boosts?.influencerUntil), 0, now + 24 * 3600000,
    );
    sv.boosts.influencerStoreId = typeof raw.boosts?.influencerStoreId === 'string'
      ? raw.boosts.influencerStoreId : null;
    sv.boosts.celebrityUntil = clamp(
      finite(raw.boosts?.celebrityUntil), 0, now + 24 * 3600000,
    );
    for (const key of Object.keys(sv.stats)) {
      sv.stats[key] = clamp(finite(raw.stats?.[key]), 0, 1e12);
    }
    sv.lastProcessAt = clamp(finite(raw.lastProcessAt, now), 0, now);
  }
  state.specialVisitors = sv;
  return sv;
}

// ── Desbloqueios e fidelidade ────────────────────────────────────────────────

function reputationOf(state) {
  const persisted = Number(state?.reputation?.score);
  if (Number.isFinite(persisted)) return clamp(persisted, 0, 100);
  const legacy = Number(state?.stats?.reputation);
  return Number.isFinite(legacy) && legacy > 5 ? clamp(legacy, 0, 100) : 21;
}

function attractionCount(state) {
  return (state.stores ?? []).filter((s) => ATTRACTION_IDS.has(s.typeId)).length;
}

function categorySet(state) {
  return new Set(
    (state.stores ?? []).map((s) => storeDefById(s.typeId)?.category).filter(Boolean),
  );
}

/** Lacunas de requisito legíveis ([] = desbloqueado). */
export function specialUnlockGaps(state, unlock = {}) {
  const gaps = [];
  const stores = (state.stores ?? []).length;
  const mallLevel = clamp(Math.round(state.stats?.mallLevel) || 1, 1, 99);
  if (unlock.stores && stores < unlock.stores) {
    gaps.push(`${unlock.stores} lojas (você tem ${stores})`);
  }
  if (unlock.mallLevel && mallLevel < unlock.mallLevel) {
    gaps.push(`nível ${unlock.mallLevel} do shopping (você está no ${mallLevel})`);
  }
  if (unlock.reputation && reputationOf(state) < unlock.reputation) {
    gaps.push(`reputação ${unlock.reputation} (a sua é ${Math.round(reputationOf(state))})`);
  }
  if (unlock.attractions && attractionCount(state) < unlock.attractions) {
    gaps.push(`${unlock.attractions} atrações (você tem ${attractionCount(state)})`);
  }
  if (unlock.category && !categorySet(state).has(unlock.category)) {
    gaps.push(`uma loja de ${categoryLabel(unlock.category)}`);
  }
  return gaps;
}

export const personUnlocked = (state, def) =>
  specialUnlockGaps(state, VISITOR_KINDS[def.kind].unlock).length === 0;

export function loyaltyTierOf(points) {
  let tier = LOYALTY_TIERS[0];
  let index = 0;
  LOYALTY_TIERS.forEach((candidate, i) => {
    if (finite(points) >= candidate.points) { tier = candidate; index = i; }
  });
  const next = LOYALTY_TIERS[index + 1] ?? null;
  return {
    ...tier, index, next,
    progress: next
      ? clamp((finite(points) - tier.points) / (next.points - tier.points), 0, 1)
      : 1,
  };
}

// ── Programa de relacionamento ───────────────────────────────────────────────

export function programEffects(state) {
  const sv = ensureSpecialVisitorsState(state);
  const effects = {
    flow: 0, loyaltyGain: 0, review: 0, ticketDiscount: 0, vipSpend: 0,
    costPerMin: 0, active: [],
  };
  for (const id of sv.program.active) {
    const def = relationshipBenefitById(id);
    if (!def) continue;
    effects.active.push(def);
    effects.flow += def.effects.flow ?? 0;
    effects.loyaltyGain += def.effects.loyaltyGain ?? 0;
    effects.review += def.effects.review ?? 0;
    effects.ticketDiscount += def.effects.ticketDiscount ?? 0;
    effects.vipSpend += def.effects.vipSpend ?? 0;
    effects.costPerMin += def.costPerMin;
  }
  effects.flow = clamp(effects.flow, 0, 0.04);
  effects.review = clamp(effects.review, 0, 14);
  effects.ticketDiscount = clamp(effects.ticketDiscount, 0, 0.03);
  effects.costPerMin = (state.stores ?? []).length ? round2(effects.costPerMin) : 0;
  return effects;
}

export function toggleRelationshipBenefit(state, benefitId, now = Date.now()) {
  const sv = ensureSpecialVisitorsState(state, now);
  const def = relationshipBenefitById(benefitId);
  if (!def) return { ok: false, reason: 'invalido', message: 'Benefício desconhecido.' };
  const index = sv.program.active.indexOf(benefitId);
  if (index >= 0) {
    sv.program.active.splice(index, 1);
    return {
      ok: true, def, active: false,
      message: `${def.name} pausado: o custo por minuto parou.`,
    };
  }
  const gaps = specialUnlockGaps(state, def.unlock);
  if (gaps.length) {
    return { ok: false, reason: 'requisito', message: `Requer ${gaps.join(' e ')}.` };
  }
  const setupDue = sv.program.setupPaid.includes(benefitId) ? 0 : def.setupCost;
  if (spendableMoney(state) < setupDue) {
    return { ok: false, reason: 'sem-saldo', message: 'Saldo insuficiente para ativar o benefício.' };
  }
  if (setupDue > 0) {
    state.stats.money = round2(state.stats.money - setupDue);
    sv.program.setupPaid.push(benefitId);
    sv.stats.programSpend = round2(sv.stats.programSpend + setupDue);
    if (state.economy) {
      state.economy.totalRelationshipCosts = round2(
        (state.economy.totalRelationshipCosts ?? 0) + setupDue,
      );
    }
    recordFinanceEvent(state, {
      category: 'relacionamento',
      label: `Programa de relacionamento: ${def.name}`,
      amount: -setupDue, now,
    });
  }
  sv.program.active.push(benefitId);
  return {
    ok: true, def, active: true, setupCost: setupDue,
    message: `${def.name} ativo (${def.costPerMin.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}/min de operação).`,
  };
}

// ── Efeitos no fluxo e nas lojas (tetos) ─────────────────────────────────────

function presentPeople(state, now) {
  const sv = ensureSpecialVisitorsState(state, now);
  return SPECIAL_PEOPLE
    .map((def) => ({ def, entry: sv.people[def.id] }))
    .filter(({ entry }) => entry.presentUntil > now && entry.currentStoreId);
}

/**
 * Parcela de fluxo dos visitantes especiais: fidelidade acumulada +
 * programa ativo + visibilidade temporária (influenciador, celebridade,
 * evento), tudo com teto e sem penalidade — início protegido.
 */
export function specialFlow(state, now = Date.now()) {
  const sv = ensureSpecialVisitorsState(state, now);
  const stores = (state.stores ?? []).length;
  if (!stores) {
    return {
      factor: 1, bonus: 0, loyaltyBonus: 0, programBonus: 0, temporaryBonus: 0,
      present: [], protectedStart: true,
    };
  }
  const known = SPECIAL_PEOPLE
    .map((def) => ({ def, entry: sv.people[def.id] }))
    .filter(({ entry }) => entry.visits > 0);
  const loyaltyScore = known.length
    ? known.reduce(
      (sum, { entry }) => sum + loyaltyTierOf(entry.loyaltyPoints).index, 0,
    ) / known.length
    : 0;
  const loyaltyBonus = clamp(loyaltyScore * 0.006, 0, 0.02);
  const programBonus = programEffects(state).flow;
  let temporaryBonus = 0;
  if (sv.boosts.influencerUntil > now) temporaryBonus += 0.012;
  if (sv.boosts.celebrityUntil > now) temporaryBonus += 0.016;
  const activeEvent = sv.event.active && sv.event.active.endsAt > now
    ? specialEventById(sv.event.active.id) : null;
  if (activeEvent) temporaryBonus += activeEvent.flowBoost;
  temporaryBonus = clamp(temporaryBonus, 0, CFG.temporaryCap);
  const bonus = clamp(loyaltyBonus + programBonus + temporaryBonus, 0, CFG.flowCap);
  return {
    factor: round2((1 + bonus) * 10000) / 10000,
    bonus: round2(bonus * 10000) / 10000,
    loyaltyBonus, programBonus, temporaryBonus,
    present: presentPeople(state, now).map(({ def, entry }) => ({
      personId: def.id, kind: def.kind, storeId: entry.currentStoreId,
    })),
    protectedStart: stores < 2,
  };
}

/**
 * Fator de ticket da loja pela afinidade dos especiais presentes/fieis:
 * VIP em loja premium e cliente fiel na categoria favorita compram mais;
 * desconto do programa reduz o ticket (custo real do benefício). Teto.
 */
export function storeSpecialFactor(state, def, now = Date.now()) {
  if (!def) return 1;
  const sv = ensureSpecialVisitorsState(state, now);
  const prestige = BRANDS[def.id]?.prestige ?? 30;
  let bonus = 0;
  for (const { def: person, entry } of presentPeople(state, now)) {
    const store = (state.stores ?? []).find((s) => s.id === entry.currentStoreId);
    if (!store || storeDefById(store.typeId)?.category !== def.category) continue;
    const affinity = person.favorites.includes(def.category) ? 1 : 0.35;
    const premium = person.kind === 'vip' || person.kind === 'celebridade'
      ? clamp((prestige - 35) / 65, 0, 1) : 0.3;
    bonus += 0.008 * affinity * (0.5 + premium) * clamp(person.purchasingPower / 2, 0.4, 1.5);
  }
  // Fidelidade média na categoria (mesmo sem visita agora): receita estável.
  const loyalInCategory = SPECIAL_PEOPLE.filter((person) => {
    const entry = sv.people[person.id];
    return entry.visits > 0 && person.favorites.includes(def.category)
      && loyaltyTierOf(entry.loyaltyPoints).index >= 2;
  }).length;
  bonus += clamp(loyalInCategory * 0.002, 0, 0.01);
  const discount = programEffects(state).ticketDiscount;
  return clamp(1 + clamp(bonus, 0, CFG.storeSalesCap) - discount, 0.96, 1.06);
}

/** Bônus de popularidade (avaliações recentes + fidelidade), com teto. */
export function specialPopularityBonus(state, now = Date.now()) {
  const sv = ensureSpecialVisitorsState(state, now);
  if (!(state.stores ?? []).length || !sv.reviews.length) return 0;
  const recent = sv.reviews.slice(-8);
  const avg = recent.reduce((sum, r) => sum + r.score, 0) / recent.length;
  const reviewPart = clamp((avg - 55) / 45, -0.4, 1) * 2.6;
  const loyal = SPECIAL_PEOPLE.filter(
    (person) => loyaltyTierOf(sv.people[person.id].loyaltyPoints).index >= 2,
  ).length;
  return round1(clamp(reviewPart + clamp(loyal * 0.3, 0, 1.4), -1, CFG.popularityCap));
}

// ── Escolha de loja e avaliações (condições reais) ───────────────────────────

function storeStockHealth(state, instance) {
  const entry = state.inventory?.stores?.[instance.id];
  if (!entry?.products) return 0.8;
  const rows = Object.values(entry.products);
  if (!rows.length) return 0.8;
  const available = rows.filter((row) => finite(row.qty) > 0).length;
  return available / rows.length;
}

function storePriceRatio(state, instance, def) {
  const entry = state.inventory?.stores?.[instance.id];
  const products = productsForType(def);
  if (!entry?.products || !products.length) return 1;
  let sum = 0;
  let count = 0;
  for (const product of products) {
    const row = entry.products[product.id];
    if (!row) continue;
    sum += finite(row.price, product.defaultPrice) / product.defaultPrice;
    count += 1;
  }
  return count ? sum / count : 1;
}

/**
 * Loja compatível para a pessoa: categoria favorita, prestígio (VIP),
 * estoque disponível, preço (econômico foge de caro), nível e favorito
 * anterior pesam. Determinístico para o mesmo estado.
 */
export function chooseStoreForSpecial(state, personDef) {
  const candidates = (state.stores ?? [])
    .map((instance) => ({ instance, def: storeDefById(instance.typeId) }))
    .filter(({ def }) => def);
  if (!candidates.length) return null;
  const entry = ensureSpecialVisitorsState(state).people[personDef.id];
  let best = null;
  for (const { instance, def } of candidates) {
    let score = 10;
    if (personDef.favorites.includes(def.category)) score += 34;
    if (entry?.favoriteStoreId === instance.id) score += 16;
    const prestige = BRANDS[def.id]?.prestige ?? 30;
    if (personDef.kind === 'vip' || personDef.kind === 'celebridade') {
      score += prestige * 0.45;
    }
    if (personDef.kind === 'empresario') score += prestige * 0.2 + (instance.level ?? 1) * 2;
    if (personDef.kind === 'turista' && ATTRACTION_IDS.has(def.id)) score += 22;
    if (personDef.personality === 'entretenimento' && ATTRACTION_IDS.has(def.id)) score += 18;
    score += storeStockHealth(state, instance) * 18;
    const ratio = storePriceRatio(state, instance, def);
    if (personDef.personality === 'economico') score -= Math.max(0, ratio - 1) * 55;
    if (personDef.personality === 'exigente') score += (instance.level ?? 1) * 2.4;
    score += (instance.level ?? 1) * 1.2;
    // Desempate estável pelo id (sem aleatoriedade escondida).
    score += (instance.id.charCodeAt(0) % 7) * 0.01;
    if (!best || score > best.score) best = { instance, def, score };
  }
  return best;
}

/** Notas 0–100 por dimensão, derivadas das condições reais do shopping. */
export function reviewScores(state) {
  const stores = state.stores ?? [];
  const categories = categorySet(state);
  const attractions = attractionCount(state);
  const staffRatio = stores.length
    ? stores.reduce((sum, s) => {
      const def = storeDefById(s.typeId);
      return sum + clamp((s.staff?.length ?? 0) / Math.max(1, def?.staffBase ?? 2), 0, 1.4);
    }, 0) / stores.length
    : 0;
  const stockHealth = stores.length
    ? stores.reduce((sum, s) => sum + storeStockHealth(state, s), 0) / stores.length
    : 0.5;
  const priceRatio = stores.length
    ? stores.reduce((sum, s) => {
      const def = storeDefById(s.typeId);
      return sum + (def ? storePriceRatio(state, s, def) : 1);
    }, 0) / stores.length
    : 1;
  const areas = Object.values(state.operations?.areas ?? {});
  const cleanliness = areas.length
    ? areas.reduce((sum, a) => sum + finite(a.cleanliness, 75), 0) / areas.length
    : 72;
  const mobilityBuilt = Object.values(state.mobility?.stops ?? {}).filter((n) => n > 0).length
    + Object.keys(state.mobility?.lines ?? {}).length
    + (state.mobility?.tracks?.taxiApp > 0 ? 1 : 0)
    + (state.mobility?.tracks?.bike > 0 ? 1 : 0);
  const dims = {
    atendimento: clamp(38 + staffRatio * 42 + programEffects(state).review, 5, 98),
    variedade: clamp(22 + categories.size * 9 + stores.length * 1.1, 5, 98),
    produtos: clamp(25 + stockHealth * 68, 5, 98),
    precos: clamp(105 - priceRatio * 38, 5, 98),
    entretenimento: clamp(28 + attractions * 13, 5, 98),
    limpeza: clamp(cleanliness, 5, 98),
    acessibilidade: clamp(42 + mobilityBuilt * 7
      + (state.expansionsUnlocked?.length ?? 0) * 3, 5, 98),
  };
  for (const key of Object.keys(dims)) dims[key] = round1(dims[key]);
  const avg = round1(
    Object.values(dims).reduce((sum, v) => sum + v, 0) / Object.keys(dims).length,
  );
  const weakest = REVIEW_DIMS
    .map((dim) => ({ ...dim, score: dims[dim.id] }))
    .sort((a, b) => a.score - b.score)[0];
  return { dims, avg, weakest };
}

const REVIEW_COMMENTS = {
  atendimento: ['Equipe atenciosa, fui atendido sem esperar.', 'O atendimento poderia ser mais ágil nos horários cheios.'],
  variedade: ['Muita variedade: achei tudo o que procurava.', 'Senti falta de mais categorias de lojas.'],
  produtos: ['Prateleiras cheias e produtos de qualidade.', 'Encontrei itens esgotados na loja que visitei.'],
  precos: ['Preços justos para a qualidade oferecida.', 'Achei alguns preços acima do esperado.'],
  entretenimento: ['As atrações seguram a família por horas.', 'Falta entretenimento para ficar mais tempo.'],
  limpeza: ['Shopping limpo e bem organizado.', 'A limpeza de algumas áreas pode melhorar.'],
  acessibilidade: ['Chegar e estacionar foi fácil.', 'O acesso ainda pode ficar mais fácil.'],
};

function postReview(state, personDef, entry, storeId, now) {
  const sv = ensureSpecialVisitorsState(state, now);
  const scores = reviewScores(state);
  // Personalidade pesa a dimensão que ela mais valoriza.
  const focusByPersonality = {
    economico: 'precos', exigente: 'atendimento', familiar: 'entretenimento',
    tecnologia: 'variedade', moda: 'variedade', gastronomia: 'produtos',
    entretenimento: 'entretenimento', consumista: 'produtos',
  };
  const focus = focusByPersonality[personDef.personality] ?? 'atendimento';
  const score = clamp(
    round1(scores.avg * 0.65 + scores.dims[focus] * 0.35
      + programEffects(state).review * 0.4),
    5, 99,
  );
  const weakest = scores.weakest;
  const positive = score >= 62;
  const commentDim = positive
    ? REVIEW_DIMS.map((d) => ({ ...d, score: scores.dims[d.id] }))
      .sort((a, b) => b.score - a.score)[0]
    : weakest;
  const review = {
    personId: personDef.id,
    storeId: storeId ?? null,
    score,
    weakest: weakest.id,
    comment: REVIEW_COMMENTS[commentDim.id][positive ? 0 : 1],
    at: now,
  };
  sv.reviews = [...sv.reviews, review].slice(-CFG.reviewCap);
  entry.reviews += 1;
  sv.stats.reviewsPosted += 1;
  if (positive) sv.stats.positiveReviews += 1;
  return review;
}

// ── Oportunidades especiais ──────────────────────────────────────────────────

function opportunityMetricValue(state, metric) {
  switch (metric) {
    case 'stores': return (state.stores ?? []).length;
    case 'categories': return categorySet(state).size;
    case 'attractions': return attractionCount(state);
    case 'reputation': return Math.round(reputationOf(state));
    case 'contracts': return (state.stores ?? [])
      .filter((s) => s.contract?.endsAt > (state.economy?.lastAccrualAt ?? 0)).length;
    case 'reviewAvg': {
      const reviews = ensureSpecialVisitorsState(state).reviews.slice(-6);
      return reviews.length
        ? round1(reviews.reduce((sum, r) => sum + r.score, 0) / reviews.length)
        : 0;
    }
    default: return 0;
  }
}

const OPPORTUNITY_TEMPLATES = {
  influenciador: {
    title: 'Influenciador procura loja em alta',
    description: 'Alcance a nota média de avaliações pedida e feche a parceria de divulgação.',
    metric: 'reviewAvg', target: 72, rewardMoney: 4500, rewardXp: 90,
  },
  empresario: {
    title: 'Empresário avalia investir',
    description: 'Mostre um complexo completo: alcance o número de lojas pedido para fechar o contrato.',
    metric: 'stores', target: 10, rewardMoney: 12000, rewardXp: 180,
  },
  celebridade: {
    title: 'Celebridade quer um evento',
    description: 'Tenha atrações suficientes para receber a aparição especial.',
    metric: 'attractions', target: 3, rewardMoney: 9000, rewardXp: 150,
  },
  vip: {
    title: 'VIP procura produtos premium',
    description: 'Eleve a reputação do shopping para atender o padrão premium.',
    metric: 'reputation', target: 65, rewardMoney: 6000, rewardXp: 110,
  },
  frequente: {
    title: 'Família fiel pede novidades',
    description: 'Amplie a variedade de categorias para a família voltar sempre.',
    metric: 'categories', target: 6, rewardMoney: 3500, rewardXp: 70,
  },
  turista: {
    title: 'Turistas pedem mais lazer',
    description: 'Tenha atrações para segurar quem visita a cidade.',
    metric: 'attractions', target: 2, rewardMoney: 4000, rewardXp: 75,
  },
};

function maybeCreateOpportunity(state, personDef, now) {
  const sv = ensureSpecialVisitorsState(state, now);
  const template = OPPORTUNITY_TEMPLATES[personDef.kind];
  if (!template) return null;
  const openList = sv.opportunities.filter((o) => !o.claimed && o.expiresAt > now);
  // No máximo 4 abertas e uma por título: nada de cinco pedidos iguais.
  if (openList.length >= 4) return null;
  if (openList.some((o) => o.personId === personDef.id || o.title === template.title)) {
    return null;
  }
  const opportunity = {
    id: `opp-${personDef.id}-${Math.floor(now / 60000)}`,
    personId: personDef.id,
    title: template.title,
    description: template.description,
    metric: template.metric,
    target: template.target,
    rewardMoney: template.rewardMoney,
    rewardXp: template.rewardXp,
    claimed: false,
    createdAt: now,
    expiresAt: now + 7 * 24 * 3600000,
  };
  sv.opportunities = [...sv.opportunities, opportunity].slice(-12);
  return opportunity;
}

export function claimOpportunity(state, opportunityId, now = Date.now()) {
  const sv = ensureSpecialVisitorsState(state, now);
  const opportunity = sv.opportunities.find((o) => o.id === opportunityId);
  if (!opportunity) return { ok: false, reason: 'invalida', message: 'Oportunidade desconhecida.' };
  if (opportunity.claimed) {
    return { ok: false, reason: 'resgatada', message: 'Recompensa já resgatada.' };
  }
  if (opportunity.expiresAt <= now) {
    return { ok: false, reason: 'expirada', message: 'Esta oportunidade expirou.' };
  }
  const value = opportunityMetricValue(state, opportunity.metric);
  if (value < opportunity.target) {
    return {
      ok: false, reason: 'pendente',
      message: `Ainda não: ${value} de ${opportunity.target} para concluir.`,
    };
  }
  opportunity.claimed = true;
  sv.stats.opportunitiesClaimed += 1;
  sv.stats.opportunityMoney = round2(
    sv.stats.opportunityMoney + opportunity.rewardMoney,
  );
  state.stats.money = round2(state.stats.money + opportunity.rewardMoney);
  if (state.economy) {
    state.economy.totalRewards = round2(
      (state.economy.totalRewards ?? 0) + opportunity.rewardMoney,
    );
  }
  if (state.missions) {
    state.missions.bonusXp = clamp(
      finite(state.missions.bonusXp) + opportunity.rewardXp, 0, 1e6,
    );
  }
  recordFinanceEvent(state, {
    category: 'relacionamento',
    label: `Oportunidade especial: ${opportunity.title}`,
    amount: opportunity.rewardMoney, now,
  });
  return {
    ok: true, opportunity,
    message: `Oportunidade concluída: +${opportunity.rewardMoney.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} e +${opportunity.rewardXp} XP.`,
  };
}

// ── Eventos com visitantes especiais ─────────────────────────────────────────

export function startSpecialEvent(state, eventId, now = Date.now()) {
  const sv = ensureSpecialVisitorsState(state, now);
  const def = specialEventById(eventId);
  if (!def) return { ok: false, reason: 'invalido', message: 'Evento desconhecido.' };
  if (sv.event.active && sv.event.active.endsAt > now) {
    return {
      ok: false, reason: 'ativo',
      message: 'Já há um evento com visitante especial em andamento.',
    };
  }
  const cooldownUntil = finite(sv.event.cooldowns[eventId]);
  if (cooldownUntil > now) {
    return {
      ok: false, reason: 'cooldown',
      message: `${def.name} volta em ${Math.ceil((cooldownUntil - now) / 60000)} min de jogo.`,
    };
  }
  const gaps = specialUnlockGaps(state, def.unlock);
  if (gaps.length) {
    return { ok: false, reason: 'requisito', message: `Requer ${gaps.join(' e ')}.` };
  }
  if (spendableMoney(state) < def.cost) {
    return { ok: false, reason: 'sem-saldo', message: 'Saldo insuficiente para o evento.' };
  }
  state.stats.money = round2(state.stats.money - def.cost);
  if (state.economy) {
    state.economy.totalRelationshipCosts = round2(
      (state.economy.totalRelationshipCosts ?? 0) + def.cost,
    );
    state.economy.totalEventCosts = round2(
      (state.economy.totalEventCosts ?? 0) + def.cost,
    );
  }
  recordFinanceEvent(state, {
    category: 'relacionamento',
    label: `Evento com visitante especial: ${def.name}`,
    amount: -def.cost, now,
  });
  sv.event.active = {
    id: def.id, startedAt: now,
    endsAt: now + def.durationMinutes * 60000,
    cost: def.cost, rewarded: false,
  };
  sv.event.cooldowns[def.id] = now
    + (def.durationMinutes + CFG.eventCooldownMinutes) * 60000;
  sv.stats.eventsStarted += 1;
  // O convidado do evento aparece no mapa durante o evento.
  const guest = SPECIAL_PEOPLE.find(
    (person) => person.kind === def.kind && personUnlocked(state, person),
  );
  if (guest) {
    const entry = sv.people[guest.id];
    const choice = chooseStoreForSpecial(state, guest);
    if (choice) {
      entry.currentStoreId = choice.instance.id;
      entry.presentUntil = Math.max(entry.presentUntil, sv.event.active.endsAt);
      entry.nextVisitAt = Math.max(entry.nextVisitAt, sv.event.active.endsAt);
    }
  }
  return {
    ok: true, def, cost: def.cost,
    message: `${def.name} em andamento por ${def.durationMinutes} min de jogo.`,
  };
}

// ── Processamento das visitas ────────────────────────────────────────────────

function finishVisit(state, personDef, entry, now) {
  const sv = ensureSpecialVisitorsState(state, now);
  const scores = reviewScores(state);
  const demanding = personDef.personality === 'exigente' ? -6 : 0;
  const satisfaction = clamp(
    round1(scores.avg + programEffects(state).review * 0.5 + demanding),
    5, 99,
  );
  entry.satisfaction = round1(entry.satisfaction * 0.55 + satisfaction * 0.45);
  const loyaltyGain = (9 + satisfaction / 8)
    * (1 + programEffects(state).loyaltyGain)
    * (personDef.kind === 'frequente' ? 1.35 : 1);
  entry.loyaltyPoints = round1(entry.loyaltyPoints + loyaltyGain);
  const tier = loyaltyTierOf(entry.loyaltyPoints);
  if (tier.index > sv.stats.loyaltyPeakTier) sv.stats.loyaltyPeakTier = tier.index;
  const storeId = entry.currentStoreId;
  entry.currentStoreId = null;
  entry.presentUntil = 0;
  entry.lastVisitAt = now;
  // Próxima visita: fiel volta mais cedo; insatisfeito demora mais.
  const loyaltyFactor = 1 - tier.index * 0.07;
  const satisfactionFactor = satisfaction >= 70 ? 0.85 : satisfaction < 45 ? 1.5 : 1;
  entry.nextVisitAt = now + Math.round(
    personDef.intervalMinutes * loyaltyFactor * satisfactionFactor,
  ) * 60000;
  sv.history = [...sv.history, {
    personId: personDef.id, storeId, spend: round2(entry.visitSpend ?? 0), at: now,
  }].slice(-CFG.historyCap);
  entry.visitSpend = 0;
  // Avaliação: influenciador sempre publica; os demais a cada 2–3 visitas.
  const shouldReview = personDef.kind === 'influenciador'
    || personDef.kind === 'celebridade'
    || entry.visits % 3 === 0;
  if (shouldReview) postReview(state, personDef, entry, storeId, now);
  if (personDef.kind === 'influenciador') {
    sv.boosts.influencerUntil = now + 120 * 60000;
    sv.boosts.influencerStoreId = storeId;
  }
  if (personDef.kind === 'celebridade') {
    sv.boosts.celebrityUntil = now + 90 * 60000;
  }
  // Oportunidade a cada poucas visitas de quem pode gerar negócio.
  if (entry.visits >= 2 && entry.visits % 3 === 2) {
    maybeCreateOpportunity(state, personDef, now);
  }
}

function startVisit(state, personDef, entry, now) {
  const sv = ensureSpecialVisitorsState(state, now);
  const choice = chooseStoreForSpecial(state, personDef);
  if (!choice) return false;
  entry.currentStoreId = choice.instance.id;
  entry.favoriteStoreId = choice.instance.id;
  entry.presentUntil = now + personDef.stayMinutes * 60000;
  entry.visitSpend = 0;
  entry.visits += 1;
  sv.stats.visits += 1;
  const statByKind = {
    vip: 'vipVisits', influenciador: 'influencerVisits',
    celebridade: 'celebrityVisits', turista: 'touristVisits',
    empresario: 'businessVisits',
  };
  if (statByKind[personDef.kind]) sv.stats[statByKind[personDef.kind]] += 1;
  return true;
}

/**
 * Avança visitas/fidelidade/avaliações por `minutes` de jogo.
 * `context.storeSales` ({ storeId: receita do subpasso }) permite atribuir
 * o gasto dos presentes às vendas reais já creditadas — sem dinheiro novo.
 * Offline chama com o tempo contado e sem vendas: visitas e fidelidade
 * progridem proporcionais, sem inventar gasto.
 */
export function processSpecialVisitors(state, minutes, now = Date.now(), context = {}) {
  if (!(minutes > 0)) return { started: 0, finished: 0, attributedSpend: 0 };
  const sv = ensureSpecialVisitorsState(state, now);
  const cappedMinutes = Math.min(minutes, 720);
  const stepStart = now - cappedMinutes * 60000;
  let started = 0;
  let finished = 0;
  let attributedSpend = 0;

  // Evento encerrado concede o XP uma única vez.
  if (sv.event.active && sv.event.active.endsAt <= now && !sv.event.active.rewarded) {
    const def = specialEventById(sv.event.active.id);
    sv.event.active.rewarded = true;
    if (def && state.missions) {
      state.missions.bonusXp = clamp(
        finite(state.missions.bonusXp) + def.rewardXp, 0, 1e6,
      );
    }
    sv.event.active = null;
  }

  // Gasto atribuído dos presentes (fatia das vendas reais do subpasso).
  const storeSales = context.storeSales ?? {};
  for (const { def: personDef, entry } of presentPeople(state, stepStart + 1)) {
    const sales = finite(storeSales[entry.currentStoreId]);
    if (sales <= 0) continue;
    const desiredRate = (personDef.spendCap / personDef.stayMinutes)
      * (0.65 + entry.satisfaction / 160)
      * (personDef.kind === 'vip' || personDef.kind === 'celebridade'
        ? 1 + programEffects(state).vipSpend : 1);
    const remaining = Math.max(0, personDef.spendCap - finite(entry.visitSpend));
    const attributed = Math.min(
      desiredRate * cappedMinutes, sales * 0.3, remaining,
    );
    if (attributed > 0) {
      entry.visitSpend = round2(finite(entry.visitSpend) + attributed);
      entry.totalSpend = round2(entry.totalSpend + attributed);
      sv.stats.attributedSpend = round2(sv.stats.attributedSpend + attributed);
      attributedSpend += attributed;
    }
  }

  // Termina visitas vencidas e abre as devidas (pool com teto).
  for (const personDef of SPECIAL_PEOPLE) {
    const entry = sv.people[personDef.id];
    if (entry.presentUntil > 0 && entry.presentUntil <= now) {
      finishVisit(state, personDef, entry, now);
      finished += 1;
    }
  }
  if ((state.stores ?? []).length) {
    let concurrent = presentPeople(state, now).length;
    for (const personDef of SPECIAL_PEOPLE) {
      if (concurrent >= CFG.maxConcurrent) break;
      const entry = sv.people[personDef.id];
      if (entry.presentUntil > now) continue;
      if (!personUnlocked(state, personDef)) continue;
      if (entry.nextVisitAt > now) continue;
      if (startVisit(state, personDef, entry, now)) {
        started += 1;
        concurrent += 1;
      }
    }
  }
  sv.lastProcessAt = now;
  return { started, finished, attributedSpend: round2(attributedSpend) };
}

// ── Relatório para a Central de Relacionamento ───────────────────────────────

export function specialVisitorsReport(state, now = Date.now()) {
  const sv = ensureSpecialVisitorsState(state, now);
  const flow = specialFlow(state, now);
  const program = programEffects(state);
  const people = SPECIAL_PEOPLE.map((def) => {
    const entry = sv.people[def.id];
    const gaps = specialUnlockGaps(state, VISITOR_KINDS[def.kind].unlock);
    const tier = loyaltyTierOf(entry.loyaltyPoints);
    const favorite = (state.stores ?? []).find((s) => s.id === entry.favoriteStoreId);
    const current = (state.stores ?? []).find((s) => s.id === entry.currentStoreId);
    return {
      def,
      kindLabel: VISITOR_KINDS[def.kind].label,
      personalityLabel: PERSONALITIES[def.personality].label,
      trait: PERSONALITIES[def.personality].trait,
      favorites: def.favorites.map((c) => categoryLabel(c)),
      unlocked: gaps.length === 0,
      gaps,
      visits: entry.visits,
      loyaltyPoints: Math.round(entry.loyaltyPoints),
      tier, satisfaction: Math.round(entry.satisfaction),
      totalSpend: round2(entry.totalSpend),
      present: entry.presentUntil > now && Boolean(current),
      currentStoreName: current ? storeDefById(current.typeId)?.name : null,
      favoriteStoreName: favorite ? storeDefById(favorite.typeId)?.name : null,
      nextVisitMinutes: entry.presentUntil > now
        ? 0 : Math.max(0, Math.ceil((entry.nextVisitAt - now) / 60000)),
    };
  });
  const reviews = [...sv.reviews].reverse().map((review) => {
    const person = specialPersonById(review.personId);
    const store = (state.stores ?? []).find((s) => s.id === review.storeId);
    const weakest = REVIEW_DIMS.find((d) => d.id === review.weakest);
    return {
      ...review,
      personName: person?.name ?? 'Visitante',
      kindLabel: person ? VISITOR_KINDS[person.kind].label : '',
      storeName: store ? storeDefById(store.typeId)?.name : null,
      weakestLabel: weakest?.label ?? null,
      fix: weakest?.fix ?? null,
      route: weakest?.route ?? null,
      stars: round1(review.score / 20),
    };
  });
  const opportunities = sv.opportunities
    .filter((o) => !o.claimed && o.expiresAt > now)
    .map((o) => ({
      ...o,
      personName: specialPersonById(o.personId)?.name ?? 'Visitante',
      value: opportunityMetricValue(state, o.metric),
      ready: opportunityMetricValue(state, o.metric) >= o.target,
    }));
  const benefits = RELATIONSHIP_BENEFITS.map((def) => ({
    def,
    active: sv.program.active.includes(def.id),
    setupPaid: sv.program.setupPaid.includes(def.id),
    gaps: specialUnlockGaps(state, def.unlock),
    afford: spendableMoney(state) >= (sv.program.setupPaid.includes(def.id)
      ? 0 : def.setupCost),
  }));
  const events = SPECIAL_EVENTS.map((def) => ({
    def,
    active: sv.event.active?.id === def.id && sv.event.active.endsAt > now,
    remainingMinutes: sv.event.active?.id === def.id
      ? Math.max(0, Math.ceil((sv.event.active.endsAt - now) / 60000)) : 0,
    cooldownMinutes: Math.max(
      0, Math.ceil((finite(sv.event.cooldowns[def.id]) - now) / 60000),
    ),
    gaps: specialUnlockGaps(state, def.unlock),
    afford: spendableMoney(state) >= def.cost,
  }));
  const known = people.filter((p) => p.visits > 0);
  return {
    people,
    present: people.filter((p) => p.present),
    knownCount: known.length,
    unlockedCount: people.filter((p) => p.unlocked).length,
    loyalCount: people.filter((p) => p.tier.index >= 2).length,
    vipTierCount: people.filter((p) => p.tier.index >= 4).length,
    avgSatisfaction: known.length
      ? Math.round(known.reduce((sum, p) => sum + p.satisfaction, 0) / known.length)
      : null,
    flow: {
      factor: flow.factor,
      bonusPercent: round1(flow.bonus * 100),
      loyaltyPercent: round1(flow.loyaltyBonus * 100),
      programPercent: round1(flow.programBonus * 100),
      temporaryPercent: round1(flow.temporaryBonus * 100),
      capPercent: CFG.flowCap * 100,
    },
    program: {
      benefits,
      costPerMin: program.costPerMin,
      activeCount: program.active.length,
      totalSpend: round2(sv.stats.programSpend),
    },
    reviews,
    reviewScores: reviewScores(state),
    opportunities,
    events,
    activeEvent: events.find((e) => e.active) ?? null,
    stats: { ...sv.stats },
    history: [...sv.history].reverse().slice(0, 10).map((h) => ({
      ...h,
      personName: specialPersonById(h.personId)?.name ?? 'Visitante',
      storeName: (state.stores ?? []).find((s) => s.id === h.storeId)
        ? storeDefById(
          (state.stores ?? []).find((s) => s.id === h.storeId).typeId,
        )?.name
        : null,
    })),
  };
}
