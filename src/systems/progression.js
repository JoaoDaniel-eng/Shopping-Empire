// ─────────────────────────────────────────────────────────────────────────────
// Nível geral do shopping e reputação (Prompt 06) — lógica pura.
//
// O nível do shopping deixou de ser um número parado: ele vem de XP real do
// empreendimento (lojas abertas, níveis das lojas, melhorias especiais,
// lojas automatizadas, receita acumulada, expansões realizadas e reputação).
// Subir de nível libera a TechPoint (nível 2), vagas extras de equipe
// (níveis 4 e 7) e mais fluxo de clientes por nível (economy.js).
//
// A reputação 0–100 (Prompt 09) é calculada em reputation.js a partir de
// fatores reais do empreendimento e entra aqui como XP; a popularidade
// derivada dela alimenta o fluxo de clientes (economy.js).
//
// Prompt 08: recompensas de missões/conquistas somam XP bônus persistente
// (state.missions.bonusXp) ao XP derivado — camada separada e transparente
// no detalhamento, sem duplicar o XP que as ações já rendiam.
//
// Saves antigos nunca regridem: o nível efetivo é o maior entre o nível
// guardado no save e o nível calculado pelo XP atual.
// ─────────────────────────────────────────────────────────────────────────────

import { MALL_CONFIG } from '../data/upgradesConfig.js';
import { STAFF_ROLES } from '../data/staffConfig.js';
import { FLOOR_UNLOCKS } from '../data/floorsConfig.js';
import { architectureLevel, unlockedFloor } from './floors.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round2 = (v) => Math.round(v * 100) / 100;

/** Loja com as cinco funções preenchidas (equipe completa/automatizada). */
function isAutomated(instance) {
  const roles = new Set((instance.staff ?? []).map((e) => e.role));
  return STAFF_ROLES.every((role) => roles.has(role.id));
}

/** Detalhamento do XP do shopping, fator por fator (para o painel). */
export function mallXpBreakdown(state, config = MALL_CONFIG) {
  const stores = state.stores ?? [];
  const w = config.xp;
  const storeLevelsAbove = stores.reduce(
    (sum, s) => sum + Math.max(0, (s.level ?? 1) - 1), 0,
  );
  const specials = stores.reduce(
    (sum, s) => sum + (Array.isArray(s.specialUpgrades) ? s.specialUpgrades.length : 0), 0,
  );
  const automated = stores.filter(isAutomated).length;
  const revenue = (state.economy?.totalSales ?? 0) + (state.economy?.totalRent ?? 0);
  const expansions = Array.isArray(state.expansionsUnlocked)
    ? state.expansionsUnlocked.length
    : 0;
  // Reputação suavizada 0–100 (Prompt 09); valor legado 0–5 não conta.
  const reputationRaw = Number(state.reputation?.score ?? state.stats?.reputation);
  const reputation = Number.isFinite(reputationRaw) && reputationRaw > 5
    ? Math.min(100, reputationRaw)
    : 0;
  const bonusXpRaw = Number(state.missions?.bonusXp);
  const bonusXp = Number.isFinite(bonusXpRaw) ? clamp(bonusXpRaw, 0, 1e6) : 0;
  const floors = unlockedFloor(state);
  const floorXp = FLOOR_UNLOCKS.filter((f) => f.floor <= floors)
    .reduce((sum, f) => sum + f.xp, 0);
  const architectureLevels = architectureLevel(state);
  const parts = {
    stores: stores.length * w.perStore,
    storeLevels: storeLevelsAbove * w.perStoreLevel,
    specials: specials * w.perSpecialUpgrade,
    automated: automated * w.perAutomatedStore,
    revenue: revenue * w.perRevenueReal,
    expansions: expansions * w.perExpansion,
    reputation: Math.max(0, reputation - w.reputationBase) * w.reputationPerPoint,
    missionBonus: bonusXp,
    floors: floorXp,
    architecture: architectureLevels * 25,
  };
  const counts = {
    stores: stores.length,
    storeLevelsAbove,
    specials,
    automated,
    revenue,
    expansions,
    reputation,
    bonusXp,
    floors,
    architectureLevels,
  };
  const total = Object.values(parts).reduce((sum, v) => sum + v, 0);
  return { parts, counts, total };
}

export const mallXp = (state, config = MALL_CONFIG) =>
  mallXpBreakdown(state, config).total;

/** Nível correspondente a um XP acumulado (1–maxLevel). */
export function mallLevelFromXp(xp, config = MALL_CONFIG) {
  let level = 1;
  config.xpThresholds.forEach((threshold, index) => {
    if (xp >= threshold) level = index + 1;
  });
  return Math.min(config.maxLevel, level);
}

/**
 * Nível efetivo do shopping: o maior entre o guardado no save e o calculado
 * pelo XP — save antigo nunca regride nem perde desbloqueio.
 */
export function effectiveMallLevel(state, config = MALL_CONFIG) {
  const stored = Math.max(1, Math.round(state.stats?.mallLevel) || 1);
  return Math.max(stored, mallLevelFromXp(mallXp(state, config), config));
}

/** Vagas extras de equipe por loja vindas do nível do shopping. */
export function mallStaffSlotBonus(mallLevel, config = MALL_CONFIG) {
  return config.staffSlotBonuses
    .filter((bonus) => mallLevel >= bonus.level)
    .reduce((sum, bonus) => sum + bonus.slots, 0);
}

/** Desbloqueios nomeados de um nível (além do bônus de fluxo). */
export function unlocksForMallLevel(level, config = MALL_CONFIG) {
  return [...(config.unlocks[level] ?? [])];
}


/**
 * Progresso completo do nível do shopping para a HUD: nível, XP, quanto
 * falta para o próximo, fatores e o que o próximo nível libera.
 */
export function mallProgress(state, config = MALL_CONFIG) {
  const breakdown = mallXpBreakdown(state, config);
  const level = effectiveMallLevel(state, config);
  const thresholds = config.xpThresholds;
  const currentThreshold = thresholds[Math.min(level, config.maxLevel) - 1] ?? 0;
  const nextThreshold = level >= config.maxLevel
    ? null
    : (thresholds[level] ?? null);
  const xp = breakdown.total;
  const xpIntoLevel = Math.max(0, xp - currentThreshold);
  const xpForNext = nextThreshold === null ? null : nextThreshold - currentThreshold;
  return {
    level,
    maxLevel: config.maxLevel,
    xp,
    breakdown,
    reputation: state.stats?.reputation ?? 0,
    currentThreshold,
    nextThreshold,
    xpIntoLevel,
    xpForNext,
    xpMissing: nextThreshold === null ? 0 : Math.max(0, nextThreshold - xp),
    percent: xpForNext ? clamp(xpIntoLevel / xpForNext, 0, 1) : 1,
    nextUnlocks: nextThreshold === null ? [] : unlocksForMallLevel(level + 1, config),
    staffSlotBonus: mallStaffSlotBonus(level, config),
  };
}

/**
 * Sincroniza o nível do shopping no estado a partir do XP atual (a
 * reputação é sincronizada antes, em reputation.syncReputation). Devolve
 * se subiu de nível (para celebração/aviso) e os desbloqueios do novo
 * nível. Nunca regride o nível guardado.
 */
export function syncMallProgression(state, config = MALL_CONFIG) {
  const previousLevel = Math.max(1, Math.round(state.stats?.mallLevel) || 1);
  const level = effectiveMallLevel(state, config);
  state.stats.mallLevel = level;
  const leveledUp = level > previousLevel;
  return {
    level,
    previousLevel,
    leveledUp,
    reputation: state.stats.reputation,
    xp: mallXp(state, config),
    unlocks: leveledUp ? unlocksForMallLevel(level, config) : [],
  };
}
