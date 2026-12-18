// ─────────────────────────────────────────────────────────────────────────────
// Shopping fechado, pavimentos e circulação vertical (Etapa 13) — lógica
// pura e testável.
//
// O térreo continua sendo o mapa inteiro já construído (praça + setores).
// Pavimentos superiores são lajes sobre a área comercial central, com
// lotes próprios (`floor` no lote/instância, preparado desde o Prompt 07),
// átrio e circulação vertical incluídos no desbloqueio. A arquitetura
// (cobertura/fachada) evolui sobre os estágios de expansão existentes e
// as melhorias arquitetônicas têm benefícios reais com teto, integrados a
// satisfação/popularidade/reputação sem contar duas vezes.
// ─────────────────────────────────────────────────────────────────────────────

import {
  ARCHITECTURE_CONFIG, ARCHITECTURE_TRACKS, FLOOR_LABELS, FLOOR_UNLOCKS,
  MAX_FLOOR, architectureTrackById, floorLabel, floorUnlockByFloor,
  upperLotsOfFloor,
} from '../data/floorsConfig.js';
import { conservationFactor } from './operations.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;

export function createArchitectureState() {
  return {
    floorsUnlocked: 0, // maior pavimento superior desbloqueado (0 = só térreo)
    upgrades: Object.fromEntries(ARCHITECTURE_TRACKS.map((track) => [track.id, 0])),
  };
}

export function sanitizeArchitectureState(raw) {
  const clean = createArchitectureState();
  if (!raw || typeof raw !== 'object') return clean;
  const floors = Math.round(Number(raw.floorsUnlocked));
  clean.floorsUnlocked = Number.isFinite(floors) ? clamp(floors, 0, MAX_FLOOR) : 0;
  if (raw.upgrades && typeof raw.upgrades === 'object') {
    for (const track of ARCHITECTURE_TRACKS) {
      const level = Math.round(Number(raw.upgrades[track.id]));
      clean.upgrades[track.id] = Number.isFinite(level)
        ? clamp(level, 0, track.maxLevel)
        : 0;
    }
  }
  return clean;
}

export function ensureArchitectureState(state) {
  state.architecture = sanitizeArchitectureState(state.architecture);
  return state.architecture;
}

export const unlockedFloor = (state) =>
  clamp(Math.round(Number(state?.architecture?.floorsUnlocked)) || 0, 0, MAX_FLOOR);

export const isFloorUnlocked = (state, floor) =>
  Number.isInteger(floor) && floor >= 0 && floor <= unlockedFloor(state);

export const architectureLevel = (state) => {
  const upgrades = state?.architecture?.upgrades ?? {};
  return ARCHITECTURE_TRACKS.reduce(
    (sum, track) => sum + clamp(Math.round(Number(upgrades[track.id])) || 0, 0, track.maxLevel),
    0,
  );
};

export const architectureMaxLevel = () =>
  ARCHITECTURE_TRACKS.reduce((sum, track) => sum + track.maxLevel, 0);

/** Benefícios agregados das melhorias arquitetônicas, com tetos. */
export function architectureEffects(state) {
  const upgrades = state?.architecture?.upgrades ?? {};
  const totals = { satisfaction: 0, popularity: 0, attractiveness: 0, circulation: 0 };
  for (const track of ARCHITECTURE_TRACKS) {
    const level = clamp(Math.round(Number(upgrades[track.id])) || 0, 0, track.maxLevel);
    for (const [key, value] of Object.entries(track.effects)) {
      totals[key] += value * level;
    }
  }
  // Andares desbloqueados também valorizam o empreendimento (estrutura
  // maior, átrio e circulação), dentro dos mesmos tetos.
  const floors = unlockedFloor(state);
  totals.satisfaction += floors * 0.7;
  totals.popularity += floors * 0.8;
  return {
    satisfactionBonus: round1(clamp(totals.satisfaction, 0, ARCHITECTURE_CONFIG.satisfactionCap)),
    popularityBonus: round1(clamp(totals.popularity, 0, ARCHITECTURE_CONFIG.popularityCap)),
    attractivenessBonus: clamp(totals.attractiveness, 0, ARCHITECTURE_CONFIG.attractivenessCap),
    circulationBonus: clamp(totals.circulation, 0, 1.5),
    level: architectureLevel(state),
    maxLevel: architectureMaxLevel(),
    floorsUnlocked: floors,
  };
}

/** Fator de atratividade comercial de um pavimento (projeção = resultado). */
export function floorAttractivenessFactor(state, floor = 0) {
  const base = ARCHITECTURE_CONFIG.floorAttractiveness[floor] ?? 0.65;
  if (floor <= 0) return 1;
  const effects = architectureEffects(state);
  const circulation = circulationReport(state);
  // Circulação insuficiente reduz a chegada às lojas superiores; folgada
  // e arquitetura cuidada aproximam o andar do térreo, sem passar dele.
  return clamp(
    base + effects.attractivenessBonus + (circulation.efficiency - 1) * 0.18,
    0.55,
    0.98,
  );
}

/**
 * Capacidade vs demanda da circulação vertical. Demanda estimada das lojas
 * superiores abertas e do fluxo total (quando informado); capacidade soma
 * escada rolante + elevador + escada convencional por pavimento, ampliada
 * pelas melhorias. Sem andar/loja superior, é neutra.
 */
export function circulationReport(state, trafficPerMin = null) {
  const floors = unlockedFloor(state);
  const upperStores = (state?.stores ?? []).filter((store) => (store.floor ?? 0) > 0);
  const effects = architectureEffects(state);
  const baseCapacity = floors * ARCHITECTURE_CONFIG.circulationPerFloor;
  // Conservação (Etapa 17): escada/elevador em manutenção atende menos.
  const escalatorFactor = conservationFactor(state, 'escadas-rolantes', 0.55);
  const elevatorFactor = conservationFactor(state, 'elevadores', 0.55);
  const verticalFactor = floors > 0
    ? (ARCHITECTURE_CONFIG.escalatorCapacity * escalatorFactor
      + ARCHITECTURE_CONFIG.elevatorCapacity * elevatorFactor
      + ARCHITECTURE_CONFIG.stairsCapacity) / ARCHITECTURE_CONFIG.circulationPerFloor
    : 1;
  const capacity = baseCapacity * (1 + effects.circulationBonus) * verticalFactor;
  let demand = upperStores.length * ARCHITECTURE_CONFIG.demandPerUpperStore;
  if (Number.isFinite(trafficPerMin) && upperStores.length) {
    const totalStores = Math.max(1, (state?.stores ?? []).length);
    const share = clamp(
      upperStores.length / totalStores,
      0,
      ARCHITECTURE_CONFIG.demandTrafficShareCap,
    );
    demand = Math.max(demand, trafficPerMin * share);
  }
  const adequacy = demand > 0 ? capacity / demand : Infinity;
  const efficiency = demand <= 0
    ? 1
    : clamp(0.78 + Math.min(adequacy, 1.6) * 0.16, 0.78, 1.04);
  const satisfactionBonus = demand <= 0
    ? (floors > 0 ? 0.6 : 0)
    : clamp((adequacy - 0.75) * 3.2, -3.5, 2.2);
  const status = demand <= 0
    ? (floors > 0 ? 'folgada' : 'sem-andares')
    : adequacy >= 1.25 ? 'folgada'
      : adequacy >= 0.9 ? 'adequada'
        : adequacy >= 0.65 ? 'apertada' : 'insuficiente';
  return {
    floorsUnlocked: floors,
    upperStores: upperStores.length,
    capacity: round1(capacity),
    baseCapacity,
    demand: round1(demand),
    adequacy: Number.isFinite(adequacy) ? round2(adequacy) : null,
    efficiency: round2(efficiency),
    satisfactionBonus: round1(satisfactionBonus),
    status,
    queueLevel: demand <= 0 ? 0 : clamp(1 - adequacy, 0, 1),
    escalatorCapacity: round1(floors * ARCHITECTURE_CONFIG.escalatorCapacity
      * (1 + (state?.architecture?.upgrades?.escadasRolantes ?? 0) * 0.22)
      * escalatorFactor),
    elevatorCapacity: round1(floors * ARCHITECTURE_CONFIG.elevatorCapacity
      * (1 + (state?.architecture?.upgrades?.elevadores ?? 0) * 0.18)
      * elevatorFactor),
    stairsCapacity: floors * ARCHITECTURE_CONFIG.stairsCapacity,
  };
}

/**
 * Estágio visual da arquitetura fechada (0–5), sobre expansão + andares:
 * aberta → ampliada → parcialmente coberta → fechada → moderna com
 * andares → sofisticada de grande porte.
 */
export function architectureStage(state) {
  const expansions = (state?.expansionsUnlocked ?? []).length;
  const floors = unlockedFloor(state);
  let index = 0;
  if (expansions >= 1) index = 1;
  if (expansions >= 2) index = 2;
  if (expansions >= 3) index = 3;
  if (floors >= 1) index = 4;
  if (floors >= 2 && expansions >= 5) index = 5;
  const stages = [
    { name: 'Praça comercial aberta', blurb: 'Lojas ao redor da praça, céu aberto e passeio livre.' },
    { name: 'Praça comercial ampliada', blurb: 'Pergolados e cobertura leve sobre os corredores centrais.' },
    { name: 'Centro comercial parcialmente coberto', blurb: 'Cobertura de vidro sobre o átrio e corredores principais.' },
    { name: 'Shopping fechado de pequeno porte', blurb: 'Fachada principal, vitrines, portas automáticas e paredes externas.' },
    { name: 'Shopping moderno com múltiplos andares', blurb: 'Pavimentos superiores, átrio e circulação vertical completa.' },
    { name: 'Shopping sofisticado de grande porte', blurb: 'Complexo vertical completo, cobertura elaborada e acabamento premium.' },
  ];
  return { index, ...stages[index], expansions, floorsUnlocked: floors };
}

function reputationOf(state) {
  const value = Number(state?.reputation?.score ?? state?.stats?.reputation);
  return Number.isFinite(value) && value > 5 ? clamp(value, 0, 100) : 0;
}

/** Estado/requisitos do próximo andar (ou de um andar específico). */
export function floorUnlockStatus(state, floor, mallLevel = state?.stats?.mallLevel ?? 1) {
  const def = floorUnlockByFloor(floor);
  const unlocked = isFloorUnlocked(state, floor);
  if (!def) {
    return {
      floor, label: floorLabel(floor), unlocked, def: null,
      status: unlocked ? 'desbloqueado' : 'indisponivel', missing: [],
    };
  }
  const expansions = (state?.expansionsUnlocked ?? []).length;
  const reputation = reputationOf(state);
  const missing = [];
  if (unlockedFloor(state) < floor - 1) missing.push(`desbloquear o ${floorLabel(floor - 1)} antes`);
  if (mallLevel < def.mallLevel) missing.push(`shopping nível ${def.mallLevel} (atual ${mallLevel})`);
  if (expansions < def.expansions) missing.push(`${def.expansions} setores desbloqueados (atual ${expansions})`);
  if (reputation < def.reputation) {
    missing.push(`reputação ${def.reputation} (atual ${Math.round(reputation)})`);
  }
  const money = spendableMoney(state);
  let status = 'disponivel';
  if (unlocked) status = 'desbloqueado';
  else if (missing.length) status = 'bloqueado';
  else if (money < def.cost) status = 'sem-saldo';
  return {
    floor,
    label: floorLabel(floor),
    def,
    unlocked,
    status,
    missing,
    missingMoney: Math.max(0, def.cost - money),
    lots: upperLotsOfFloor(floor),
    lotCount: upperLotsOfFloor(floor).length,
  };
}

export function validateFloorUnlock(state, floor, mallLevel = state?.stats?.mallLevel ?? 1) {
  const info = floorUnlockStatus(state, floor, mallLevel);
  if (!info.def) return { ok: false, reason: 'andar-invalido', message: 'Andar não encontrado.' };
  if (info.unlocked) {
    return { ok: false, reason: 'ja-desbloqueado', message: `${info.label} já faz parte do shopping.` };
  }
  if (info.missing.length) {
    return {
      ok: false, reason: 'requisitos',
      message: `${info.label} ainda não pode ser construído: falta ${info.missing.join(', ')}.`,
      ...info,
    };
  }
  if (spendableMoney(state) < info.def.cost) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente para o ${info.label}: faltam R$ ${Math.ceil(info.missingMoney).toLocaleString('pt-BR')}.`,
      ...info,
    };
  }
  return { ok: true, ...info };
}

/** Desbloqueia o próximo andar pagando a estrutura completa. */
export function buyFloor(state, floor, mallLevel = state?.stats?.mallLevel ?? 1) {
  ensureArchitectureState(state);
  const validation = validateFloorUnlock(state, floor, mallLevel);
  if (!validation.ok) return validation;
  const { def } = validation;
  state.stats.money = round2(Math.max(0, state.stats.money - def.cost));
  if (state.economy) {
    state.economy.totalArchitecture = round2((state.economy.totalArchitecture ?? 0) + def.cost);
  }
  recordFinanceEvent(state, {
    category: 'infraestrutura', label: `Abertura do ${floorLabel(floor)}`,
    amount: -def.cost, investment: true,
  });
  state.architecture.floorsUnlocked = floor;
  return { ok: true, floor, label: floorLabel(floor), cost: def.cost, xp: def.xp, def };
}

export function architectureTrackStates(state) {
  const upgrades = state?.architecture?.upgrades ?? {};
  const money = spendableMoney(state);
  return ARCHITECTURE_TRACKS.map((track) => {
    const level = clamp(Math.round(Number(upgrades[track.id])) || 0, 0, track.maxLevel);
    const nextCost = level < track.maxLevel ? track.costs[level] : null;
    return {
      track,
      id: track.id,
      label: track.label,
      description: track.description,
      level,
      maxLevel: track.maxLevel,
      nextCost,
      canAfford: nextCost !== null && money >= nextCost,
      complete: level >= track.maxLevel,
    };
  });
}

export function buyArchitectureUpgrade(state, trackId) {
  ensureArchitectureState(state);
  const track = architectureTrackById(trackId);
  if (!track) return { ok: false, reason: 'invalida', message: 'Melhoria arquitetônica não encontrada.' };
  const level = state.architecture.upgrades[track.id] ?? 0;
  if (level >= track.maxLevel) {
    return { ok: false, reason: 'maximo', message: `${track.label} já está no nível máximo.` };
  }
  const cost = track.costs[level];
  if (spendableMoney(state) < cost) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente para ${track.label}: faltam R$ ${Math.ceil(cost - spendableMoney(state)).toLocaleString('pt-BR')}.`,
    };
  }
  state.stats.money = round2(Math.max(0, state.stats.money - cost));
  if (state.economy) {
    state.economy.totalArchitecture = round2((state.economy.totalArchitecture ?? 0) + cost);
  }
  recordFinanceEvent(state, {
    category: 'infraestrutura', label: `Arquitetura: ${track.label} nível ${level + 1}`,
    amount: -cost, investment: true,
  });
  state.architecture.upgrades[track.id] = level + 1;
  return {
    ok: true, track, level: level + 1, cost,
    xp: 25 + level * 20,
    effects: architectureEffects(state),
  };
}

/** Relatório completo para painel/seletor de pavimentos. */
export function architectureReport(state, mallLevel = state?.stats?.mallLevel ?? 1, trafficPerMin = null) {
  ensureArchitectureState(state);
  const floors = [0, 1, 2, 3].map((floor) => {
    const stores = (state.stores ?? []).filter((store) => (store.floor ?? 0) === floor);
    const lots = floor === 0 ? [] : upperLotsOfFloor(floor);
    return {
      floor,
      label: FLOOR_LABELS[floor],
      unlocked: isFloorUnlocked(state, floor),
      stores: stores.length,
      lotCount: floor === 0 ? 20 : lots.length,
      freeLots: floor === 0
        ? null
        : lots.filter((lot) => !(state.stores ?? []).some((s) => s.lotId === lot.id)).length,
      attractivenessFactor: round2(floorAttractivenessFactor(state, floor)),
      unlock: floor === 0 ? null : floorUnlockStatus(state, floor, mallLevel),
    };
  });
  return {
    stage: architectureStage(state),
    floors,
    floorsUnlocked: unlockedFloor(state),
    nextFloor: unlockedFloor(state) < MAX_FLOOR
      ? floorUnlockStatus(state, unlockedFloor(state) + 1, mallLevel)
      : null,
    effects: architectureEffects(state),
    circulation: circulationReport(state, trafficPerMin),
    tracks: architectureTrackStates(state),
    level: architectureLevel(state),
    maxLevel: architectureMaxLevel(),
    money: state.stats?.money ?? 0,
  };
}

export { FLOOR_LABELS, FLOOR_UNLOCKS, floorLabel };
