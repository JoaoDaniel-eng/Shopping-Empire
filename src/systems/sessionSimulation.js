// Simulação determinística de uma sessão típica (etapa de polimento).
//
// Não é um sistema de gameplay nem uma IA escondida: é a régua de
// balanceamento. Um jogador razoável, a cada poucos minutos de jogo,
// resgata recompensas prontas e escolhe a decisão com melhor retorno
// entre construir, contratar, melhorar loja/especial, expandir setor e
// abrir andar — sempre pelas APIs reais dos sistemas, com a mesma
// economia/projeções que a interface mostra. Serve para medir marcos
// (2ª loja, nível 2, primeira expansão, primeira atração, 1º andar),
// paredes de espera e dinheiro parado, antes/depois de ajustes.

import { STORE_CATALOG, lotById, storeDefById } from '../data/catalog.js';
import { EXPANSIONS } from '../data/expansionConfig.js';
import { FLOOR_UNLOCKS } from '../data/floorsConfig.js';
import { isAttractionType } from '../data/entertainmentConfig.js';
import { createInitialState } from '../state/gameState.js';
import {
  buildStore, catalogWithStatus, freeLots,
} from './construction.js';
import {
  accrueEconomy, computeEconomy, estimateCandidate, projectStoreChange,
} from './economy.js';
import { candidatePool, hireCandidate, validateHire } from './staff.js';
import {
  buySpecialUpgrade, levelUpgradeCost, specialUpgradeStates,
  upgradeStoreLevel,
} from './upgrades.js';
import { buyExpansion, expansionStatus } from './expansion.js';
import { buyFloor, floorUnlockStatus } from './floors.js';
import { effectiveMallLevel, syncMallProgression } from './progression.js';
import { syncReputation } from './reputation.js';
import {
  claimMissionReward, missionReport, recordMissionEvent,
} from './missions.js';
import { syncAdministration } from './administration.js';
import { syncOperations } from './operations.js';
import {
  contractOptionsFor, contractRequiredFor,
} from './commercial.js';
import { syncFinance, takeLoan, totalDebt } from './finance.js';
import { spendableMoney } from './financeCore.js';

const round2 = (v) => Math.round(v * 100) / 100;
const round1 = (v) => Math.round(v * 10) / 10;

function snapshot(state, minute, report = computeEconomy(state)) {
  return {
    minute,
    money: round2(state.stats.money),
    netPerMin: round2(report.totals.netPerMin),
    grossPerMin: round2(report.totals.grossPerMin),
    stores: state.stores.length,
    mallLevel: effectiveMallLevel(state),
    reputation: round1(state.reputation?.score ?? state.stats.reputation ?? 0),
    expansions: state.expansionsUnlocked.length,
    floors: state.architecture?.floorsUnlocked ?? 0,
    attractions: state.stores.filter((s) => isAttractionType(s.typeId)).length,
    debt: round2(totalDebt(state)),
  };
}

function claimReady(state, now) {
  const report = computeEconomy(state);
  const missions = missionReport(state, report, new Date(now));
  let claimed = 0;
  const groups = [
    ['main', missions.main],
    ['daily', missions.daily],
    ['achievement', missions.achievements],
    ['level', missions.levelRewards],
  ];
  for (const [kind, entries] of groups) {
    for (const entry of entries) {
      if (entry.status !== 'ready') continue;
      const id = kind === 'level' ? entry.level : entry.id;
      if (claimMissionReward(state, kind, id, report, new Date(now)).ok) claimed += 1;
    }
  }
  return claimed;
}

function nextStructuralGoal(state) {
  const level = effectiveMallLevel(state);
  for (const expansion of EXPANSIONS) {
    if (state.expansionsUnlocked.includes(expansion.id)) continue;
    return {
      kind: 'expansion', id: expansion.id, cost: expansion.cost,
      eligible: level >= expansion.mallLevel,
    };
  }
  for (const floor of FLOOR_UNLOCKS) {
    if ((state.architecture?.floorsUnlocked ?? 0) >= floor.floor) continue;
    const status = floorUnlockStatus(state, floor.floor, level);
    return {
      kind: 'floor', id: floor.floor, cost: floor.cost,
      eligible: status.missing.length === 0,
    };
  }
  return null;
}

/** Candidatos de construção com ganho marginal honesto do shopping. */
function buildCandidates(state) {
  const candidates = [];
  const money = spendableMoney(state);
  const beforeNet = computeEconomy(state).totals.netPerMin;
  for (const floor of [0, 1, 2, 3]) {
    const lots = freeLots(state, floor);
    if (lots.length === 0) continue;
    for (const entry of catalogWithStatus(state, floor)) {
      if (entry.status !== 'disponivel') continue;
      // Marca de prestígio/âncora (Etapa 18): o jogador simulado compara as
      // 3 opções de contrato pela projeção real e soma a instalação ao
      // custo/payback — igual ao fluxo do jogador.
      const options = contractRequiredFor(entry.def.id)
        ? contractOptionsFor(state, entry.def).map((option) => option.id)
        : [null];
      let best = null;
      for (const contractOptionId of options) {
        const fee = contractOptionId
          ? contractOptionsFor(state, entry.def)
            .find((option) => option.id === contractOptionId)?.fee ?? 0
          : 0;
        const totalCost = entry.def.cost + fee;
        if (totalCost > money) continue;
        const estimate = estimateCandidate(
          state, entry.def.id, null, undefined, floor,
          { contractOptionId: contractOptionId ?? undefined },
        );
        if (!estimate?.estimateLotId) continue;
        const delta = (estimate.mallNetPerMin ?? beforeNet) - beforeNet;
        if (delta <= 0) continue;
        const candidate = {
          kind: 'build', typeId: entry.def.id, lotId: estimate.estimateLotId, floor,
          contractOptionId, contractFee: fee,
          label: `Construir ${entry.def.name}${contractOptionId ? ` (contrato ${contractOptionId})` : ''}`,
          cost: totalCost, deltaPerMin: delta,
          paybackMinutes: totalCost / delta,
        };
        if (!best || candidate.paybackMinutes < best.paybackMinutes) best = candidate;
      }
      if (best) candidates.push(best);
    }
  }
  return candidates.sort((a, b) => a.paybackMinutes - b.paybackMinutes);
}

/** Contratar/melhorar: só avaliado quando não há construção prioritária. */
function improvementCandidates(state) {
  const candidates = [];
  const money = spendableMoney(state);
  const report = computeEconomy(state);
  const topStores = [...state.stores]
    .sort((a, b) => (report.stores.find((r) => r.storeId === b.id)?.netPerMin ?? 0)
      - (report.stores.find((r) => r.storeId === a.id)?.netPerMin ?? 0))
    .slice(0, 8);
  const pool = candidatePool(state);
  const seenRoles = new Set();
  const roleCandidates = pool.filter((candidate) => {
    if (seenRoles.has(candidate.role)) return false;
    seenRoles.add(candidate.role);
    return true;
  });
  for (const store of topStores) {
    for (const candidate of roleCandidates) {
      if (candidate.hireCost > money) continue;
      if (!validateHire(state, store.id, candidate.candidateId).ok) continue;
      const projection = projectStoreChange(state, store.id, (clone) => {
        const target = clone.stores.find((s) => s.id === store.id);
        target.staff.push({
          id: `sim-${candidate.candidateId}`, name: candidate.name,
          role: candidate.role, level: candidate.level,
          managerId: candidate.managerId, specialty: candidate.specialty,
          hiredAt: null,
        });
        target.employees = target.staff.length;
      });
      const delta = projection.mallNetDeltaPerMin;
      if (delta > 0) {
        candidates.push({
          kind: 'hire', storeId: store.id, candidateId: candidate.candidateId,
          label: `Contratar ${candidate.role} em ${storeDefById(store.typeId)?.name}`,
          cost: candidate.hireCost, deltaPerMin: delta,
          paybackMinutes: candidate.hireCost / delta,
        });
      }
    }
  }
  for (const store of topStores) {
    const def = storeDefById(store.typeId);
    const cost = levelUpgradeCost(def, store.level);
    if (cost !== null && money >= cost) {
      const projection = projectStoreChange(state, store.id, (clone) => {
        clone.stores.find((s) => s.id === store.id).level += 1;
      });
      const delta = projection.mallNetDeltaPerMin;
      if (delta > 0) {
        candidates.push({
          kind: 'upgrade', storeId: store.id,
          label: `Melhorar ${def.name} para o nível ${store.level + 1}`,
          cost, deltaPerMin: delta, paybackMinutes: cost / delta,
        });
      }
    }
    for (const entry of specialUpgradeStates(state, store)) {
      if (entry.status !== 'disponivel' || entry.cost > money) continue;
      const projection = projectStoreChange(state, store.id, (clone) => {
        const target = clone.stores.find((s) => s.id === store.id);
        target.specialUpgrades = [...(target.specialUpgrades ?? []), entry.special.id];
      });
      const delta = projection.mallNetDeltaPerMin;
      if (delta > 0) {
        candidates.push({
          kind: 'special', storeId: store.id, specialId: entry.special.id,
          label: `${entry.special.name} em ${def.name}`,
          cost: entry.cost, deltaPerMin: delta,
          paybackMinutes: entry.cost / delta,
        });
      }
    }
  }
  return candidates.sort((a, b) => a.paybackMinutes - b.paybackMinutes);
}

function applyDecision(state, decision, now) {
  let result = null;
  if (decision.kind === 'build') {
    result = buildStore(state, decision.typeId, decision.lotId, now, {
      contractOptionId: decision.contractOptionId ?? undefined,
    });
    if (result.ok) {
      recordMissionEvent(state, 'build');
      if (result.contractFee) recordMissionEvent(state, 'contract');
    }
  } else if (decision.kind === 'hire') {
    result = hireCandidate(state, decision.storeId, decision.candidateId, now);
    if (result.ok) recordMissionEvent(state, 'hire', { role: result.employee.role });
  } else if (decision.kind === 'upgrade') {
    result = upgradeStoreLevel(state, decision.storeId);
    if (result.ok) recordMissionEvent(state, 'storeUpgrade');
  } else if (decision.kind === 'special') {
    result = buySpecialUpgrade(state, decision.storeId, decision.specialId);
    if (result.ok) recordMissionEvent(state, 'special');
  }
  return result?.ok ? result : null;
}

/**
 * Roda a sessão simulada. `maxMinutes` de tempo de jogo, decisão a cada
 * `decisionEveryMinutes`. Devolve marcos, decisões, paredes e snapshots.
 */
export function simulateSession({
  maxMinutes = 60 * 24 * 21,
  decisionEveryMinutes = 5,
  startAt = Date.UTC(2026, 11, 18, 12, 0, 0),
  stopAtFloor = true,
  // Etapa 19: 'medio'/'grande'/'pequeno' contrata um empréstimo no início
  // para medir aceleração × custo (parcelas debitadas no tick financeiro).
  loanTier = null,
} = {}) {
  const state = createInitialState(startAt);
  const milestones = {};
  const decisions = [];
  const snapshots = [snapshot(state, 0)];
  let lastDecisionMinute = 0;
  let longestWait = { minutes: 0, fromMinute: 0, toMinute: 0 };
  let maxIdleMoney = { minute: 0, money: 0, netPerMin: 1 };

  const mark = (id, minute) => {
    if (milestones[id]) return;
    milestones[id] = snapshot(state, minute);
  };
  mark('inicio', 0);
  // Etapa 21: praça vazia — o jogador guiado constrói a primeira loja
  // (Café Aurora, R$ 6.000 dos R$ 25.000 iniciais) no minuto zero.
  const firstBuild = buildStore(state, 'cafeteria', 'lote-cafe');
  if (firstBuild.ok) {
    recordMissionEvent(state, 'build', { typeId: 'cafeteria' });
    decisions.push({
      minute: 0, kind: 'build', label: 'Construir Café Aurora (tutorial)',
      cost: 6000, moneyAfter: round2(state.stats.money),
    });
    mark('primeiraLoja', 0);
  }
  let loanInfo = null;
  if (loanTier) {
    const result = takeLoan(state, loanTier, startAt);
    if (result.ok) {
      loanInfo = {
        tierId: loanTier,
        principal: result.loan.principal,
        totalDue: result.loan.totalDue,
        interestAmount: result.loan.interestAmount,
        installments: result.loan.installments,
        installmentAmount: result.loan.installmentAmount,
      };
      decisions.push({
        minute: 0, kind: 'loan',
        label: `Empréstimo ${loanTier} de R$ ${result.loan.principal}`,
        cost: -result.loan.principal,
        moneyAfter: round2(state.stats.money),
      });
    }
  }

  for (let minute = 1; minute <= maxMinutes; minute += 1) {
    const now = startAt + minute * 60000;
    accrueEconomy(state, now);
    syncFinance(state, now); // parcelas vencidas debitam (Etapa 19)
    if (minute % 5 === 0) {
      syncReputation(state, computeEconomy(state), now);
      syncMallProgression(state);
    }
    if (minute % 30 === 0) {
      syncAdministration(state, now);
      syncOperations(state, now);
    }
    if (state.stores.length >= 2) mark('segundaLoja', minute);
    if (state.stores.length >= 3) mark('terceiraLoja', minute);
    if (effectiveMallLevel(state) >= 2) mark('nivel2', minute);
    if (state.expansionsUnlocked.length >= 1) mark('primeiraExpansao', minute);
    if (state.stores.some((s) => isAttractionType(s.typeId))) mark('primeiraAtracao', minute);
    if ((state.architecture?.floorsUnlocked ?? 0) >= 1) mark('primeiroAndar', minute);
    if (stopAtFloor && milestones.primeiroAndar) break;

    if (minute % decisionEveryMinutes !== 0) continue;
    claimReady(state, now);
    syncReputation(state, computeEconomy(state), now);
    syncMallProgression(state);

    // Estrutura primeiro quando o jogador já encheu o espaço ou sobra
    // caixa: expansão/andar abrem decisões novas.
    const goal = nextStructuralGoal(state);
    const freeGround = freeLots(state, 0).length;
    let acted = false;
    if (goal?.eligible && spendableMoney(state) >= goal.cost
      && (freeGround === 0 || spendableMoney(state) >= goal.cost * 1.8
        || (goal.kind === 'floor' && freeGround <= 2))) {
      const result = goal.kind === 'expansion'
        ? buyExpansion(state, goal.id, effectiveMallLevel(state))
        : buyFloor(state, goal.id, effectiveMallLevel(state));
      if (result.ok) {
        recordMissionEvent(state, goal.kind === 'expansion' ? 'expansion' : 'floor');
        decisions.push({
          minute, kind: goal.kind,
          label: goal.kind === 'expansion' ? `Expandir ${goal.id}` : `Abrir ${goal.id}º andar`,
          cost: goal.cost, moneyAfter: round2(state.stats.money),
        });
        acted = true;
      }
    }

    if (!acted) {
      const builds = buildCandidates(state);
      // Guardando para a próxima estrutura elegível, só decisão que se
      // paga rápido e não come a reserva inteira.
      const savingForGoal = goal?.eligible && spendableMoney(state) < goal.cost
        && freeGround === 0;
      // Jogador guiado pelas missões: variedade e lotes ocupados vêm antes
      // de turbinar uma loja só. Depois da praça/setores iniciais, vale o
      // melhor payback entre construir, contratar e melhorar.
      const buildFirst = builds.find((candidate) => candidate.paybackMinutes <= 300
        && (state.stores.length < 8 || freeGround > 0));
      const candidates = buildFirst ? builds : [...builds, ...improvementCandidates(state)]
        .sort((a, b) => a.paybackMinutes - b.paybackMinutes);
      const chosen = buildFirst ?? candidates.find((candidate) => {
        if (candidate.paybackMinutes > 360) return false;
        if (savingForGoal) {
          return candidate.paybackMinutes <= 75
            && candidate.cost <= Math.max(1500, (goal.cost - spendableMoney(state)) * 0.35);
        }
        return true;
      });
      if (chosen && applyDecision(state, chosen, now)) {
        decisions.push({
          minute, kind: chosen.kind, label: chosen.label, cost: chosen.cost,
          deltaPerMin: round2(chosen.deltaPerMin),
          paybackMinutes: round1(chosen.paybackMinutes),
          moneyAfter: round2(state.stats.money),
        });
        if (chosen.kind === 'hire' && chosen.paybackMinutes <= 180) {
          mark('primeiraContratacaoQueSePaga', minute);
        }
        acted = true;
      }
    }

    if (acted) {
      const wait = minute - lastDecisionMinute;
      if (wait > longestWait.minutes) {
        longestWait = { minutes: wait, fromMinute: lastDecisionMinute, toMinute: minute };
      }
      lastDecisionMinute = minute;
    }
    if (minute % 60 === 0) snapshots.push(snapshot(state, minute));
    const report = computeEconomy(state);
    const idleRatio = state.stats.money / Math.max(1, report.totals.netPerMin);
    if (idleRatio > maxIdleMoney.money / Math.max(1, maxIdleMoney.netPerMin)
      && minute > 120) {
      maxIdleMoney = {
        minute, money: round2(state.stats.money),
        netPerMin: round2(report.totals.netPerMin),
        minutesOfProfit: round1(idleRatio),
      };
    }
  }

  const finalMinute = decisions.at(-1)?.minute ?? maxMinutes;
  return {
    milestones,
    decisions,
    snapshots,
    longestWait,
    maxIdleMoney,
    final: snapshot(state, Math.min(maxMinutes, finalMinute)),
    loan: loanInfo ? {
      ...loanInfo,
      settled: (state.finance?.stats?.loansSettled ?? 0) > 0,
      installmentsPaid: state.finance?.stats?.installmentsPaid ?? 0,
      installmentsLate: state.finance?.stats?.installmentsLate ?? 0,
      debtRemaining: round2(totalDebt(state)),
      totalInterestPaid: state.finance?.stats?.totalInterestPaid ?? 0,
    } : null,
    state,
  };
}

export { snapshot as sessionSnapshot };
