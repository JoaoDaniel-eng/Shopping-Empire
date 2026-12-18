// ─────────────────────────────────────────────────────────────────────────────
// Núcleo financeiro (Etapa 19) — lógica pura, sem depender da economia.
//
// Este módulo é a base que todos os sistemas usam para registrar
// movimentações e respeitar a reserva, sem criar ciclo de importação:
// - saldo gastável = saldo total − total reservado (compra nenhuma do
//   jogador pode gastar o dinheiro separado numa reserva);
// - obrigações automáticas (despesas contínuas da operação e parcelas de
//   empréstimo) são pagas do saldo total; se precisarem entrar na
//   reserva, a reserva encolhe de forma registrada — nunca fica maior
//   que o saldo e o saldo nunca fica negativo;
// - histórico: eventos discretos (construir, contratar, empréstimo…)
//   com teto e arquivamento em totais por categoria + baldes por minuto
//   de jogo da operação contínua (vendas/aluguel/estacionamento/
//   atrações/salários/manutenção/operacional), que viram baldes por
//   hora e depois totais arquivados. Relatórios leem só dados reais
//   registrados; save antigo começa o histórico na migração, sem
//   inventar passado.
// ─────────────────────────────────────────────────────────────────────────────

import {
  FINANCE_CATEGORY_IDS, FINANCE_CONFIG, loanTierById,
} from '../data/financeConfig.js';

const round2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const finite = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const money = (v) => clamp(round2(finite(v)), 0, 1e15);

// Índices do balde de operação (array compacto para o save não explodir).
export const BUCKET = Object.freeze({
  minute: 0, // minuto de época (floor(ms/60000)); em hourBuckets, início da hora
  sales: 1,
  rent: 2,
  parking: 3,
  attraction: 4, // parte das vendas (ingressos), não soma de novo
  salaries: 5,
  maintenance: 6,
  operational: 7,
  discreteIn: 8, // entradas discretas do período (empréstimo, recompensa…)
  discreteOut: 9, // saídas discretas (construção, parcela, marketing…)
  moneyEnd: 10, // saldo ao fim do último registro do balde
  mobilityRevenue: 11, // tarifas/concessões de mobilidade (Etapa 23)
  mobilityCost: 12, // operação de ônibus/manutenção viária (Etapa 23)
});
export const BUCKET_LENGTH = 13;

const emptyBucket = (minute) => {
  const bucket = new Array(BUCKET_LENGTH).fill(0);
  bucket[BUCKET.minute] = minute;
  return bucket;
};

export function bucketTotals(bucket) {
  const revenue = bucket[BUCKET.sales] + bucket[BUCKET.rent] + bucket[BUCKET.parking]
    + (bucket[BUCKET.mobilityRevenue] ?? 0);
  const expenses = bucket[BUCKET.salaries] + bucket[BUCKET.maintenance]
    + bucket[BUCKET.operational] + (bucket[BUCKET.mobilityCost] ?? 0);
  return {
    revenue: round2(revenue),
    expenses: round2(expenses),
    operatingNet: round2(revenue - expenses),
    discreteIn: round2(bucket[BUCKET.discreteIn]),
    discreteOut: round2(bucket[BUCKET.discreteOut]),
    net: round2(revenue - expenses + bucket[BUCKET.discreteIn] - bucket[BUCKET.discreteOut]),
  };
}

const emptyArchiveOperation = () => emptyBucket(0);

export function createFinanceState(now = Date.now()) {
  return {
    // Desde quando há histórico registrado (save antigo: a migração).
    startedAt: now,
    nextSeq: 1,
    events: [], // {id,t,category,label,amount,neutral?}
    buckets: [], // operação contínua por minuto de jogo
    hourBuckets: [], // operação contínua por hora (arquivamento)
    archive: {
      eventsArchived: 0,
      archivedBefore: null,
      byCategory: {}, // categoria -> {count, inflow, outflow}
      operation: emptyArchiveOperation(), // soma dos baldes arquivados
      operationFrom: null,
      operationTo: null,
    },
    loans: [], // empréstimos ativos
    settledLoans: [], // resumo dos quitados (teto no config)
    reserves: [], // {id,name,goal,amount,createdAt,goalReachedAt}
    investments: [], // {id,t,category,label,cost}
    creditBlockedUntil: 0, // novo crédito bloqueado até este instante
    stats: {
      loansTaken: 0,
      installmentsPaid: 0,
      installmentsLate: 0,
      loansSettled: 0,
      totalBorrowed: 0,
      totalInterestPaid: 0,
      reservesCreated: 0,
      reserveDeposits: 0,
      reserveWithdrawals: 0,
      reserveGoalsReached: 0,
      investmentsMade: 0,
      investmentsTotal: 0,
      reserveDrawnByObligations: 0,
    },
  };
}

/** Garante o bloco financeiro (saves/estados antigos em testes). */
export function ensureFinanceState(state, now = Date.now()) {
  if (!state.finance || typeof state.finance !== 'object') {
    state.finance = createFinanceState(now);
    return state.finance;
  }
  const finance = state.finance;
  if (!Array.isArray(finance.events)) finance.events = [];
  if (!Array.isArray(finance.buckets)) finance.buckets = [];
  if (!Array.isArray(finance.hourBuckets)) finance.hourBuckets = [];
  if (!Array.isArray(finance.loans)) finance.loans = [];
  if (!Array.isArray(finance.settledLoans)) finance.settledLoans = [];
  if (!Array.isArray(finance.reserves)) finance.reserves = [];
  if (!Array.isArray(finance.investments)) finance.investments = [];
  if (!finance.archive || typeof finance.archive !== 'object') {
    finance.archive = createFinanceState(now).archive;
  }
  if (!finance.stats || typeof finance.stats !== 'object') {
    finance.stats = createFinanceState(now).stats;
  }
  if (!Number.isFinite(finance.startedAt)) finance.startedAt = now;
  if (!Number.isFinite(finance.nextSeq) || finance.nextSeq < 1) finance.nextSeq = 1;
  return finance;
}

// ── Reserva × saldo gastável ────────────────────────────────────────────────

export function reservedTotal(state) {
  const reserves = state.finance?.reserves ?? [];
  return round2(reserves.reduce((sum, r) => sum + Math.max(0, finite(r.amount)), 0));
}

/** Dinheiro que o jogador pode gastar agora (saldo − reservado). */
export function spendableMoney(state) {
  return round2(Math.max(0, finite(state.stats?.money) - reservedTotal(state)));
}

export function canSpend(state, cost) {
  return spendableMoney(state) >= finite(cost) - 1e-9;
}

/**
 * Obrigação automática (despesa contínua/parcela) já debitada do saldo
 * total: se o saldo caiu abaixo do reservado, a reserva encolhe
 * proporcionalmente e o valor retirado fica registrado nas estatísticas.
 * Devolve quanto saiu da reserva.
 */
export function drawReserveForObligations(state) {
  const finance = ensureFinanceState(state);
  const reserved = reservedTotal(state);
  const balance = Math.max(0, finite(state.stats?.money));
  if (reserved <= balance || reserved <= 0) return 0;
  const drawn = round2(reserved - balance);
  const factor = balance / reserved;
  for (const reserve of finance.reserves) {
    reserve.amount = round2(Math.max(0, finite(reserve.amount)) * factor);
    if (reserve.amount < reserve.goal) reserve.goalReachedAt = null;
  }
  finance.stats.reserveDrawnByObligations = round2(
    finite(finance.stats.reserveDrawnByObligations) + drawn,
  );
  return drawn;
}

// ── Baldes de operação contínua ─────────────────────────────────────────────

function bucketFor(finance, minute) {
  const buckets = finance.buckets;
  // O caso comum é o balde atual (último); busca de trás para frente.
  for (let i = buckets.length - 1; i >= Math.max(0, buckets.length - 4); i--) {
    if (buckets[i][BUCKET.minute] === minute) return buckets[i];
  }
  const existing = buckets.find((b) => b[BUCKET.minute] === minute);
  if (existing) return existing;
  const bucket = emptyBucket(minute);
  // Mantém ordenado mesmo se um evento antigo chegar fora de ordem.
  let at = buckets.length;
  while (at > 0 && buckets[at - 1][BUCKET.minute] > minute) at -= 1;
  buckets.splice(at, 0, bucket);
  return bucket;
}

function mergeInto(target, source) {
  for (let i = 1; i < BUCKET_LENGTH; i++) {
    if (i === BUCKET.moneyEnd) {
      if (source[i] > 0) target[i] = source[i];
    } else {
      target[i] = round2(target[i] + source[i]);
    }
  }
}

/** Arquiva baldes antigos: minuto → hora → totais. Nada cresce sem teto. */
export function pruneBuckets(finance) {
  const { maxMinuteBuckets, maxHourBuckets } = FINANCE_CONFIG.history;
  while (finance.buckets.length > maxMinuteBuckets) {
    const oldest = finance.buckets.shift();
    const hourMinute = Math.floor(oldest[BUCKET.minute] / 60) * 60;
    let hour = finance.hourBuckets.find((b) => b[BUCKET.minute] === hourMinute);
    if (!hour) {
      hour = emptyBucket(hourMinute);
      let at = finance.hourBuckets.length;
      while (at > 0 && finance.hourBuckets[at - 1][BUCKET.minute] > hourMinute) at -= 1;
      finance.hourBuckets.splice(at, 0, hour);
    }
    mergeInto(hour, oldest);
  }
  while (finance.hourBuckets.length > maxHourBuckets) {
    const oldest = finance.hourBuckets.shift();
    mergeInto(finance.archive.operation, oldest);
    const from = oldest[BUCKET.minute] * 60000;
    const to = from + 60 * 60000;
    finance.archive.operationFrom = finance.archive.operationFrom === null
      ? from : Math.min(finance.archive.operationFrom, from);
    finance.archive.operationTo = Math.max(finance.archive.operationTo ?? 0, to);
  }
}

/**
 * Registra a operação contínua de um período (tick da economia), dividida
 * proporcionalmente entre os minutos de jogo que o período atravessa.
 * Período absurdamente longo vai direto ao arquivo (sem loop infinito).
 */
export function recordContinuous(state, startMs, endMs, parts, moneyEnd) {
  if (!(endMs > startMs)) return;
  const finance = ensureFinanceState(state, startMs);
  const totalMs = endMs - startMs;
  const maxSpanMinutes = FINANCE_CONFIG.history.maxMinuteBuckets + 60;
  let cursor = startMs;
  if (totalMs > maxSpanMinutes * 60000) {
    // Parte antiga: arquiva proporcionalmente, sem inventar detalhe.
    const archiveMs = totalMs - maxSpanMinutes * 60000;
    const share = archiveMs / totalMs;
    const archived = emptyBucket(0);
    archived[BUCKET.sales] = finite(parts.sales) * share;
    archived[BUCKET.rent] = finite(parts.rent) * share;
    archived[BUCKET.parking] = finite(parts.parking) * share;
    archived[BUCKET.attraction] = finite(parts.attraction) * share;
    archived[BUCKET.salaries] = finite(parts.salaries) * share;
    archived[BUCKET.maintenance] = finite(parts.maintenance) * share;
    archived[BUCKET.operational] = finite(parts.operational) * share;
    archived[BUCKET.mobilityRevenue] = finite(parts.mobilityRevenue) * share;
    archived[BUCKET.mobilityCost] = finite(parts.mobilityCost) * share;
    mergeInto(finance.archive.operation, archived);
    finance.archive.operationFrom = finance.archive.operationFrom === null
      ? startMs : Math.min(finance.archive.operationFrom, startMs);
    finance.archive.operationTo = Math.max(
      finance.archive.operationTo ?? 0, startMs + archiveMs,
    );
    cursor = startMs + archiveMs;
  }
  while (cursor < endMs) {
    const minute = Math.floor(cursor / 60000);
    const minuteEnd = Math.min(endMs, (minute + 1) * 60000);
    const share = (minuteEnd - cursor) / totalMs;
    const bucket = bucketFor(finance, minute);
    bucket[BUCKET.sales] = round2(bucket[BUCKET.sales] + finite(parts.sales) * share);
    bucket[BUCKET.rent] = round2(bucket[BUCKET.rent] + finite(parts.rent) * share);
    bucket[BUCKET.parking] = round2(bucket[BUCKET.parking] + finite(parts.parking) * share);
    bucket[BUCKET.attraction] = round2(
      bucket[BUCKET.attraction] + finite(parts.attraction) * share,
    );
    bucket[BUCKET.salaries] = round2(bucket[BUCKET.salaries] + finite(parts.salaries) * share);
    bucket[BUCKET.maintenance] = round2(
      bucket[BUCKET.maintenance] + finite(parts.maintenance) * share,
    );
    bucket[BUCKET.operational] = round2(
      bucket[BUCKET.operational] + finite(parts.operational) * share,
    );
    bucket[BUCKET.mobilityRevenue] = round2(
      bucket[BUCKET.mobilityRevenue] + finite(parts.mobilityRevenue) * share,
    );
    bucket[BUCKET.mobilityCost] = round2(
      bucket[BUCKET.mobilityCost] + finite(parts.mobilityCost) * share,
    );
    if (Number.isFinite(moneyEnd)) bucket[BUCKET.moneyEnd] = round2(moneyEnd);
    cursor = minuteEnd;
  }
  pruneBuckets(finance);
}

// ── Eventos discretos ───────────────────────────────────────────────────────

function archiveEvent(finance, event) {
  const archive = finance.archive;
  archive.eventsArchived += 1;
  archive.archivedBefore = Math.max(archive.archivedBefore ?? 0, event.t);
  const row = archive.byCategory[event.category]
    ?? (archive.byCategory[event.category] = { count: 0, inflow: 0, outflow: 0 });
  row.count += 1;
  if (!event.neutral) {
    if (event.amount >= 0) row.inflow = round2(row.inflow + event.amount);
    else row.outflow = round2(row.outflow - event.amount);
  }
}

/**
 * Registra uma movimentação discreta real (já creditada/debitada no
 * saldo por quem chamou). `amount` positivo = entrada, negativo = saída.
 * `neutral` = movimentação interna (reserva): aparece no histórico, mas
 * não entra no lucro. `investment` também grava na lista de investimentos.
 */
export function recordFinanceEvent(state, {
  category = 'outros', label = 'Movimentação', amount = 0,
  now = Date.now(), neutral = false, investment = false,
} = {}) {
  const finance = ensureFinanceState(state, now);
  const value = round2(clamp(finite(amount), -1e15, 1e15));
  const event = {
    id: `fin-${finance.nextSeq}`,
    t: Number.isFinite(now) ? now : Date.now(),
    category: FINANCE_CATEGORY_IDS.has(category) ? category : 'outros',
    label: String(label).slice(0, 120),
    amount: value,
    ...(neutral ? { neutral: true } : {}),
  };
  finance.nextSeq += 1;
  finance.events.push(event);
  while (finance.events.length > FINANCE_CONFIG.history.maxEvents) {
    archiveEvent(finance, finance.events.shift());
  }
  if (!neutral && value !== 0) {
    const bucket = bucketFor(finance, Math.floor(event.t / 60000));
    if (value > 0) bucket[BUCKET.discreteIn] = round2(bucket[BUCKET.discreteIn] + value);
    else bucket[BUCKET.discreteOut] = round2(bucket[BUCKET.discreteOut] - value);
    if (Number.isFinite(state.stats?.money)) {
      bucket[BUCKET.moneyEnd] = round2(state.stats.money);
    }
    pruneBuckets(finance);
  }
  if (investment && value < 0) {
    finance.investments.push({
      id: event.id, t: event.t, category: event.category,
      label: event.label, cost: round2(-value),
    });
    while (finance.investments.length > FINANCE_CONFIG.history.maxInvestments) {
      finance.investments.shift();
    }
    finance.stats.investmentsMade += 1;
    finance.stats.investmentsTotal = round2(
      finite(finance.stats.investmentsTotal) - value,
    );
  }
  return event;
}

// ── Saneamento/migração ─────────────────────────────────────────────────────

function sanitizeBucket(raw) {
  // Balde de save anterior (11 campos) ganha os campos novos zerados.
  if (!Array.isArray(raw) || raw.length < 2) return null;
  const bucket = emptyBucket(Math.round(finite(raw[BUCKET.minute])));
  if (!(bucket[BUCKET.minute] > 0)) return null;
  for (let i = 1; i < BUCKET_LENGTH; i++) {
    bucket[i] = money(raw[i]);
  }
  return bucket;
}

function sanitizeLoan(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const tier = loanTierById(raw.tierId);
  if (!tier || typeof raw.id !== 'string' || !raw.id) return null;
  const principal = money(raw.principal);
  const totalDue = money(raw.totalDue);
  const installments = clamp(
    Math.round(finite(raw.installments, tier.installments)), 1, 60,
  );
  const paidInstallments = clamp(
    Math.round(finite(raw.paidInstallments)), 0, installments,
  );
  const paidAmount = Math.min(totalDue, money(raw.paidAmount));
  if (principal <= 0 || totalDue < principal) return null;
  // Saldo devedor é derivado (total − pago): save adulterado não cria
  // dívida negativa nem parcela paga duas vezes.
  if (paidInstallments >= installments || totalDue - paidAmount <= 0.005) return null;
  return {
    id: raw.id.slice(0, 64),
    tierId: tier.id,
    principal,
    interestRate: clamp(finite(raw.interestRate, tier.interestRate), 0, 1),
    interestAmount: round2(totalDue - principal),
    totalDue,
    installments,
    installmentAmount: money(raw.installmentAmount) || round2(totalDue / installments),
    paidInstallments,
    paidAmount,
    takenAt: Number.isFinite(raw.takenAt) && raw.takenAt > 0 ? raw.takenAt : Date.now(),
    nextDueAt: Number.isFinite(raw.nextDueAt) && raw.nextDueAt > 0
      ? raw.nextDueAt : Date.now() + FINANCE_CONFIG.installmentEveryMinutes * 60000,
    overdueSince: Number.isFinite(raw.overdueSince) && raw.overdueSince > 0
      ? raw.overdueSince : null,
    lateFeeCharged: Boolean(raw.lateFeeCharged),
    lateCharges: money(raw.lateCharges),
  };
}

/**
 * Saneia o bloco financeiro. Save anterior (sem bloco) nasce vazio com
 * histórico começando agora — nenhum passado inventado. Reserva nunca
 * passa do saldo; empréstimo inconsistente sai; histórico tem teto.
 */
export function sanitizeFinanceState(state, raw, now = Date.now()) {
  const finance = createFinanceState(now);
  if (raw && typeof raw === 'object') {
    if (Number.isFinite(raw.startedAt) && raw.startedAt > 0) {
      finance.startedAt = Math.min(raw.startedAt, now);
    }
    finance.nextSeq = clamp(Math.round(finite(raw.nextSeq, 1)), 1, 1e12);
    if (Array.isArray(raw.events)) {
      const seen = new Set();
      for (const entry of raw.events) {
        if (!entry || typeof entry !== 'object') continue;
        const id = typeof entry.id === 'string' && entry.id ? entry.id : null;
        if (!id || seen.has(id) || !Number.isFinite(entry.t) || entry.t <= 0) continue;
        seen.add(id);
        finance.events.push({
          id: id.slice(0, 64),
          t: Math.min(entry.t, now + 60000),
          category: FINANCE_CATEGORY_IDS.has(entry.category) ? entry.category : 'outros',
          label: String(entry.label ?? 'Movimentação').slice(0, 120),
          amount: round2(clamp(finite(entry.amount), -1e15, 1e15)),
          ...(entry.neutral ? { neutral: true } : {}),
        });
      }
      finance.events.sort((a, b) => a.t - b.t);
      while (finance.events.length > FINANCE_CONFIG.history.maxEvents) {
        archiveEvent(finance, finance.events.shift());
      }
    }
    const cleanBuckets = (list) => {
      const byMinute = new Map();
      if (Array.isArray(list)) {
        for (const entry of list) {
          const bucket = sanitizeBucket(entry);
          if (!bucket) continue;
          const existing = byMinute.get(bucket[BUCKET.minute]);
          if (existing) mergeInto(existing, bucket);
          else byMinute.set(bucket[BUCKET.minute], bucket);
        }
      }
      return [...byMinute.values()].sort((a, b) => a[BUCKET.minute] - b[BUCKET.minute]);
    };
    finance.buckets = cleanBuckets(raw.buckets);
    finance.hourBuckets = cleanBuckets(raw.hourBuckets);
    if (raw.archive && typeof raw.archive === 'object') {
      const archive = raw.archive;
      finance.archive.eventsArchived = clamp(
        Math.round(finite(archive.eventsArchived)), 0, 1e12,
      );
      finance.archive.archivedBefore = Number.isFinite(archive.archivedBefore)
        ? archive.archivedBefore : null;
      if (archive.byCategory && typeof archive.byCategory === 'object') {
        for (const [category, row] of Object.entries(archive.byCategory)) {
          if (!FINANCE_CATEGORY_IDS.has(category) || !row || typeof row !== 'object') continue;
          finance.archive.byCategory[category] = {
            count: clamp(Math.round(finite(row.count)), 0, 1e12),
            inflow: money(row.inflow),
            outflow: money(row.outflow),
          };
        }
      }
      const operation = sanitizeBucket(
        Array.isArray(archive.operation)
          ? [1, ...archive.operation.slice(1)] : null,
      );
      if (operation) {
        operation[BUCKET.minute] = 0;
        finance.archive.operation = operation;
      }
      finance.archive.operationFrom = Number.isFinite(archive.operationFrom)
        ? archive.operationFrom : null;
      finance.archive.operationTo = Number.isFinite(archive.operationTo)
        ? archive.operationTo : null;
    }
    pruneBuckets(finance);
    if (Array.isArray(raw.loans)) {
      const seen = new Set();
      for (const entry of raw.loans) {
        const loan = sanitizeLoan(entry);
        if (!loan || seen.has(loan.id)) continue;
        seen.add(loan.id);
        finance.loans.push(loan);
        if (finance.loans.length >= FINANCE_CONFIG.credit.maxActiveLoans) break;
      }
    }
    if (Array.isArray(raw.settledLoans)) {
      for (const entry of raw.settledLoans) {
        if (!entry || typeof entry !== 'object' || !loanTierById(entry.tierId)) continue;
        finance.settledLoans.push({
          id: String(entry.id ?? '').slice(0, 64),
          tierId: entry.tierId,
          principal: money(entry.principal),
          totalPaid: money(entry.totalPaid),
          settledAt: Number.isFinite(entry.settledAt) ? entry.settledAt : now,
          lateInstallments: clamp(Math.round(finite(entry.lateInstallments)), 0, 60),
        });
      }
      finance.settledLoans = finance.settledLoans
        .slice(-FINANCE_CONFIG.history.maxSettledLoans);
    }
    if (Array.isArray(raw.reserves)) {
      const seen = new Set();
      for (const entry of raw.reserves) {
        if (!entry || typeof entry !== 'object') continue;
        const id = typeof entry.id === 'string' && entry.id ? entry.id : null;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        finance.reserves.push({
          id: id.slice(0, 64),
          name: String(entry.name ?? 'Reserva').slice(0, 60) || 'Reserva',
          goal: clamp(money(entry.goal), FINANCE_CONFIG.reserves.minGoal,
            FINANCE_CONFIG.reserves.maxGoal),
          amount: money(entry.amount),
          createdAt: Number.isFinite(entry.createdAt) ? entry.createdAt : now,
          goalReachedAt: Number.isFinite(entry.goalReachedAt) ? entry.goalReachedAt : null,
        });
        if (finance.reserves.length >= FINANCE_CONFIG.reserves.maxReserves) break;
      }
    }
    if (Array.isArray(raw.investments)) {
      for (const entry of raw.investments) {
        if (!entry || typeof entry !== 'object' || !Number.isFinite(entry.t)) continue;
        finance.investments.push({
          id: String(entry.id ?? '').slice(0, 64),
          t: entry.t,
          category: FINANCE_CATEGORY_IDS.has(entry.category) ? entry.category : 'outros',
          label: String(entry.label ?? 'Investimento').slice(0, 120),
          cost: money(entry.cost),
        });
      }
      finance.investments = finance.investments
        .slice(-FINANCE_CONFIG.history.maxInvestments);
    }
    finance.creditBlockedUntil = Number.isFinite(raw.creditBlockedUntil)
      ? Math.max(0, raw.creditBlockedUntil) : 0;
    if (raw.stats && typeof raw.stats === 'object') {
      for (const key of Object.keys(finance.stats)) {
        finance.stats[key] = key.startsWith('total') || key.startsWith('reserveD')
          ? money(raw.stats[key])
          : clamp(Math.round(finite(raw.stats[key])), 0, 1e12);
      }
    }
  }
  state.finance = finance;
  // Invariante: reservado nunca passa do saldo real.
  drawReserveForObligations(state);
  return finance;
}
