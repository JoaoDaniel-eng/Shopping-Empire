// ─────────────────────────────────────────────────────────────────────────────
// Sistema de ganhos offline (Prompt 10) — lógica pura e testável.
//
// O shopping continua faturando com o jogador ausente, calculado do retrato
// econômico REAL do momento do retorno (computeEconomy: vendas + aluguel −
// salários/manutenção/operacionais, com níveis de loja, equipe, gerentes,
// produtividade, popularidade e bônus de setor já embutidos), multiplicado
// pelo tempo contabilizado (limitado pelo teto de acumulação) e pela
// eficiência offline — sempre menor que administrar presente, nunca acima
// do lucro líquido online do mesmo período, nunca negativo.
//
// Eficiência por loja: base 50% + bônus da trilha de eficiência comprada +
// contribuição da equipe (equipe na base +5, automatizada +10, gerente +5
// e +1/nível; sem funcionário −20), com piso 25% e teto absoluto 85%. A
// eficiência do shopping é a média ponderada pelo lucro de cada loja.
//
// Anti-duplicação: a recompensa de uma ausência relevante vira UMA
// recompensa pendente gravada no save antes de o painel aparecer. Fechar
// sem coletar mantém exatamente a mesma recompensa esperando (sem
// recalcular nem somar a nova ausência); coletar credita uma única vez e
// limpa a pendente. Relógio voltando/futuro/ausência absurda são validados
// e limitados; save adulterado é saneado contra o que o shopping realmente
// produziria no teto.
//
// Aba em segundo plano: até backgroundGraceMs conta como jogo aberto; acima
// disso vale a mesma regra offline (o tick não credita 100% escondido).
// ─────────────────────────────────────────────────────────────────────────────

import { ECONOMY_CONFIG } from '../data/economyConfig.js';
import { computeEconomy } from './economy.js';
import { administrationEffects } from './administration.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';
import { processCareer } from './career.js';
import { simulateInventoryOffline } from './inventory.js';
import { processCompetition } from './competition.js';
import { processSpecialVisitors } from './specialVisitors.js';
import { processSeasonal } from './seasonal.js';

const OFF = ECONOMY_CONFIG.offline;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round2 = (v) => Math.round(v * 100) / 100;
const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

export const OFFLINE_CAP_MAX_LEVEL = OFF.capHoursByLevel.length - 1;
export const OFFLINE_EFFICIENCY_MAX_LEVEL = OFF.efficiencyUpgradeCosts.length;

/** Estado offline de uma partida nova (ou migração: sem ganho retroativo). */
export function createOfflineState(now = Date.now()) {
  return {
    capLevel: 0, // trilha do teto de acumulação (0 = 2h)
    efficiencyLevel: 0, // trilha da eficiência operacional
    lastAccessAt: now, // último instante com o jogador presente
    pending: null, // recompensa de retorno aguardando coleta (uma só)
    totalCollected: 0, // dinheiro offline já coletado
    collections: 0, // quantas coletas já foram feitas
    totalCountedMs: 0, // tempo de ausência já contabilizado e coletado
  };
}

/** Garante state.offline (cria sem ganho retroativo se não existir). */
export function ensureOfflineState(state, now = Date.now()) {
  if (!state.offline || typeof state.offline !== 'object') {
    state.offline = createOfflineState(now);
  }
  return state.offline;
}

/** Teto atual de acumulação, em horas. */
export function offlineCapHours(state) {
  const level = clamp(Math.round(state.offline?.capLevel ?? 0), 0, OFFLINE_CAP_MAX_LEVEL);
  return OFF.capHoursByLevel[level];
}

/** Bônus de eficiência da trilha comprada (fração, ex.: 0,08 = +8 pontos). */
export function offlineEfficiencyUpgradeBonus(state) {
  const level = clamp(
    Math.round(state.offline?.efficiencyLevel ?? 0), 0, OFFLINE_EFFICIENCY_MAX_LEVEL,
  );
  return level * OFF.efficiencyBonusPerLevel;
}

function managerLevelOf(state, storeId) {
  const instance = (state.stores ?? []).find((s) => s.id === storeId);
  const manager = (instance?.staff ?? []).find((m) => m.role === 'gerente');
  return manager ? clamp(Math.round(manager.level ?? 1), 1, 5) : 0;
}

/**
 * Eficiência offline de uma loja (fração 0–1) e a contribuição da equipe.
 * Loja sem funcionário continua funcionando, com eficiência inferior.
 */
export function storeOfflineEfficiency(state, storeEcon) {
  const upgradeBonus = offlineEfficiencyUpgradeBonus(state);
  let teamBonus;
  if (!storeEcon.employees) {
    teamBonus = -OFF.unstaffedPenalty;
  } else {
    const ratio = storeEcon.staffBase > 0
      ? Math.min(1, storeEcon.employees / storeEcon.staffBase)
      : 1;
    teamBonus = OFF.staffedBonus * ratio
      + (storeEcon.automationComplete ? OFF.automationBonus : 0);
    if (storeEcon.hasManager) {
      const level = managerLevelOf(state, storeEcon.storeId);
      teamBonus += OFF.managerBonus
        + Math.min(OFF.managerLevelBonusCap, Math.max(0, level - 1) * OFF.managerLevelBonus);
    }
  }
  const raw = OFF.baseEfficiency + upgradeBonus + teamBonus;
  return {
    efficiency: clamp(raw, OFF.efficiencyFloor, OFF.efficiencyCap),
    teamBonus,
    capped: raw > OFF.efficiencyCap,
    floored: raw < OFF.efficiencyFloor,
  };
}

/**
 * Eficiência offline do shopping inteiro: média das lojas ponderada pelo
 * lucro líquido de cada uma (loja que mais lucra pesa mais), com a
 * decomposição de onde ela vem (base + melhoria + equipe ± teto/piso).
 */
export function offlineEfficiencyReport(state, report = null) {
  ensureOfflineState(state);
  const econ = report ?? computeEconomy(state);
  const upgradeBonus = offlineEfficiencyUpgradeBonus(state);
  const stores = econ.stores.map((storeEcon) => {
    const detail = storeOfflineEfficiency(state, storeEcon);
    return {
      storeId: storeEcon.storeId,
      name: storeEcon.name,
      employees: storeEcon.employees,
      automationComplete: storeEcon.automationComplete,
      hasManager: storeEcon.hasManager,
      netPerMin: storeEcon.netPerMin,
      efficiency: detail.efficiency,
      teamBonus: detail.teamBonus,
    };
  });
  const positiveNet = stores.reduce((sum, s) => sum + Math.max(0, s.netPerMin), 0);
  const grossWeight = econ.stores.reduce((sum, s) => sum + Math.max(0, s.grossPerMin), 0);
  let efficiency;
  let teamBonus;
  if (stores.length === 0) {
    efficiency = clamp(OFF.baseEfficiency + upgradeBonus, OFF.efficiencyFloor, OFF.efficiencyCap);
    teamBonus = 0;
  } else if (positiveNet > 0) {
    efficiency = stores.reduce(
      (sum, s) => sum + s.efficiency * Math.max(0, s.netPerMin), 0,
    ) / positiveNet;
    teamBonus = stores.reduce(
      (sum, s) => sum + s.teamBonus * Math.max(0, s.netPerMin), 0,
    ) / positiveNet;
  } else if (grossWeight > 0) {
    efficiency = stores.reduce(
      (sum, s, i) => sum + s.efficiency * Math.max(0, econ.stores[i].grossPerMin), 0,
    ) / grossWeight;
    teamBonus = stores.reduce(
      (sum, s, i) => sum + s.teamBonus * Math.max(0, econ.stores[i].grossPerMin), 0,
    ) / grossWeight;
  } else {
    efficiency = stores.reduce((sum, s) => sum + s.efficiency, 0) / stores.length;
    teamBonus = stores.reduce((sum, s) => sum + s.teamBonus, 0) / stores.length;
  }
  // Administração/RH eficientes (Etapa 15) ajudam a operação na ausência,
  // com teto próprio e sem passar do teto absoluto offline.
  const administrationBonus = administrationEffects(state).offlineEfficiencyBonus;
  efficiency = Math.round(
    clamp(efficiency + administrationBonus, OFF.efficiencyFloor, OFF.efficiencyCap) * 10000,
  ) / 10000;
  return {
    efficiency,
    base: OFF.baseEfficiency,
    upgradeBonus,
    teamBonus,
    administrationBonus,
    // Ajuste quando o teto/piso corta a soma dos componentes.
    capAdjustment: efficiency
      - (OFF.baseEfficiency + upgradeBonus + teamBonus + administrationBonus),
    floor: OFF.efficiencyFloor,
    cap: OFF.efficiencyCap,
    stores,
  };
}

/**
 * Cálculo puro de uma ausência [fromMs, toMs]: não toca no estado.
 * Devolve a decomposição honesta — receita bruta e despesas do período no
 * ritmo online, ajuste de eficiência e lucro final a coletar — com os
 * componentes do livro-caixa já proporcionais ao lucro final.
 */
export function calculateOfflineEarnings(state, fromMs, toMs, report = null) {
  ensureOfflineState(state);
  const econ = report ?? computeEconomy(state);
  const t = econ.totals;
  const capHours = offlineCapHours(state);
  const validFrom = isFiniteNumber(fromMs) ? fromMs : toMs;
  const validTo = isFiniteNumber(toMs) ? toMs : validFrom;
  const rawAbsenceMs = validTo - validFrom;
  const clockAdjusted = rawAbsenceMs < 0 || rawAbsenceMs > OFF.maxAbsenceMs;
  const absenceMs = clamp(rawAbsenceMs, 0, OFF.maxAbsenceMs);
  const countedMs = Math.min(absenceMs, capHours * 3600000);
  const minutes = countedMs / 60000;
  const efficiencyDetail = offlineEfficiencyReport(state, econ);
  const efficiency = efficiencyDetail.efficiency;

  const gross = Math.max(0, t.grossPerMin) * minutes;
  const expenses = Math.max(0, t.expensesPerMin) * minutes;
  // Etapa 20: o offline credita o caixa operacional (antes do
  // abastecimento); o custo de mercadoria sai nos pedidos de reposição
  // feitos na ausência, e prateleira esgotada reduz as vendas de verdade.
  const cashNetPerMin = t.cashNetPerMin ?? t.netPerMin;
  const netOnline = cashNetPerMin * minutes;
  const netBeforeStock = Math.max(0, netOnline) * efficiency;
  const inventorySim = simulateInventoryOffline(state, {
    minutes, efficiency, report: econ, fromMs: validFrom, now: validTo,
    availableCash: spendableMoney(state) + netBeforeStock, apply: false,
  });
  const lostAdjustment = Math.min(netBeforeStock, inventorySim.lostRevenue);
  const net = netBeforeStock - lostAdjustment;
  // Componentes creditados no livro-caixa proporcionais ao lucro final:
  // vendas + aluguel − despesas = lucro coletado, sem inflar receita.
  const scale = netOnline > 0 ? net / netOnline : 0;
  return {
    enabled: OFF.enabled,
    fromMs: validFrom,
    toMs: validTo,
    absenceMs,
    countedMs,
    countedMinutes: minutes,
    capHours,
    capped: absenceMs > countedMs + 1000,
    clockAdjusted,
    efficiency,
    efficiencyDetail,
    grossPerMin: t.grossPerMin,
    expensesPerMin: t.expensesPerMin,
    netPerMin: cashNetPerMin,
    economicNetPerMin: t.netPerMin,
    supplyCost: inventorySim.supplyCost,
    lostRevenue: round2(lostAdjustment),
    unitsSold: inventorySim.unitsSold,
    deliveries: inventorySim.deliveries,
    restockOrders: inventorySim.ordersPlaced,
    gross: round2(gross),
    expenses: round2(expenses),
    netOnline: round2(netOnline),
    efficiencyAdjustment: round2(Math.max(0, gross - expenses - net)),
    net: round2(net),
    sales: round2(Math.max(0, Math.max(0, t.salesPerMin) * minutes * scale - lostAdjustment)),
    rent: round2(Math.max(0, t.rentPerMin) * minutes * scale),
        parking: round2(Math.max(0, t.parkingPerMin ?? 0) * minutes * scale),
    salaries: round2(Math.max(0, t.salariesPerMin) * minutes * scale),
    maintenance: round2(Math.max(0, t.maintenancePerMin) * minutes * scale),
    operational: round2(Math.max(0, t.operationalPerMin) * minutes * scale),
    departmentSalaries: round2(Math.max(0, t.departmentSalariesPerMin ?? 0) * minutes * scale),
    departmentOperations: round2(Math.max(0, t.departmentOperatingPerMin ?? 0) * minutes * scale),
    customersServed: round2(Math.max(0, t.customersPerMin) * minutes * scale),
    // Ingressos das atrações (Etapa 14): parte das vendas, proporcional.
    attractionRevenue: round2(Math.max(0, t.attractionRevenuePerMin ?? 0) * minutes * scale),
    attractionVisitors: round2(Math.max(0, t.attractionVisitorsPerMin ?? 0) * minutes * scale),
    // Mobilidade (Etapa 23): já dentro do líquido; componentes proporcionais.
    mobilityRevenue: round2(Math.max(0, t.mobilityRevenuePerMin ?? 0) * minutes * scale),
    mobilityCost: round2(Math.max(0, t.mobilityCostPerMin ?? 0) * minutes * scale),
    busPassengers: round2(Math.max(0, econ.mobility?.modePerMin?.onibus ?? 0) * minutes * scale),
  };
}

function pendingFromCalculation(calc, source, now) {
  return {
    id: `offline-${calc.fromMs}-${calc.toMs}`,
    source,
    createdAt: now,
    fromAt: calc.fromMs,
    toAt: calc.toMs,
    absenceMs: Math.round(calc.absenceMs),
    countedMs: Math.round(calc.countedMs),
    capHours: calc.capHours,
    capped: calc.capped,
    efficiency: round2(calc.efficiency * 10000) / 10000,
    gross: calc.gross,
    expenses: calc.expenses,
    efficiencyAdjustment: calc.efficiencyAdjustment,
    net: calc.net,
    sales: calc.sales,
    rent: calc.rent,
    parking: calc.parking ?? 0,
    salaries: calc.salaries,
    maintenance: calc.maintenance,
    operational: calc.operational,
    departmentSalaries: calc.departmentSalaries ?? 0,
    departmentOperations: calc.departmentOperations ?? 0,
    customersServed: calc.customersServed,
    attractionRevenue: calc.attractionRevenue ?? 0,
    attractionVisitors: calc.attractionVisitors ?? 0,
    mobilityRevenue: calc.mobilityRevenue ?? 0,
    mobilityCost: calc.mobilityCost ?? 0,
    busPassengers: calc.busPassengers ?? 0,
    supplyCost: calc.supplyCost ?? 0,
    lostRevenue: calc.lostRevenue ?? 0,
    unitsSold: calc.unitsSold ?? 0,
    deliveries: calc.deliveries ?? 0,
    restockOrders: calc.restockOrders ?? 0,
  };
}

function resetClocks(state, now) {
  const offline = ensureOfflineState(state, now);
  offline.lastAccessAt = now;
  if (state.economy) {
    state.economy.lastAccrualAt = now;
    state.economy.lastSeenAt = now;
  }
}

/**
 * Coleta a recompensa pendente: credita dinheiro, livro-caixa e
 * estatísticas de vida uma única vez. Sem pendente (clique duplo,
 * recarregar depois de coletar) não credita nada.
 */
export function collectOfflineEarnings(state, now = Date.now()) {
  const offline = ensureOfflineState(state, now);
  const pending = offline.pending;
  if (!pending) return { ok: false, reason: 'sem-recompensa' };
  offline.pending = null;
  offline.totalCollected = round2(offline.totalCollected + pending.net);
  offline.collections += 1;
  offline.totalCountedMs += pending.countedMs;
  // Etapa 21: equipe ganha XP e conclui treinamento na ausência, limitado
  // ao tempo contado × eficiência (teto 12h) — uma vez, na coleta.
  processCareer(state, Math.min(720, (pending.countedMs / 60000) * (pending.efficiency ?? 0.5)), now);
  // Etapa 24: mercado e rivais evoluem proporcionalmente ao tempo contado
  // × eficiência (teto 12h), uma vez na coleta — ausência não é punida.
  processCompetition(
    state,
    Math.min(720, (pending.countedMs / 60000) * (pending.efficiency ?? 0.5)),
    now,
  );
  // Etapa 25: visitas/fidelidade/avaliações dos especiais progridem
  // proporcionais ao tempo contado × eficiência (teto 12h), uma vez na
  // coleta; o dinheiro já está no líquido offline pelo fluxo — sem gasto
  // inventado nem visita contada duas vezes.
  processSpecialVisitors(
    state,
    Math.min(720, (pending.countedMs / 60000) * (pending.efficiency ?? 0.5)),
    now,
    { offline: true },
  );
  // Etapa 26: o calendário interno anda proporcional ao tempo contado ×
  // eficiência (teto 12h), uma vez na coleta — a edição pode encerrar na
  // ausência preservando recompensa pendente; relógio alterado não gera
  // recompensa além do teto offline de sempre.
  processSeasonal(
    state,
    Math.min(720, (pending.countedMs / 60000) * (pending.efficiency ?? 0.5)),
    now,
    {
      customersServed: pending.customersServed ?? 0,
      revenue: pending.sales ?? 0,
    },
  );
  // Passageiros de ônibus da ausência contam uma vez, na coleta.
  if (state.mobility?.stats && pending.busPassengers > 0) {
    state.mobility.stats.busPassengers = round2(Math.min(
      1e12, (state.mobility.stats.busPassengers ?? 0) + pending.busPassengers,
    ));
  }

  state.stats.money = round2(Math.max(0, state.stats.money + pending.net));
  recordFinanceEvent(state, {
    category: 'recompensas', label: 'Ganhos offline coletados', amount: pending.net,
  });
  const ledger = state.economy;
  if (ledger) {
    ledger.totalSales = round2(ledger.totalSales + pending.sales);
    ledger.totalRent = round2(ledger.totalRent + pending.rent);
    ledger.totalParkingRevenue = round2(
      (ledger.totalParkingRevenue ?? 0) + (pending.parking ?? 0),
    );
    ledger.totalSalaries = round2(ledger.totalSalaries + pending.salaries);
    ledger.totalMaintenance = round2(ledger.totalMaintenance + pending.maintenance);
    ledger.totalOperational = round2(ledger.totalOperational + pending.operational);
    // Subconjuntos dos departamentos (Etapa 15): já estão dentro de
    // salários/operacional acima — só detalham, sem cobrar de novo.
    ledger.totalDepartmentSalaries = round2(
      (ledger.totalDepartmentSalaries ?? 0) + (pending.departmentSalaries ?? 0),
    );
    ledger.totalDepartmentOperations = round2(
      (ledger.totalDepartmentOperations ?? 0) + (pending.departmentOperations ?? 0),
    );
    ledger.totalAttractionRevenue = round2(
      (ledger.totalAttractionRevenue ?? 0) + (pending.attractionRevenue ?? 0),
    );
    ledger.totalMobilityRevenue = round2(
      (ledger.totalMobilityRevenue ?? 0) + (pending.mobilityRevenue ?? 0),
    );
    ledger.totalMobilityCosts = round2(
      (ledger.totalMobilityCosts ?? 0) + (pending.mobilityCost ?? 0),
    );
    ledger.totalOfflineEarnings = round2(
      (ledger.totalOfflineEarnings ?? 0) + pending.net,
    );
  }
  // Missões/conquistas contam de verdade: clientes atendidos proporcionais
  // ao período/eficiência e contadores próprios do retorno offline.
  const missionStats = state.missions?.stats;
  if (missionStats) {
    missionStats.customersServed = round2(Math.min(
      1e12, (missionStats.customersServed ?? 0) + pending.customersServed,
    ));
    missionStats.offlineCollections = (missionStats.offlineCollections ?? 0) + 1;
    missionStats.offlineEarnings = round2(
      (missionStats.offlineEarnings ?? 0) + pending.net,
    );
    missionStats.offlineMinutes = round2(
      (missionStats.offlineMinutes ?? 0) + pending.countedMs / 60000,
    );
  }
  if (state.entertainment?.stats) {
    state.entertainment.stats.attractionVisitors = round2(Math.min(
      1e12,
      (state.entertainment.stats.attractionVisitors ?? 0)
        + (pending.attractionVisitors ?? 0),
    ));
  }
  resetClocks(state, now);
  return { ok: true, collected: pending };
}

/**
 * Prepara o retorno de uma ausência [fromMs, now]:
 * - já existe pendente → devolve a MESMA recompensa (sem somar a nova
 *   ausência), para o painel mostrar de novo;
 * - ausência curta (< painel) → credita em silêncio, se relevante;
 * - ausência relevante → registra a pendente uma única vez e pede painel.
 * Em todos os casos os relógios partem do agora: nada é creditado duas
 * vezes pelo tick online.
 */
export function prepareOfflineAbsence(state, fromMs, now = Date.now(), source = 'retorno') {
  const offline = ensureOfflineState(state, now);
  if (offline.pending) {
    resetClocks(state, now);
    return {
      status: 'pending', pending: offline.pending, created: false, showPanel: true,
    };
  }
  const calc = calculateOfflineEarnings(state, fromMs, now);
  // Etapa 20: aplica de verdade o estoque da ausência (consumo, entregas
  // e reposição paga) uma única vez, junto da recompensa pendente.
  if (calc.absenceMs >= OFF.silentMinMs && calc.countedMinutes > 0) {
    const econ = computeEconomy(state);
    const applied = simulateInventoryOffline(state, {
      minutes: calc.countedMinutes, efficiency: calc.efficiency,
      report: econ, fromMs: calc.fromMs, now,
      availableCash: spendableMoney(state) + calc.net + (calc.lostRevenue ?? 0),
      apply: true,
    });
    calc.supplyCost = applied.supplyCost;
    calc.unitsSold = applied.unitsSold;
    calc.deliveries = applied.deliveries;
    calc.restockOrders = applied.ordersPlaced;
    const lostAdjustment = Math.min(
      calc.net + (calc.lostRevenue ?? 0), applied.lostRevenue,
    );
    calc.net = round2(Math.max(0, calc.net + (calc.lostRevenue ?? 0) - lostAdjustment));
    calc.lostRevenue = round2(lostAdjustment);
    calc.sales = round2(Math.max(0, calc.sales + (calc.lostRevenue ?? 0) - lostAdjustment));
  }
  if (calc.absenceMs < OFF.silentMinMs || (calc.net <= 0 && !(calc.supplyCost > 0))) {
    resetClocks(state, now);
    return {
      status: calc.clockAdjusted && calc.absenceMs === 0 ? 'clock-adjusted' : 'none',
      calculation: calc, showPanel: false,
    };
  }
  offline.pending = pendingFromCalculation(calc, source, now);
  resetClocks(state, now);
  if (calc.absenceMs < OFF.panelMinMs) {
    const result = collectOfflineEarnings(state, now);
    return {
      status: 'collected-silent', calculation: calc,
      collected: result.collected, showPanel: false,
    };
  }
  return {
    status: 'pending', pending: offline.pending, created: true, showPanel: true,
    calculation: calc,
  };
}

/** Retorno ao abrir o jogo: a ausência conta desde o último acesso salvo. */
export function prepareOfflineReturn(state, now = Date.now()) {
  const offline = ensureOfflineState(state, now);
  return prepareOfflineAbsence(state, offline.lastAccessAt, now, 'retorno');
}

/** Jogador presente: atualiza o marco de último acesso (heartbeat). */
export function touchOfflinePresence(state, now = Date.now()) {
  const offline = ensureOfflineState(state, now);
  offline.lastAccessAt = now;
  if (state.economy) state.economy.lastSeenAt = now;
}

/** Saída (fechar/esconder a aba): congela o marco de onde a ausência conta. */
export function markOfflineDeparture(state, now = Date.now()) {
  touchOfflinePresence(state, now);
}

/**
 * Compra um nível de uma trilha offline ('cap' | 'efficiency') com dinheiro
 * do jogo. Sem saldo ou no nível máximo, não cobra nada.
 */
export function buyOfflineUpgrade(state, track) {
  const offline = ensureOfflineState(state);
  if (track !== 'cap' && track !== 'efficiency') {
    return { ok: false, reason: 'trilha-inexistente', message: 'Melhoria inexistente.' };
  }
  const isCap = track === 'cap';
  const level = isCap ? offline.capLevel : offline.efficiencyLevel;
  const maxLevel = isCap ? OFFLINE_CAP_MAX_LEVEL : OFFLINE_EFFICIENCY_MAX_LEVEL;
  if (level >= maxLevel) {
    return { ok: false, reason: 'nivel-maximo', message: 'Essa melhoria já está no nível máximo.' };
  }
  const cost = isCap ? OFF.capUpgradeCosts[level] : OFF.efficiencyUpgradeCosts[level];
  if (spendableMoney(state) < cost) {
    return {
      ok: false, reason: 'sem-saldo', cost,
      message: `Saldo insuficiente: faltam R$ ${Math.ceil(cost - spendableMoney(state)).toLocaleString('pt-BR')} para essa melhoria.`,
    };
  }
  state.stats.money = round2(state.stats.money - cost);
  if (state.economy) {
    state.economy.totalOfflineUpgrades = round2(
      (state.economy.totalOfflineUpgrades ?? 0) + cost,
    );
  }
  recordFinanceEvent(state, {
    category: 'melhorias',
    label: isCap ? 'Melhoria offline: tempo de ausência' : 'Melhoria offline: eficiência',
    amount: -cost, investment: true,
  });
  if (isCap) offline.capLevel += 1;
  else offline.efficiencyLevel += 1;
  return {
    ok: true, track, cost, level: level + 1, maxLevel,
    capHours: offlineCapHours(state),
    efficiencyBonus: offlineEfficiencyUpgradeBonus(state),
  };
}

/** Relatório para a interface (painel financeiro): trilhas, eficiência, pendente. */
export function offlineReport(state, report = null) {
  const offline = ensureOfflineState(state);
  const econ = report ?? computeEconomy(state);
  const efficiencyDetail = offlineEfficiencyReport(state, econ);
  const capLevel = offline.capLevel;
  const efficiencyLevel = offline.efficiencyLevel;
  const capNextCost = capLevel < OFFLINE_CAP_MAX_LEVEL
    ? OFF.capUpgradeCosts[capLevel] : null;
  const efficiencyNextCost = efficiencyLevel < OFFLINE_EFFICIENCY_MAX_LEVEL
    ? OFF.efficiencyUpgradeCosts[efficiencyLevel] : null;
  // Estimativa honesta: lucro verdadeiro (após mercadoria) × eficiência.
  const perHour = Math.max(0, econ.totals.netPerMin) * 60 * efficiencyDetail.efficiency;
  return {
    capLevel,
    capMaxLevel: OFFLINE_CAP_MAX_LEVEL,
    capHours: offlineCapHours(state),
    capNextHours: capNextCost === null ? null : OFF.capHoursByLevel[capLevel + 1],
    capNextCost,
    capCanAfford: capNextCost !== null && spendableMoney(state) >= capNextCost,
    efficiencyLevel,
    efficiencyMaxLevel: OFFLINE_EFFICIENCY_MAX_LEVEL,
    efficiency: efficiencyDetail.efficiency,
    efficiencyDetail,
    efficiencyNextBonus: efficiencyNextCost === null
      ? null : OFF.efficiencyBonusPerLevel,
    efficiencyNextCost,
    efficiencyCanAfford: efficiencyNextCost !== null
      && spendableMoney(state) >= efficiencyNextCost,
    pending: offline.pending,
    totalCollected: offline.totalCollected,
    collections: offline.collections,
    totalCountedMs: offline.totalCountedMs,
    estimatedPerHour: round2(perHour),
    estimatedFullCap: round2(perHour * offlineCapHours(state)),
    panelMinMs: OFF.panelMinMs,
  };
}

/**
 * Saneia state.offline a partir do save. Save sem o bloco (migração de
 * versão anterior) nasce agora, SEM ganho retroativo pelo tempo anterior
 * a esta versão. Pendente adulterada é limitada ao que o shopping
 * produziria no teto atual, com componentes reconstruídos do retrato real.
 */
export function sanitizeOfflineState(state, raw, now = Date.now(), report = null) {
  if (!raw || typeof raw !== 'object') {
    state.offline = createOfflineState(now);
    return state.offline;
  }
  const offline = createOfflineState(now);
  offline.capLevel = isFiniteNumber(raw.capLevel)
    ? clamp(Math.round(raw.capLevel), 0, OFFLINE_CAP_MAX_LEVEL) : 0;
  offline.efficiencyLevel = isFiniteNumber(raw.efficiencyLevel)
    ? clamp(Math.round(raw.efficiencyLevel), 0, OFFLINE_EFFICIENCY_MAX_LEVEL) : 0;
  offline.lastAccessAt = isFiniteNumber(raw.lastAccessAt) && raw.lastAccessAt > 0
    ? Math.min(raw.lastAccessAt, now) : now;
  offline.totalCollected = isFiniteNumber(raw.totalCollected)
    ? clamp(round2(raw.totalCollected), 0, 1e15) : 0;
  offline.collections = isFiniteNumber(raw.collections)
    ? clamp(Math.round(raw.collections), 0, 1e6) : 0;
  offline.totalCountedMs = isFiniteNumber(raw.totalCountedMs)
    ? clamp(Math.round(raw.totalCountedMs), 0, 1e12) : 0;
  state.offline = offline;

  const rawPending = raw.pending;
  if (rawPending && typeof rawPending === 'object' && isFiniteNumber(rawPending.net)
    && rawPending.net > 0) {
    const econ = report ?? computeEconomy(state);
    const t = econ.totals;
    const capMs = offlineCapHours(state) * 3600000;
    const countedMs = clamp(
      isFiniteNumber(rawPending.countedMs) ? Math.round(rawPending.countedMs) : 0,
      0, capMs,
    );
    const minutes = countedMs / 60000;
    const netOnline = (t.cashNetPerMin ?? t.netPerMin) * minutes;
    // Teto do que o shopping produziria: lucro online do período × teto de
    // eficiência. Acima disso, a pendente é cortada (save adulterado).
    const maxNet = Math.max(0, netOnline) * OFF.efficiencyCap;
    const net = round2(Math.min(rawPending.net, maxNet));
    if (net > 0 && countedMs > 0 && netOnline > 0) {
      const scale = net / netOnline;
      const absenceMs = clamp(
        isFiniteNumber(rawPending.absenceMs) ? Math.round(rawPending.absenceMs) : countedMs,
        countedMs, OFF.maxAbsenceMs,
      );
      const toAt = isFiniteNumber(rawPending.toAt)
        ? Math.min(rawPending.toAt, now) : now;
      const fromAt = isFiniteNumber(rawPending.fromAt)
        ? Math.min(rawPending.fromAt, toAt) : toAt - absenceMs;
      offline.pending = {
        id: typeof rawPending.id === 'string' && rawPending.id
          ? rawPending.id.slice(0, 80) : `offline-${fromAt}-${toAt}`,
        source: typeof rawPending.source === 'string'
          ? rawPending.source.slice(0, 24) : 'retorno',
        createdAt: isFiniteNumber(rawPending.createdAt)
          ? Math.min(rawPending.createdAt, now) : now,
        fromAt,
        toAt,
        absenceMs,
        countedMs,
        capHours: offlineCapHours(state),
        capped: absenceMs > countedMs + 1000,
        efficiency: round2(clamp(scale, 0, OFF.efficiencyCap) * 10000) / 10000,
        gross: round2(Math.max(0, t.grossPerMin) * minutes),
        expenses: round2(Math.max(0, t.expensesPerMin) * minutes),
        efficiencyAdjustment: 0,
        net,
        sales: round2(Math.max(0, t.salesPerMin) * minutes * scale),
        rent: round2(Math.max(0, t.rentPerMin) * minutes * scale),
        parking: round2(Math.max(0, t.parkingPerMin ?? 0) * minutes * scale),
        salaries: round2(Math.max(0, t.salariesPerMin) * minutes * scale),
        maintenance: round2(Math.max(0, t.maintenancePerMin) * minutes * scale),
        operational: round2(Math.max(0, t.operationalPerMin) * minutes * scale),
        departmentSalaries: round2(Math.max(0, t.departmentSalariesPerMin ?? 0) * minutes * scale),
        departmentOperations: round2(Math.max(0, t.departmentOperatingPerMin ?? 0) * minutes * scale),
        customersServed: round2(Math.max(0, t.customersPerMin) * minutes * scale),
    // Ingressos das atrações (Etapa 14): parte das vendas, proporcional.
    attractionRevenue: round2(Math.max(0, t.attractionRevenuePerMin ?? 0) * minutes * scale),
    attractionVisitors: round2(Math.max(0, t.attractionVisitorsPerMin ?? 0) * minutes * scale),
        mobilityRevenue: round2(Math.max(0, t.mobilityRevenuePerMin ?? 0) * minutes * scale),
        mobilityCost: round2(Math.max(0, t.mobilityCostPerMin ?? 0) * minutes * scale),
        busPassengers: round2(Math.max(0, econ.mobility?.modePerMin?.onibus ?? 0) * minutes * scale),
        supplyCost: clamp(round2(rawPending.supplyCost ?? 0), 0, 1e12),
        lostRevenue: clamp(round2(rawPending.lostRevenue ?? 0), 0, 1e12),
        unitsSold: clamp(round2(rawPending.unitsSold ?? 0), 0, 1e12),
        deliveries: clamp(Math.round(rawPending.deliveries ?? 0), 0, 1e6),
        restockOrders: clamp(Math.round(rawPending.restockOrders ?? 0), 0, 1e6),
      };
      offline.pending.efficiencyAdjustment = round2(Math.max(
        0, offline.pending.gross - offline.pending.expenses - net,
      ));
    }
  }
  return offline;
}

/** Duração legível: 45min, 1h, 9h 12min, 2 dias e 3h. */
export function formatOfflineDuration(ms) {
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  if (totalMinutes < 60) return `${totalMinutes}min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours < 24) return minutes ? `${hours}h ${minutes}min` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  const dayLabel = days === 1 ? '1 dia' : `${days} dias`;
  return restHours ? `${dayLabel} e ${restHours}h` : dayLabel;
}
