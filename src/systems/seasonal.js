// ─────────────────────────────────────────────────────────────────────────────
// Calendário sazonal, datas comemorativas e grandes eventos (Etapa 26) —
// lógica pura.
//
// Reutiliza, sem duplicar: eventos/atrações da Etapa 14 (atividades pedem
// atrações reais nos níveis altos), centro de marketing da Etapa 16
// (campanha sazonal é uma campanha comum), visitantes especiais da Etapa
// 25 (influenciadores divulgam, especiais aparecem na comemoração),
// produtos/estoque da Etapa 20 (produto temático na cesta real, consumindo
// estoque), decoração/beleza da Etapa 11 (cosméticos permanentes equipados
// na praça), concorrência da Etapa 24 (o bônus sazonal entra na mesma
// conta aberta de fluxo, com teto), finanças, missões e offline.
//
// Tempo: calendário interno acelerado (ver seasonalConfig). O relógio só
// anda com tempo de jogo processado — tick online e coleta offline dentro
// dos tetos. Adiantar o relógio do aparelho não conclui evento nem gera
// recompensa; edição concluída não reinicia; no ano seguinte a data volta
// e os cosméticos já desbloqueados continuam disponíveis.
// ─────────────────────────────────────────────────────────────────────────────

import { categoryLabel, storeDefById } from '../data/catalog.js';
import {
  SEASONAL_CONFIG, SEASONAL_EVENTS, SEASONAL_MONTHS, SEASONAL_TIERS,
  seasonalCosmeticById, seasonalEventById, seasonalProductFor,
  seasonalTierById,
} from '../data/seasonalConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';
import { startCampaign } from './marketing.js';

const CFG = SEASONAL_CONFIG;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round2 = (v) => Math.round(v * 100) / 100;
const round1 = (v) => Math.round(v * 10) / 10;
const finite = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

const DAYS_PER_YEAR = CFG.daysPerMonth * CFG.monthsPerYear;
// Dia absoluto do nascimento do calendário: 15 de novembro do ano 1.
const START_ABSOLUTE_DAY = (CFG.startMonth - 1) * CFG.daysPerMonth + (CFG.startDay - 1);

export function createSeasonalState(now = Date.now()) {
  return {
    calendarMinutes: 0, // minutos de jogo processados desde o nascimento
    organized: null, // { eventId, year, tierId } da edição em preparação/ativa
    activity: null, // { eventId, year, endsAt, capacity, name }
    editions: {}, // `${eventId}@${ano}` -> progresso da edição organizada
    pendingRewards: [], // chaves de edição com objetivo cumprido a resgatar
    cosmetics: [], // ids de cosméticos permanentes desbloqueados
    equippedCosmetic: null,
    history: [], // edições encerradas (resumo), teto no config
    stats: {
      eventsOrganized: 0, eventsCompleted: 0, activities: 0, campaigns: 0,
      thematicUnits: 0, rewardsClaimed: 0, visitorsAttracted: 0,
      revenueDuringEvents: 0, totalSpent: 0, totalRewards: 0,
      anniversaries: 0,
    },
    lastProcessAt: now,
  };
}

export function ensureSeasonal(state, now = Date.now()) {
  if (!state.seasonal || typeof state.seasonal !== 'object') {
    state.seasonal = createSeasonalState(now);
  }
  const s = state.seasonal;
  s.calendarMinutes = clamp(finite(s.calendarMinutes), 0, 1e8);
  s.editions = s.editions && typeof s.editions === 'object' ? s.editions : {};
  s.pendingRewards = Array.isArray(s.pendingRewards) ? s.pendingRewards : [];
  s.cosmetics = Array.isArray(s.cosmetics) ? s.cosmetics : [];
  s.history = Array.isArray(s.history) ? s.history : [];
  s.stats = { ...createSeasonalState(now).stats, ...(s.stats ?? {}) };
  return s;
}

// ── Calendário interno ───────────────────────────────────────────────────────

/** Dia absoluto (float) atual: 0 = 1º de janeiro do ano 1. */
export function absoluteDayOf(state) {
  const s = ensureSeasonal(state);
  return START_ABSOLUTE_DAY + s.calendarMinutes / CFG.minutesPerDay;
}

export function calendarDateOf(state) {
  const absolute = absoluteDayOf(state);
  const year = Math.floor(absolute / DAYS_PER_YEAR) + 1;
  const dayOfYear = Math.floor(absolute % DAYS_PER_YEAR);
  const month = Math.floor(dayOfYear / CFG.daysPerMonth) + 1;
  const day = (dayOfYear % CFG.daysPerMonth) + 1;
  return {
    year, month, day, dayOfYear, absoluteDay: absolute,
    monthLabel: SEASONAL_MONTHS[month - 1],
    label: `${day} de ${SEASONAL_MONTHS[month - 1]} · Ano ${year}`,
    shortLabel: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')} · Ano ${year}`,
  };
}

/** Janela [início, fim) de uma edição em dias absolutos. */
export function eventWindow(def, year) {
  const start = (year - 1) * DAYS_PER_YEAR
    + (def.month - 1) * CFG.daysPerMonth + (def.startDay - 1);
  return { start, end: start + def.durationDays };
}

const editionKey = (eventId, year) => `${eventId}@${year}`;

/** Edição corrente ou próxima de uma data (a que o jogador pode organizar). */
export function editionInfo(state, def) {
  const absolute = absoluteDayOf(state);
  const date = calendarDateOf(state);
  for (const year of [date.year - 1, date.year, date.year + 1]) {
    if (year < 1) continue;
    const { start, end } = eventWindow(def, year);
    if (absolute >= start && absolute < end) {
      return {
        def, year, start, end, status: 'atual',
        daysRemaining: Math.ceil(end - absolute),
        minutesRemaining: Math.max(0, (end - absolute) * CFG.minutesPerDay),
        startsInDays: 0,
      };
    }
  }
  // Próxima edição futura.
  let year = date.year;
  let win = eventWindow(def, year);
  if (win.end <= absolute) { year += 1; win = eventWindow(def, year); }
  return {
    def, year, start: win.start, end: win.end, status: 'proxima',
    daysRemaining: 0, minutesRemaining: 0,
    startsInDays: Math.max(0, Math.ceil(win.start - absolute)),
    startsInMinutes: Math.max(0, (win.start - absolute) * CFG.minutesPerDay),
  };
}

export function currentSeasonalEvents(state) {
  return SEASONAL_EVENTS
    .map((def) => editionInfo(state, def))
    .filter((info) => info.status === 'atual');
}

export function upcomingSeasonalEvents(state, limit = 6) {
  return SEASONAL_EVENTS
    .map((def) => editionInfo(state, def))
    .filter((info) => info.status === 'proxima')
    .sort((a, b) => a.start - b.start)
    .slice(0, limit);
}

// ── Edição organizada ────────────────────────────────────────────────────────

function organizedInfo(state) {
  const s = ensureSeasonal(state);
  if (!s.organized) return null;
  const def = seasonalEventById(s.organized.eventId);
  if (!def) return null;
  const tier = seasonalTierById(s.organized.tierId);
  const { start, end } = eventWindow(def, s.organized.year);
  const absolute = absoluteDayOf(state);
  return {
    def, tier, year: s.organized.year, start, end,
    inWindow: absolute >= start && absolute < end,
    preparing: absolute < start,
    ended: absolute >= end,
    daysRemaining: Math.max(0, Math.ceil(end - absolute)),
    minutesRemaining: Math.max(0, (end - absolute) * CFG.minutesPerDay),
    startsInMinutes: Math.max(0, (start - absolute) * CFG.minutesPerDay),
    edition: s.editions[editionKey(def.id, s.organized.year)] ?? null,
  };
}

export function seasonalTierGaps(state, tier) {
  const req = tier.requirements ?? {};
  const gaps = [];
  const stores = (state.stores ?? []).length;
  const mallLevel = clamp(Math.round(state.stats?.mallLevel) || 1, 1, 10);
  const reputation = clamp(finite(state.reputation?.score, finite(state.stats?.reputation)), 0, 100);
  const staff = (state.stores ?? []).reduce((sum, st) => sum + (st.staff?.length ?? 0), 0);
  const attractions = (state.stores ?? []).filter((st) => st.isAttraction).length;
  if (req.stores && stores < req.stores) gaps.push(`${req.stores} lojas (você tem ${stores})`);
  if (req.mallLevel && mallLevel < req.mallLevel) gaps.push(`shopping nível ${req.mallLevel} (você está no ${mallLevel})`);
  if (req.reputation && reputation < req.reputation) gaps.push(`reputação ${req.reputation} (a sua é ${Math.round(reputation)})`);
  if (req.staff && staff < req.staff) gaps.push(`${req.staff} funcionários nas lojas (você tem ${staff})`);
  if (req.attractions && attractions < req.attractions) gaps.push(`${req.attractions} atrações (você tem ${attractions})`);
  return gaps;
}

export function organizeCostOf(def, tier) {
  return Math.round(def.baseCost * tier.costFactor);
}

function objectiveTargetFor(state, def, tier, info, flowPerMin) {
  const remainingMinutes = Math.max(
    10, (info.end - Math.max(absoluteDayOf(state), info.start)) * CFG.minutesPerDay,
  );
  const flow = Math.max(6, finite(flowPerMin, (state.stores?.length ?? 1) * 7));
  return Math.max(60, Math.round(flow * remainingMinutes * 0.5 * Math.sqrt(tier.flowFactor)));
}

/**
 * Organiza a edição atual (ou que começa em até 5 dias de jogo) de uma
 * data comemorativa num nível de qualidade. Cobra uma vez, instala a
 * decoração temática, entrega o kit inicial de produto temático às lojas
 * das categorias do evento e fixa o objetivo de visitantes da edição.
 */
export function organizeSeasonalEvent(state, eventId, tierId = 'basico', now = Date.now(), options = {}) {
  const s = ensureSeasonal(state, now);
  const def = seasonalEventById(eventId);
  if (!def) return { ok: false, reason: 'Data comemorativa desconhecida.' };
  if (s.organized) {
    const current = organizedInfo(state);
    if (current && !current.ended) {
      return { ok: false, reason: `Você já está organizando ${current.def.name}. Encerre essa edição antes de outra.` };
    }
    finalizeOrganized(state, now);
  }
  if (!(state.stores ?? []).length) {
    return { ok: false, reason: 'Construa a primeira loja antes de organizar uma comemoração.' };
  }
  const info = editionInfo(state, def);
  if (info.status !== 'atual' && info.startsInDays > 5) {
    return { ok: false, reason: `${def.name} começa em ${info.startsInDays} dias de jogo. Você pode organizar a partir de 5 dias antes.` };
  }
  const key = editionKey(def.id, info.year);
  if (s.editions[key]?.organizedTier) {
    return { ok: false, reason: `A edição deste ano de ${def.name} já foi organizada — ela volta no ano que vem.` };
  }
  const tier = seasonalTierById(tierId);
  const gaps = seasonalTierGaps(state, tier);
  if (gaps.length) {
    return { ok: false, reason: `${tier.label} requer ${gaps.join(' e ')}.` };
  }
  const cost = organizeCostOf(def, tier);
  if (spendableMoney(state) < cost) {
    return { ok: false, reason: `Saldo insuficiente: organizar custa ${cost.toLocaleString('pt-BR')} (fora da reserva).` };
  }
  state.stats.money = round2(state.stats.money - cost);
  state.economy.totalSeasonalCosts = round2(
    finite(state.economy.totalSeasonalCosts) + cost,
  );
  recordFinanceEvent(state, {
    at: now, category: 'sazonal', kind: 'out', amount: cost,
    label: `Organização · ${def.name} (${tier.label})`,
  });
  const target = objectiveTargetFor(state, def, tier, info, options.flowPerMin);
  s.editions[key] = {
    eventId: def.id, year: info.year, organizedTier: tier.id,
    organizedAt: now, cost, objectiveTarget: target,
    visitors: 0, revenue: 0, thematicUnits: 0, spent: cost,
    activities: 0, campaigns: 0, satisfactionSum: 0, satisfactionMinutes: 0,
    objectiveMet: false, rewardClaimed: false, finished: false,
  };
  s.organized = { eventId: def.id, year: info.year, tierId: tier.id };
  s.stats.eventsOrganized += 1;
  s.stats.totalSpent = round2(s.stats.totalSpent + cost);
  if (def.id === 'aniversario-shopping') s.stats.anniversaries += 1;

  // Kit inicial de produto temático (incluído no custo de organização):
  // as lojas das categorias do evento recebem estoque real para vender;
  // reposição depois é pelo sistema de estoque/fornecedores de sempre.
  let seededStores = 0;
  for (const store of state.stores ?? []) {
    const storeDef = storeDefById(store.typeId);
    const product = seasonalProductFor(def, storeDef);
    if (!product) continue;
    const entry = state.inventory?.stores?.[store.id];
    if (!entry) continue;
    entry.products = entry.products ?? {};
    const row = entry.products[product.id] ?? {
      qty: 0, price: product.defaultPrice, boughtUnits: 0, soldUnits: 0,
      boughtCost: 0, revenue: 0, lastDailyUse: 0,
    };
    row.qty = round2(finite(row.qty) + 36 + (store.level ?? 1) * 12);
    if (!Number.isFinite(row.price) || row.price <= 0) row.price = product.defaultPrice;
    entry.products[product.id] = row;
    seededStores += 1;
  }
  return { ok: true, def, tier, cost, objectiveTarget: target, seededStores, info };
}

/** Atividade temática da edição organizada (feira, show, desfile…). */
export function startSeasonalActivity(state, now = Date.now()) {
  const s = ensureSeasonal(state, now);
  const org = organizedInfo(state);
  if (!org || org.ended) return { ok: false, reason: 'Organize uma data comemorativa primeiro.' };
  if (!org.inWindow) return { ok: false, reason: `${org.def.name} ainda não começou — a atividade abre com a comemoração.` };
  if (s.activity && s.activity.endsAt > now) {
    return { ok: false, reason: `${s.activity.name} já está acontecendo na praça.` };
  }
  const act = org.def.activity;
  const cost = Math.round(act.cost * Math.sqrt(org.tier.costFactor));
  if (spendableMoney(state) < cost) {
    return { ok: false, reason: `Saldo insuficiente: a atividade custa ${cost.toLocaleString('pt-BR')}.` };
  }
  state.stats.money = round2(state.stats.money - cost);
  state.economy.totalSeasonalCosts = round2(
    finite(state.economy.totalSeasonalCosts) + cost,
  );
  recordFinanceEvent(state, {
    at: now, category: 'sazonal', kind: 'out', amount: cost,
    label: `Atividade · ${act.name} (${org.def.name})`,
  });
  const capacity = Math.round(act.capacity * org.tier.flowFactor);
  s.activity = {
    eventId: org.def.id, year: org.year, name: act.name, kind: act.kind,
    startedAt: now, endsAt: now + act.durationMinutes * 60000,
    capacity, cost,
  };
  const edition = org.edition;
  if (edition) {
    edition.activities += 1;
    edition.spent = round2(edition.spent + cost);
  }
  s.stats.activities += 1;
  s.stats.totalSpent = round2(s.stats.totalSpent + cost);
  return { ok: true, activity: s.activity, cost, capacity };
}

/** Campanha sazonal pelo centro de marketing existente (Etapa 16). */
export function startSeasonalCampaign(state, now = Date.now(), baseline = null) {
  const s = ensureSeasonal(state, now);
  const org = organizedInfo(state);
  if (!org || org.ended) return { ok: false, reason: 'Organize uma data comemorativa para divulgar.' };
  const result = startCampaign(state, 'campanha-sazonal', 'geral', baseline, now);
  if (!result.ok) return result;
  if (org.edition) org.edition.campaigns += 1;
  s.stats.campaigns += 1;
  return { ...result, eventName: org.def.name };
}

export function rewardForEdition(state, edition) {
  const def = seasonalEventById(edition?.eventId);
  const tier = seasonalTierById(edition?.organizedTier);
  if (!def) return { money: 0, xp: 0, cosmetic: null };
  const tierIndex = SEASONAL_TIERS.findIndex((t) => t.id === tier.id);
  return {
    money: Math.round(def.baseCost * tier.costFactor * 0.85 + (state.stores?.length ?? 0) * 220),
    xp: 50 + tierIndex * 45,
    cosmetic: def.cosmetic,
  };
}

/** Resgata a recompensa de uma edição com objetivo cumprido (uma vez). */
export function claimSeasonalReward(state, key, now = Date.now()) {
  const s = ensureSeasonal(state, now);
  const edition = s.editions[key];
  if (!edition) return { ok: false, reason: 'Edição não encontrada.' };
  if (!edition.objectiveMet) return { ok: false, reason: 'O objetivo de visitantes ainda não foi cumprido.' };
  if (edition.rewardClaimed) return { ok: false, reason: 'Recompensa já resgatada nesta edição.' };
  const reward = rewardForEdition(state, edition);
  edition.rewardClaimed = true;
  s.pendingRewards = s.pendingRewards.filter((k) => k !== key);
  state.stats.money = round2(state.stats.money + reward.money);
  state.economy.totalSeasonalRewards = round2(
    finite(state.economy.totalSeasonalRewards) + reward.money,
  );
  if (state.missions) {
    state.missions.bonusXp = clamp(finite(state.missions.bonusXp) + reward.xp, 0, 1e6);
  }
  recordFinanceEvent(state, {
    at: now, category: 'sazonal', kind: 'in', amount: reward.money,
    label: `Recompensa · ${seasonalEventById(edition.eventId)?.name ?? 'Data comemorativa'}`,
  });
  let cosmeticUnlocked = null;
  if (reward.cosmetic && !s.cosmetics.includes(reward.cosmetic.id)) {
    s.cosmetics.push(reward.cosmetic.id);
    cosmeticUnlocked = reward.cosmetic;
  }
  s.stats.rewardsClaimed += 1;
  s.stats.totalRewards = round2(s.stats.totalRewards + reward.money);
  return { ok: true, reward, cosmeticUnlocked };
}

/** Equipa/desequipa um cosmético permanente desbloqueado na praça. */
export function toggleSeasonalCosmetic(state, cosmeticId) {
  const s = ensureSeasonal(state);
  if (!s.cosmetics.includes(cosmeticId)) {
    return { ok: false, reason: 'Cosmético ainda não desbloqueado.' };
  }
  s.equippedCosmetic = s.equippedCosmetic === cosmeticId ? null : cosmeticId;
  return { ok: true, equipped: s.equippedCosmetic };
}

function finalizeOrganized(state, now = Date.now()) {
  const s = ensureSeasonal(state, now);
  const org = organizedInfo(state);
  if (!org) { s.organized = null; s.activity = null; return null; }
  const edition = org.edition;
  if (edition && !edition.finished) {
    edition.finished = true;
    edition.finishedAt = now;
    s.stats.eventsCompleted += 1;
    if (edition.objectiveMet && !edition.rewardClaimed
      && !s.pendingRewards.includes(editionKey(org.def.id, org.year))) {
      s.pendingRewards.push(editionKey(org.def.id, org.year));
    }
    s.history.unshift({
      eventId: org.def.id, name: org.def.name, year: org.year,
      tierId: org.tier.id, visitors: Math.round(edition.visitors),
      revenue: round2(edition.revenue), spent: round2(edition.spent),
      thematicUnits: round1(edition.thematicUnits),
      objectiveMet: edition.objectiveMet,
      satisfaction: edition.satisfactionMinutes > 0
        ? Math.round(edition.satisfactionSum / edition.satisfactionMinutes) : null,
      finishedAt: now,
    });
    s.history = s.history.slice(0, CFG.historyCap);
  }
  s.organized = null;
  s.activity = null;
  return org;
}

// ── Efeitos econômicos (tetos combinados) ────────────────────────────────────

/**
 * Efeito sazonal vigente: UMA parcela de fluxo com teto (+12%), popularidade
 * com teto (+5) e custo operacional central. Sem organizar, efeito zero —
 * a data no calendário não move o shopping sozinha.
 */
export function seasonalEffects(state, now = Date.now()) {
  const s = ensureSeasonal(state, now);
  const org = organizedInfo(state);
  const activityActive = Boolean(s.activity && s.activity.endsAt > now
    && org && s.activity.eventId === org.def.id);
  if (!org || !org.inWindow || !(state.stores ?? []).length) {
    return {
      active: false, bonus: 0, factor: 1, popularityBonus: 0,
      operationPerMin: 0, theme: null, event: null, tier: null,
      activityActive: false, preparing: Boolean(org?.preparing),
      organized: org,
    };
  }
  const bonus = clamp(
    org.def.flowBonus * org.tier.flowFactor
      + (activityActive ? CFG.activityFlowBonus : 0),
    0, CFG.flowCap,
  );
  return {
    active: true,
    bonus,
    factor: 1 + bonus,
    popularityBonus: clamp(Math.round(bonus * 40), 0, CFG.popularityCap),
    operationPerMin: round2(org.tier.operationPerMin),
    theme: org.def.theme,
    event: org.def,
    tier: org.tier,
    activityActive,
    preparing: false,
    organized: org,
  };
}

export function seasonalPopularityBonus(state, now = Date.now()) {
  return seasonalEffects(state, now).popularityBonus;
}

/** Fator de vendas das categorias do evento (teto próprio; a economia
 *  ainda aplica o teto combinado temporário por cima). */
export function seasonalSalesFactor(state, storeDef, now = Date.now()) {
  const org = organizedInfo(state);
  if (!org || !org.inWindow || !storeDef) return 1;
  if (!org.def.categories.includes(storeDef.category)) return 1;
  const factor = org.def.salesBonus * (1 + (org.tier.flowFactor - 1) * 0.22);
  return clamp(factor, 1, CFG.salesFactorCap);
}

/** Produto temático ativo para uma loja (cesta real da Etapa 20). */
export function activeSeasonalProduct(state, storeDef) {
  const org = organizedInfo(state);
  if (!org || !org.inWindow) return null;
  return seasonalProductFor(org.def, storeDef);
}

/** Tema visual vigente para a cena (decoração + cosmético equipado). */
export function seasonalSceneState(state, now = Date.now()) {
  const s = ensureSeasonal(state, now);
  const org = organizedInfo(state);
  const showTheme = org && (org.inWindow || org.preparing) ? org.def.theme : null;
  return {
    theme: showTheme,
    eventId: org?.def.id ?? null,
    tierId: org?.tier.id ?? null,
    activityActive: Boolean(s.activity && s.activity.endsAt > now),
    equippedCosmetic: s.equippedCosmetic,
    signature: `${showTheme ?? ''}|${org?.tier.id ?? ''}|${s.equippedCosmetic ?? ''}`,
  };
}

// ── Processamento do tempo de jogo ───────────────────────────────────────────

/**
 * Avança o calendário com minutos de jogo processados e acumula o
 * progresso real da edição (visitantes atendidos, receita, unidades
 * temáticas vendidas do estoque). Encerra a edição quando a janela fecha
 * — uma vez só, preservando recompensa pendente e cosméticos.
 */
export function processSeasonal(state, minutes, now = Date.now(), context = {}) {
  const s = ensureSeasonal(state, now);
  const step = clamp(finite(minutes), 0, 60 * 24 * 30);
  if (step <= 0) return { advanced: 0, finished: null };
  const orgBefore = organizedInfo(state);
  s.calendarMinutes = round2(s.calendarMinutes + step);
  s.lastProcessAt = now;
  let finished = null;
  if (orgBefore && orgBefore.inWindow && orgBefore.edition) {
    const edition = orgBefore.edition;
    const visitors = Math.max(0, finite(context.customersServed));
    const revenue = Math.max(0, finite(context.revenue));
    const thematic = Math.max(0, finite(context.thematicUnits));
    edition.visitors = round1(edition.visitors + visitors);
    edition.revenue = round2(edition.revenue + revenue);
    edition.thematicUnits = round1(edition.thematicUnits + thematic);
    if (Number.isFinite(context.satisfaction)) {
      edition.satisfactionSum += clamp(context.satisfaction, 0, 100) * step;
      edition.satisfactionMinutes += step;
    }
    s.stats.visitorsAttracted = round1(s.stats.visitorsAttracted + visitors);
    s.stats.revenueDuringEvents = round2(s.stats.revenueDuringEvents + revenue);
    s.stats.thematicUnits = round1(s.stats.thematicUnits + thematic);
    if (!edition.objectiveMet && edition.visitors >= edition.objectiveTarget) {
      edition.objectiveMet = true;
      edition.objectiveMetAt = now;
    }
  }
  const orgAfter = organizedInfo(state);
  if (orgAfter && orgAfter.ended) {
    finished = finalizeOrganized(state, now);
  }
  if (s.activity && s.activity.endsAt <= now) s.activity = null;
  return { advanced: step, finished };
}

// ── Relatório para a Central de Eventos ──────────────────────────────────────

function eventCard(state, info) {
  const s = ensureSeasonal(state);
  const key = editionKey(info.def.id, info.year);
  const edition = s.editions[key] ?? null;
  const org = organizedInfo(state);
  const isOrganized = Boolean(org && org.def.id === info.def.id && org.year === info.year);
  return {
    def: info.def,
    year: info.year,
    status: isOrganized ? (org.inWindow ? 'organizado' : 'preparando') : info.status,
    startsInDays: info.startsInDays,
    startsInMinutes: Math.round(info.startsInMinutes ?? 0),
    daysRemaining: info.daysRemaining,
    minutesRemaining: Math.round(info.minutesRemaining),
    categoriesLabel: info.def.categories.map(categoryLabel).join(', '),
    canOrganize: !s.organized && !edition?.organizedTier
      && (info.status === 'atual' || info.startsInDays <= 5)
      && (state.stores ?? []).length > 0,
    alreadyOrganizedThisYear: Boolean(edition?.organizedTier),
    cosmeticUnlocked: s.cosmetics.includes(info.def.cosmetic.id),
    edition,
  };
}

export function seasonalReport(state, now = Date.now()) {
  const s = ensureSeasonal(state, now);
  const date = calendarDateOf(state);
  const org = organizedInfo(state);
  const effects = seasonalEffects(state, now);
  const current = currentSeasonalEvents(state).map((info) => eventCard(state, info));
  const upcoming = upcomingSeasonalEvents(state, 8).map((info) => eventCard(state, info));
  const all = SEASONAL_EVENTS
    .map((def) => eventCard(state, editionInfo(state, def)))
    .sort((a, b) => (a.def.month - b.def.month) || (a.def.startDay - b.def.startDay));
  const tiers = SEASONAL_TIERS.map((tier) => ({
    tier, gaps: seasonalTierGaps(state, tier),
  }));
  const pending = s.pendingRewards
    .map((key) => ({ key, edition: s.editions[key], reward: rewardForEdition(state, s.editions[key]) }))
    .filter((p) => p.edition && !p.edition.rewardClaimed);
  const currentEdition = org?.edition ?? null;
  return {
    date,
    calendar: {
      minutesPerDay: CFG.minutesPerDay,
      daysPerMonth: CFG.daysPerMonth,
      yearMinutes: DAYS_PER_YEAR * CFG.minutesPerDay,
    },
    effects: {
      active: effects.active, bonusPercent: round1(effects.bonus * 100),
      flowCapPercent: CFG.flowCap * 100,
      popularityBonus: effects.popularityBonus,
      operationPerMin: effects.operationPerMin,
      activityActive: effects.activityActive,
    },
    organized: org ? {
      def: org.def, tier: org.tier, year: org.year,
      inWindow: org.inWindow, preparing: org.preparing,
      daysRemaining: org.daysRemaining,
      minutesRemaining: Math.round(org.minutesRemaining),
      startsInMinutes: Math.round(org.startsInMinutes),
      edition: currentEdition,
      objectiveProgress: currentEdition
        ? clamp(currentEdition.visitors / Math.max(1, currentEdition.objectiveTarget), 0, 1)
        : 0,
      reward: currentEdition ? rewardForEdition(state, currentEdition) : null,
      activity: s.activity && s.activity.endsAt > now ? s.activity : null,
      activityCost: Math.round(org.def.activity.cost * Math.sqrt(org.tier.costFactor)),
      activityCapacity: Math.round(org.def.activity.capacity * org.tier.flowFactor),
    } : null,
    current, upcoming, all, tiers, pending,
    cosmetics: SEASONAL_EVENTS.map((def) => ({
      cosmetic: def.cosmetic, eventName: def.name,
      unlocked: s.cosmetics.includes(def.cosmetic.id),
      equipped: s.equippedCosmetic === def.cosmetic.id,
    })),
    history: s.history,
    stats: s.stats,
    anniversary: {
      years: Math.max(0, date.year - 1),
      stores: (state.stores ?? []).length,
      reputation: Math.round(clamp(finite(state.reputation?.score), 0, 100)),
      totalVisitors: Math.round(finite(state.missions?.stats?.customersServed)),
      achievements: (state.missions?.claimedAchievements ?? []).length,
      celebrated: s.stats.anniversaries,
    },
  };
}

// ── Save ─────────────────────────────────────────────────────────────────────

export function sanitizeSeasonal(state, raw, now = Date.now()) {
  const base = createSeasonalState(now);
  if (!raw || typeof raw !== 'object') return base;
  const s = { ...base };
  s.calendarMinutes = clamp(finite(raw.calendarMinutes), 0, 1e8);
  s.cosmetics = [...new Set((Array.isArray(raw.cosmetics) ? raw.cosmetics : [])
    .filter((id) => seasonalCosmeticById(id)))];
  s.equippedCosmetic = s.cosmetics.includes(raw.equippedCosmetic)
    ? raw.equippedCosmetic : null;
  s.editions = {};
  for (const [key, edition] of Object.entries(raw.editions ?? {})) {
    const def = seasonalEventById(edition?.eventId);
    const year = clamp(Math.round(finite(edition?.year)), 1, 999);
    if (!def || key !== editionKey(def.id, year)) continue;
    s.editions[key] = {
      eventId: def.id, year,
      organizedTier: SEASONAL_TIERS.some((t) => t.id === edition.organizedTier)
        ? edition.organizedTier : null,
      organizedAt: clamp(finite(edition.organizedAt, now), 0, now + 86400000),
      cost: clamp(finite(edition.cost), 0, 1e9),
      objectiveTarget: clamp(Math.round(finite(edition.objectiveTarget, 60)), 1, 1e7),
      visitors: clamp(finite(edition.visitors), 0, 1e8),
      revenue: clamp(finite(edition.revenue), 0, 1e12),
      thematicUnits: clamp(finite(edition.thematicUnits), 0, 1e8),
      spent: clamp(finite(edition.spent), 0, 1e12),
      activities: clamp(Math.round(finite(edition.activities)), 0, 1e5),
      campaigns: clamp(Math.round(finite(edition.campaigns)), 0, 1e5),
      satisfactionSum: clamp(finite(edition.satisfactionSum), 0, 1e10),
      satisfactionMinutes: clamp(finite(edition.satisfactionMinutes), 0, 1e8),
      objectiveMet: Boolean(edition.objectiveMet)
        || finite(edition.visitors) >= Math.max(1, finite(edition.objectiveTarget, 60)),
      rewardClaimed: Boolean(edition.rewardClaimed),
      finished: Boolean(edition.finished),
    };
  }
  s.pendingRewards = [...new Set((Array.isArray(raw.pendingRewards) ? raw.pendingRewards : [])
    .filter((key) => s.editions[key]?.objectiveMet && !s.editions[key]?.rewardClaimed))];
  s.history = (Array.isArray(raw.history) ? raw.history : [])
    .filter((h) => seasonalEventById(h?.eventId))
    .slice(0, CFG.historyCap)
    .map((h) => ({
      eventId: h.eventId, name: seasonalEventById(h.eventId).name,
      year: clamp(Math.round(finite(h.year, 1)), 1, 999),
      tierId: seasonalTierById(h.tierId).id,
      visitors: clamp(Math.round(finite(h.visitors)), 0, 1e8),
      revenue: clamp(finite(h.revenue), 0, 1e12),
      spent: clamp(finite(h.spent), 0, 1e12),
      thematicUnits: clamp(finite(h.thematicUnits), 0, 1e8),
      objectiveMet: Boolean(h.objectiveMet),
      satisfaction: Number.isFinite(h.satisfaction) ? clamp(h.satisfaction, 0, 100) : null,
      finishedAt: clamp(finite(h.finishedAt, now), 0, now + 86400000),
    }));
  const stats = raw.stats ?? {};
  for (const key of Object.keys(base.stats)) {
    s.stats[key] = clamp(finite(stats[key]), 0, 1e12);
  }
  s.organized = null;
  s.activity = null;
  if (raw.organized && seasonalEventById(raw.organized.eventId)) {
    const year = clamp(Math.round(finite(raw.organized.year, 1)), 1, 999);
    const key = editionKey(raw.organized.eventId, year);
    if (s.editions[key]?.organizedTier && !s.editions[key].finished) {
      s.organized = {
        eventId: raw.organized.eventId, year,
        tierId: seasonalTierById(raw.organized.tierId).id,
      };
    }
  }
  if (raw.activity && s.organized
    && raw.activity.eventId === s.organized.eventId
    && finite(raw.activity.endsAt) > now) {
    s.activity = {
      eventId: raw.activity.eventId, year: s.organized.year,
      name: String(raw.activity.name ?? 'Atividade').slice(0, 80),
      kind: String(raw.activity.kind ?? 'feira').slice(0, 24),
      startedAt: clamp(finite(raw.activity.startedAt, now), 0, now),
      endsAt: clamp(finite(raw.activity.endsAt), now, now + 2 * 3600000),
      capacity: clamp(Math.round(finite(raw.activity.capacity)), 0, 10000),
      cost: clamp(finite(raw.activity.cost), 0, 1e9),
    };
  }
  s.lastProcessAt = clamp(finite(raw.lastProcessAt, now), 0, now);
  state.seasonal = s;
  // Edição organizada cuja janela já fechou encerra uma vez, sem duplicar.
  const org = organizedInfo(state);
  if (org?.ended) finalizeOrganized(state, now);
  return state.seasonal;
}
