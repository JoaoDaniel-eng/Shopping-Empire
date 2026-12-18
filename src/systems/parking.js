// ─────────────────────────────────────────────────────────────────────────────
// Estacionamento, acessos e infraestrutura (Etapa 12) — lógica pura.
//
// As faixas de estacionamento do mapa viram sistema funcional: capacidade
// real (vagas das áreas desbloqueadas + expansão comprada), demanda de
// veículos derivada do fluxo de visitantes, adequação que influencia o
// fluxo potencial com limites claros (um fator entre vários, nunca o
// único), estacionamento pago como receita complementar creditada no
// livro-caixa e trilhas de melhoria com custo/benefício reais.
//
// Este módulo não conhece Three.js, DOM nem a economia: a economia passa
// o fluxo de visitantes ANTES do fator de estacionamento (sem circularidade)
// e recebe de volta fator de fluxo + receita/min. A cena
// (scene/parkingVehicles.js) só anima os veículos até a ocupação-alvo.
// ─────────────────────────────────────────────────────────────────────────────

import {
  ALL_PARKING_SLOTS, PARKING_AREAS, PARKING_CONFIG, PARKING_PRICES,
  PARKING_TRACKS, parkingAreaById, parkingPriceOption, parkingTrackById,
} from '../data/parkingConfig.js';
import { decorationDefById } from '../data/decorationConfig.js';
import {
  footprintCorners, footprintsOverlap, placedDecorations,
} from './decoration.js';
import { conservationFactor } from './operations.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;
const finite = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

export const PARKING_TRACK_IDS = PARKING_TRACKS.map((t) => t.id);
export const parkingTrackMaxLevel = (trackId) =>
  parkingTrackById(trackId)?.costs.length ?? 0;

/** Estado de infraestrutura de uma partida nova (ou migração). */
export function createParkingState() {
  return {
    tracks: Object.fromEntries(PARKING_TRACK_IDS.map((id) => [id, 0])),
    price: PARKING_CONFIG.defaultPrice,
  };
}

/** Nível atual de uma trilha (0 se o estado ainda não tem o bloco). */
export function parkingTrackLevel(state, trackId) {
  const raw = Number(state?.parking?.tracks?.[trackId]);
  if (!Number.isFinite(raw)) return 0;
  return clamp(Math.round(raw), 0, parkingTrackMaxLevel(trackId));
}

/** Preço configurado (sempre uma das faixas válidas). */
export function parkingPrice(state) {
  const raw = Number(state?.parking?.price);
  return PARKING_PRICES.some((p) => p.value === raw)
    ? raw
    : PARKING_CONFIG.defaultPrice;
}

/** Garante state.parking válido (cria o padrão se não existir). */
export function ensureParkingState(state) {
  if (!state.parking || typeof state.parking !== 'object') {
    state.parking = createParkingState();
  }
  if (!state.parking.tracks || typeof state.parking.tracks !== 'object') {
    state.parking.tracks = {};
  }
  for (const id of PARKING_TRACK_IDS) {
    state.parking.tracks[id] = parkingTrackLevel(state, id);
  }
  state.parking.price = parkingPrice(state);
  return state.parking;
}

/**
 * Saneia o bloco de infraestrutura do save: níveis limitados ao máximo de
 * cada trilha, preço só nas faixas válidas. Save anterior à Etapa 12
 * migra com trilhas zeradas e preço padrão — sem receita retroativa.
 */
export function sanitizeParkingState(state, raw) {
  state.parking = {
    tracks: Object.fromEntries(PARKING_TRACK_IDS.map((id) => {
      const value = Number(raw?.tracks?.[id]);
      return [id, Number.isFinite(value)
        ? clamp(Math.round(value), 0, parkingTrackMaxLevel(id))
        : 0];
    })),
    price: PARKING_PRICES.some((p) => p.value === Number(raw?.price))
      ? Number(raw.price)
      : PARKING_CONFIG.defaultPrice,
  };
  return state.parking;
}

/** Áreas liberadas hoje (praça sempre; setor quando desbloqueado). */
export function unlockedParkingAreas(state) {
  const unlocked = new Set(state?.expansionsUnlocked ?? []);
  return PARKING_AREAS.filter(
    (area) => area.sectorId === 'praca-inicial' || unlocked.has(area.sectorId),
  );
}

/** Vagas que existem hoje: áreas liberadas até o nível comprado de vagas. */
export function parkingSlots(state) {
  const level = parkingTrackLevel(state, 'vagas');
  const areaIds = new Set(unlockedParkingAreas(state).map((a) => a.id));
  return ALL_PARKING_SLOTS.filter(
    (slot) => areaIds.has(slot.areaId) && slot.level <= level,
  );
}

/** Capacidade total de veículos hoje. */
export const parkingCapacity = (state) => parkingSlots(state).length;

/** Capacidade que a próxima expansão de vagas liberaria (áreas atuais). */
export function parkingCapacityAtLevel(state, vagasLevel) {
  const areaIds = new Set(unlockedParkingAreas(state).map((a) => a.id));
  return ALL_PARKING_SLOTS.filter(
    (slot) => areaIds.has(slot.areaId) && slot.level <= vagasLevel,
  ).length;
}

/** Nível geral de infraestrutura (soma das trilhas compradas). */
export function infrastructureLevel(state) {
  return PARKING_TRACK_IDS.reduce(
    (sum, id) => sum + parkingTrackLevel(state, id), 0,
  );
}

export const INFRASTRUCTURE_MAX_LEVEL = PARKING_TRACKS
  .reduce((sum, t) => sum + t.costs.length, 0);

/** Eficiência de cobrança atual (0–1). */
export function collectionEfficiency(state) {
  return clamp(
    PARKING_CONFIG.collectionBase
      + PARKING_CONFIG.collectionPerLevel * parkingTrackLevel(state, 'cobranca'),
    0, PARKING_CONFIG.collectionCap,
  );
}

/** Fator de fluxo potencial a partir da adequação (curva com tetos). */
export function adequacyTrafficFactor(ratio) {
  const curve = PARKING_CONFIG.adequacyCurve;
  const value = clamp(Number.isFinite(ratio) ? ratio : 0, 0, 2);
  for (let i = 1; i < curve.length; i++) {
    if (value <= curve[i][0]) {
      const [x0, y0] = curve[i - 1];
      const [x1, y1] = curve[i];
      return y0 + (y1 - y0) * ((value - x0) / (x1 - x0));
    }
  }
  return curve[curve.length - 1][1];
}

/**
 * Relatório completo do estacionamento a partir do fluxo de visitantes
 * ANTES do fator de estacionamento (visitantes/min que o shopping atrairia
 * sem considerar vagas). Devolve capacidade, demanda, ocupação-alvo,
 * adequação, fator de fluxo, receita/min e bônus de satisfação — tudo de
 * dados reais do estado, sem inventar veículo.
 */
export function parkingReport(state, demandTrafficPerMin = 0) {
  const capacity = parkingCapacity(state);
  const price = parkingPrice(state);
  const option = parkingPriceOption(price);
  const flowLevel = parkingTrackLevel(state, 'fluxo');
  const effectiveCapacity = capacity
    * (1 + PARKING_CONFIG.flowCapacityPerLevel * flowLevel);
  const demandVehicles = Math.max(0, demandTrafficPerMin)
    * PARKING_CONFIG.demandPerVisitorPerMin * option.demandFactor;
  const ratio = demandVehicles > 0.01
    ? effectiveCapacity / demandVehicles
    : 2;
  const occupiedTarget = Math.min(capacity, demandVehicles);
  const efficiency = collectionEfficiency(state);
  const revenuePerMin = occupiedTarget * price
    / PARKING_CONFIG.stayMinutes * efficiency;
  const trafficFactor = capacity > 0 ? adequacyTrafficFactor(ratio) : 1;
  // Conveniência percebida: adequação + preço + pavimentação/iluminação,
  // com teto — componente legível da satisfação dos visitantes.
  // Conservação do estacionamento (Etapa 17): piso/sinalização desgastados
  // pesam na conveniência percebida, dentro do mesmo teto.
  const conservation = finite(state?.operations?.structures?.['estacionamento-estrutura'], 85);
  const satisfactionBonus = clamp(
    clamp((ratio - 0.8) * 6, -4, 2)
      + clamp((conservation - 70) * 0.03, -1.2, 0.6)
      + option.satisfaction
      + PARKING_CONFIG.satisfactionPerPavingLevel
        * parkingTrackLevel(state, 'pavimentacao')
      + PARKING_CONFIG.satisfactionPerLightingLevel
        * parkingTrackLevel(state, 'iluminacao'),
    -4, 6,
  );
  const adequacyScore = clamp(ratio / 1.25 * 100, 0, 100);
  const infraQuality = clamp(
    0.6 * (infrastructureLevel(state) / INFRASTRUCTURE_MAX_LEVEL)
      + 0.4 * (adequacyScore / 100),
    0, 1,
  );
  const status = ratio >= 1.25 ? 'folgado'
    : ratio >= 0.95 ? 'adequado'
      : ratio >= 0.7 ? 'apertado'
        : 'lotado';
  return {
    capacity,
    effectiveCapacity: round1(effectiveCapacity),
    demandVehicles: round1(demandVehicles),
    occupiedTarget: round1(occupiedTarget),
    freeTarget: round1(Math.max(0, capacity - occupiedTarget)),
    occupancyPercent: capacity > 0
      ? round1(occupiedTarget / capacity * 100)
      : 0,
    adequacyRatio: round2(ratio),
    adequacyScore: round1(adequacyScore),
    status,
    trafficFactor,
    trafficPercent: round1((trafficFactor - 1) * 100),
    price,
    priceLabel: option.label,
    stayMinutes: PARKING_CONFIG.stayMinutes,
    collectionEfficiency: efficiency,
    revenuePerMin: round2(revenuePerMin),
    satisfactionBonus: round1(satisfactionBonus),
    infraLevel: infrastructureLevel(state),
    infraMaxLevel: INFRASTRUCTURE_MAX_LEVEL,
    infraQuality,
    vehicleSpeedFactor: 1 + PARKING_CONFIG.vehicleSpeedPerFlowLevel * flowLevel,
    tracks: Object.fromEntries(
      PARKING_TRACK_IDS.map((id) => [id, parkingTrackLevel(state, id)]),
    ),
    areas: unlockedParkingAreas(state).map((area) => ({
      id: area.id,
      name: area.name,
      group: area.group,
      sectorId: area.sectorId,
      capacity: area.slots.filter(
        (slot) => slot.level <= parkingTrackLevel(state, 'vagas'),
      ).length,
      focus: area.focus,
    })),
    lockedAreas: PARKING_AREAS
      .filter((area) => !unlockedParkingAreas(state).includes(area))
      .map((area) => ({
        id: area.id, name: area.name, sectorId: area.sectorId,
        capacity: area.slots.filter((slot) => slot.level === 0).length,
      })),
  };
}

/** Estado de cada trilha para a interface (custo, benefício, bloqueio). */
export function parkingTrackStates(state) {
  const money = spendableMoney(state);
  return PARKING_TRACKS.map((track) => {
    const level = parkingTrackLevel(state, track.id);
    const maxLevel = track.costs.length;
    const nextCost = level < maxLevel ? track.costs[level] : null;
    const blockedBy = track.id === 'vagas' && nextCost !== null
      ? decorationsBlockingExpansion(state)
      : [];
    return {
      id: track.id,
      label: track.label,
      description: track.description,
      level,
      maxLevel,
      nextCost,
      canAfford: nextCost !== null && money >= nextCost,
      blockedByDecorations: blockedBy,
      benefitText: level >= maxLevel
        ? 'trilha completa'
        : track.benefit(level + 1),
      capacityAfter: track.id === 'vagas' && nextCost !== null
        ? parkingCapacityAtLevel(state, level + 1)
        : null,
    };
  });
}

/**
 * Decorações do jogador sobre as vagas que a próxima expansão liberaria
 * (nas áreas já desbloqueadas). A compra é bloqueada até mover/vender —
 * nada é apagado sem o jogador mandar.
 */
export function decorationsBlockingExpansion(state) {
  const nextLevel = parkingTrackLevel(state, 'vagas') + 1;
  if (nextLevel > parkingTrackMaxLevel('vagas')) return [];
  const areaIds = new Set(unlockedParkingAreas(state).map((a) => a.id));
  const nextSlots = ALL_PARKING_SLOTS.filter(
    (slot) => areaIds.has(slot.areaId) && slot.level === nextLevel,
  );
  if (!nextSlots.length) return [];
  const blocking = [];
  for (const placed of placedDecorations(state)) {
    const def = decorationDefById(placed.typeId);
    if (!def) continue;
    const corners = footprintCorners(
      def, placed.x, placed.z, placed.rotation ?? 0,
    );
    const hit = nextSlots.some((slot) => footprintsOverlap(corners, [
      { x: slot.rect.x - slot.rect.w / 2, z: slot.rect.z - slot.rect.d / 2 },
      { x: slot.rect.x + slot.rect.w / 2, z: slot.rect.z - slot.rect.d / 2 },
      { x: slot.rect.x + slot.rect.w / 2, z: slot.rect.z + slot.rect.d / 2 },
      { x: slot.rect.x - slot.rect.w / 2, z: slot.rect.z + slot.rect.d / 2 },
    ]));
    if (hit) blocking.push({ id: placed.id, typeId: placed.typeId, name: def.name });
  }
  return blocking;
}

/**
 * Compra o próximo nível de uma trilha de infraestrutura. Sem saldo, no
 * nível máximo ou com decoração sobre a próxima fileira de vagas: recusa
 * sem cobrar. Gasto entra no livro-caixa (totalInfrastructure).
 */
export function buyParkingUpgrade(state, trackId) {
  const track = parkingTrackById(trackId);
  if (!track) return { ok: false, reason: 'trilha-invalida', message: 'Melhoria desconhecida.' };
  ensureParkingState(state);
  const level = parkingTrackLevel(state, trackId);
  if (level >= track.costs.length) {
    return { ok: false, reason: 'nivel-maximo', message: `${track.label} já está no nível máximo.` };
  }
  if (trackId === 'vagas') {
    const blocking = decorationsBlockingExpansion(state);
    if (blocking.length) {
      const names = [...new Set(blocking.map((b) => b.name))].join(', ');
      return {
        ok: false, reason: 'decoracao-no-caminho', blocking,
        message: `A próxima fileira de vagas passa sobre ${names}. Mova ou venda a decoração antes de expandir — nada foi cobrado.`,
      };
    }
  }
  const cost = track.costs[level];
  if (spendableMoney(state) < cost) {
    return {
      ok: false, reason: 'sem-saldo', cost,
      message: `Saldo insuficiente para ${track.label}: custa ${cost}.`,
    };
  }
  state.stats.money = round2(state.stats.money - cost);
  recordFinanceEvent(state, {
    category: 'infraestrutura', label: `Infraestrutura: ${track.label} nível ${level + 1}`,
    amount: -cost, investment: true,
  });
  state.parking.tracks[trackId] = level + 1;
  if (state.economy) {
    state.economy.totalInfrastructure = round2(
      (state.economy.totalInfrastructure ?? 0) + cost,
    );
  }
  return {
    ok: true, trackId, label: track.label, level: level + 1, cost,
    capacity: parkingCapacity(state),
    infraLevel: infrastructureLevel(state),
  };
}

/** Configura o preço do estacionamento (só faixas válidas). */
export function setParkingPrice(state, price) {
  if (!PARKING_PRICES.some((p) => p.value === price)) {
    return { ok: false, reason: 'preco-invalido', message: 'Preço de estacionamento inválido.' };
  }
  ensureParkingState(state);
  state.parking.price = price;
  return { ok: true, price, label: parkingPriceOption(price).label };
}

export { parkingAreaById };
