#!/usr/bin/env node
// Régua de balanceamento: sessão típica simulada (ver
// src/systems/sessionSimulation.js). Uso:
//   node scripts/simulate-session.mjs [--minutes=30240] [--loan=medio] [--json]
import { simulateSession } from '../src/systems/sessionSimulation.js';

const args = process.argv.slice(2);
const minutesArg = args.find((a) => a.startsWith('--minutes='));
const maxMinutes = minutesArg ? Number(minutesArg.split('=')[1]) : 60 * 24 * 21;
const loanArg = args.find((a) => a.startsWith('--loan='));
const loanTier = loanArg ? loanArg.split('=')[1] : null;
const result = simulateSession({ maxMinutes, loanTier });

if (args.includes('--json')) {
  const { state, ...rest } = result;
  console.log(JSON.stringify(rest, null, 2));
} else {
  const fmt = (m) => (m >= 1440
    ? `${(m / 1440).toFixed(1)} dias (${m} min)`
    : m >= 60 ? `${(m / 60).toFixed(1)} h (${m} min)` : `${m} min`);
  console.log('Marcos da sessão simulada');
  for (const [id, snap] of Object.entries(result.milestones)) {
    console.log(
      `- ${id}: ${fmt(snap.minute)} · saldo R$ ${snap.money} · `
      + `líquido R$ ${snap.netPerMin}/min · ${snap.stores} estabelecimentos · `
      + `nível ${snap.mallLevel} · reputação ${snap.reputation}`,
    );
  }
  console.log(
    `Maior espera sem decisão: ${result.longestWait.minutes} min `
    + `(${result.longestWait.fromMinute} → ${result.longestWait.toMinute})`,
  );
  console.log(
    `Maior caixa parado: R$ ${result.maxIdleMoney.money} aos `
    + `${result.maxIdleMoney.minute} min `
    + `(~${result.maxIdleMoney.minutesOfProfit} min de lucro)`,
  );
  if (result.loan) {
    console.log(
      `Empréstimo ${result.loan.tierId}: principal R$ ${result.loan.principal} · `
      + `custo total R$ ${result.loan.totalDue} (juros R$ ${result.loan.interestAmount}) · `
      + `${result.loan.installments}x R$ ${result.loan.installmentAmount} · `
      + `pagas ${result.loan.installmentsPaid} · atrasadas ${result.loan.installmentsLate} · `
      + `dívida restante R$ ${result.loan.debtRemaining}`,
    );
  }
  console.log(`Decisões: ${result.decisions.length}`);
  for (const decision of result.decisions.slice(0, 40)) {
    console.log(
      `  ${String(decision.minute).padStart(6)} min · ${decision.label} · `
      + `R$ ${decision.cost}`
      + (decision.paybackMinutes ? ` · payback ~${decision.paybackMinutes} min` : ''),
    );
  }
}
