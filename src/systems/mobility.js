// ─────────────────────────────────────────────────────────────────────────────
// Mobilidade urbana e transporte de visitantes (Etapa 23) — lógica pura.
//
// UM fluxo de clientes/min (customerFlowReport da Etapa 21) repartido por
// meio de transporte. Este módulo não conhece Three.js/DOM nem a economia:
// recebe a demanda (clientes/min antes de acesso/estacionamento) e devolve
// repartição modal, bônus de acesso, penalidade de congestionamento,
// receita/custo por minuto e o relatório do painel. A economia aplica os
// fatores uma única vez — nenhum visitante é contado duas vezes e o
// estacionamento passa a receber só a demanda de quem vem de carro/moto.
//
// Sem infraestrutura construída: repartição de base, bônus zero e (em
// shopping pequeno) congestionamento zero — o jogo anterior não muda.
// ─────────────────────────────────────────────────────────────────────────────

import {
  BUS_LINES, BUS_SIZES, BUS_STOPS, MOBILITY_CONFIG, MOBILITY_MODES,
  MOBILITY_TRACKS, busLineById, busSizeById, busStopById, mobilityTrackById,
} from '../data/mobilityConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;
const finite = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

export function createMobilityState() {
  return {
    stops: {}, // stopId -> nível (1 = construído, 2–3 = melhorado)
    lines: {}, // lineId -> { buses, sizeId, passengers }
    tracks: Object.fromEntries(MOBILITY_TRACKS.map((t) => [t.id, 0])),
    stats: {
      busPassengers: 0, taxiPassengers: 0, bikeVisitors: 0,
      motoVisitors: 0, walkVisitors: 0, carVisitors: 0,
      investments: 0, purchases: 0,
    },
  };
}

export function ensureMobilityState(state) {
  if (!state.mobility || typeof state.mobility !== 'object') {
    state.mobility = createMobilityState();
  }
  const m = state.mobility;
  if (!m.stops || typeof m.stops !== 'object') m.stops = {};
  if (!m.lines || typeof m.lines !== 'object') m.lines = {};
  if (!m.tracks || typeof m.tracks !== 'object') m.tracks = {};
  for (const track of MOBILITY_TRACKS) {
    m.tracks[track.id] = clamp(Math.round(finite(m.tracks[track.id])), 0, track.costs.length);
  }
  if (!m.stats || typeof m.stats !== 'object') m.stats = createMobilityState().stats;
  return m;
}

/** Saneia o bloco de mobilidade do save (v22). Save anterior nasce zerado. */
export function sanitizeMobilityState(state, raw) {
  const mobility = createMobilityState();
  if (raw && typeof raw === 'object') {
    for (const stop of BUS_STOPS) {
      const level = Math.round(finite(raw.stops?.[stop.id]));
      if (level > 0) mobility.stops[stop.id] = clamp(level, 1, 1 + stop.upgradeCosts.length);
    }
    for (const line of BUS_LINES) {
      const entry = raw.lines?.[line.id];
      if (!entry || typeof entry !== 'object') continue;
      // Linha sem os pontos do trajeto não opera (save adulterado).
      if (!line.stops.every((stopId) => mobility.stops[stopId] > 0)) continue;
      mobility.lines[line.id] = {
        buses: clamp(Math.round(finite(entry.buses, 1)), 1, MOBILITY_CONFIG.maxBusesPerLine),
        sizeId: busSizeById(entry.sizeId).id,
        passengers: clamp(finite(entry.passengers), 0, 1e12),
      };
    }
    for (const track of MOBILITY_TRACKS) {
      mobility.tracks[track.id] = clamp(
        Math.round(finite(raw.tracks?.[track.id])), 0, track.costs.length,
      );
    }
    for (const key of Object.keys(mobility.stats)) {
      mobility.stats[key] = clamp(finite(raw.stats?.[key]), 0, 1e12);
    }
  }
  state.mobility = mobility;
  return mobility;
}

export const mobilityTrackLevel = (state, trackId) => {
  const track = mobilityTrackById(trackId);
  if (!track) return 0;
  return clamp(Math.round(finite(state?.mobility?.tracks?.[trackId])), 0, track.costs.length);
};

export const busStopLevel = (state, stopId) =>
  clamp(Math.round(finite(state?.mobility?.stops?.[stopId])), 0, 3);

export function requirementStatus(state, requirement = {}) {
  const stores = (state?.stores ?? []).length;
  const mallLevel = Math.max(1, Math.round(finite(state?.stats?.mallLevel, 1)));
  const sectors = (state?.expansionsUnlocked ?? []).length;
  const missing = [];
  if (requirement.stores && stores < requirement.stores) {
    missing.push(`${requirement.stores} loja(s) aberta(s) (hoje ${stores})`);
  }
  if (requirement.mallLevel && mallLevel < requirement.mallLevel) {
    missing.push(`shopping nível ${requirement.mallLevel} (hoje ${mallLevel})`);
  }
  if (requirement.sectors && sectors < requirement.sectors) {
    missing.push(`${requirement.sectors} setor(es) desbloqueado(s) (hoje ${sectors})`);
  }
  if (requirement.sector && !(state?.expansionsUnlocked ?? []).includes(requirement.sector)) {
    missing.push('setor correspondente desbloqueado');
  }
  return { ok: missing.length === 0, missing };
}

const requirementText = (requirement = {}) => {
  const parts = [];
  if (requirement.stores) parts.push(`${requirement.stores} loja(s)`);
  if (requirement.mallLevel) parts.push(`nível ${requirement.mallLevel}`);
  if (requirement.sectors) parts.push(`${requirement.sectors} setor(es)`);
  if (requirement.sector) parts.push('setor desbloqueado');
  return parts.join(' · ') || 'disponível';
};

/** Horário de pico do relógio de jogo (ciclo determinístico de 4h). */
export function peakInfo(now = Date.now()) {
  const cycle = MOBILITY_CONFIG.peakCycleMinutes;
  const minute = ((Math.floor(now / 60000) % cycle) + cycle) % cycle;
  const inPeak = MOBILITY_CONFIG.peakWindows.some(([a, b]) => minute >= a && minute < b);
  const nextPeakIn = inPeak ? 0 : Math.min(
    ...MOBILITY_CONFIG.peakWindows.map(([a]) => (a - minute + cycle) % cycle),
  );
  return {
    minuteOfCycle: minute,
    isPeak: inPeak,
    label: inPeak ? 'Horário de pico' : 'Fora de pico',
    nextPeakInMinutes: nextPeakIn,
    congestionFactor: inPeak
      ? MOBILITY_CONFIG.peakCongestionFactor
      : MOBILITY_CONFIG.offPeakCongestionFactor,
  };
}

function lineState(state, line) {
  const entry = state?.mobility?.lines?.[line.id];
  const stopsBuilt = line.stops.filter((id) => busStopLevel(state, id) > 0);
  const missingStops = line.stops.filter((id) => busStopLevel(state, id) === 0);
  const active = Boolean(entry) && missingStops.length === 0;
  const size = busSizeById(entry?.sizeId);
  const buses = active ? clamp(Math.round(finite(entry.buses, 1)), 1, MOBILITY_CONFIG.maxBusesPerLine) : 0;
  const capacityPerMin = active ? (buses * size.capacity) / line.routeMinutes : 0;
  return {
    def: line, entry: entry ?? null, active, buses, size,
    stopsBuilt: stopsBuilt.length, missingStops,
    capacityPerMin,
    passengersTotal: clamp(finite(entry?.passengers), 0, 1e12),
  };
}

/** Capacidade viária atual (unidades de veículo/min). */
export function roadCapacity(state) {
  const sectors = (state?.expansionsUnlocked ?? []).length;
  return MOBILITY_CONFIG.roadBaseCapacity
    + sectors * MOBILITY_CONFIG.roadCapacityPerSector
    + mobilityTrackLevel(state, 'vias') * 4
    + mobilityTrackLevel(state, 'nova-entrada') * 5
    + mobilityTrackLevel(state, 'rotatoria') * 6
    + mobilityTrackLevel(state, 'sinalizacao') * 2.5
    + mobilityTrackLevel(state, 'faixa-onibus') * 2;
}

/**
 * Relatório completo de mobilidade para uma demanda de clientes/min.
 * Repartição modal com tetos de capacidade por meio (excesso migra para
 * os meios com folga), bônus de acesso, congestionamento, receita/custo.
 */
export function mobilityReport(state, demandPerMin = 0, now = Date.now()) {
  const demand = Math.max(0, finite(demandPerMin));
  const stopsBuilt = BUS_STOPS.filter((s) => busStopLevel(state, s.id) > 0);
  const stopCapacity = stopsBuilt.reduce(
    (sum, s) => sum + s.capacity * (1 + 0.5 * (busStopLevel(state, s.id) - 1)), 0,
  );
  const lines = BUS_LINES.map((line) => lineState(state, line));
  const activeLines = lines.filter((l) => l.active);
  const busCapacityPerMin = activeLines.reduce((sum, l) => sum + l.capacityPerMin, 0);
  const busesCirculating = activeLines.reduce((sum, l) => sum + l.buses, 0);
  const taxiLevel = mobilityTrackLevel(state, 'taxi');
  const appLevel = mobilityTrackLevel(state, 'aplicativo');
  const bikeLevel = mobilityTrackLevel(state, 'bicicletario');
  const motoLevel = mobilityTrackLevel(state, 'motos');
  const walkLevel = mobilityTrackLevel(state, 'calcadas');
  const busLaneLevel = mobilityTrackLevel(state, 'faixa-onibus');
  const reputation = clamp(finite(state?.stats?.reputation), 0, 100);
  const parkingPrice = finite(state?.parking?.price, 5);

  // Pesos desejados por meio: infraestrutura e contexto deslocam a escolha.
  const w = { ...MOBILITY_CONFIG.baseWeights };
  if (busCapacityPerMin > 0) {
    w.onibus = clamp(
      10 + stopsBuilt.length * 2 + activeLines.length * 3
        + reputation / 12 + busLaneLevel * 2.5,
      0, 34,
    );
    w.carro -= w.onibus * 0.62;
    w.ape -= Math.min(4, w.onibus * 0.12);
  }
  w.taxi += taxiLevel * 2 + appLevel * 3;
  w.bicicleta += bikeLevel * 2.5;
  w.moto += motoLevel * 1.5;
  w.ape += walkLevel * 2.5;
  w.carro -= (taxiLevel * 1.1 + appLevel * 1.6 + bikeLevel * 1.2 + walkLevel * 1.2);
  if (parkingPrice >= 15) { w.carro -= 6; w.onibus += busCapacityPerMin > 0 ? 3 : 0; w.taxi += 2; w.ape += 1; }
  if (parkingPrice === 0) w.carro += 4;
  for (const key of Object.keys(w)) w[key] = Math.max(0.5, w[key]);
  if (busCapacityPerMin <= 0) w.onibus = 0;

  // Tetos de capacidade por meio (passageiros/min que o sistema atende).
  const caps = {
    carro: Infinity,
    onibus: busCapacityPerMin,
    taxi: 4 + taxiLevel * 3 + appLevel * 4,
    moto: 3 + motoLevel * 3,
    bicicleta: 1.5 + bikeLevel * 2.5,
    ape: 9 + walkLevel * 6 + (state?.expansionsUnlocked ?? []).length * 2,
  };

  // Bônus de acesso: quem não tem carro passa a conseguir chegar.
  const busQuality = busCapacityPerMin > 0
    ? clamp(Math.min(1, busCapacityPerMin / 6) * 0.65
      + (stopsBuilt.length / BUS_STOPS.length) * 0.35, 0, 1)
    : 0;
  const accessParts = {
    bus: MOBILITY_CONFIG.accessBonus.bus * busQuality,
    taxi: MOBILITY_CONFIG.accessBonus.taxi
      * clamp((taxiLevel + appLevel * 1.2) / 3.5, 0, 1),
    alternative: MOBILITY_CONFIG.accessBonus.alternative
      * clamp((bikeLevel + motoLevel + walkLevel) / 6, 0, 1),
    roads: MOBILITY_CONFIG.accessBonus.roads * clamp(
      (mobilityTrackLevel(state, 'vias') + mobilityTrackLevel(state, 'nova-entrada')
        + mobilityTrackLevel(state, 'rotatoria')) / 4, 0, 1,
    ),
  };
  const accessBonus = clamp(
    Object.values(accessParts).reduce((sum, v) => sum + v, 0),
    0, MOBILITY_CONFIG.accessBonusCap,
  );

  // Aloca a demanda estimada (com bônus de acesso) respeitando os tetos;
  // o excesso migra proporcionalmente para os meios com folga.
  const estimatedTotal = demand * (1 + accessBonus);
  const allocated = Object.fromEntries(MOBILITY_MODES.map((m) => [m.id, 0]));
  let remaining = estimatedTotal;
  let open = MOBILITY_MODES.map((m) => m.id).filter((id) => w[id] > 0);
  for (let guard = 0; guard < 8 && remaining > 0.0001 && open.length; guard += 1) {
    const weightSum = open.reduce((sum, id) => sum + w[id], 0) || 1;
    const nextOpen = [];
    let used = 0;
    for (const id of open) {
      const want = remaining * (w[id] / weightSum);
      const room = Math.max(0, caps[id] - allocated[id]);
      const give = Math.min(want, room);
      allocated[id] += give;
      used += give;
      if (room > give + 0.0001) nextOpen.push(id);
    }
    remaining -= used;
    if (used <= 0.0001) break;
    open = nextOpen;
  }
  if (remaining > 0.0001) allocated.carro += remaining; // carro é a válvula

  // Congestionamento: unidades de veículo contra capacidade das vias.
  const peak = peakInfo(now);
  const vehicleUnits = allocated.carro / 2.4
    + allocated.moto / 1.15
    + allocated.taxi / 1.8
    + busesCirculating * 1.6
    + (state?.stores ?? []).length * 0.04; // entregas/abastecimento
  const capacity = roadCapacity(state);
  const load = capacity > 0 ? vehicleUnits / capacity : 0;
  const congestionPenalty = clamp(
    Math.max(0, load - MOBILITY_CONFIG.congestionStartLoad)
      * MOBILITY_CONFIG.congestionSlope * peak.congestionFactor,
    0, MOBILITY_CONFIG.congestionPenaltyCap,
  );
  const congestionStatus = load < 0.65 ? 'livre'
    : load < 0.9 ? 'moderado' : load < 1.2 ? 'congestionado' : 'muito congestionado';

  // Receita complementar e custo operacional por minuto (uma vez só).
  const busRevenue = allocated.onibus * MOBILITY_CONFIG.busFarePerPassenger;
  const busCost = activeLines.reduce(
    (sum, l) => sum + l.buses
      * MOBILITY_CONFIG.busOperatingPerBusPerMin[l.size.id]
      + MOBILITY_CONFIG.lineOperatingPerMin, 0,
  );
  const taxiRevenue = allocated.taxi * (
    (taxiLevel > 0 ? MOBILITY_CONFIG.taxiConcessionPerPassenger : 0)
    + (appLevel > 0 ? MOBILITY_CONFIG.appCommissionPerPassenger * (0.4 + appLevel * 0.3) : 0)
  );
  const alternativeRevenue = allocated.bicicleta
    * (bikeLevel > 0 ? MOBILITY_CONFIG.bikeFeePerVisitor : 0)
    + allocated.moto * (motoLevel > 0 ? MOBILITY_CONFIG.motoFeePerVisitor : 0);
  const maintenance = stopsBuilt.reduce(
    (sum, s) => sum + busStopLevel(state, s.id)
      * MOBILITY_CONFIG.stopMaintenancePerLevelPerMin, 0,
  ) + (taxiLevel > 0 ? MOBILITY_CONFIG.taxiAreaMaintenancePerMin : 0)
    + MOBILITY_TRACKS.filter((t) => t.group === 'vias')
      .reduce((sum, t) => sum + mobilityTrackLevel(state, t.id)
        * MOBILITY_CONFIG.roadMaintenancePerLevelPerMin, 0);
  const revenuePerMin = busRevenue + taxiRevenue + alternativeRevenue;
  const costPerMin = busCost + maintenance;

  const builtScore = clamp(
    busQuality * 0.45
      + clamp((taxiLevel + appLevel) / 4, 0, 1) * 0.2
      + clamp((bikeLevel + motoLevel + walkLevel) / 6, 0, 1) * 0.2
      + clamp((capacity - MOBILITY_CONFIG.roadBaseCapacity) / 18, 0, 1) * 0.15,
    0, 1,
  );
  const satisfactionBonus = clamp(
    builtScore * MOBILITY_CONFIG.satisfactionCap - congestionPenalty * 28,
    -2, MOBILITY_CONFIG.satisfactionCap,
  );
  const efficiency = demand > 0
    ? clamp(Math.round(45 + builtScore * 45 - congestionPenalty * 220), 5, 100)
    : Math.round(45 + builtScore * 45);

  const modes = MOBILITY_MODES.map((mode) => ({
    ...mode,
    perMin: round2(allocated[mode.id]),
    share: estimatedTotal > 0 ? allocated[mode.id] / estimatedTotal : 0,
    sharePercent: estimatedTotal > 0
      ? round1((allocated[mode.id] / estimatedTotal) * 100) : 0,
    capacityPerMin: Number.isFinite(caps[mode.id]) ? round2(caps[mode.id]) : null,
  }));
  const waitingAtStops = clamp(allocated.onibus * 0.9, 0, Math.max(0, stopCapacity));

  return {
    demandPerMin: round2(demand),
    estimatedTotalPerMin: round2(estimatedTotal),
    modes,
    modePerMin: Object.fromEntries(modes.map((m) => [m.id, m.perMin])),
    carShare: estimatedTotal > 0 ? allocated.carro / estimatedTotal : 0.62,
    // Demanda que realmente pede vaga: carro + moto (moto usa bolsão quando
    // existe). Relativo à base, para o estacionamento não mudar sem mobilidade.
    parkingDemandFactor: estimatedTotal > 0
      ? clamp(
        ((allocated.carro + allocated.moto * (motoLevel > 0 ? 0.25 : 0.6))
          / estimatedTotal) / 0.668,
        0.15, 1.25,
      )
      : 1,
    accessBonus,
    accessBonusPercent: round1(accessBonus * 100),
    accessParts,
    congestionPenalty,
    congestionPenaltyPercent: round1(congestionPenalty * 100),
    congestion: {
      load: round2(load), loadPercent: round1(load * 100),
      vehicleUnits: round1(vehicleUnits), roadCapacity: round1(capacity),
      status: congestionStatus, peak,
    },
    revenuePerMin: round2(revenuePerMin),
    costPerMin: round2(costPerMin),
    netPerMin: round2(revenuePerMin - costPerMin),
    busRevenuePerMin: round2(busRevenue),
    busCostPerMin: round2(busCost),
    taxiRevenuePerMin: round2(taxiRevenue),
    satisfactionBonus: round1(satisfactionBonus),
    efficiency,
    builtScore: round2(builtScore),
    stopsBuilt: stopsBuilt.length,
    stopCapacity: round1(stopCapacity),
    waitingAtStops: round1(waitingAtStops),
    busesCirculating,
    busCapacityPerMin: round2(busCapacityPerMin),
    activeLines: activeLines.length,
    stats: { ...(state?.mobility?.stats ?? createMobilityState().stats) },
    stops: BUS_STOPS.map((stop) => {
      const level = busStopLevel(state, stop.id);
      const req = requirementStatus(state, stop.requirement);
      return {
        def: stop, level, built: level > 0,
        capacity: level > 0 ? round1(stop.capacity * (1 + 0.5 * (level - 1))) : stop.capacity,
        waiting: level > 0 && stopsBuilt.length
          ? round1(waitingAtStops / stopsBuilt.length) : 0,
        nextCost: level === 0 ? stop.cost
          : level <= stop.upgradeCosts.length ? stop.upgradeCosts[level - 1] : null,
        requirementOk: req.ok, requirementMissing: req.missing,
        requirementText: requirementText(stop.requirement),
      };
    }),
    lines: lines.map((l) => {
      const req = requirementStatus(state, l.def.requirement);
      const shareOfBus = busCapacityPerMin > 0
        ? l.capacityPerMin / busCapacityPerMin : 0;
      const passengersPerMin = allocated.onibus * shareOfBus;
      const loadFactor = l.capacityPerMin > 0
        ? clamp(passengersPerMin / l.capacityPerMin, 0, 1) : 0;
      const nextSize = BUS_SIZES[BUS_SIZES.findIndex((s) => s.id === l.size.id) + 1] ?? null;
      return {
        def: l.def, active: l.active, buses: l.buses, size: l.size,
        capacityPerMin: round2(l.capacityPerMin),
        passengersPerMin: round2(passengersPerMin),
        passengersTotal: Math.round(l.passengersTotal),
        popularity: l.active
          ? clamp(Math.round(38 + loadFactor * 42 + stopsBuilt.length * 2
            + busLaneLevel * 4), 0, 100)
          : 0,
        loadPercent: round1(loadFactor * 100),
        costPerMin: l.active ? round2(l.buses
          * MOBILITY_CONFIG.busOperatingPerBusPerMin[l.size.id]
          + MOBILITY_CONFIG.lineOperatingPerMin) : 0,
        revenuePerMin: round2(passengersPerMin * MOBILITY_CONFIG.busFarePerPassenger),
        missingStops: l.missingStops.map((id) => busStopById(id)?.name ?? id),
        requirementOk: req.ok, requirementMissing: req.missing,
        requirementText: requirementText(l.def.requirement),
        addBusCost: l.active && l.buses < MOBILITY_CONFIG.maxBusesPerLine
          ? l.size.busCost : null,
        nextSize: nextSize ? {
          ...nextSize,
          cost: Math.round((nextSize.busCost - l.size.busCost) * Math.max(1, l.buses) * 0.9),
        } : null,
      };
    }),
    tracks: MOBILITY_TRACKS.map((track) => {
      const level = mobilityTrackLevel(state, track.id);
      const req = requirementStatus(state, track.requirement);
      return {
        def: track, level, maxLevel: track.costs.length,
        nextCost: level < track.costs.length ? track.costs[level] : null,
        requirementOk: req.ok, requirementMissing: req.missing,
        requirementText: requirementText(track.requirement),
      };
    }),
  };
}

/** Acumula passageiros/visitantes por meio pelo tempo operado (uma vez). */
export function processMobility(state, report, minutes) {
  if (!report || !(minutes > 0)) return;
  const mobility = ensureMobilityState(state);
  const per = report.modePerMin ?? {};
  mobility.stats.busPassengers = round2(clamp(
    mobility.stats.busPassengers + (per.onibus ?? 0) * minutes, 0, 1e12));
  mobility.stats.taxiPassengers = round2(clamp(
    mobility.stats.taxiPassengers + (per.taxi ?? 0) * minutes, 0, 1e12));
  mobility.stats.bikeVisitors = round2(clamp(
    mobility.stats.bikeVisitors + (per.bicicleta ?? 0) * minutes, 0, 1e12));
  mobility.stats.motoVisitors = round2(clamp(
    mobility.stats.motoVisitors + (per.moto ?? 0) * minutes, 0, 1e12));
  mobility.stats.walkVisitors = round2(clamp(
    mobility.stats.walkVisitors + (per.ape ?? 0) * minutes, 0, 1e12));
  mobility.stats.carVisitors = round2(clamp(
    mobility.stats.carVisitors + (per.carro ?? 0) * minutes, 0, 1e12));
  for (const line of report.lines ?? []) {
    if (!line.active || !mobility.lines[line.def.id]) continue;
    mobility.lines[line.def.id].passengers = round2(clamp(
      finite(mobility.lines[line.def.id].passengers)
        + line.passengersPerMin * minutes, 0, 1e12));
  }
}

function charge(state, cost, label) {
  if (spendableMoney(state) < cost) {
    return { ok: false, reason: 'sem-saldo', cost, message: `Saldo insuficiente: custa ${cost}.` };
  }
  state.stats.money = round2(state.stats.money - cost);
  recordFinanceEvent(state, {
    category: 'mobilidade', label, amount: -cost, investment: true,
  });
  const mobility = ensureMobilityState(state);
  mobility.stats.investments = round2(mobility.stats.investments + cost);
  mobility.stats.purchases += 1;
  if (state.economy) {
    state.economy.totalMobilityInvestment = round2(
      (state.economy.totalMobilityInvestment ?? 0) + cost,
    );
  }
  return { ok: true, cost };
}

/**
 * Compras de mobilidade: ponto, melhoria de ponto, linha, ônibus extra,
 * porte maior e trilhas (táxi/app/alternativos/vias). Recusa sem cobrar
 * quando falta requisito, ponto do trajeto ou saldo.
 */
export function buyMobility(state, action, id) {
  const mobility = ensureMobilityState(state);
  if (action === 'stop' || action === 'stop-upgrade') {
    const stop = busStopById(id);
    if (!stop) return { ok: false, reason: 'invalido', message: 'Ponto desconhecido.' };
    const level = busStopLevel(state, id);
    if (action === 'stop' && level > 0) {
      return { ok: false, reason: 'ja-construido', message: `${stop.name} já existe.` };
    }
    if (action === 'stop-upgrade' && level === 0) {
      return { ok: false, reason: 'nao-construido', message: 'Construa o ponto antes de melhorar.' };
    }
    if (level > stop.upgradeCosts.length) {
      return { ok: false, reason: 'nivel-maximo', message: `${stop.name} já está no nível máximo.` };
    }
    const req = requirementStatus(state, stop.requirement);
    if (!req.ok) {
      return { ok: false, reason: 'requisito', message: `Requer ${req.missing.join(' e ')}.` };
    }
    const cost = level === 0 ? stop.cost : stop.upgradeCosts[level - 1];
    const paid = charge(state, cost,
      level === 0 ? `Mobilidade: ${stop.name}` : `Mobilidade: melhoria ${stop.name}`);
    if (!paid.ok) return paid;
    mobility.stops[id] = level + 1;
    return {
      ok: true, action, id, label: stop.name, level: level + 1, cost,
      message: level === 0
        ? `${stop.name} construído! Abrigo, banco e placa na calçada.`
        : `${stop.name} melhorado para o nível ${level + 1}: mais capacidade e conforto.`,
    };
  }
  if (action === 'line') {
    const line = busLineById(id);
    if (!line) return { ok: false, reason: 'invalido', message: 'Linha desconhecida.' };
    if (mobility.lines[id]) {
      return { ok: false, reason: 'ja-ativa', message: `${line.name} já está operando.` };
    }
    const missing = line.stops.filter((stopId) => busStopLevel(state, stopId) === 0);
    if (missing.length) {
      return {
        ok: false, reason: 'sem-ponto',
        message: `Construa antes: ${missing.map((s) => busStopById(s)?.name ?? s).join(', ')}.`,
      };
    }
    const req = requirementStatus(state, line.requirement);
    if (!req.ok) {
      return { ok: false, reason: 'requisito', message: `Requer ${req.missing.join(' e ')}.` };
    }
    const paid = charge(state, line.cost, `Mobilidade: linha ${line.name}`);
    if (!paid.ok) return paid;
    mobility.lines[id] = { buses: 1, sizeId: 'micro', passengers: 0 };
    return {
      ok: true, action, id, label: line.name, cost: line.cost,
      message: `${line.name} inaugurada com 1 micro-ônibus circulando e parando nos pontos!`,
    };
  }
  if (action === 'add-bus' || action === 'bus-size') {
    const line = busLineById(id);
    const entry = mobility.lines[id];
    if (!line || !entry) {
      return { ok: false, reason: 'sem-linha', message: 'Ative a linha antes.' };
    }
    if (action === 'add-bus') {
      if (entry.buses >= MOBILITY_CONFIG.maxBusesPerLine) {
        return { ok: false, reason: 'nivel-maximo', message: `${line.name} já tem o máximo de ônibus.` };
      }
      const size = busSizeById(entry.sizeId);
      const paid = charge(state, size.busCost, `Mobilidade: ônibus extra ${line.name}`);
      if (!paid.ok) return paid;
      entry.buses += 1;
      return {
        ok: true, action, id, label: line.name, cost: size.busCost,
        message: `${line.name} agora tem ${entry.buses} ônibus: espera menor nos pontos.`,
      };
    }
    const index = BUS_SIZES.findIndex((s) => s.id === entry.sizeId);
    const next = BUS_SIZES[index + 1];
    if (!next) {
      return { ok: false, reason: 'nivel-maximo', message: `${line.name} já usa ônibus articulados.` };
    }
    const cost = Math.round((next.busCost - BUS_SIZES[index].busCost) * entry.buses * 0.9);
    const paid = charge(state, cost, `Mobilidade: frota maior ${line.name}`);
    if (!paid.ok) return paid;
    entry.sizeId = next.id;
    return {
      ok: true, action, id, label: line.name, cost,
      message: `${line.name} trocou a frota para ${next.label.toLowerCase()} (${next.capacity} lugares).`,
    };
  }
  if (action === 'track') {
    const track = mobilityTrackById(id);
    if (!track) return { ok: false, reason: 'invalido', message: 'Melhoria desconhecida.' };
    const level = mobilityTrackLevel(state, id);
    if (level >= track.costs.length) {
      return { ok: false, reason: 'nivel-maximo', message: `${track.label} já está no nível máximo.` };
    }
    const req = requirementStatus(state, track.requirement);
    if (!req.ok) {
      return { ok: false, reason: 'requisito', message: `Requer ${req.missing.join(' e ')}.` };
    }
    const cost = track.costs[level];
    const paid = charge(state, cost, `Mobilidade: ${track.label} nível ${level + 1}`);
    if (!paid.ok) return paid;
    mobility.tracks[id] = level + 1;
    return {
      ok: true, action, id, label: track.label, level: level + 1, cost,
      message: `${track.label} nível ${level + 1} pronta no entorno do shopping!`,
    };
  }
  return { ok: false, reason: 'invalido', message: 'Ação de mobilidade desconhecida.' };
}
