// ─────────────────────────────────────────────────────────────────────────────
// Sistema de expansão do mapa (Prompt 07) — lógica pura e testável.
//
// Setores compráveis ao redor da praça inicial, bônus de categoria por setor
// (sem obrigar posição), estágios de evolução do shopping e limites de
// câmera derivados das áreas desbloqueadas. Parâmetros em
// src/data/expansionConfig.js. Nada aqui conhece Three.js nem DOM.
//
// Pavimentos futuros: setores/lotes/instâncias carregam `floor` (0 = térreo).
// Etapa 13: andares superiores têm lotes próprios (floor > 0) ligados por
// escadas/elevadores; lote de andar bloqueado nunca é construível.
// ─────────────────────────────────────────────────────────────────────────────

import { lotsOfSector } from '../data/catalog.js';
import { isFloorUnlocked } from './floors.js';
import {
  CAMERA_MARGIN, EXPANSIONS, EXPANSION_XP, FULL_MAP_BOUNDS, INITIAL_BOUNDS,
  MALL_STAGES, SECTORS, SECTOR_BONUS, expansionById, sectorById,
} from '../data/expansionConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';

export { EXPANSION_XP, SECTOR_BONUS };

const round2 = (v) => Math.round(v * 100) / 100;

/** Ids de expansão válidos (para saneamento do save). */
export const VALID_EXPANSION_IDS = new Set(EXPANSIONS.map((e) => e.id));

/** Saneia a lista de expansões do save: só ids válidos, sem duplicar. */
export function sanitizeExpansions(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const clean = [];
  for (const id of raw) {
    if (VALID_EXPANSION_IDS.has(id) && !seen.has(id)) {
      seen.add(id);
      clean.push(id);
    }
  }
  return clean;
}

export function unlockedExpansionIds(state) {
  return sanitizeExpansions(state?.expansionsUnlocked);
}

export function isSectorUnlocked(state, sectorId) {
  if (sectorId === 'praca-inicial') return true;
  return unlockedExpansionIds(state).includes(sectorId);
}

export function isLotUnlocked(state, lot) {
  if (!lot) return false;
  // Pavimento superior (Etapa 13): lote só existe com o andar desbloqueado.
  if ((lot.floor ?? 0) > 0) return isFloorUnlocked(state, lot.floor);
  return isSectorUnlocked(state, lot.sectorId ?? 'praca-inicial');
}

/**
 * Bônus de setor para uma loja num lote: ativo quando a categoria da loja
 * combina com a identidade do setor. A praça inicial é mista (sem bônus) e
 * qualquer loja pode ocupar qualquer lote — o bônus é incentivo, não regra.
 */
export function sectorBonusFor(def, lot) {
  const sector = lot ? sectorById(lot.sectorId ?? 'praca-inicial') : null;
  const active = Boolean(def && sector && sector.categories.includes(def.category));
  return {
    sector,
    active,
    salesPercent: active ? SECTOR_BONUS.salesPercent : 0,
    salesFactor: active ? 1 + SECTOR_BONUS.salesPercent / 100 : 1,
    satisfactionPoints: active ? SECTOR_BONUS.satisfactionPoints : 0,
  };
}

/**
 * Estado de uma expansão para a UI:
 * 'desbloqueada' | 'disponivel' | 'sem-nivel' | 'sem-saldo'.
 */
export function expansionStatus(state, expansionId, mallLevel = state?.stats?.mallLevel ?? 1) {
  const expansion = expansionById(expansionId);
  const sector = sectorById(expansionId);
  if (!expansion || !sector) return null;
  const unlocked = isSectorUnlocked(state, expansionId);
  let status = 'disponivel';
  if (unlocked) status = 'desbloqueada';
  else if (mallLevel < expansion.mallLevel) status = 'sem-nivel';
  else if (spendableMoney(state) < expansion.cost) status = 'sem-saldo';
  return {
    expansion,
    sector,
    status,
    unlocked,
    lots: lotsOfSector(expansionId),
    lotCount: lotsOfSector(expansionId).length,
    missingMoney: Math.max(0, expansion.cost - spendableMoney(state)),
    missingLevels: Math.max(0, expansion.mallLevel - mallLevel),
  };
}

export function expansionReport(state, mallLevel) {
  return EXPANSIONS.map((expansion) => expansionStatus(state, expansion.id, mallLevel));
}

/** Valida a compra de uma expansão. Devolve { ok } ou erro exibível. */
export function validateExpansionPurchase(state, expansionId, mallLevel = state?.stats?.mallLevel ?? 1) {
  const info = expansionStatus(state, expansionId, mallLevel);
  if (!info) return { ok: false, reason: 'invalida', message: 'Setor não encontrado.' };
  const { expansion, sector } = info;
  if (info.unlocked) {
    return { ok: false, reason: 'ja-desbloqueada', message: `${sector.name} já faz parte do shopping.` };
  }
  if (mallLevel < expansion.mallLevel) {
    return {
      ok: false, reason: 'sem-nivel',
      message: `${sector.name} exige nível ${expansion.mallLevel} do shopping (você está no ${mallLevel}). Construa e evolua lojas para subir de nível.`,
    };
  }
  if (spendableMoney(state) < expansion.cost) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente para ${sector.name}: faltam R$ ${Math.ceil(expansion.cost - spendableMoney(state)).toLocaleString('pt-BR')}.`,
    };
  }
  return { ok: true, ...info };
}

/**
 * Compra a expansão: deduz do saldo pelo livro-caixa (totalExpansion),
 * incorpora o setor permanentemente e devolve o XP concedido. O nível do
 * shopping é recalculado por progression.js a partir de expansionsUnlocked.
 */
export function buyExpansion(state, expansionId, mallLevel = state?.stats?.mallLevel ?? 1) {
  const validation = validateExpansionPurchase(state, expansionId, mallLevel);
  if (!validation.ok) return validation;
  const { expansion, sector } = validation;
  state.stats.money = round2(Math.max(0, state.stats.money - expansion.cost));
  if (state.economy) {
    state.economy.totalExpansion = round2((state.economy.totalExpansion ?? 0) + expansion.cost);
  }
  recordFinanceEvent(state, {
    category: 'construcao', label: `Expansão: ${sector.name}`,
    amount: -expansion.cost, investment: true,
  });
  state.expansionsUnlocked = [...unlockedExpansionIds(state), expansionId];
  return {
    ok: true,
    expansion,
    sector,
    cost: expansion.cost,
    xp: EXPANSION_XP,
    lots: validation.lots,
    stage: mallStage(state),
  };
}

/**
 * Estágio de evolução do shopping (nome/arquitetura) pelo número de
 * expansões desbloqueadas. `next` descreve o próximo estágio e o que falta.
 */
export function mallStage(state) {
  const count = unlockedExpansionIds(state).length;
  const index = Math.min(count, MALL_STAGES.length - 1);
  const stage = MALL_STAGES[index];
  const nextStage = MALL_STAGES[index + 1] ?? null;
  const nextExpansion = nextStage
    ? EXPANSIONS.find((e) => !isSectorUnlocked(state, e.id)) ?? null
    : null;
  return {
    index,
    count,
    name: stage.name,
    blurb: stage.blurb,
    next: nextStage
      ? {
        name: nextStage.name,
        expansion: nextExpansion,
        sector: nextExpansion ? sectorById(nextExpansion.id) : null,
      }
      : null,
  };
}

/**
 * Limites de câmera derivados das áreas desbloqueadas + margem para
 * enxergar a próxima expansão cercada. `maxDistance` (zoom out) cresce com
 * o complexo para caber a visão geral.
 */
export function cameraBoundsFor(state) {
  const bounds = { ...INITIAL_BOUNDS };
  for (const id of unlockedExpansionIds(state)) {
    const sector = sectorById(id);
    if (!sector) continue;
    bounds.minX = Math.min(bounds.minX, sector.rect.x - sector.rect.w / 2);
    bounds.maxX = Math.max(bounds.maxX, sector.rect.x + sector.rect.w / 2);
    bounds.minZ = Math.min(bounds.minZ, sector.rect.z - sector.rect.d / 2);
    bounds.maxZ = Math.max(bounds.maxZ, sector.rect.z + sector.rect.d / 2);
  }
  const withMargin = {
    minX: Math.max(FULL_MAP_BOUNDS.minX, bounds.minX - CAMERA_MARGIN),
    maxX: Math.min(FULL_MAP_BOUNDS.maxX, bounds.maxX + CAMERA_MARGIN),
    minZ: Math.max(FULL_MAP_BOUNDS.minZ, bounds.minZ - CAMERA_MARGIN),
    maxZ: Math.min(FULL_MAP_BOUNDS.maxZ, bounds.maxZ + CAMERA_MARGIN),
  };
  const width = withMargin.maxX - withMargin.minX;
  const depth = withMargin.maxZ - withMargin.minZ;
  const maxDistance = Math.round(Math.min(142, Math.max(86, Math.max(width, depth) * 1.22)));
  return { ...withMargin, maxDistance };
}

/** Centro/distância da visão geral do complexo desbloqueado. */
export function overviewFor(state) {
  const bounds = cameraBoundsFor(state);
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    z: (bounds.minZ + bounds.maxZ) / 2,
    distance: bounds.maxDistance,
    bounds,
  };
}

export { SECTORS, EXPANSIONS, MALL_STAGES, sectorById, expansionById };
