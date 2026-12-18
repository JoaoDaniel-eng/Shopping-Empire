// ─────────────────────────────────────────────────────────────────────────────
// Sistema de melhorias das lojas (Prompt 06) — lógica pura e testável.
//
// Cada loja tem nível individual (1–10) comprável com custo progressivo e
// melhorias especiais da categoria (compra única, desbloqueadas por nível).
// Os benefícios são reais e entram na economia por storeUpgradeEffects():
// ticket, capacidade, velocidade de atendimento, eficiência da equipe,
// atratividade, satisfação, aluguel e manutenção — com ênfase por categoria
// (valores em src/data/upgradesConfig.js).
//
// Comprar deduz do saldo e registra no livro-caixa (economy.totalUpgrades).
// A projeção honesta de impacto (simular a economia antes/depois) fica em
// economy.js: projectStoreChange — o mesmo mecanismo das contratações.
// Nada aqui conhece Three.js nem DOM; o visual por nível mora em
// src/scene/evolution.js.
// ─────────────────────────────────────────────────────────────────────────────

import { storeDefById } from '../data/catalog.js';
import {
  SPECIAL_UPGRADES, UPGRADES_CONFIG, specialUpgradeById, specialsForCategory,
} from '../data/upgradesConfig.js';
import { attractionMetaOf } from '../data/entertainmentConfig.js';
import { brandOf, sizeOf } from '../data/commercialConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';

/**
 * Melhorias especiais compráveis de um estabelecimento: atrações (Etapa 14)
 * têm especiais próprios do tipo; lojas comuns usam os da categoria.
 */
export function specialsForStore(def) {
  const meta = attractionMetaOf(def?.id);
  if (meta) return meta.specials;
  return specialsForCategory(def.category);
}

const round2 = (v) => Math.round(v * 100) / 100;
const round10 = (v) => Math.max(10, Math.round(v / 10) * 10);
const clampLevel = (level) => Math.min(
  UPGRADES_CONFIG.maxStoreLevel,
  Math.max(1, Math.round(level) || 1),
);

export const MAX_STORE_LEVEL = UPGRADES_CONFIG.maxStoreLevel;

/** Melhorias especiais já compradas pela instância (ids válidos da categoria). */
export function ownedSpecialIds(instance, def) {
  // Atrações aceitam os especiais próprios E os da categoria já comprados
  // antes da Etapa 14 (Cinema Luz/Fliperama Neon não perdem melhoria).
  const valid = new Set([
    ...specialsForStore(def).map((s) => s.id),
    ...specialsForCategory(def.category).map((s) => s.id),
  ]);
  const owned = [];
  for (const id of instance?.specialUpgrades ?? []) {
    if (valid.has(id) && !owned.includes(id)) owned.push(id);
  }
  return owned;
}

/** Saneia a lista de melhorias especiais vinda do save. */
export function sanitizeSpecialUpgrades(raw, def) {
  if (!Array.isArray(raw)) return [];
  return ownedSpecialIds({ specialUpgrades: raw }, def);
}

/**
 * Efeitos agregados do nível + melhorias especiais de uma loja — é isto que
 * a economia aplica. Fatores multiplicativos (1 = loja nível 1 sem especiais)
 * e bônus de satisfação em pontos.
 */
export function storeUpgradeEffects(def, instance, config = UPGRADES_CONFIG) {
  const level = clampLevel(instance?.level ?? 1);
  const profile = config.categoryProfiles[def.category];
  const above = level - 1;
  const bonus = {
    ticket: profile.ticket * above,
    capacity: profile.capacity * above,
    serviceSpeed: profile.serviceSpeed * above,
    staffEfficiency: profile.staffEfficiency * above,
    attractiveness: profile.attractiveness * above,
    satisfaction: profile.satisfaction * above,
  };
  const specialIds = ownedSpecialIds(instance, def);
  for (const id of specialIds) {
    const special = specialUpgradeById(id);
    for (const [key, value] of Object.entries(special.effects)) {
      bonus[key] = (bonus[key] ?? 0) + value;
    }
  }
  return {
    level,
    profile,
    specialIds,
    ticketFactor: 1 + bonus.ticket,
    capacityFactor: 1 + bonus.capacity,
    serviceSpeedFactor: 1 + bonus.serviceSpeed,
    staffEfficiencyFactor: 1 + bonus.staffEfficiency,
    attractivenessFactor: 1 + bonus.attractiveness,
    satisfactionBonus: bonus.satisfaction,
    rentFactor: 1 + config.rentBonusPerLevel * above,
    maintenanceFactor: 1 + config.maintenanceBonusPerLevel * above,
    bonus,
  };
}

/** Custo para subir a loja do nível atual para o próximo (null no máximo). */
export function levelUpgradeCost(def, currentLevel, config = UPGRADES_CONFIG) {
  const level = clampLevel(currentLevel);
  if (level >= config.maxStoreLevel) return null;
  const { baseCostFactor, costGrowth } = config.levelCost;
  // Porte (Etapa 18): melhorar loja grande/âncora custa mais; pequena, menos.
  const sizeFactor = sizeOf(brandOf(def.id).size).upgradeCostFactor;
  return round10(def.cost * baseCostFactor * (costGrowth ** (level - 1)) * sizeFactor);
}

/** Custo de uma melhoria especial naquela loja. */
export function specialUpgradeCost(def, special) {
  return round10(def.cost * special.costFactor * sizeOf(brandOf(def.id).size).upgradeCostFactor);
}

/** Marcos visuais já alcançados / próximo marco a partir do nível atual. */
export function visualMilestonesFor(level, config = UPGRADES_CONFIG) {
  const lvl = clampLevel(level);
  return {
    reached: config.visualMilestones.filter((m) => lvl >= m.level),
    next: config.visualMilestones.find((m) => lvl < m.level) ?? null,
  };
}

/**
 * Estado das melhorias especiais da categoria para uma loja:
 * 'comprada' | 'bloqueada' (nível) | 'sem-saldo' | 'disponivel'.
 */
export function specialUpgradeStates(state, instance) {
  const def = storeDefById(instance.typeId);
  const owned = new Set(ownedSpecialIds(instance, def));
  const buyable = specialsForStore(def);
  const legacyOwned = specialsForCategory(def.category)
    .filter((s) => owned.has(s.id) && !buyable.some((b) => b.id === s.id));
  return [...buyable, ...legacyOwned].map((special) => {
    const cost = specialUpgradeCost(def, special);
    let status = 'disponivel';
    if (owned.has(special.id)) status = 'comprada';
    else if (instance.level < special.unlockLevel) status = 'bloqueada';
    else if (spendableMoney(state) < cost) status = 'sem-saldo';
    return { special, cost, status };
  });
}

const findStore = (state, storeId) => (state.stores ?? []).find((s) => s.id === storeId) ?? null;

function chargeUpgrade(state, cost, label = 'Melhoria de loja') {
  state.stats.money = round2(Math.max(0, state.stats.money - cost));
  if (state.economy) {
    state.economy.totalUpgrades = round2((state.economy.totalUpgrades ?? 0) + cost);
  }
  recordFinanceEvent(state, {
    category: 'melhorias', label, amount: -cost, investment: true,
  });
}

/** Valida subir o nível da loja. Devolve { ok, cost } ou erro exibível. */
export function validateLevelUpgrade(state, storeId) {
  const store = findStore(state, storeId);
  if (!store) return { ok: false, reason: 'loja-invalida', message: 'Loja não encontrada.' };
  const def = storeDefById(store.typeId);
  const cost = levelUpgradeCost(def, store.level);
  if (cost === null) {
    return {
      ok: false, reason: 'nivel-maximo',
      message: `${def.name} já está no nível máximo (${MAX_STORE_LEVEL}).`,
    };
  }
  if (spendableMoney(state) < cost) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente para melhorar ${def.name} (faltam R$ ${Math.ceil(cost - spendableMoney(state)).toLocaleString('pt-BR')}).`,
    };
  }
  return { ok: true, cost, store, def };
}

/**
 * Sobe o nível da loja: deduz, registra no livro-caixa e devolve o que
 * desbloqueou (melhorias especiais novas e marco visual, se houver).
 */
export function upgradeStoreLevel(state, storeId) {
  const validation = validateLevelUpgrade(state, storeId);
  if (!validation.ok) return validation;
  const { cost, store, def } = validation;
  const fromLevel = store.level;
  chargeUpgrade(state, cost, `Ampliação de ${def.name} para o nível ${fromLevel + 1}`);
  store.level = fromLevel + 1;
  const unlockedSpecials = specialsForStore(def)
    .filter((s) => s.unlockLevel === store.level);
  const visualMilestone = UPGRADES_CONFIG.visualMilestones
    .find((m) => m.level === store.level) ?? null;
  return {
    ok: true, cost, store, def, fromLevel, toLevel: store.level,
    unlockedSpecials, visualMilestone,
  };
}

/** Valida comprar uma melhoria especial para a loja. */
export function validateSpecialUpgrade(state, storeId, specialId) {
  const store = findStore(state, storeId);
  if (!store) return { ok: false, reason: 'loja-invalida', message: 'Loja não encontrada.' };
  const def = storeDefById(store.typeId);
  const special = specialsForStore(def).find((s) => s.id === specialId) ?? null;
  if (!special) {
    return { ok: false, reason: 'melhoria-invalida', message: 'Melhoria não disponível para esta loja.' };
  }
  if (ownedSpecialIds(store, def).includes(special.id)) {
    return { ok: false, reason: 'ja-comprada', message: `${special.name} já foi comprada.` };
  }
  if (store.level < special.unlockLevel) {
    return {
      ok: false, reason: 'bloqueada',
      message: `${special.name} desbloqueia com a loja no nível ${special.unlockLevel} (atual: ${store.level}).`,
    };
  }
  const cost = specialUpgradeCost(def, special);
  if (spendableMoney(state) < cost) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente para ${special.name} (faltam R$ ${Math.ceil(cost - spendableMoney(state)).toLocaleString('pt-BR')}).`,
    };
  }
  return { ok: true, cost, store, def, special };
}

/** Compra a melhoria especial: deduz, registra e aplica na instância. */
export function buySpecialUpgrade(state, storeId, specialId) {
  const validation = validateSpecialUpgrade(state, storeId, specialId);
  if (!validation.ok) return validation;
  const { cost, store, def, special } = validation;
  chargeUpgrade(state, cost, `Melhoria especial ${special.name} (${def.name})`);
  store.specialUpgrades = [...ownedSpecialIds(store, def), special.id];
  return { ok: true, cost, store, def, special };
}

/** Todas as melhorias especiais do catálogo (para docs/testes). */
export const allSpecialUpgrades = () => SPECIAL_UPGRADES;
