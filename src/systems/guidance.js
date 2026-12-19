// ─────────────────────────────────────────────────────────────────────────────
// Orientação do jogador (etapa de polimento): tutorial curto para quem
// começa, guia do próximo objetivo e avisos de descoberta de sistemas.
//
// Este módulo NÃO cria objetivos paralelos: o guia lê a missão principal
// atual (Prompt 08) e os desbloqueios reais já existentes (setores, andares,
// departamentos e atrações). O tutorial avança pela ação real do jogador
// (construir, contratar, melhorar, abrir missões, ver a expansão), salva o
// progresso e nunca aparece para save veterano migrado.
// ─────────────────────────────────────────────────────────────────────────────

import { STORE_CATALOG } from '../data/catalog.js';
import { DEPARTMENTS } from '../data/administrationConfig.js';
import { EXPANSIONS, SECTORS } from '../data/expansionConfig.js';
import { FLOOR_UNLOCKS, floorLabel } from '../data/floorsConfig.js';
import { attractionMetaOf } from '../data/entertainmentConfig.js';
import { brandOf, brandTierOf, isAnchorType } from '../data/commercialConfig.js';
import { inventoryAlerts } from './inventory.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

export const TUTORIAL_SUGGESTED_STORE = 'cafeteria';
export const TUTORIAL_SUGGESTED_LOT = 'lote-cafe';

export const TUTORIAL_STEPS = Object.freeze([
  Object.freeze({
    id: 'abrir-construir',
    title: 'Bem-vindo ao seu terreno! 👋',
    text: 'A praça está vazia esperando você. Toque no botão Construir, destacado aqui embaixo.',
    target: 'construir', action: 'open-build', reviewAction: 'open-build',
  }),
  Object.freeze({
    id: 'escolher-loja',
    title: 'Escolha sua primeira loja ☕',
    text: 'O Café Aurora está destacado no catálogo: barato, rápido e perfeito para começar. Toque no card dele.',
    target: 'construir', action: 'choose-store', reviewAction: 'open-build',
    suggestedStoreId: TUTORIAL_SUGGESTED_STORE,
  }),
  Object.freeze({
    id: 'escolher-lote',
    title: 'Escolha onde ela vai ficar 📍',
    text: 'A câmera voou até a praça e o lote indicado está destacado. Toque nele — ou em outro lote livre, se preferir.',
    target: 'construir', action: 'choose-lot', reviewAction: 'open-build',
    suggestedLotId: TUTORIAL_SUGGESTED_LOT,
  }),
  Object.freeze({
    id: 'confirmar-loja',
    title: 'Confirme a construção 🏗️',
    text: 'Veja a prévia da loja no lote e toque em Confirmar para ela nascer de verdade.',
    target: 'construir', action: 'store-built', reviewAction: 'open-build',
  }),
  Object.freeze({
    id: 'contratar',
    title: 'Reforce a equipe',
    text: 'Em Funcionários, contrate alguém e veja a projeção antes de confirmar.',
    target: 'funcionarios', action: 'staff-hired', reviewAction: 'open-staff',
  }),
  Object.freeze({
    id: 'melhorar',
    title: 'Melhore uma loja',
    text: 'Em Melhorias, suba o nível de uma loja para vender mais.',
    target: 'melhorias', action: 'store-upgraded', reviewAction: 'open-upgrades',
  }),
  Object.freeze({
    id: 'missoes',
    title: 'Siga as missões',
    text: 'Abra Missões para ver o próximo objetivo e resgatar recompensas.',
    target: 'missoes', action: 'open-missions', reviewAction: 'open-missions',
  }),
  Object.freeze({
    id: 'expandir',
    title: 'Prepare a expansão',
    text: 'Em Expansão, veja o próximo setor, o custo e o nível necessário.',
    target: 'expansao', action: 'open-expansion', reviewAction: 'open-expansion',
  }),
]);

export function createGuidanceState({ veteran = false } = {}) {
  return {
    tutorial: {
      status: veteran ? 'concluido' : 'ativo',
      stepIndex: veteran ? TUTORIAL_STEPS.length : 0,
      replay: false,
      replayCount: 0,
      completedAt: veteran ? 0 : null,
      skippedAt: null,
    },
    seenUnlocks: [],
  };
}

function ensureGuidance(state) {
  if (!state.guidance || typeof state.guidance !== 'object') {
    state.guidance = createGuidanceState();
  }
  if (!state.guidance.tutorial || typeof state.guidance.tutorial !== 'object') {
    state.guidance.tutorial = createGuidanceState().tutorial;
  }
  if (!Array.isArray(state.guidance.seenUnlocks)) state.guidance.seenUnlocks = [];
  return state.guidance;
}

function tutorialConditionMet(state, stepId) {
  const stats = state.missions?.stats ?? {};
  switch (stepId) {
    case 'abrir-construir':
    case 'escolher-loja':
    case 'escolher-lote':
    case 'confirmar-loja':
      // Construiu (qualquer loja) por outro caminho: subpassos cumpridos.
      return (state.stores?.length ?? 0) >= 1 || finite(stats.storesBuilt) >= 1;
    case 'contratar':
      return finite(stats.hires) >= 1;
    case 'melhorar':
      return finite(stats.storeUpgrades) >= 1
        || (state.stores ?? []).some((store) => (store.level ?? 1) > 1);
    default:
      return false;
  }
}

/**
 * Avança o tutorial quando a condição real já foi cumprida (por exemplo, o
 * jogador construiu antes de ler o cartão). Em revisão, só a ação de abrir
 * a tela indicada avança — assim quem já joga consegue rever os passos.
 */
export function syncTutorial(state, now = Date.now()) {
  const guidance = ensureGuidance(state);
  const tutorial = guidance.tutorial;
  if (tutorial.status !== 'ativo') return { changed: false, tutorial };
  let changed = false;
  while (tutorial.stepIndex < TUTORIAL_STEPS.length) {
    const step = TUTORIAL_STEPS[tutorial.stepIndex];
    if (tutorial.replay || !tutorialConditionMet(state, step.id)) break;
    tutorial.stepIndex += 1;
    changed = true;
  }
  if (tutorial.stepIndex >= TUTORIAL_STEPS.length) {
    tutorial.status = 'concluido';
    tutorial.replay = false;
    tutorial.completedAt = now;
    changed = true;
  }
  return { changed, tutorial };
}

export function tutorialReport(state) {
  syncTutorial(state);
  const tutorial = ensureGuidance(state).tutorial;
  const active = tutorial.status === 'ativo'
    && tutorial.stepIndex < TUTORIAL_STEPS.length;
  return {
    active,
    status: tutorial.status,
    replay: Boolean(tutorial.replay),
    stepIndex: tutorial.stepIndex,
    totalSteps: TUTORIAL_STEPS.length,
    step: active ? TUTORIAL_STEPS[tutorial.stepIndex] : null,
  };
}

/** Registra uma ação real da interface e avança o passo correspondente. */
export function recordTutorialAction(state, action, now = Date.now()) {
  const guidance = ensureGuidance(state);
  const tutorial = guidance.tutorial;
  if (tutorial.status !== 'ativo') return { changed: false, tutorial };
  const step = TUTORIAL_STEPS[tutorial.stepIndex];
  if (!step) return { changed: false, tutorial };
  const expected = tutorial.replay ? step.reviewAction : step.action;
  if (action !== expected) {
    // A condição real pode ter sido cumprida por outro caminho.
    return syncTutorial(state, now);
  }
  tutorial.stepIndex += 1;
  if (tutorial.stepIndex >= TUTORIAL_STEPS.length) {
    tutorial.status = 'concluido';
    tutorial.replay = false;
    tutorial.completedAt = now;
  } else {
    syncTutorial(state, now);
  }
  return { changed: true, tutorial };
}

export function skipTutorial(state, now = Date.now()) {
  const tutorial = ensureGuidance(state).tutorial;
  tutorial.status = 'pulado';
  tutorial.replay = false;
  tutorial.skippedAt = now;
  return tutorial;
}

export function restartTutorial(state) {
  const tutorial = ensureGuidance(state).tutorial;
  tutorial.status = 'ativo';
  tutorial.stepIndex = 0;
  tutorial.replay = true;
  tutorial.replayCount = finite(tutorial.replayCount) + 1;
  tutorial.completedAt = null;
  tutorial.skippedAt = null;
  return tutorial;
}

// ── Desbloqueios reais (descoberta + próximo objetivo) ──────────────────────

function requirementProgress(parts) {
  const valid = parts.filter((part) => part.target > 0);
  if (!valid.length) return 1;
  return clamp(Math.min(...valid.map((part) => part.current / part.target)), 0, 1);
}

function requirementLabel(parts) {
  return parts
    .map((part) => `${part.label} ${part.format(part.current)}/${part.format(part.target)}`)
    .join(' · ');
}

const count = (v) => String(Math.floor(finite(v)));
const money = (v) => `R$ ${Math.floor(finite(v)).toLocaleString('pt-BR')}`;

function departmentUnlocked(state, def) {
  return Boolean(state.administration?.departments?.[def.id]?.activated);
}

function attractionUnlocked(state, def) {
  const unlock = def.unlock ?? { type: 'start' };
  if (unlock.type === 'start' || unlock.type === 'built') return true;
  if (unlock.type === 'stores') return (state.stores?.length ?? 0) >= unlock.count;
  if (unlock.type === 'mallLevel') {
    return finite(state.stats?.mallLevel, 1) >= unlock.level;
  }
  if (unlock.type === 'entertainment' || unlock.type === 'commercial') {
    if (unlock.mallLevel && finite(state.stats?.mallLevel, 1) < unlock.mallLevel) return false;
    if (unlock.stores && (state.stores?.length ?? 0) < unlock.stores) return false;
    if (unlock.reputation && finite(state.stats?.reputation) < unlock.reputation) return false;
    if (unlock.sectors
      && (state.expansionsUnlocked?.length ?? 0) < unlock.sectors) return false;
    if (unlock.minFloor
      && finite(state.architecture?.floorsUnlocked) < unlock.minFloor) return false;
    return true;
  }
  return false;
}

/**
 * Todos os desbloqueios acompanhados pela descoberta. `available` significa
 * que o jogador já pode usar/comprar; `progress` é a fração do requisito
 * mais distante (0–1), para escolher o próximo mais próximo sem inventar
 * uma segunda árvore de objetivos.
 */
export function unlockCandidates(state) {
  const mallLevel = finite(state.stats?.mallLevel, 1);
  const reputation = finite(state.stats?.reputation);
  const stores = state.stores?.length ?? 0;
  const sectors = state.expansionsUnlocked?.length ?? 0;
  const floors = finite(state.architecture?.floorsUnlocked);
  const cash = finite(state.stats?.money);
  const candidates = [];

  for (const expansion of EXPANSIONS) {
    const sector = SECTORS.find((entry) => entry.id === expansion.id);
    const unlocked = (state.expansionsUnlocked ?? []).includes(expansion.id);
    const parts = [
      { label: 'nível', current: mallLevel, target: expansion.mallLevel, format: count },
      { label: 'saldo', current: cash, target: expansion.cost, format: money },
    ];
    candidates.push({
      id: `setor:${expansion.id}`,
      kind: 'setor',
      title: sector?.name ?? expansion.id,
      description: 'Novo setor com 3 lotes para construir.',
      route: 'expansao',
      unlocked,
      available: !unlocked && mallLevel >= expansion.mallLevel && cash >= expansion.cost,
      progress: unlocked ? 1 : requirementProgress(parts),
      progressLabel: requirementLabel(parts),
      notice: `Novo setor disponível: ${sector?.name ?? expansion.id}.`,
    });
  }

  for (const unlock of FLOOR_UNLOCKS) {
    const unlocked = floors >= unlock.floor;
    const parts = [
      { label: 'nível', current: mallLevel, target: unlock.mallLevel, format: count },
      { label: 'setores', current: sectors, target: unlock.expansions, format: count },
      { label: 'reputação', current: reputation, target: unlock.reputation, format: count },
      { label: 'saldo', current: cash, target: unlock.cost, format: money },
    ];
    candidates.push({
      id: `andar:${unlock.floor}`,
      kind: 'andar',
      title: floorLabel(unlock.floor),
      description: 'Novo pavimento com 6 lotes e circulação vertical.',
      route: 'arquitetura',
      unlocked,
      available: !unlocked && floors === unlock.floor - 1
        && parts.every((part) => part.current >= part.target),
      progress: unlocked ? 1 : requirementProgress(parts),
      progressLabel: requirementLabel(parts),
      notice: `Você já pode desbloquear o ${floorLabel(unlock.floor)}.`,
    });
  }

  for (const def of DEPARTMENTS) {
    const unlocked = departmentUnlocked(state, def);
    const parts = [
      { label: 'nível', current: mallLevel, target: def.unlock.mallLevel, format: count },
      { label: 'reputação', current: reputation, target: def.unlock.reputation, format: count },
      { label: 'lojas', current: stores, target: def.unlock.stores, format: count },
      { label: 'setores', current: sectors, target: def.unlock.sectors, format: count },
    ].filter((part) => part.target > 0);
    const isMarketing = def.id === 'marketing';
    candidates.push({
      id: `departamento:${def.id}`,
      kind: 'departamento',
      title: isMarketing ? 'Central de Marketing' : `Departamento: ${def.name}`,
      description: def.functionLabel,
      route: isMarketing ? 'marketing' : 'administracao',
      departmentId: def.id,
      unlocked,
      available: unlocked,
      progress: unlocked ? 1 : requirementProgress(parts),
      progressLabel: requirementLabel(parts),
      notice: isMarketing
        ? 'Central de Marketing liberada: campanhas e promoções em Funcionários → Administração → Marketing.'
        : `Novo departamento: ${def.name}. Veja em Funcionários → Administração.`,
    });
  }

  // Qualidade operacional acompanha limpeza/segurança desde o início, mas
  // a tela fica escondida: o aviso aparece quando o shopping já tem tamanho
  // para a distribuição por área importar (3 estabelecimentos).
  candidates.push({
    id: 'sistema:qualidade',
    kind: 'sistema',
    title: 'Qualidade operacional',
    description: 'Limpeza, segurança e conservação por área do shopping.',
    route: 'qualidade',
    unlocked: stores >= 3,
    available: stores >= 3,
    progress: clamp(stores / 3, 0, 1),
    progressLabel: `lojas ${stores}/3`,
    notice: 'Qualidade operacional: distribua limpeza e segurança por área em Funcionários → Administração → Qualidade.',
  });

  // Mobilidade urbana (Etapa 23): descoberta quando já há movimento para
  // um ponto de ônibus fazer sentido (2 estabelecimentos).
  candidates.push({
    id: 'sistema:mobilidade',
    kind: 'sistema',
    title: 'Mobilidade urbana',
    description: 'Pontos e linhas de ônibus, táxi, bicicleta e vias no entorno.',
    route: 'mobilidade',
    unlocked: stores >= 2,
    available: stores >= 2,
    progress: clamp(stores / 2, 0, 1),
    progressLabel: `lojas ${stores}/2`,
    notice: 'Mobilidade urbana: construa pontos e linhas de ônibus para atrair quem não tem carro — toque no indicador de visitantes.',
  });

  // Concorrência regional (Etapa 24): descoberta quando o shopping já
  // disputa o mercado de verdade (3 estabelecimentos, piso do sistema).
  candidates.push({
    id: 'sistema:mercado',
    kind: 'sistema',
    title: 'Central de Mercado',
    description: 'Concorrentes regionais, participação de mercado e ranking.',
    route: 'mercado',
    unlocked: stores >= 3,
    available: stores >= 3,
    progress: clamp(stores / 3, 0, 1),
    progressLabel: `lojas ${stores}/3`,
    notice: 'Central de Mercado: seis concorrentes disputam os visitantes da região — veja sua participação e o ranking no botão Mercado.',
  });

  // Clientes VIP e relacionamento (Etapa 25): descoberta quando já há
  // movimento para rostos conhecidos aparecerem (2 estabelecimentos).
  candidates.push({
    id: 'sistema:clientes',
    kind: 'sistema',
    title: 'Clientes VIP e fidelidade',
    description: 'Visitantes especiais nomeados, programa de relacionamento e avaliações.',
    route: 'clientes',
    unlocked: stores >= 2,
    available: stores >= 2,
    progress: clamp(stores / 2, 0, 1),
    progressLabel: `lojas ${stores}/2`,
    notice: 'Clientes especiais: rostos conhecidos, fidelidade e avaliações reais no botão Clientes.',
  });

  // Calendário sazonal (Etapa 26): descoberta com a primeira loja — a
  // data atual já pode ser organizada (Black Friday/Natal no início).
  candidates.push({
    id: 'sistema:eventos',
    kind: 'sistema',
    title: 'Calendário de eventos',
    description: 'Datas comemorativas do ano com decoração, atividades e produtos temáticos.',
    route: 'eventos',
    unlocked: stores >= 1,
    available: stores >= 1,
    progress: clamp(stores / 1, 0, 1),
    progressLabel: `lojas ${stores}/1`,
    notice: 'Calendário sazonal: organize a data comemorativa atual no botão Eventos — decoração temática, atividades e produtos especiais.',
  });

  for (const def of STORE_CATALOG) {
    if (!attractionMetaOf(def.id)) continue;
    const unlocked = attractionUnlocked(state, def);
    const unlock = def.unlock ?? {};
    const parts = [];
    if (unlock.mallLevel) {
      parts.push({ label: 'nível', current: mallLevel, target: unlock.mallLevel, format: count });
    }
    if (unlock.stores) {
      parts.push({ label: 'lojas', current: stores, target: unlock.stores, format: count });
    }
    if (unlock.reputation) {
      parts.push({ label: 'reputação', current: reputation, target: unlock.reputation, format: count });
    }
    if (unlock.minFloor) {
      parts.push({ label: 'andar', current: floors, target: unlock.minFloor, format: count });
    }
    candidates.push({
      id: `atracao:${def.id}`,
      kind: 'atracao',
      title: def.name,
      description: 'Nova atração disponível para construir.',
      route: 'atracoes',
      unlocked,
      available: unlocked,
      progress: unlocked ? 1 : requirementProgress(parts),
      progressLabel: requirementLabel(parts),
      notice: `Nova atração liberada: ${def.name}. Veja em Construir → Atrações.`,
    });
  }

  // Expansão comercial (Etapa 18): âncoras e marcas de prestígio alto são
  // descoberta quando o shopping passa a atraí-las; o guia aponta a âncora
  // quando ela já está desbloqueada e cabe no saldo.
  for (const def of STORE_CATALOG) {
    const anchor = isAnchorType(def.id);
    const tier = brandTierOf(def.id);
    if (!anchor && tier.index < 4) continue;
    if (attractionMetaOf(def.id) && !anchor) continue; // atração já tem candidato
    const unlocked = attractionUnlocked(state, def);
    const built = (state.stores ?? []).some((store) => store.typeId === def.id);
    const unlock = def.unlock ?? {};
    const parts = [];
    if (unlock.mallLevel) parts.push({ label: 'nível', current: mallLevel, target: unlock.mallLevel, format: count });
    if (unlock.stores) parts.push({ label: 'lojas', current: stores, target: unlock.stores, format: count });
    if (unlock.reputation) parts.push({ label: 'reputação', current: reputation, target: unlock.reputation, format: count });
    if (unlock.sectors) parts.push({ label: 'setores', current: sectors, target: unlock.sectors, format: count });
    parts.push({ label: 'saldo', current: cash, target: def.cost, format: money });
    candidates.push({
      id: `${anchor ? 'ancora' : 'marca'}:${def.id}`,
      kind: anchor ? 'ancora' : 'marca',
      title: anchor ? `Âncora: ${def.name}` : `Marca de prestígio: ${brandOf(def.id).name}`,
      description: anchor
        ? 'Loja âncora disponível: atrai visitantes para todo o complexo.'
        : 'Marca de prestígio alto atraída pelo seu shopping.',
      route: 'comercial',
      unlocked,
      available: unlocked && !built && cash >= def.cost,
      progress: built ? 1 : requirementProgress(parts),
      progressLabel: requirementLabel(parts),
      notice: anchor
        ? `Nova loja âncora liberada: ${def.name}. Veja em Construir (filtro Âncoras).`
        : `Marca de prestígio liberada: ${brandOf(def.id).name}. Veja no catálogo do Construir.`,
    });
  }

  return candidates;
}

/**
 * Avisos de descoberta ainda não vistos. Marca como vistos ao devolver,
 * para não repetir; save veterano migrado nasce com tudo já marcado.
 */
export function collectDiscoveryNotices(state, { markSeen = true } = {}) {
  const guidance = ensureGuidance(state);
  const seen = new Set(guidance.seenUnlocks);
  const notices = unlockCandidates(state)
    .filter((candidate) => !seen.has(candidate.id)
      && ((candidate.available && !candidate.unlocked)
        || (candidate.unlocked && !['setor', 'andar'].includes(candidate.kind))))
    // Departamentos básicos e atrações iniciais não são "novidade".
    .filter((candidate) => ![
      'departamento:administracao',
      'departamento:seguranca',
      'departamento:limpeza-manutencao',
    ].includes(candidate.id));
  if (markSeen && notices.length) {
    guidance.seenUnlocks = [...new Set([
      ...guidance.seenUnlocks,
      ...notices.map((notice) => notice.id),
    ])].slice(-160);
  }
  return notices;
}

export function markAllUnlocksSeen(state) {
  const guidance = ensureGuidance(state);
  guidance.seenUnlocks = unlockCandidates(state)
    .filter((candidate) => candidate.unlocked || candidate.available)
    .map((candidate) => candidate.id);
  return guidance.seenUnlocks;
}

const MISSION_ROUTES = {
  storesBuilt: 'construir',
  stores: 'construir',
  categories: 'construir',
  sectorBonusStores: 'construir',
  hires: 'funcionarios',
  supervisorsHired: 'funcionarios',
  managersHired: 'funcionarios',
  automatedStores: 'funcionarios',
  employees: 'funcionarios',
  storeUpgrades: 'melhorias',
  specials: 'melhorias',
  highestStoreLevel: 'melhorias',
  expansions: 'expansao',
  mallLevel: 'shopping',
  reputation: 'reputacao',
  visitorSatisfaction: 'reputacao',
  bestNetPerMin: 'financas',
  netPerMin: 'financas',
  revenueTotal: 'financas',
  reservesCreated: 'financas',
  reserveGoalsReached: 'financas',
  reserveDeposits: 'financas',
  loansSettled: 'financas',
  installmentsPaid: 'financas',
  investmentsMade: 'financas',
  financeHealthScore: 'financas',
  customersServed: 'missoes',
  anchors: 'comercial',
  prestigeBrands: 'comercial',
  contractsSigned: 'comercial',
  specialVisits: 'clientes',
  loyalCustomers: 'clientes',
  positiveReviews: 'clientes',
  specialEvents: 'clientes',
  opportunitiesClaimed: 'clientes',
  seasonalEvents: 'eventos',
  seasonalActivities: 'eventos',
  thematicUnits: 'eventos',
  seasonalCosmetics: 'eventos',
  anniversaries: 'eventos',
};

function formatMissionProgress(mission) {
  const current = finite(mission.current);
  const target = finite(mission.target);
  if (mission.format === 'money' || mission.format === 'moneyPerMin') {
    return `${money(current)}/${money(target)}${mission.format === 'moneyPerMin' ? ' por min' : ''}`;
  }
  const decimals = Number.isInteger(target) ? 0 : 1;
  return `${current.toLocaleString('pt-BR', { maximumFractionDigits: decimals })}/${target.toLocaleString('pt-BR', { maximumFractionDigits: decimals })}`;
}

/**
 * Próximo objetivo do guia: recompensa pronta primeiro; depois um
 * desbloqueio já comprável/usável; depois a missão principal atual; por
 * fim, o desbloqueio mais próximo. Sempre com rota para a tela certa.
 */
export function nextObjective(state, missionReportData = null, now = Date.now()) {
  // Etapa 19: parcela atrasada ou vencendo em até 3 min de jogo vira o
  // próximo objetivo (uma vez, sem spam) — dívida não pode passar batida.
  const loans = state.finance?.loans ?? [];
  const overdue = loans.find((loan) => loan.overdueSince);
  const dueSoon = loans
    .filter((loan) => loan.nextDueAt - now <= 3 * 60000)
    .sort((a, b) => a.nextDueAt - b.nextDueAt)[0];
  const urgentLoan = overdue ?? dueSoon;
  if (urgentLoan) {
    const minutes = Math.max(0, Math.ceil((urgentLoan.nextDueAt - now) / 60000));
    return {
      id: `financas:parcela:${urgentLoan.id}:${overdue ? 'atrasada' : 'vencendo'}`,
      kind: 'financas',
      eyebrow: overdue ? 'Parcela atrasada' : 'Parcela vencendo',
      title: overdue
        ? 'Regularize a parcela do empréstimo'
        : 'Parcela do empréstimo vence em breve',
      progress: overdue ? 0 : 0.8,
      progressLabel: overdue
        ? 'mora com teto · novo crédito bloqueado até pagar'
        : `vence em ${minutes} min de jogo · débito automático`,
      route: 'financas',
    };
  }
  // Etapa 20: produto esgotado sem pedido a caminho (ou reposição sem
  // saldo) vira objetivo acionável — um alerta só, sem spam.
  const stockAlert = inventoryAlerts(state, now)[0];
  if (stockAlert) {
    return {
      id: stockAlert.id,
      kind: 'estoque',
      eyebrow: stockAlert.kind === 'sem-saldo' ? 'Reposição sem saldo' : 'Produto esgotado',
      title: stockAlert.title,
      description: stockAlert.detail,
      progress: 0.15,
      progressLabel: stockAlert.detail,
      route: 'estoque',
      storeId: stockAlert.storeId,
    };
  }
  const candidates = unlockCandidates(state);
  const readyCount = finite(missionReportData?.readyCount);
  const main = missionReportData?.main?.find(
    (mission) => mission.status === 'active' || mission.status === 'ready',
  ) ?? null;

  if (main?.status === 'ready' || readyCount > 0) {
    return {
      id: `resgate:${main?.id ?? 'recompensas'}`,
      kind: 'recompensa',
      eyebrow: 'Recompensa pronta',
      title: main?.status === 'ready' ? `Resgatar: ${main.title}` : 'Resgatar recompensas',
      progress: 1,
      progressLabel: readyCount > 1 ? `${readyCount} recompensas esperando` : 'pronta para resgatar',
      route: 'missoes',
    };
  }

  const available = candidates
    .filter((candidate) => candidate.available
      && (!candidate.unlocked || ['ancora', 'marca'].includes(candidate.kind)))
    .sort((a, b) => b.progress - a.progress)[0];
  if (available) {
    return {
      id: available.id,
      kind: available.kind,
      eyebrow: 'Desbloqueio disponível',
      title: available.title,
      progress: available.progress,
      progressLabel: available.progressLabel,
      route: available.route,
      departmentId: available.departmentId ?? null,
    };
  }

  if (main) {
    return {
      id: `missao:${main.id}`,
      kind: 'missao',
      eyebrow: 'Próxima missão',
      title: main.title,
      description: main.description,
      progress: clamp(finite(main.percent) / 100, 0, 1),
      progressLabel: formatMissionProgress(main),
      route: MISSION_ROUTES[main.metric] ?? 'missoes',
    };
  }

  const nearest = candidates
    .filter((candidate) => !candidate.unlocked)
    .sort((a, b) => b.progress - a.progress)[0];
  if (nearest) {
    return {
      id: nearest.id,
      kind: nearest.kind,
      eyebrow: 'Próximo desbloqueio',
      title: nearest.title,
      description: nearest.description,
      progress: nearest.progress,
      progressLabel: nearest.progressLabel,
      route: nearest.route,
      departmentId: nearest.departmentId ?? null,
    };
  }

  return {
    id: 'complexo-completo',
    kind: 'completo',
    eyebrow: 'Shopping completo',
    title: 'Continue otimizando o complexo',
    progress: 1,
    progressLabel: 'todos os setores, andares e sistemas liberados',
    route: 'missoes',
  };
}

/**
 * Saneia o bloco de orientação. Save sem o bloco (veterano de versão
 * anterior) nasce com tutorial concluído e descobertas já marcadas — nada
 * de tutorial nem enxurrada de avisos para quem já joga.
 */
export function sanitizeGuidanceState(state, raw, { veteran = false } = {}) {
  if (!raw || typeof raw !== 'object') {
    state.guidance = createGuidanceState({ veteran });
    if (veteran) markAllUnlocksSeen(state);
    return state.guidance;
  }
  const guidance = createGuidanceState({ veteran });
  const rawTutorial = raw.tutorial && typeof raw.tutorial === 'object'
    ? raw.tutorial
    : {};
  const status = ['ativo', 'concluido', 'pulado'].includes(rawTutorial.status)
    ? rawTutorial.status
    : guidance.tutorial.status;
  guidance.tutorial = {
    status,
    stepIndex: clamp(
      Math.round(finite(rawTutorial.stepIndex, status === 'ativo' ? 0 : TUTORIAL_STEPS.length)),
      0,
      TUTORIAL_STEPS.length,
    ),
    replay: Boolean(rawTutorial.replay) && status === 'ativo',
    replayCount: clamp(Math.round(finite(rawTutorial.replayCount)), 0, 100000),
    completedAt: Number.isFinite(rawTutorial.completedAt) ? rawTutorial.completedAt : null,
    skippedAt: Number.isFinite(rawTutorial.skippedAt) ? rawTutorial.skippedAt : null,
  };
  if (guidance.tutorial.stepIndex >= TUTORIAL_STEPS.length
    && guidance.tutorial.status === 'ativo') {
    guidance.tutorial.status = 'concluido';
    guidance.tutorial.replay = false;
  }
  guidance.seenUnlocks = Array.isArray(raw.seenUnlocks)
    ? [...new Set(raw.seenUnlocks.filter((id) => typeof id === 'string'))].slice(-160)
    : [];
  state.guidance = guidance;
  return guidance;
}
