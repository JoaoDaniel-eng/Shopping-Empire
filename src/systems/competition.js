// ─────────────────────────────────────────────────────────────────────────────
// Concorrência comercial e mercado regional (Etapa 24) — lógica pura.
//
// Um mercado regional com seis empreendimentos fictícios disputando os
// visitantes potenciais. A atratividade do jogador nasce de dados reais já
// existentes (reputação, variedade, preços do estoque, equipe, atrações,
// mobilidade/estacionamento, marketing, satisfação) — nenhum cálculo
// paralelo de economia: a economia aplica UMA parcela visível na conta de
// clientes/min (customerFlowReport), com piso no início e tetos nos dois
// sentidos. Melhorar o shopping de verdade conquista participação;
// concorrente não retira visitante arbitrariamente nem cresce mais rápido
// que o estágio do jogador (a IA é puxada para uma faixa em torno dele).
//
// Campanhas competitivas somam atratividade temporária com teto próprio e
// respeitam o marketing existente (não duplicam bônus de fluxo). Marcas
// disputadas ajustam a taxa de instalação do contrato (Etapa 18) dentro de
// limites — nunca bloqueiam a marca. Eventos regionais premiam mérito
// medido, uma vez por ciclo, em dinheiro (sem nova moeda).
// ─────────────────────────────────────────────────────────────────────────────

import { CATEGORIES, STORE_CATALOG, categoryLabel, storeDefById } from '../data/catalog.js';
import { BRANDS, brandOf } from '../data/commercialConfig.js';
import { ATTRACTION_DEFS } from '../data/entertainmentConfig.js';
import { productsForType } from '../data/productsConfig.js';
import {
  ATTRACTIVENESS_DIMS, COMPETITION_CONFIG, COMPETITIVE_CAMPAIGNS,
  COMPETITIVE_EVENTS, RANKING_TIERS, RIVALS, campaignById,
  competitiveEventById, rivalById,
} from '../data/competitionConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;
const finite = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const CFG = COMPETITION_CONFIG;
const ATTRACTION_IDS = new Set(ATTRACTION_DEFS.map((d) => d.id));

// ── Estado persistido (save v23) ─────────────────────────────────────────────

function freshRivalState(def) {
  return {
    dims: { ...def.dims },
    level: Math.max(1, Math.round(def.base * 4)),
    stores: Math.round(6 + def.base * 8),
    popularity: Math.round(30 + def.base * 22),
    investment: 0,
    actions: 0,
    lastAction: 'Observando o mercado regional',
    brands: [],
  };
}

export function createCompetitionState() {
  return {
    rivals: Object.fromEntries(RIVALS.map((def) => [def.id, freshRivalState(def)])),
    market: { ageMinutes: 0, growth: 0 },
    campaigns: { active: [], cooldowns: {} },
    events: { cycle: 0, claimed: {}, trophies: [] },
    history: [], // { at, share, rank, score } amostras limitadas
    lastHistoryAt: 0,
    lastProcessAt: 0,
    stats: {
      campaignsStarted: 0, campaignSpend: 0, awardsWon: 0, awardMoney: 0,
      peakShare: 0, bestRank: 7, visitorsWon: 0, brandWins: 0,
    },
  };
}

export function ensureCompetitionState(state) {
  if (!state.competition || typeof state.competition !== 'object') {
    state.competition = createCompetitionState();
  }
  const c = state.competition;
  if (!c.rivals || typeof c.rivals !== 'object') c.rivals = {};
  for (const def of RIVALS) {
    if (!c.rivals[def.id] || typeof c.rivals[def.id] !== 'object') {
      c.rivals[def.id] = freshRivalState(def);
    }
    const rival = c.rivals[def.id];
    if (!rival.dims || typeof rival.dims !== 'object') rival.dims = { ...def.dims };
    for (const dim of ATTRACTIVENESS_DIMS) {
      rival.dims[dim.id] = clamp(finite(rival.dims[dim.id], def.dims[dim.id]), 5, 98);
    }
    if (!Array.isArray(rival.brands)) rival.brands = [];
  }
  if (!c.market || typeof c.market !== 'object') c.market = { ageMinutes: 0, growth: 0 };
  if (!c.campaigns || typeof c.campaigns !== 'object') c.campaigns = { active: [], cooldowns: {} };
  if (!Array.isArray(c.campaigns.active)) c.campaigns.active = [];
  if (!c.campaigns.cooldowns || typeof c.campaigns.cooldowns !== 'object') c.campaigns.cooldowns = {};
  if (!c.events || typeof c.events !== 'object') c.events = { cycle: 0, claimed: {}, trophies: [] };
  if (!c.events.claimed || typeof c.events.claimed !== 'object') c.events.claimed = {};
  if (!Array.isArray(c.events.trophies)) c.events.trophies = [];
  if (!Array.isArray(c.history)) c.history = [];
  if (!c.stats || typeof c.stats !== 'object') c.stats = createCompetitionState().stats;
  return c;
}

/**
 * Saneia o bloco de concorrência (save v23). Save anterior migra com os
 * rivais ajustados ao estágio atual do jogador — sem penalidade nem bônus
 * retroativo ao abrir o jogo depois da atualização.
 */
export function sanitizeCompetitionState(state, raw, now = Date.now()) {
  const competition = createCompetitionState();
  if (raw && typeof raw === 'object') {
    for (const def of RIVALS) {
      const entry = raw.rivals?.[def.id];
      if (!entry || typeof entry !== 'object') continue;
      const rival = competition.rivals[def.id];
      for (const dim of ATTRACTIVENESS_DIMS) {
        rival.dims[dim.id] = clamp(finite(entry.dims?.[dim.id], def.dims[dim.id]), 5, 98);
      }
      rival.level = clamp(Math.round(finite(entry.level, 1)), 1, 30);
      rival.stores = clamp(Math.round(finite(entry.stores, rival.stores)), 3, 80);
      rival.popularity = clamp(finite(entry.popularity, rival.popularity), 0, 100);
      rival.investment = clamp(finite(entry.investment), 0, 1e12);
      rival.actions = clamp(Math.round(finite(entry.actions)), 0, 1e9);
      rival.lastAction = typeof entry.lastAction === 'string'
        ? entry.lastAction.slice(0, 120) : rival.lastAction;
      rival.brands = Array.isArray(entry.brands)
        ? entry.brands.filter((id) => BRANDS[id]).slice(0, 12) : [];
    }
    competition.market.ageMinutes = clamp(finite(raw.market?.ageMinutes), 0, 1e9);
    competition.market.growth = clamp(finite(raw.market?.growth), 0, CFG.marketGrowthCap);
    competition.campaigns.active = (Array.isArray(raw.campaigns?.active)
      ? raw.campaigns.active : [])
      .filter((entry) => campaignById(entry?.id) && finite(entry.endsAt) > now)
      .slice(0, CFG.maxActiveCampaigns)
      .map((entry) => ({
        id: entry.id,
        startedAt: clamp(finite(entry.startedAt, now), 0, now),
        endsAt: finite(entry.endsAt),
        cost: clamp(finite(entry.cost), 0, 1e9),
      }));
    for (const def of COMPETITIVE_CAMPAIGNS) {
      const until = finite(raw.campaigns?.cooldowns?.[def.id]);
      if (until > now) competition.campaigns.cooldowns[def.id] = until;
    }
    competition.events.cycle = clamp(Math.round(finite(raw.events?.cycle)), 0, 1e9);
    for (const def of COMPETITIVE_EVENTS) {
      const claimedCycle = raw.events?.claimed?.[def.id];
      if (Number.isFinite(Number(claimedCycle))) {
        competition.events.claimed[def.id] = clamp(Math.round(Number(claimedCycle)), 0, 1e9);
      }
    }
    competition.events.trophies = (Array.isArray(raw.events?.trophies)
      ? raw.events.trophies : [])
      .filter((t) => competitiveEventById(t?.id))
      .slice(-24)
      .map((t) => ({ id: t.id, cycle: clamp(Math.round(finite(t.cycle)), 0, 1e9) }));
    competition.history = (Array.isArray(raw.history) ? raw.history : [])
      .filter((h) => h && Number.isFinite(Number(h.at)))
      .slice(-CFG.historyCap)
      .map((h) => ({
        at: finite(h.at),
        share: clamp(finite(h.share), 0, 100),
        rank: clamp(Math.round(finite(h.rank, 7)), 1, 7),
        score: clamp(finite(h.score), 0, 100),
      }));
    competition.lastHistoryAt = clamp(finite(raw.lastHistoryAt), 0, now);
    competition.lastProcessAt = clamp(finite(raw.lastProcessAt), 0, now);
    for (const key of Object.keys(competition.stats)) {
      competition.stats[key] = clamp(finite(raw.stats?.[key]), 0, 1e12);
    }
    competition.stats.bestRank = clamp(
      Math.round(finite(raw.stats?.bestRank, 7)), 1, 7,
    );
  }
  state.competition = competition;
  if (!raw || typeof raw !== 'object') {
    // Migração: rivais nascem na faixa do estágio do jogador veterano.
    if ((state.stores ?? []).length >= CFG.floorStores) {
      const player = playerAttractiveness(state, now);
      for (const def of RIVALS) {
        const rival = competition.rivals[def.id];
        const rivalScore = scoreOfDims(rival.dims);
        const target = clamp(
          player.score + (def.base - 0.92) * 26,
          player.score - CFG.rivalFloorBand,
          player.score + CFG.rivalCatchUpBand,
        );
        const shift = clamp(target - rivalScore, -22, 22);
        for (const dim of ATTRACTIVENESS_DIMS) {
          rival.dims[dim.id] = clamp(rival.dims[dim.id] + shift, 5, 98);
        }
        rival.level = clamp(Math.round(1 + (state.stats?.mallLevel ?? 1) * def.base), 1, 30);
        rival.stores = clamp(
          Math.round((state.stores ?? []).length * def.base + 4), 3, 80,
        );
      }
    }
    competition.lastProcessAt = now;
    competition.lastHistoryAt = now;
  }
  return competition;
}

// ── Atratividade ─────────────────────────────────────────────────────────────

export function scoreOfDims(dims) {
  return round1(ATTRACTIVENESS_DIMS.reduce(
    (sum, dim) => sum + clamp(finite(dims?.[dim.id]), 0, 100) * dim.weight, 0,
  ));
}

function reputationOf(state) {
  const persisted = Number(state?.reputation?.score);
  if (Number.isFinite(persisted)) return clamp(persisted, 0, 100);
  const legacy = Number(state?.stats?.reputation);
  return Number.isFinite(legacy) && legacy > 5 ? clamp(legacy, 0, 100) : 21;
}

/** Competitividade de preços: preço real dos produtos vs padrão + promoções. */
function priceScore(state) {
  let ratioSum = 0;
  let count = 0;
  let promos = 0;
  for (const instance of state.stores ?? []) {
    const def = storeDefById(instance.typeId);
    const entry = state.inventory?.stores?.[instance.id];
    if (!def || !entry) continue;
    if (entry.promo) promos += 1;
    for (const product of productsForType(def)) {
      const row = entry.products?.[product.id];
      if (!row || !(product.defaultPrice > 0)) continue;
      ratioSum += clamp(finite(row.price, product.defaultPrice) / product.defaultPrice, 0.4, 2.2);
      count += 1;
    }
  }
  const avgRatio = count ? ratioSum / count : 1;
  // Preço padrão = 58; 20% mais barato sobe ~14, 20% mais caro desce ~14.
  let score = 58 + (1 - avgRatio) * 70 + Math.min(10, promos * 3);
  const parkingPrice = finite(state.parking?.price, 5);
  if (parkingPrice === 0) score += 4;
  else if (parkingPrice >= 15) score -= 5;
  return clamp(score, 8, 96);
}

function serviceScore(state) {
  const stores = state.stores ?? [];
  if (!stores.length) return 30;
  let ratioSum = 0;
  let managers = 0;
  let moraleSum = 0;
  let people = 0;
  for (const instance of stores) {
    const def = storeDefById(instance.typeId);
    const roster = instance.staff ?? [];
    ratioSum += clamp(roster.length / Math.max(1, def?.staffBase ?? 3), 0, 1.6);
    if (roster.some((m) => m.role === 'gerente')) managers += 1;
    for (const member of roster) {
      moraleSum += finite(member.morale, 68);
      people += 1;
    }
  }
  const morale = people ? moraleSum / people : 68;
  return clamp(
    28 + (ratioSum / stores.length) * 34 + (managers / stores.length) * 14
      + (morale - 60) * 0.25,
    10, 97,
  );
}

function accessScore(state) {
  const mobility = state.mobility ?? {};
  const stops = Object.values(mobility.stops ?? {}).filter((n) => n > 0).length;
  const lines = Object.keys(mobility.lines ?? {}).length;
  const tracks = Object.values(mobility.tracks ?? {})
    .reduce((sum, n) => sum + clamp(Math.round(finite(n)), 0, 3), 0);
  const parkingTracks = Object.values(state.parking?.tracks ?? {})
    .reduce((sum, n) => sum + clamp(Math.round(finite(n)), 0, 5), 0);
  const sectors = (state.expansionsUnlocked ?? []).length;
  return clamp(
    50 + stops * 3.5 + lines * 5 + tracks * 1.6 + parkingTracks * 1.2 + sectors * 2,
    15, 97,
  );
}

function marketingScore(state, now) {
  const marketing = state.marketing ?? {};
  const active = (marketing.activeCampaigns ?? [])
    .filter((c) => finite(c.endsAt) > now).length;
  const promos = (marketing.activePromotions ?? [])
    .filter((c) => finite(c.endsAt) > now).length;
  const adLevels = Object.values(marketing.adSpaces ?? {})
    .reduce((sum, n) => sum + clamp(Math.round(finite(n)), 0, 3), 0);
  const campaignBoost = activeCampaignBoost(state, now);
  return clamp(44 + active * 13 + promos * 6 + adLevels * 2.2 + campaignBoost, 10, 98);
}

/** Empurrão temporário das campanhas competitivas ativas (com teto). */
export function activeCampaignBoost(state, now = Date.now()) {
  const active = state.competition?.campaigns?.active ?? [];
  const boost = active
    .filter((entry) => finite(entry.endsAt) > now)
    .reduce((sum, entry) => sum + (campaignById(entry.id)?.boost ?? 0), 0);
  return Math.min(CFG.campaignBoostCap, boost);
}

/** Atratividade real do shopping do jogador, por dimensão. */
export function playerAttractiveness(state, now = Date.now()) {
  const stores = state.stores ?? [];
  const categories = new Set(
    stores.map((s) => storeDefById(s.typeId)?.category).filter(Boolean),
  );
  const attractions = stores.filter((s) => ATTRACTION_IDS.has(s.typeId)).length;
  const avgLevel = stores.length
    ? stores.reduce((sum, s) => sum + clamp(s.level ?? 1, 1, 10), 0) / stores.length
    : 1;
  const reputation = reputationOf(state);
  const service = serviceScore(state);
  const dims = {
    reputation,
    variety: clamp(
      12 + categories.size * 8.5 + Math.min(stores.length, 24) * 1.15 + avgLevel * 1.4,
      8, 98,
    ),
    price: priceScore(state),
    service,
    entertainment: clamp(
      38 + attractions * 8 + (categories.has('lazer') ? 10 : 0)
        + (state.entertainment?.activeEvent ? 8 : 0),
      10, 98,
    ),
    access: accessScore(state),
    marketing: marketingScore(state, now),
    satisfaction: clamp(reputation * 0.55 + service * 0.45, 10, 98),
  };
  return {
    dims: Object.fromEntries(
      Object.entries(dims).map(([id, value]) => [id, round1(value)]),
    ),
    score: scoreOfDims(dims),
    stores: stores.length,
    categories: categories.size,
    attractions,
  };
}

function rivalRows(state) {
  const competition = ensureCompetitionState(state);
  return RIVALS.map((def) => {
    const entry = competition.rivals[def.id];
    const score = scoreOfDims(entry.dims);
    return {
      def, entry, score,
      dims: Object.fromEntries(
        Object.entries(entry.dims).map(([id, value]) => [id, round1(value)]),
      ),
      level: entry.level,
      stores: entry.stores,
      popularity: round1(entry.popularity),
      reputation: round1(entry.dims.reputation),
      lastAction: entry.lastAction,
    };
  });
}

/**
 * Participação de mercado e fator de fluxo. Abaixo do piso de lojas o
 * fator é 1 (início protegido); depois, conquistar participação acima da
 * referência rende até +10% e ficar atrás custa no máximo −6% escalado
 * pela maturidade — recuperação sempre possível melhorando o shopping.
 */
export function competitionFlow(state, now = Date.now()) {
  const player = playerAttractiveness(state, now);
  const rivals = rivalRows(state);
  const weightOf = (score) => Math.pow(Math.max(8, score), 1.15);
  const totalWeight = weightOf(player.score)
    + rivals.reduce((sum, rival) => sum + weightOf(rival.score), 0);
  const share = weightOf(player.score) / totalWeight;
  const stores = player.stores;
  const mallLevel = clamp(Math.round(finite(state.stats?.mallLevel, 1)), 1, 10);
  const maturity = clamp(
    clamp((stores - CFG.floorStores) / 10, 0, 1) * 0.7
      + clamp((mallLevel - 1) / 6, 0, 1) * 0.3,
    0, 1,
  );
  let factor = 1;
  if (stores >= CFG.floorStores) {
    const relative = share / CFG.referenceShare - 1; // 0 = participação justa
    factor = relative >= 0
      ? 1 + Math.min(CFG.maxFlowBonus, relative * 0.16) * (0.45 + 0.55 * maturity)
      : 1 - Math.min(CFG.maxFlowPenalty, -relative * 0.14) * maturity;
  }
  return {
    player, rivals, share, sharePercent: round1(share * 100),
    factor: Math.round(factor * 10000) / 10000,
    factorPercent: round1((factor - 1) * 100),
    maturity: round2(maturity),
    protectedStart: stores < CFG.floorStores,
  };
}

// ── Mercado regional ─────────────────────────────────────────────────────────

const CATEGORY_DEMAND_BASE = {
  alimentacao: 78, moda: 72, tecnologia: 66, beleza: 60,
  lazer: 70, servicos: 64, casa: 58, saude: 62,
};

export function regionalMarket(state, now = Date.now()) {
  const competition = ensureCompetitionState(state);
  const stores = (state.stores ?? []).length;
  const mallLevel = clamp(Math.round(finite(state.stats?.mallLevel, 1)), 1, 10);
  const growth = clamp(competition.market.growth, 0, CFG.marketGrowthCap);
  const population = Math.round(
    (CFG.basePopulation + stores * CFG.populationPerStore
      + (mallLevel - 1) * CFG.populationPerLevel) * (1 + growth),
  );
  const purchasingPower = round1(clamp(
    42 + mallLevel * 3.4 + reputationOf(state) * 0.22 + growth * 18, 20, 96,
  ));
  const ageHours = competition.market.ageMinutes / 60;
  const categoryDemand = CATEGORIES.map((category, index) => {
    const trend = Math.sin(ageHours / 9 + index * 1.7) * 9
      + Math.cos(ageHours / 23 + index) * 5;
    const playerStores = (state.stores ?? [])
      .filter((s) => storeDefById(s.typeId)?.category === category.id).length;
    return {
      id: category.id, label: category.label,
      demand: round1(clamp(
        (CATEGORY_DEMAND_BASE[category.id] ?? 60) + trend + growth * 12, 15, 98,
      )),
      trend: round1(trend),
      playerStores,
    };
  });
  return {
    population,
    purchasingPower,
    growthPercent: round1(growth * 100),
    entertainmentInterest: round1(clamp(
      58 + Math.sin(ageHours / 11) * 10 + growth * 14, 20, 96,
    )),
    categoryDemand,
    ageMinutes: Math.round(competition.market.ageMinutes),
  };
}

// ── Ranking ──────────────────────────────────────────────────────────────────

function compositeOf(dims, score, stores, popularity) {
  return round1(clamp(
    score * 0.62 + dims.reputation * 0.12 + dims.entertainment * 0.08
      + dims.access * 0.08 + Math.min(100, stores * 3.2) * 0.05
      + popularity * 0.05,
    0, 100,
  ));
}

export function rankingTierFor(composite) {
  let tier = RANKING_TIERS[0];
  for (const candidate of RANKING_TIERS) {
    if (composite >= candidate.min) tier = candidate;
  }
  return tier;
}

export function regionalRanking(state, now = Date.now(), flow = null) {
  const competition = flow ?? competitionFlow(state, now);
  const playerPopularity = clamp(
    competition.player.score * 0.7 + reputationOf(state) * 0.3, 0, 100,
  );
  const rows = [
    {
      id: 'jogador', name: 'Seu Shopping Empire', short: 'Você', isPlayer: true,
      logo: 'SE', primary: '#e2603f', secondary: '#f7c948',
      profileLabel: 'Seu empreendimento',
      score: competition.player.score,
      dims: competition.player.dims,
      stores: competition.player.stores,
      reputation: round1(competition.player.dims.reputation),
      popularity: round1(playerPopularity),
      sharePercent: competition.sharePercent,
      composite: compositeOf(
        competition.player.dims, competition.player.score,
        competition.player.stores, playerPopularity,
      ),
    },
    ...competition.rivals.map((rival) => {
      const weightOf = (score) => Math.pow(Math.max(8, score), 1.15);
      const totalWeight = weightOf(competition.player.score)
        + competition.rivals.reduce((sum, r) => sum + weightOf(r.score), 0);
      return {
        id: rival.def.id, name: rival.def.name, short: rival.def.short,
        isPlayer: false, logo: rival.def.logo,
        primary: rival.def.primary, secondary: rival.def.secondary,
        profileLabel: rival.def.profileLabel,
        score: rival.score, dims: rival.dims, stores: rival.stores,
        reputation: rival.reputation, popularity: rival.popularity,
        sharePercent: round1((weightOf(rival.score) / totalWeight) * 100),
        composite: compositeOf(rival.dims, rival.score, rival.stores, rival.popularity),
      };
    }),
  ].sort((a, b) => b.composite - a.composite);
  rows.forEach((row, index) => { row.position = index + 1; });
  const playerRow = rows.find((row) => row.isPlayer);
  return {
    rows,
    playerPosition: playerRow.position,
    playerComposite: playerRow.composite,
    tier: rankingTierFor(playerRow.composite),
    nextTier: RANKING_TIERS.find((tier) => tier.min > playerRow.composite) ?? null,
  };
}

// ── Categorias fortes/fracas e recomendações ─────────────────────────────────

export function categoryComparison(state, now = Date.now(), flow = null) {
  flow = flow ?? competitionFlow(state, now);
  const market = regionalMarket(state, now);
  return CATEGORIES.map((category) => {
    const playerStores = (state.stores ?? [])
      .filter((s) => storeDefById(s.typeId)?.category === category.id);
    const avgLevel = playerStores.length
      ? playerStores.reduce((sum, s) => sum + clamp(s.level ?? 1, 1, 10), 0)
        / playerStores.length
      : 0;
    const avgPrestige = playerStores.length
      ? playerStores.reduce((sum, s) => sum + brandOf(s.typeId).prestige, 0)
        / playerStores.length
      : 0;
    const playerScore = round1(clamp(
      playerStores.length * 20 + avgLevel * 5 + avgPrestige * 0.28, 0, 100,
    ));
    const rivalBest = flow.rivals
      .filter((rival) => rival.def.categories.includes(category.id))
      .sort((a, b) => b.score - a.score)[0] ?? null;
    const rivalScore = rivalBest
      ? round1(clamp(rivalBest.score * 0.82 + 12, 0, 100)) : 0;
    const demand = market.categoryDemand.find((d) => d.id === category.id);
    return {
      id: category.id, label: category.label,
      playerStores: playerStores.length,
      playerScore, rivalScore,
      rivalName: rivalBest?.def.short ?? null,
      demand: demand?.demand ?? 50,
      trend: demand?.trend ?? 0,
      status: playerScore >= rivalScore + 6 ? 'destaque'
        : playerScore >= rivalScore - 10 ? 'disputada' : 'fraca',
    };
  });
}

export function strategicRecommendations(state, now = Date.now()) {
  const flow = competitionFlow(state, now);
  const categories = categoryComparison(state, now);
  const recommendations = [];
  const weakestDim = ATTRACTIVENESS_DIMS
    .map((dim) => ({
      ...dim,
      player: flow.player.dims[dim.id],
      rivalAvg: round1(
        flow.rivals.reduce((sum, r) => sum + r.dims[dim.id], 0) / flow.rivals.length,
      ),
    }))
    .sort((a, b) => (a.player - a.rivalAvg) - (b.player - b.rivalAvg))[0];
  const routeByDim = {
    reputation: 'reputacao', variety: 'construir', price: 'estoque',
    service: 'funcionarios', entertainment: 'construir', access: 'mobilidade',
    marketing: 'funcionarios', satisfaction: 'reputacao',
  };
  if (weakestDim && weakestDim.player < weakestDim.rivalAvg - 4) {
    recommendations.push({
      id: `dim-${weakestDim.id}`,
      title: `${weakestDim.label} atrás dos concorrentes`,
      text: `Seu shopping marca ${Math.round(weakestDim.player)}/100 em ${weakestDim.label.toLowerCase()}, contra média regional de ${Math.round(weakestDim.rivalAvg)}. Melhorar isso conquista participação de verdade.`,
      route: routeByDim[weakestDim.id] ?? 'construir',
    });
  }
  const opportunity = categories
    .filter((c) => c.demand >= 68 && c.status !== 'destaque')
    .sort((a, b) => b.demand - a.demand)[0];
  if (opportunity) {
    recommendations.push({
      id: `cat-${opportunity.id}`,
      title: `Demanda alta em ${opportunity.label}`,
      text: `A região procura ${opportunity.label.toLowerCase()} (demanda ${Math.round(opportunity.demand)}/100) e você tem ${opportunity.playerStores} loja(s) da categoria. ${opportunity.rivalName ? `${opportunity.rivalName} lidera essa frente hoje.` : ''}`,
      route: 'construir',
    });
  }
  const strongest = categories.filter((c) => c.status === 'destaque')
    .sort((a, b) => b.playerScore - a.playerScore)[0];
  if (strongest) {
    recommendations.push({
      id: `forte-${strongest.id}`,
      title: `Você lidera em ${strongest.label}`,
      text: `Sua força em ${strongest.label.toLowerCase()} (${Math.round(strongest.playerScore)}/100) supera os rivais. Uma campanha competitiva temática pode transformar isso em participação.`,
      route: 'mercado',
    });
  }
  if (!recommendations.length) {
    recommendations.push({
      id: 'equilibrio',
      title: 'Posição equilibrada na região',
      text: 'Nenhuma fraqueza gritante: continue expandindo variedade e reputação para subir no ranking regional.',
      route: 'construir',
    });
  }
  return recommendations.slice(0, 3);
}

// ── Disputa por marcas (Etapa 18) ────────────────────────────────────────────

function brandAppeal(state, typeId, flow) {
  const def = storeDefById(typeId);
  const brand = brandOf(typeId);
  const category = categoryComparison(state, Date.now(), flow).find((c) => c.id === def?.category);
  const playerAppeal = round1(clamp(
    flow.player.score * 0.52 + (category?.playerScore ?? 0) * 0.28
      + flow.player.dims.access * 0.1 + flow.player.dims.reputation * 0.1,
    0, 100,
  ));
  const rivalBest = flow.rivals
    .filter((rival) => rival.def.categories.includes(def?.category))
    .sort((a, b) => b.score - a.score)[0] ?? flow.rivals[0];
  const rivalAppeal = round1(clamp(
    rivalBest.score * 0.62 + (category?.rivalScore ?? 0) * 0.26
      + rivalBest.dims.reputation * 0.12,
    0, 100,
  ));
  return { def, brand, playerAppeal, rivalAppeal, rivalBest };
}

/**
 * Marcas prestigiadas ainda não abertas, avaliando os empreendimentos.
 * A disputa ajusta condições (taxa de instalação), nunca bloqueia a marca.
 */
export function disputedBrands(state, now = Date.now(), limit = 6) {
  const flow = competitionFlow(state, now);
  const built = new Set((state.stores ?? []).map((s) => s.typeId));
  return STORE_CATALOG
    .filter((def) => !built.has(def.id) && brandOf(def.id).prestige >= 60)
    .map((def) => {
      const appeal = brandAppeal(state, def.id, flow);
      const gap = appeal.playerAppeal - appeal.rivalAppeal;
      return {
        typeId: def.id, name: appeal.brand.name, storeName: def.name,
        category: def.category, categoryLabel: categoryLabel(def.category),
        prestige: appeal.brand.prestige, logo: appeal.brand.logo,
        primary: appeal.brand.primary, secondary: appeal.brand.secondary,
        playerAppeal: appeal.playerAppeal,
        rivalAppeal: appeal.rivalAppeal,
        rivalName: appeal.rivalBest.def.short,
        status: gap >= 6 ? 'favoravel' : gap >= -8 ? 'disputada' : 'rival-frente',
        statusLabel: gap >= 6 ? 'Prefere seu shopping'
          : gap >= -8 ? 'Disputa aberta' : `${appeal.rivalBest.def.short} à frente`,
        feeFactor: brandFeeFactor(state, def.id, now, flow),
      };
    })
    .sort((a, b) => b.prestige - a.prestige)
    .slice(0, limit);
}

/**
 * Fator da taxa de instalação do contrato conforme a disputa pela marca:
 * vencendo a disputa, a marca facilita (−15%); atrás, exige condições
 * melhores (+25% no máximo). Nunca impede a abertura.
 */
export function brandFeeFactor(state, typeId, now = Date.now(), flow = null) {
  const brand = brandOf(typeId);
  if (brand.prestige < 60) return 1;
  const appeal = brandAppeal(state, typeId, flow ?? competitionFlow(state, now));
  const gap = appeal.playerAppeal - appeal.rivalAppeal;
  return round2(clamp(1 - gap * 0.006, 0.85, 1.25));
}

// ── Campanhas competitivas ───────────────────────────────────────────────────

function campaignRequirementGaps(state, def) {
  const req = def.requirements ?? {};
  const gaps = [];
  const stores = state.stores ?? [];
  if (req.stores && stores.length < req.stores) {
    gaps.push(`${req.stores} lojas abertas (hoje ${stores.length})`);
  }
  if (req.mallLevel && finite(state.stats?.mallLevel, 1) < req.mallLevel) {
    gaps.push(`shopping nível ${req.mallLevel}`);
  }
  for (const [category, count] of Object.entries(req.categories ?? {})) {
    const have = stores
      .filter((s) => storeDefById(s.typeId)?.category === category).length;
    if (have < count) {
      gaps.push(`${count} loja(s) de ${categoryLabel(category)} (hoje ${have})`);
    }
  }
  return gaps;
}

export function startCompetitiveCampaign(state, campaignId, now = Date.now()) {
  const competition = ensureCompetitionState(state);
  const def = campaignById(campaignId);
  if (!def) return { ok: false, reason: 'invalida', message: 'Campanha desconhecida.' };
  competition.campaigns.active = competition.campaigns.active
    .filter((entry) => finite(entry.endsAt) > now);
  if (competition.campaigns.active.some((entry) => entry.id === campaignId)) {
    return { ok: false, reason: 'ativa', message: `${def.name} já está no ar.` };
  }
  if (competition.campaigns.active.length >= CFG.maxActiveCampaigns) {
    return {
      ok: false, reason: 'limite',
      message: `No máximo ${CFG.maxActiveCampaigns} campanhas competitivas ao mesmo tempo.`,
    };
  }
  const cooldownUntil = finite(competition.campaigns.cooldowns[campaignId]);
  if (cooldownUntil > now) {
    return {
      ok: false, reason: 'cooldown',
      message: `${def.name} volta em ${Math.ceil((cooldownUntil - now) / 60000)} min de jogo.`,
    };
  }
  const gaps = campaignRequirementGaps(state, def);
  if (gaps.length) {
    return { ok: false, reason: 'requisito', message: `Requer ${gaps.join(' e ')}.` };
  }
  if (spendableMoney(state) < def.cost) {
    return { ok: false, reason: 'sem-saldo', message: 'Saldo insuficiente para a campanha.' };
  }
  state.stats.money = round2(state.stats.money - def.cost);
  recordFinanceEvent(state, {
    category: 'concorrencia',
    label: `Campanha competitiva: ${def.name}`,
    amount: -def.cost, now,
  });
  if (state.economy) {
    state.economy.totalMarketingCosts = round2(
      (state.economy.totalMarketingCosts ?? 0) + def.cost,
    );
    state.economy.totalCompetitionCosts = round2(
      (state.economy.totalCompetitionCosts ?? 0) + def.cost,
    );
  }
  competition.campaigns.active.push({
    id: def.id, startedAt: now,
    endsAt: now + def.durationMinutes * 60000, cost: def.cost,
  });
  competition.campaigns.cooldowns[def.id] = now
    + (def.durationMinutes + def.cooldownMinutes) * 60000;
  competition.stats.campaignsStarted += 1;
  competition.stats.campaignSpend = round2(
    competition.stats.campaignSpend + def.cost,
  );
  return {
    ok: true, def, cost: def.cost,
    message: `${def.name} no ar por ${def.durationMinutes} min de jogo: atratividade regional reforçada.`,
  };
}

// ── Eventos competitivos ─────────────────────────────────────────────────────

function eventMetricValues(state, now, flow, ranking) {
  const categories = categoryComparison(state, now);
  const history = ensureCompetitionState(state).history;
  const cycleStartShare = history.length
    ? history[Math.max(0, history.length - 33)].share
    : flow.sharePercent;
  const player = {
    overall: ranking.playerComposite,
    growth: round1(flow.sharePercent - cycleStartShare),
    experience: round1((flow.player.dims.satisfaction + flow.player.dims.service) / 2),
    variety: round1(Math.max(...categories.map((c) => c.playerScore), 0)),
    entertainment: flow.player.dims.entertainment,
    infrastructure: flow.player.dims.access,
  };
  const rivalValues = (metric) => flow.rivals.map((rival) => {
    switch (metric) {
      case 'overall': return ranking.rows.find((r) => r.id === rival.def.id)?.composite ?? 0;
      case 'growth': return round1((rival.entry.actions % 5) * 0.4);
      case 'experience': return round1((rival.dims.satisfaction + rival.dims.service) / 2);
      case 'variety': return round1(Math.max(
        ...categories
          .filter((c) => rival.def.categories.includes(c.id))
          .map((c) => c.rivalScore), 0,
      ));
      case 'entertainment': return rival.dims.entertainment;
      case 'infrastructure': return rival.dims.access;
      default: return rival.score;
    }
  });
  return COMPETITIVE_EVENTS.map((def) => {
    const bestRival = Math.max(...rivalValues(def.metric), 0);
    const value = player[def.metric] ?? 0;
    return {
      def, value, bestRival,
      winning: value >= bestRival,
      margin: round1(value - bestRival),
    };
  });
}

export function claimCompetitiveEvent(state, eventId, now = Date.now()) {
  const competition = ensureCompetitionState(state);
  const def = competitiveEventById(eventId);
  if (!def) return { ok: false, reason: 'invalido', message: 'Evento desconhecido.' };
  const cycle = Math.floor(competition.market.ageMinutes / CFG.eventCycleMinutes);
  if (competition.events.claimed[eventId] === cycle) {
    return {
      ok: false, reason: 'resgatado',
      message: `${def.name} já foi premiado neste ciclo regional.`,
    };
  }
  const flow = competitionFlow(state, now);
  const ranking = regionalRanking(state, now, flow);
  const result = eventMetricValues(state, now, flow, ranking)
    .find((entry) => entry.def.id === eventId);
  if (!result.winning) {
    return {
      ok: false, reason: 'nao-venceu',
      message: `Ainda não: ${def.name} está com um rival (${result.bestRival} contra seus ${result.value}).`,
    };
  }
  competition.events.claimed[eventId] = cycle;
  competition.events.cycle = cycle;
  competition.events.trophies = [
    ...competition.events.trophies, { id: eventId, cycle },
  ].slice(-24);
  competition.stats.awardsWon += 1;
  competition.stats.awardMoney = round2(competition.stats.awardMoney + def.reward);
  state.stats.money = round2(state.stats.money + def.reward);
  if (state.economy) {
    state.economy.totalRewards = round2(
      (state.economy.totalRewards ?? 0) + def.reward,
    );
  }
  recordFinanceEvent(state, {
    category: 'recompensas',
    label: `Prêmio regional: ${def.name}`,
    amount: def.reward, now,
  });
  return {
    ok: true, def, reward: def.reward, cycle,
    message: `${def.name}: seu shopping venceu o ciclo regional e recebeu o prêmio!`,
  };
}

// ── Evolução dos rivais e do mercado ─────────────────────────────────────────

const RIVAL_ACTIONS = {
  price: 'Lançou uma rodada de promoções',
  entertainment: 'Investiu em novas atrações',
  reputation: 'Fechou uma marca de prestígio',
  variety: 'Abriu novas lojas no mix',
  service: 'Treinou a equipe de atendimento',
  access: 'Melhorou acesso e estacionamento',
  marketing: 'Intensificou a publicidade regional',
  satisfaction: 'Reformou áreas de convivência',
};

/**
 * Avança mercado e rivais por `minutes` de jogo. Ritmo limitado e puxado
 * para a faixa do estágio do jogador: rival não foge, não desaba e não
 * pune ausência (offline chama com o tempo contado e teto próprio).
 */
export function processCompetition(state, minutes, now = Date.now(), flowPerMin = 0) {
  if (!(minutes > 0)) return;
  const competition = ensureCompetitionState(state);
  const capped = Math.min(minutes, 720);
  competition.market.ageMinutes = clamp(
    competition.market.ageMinutes + capped, 0, 1e9,
  );
  competition.market.growth = clamp(
    competition.market.growth
      + CFG.marketGrowthPerHour * (capped / 60)
        * (1 - competition.market.growth / CFG.marketGrowthCap),
    0, CFG.marketGrowthCap,
  );
  const flow = competitionFlow(state, now);
  const playerScore = flow.player.score;
  for (const rival of flow.rivals) {
    const entry = competition.rivals[rival.def.id];
    const target = clamp(
      playerScore + (rival.def.base - 0.92) * 26,
      playerScore - CFG.rivalFloorBand,
      playerScore + CFG.rivalCatchUpBand,
    );
    const gap = target - rival.score;
    // Aproximação lenta: no máximo ~1,1 pt/h × ritmo do perfil.
    const step = clamp(
      gap * 0.08 * (capped / 60),
      -CFG.rivalGrowthPerHour * rival.def.growth * (capped / 60),
      CFG.rivalGrowthPerHour * rival.def.growth * (capped / 60),
    );
    if (Math.abs(step) > 0.001) {
      const focusBoost = 1.8;
      for (const dim of ATTRACTIVENESS_DIMS) {
        const weight = dim.id === rival.def.focus ? focusBoost : 1;
        entry.dims[dim.id] = clamp(
          entry.dims[dim.id] + step * weight, 5, 98,
        );
      }
    }
    // Decisões da IA em cadência própria, determinística pelo contador.
    const actionsDue = Math.floor(
      (competition.market.ageMinutes / CFG.actionEveryMinutes)
        - entry.actions,
    );
    if (actionsDue > 0 && (state.stores ?? []).length >= CFG.floorStores) {
      const applied = Math.min(actionsDue, 8);
      for (let i = 0; i < applied; i += 1) {
        entry.actions += 1;
        const focus = rival.def.focus;
        entry.dims[focus] = clamp(entry.dims[focus] + 0.35, 5, 98);
        entry.investment = round2(entry.investment + 900 * rival.def.base);
        if (entry.actions % 6 === 0 && entry.stores < 60) entry.stores += 1;
        if (entry.actions % 10 === 0) entry.level = Math.min(30, entry.level + 1);
        entry.lastAction = RIVAL_ACTIONS[focus] ?? 'Investiu no empreendimento';
      }
      entry.popularity = clamp(
        entry.popularity + (scoreOfDims(entry.dims) - entry.popularity) * 0.05,
        0, 100,
      );
    }
  }
  // Estatísticas e histórico (amostra espaçada, teto no save).
  competition.stats.peakShare = Math.max(
    competition.stats.peakShare, flow.sharePercent,
  );
  const ranking = regionalRanking(state, now, flow);
  competition.stats.bestRank = Math.min(
    competition.stats.bestRank || 7, ranking.playerPosition,
  );
  if (flowPerMin > 0) {
    competition.stats.visitorsWon = round2(clamp(
      competition.stats.visitorsWon + flowPerMin * capped, 0, 1e12,
    ));
  }
  if (now - competition.lastHistoryAt >= CFG.historyEveryMinutes * 60000
    || competition.history.length === 0) {
    competition.history = [
      ...competition.history,
      {
        at: now, share: flow.sharePercent,
        rank: ranking.playerPosition, score: flow.player.score,
      },
    ].slice(-CFG.historyCap);
    competition.lastHistoryAt = now;
  }
  competition.lastProcessAt = now;
  // Campanhas vencidas saem (cooldown já registrado na contratação).
  competition.campaigns.active = competition.campaigns.active
    .filter((entry) => finite(entry.endsAt) > now);
}

// ── Relatório da Central de Mercado ──────────────────────────────────────────

export function competitionReport(state, flowPerMin = 0, now = Date.now()) {
  const competition = ensureCompetitionState(state);
  const flow = competitionFlow(state, now);
  const ranking = regionalRanking(state, now, flow);
  const market = regionalMarket(state, now);
  const categories = categoryComparison(state, now);
  const potentialPerMin = flow.share > 0 && flowPerMin > 0
    ? round1(flowPerMin / flow.share)
    : round1(60 + flow.player.stores * 9 + market.growthPercent);
  const rivals = flow.rivals.map((rival) => {
    const row = ranking.rows.find((r) => r.id === rival.def.id);
    return {
      ...rival,
      sharePercent: row?.sharePercent ?? 0,
      visitorsPerMin: round1(potentialPerMin * (row?.sharePercent ?? 0) / 100),
      position: row?.position ?? 7,
      composite: row?.composite ?? rival.score,
      categoryLabels: rival.def.categories.map(categoryLabel),
    };
  }).sort((a, b) => a.position - b.position);
  const history = competition.history;
  const shareDelta = history.length > 1
    ? round1(flow.sharePercent - history[0].share) : 0;
  const cycle = Math.floor(competition.market.ageMinutes / CFG.eventCycleMinutes);
  const events = eventMetricValues(state, now, flow, ranking).map((entry) => ({
    ...entry,
    claimed: competition.events.claimed[entry.def.id] === cycle,
    cycle,
  }));
  const campaigns = COMPETITIVE_CAMPAIGNS.map((def) => {
    const active = competition.campaigns.active
      .find((entry) => entry.id === def.id && finite(entry.endsAt) > now);
    const cooldownUntil = finite(competition.campaigns.cooldowns[def.id]);
    return {
      def,
      active: Boolean(active),
      remainingMinutes: active
        ? Math.max(0, Math.ceil((active.endsAt - now) / 60000)) : 0,
      cooldownMinutes: !active && cooldownUntil > now
        ? Math.ceil((cooldownUntil - now) / 60000) : 0,
      gaps: campaignRequirementGaps(state, def),
      afford: spendableMoney(state) >= def.cost,
    };
  });
  return {
    flow, ranking, market, categories, rivals, events, campaigns,
    recommendations: strategicRecommendations(state, now),
    brands: disputedBrands(state, now),
    potentialPerMin,
    visitorsWonPerMin: round1(flowPerMin),
    shareDelta,
    history,
    stats: competition.stats,
    trophies: competition.events.trophies,
    cycle,
    cycleProgressPercent: Math.round(
      ((competition.market.ageMinutes % CFG.eventCycleMinutes)
        / CFG.eventCycleMinutes) * 100,
    ),
    dims: ATTRACTIVENESS_DIMS.map((dim) => ({
      ...dim,
      player: flow.player.dims[dim.id],
      rivalAvg: round1(
        flow.rivals.reduce((sum, r) => sum + r.dims[dim.id], 0) / flow.rivals.length,
      ),
    })),
  };
}
