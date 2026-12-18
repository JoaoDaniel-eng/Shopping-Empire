// ─────────────────────────────────────────────────────────────────────────────
// Sistema financeiro avançado (Etapa 19) — lógica pura e testável.
//
// Aprimora o livro-caixa existente, sem substituir nada: receita/despesa
// contínua continua nascendo em economy.js (accrueEconomy) e cada real é
// contado uma vez. Aqui moram:
// - limite de crédito e empréstimos (portes, juros pelo desempenho,
//   parcelas em tempo de jogo, antecipação/quitação sem duplicar,
//   atraso com mora limitada e bloqueio temporário — sem falência);
// - reservas com objetivo (dinheiro separado do saldo gastável);
// - saúde financeira com fatores visíveis e recomendações acionáveis;
// - relatórios por período a partir dos baldes reais registrados
//   (financeCore.js) + rentabilidade por loja/setor do computeEconomy;
// - oportunidades de investimento calculadas do estado real, ligadas às
//   melhorias que já existem (projeção honesta, sem bônus paralelo).
// ─────────────────────────────────────────────────────────────────────────────

import {
  FINANCE_CONFIG, financeCategoryLabel, loanTierById,
} from '../data/financeConfig.js';
import { STORE_CATALOG, storeDefById } from '../data/catalog.js';
import { CAMPAIGNS } from '../data/marketingConfig.js';
import {
  computeEconomy, estimateCandidate, ledgerTotals, projectStoreChange,
} from './economy.js';
import {
  BUCKET, BUCKET_LENGTH, bucketTotals, drawReserveForObligations, ensureFinanceState,
  recordFinanceEvent, reservedTotal, spendableMoney,
} from './financeCore.js';
import { effectiveMallLevel } from './progression.js';
import { levelUpgradeCost } from './upgrades.js';
import { parkingTrackStates } from './parking.js';
import { expansionReport } from './expansion.js';
import { architectureTrackStates, floorUnlockStatus } from './floors.js';
import { catalogWithStatus } from './construction.js';

export {
  ensureFinanceState, recordFinanceEvent, reservedTotal, spendableMoney,
} from './financeCore.js';

const round2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const finite = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const fail = (reason, message, extra = {}) => ({ ok: false, reason, message, ...extra });

// ── Dívida atual ────────────────────────────────────────────────────────────

export function loanRemaining(loan) {
  return round2(Math.max(0, finite(loan.totalDue) - finite(loan.paidAmount)));
}

export function totalDebt(state) {
  return round2((state.finance?.loans ?? [])
    .reduce((sum, loan) => sum + loanRemaining(loan), 0));
}

/** Parcelas por minuto de jogo somadas (comprometimento da receita). */
export function installmentPerMin(state) {
  const every = FINANCE_CONFIG.installmentEveryMinutes;
  return round2((state.finance?.loans ?? []).reduce((sum, loan) => {
    const remainingInstallments = Math.max(
      1, loan.installments - loan.paidInstallments,
    );
    const next = Math.min(loan.installmentAmount, loanRemaining(loan));
    return sum + (remainingInstallments > 0 ? next / every : 0);
  }, 0) * 100) / 100;
}

export function nextInstallment(state) {
  const loans = state.finance?.loans ?? [];
  if (!loans.length) return null;
  const loan = [...loans].sort((a, b) => a.nextDueAt - b.nextDueAt)[0];
  return {
    loanId: loan.id,
    tierId: loan.tierId,
    amount: round2(Math.min(loan.installmentAmount, loanRemaining(loan))),
    dueAt: loan.nextDueAt,
    overdue: Boolean(loan.overdueSince),
    overdueSince: loan.overdueSince,
  };
}

// ── Saúde financeira ────────────────────────────────────────────────────────

/**
 * Nota 0–100 com fatores visíveis, só de dados reais: margem líquida,
 * comprometimento com parcelas, dívida × limite, cobertura de caixa,
 * cobertura de reserva e atrasos. Sem dívida e com margem boa, o
 * shopping nasce saudável; dívida pesada/atraso derruba a nota.
 */
export function financialHealth(state, report = null, now = Date.now()) {
  const econ = report ?? computeEconomy(state);
  const t = econ.totals;
  const finance = ensureFinanceState(state, now);
  const debt = totalDebt(state);
  const perMin = installmentPerMin(state);
  const reserved = reservedTotal(state);
  const spendable = spendableMoney(state);
  const overdue = finance.loans.some((loan) => loan.overdueSince);

  const margin = t.grossPerMin > 0 ? t.netPerMin / t.grossPerMin : 0;
  const marginScore = clamp((margin / 0.65) * 100, 0, 100);
  const commitment = t.netPerMin > 0
    ? perMin / t.netPerMin
    : (perMin > 0 ? 2 : 0);
  const commitmentScore = clamp(100 - commitment * 110, 0, 100);
  const cashCoverage = t.expensesPerMin > 0
    ? spendable / t.expensesPerMin : FINANCE_CONFIG.health.cashCoverageTargetMinutes;
  const cashScore = clamp(
    (cashCoverage / FINANCE_CONFIG.health.cashCoverageTargetMinutes) * 100, 0, 100,
  );
  const reserveCoverage = t.expensesPerMin > 0
    ? reserved / t.expensesPerMin : 0;
  const reserveScore = clamp(
    (reserveCoverage / FINANCE_CONFIG.health.reserveCoverageTargetMinutes) * 100, 0, 100,
  );
  const debtScore = debt <= 0
    ? 100
    : clamp(100 - (debt / Math.max(1, Math.abs(t.netPerMin) * 240 + 5000)) * 100, 0, 100);

  let score = marginScore * 0.3 + commitmentScore * 0.25 + cashScore * 0.2
    + reserveScore * 0.1 + debtScore * 0.15;
  if (overdue) score = Math.min(score, 34);
  if (t.netPerMin < 0) score = Math.min(score, 44);
  score = Math.round(clamp(score, 0, 100));

  const { excellentMin, stableMin, attentionMin } = FINANCE_CONFIG.health;
  const label = score >= excellentMin ? 'Excelente'
    : score >= stableMin ? 'Estável'
      : score >= attentionMin ? 'Atenção' : 'Crítico';

  const factors = [
    {
      id: 'margem', label: 'Margem líquida',
      value: `${Math.round(margin * 100)}% da receita bruta`,
      score: Math.round(marginScore),
      detail: t.netPerMin >= 0
        ? 'O shopping lucra no ritmo atual.'
        : 'As despesas passam da receita no ritmo atual.',
    },
    {
      id: 'parcelas', label: 'Comprometimento com parcelas',
      value: perMin > 0
        ? `${Math.round(commitment * 100)}% do lucro/min`
        : 'sem parcelas',
      score: Math.round(commitmentScore),
      detail: perMin > 0
        ? 'Parte do lucro de cada minuto já está comprometida com o banco.'
        : 'Nenhuma parcela pesando no caixa.',
    },
    {
      id: 'caixa', label: 'Cobertura de caixa livre',
      value: `${Math.round(cashCoverage)} min de despesas`,
      score: Math.round(cashScore),
      detail: 'Por quanto tempo o saldo livre pagaria as despesas atuais.',
    },
    {
      id: 'reserva', label: 'Reserva de segurança',
      value: reserved > 0
        ? `${Math.round(reserveCoverage)} min de despesas guardadas`
        : 'nenhuma reserva',
      score: Math.round(reserveScore),
      detail: reserved > 0
        ? 'Dinheiro separado protege o shopping de imprevistos.'
        : 'Separar uma reserva protege contra meses fracos e parcelas.',
    },
    {
      id: 'divida', label: 'Dívida total',
      value: debt > 0 ? `saldo devedor em aberto` : 'sem dívida',
      score: Math.round(debtScore),
      detail: overdue
        ? 'Há parcela atrasada: regularize para liberar novo crédito.'
        : debt > 0
          ? 'Dívida sob controle enquanto as parcelas couberem no lucro.'
          : 'Shopping livre de empréstimos.',
    },
  ];

  const recommendations = [];
  if (overdue) {
    recommendations.push({
      id: 'regularizar-atraso', route: 'emprestimos',
      text: 'Regularize a parcela atrasada: a mora tem teto, mas novo crédito fica bloqueado até pagar.',
    });
  }
  if (t.netPerMin < 0) {
    recommendations.push({
      id: 'margem-negativa', route: 'despesas',
      text: 'O lucro/min está negativo: reveja salários e custos na aba Despesas antes de pegar empréstimo.',
    });
  } else if (commitment > 0.6) {
    recommendations.push({
      id: 'comprometimento-alto', route: 'emprestimos',
      text: 'As parcelas já comem mais de 60% do lucro/min: antecipe ou quite antes de nova dívida.',
    });
  }
  if (reserved <= 0 && spendable > t.expensesPerMin * 60) {
    recommendations.push({
      id: 'criar-reserva', route: 'reservas',
      text: 'Crie uma reserva com objetivo: o dinheiro guardado não é gasto sem querer nas construções.',
    });
  }
  if (cashCoverage < 60 && debt > 0) {
    recommendations.push({
      id: 'caixa-apertado', route: 'relatorios',
      text: 'Caixa livre cobre menos de 1h de despesas: segure obras grandes até o saldo respirar.',
    });
  }
  if (label === 'Excelente' && debt <= 0) {
    recommendations.push({
      id: 'saude-excelente', route: 'investimentos',
      text: 'Saúde excelente e sem dívida: é o momento mais barato para investir ou usar crédito.',
    });
  }
  if (!recommendations.length) {
    recommendations.push({
      id: 'acompanhar', route: 'relatorios',
      text: 'Acompanhe o relatório por período para ver se a margem está subindo.',
    });
  }

  return {
    score, label, factors, recommendations,
    margin, commitment, cashCoverageMinutes: cashCoverage,
    reserveCoverageMinutes: reserveCoverage, overdue, debt,
    installmentPerMin: perMin,
  };
}

// ── Limite de crédito e ofertas ─────────────────────────────────────────────

/**
 * Limite total de dívida pelo desempenho real: capacidade de pagamento
 * (lucro/min) e receita (bruto/min), ajustados por nível e reputação.
 * Saúde em atenção/crítico reduz o limite; atraso bloqueia novo crédito.
 */
export function creditLimit(state, report = null, now = Date.now()) {
  const econ = report ?? computeEconomy(state);
  const t = econ.totals;
  const credit = FINANCE_CONFIG.credit;
  const level = effectiveMallLevel(state);
  const reputation = clamp(finite(state.stats?.reputation), 0, 100);
  const performanceFactor = credit.baseFactor
    + reputation / credit.reputationDivisor
    + Math.min(level - 1, credit.mallLevelCap) * credit.perMallLevel;
  const byNet = Math.max(0, t.netPerMin) * credit.netMinutes;
  const byGross = Math.max(0, t.grossPerMin) * credit.grossMinutes;
  const base = Math.min(byNet, byGross) * performanceFactor;
  const health = financialHealth(state, econ, now);
  const healthFactor = health.label === 'Excelente' ? 1.1
    : health.label === 'Estável' ? 1
      : health.label === 'Atenção' ? 0.75 : 0.45;
  const limit = Math.floor(base * healthFactor / 100) * 100;
  const debt = totalDebt(state);
  return {
    limit,
    debt,
    available: Math.max(0, round2(limit - debt)),
    byNet: round2(byNet),
    byGross: round2(byGross),
    performanceFactor: round2(performanceFactor * 100) / 100,
    healthFactor,
    healthLabel: health.label,
    mallLevel: level,
    reputation: Math.round(reputation),
  };
}

/** Juros efetivos de um porte: saúde e histórico mexem na taxa. */
export function effectiveInterestRate(state, tier, healthLabel) {
  const credit = FINANCE_CONFIG.credit;
  const stats = state.finance?.stats ?? {};
  const healthMultiplier = healthLabel === 'Excelente' ? 0.8
    : healthLabel === 'Estável' ? 1
      : healthLabel === 'Atenção' ? 1.2 : 1.35;
  const discount = Math.min(
    credit.onTimeDiscountCap,
    finite(stats.installmentsPaid) * credit.onTimeDiscountPerInstallment,
  );
  const penalty = Math.min(
    credit.latePenaltyCap,
    finite(stats.installmentsLate) * credit.latePenaltyPerInstallment,
  );
  return clamp(tier.interestRate * healthMultiplier - discount + penalty, 0.01, 0.6);
}

/** Ofertas de empréstimo calculadas do estado atual (sem contratar nada). */
export function loanOffers(state, report = null, now = Date.now()) {
  const finance = ensureFinanceState(state, now);
  const econ = report ?? computeEconomy(state);
  const creditInfo = creditLimit(state, econ, now);
  const health = financialHealth(state, econ, now);
  const overdue = finance.loans.some((loan) => loan.overdueSince);
  const blockedUntil = finite(finance.creditBlockedUntil);
  const currentPerMin = installmentPerMin(state);
  const commitmentCap = Math.max(
    econ.totals.netPerMin, econ.totals.grossPerMin * 0.25, 0,
  ) * FINANCE_CONFIG.credit.maxInstallmentShareOfNet;

  return FINANCE_CONFIG.loanTiers.map((tier) => {
    const rate = effectiveInterestRate(state, tier, health.label);
    // O limite vale para o custo total (principal + juros): a dívida
    // assumida nunca passa do limite de crédito calculado.
    const amount = Math.floor(
      Math.min(
        creditInfo.limit * tier.limitFraction,
        creditInfo.available / (1 + rate),
      ) / 100,
    ) * 100;
    const interestAmount = round2(amount * rate);
    const totalDue = round2(amount + interestAmount);
    const installmentAmount = tier.installments > 0
      ? round2(totalDue / tier.installments) : totalDue;
    const perMin = installmentAmount / FINANCE_CONFIG.installmentEveryMinutes;
    let blockedReason = null;
    if (overdue) blockedReason = 'Parcela atrasada: regularize antes de novo crédito.';
    else if (now < blockedUntil) {
      blockedReason = `Novo crédito liberado em ${Math.ceil((blockedUntil - now) / 60000)} min de jogo (após o atraso).`;
    } else if (finance.loans.length >= FINANCE_CONFIG.credit.maxActiveLoans) {
      blockedReason = `Limite de ${FINANCE_CONFIG.credit.maxActiveLoans} empréstimos ativos atingido.`;
    } else if (amount < FINANCE_CONFIG.credit.minLoanAmount) {
      blockedReason = 'Limite de crédito atual baixo demais para este porte: aumente receita/lucro, nível ou reputação.';
    } else if (currentPerMin + perMin > commitmentCap && commitmentCap > 0) {
      blockedReason = 'As parcelas passariam do comprometimento seguro do lucro/min.';
    }
    return {
      tierId: tier.id,
      label: tier.label,
      description: tier.description,
      amount,
      interestRate: rate,
      baseInterestRate: tier.interestRate,
      interestAmount,
      totalDue,
      installments: tier.installments,
      installmentAmount,
      installmentEveryMinutes: FINANCE_CONFIG.installmentEveryMinutes,
      durationMinutes: tier.installments * FINANCE_CONFIG.installmentEveryMinutes,
      installmentPerMin: round2(perMin * 100) / 100,
      commitmentShare: econ.totals.netPerMin > 0
        ? perMin / econ.totals.netPerMin : null,
      // Valor limitado pelo crédito livre (custo total no teto): a UI
      // explica por que um porte maior pode receber menos agora.
      cappedByAvailable: creditInfo.available / (1 + rate)
        < creditInfo.limit * tier.limitFraction,
      available: !blockedReason,
      blockedReason,
    };
  });
}

/** Contrata um empréstimo: credita o principal uma única vez. */
export function takeLoan(state, tierId, now = Date.now(), report = null) {
  const finance = ensureFinanceState(state, now);
  const tier = loanTierById(tierId);
  if (!tier) return fail('porte-invalido', 'Porte de empréstimo desconhecido.');
  const offer = loanOffers(state, report, now).find((o) => o.tierId === tierId);
  if (!offer?.available) {
    return fail('credito-bloqueado', offer?.blockedReason ?? 'Crédito indisponível agora.', { offer });
  }
  const loan = {
    id: `emprestimo-${finance.nextSeq}`,
    tierId,
    principal: offer.amount,
    interestRate: offer.interestRate,
    interestAmount: offer.interestAmount,
    totalDue: offer.totalDue,
    installments: offer.installments,
    installmentAmount: offer.installmentAmount,
    paidInstallments: 0,
    paidAmount: 0,
    takenAt: now,
    nextDueAt: now + FINANCE_CONFIG.installmentEveryMinutes * 60000,
    overdueSince: null,
    lateFeeCharged: false,
    lateCharges: 0,
    lateInstallments: 0,
  };
  finance.nextSeq += 1;
  finance.loans.push(loan);
  state.stats.money = round2(finite(state.stats.money) + loan.principal);
  if (state.economy) {
    state.economy.totalLoanReceived = round2(
      finite(state.economy.totalLoanReceived) + loan.principal,
    );
  }
  finance.stats.loansTaken += 1;
  finance.stats.totalBorrowed = round2(
    finite(finance.stats.totalBorrowed) + loan.principal,
  );
  recordFinanceEvent(state, {
    category: 'emprestimos',
    label: `${tier.label} contratado (${loan.installments} parcelas)`,
    amount: loan.principal,
    now,
  });
  return { ok: true, loan, offer };
}

// ── Pagamento de parcelas ───────────────────────────────────────────────────

function settleLoanIfDone(state, loan, now) {
  const finance = state.finance;
  if (loanRemaining(loan) > 0.005 || loan.paidInstallments < loan.installments) {
    return false;
  }
  finance.loans = finance.loans.filter((entry) => entry.id !== loan.id);
  finance.settledLoans.push({
    id: loan.id,
    tierId: loan.tierId,
    principal: loan.principal,
    totalPaid: round2(loan.paidAmount + finite(loan.lateCharges)),
    settledAt: now,
    lateInstallments: loan.lateInstallments ?? 0,
  });
  finance.settledLoans = finance.settledLoans
    .slice(-FINANCE_CONFIG.history.maxSettledLoans);
  finance.stats.loansSettled += 1;
  recordFinanceEvent(state, {
    category: 'emprestimos',
    label: `${loanTierById(loan.tierId)?.label ?? 'Empréstimo'} quitado`,
    amount: 0,
    now,
    neutral: true,
  });
  return true;
}

/**
 * Paga um valor de um empréstimo (parcela, antecipação ou quitação).
 * Nunca paga duas vezes: o valor é limitado ao saldo devedor atual e o
 * empréstimo quitado sai da lista — repetir a chamada não cobra de novo.
 * Parcela é obrigação: pode usar a reserva (que encolhe registrada).
 * Antecipação/quitação voluntária usa só o saldo livre.
 */
export function payLoan(state, loanId, amount, {
  now = Date.now(), voluntary = true, label = null,
} = {}) {
  const finance = ensureFinanceState(state, now);
  const loan = finance.loans.find((entry) => entry.id === loanId);
  if (!loan) return fail('emprestimo-inexistente', 'Empréstimo não encontrado (já quitado?).');
  const remaining = loanRemaining(loan);
  const wanted = round2(clamp(finite(amount), 0, remaining));
  if (wanted <= 0) return fail('valor-invalido', 'Nada a pagar neste empréstimo.');
  const available = voluntary ? spendableMoney(state) : finite(state.stats.money);
  if (available < wanted - 1e-9) {
    return fail(
      'sem-saldo',
      voluntary
        ? 'Saldo livre insuficiente (o dinheiro reservado não entra sem retirar da reserva).'
        : 'Saldo insuficiente para a parcela agora.',
      { missing: round2(wanted - available) },
    );
  }
  state.stats.money = round2(Math.max(0, finite(state.stats.money) - wanted));
  loan.paidAmount = round2(loan.paidAmount + wanted);
  // Juros pagos proporcionalmente (para o livro-caixa e estatísticas).
  const interestShare = loan.totalDue > 0
    ? wanted * (loan.interestAmount / loan.totalDue) : 0;
  finance.stats.totalInterestPaid = round2(
    finite(finance.stats.totalInterestPaid) + interestShare,
  );
  if (state.economy) {
    state.economy.totalLoanPayments = round2(
      finite(state.economy.totalLoanPayments) + wanted,
    );
    state.economy.totalLoanInterest = round2(
      finite(state.economy.totalLoanInterest) + interestShare,
    );
  }
  drawReserveForObligations(state);
  recordFinanceEvent(state, {
    category: 'parcelas',
    label: label ?? `Pagamento do ${loanTierById(loan.tierId)?.label.toLowerCase() ?? 'empréstimo'}`,
    amount: -wanted,
    now,
  });
  const settled = settleLoanIfDone(state, loan, now);
  return { ok: true, loan, paid: wanted, remaining: loanRemaining(loan), settled };
}

/** Antecipa a próxima parcela (ou quita, se for a última). */
export function payNextInstallmentEarly(state, loanId, now = Date.now()) {
  const finance = ensureFinanceState(state, now);
  const loan = finance.loans.find((entry) => entry.id === loanId);
  if (!loan) return fail('emprestimo-inexistente', 'Empréstimo não encontrado (já quitado?).');
  // Última parcela paga o saldo inteiro (inclui multa/mora acumuladas),
  // para o empréstimo nunca ficar ativo só com o resíduo do atraso.
  const amount = loan.paidInstallments >= loan.installments - 1
    ? loanRemaining(loan)
    : round2(Math.min(loan.installmentAmount, loanRemaining(loan)));
  const wasOverdue = Boolean(loan.overdueSince);
  const result = payLoan(state, loanId, amount, {
    now,
    voluntary: true,
    label: wasOverdue
      ? 'Parcela atrasada regularizada'
      : `Parcela ${loan.paidInstallments + 1}/${loan.installments} antecipada`,
  });
  if (!result.ok) return result;
  loan.paidInstallments = Math.min(loan.installments, loan.paidInstallments + 1);
  if (wasOverdue) {
    loan.overdueSince = null;
    loan.lateFeeCharged = false;
    finance.creditBlockedUntil = Math.max(
      finite(finance.creditBlockedUntil),
      now + FINANCE_CONFIG.credit.creditCooldownAfterLateMinutes * 60000,
    );
  } else {
    finance.stats.installmentsPaid += 1;
  }
  // Antecipar empurra o próximo vencimento (não cobra duas vezes no prazo).
  loan.nextDueAt = Math.max(loan.nextDueAt, now)
    + FINANCE_CONFIG.installmentEveryMinutes * 60000;
  settleLoanIfDone(state, loan, now);
  return { ...result, settled: !finance.loans.some((entry) => entry.id === loanId) };
}

/** Quita o empréstimo inteiro com o saldo livre. */
export function settleLoan(state, loanId, now = Date.now()) {
  const finance = ensureFinanceState(state, now);
  const loan = finance.loans.find((entry) => entry.id === loanId);
  if (!loan) return fail('emprestimo-inexistente', 'Empréstimo não encontrado (já quitado?).');
  const remaining = loanRemaining(loan);
  const wasOverdue = Boolean(loan.overdueSince);
  const result = payLoan(state, loanId, remaining, {
    now, voluntary: true, label: 'Quitação antecipada do empréstimo',
  });
  if (!result.ok) return result;
  loan.paidInstallments = loan.installments;
  if (wasOverdue) {
    finance.creditBlockedUntil = Math.max(
      finite(finance.creditBlockedUntil),
      now + FINANCE_CONFIG.credit.creditCooldownAfterLateMinutes * 60000,
    );
  }
  settleLoanIfDone(state, loan, now);
  return { ...result, settled: true };
}

/**
 * Tick financeiro: debita parcelas vencidas automaticamente. Se faltar
 * saldo, a parcela atrasa com multa + mora limitada, novo crédito é
 * bloqueado e NENHUMA loja fecha (sem falência). Idempotente no mesmo
 * instante: parcela paga sai do caminho e não é cobrada de novo.
 * Devolve avisos para a interface (sem spam: um por evento real).
 */
export function syncFinance(state, now = Date.now()) {
  const finance = ensureFinanceState(state, now);
  const notices = [];
  let changed = false;
  for (const loan of [...finance.loans]) {
    // Várias parcelas podem ter vencido durante a ausência: processa em
    // ordem, cada uma uma única vez.
    let guard = 0;
    while (finance.loans.includes(loan)
      && loan.nextDueAt <= now
      && loan.paidInstallments < loan.installments
      && guard < loan.installments + 2) {
      guard += 1;
      // Última parcela inclui multa/mora no saldo (nada fica pendurado).
      const amount = loan.paidInstallments >= loan.installments - 1
        ? loanRemaining(loan)
        : round2(Math.min(loan.installmentAmount, loanRemaining(loan)));
      if (amount <= 0) break;
      if (finite(state.stats.money) >= amount - 1e-9) {
        const wasOverdue = Boolean(loan.overdueSince);
        const result = payLoan(state, loan.id, amount, {
          now,
          voluntary: false,
          label: wasOverdue
            ? 'Parcela atrasada debitada'
            : `Parcela ${loan.paidInstallments + 1}/${loan.installments} do empréstimo`,
        });
        if (!result.ok) break;
        loan.paidInstallments = Math.min(loan.installments, loan.paidInstallments + 1);
        if (wasOverdue) {
          loan.overdueSince = null;
          loan.lateFeeCharged = false;
          finance.creditBlockedUntil = Math.max(
            finite(finance.creditBlockedUntil),
            now + FINANCE_CONFIG.credit.creditCooldownAfterLateMinutes * 60000,
          );
          notices.push({
            kind: 'parcela-regularizada', loanId: loan.id, amount,
            text: `Parcela atrasada regularizada: −${amount.toLocaleString('pt-BR')} debitados. Novo crédito liberado em ${FINANCE_CONFIG.credit.creditCooldownAfterLateMinutes} min de jogo.`,
          });
        } else {
          finance.stats.installmentsPaid += 1;
          notices.push({
            kind: 'parcela-paga', loanId: loan.id, amount,
            text: `Parcela do empréstimo debitada: −${amount.toLocaleString('pt-BR')} (${loan.paidInstallments}/${loan.installments}).`,
          });
        }
        loan.nextDueAt += FINANCE_CONFIG.installmentEveryMinutes * 60000;
        changed = true;
        settleLoanIfDone(state, loan, now);
      } else {
        // Atraso: multa única por parcela + mora por período com teto.
        // A cobrança entra no saldo devedor (totalDue), nunca negativa.
        if (!loan.overdueSince) {
          loan.overdueSince = loan.nextDueAt;
          loan.lateInstallments = (loan.lateInstallments ?? 0) + 1;
          finance.stats.installmentsLate += 1;
          notices.push({
            kind: 'parcela-atrasada', loanId: loan.id, amount,
            text: 'Parcela do empréstimo atrasada por falta de saldo. Nenhuma loja fecha: a mora tem teto e novo crédito fica bloqueado até regularizar.',
          });
          changed = true;
        }
        const credit = FINANCE_CONFIG.credit;
        let charges = 0;
        if (!loan.lateFeeCharged) {
          charges += round2(amount * credit.lateFeeRate);
          loan.lateFeeCharged = true;
        }
        const overdueMinutes = Math.max(0, (now - loan.overdueSince) / 60000);
        const periods = Math.floor(overdueMinutes / credit.lateInterestPeriodMinutes);
        const moraTarget = Math.min(
          amount * credit.lateInterestCapRate,
          amount * credit.lateInterestRatePerPeriod * periods,
        );
        const moraAlready = Math.max(
          0, finite(loan.lateCharges) - amount * credit.lateFeeRate,
        );
        if (moraTarget > moraAlready) charges += round2(moraTarget - moraAlready);
        if (charges > 0) {
          loan.totalDue = round2(loan.totalDue + charges);
          loan.interestAmount = round2(loan.interestAmount + charges);
          loan.lateCharges = round2(finite(loan.lateCharges) + charges);
          recordFinanceEvent(state, {
            category: 'parcelas',
            label: 'Multa/juros de mora da parcela atrasada (entrou no saldo devedor)',
            amount: 0,
            now,
            neutral: true,
          });
          changed = true;
        }
        break; // espera saldo: tenta de novo no próximo tick
      }
    }
  }
  return { changed, notices };
}

// ── Reservas ────────────────────────────────────────────────────────────────

/** Cria uma reserva com objetivo (pode já nascer com um depósito). */
export function createReserve(state, { name, goal, deposit = 0 } = {}, now = Date.now()) {
  const finance = ensureFinanceState(state, now);
  if (finance.reserves.length >= FINANCE_CONFIG.reserves.maxReserves) {
    return fail('limite-reservas', `Limite de ${FINANCE_CONFIG.reserves.maxReserves} reservas atingido.`);
  }
  const cleanGoal = round2(clamp(
    finite(goal), FINANCE_CONFIG.reserves.minGoal, FINANCE_CONFIG.reserves.maxGoal,
  ));
  if (!(cleanGoal >= FINANCE_CONFIG.reserves.minGoal)) {
    return fail('objetivo-invalido', 'Defina um objetivo válido para a reserva.');
  }
  const initial = round2(clamp(finite(deposit), 0, spendableMoney(state)));
  const reserve = {
    id: `reserva-${finance.nextSeq}`,
    name: String(name ?? 'Reserva').trim().slice(0, 60) || 'Reserva',
    goal: cleanGoal,
    amount: 0,
    createdAt: now,
    goalReachedAt: null,
  };
  finance.nextSeq += 1;
  finance.reserves.push(reserve);
  finance.stats.reservesCreated += 1;
  recordFinanceEvent(state, {
    category: 'reservas', label: `Reserva "${reserve.name}" criada`,
    amount: 0, now, neutral: true,
  });
  if (initial > 0) depositReserve(state, reserve.id, initial, now);
  return { ok: true, reserve };
}

/** Guarda dinheiro livre na reserva (o saldo total não muda). */
export function depositReserve(state, reserveId, amount, now = Date.now()) {
  const finance = ensureFinanceState(state, now);
  const reserve = finance.reserves.find((entry) => entry.id === reserveId);
  if (!reserve) return fail('reserva-inexistente', 'Reserva não encontrada.');
  const value = round2(finite(amount));
  if (value <= 0) return fail('valor-invalido', 'Informe um valor positivo para guardar.');
  if (value > spendableMoney(state) + 1e-9) {
    return fail('sem-saldo-livre', 'Saldo livre insuficiente para guardar esse valor.');
  }
  reserve.amount = round2(reserve.amount + value);
  finance.stats.reserveDeposits = round2(finite(finance.stats.reserveDeposits) + value);
  let goalReached = false;
  if (reserve.amount >= reserve.goal && !reserve.goalReachedAt) {
    reserve.goalReachedAt = now;
    finance.stats.reserveGoalsReached += 1;
    goalReached = true;
  }
  recordFinanceEvent(state, {
    category: 'reservas',
    label: `Guardado na reserva "${reserve.name}"`,
    amount: -value, now, neutral: true,
  });
  return { ok: true, reserve, deposited: value, goalReached };
}

/** Retira da reserva de volta ao saldo livre (total não muda). */
export function withdrawReserve(state, reserveId, amount = null, now = Date.now()) {
  const finance = ensureFinanceState(state, now);
  const reserve = finance.reserves.find((entry) => entry.id === reserveId);
  if (!reserve) return fail('reserva-inexistente', 'Reserva não encontrada.');
  const value = round2(amount === null ? reserve.amount : clamp(finite(amount), 0, reserve.amount));
  if (value <= 0) return fail('valor-invalido', 'Nada para retirar desta reserva.');
  reserve.amount = round2(reserve.amount - value);
  if (reserve.amount < reserve.goal) reserve.goalReachedAt = null;
  finance.stats.reserveWithdrawals = round2(
    finite(finance.stats.reserveWithdrawals) + value,
  );
  recordFinanceEvent(state, {
    category: 'reservas',
    label: `Retirado da reserva "${reserve.name}"`,
    amount: value, now, neutral: true,
  });
  return { ok: true, reserve, withdrawn: value };
}

/** Encerra a reserva devolvendo o guardado ao saldo livre. */
export function closeReserve(state, reserveId, now = Date.now()) {
  const finance = ensureFinanceState(state, now);
  const reserve = finance.reserves.find((entry) => entry.id === reserveId);
  if (!reserve) return fail('reserva-inexistente', 'Reserva não encontrada.');
  const returned = reserve.amount;
  finance.reserves = finance.reserves.filter((entry) => entry.id !== reserveId);
  recordFinanceEvent(state, {
    category: 'reservas',
    label: `Reserva "${reserve.name}" encerrada (valor voltou ao saldo livre)`,
    amount: returned, now, neutral: true,
  });
  return { ok: true, returned };
}

// ── Histórico e relatórios por período ──────────────────────────────────────

export const REPORT_PERIODS = Object.freeze([
  Object.freeze({ id: '10min', label: 'Últimos 10 min', minutes: 10 }),
  Object.freeze({ id: '60min', label: 'Última hora de jogo', minutes: 60 }),
  Object.freeze({ id: 'tudo', label: 'Desde o início do histórico', minutes: null }),
]);

function bucketsInRange(state, fromMs, toMs) {
  const finance = state.finance;
  const rows = [];
  const include = (bucket, spanMinutes) => {
    const start = bucket[BUCKET.minute] * 60000;
    const end = start + spanMinutes * 60000;
    if (end <= fromMs || start >= toMs) return;
    // Balde parcialmente dentro do período entra proporcionalmente.
    const overlap = Math.min(end, toMs) - Math.max(start, fromMs);
    const share = clamp(overlap / (spanMinutes * 60000), 0, 1);
    const scaled = bucket.map((value, index) => (
      index === BUCKET.minute || index === BUCKET.moneyEnd ? value : value * share
    ));
    rows.push({ bucket: scaled, start, spanMinutes });
  };
  for (const bucket of finance.hourBuckets) include(bucket, 60);
  for (const bucket of finance.buckets) include(bucket, 1);
  return rows.sort((a, b) => a.start - b.start);
}

function sumBuckets(rows) {
  const total = new Array(BUCKET_LENGTH).fill(0);
  for (const { bucket } of rows) {
    for (let i = 1; i < total.length; i++) {
      if (i === BUCKET.moneyEnd) {
        if (bucket[i] > 0) total[i] = bucket[i];
      } else total[i] += bucket[i];
    }
  }
  return total;
}

/**
 * Relatório de um período a partir dos baldes reais registrados.
 * `tudo` inclui também os totais arquivados. Comparação = período
 * anterior de mesmo tamanho (quando há dados dele).
 */
export function periodReport(state, periodId = '60min', now = Date.now()) {
  const finance = ensureFinanceState(state, now);
  const period = REPORT_PERIODS.find((p) => p.id === periodId) ?? REPORT_PERIODS[1];
  const fromMs = period.minutes === null
    ? finance.startedAt
    : now - period.minutes * 60000;
  const rows = bucketsInRange(state, fromMs, now + 1);
  const total = sumBuckets(rows);
  if (period.minutes === null) {
    const archived = finance.archive.operation;
    for (let i = 1; i < BUCKET_LENGTH; i++) {
      if (i !== BUCKET.moneyEnd) total[i] += finite(archived[i]);
    }
  }
  const totals = bucketTotals(total);
  const detail = {
    sales: round2(total[BUCKET.sales]),
    rent: round2(total[BUCKET.rent]),
    parking: round2(total[BUCKET.parking]),
    attraction: round2(total[BUCKET.attraction]),
    storeRevenue: round2(total[BUCKET.sales] - total[BUCKET.attraction]),
    salaries: round2(total[BUCKET.salaries]),
    maintenance: round2(total[BUCKET.maintenance]),
    operational: round2(total[BUCKET.operational]),
    mobilityRevenue: round2(total[BUCKET.mobilityRevenue] ?? 0),
    mobilityCost: round2(total[BUCKET.mobilityCost] ?? 0),
    discreteIn: totals.discreteIn,
    discreteOut: totals.discreteOut,
    revenue: totals.revenue,
    expenses: totals.expenses,
    operatingNet: totals.operatingNet,
    net: totals.net,
    margin: totals.revenue > 0 ? totals.operatingNet / totals.revenue : 0,
    moneyEnd: total[BUCKET.moneyEnd] || null,
  };
  // Série para o gráfico: agrupa os baldes em até 24 barras reais.
  const series = [];
  if (rows.length) {
    const groupSize = Math.max(1, Math.ceil(rows.length / 24));
    for (let i = 0; i < rows.length; i += groupSize) {
      const group = rows.slice(i, i + groupSize);
      const sums = bucketTotals(sumBuckets(group));
      series.push({
        t: group[0].start,
        revenue: sums.revenue,
        expenses: sums.expenses,
        net: sums.net,
        moneyEnd: sumBuckets(group)[BUCKET.moneyEnd] || null,
      });
    }
  }
  let comparison = null;
  if (period.minutes !== null) {
    const prevRows = bucketsInRange(
      state, fromMs - period.minutes * 60000, fromMs,
    );
    if (prevRows.length) {
      const prev = bucketTotals(sumBuckets(prevRows));
      comparison = {
        revenue: prev.revenue, expenses: prev.expenses, net: prev.net,
        revenueDelta: round2(totals.revenue - prev.revenue),
        netDelta: round2(totals.net - prev.net),
      };
    }
  }
  const hasData = rows.length > 0
    || (period.minutes === null && finance.archive.operationTo !== null);
  return {
    periodId: period.id, label: period.label, fromMs, toMs: now,
    hasData, detail, series, comparison,
    startedAt: finance.startedAt,
  };
}

/**
 * Histórico filtrável: eventos discretos + agregados de operação por
 * balde (receitas/salários/etc. entram como linhas do período, sem
 * inventar lançamento por lançamento). Mais recentes primeiro.
 */
export function financeHistory(state, {
  category = 'todas', periodId = 'tudo', limit = 80, now = Date.now(),
} = {}) {
  const finance = ensureFinanceState(state, now);
  const period = REPORT_PERIODS.find((p) => p.id === periodId);
  const fromMs = period?.minutes ? now - period.minutes * 60000 : 0;
  const entries = [];
  for (const event of finance.events) {
    if (event.t < fromMs) continue;
    if (category !== 'todas' && event.category !== category) continue;
    entries.push({ ...event, kind: 'evento' });
  }
  const operationCategories = {
    receitas: (b) => b[BUCKET.sales] - b[BUCKET.attraction] + b[BUCKET.rent],
    atracoes: (b) => b[BUCKET.attraction],
    estacionamento: (b) => b[BUCKET.parking],
    salarios: (b) => -b[BUCKET.salaries],
    manutencao: (b) => -b[BUCKET.maintenance],
    operacional: (b) => -b[BUCKET.operational],
    mobilidade: (b) => (b[BUCKET.mobilityRevenue] ?? 0) - (b[BUCKET.mobilityCost] ?? 0),
  };
  const wanted = category === 'todas'
    ? Object.keys(operationCategories)
    : (operationCategories[category] ? [category] : []);
  if (wanted.length) {
    // Agrega a operação em blocos de 10 minutos para a lista respirar.
    const blockMs = 10 * 60000;
    const blocks = new Map();
    for (const { bucket, start } of bucketsInRange(state, fromMs, now + 1)) {
      const key = Math.floor(start / blockMs) * blockMs;
      const row = blocks.get(key) ?? new Array(bucket.length).fill(0);
      for (let i = 1; i < bucket.length; i++) {
        if (i !== BUCKET.moneyEnd) row[i] += bucket[i];
      }
      blocks.set(key, row);
    }
    for (const [start, bucket] of blocks) {
      for (const cat of wanted) {
        const amount = round2(operationCategories[cat](bucket));
        if (Math.abs(amount) < 0.01) continue;
        entries.push({
          id: `operacao-${cat}-${start}`,
          t: start,
          category: cat,
          label: `${financeCategoryLabel(cat)} (operação do período)`,
          amount,
          kind: 'operacao',
        });
      }
    }
  }
  entries.sort((a, b) => b.t - a.t);
  return {
    entries: entries.slice(0, limit),
    total: entries.length,
    startedAt: finance.startedAt,
    archived: {
      events: finance.archive.eventsArchived,
      before: finance.archive.archivedBefore,
      byCategory: finance.archive.byCategory,
    },
  };
}

/** Rentabilidade por loja e por setor (do computeEconomy real). */
export function profitabilityReport(state, report = null) {
  const econ = report ?? computeEconomy(state);
  const stores = econ.stores.map((store) => ({
    storeId: store.storeId,
    name: store.name,
    category: store.category,
    sectorName: store.sectorName,
    level: store.level,
    revenuePerMin: round2(store.grossPerMin),
    expensesPerMin: round2(store.expensesPerMin),
    netPerMin: round2(store.netPerMin),
    margin: store.grossPerMin > 0 ? store.netPerMin / store.grossPerMin : 0,
    paybackMinutes: store.netPerMin > 0
      ? Math.round(store.cost / store.netPerMin) : null,
  })).sort((a, b) => b.netPerMin - a.netPerMin);
  const sectors = new Map();
  for (const store of econ.stores) {
    const key = store.sectorName ?? 'Praça inicial';
    const row = sectors.get(key) ?? {
      sectorName: key, stores: 0, revenuePerMin: 0, expensesPerMin: 0, netPerMin: 0,
    };
    row.stores += 1;
    row.revenuePerMin = round2(row.revenuePerMin + store.grossPerMin);
    row.expensesPerMin = round2(row.expensesPerMin + store.expensesPerMin);
    row.netPerMin = round2(row.netPerMin + store.netPerMin);
    sectors.set(key, row);
  }
  return { stores, sectors: [...sectors.values()].sort((a, b) => b.netPerMin - a.netPerMin) };
}

// ── Oportunidades de investimento (sistemas reais existentes) ───────────────

/**
 * Catálogo de investimentos calculado do estado: cada oportunidade é uma
 * melhoria que já existe no jogo, com custo real, benefício projetado
 * pelo mesmo cálculo da economia e atalho para a tela certa. Nenhum
 * bônus paralelo é criado aqui.
 */
export function investmentOpportunities(state, report = null, now = Date.now()) {
  const econ = report ?? computeEconomy(state);
  const spendable = spendableMoney(state);
  const opportunities = [];
  const payback = (cost, deltaPerMin) => (deltaPerMin > 0.01
    ? Math.round(cost / deltaPerMin) : null);

  // 1) Ampliar a loja com melhor retorno de nível.
  let bestUpgrade = null;
  for (const store of state.stores ?? []) {
    const def = storeDefById(store.typeId);
    if (!def) continue;
    const cost = levelUpgradeCost(def, store.level);
    if (cost === null) continue;
    const projection = projectStoreChange(state, store.id, (clone) => {
      clone.stores.find((s) => s.id === store.id).level += 1;
    });
    const delta = projection.mallNetDeltaPerMin;
    if (!bestUpgrade || payback(cost, delta) < payback(bestUpgrade.cost, bestUpgrade.deltaPerMin)) {
      bestUpgrade = { store, def, cost, deltaPerMin: delta };
    }
  }
  if (bestUpgrade) {
    opportunities.push({
      id: 'ampliar-loja', kind: 'melhorias', route: 'melhorias',
      title: `Ampliar ${bestUpgrade.def.name} para o nível ${bestUpgrade.store.level + 1}`,
      description: 'Nível maior vende mais e atrai mais clientes (mesma projeção da tela de Melhorias).',
      cost: bestUpgrade.cost,
      deltaPerMin: round2(bestUpgrade.deltaPerMin * 100) / 100,
      paybackMinutes: payback(bestUpgrade.cost, bestUpgrade.deltaPerMin),
      canAfford: spendable >= bestUpgrade.cost,
      impact: 'receita e satisfação da loja',
    });
  }

  // 2) Nova loja/atração com melhor payback entre as disponíveis.
  const candidates = [];
  for (const floor of [0, 1, 2, 3]) {
    for (const entry of catalogWithStatus(state, floor)) {
      if (entry.status !== 'disponivel' && entry.status !== 'sem-saldo') continue;
      candidates.push(entry.def);
    }
  }
  const seen = new Set();
  let bestBuild = null;
  for (const def of candidates
    .filter((def) => !seen.has(def.id) && seen.add(def.id))
    .sort((a, b) => a.cost - b.cost)
    .slice(0, 14)) {
    const estimate = estimateCandidate(state, def.id);
    if (!estimate?.estimateLotId) continue;
    const delta = (estimate.mallNetPerMin ?? econ.totals.netPerMin) - econ.totals.netPerMin;
    if (delta <= 0) continue;
    if (!bestBuild || payback(def.cost, delta) < payback(bestBuild.def.cost, bestBuild.deltaPerMin)) {
      bestBuild = { def, deltaPerMin: delta };
    }
  }
  if (bestBuild) {
    opportunities.push({
      id: 'nova-loja', kind: 'construcao', route: 'construir',
      title: `Construir ${bestBuild.def.name}`,
      description: 'Nova fonte de vendas e aluguel; a projeção já desconta a redistribuição de clientes.',
      cost: bestBuild.def.cost,
      deltaPerMin: round2(bestBuild.deltaPerMin * 100) / 100,
      paybackMinutes: payback(bestBuild.def.cost, bestBuild.deltaPerMin),
      canAfford: spendable >= bestBuild.def.cost,
      impact: 'receita, variedade e fluxo',
    });
  }

  // 3) Infraestrutura de estacionamento (próxima trilha mais barata).
  const parking = parkingTrackStates(state)
    .filter((track) => track.nextCost !== null)
    .sort((a, b) => a.nextCost - b.nextCost)[0];
  if (parking) {
    const clone = JSON.parse(JSON.stringify(state));
    clone.parking.tracks[parking.id] = parking.level + 1;
    const delta = computeEconomy(clone).totals.netPerMin - econ.totals.netPerMin;
    opportunities.push({
      id: 'infraestrutura', kind: 'infraestrutura', route: 'infraestrutura',
      title: `${parking.label} nível ${parking.level + 1}`,
      description: parking.benefitText,
      cost: parking.nextCost,
      deltaPerMin: round2(delta * 100) / 100,
      paybackMinutes: payback(parking.nextCost, delta),
      canAfford: spendable >= parking.nextCost && !parking.blockedByDecorations.length,
      impact: 'capacidade de visitantes e receita do estacionamento',
    });
  }

  // 4) Campanha de marketing mais acessível (estimativa pelo bruto atual).
  const campaign = [...CAMPAIGNS].sort((a, b) => a.cost - b.cost)[0];
  if (campaign) {
    const trafficBonus = finite(campaign.trafficBonus);
    const delta = econ.totals.grossPerMin * trafficBonus * 0.6;
    opportunities.push({
      id: 'marketing', kind: 'marketing', route: 'marketing',
      title: `Campanha: ${campaign.name}`,
      description: 'Fluxo temporário de visitantes; o retorno real é medido pela atribuição do marketing.',
      cost: campaign.cost,
      deltaPerMin: round2(delta * 100) / 100,
      paybackMinutes: payback(campaign.cost, delta),
      canAfford: spendable >= campaign.cost,
      impact: 'fluxo e reputação temporários',
      estimate: true,
    });
  }

  // 5) Próximo setor ou andar (capacidade de expansão).
  const level = effectiveMallLevel(state);
  const nextExpansion = expansionReport(state, level)
    .find((entry) => !entry.unlocked);
  if (nextExpansion) {
    const avgNet = econ.stores.length
      ? Math.max(0, econ.totals.storesNetPerMin / econ.stores.length) : 0;
    const delta = avgNet * Math.min(2, nextExpansion.lotCount);
    opportunities.push({
      id: 'expansao', kind: 'construcao', route: 'expansao',
      title: `Desbloquear ${nextExpansion.sector.name}`,
      description: `${nextExpansion.lotCount} lotes novos${nextExpansion.missingLevels ? ` · exige nível ${nextExpansion.expansion.mallLevel}` : ''}. Retorno estimado com 2 lojas no ritmo médio atual.`,
      cost: nextExpansion.expansion.cost,
      deltaPerMin: round2(delta * 100) / 100,
      paybackMinutes: payback(nextExpansion.expansion.cost, delta),
      canAfford: spendable >= nextExpansion.expansion.cost
        && nextExpansion.missingLevels === 0,
      impact: 'capacidade de expansão do complexo',
      estimate: true,
    });
  } else {
    const floorsUnlocked = state.architecture?.floorsUnlocked ?? 0;
    if (floorsUnlocked < 3) {
      const status = floorUnlockStatus(state, floorsUnlocked + 1, level);
      if (status.def) {
        const avgNet = econ.stores.length
          ? Math.max(0, econ.totals.storesNetPerMin / econ.stores.length) : 0;
        const delta = avgNet * 2;
        opportunities.push({
          id: 'andar', kind: 'infraestrutura', route: 'arquitetura',
          title: `Abrir o ${status.label}`,
          description: `${status.lotCount} lotes novos${status.missing.length ? ` · falta ${status.missing.join(', ')}` : ''}.`,
          cost: status.def.cost,
          deltaPerMin: round2(delta * 100) / 100,
          paybackMinutes: payback(status.def.cost, delta),
          canAfford: spendable >= status.def.cost && status.missing.length === 0,
          impact: 'capacidade e prestígio do complexo',
          estimate: true,
        });
      }
    }
  }

  // 6) Arquitetura (circulação/conforto) mais barata pendente.
  const architecture = architectureTrackStates(state)
    .filter((track) => track.nextCost !== null)
    .sort((a, b) => a.nextCost - b.nextCost)[0];
  if (architecture && (state.architecture?.floorsUnlocked ?? 0) > 0) {
    opportunities.push({
      id: 'arquitetura', kind: 'infraestrutura', route: 'arquitetura',
      title: `${architecture.label} nível ${architecture.level + 1}`,
      description: architecture.description,
      cost: architecture.nextCost,
      deltaPerMin: null,
      paybackMinutes: null,
      canAfford: spendable >= architecture.nextCost,
      impact: 'circulação, conforto e satisfação',
    });
  }

  return opportunities.sort((a, b) => {
    const pa = a.paybackMinutes ?? Infinity;
    const pb = b.paybackMinutes ?? Infinity;
    return pa - pb;
  });
}

// ── Relatório completo da central financeira ────────────────────────────────

export function financeCenterReport(state, {
  report = null, now = Date.now(), periodId = '60min',
  historyCategory = 'todas', historyPeriodId = 'tudo', includeOpportunities = true,
} = {}) {
  const finance = ensureFinanceState(state, now);
  const econ = report ?? computeEconomy(state);
  const health = financialHealth(state, econ, now);
  const credit = creditLimit(state, econ, now);
  return {
    money: round2(finite(state.stats.money)),
    spendable: spendableMoney(state),
    reserved: reservedTotal(state),
    totals: econ.totals,
    stores: econ.stores,
    ledger: ledgerTotals(state.economy),
    health,
    credit,
    offers: loanOffers(state, econ, now),
    loans: finance.loans.map((loan) => ({
      ...loan,
      label: loanTierById(loan.tierId)?.label ?? 'Empréstimo',
      remaining: loanRemaining(loan),
      nextInstallmentAmount: loan.paidInstallments >= loan.installments - 1
        ? loanRemaining(loan)
        : round2(Math.min(loan.installmentAmount, loanRemaining(loan))),
      remainingInstallments: loan.installments - loan.paidInstallments,
      overdue: Boolean(loan.overdueSince),
    })),
    settledLoans: [...finance.settledLoans].reverse(),
    nextInstallment: nextInstallment(state),
    debt: totalDebt(state),
    installmentPerMin: installmentPerMin(state),
    reserves: finance.reserves.map((reserve) => ({
      ...reserve,
      progress: reserve.goal > 0 ? clamp(reserve.amount / reserve.goal, 0, 1) : 0,
      missing: round2(Math.max(0, reserve.goal - reserve.amount)),
    })),
    suggestedReserves: FINANCE_CONFIG.reserves.suggestedGoals,
    period: periodReport(state, periodId, now),
    periods: REPORT_PERIODS,
    history: financeHistory(state, {
      category: historyCategory, periodId: historyPeriodId, now,
    }),
    profitability: profitabilityReport(state, econ),
    opportunities: includeOpportunities ? investmentOpportunities(state, econ, now) : [],
    investments: [...finance.investments].reverse().slice(0, 20),
    stats: finance.stats,
    startedAt: finance.startedAt,
    creditBlockedUntil: finance.creditBlockedUntil,
  };
}
