// ─────────────────────────────────────────────────────────────────────────────
// Entretenimento, lazer e atrações especiais (Etapa 14) — lógica pura.
//
// Atrações vivem no mesmo sistema de estabelecimentos (lote/pavimento/
// equipe/nível/livro-caixa); o que muda é o funcionamento, calculado em
// economy.js a partir destes metadados: capacidade por sessão, tempo de
// utilização, ingresso por visitante e fila quando a demanda passa da
// capacidade de atendimento. Aqui ficam: diversidade de entretenimento
// (efeitos com teto), eventos especiais (iniciar/objetivo/recompensa única/
// expiração/resfriamento) e o estado persistido saneado.
//
// Nada de moeda nova: evento custa e recompensa em dinheiro do jogo + XP
// bônus das missões. Recompensa de evento paga uma única vez, mesmo com
// recarregamento no meio do evento.
// ─────────────────────────────────────────────────────────────────────────────

import { storeDefById } from '../data/catalog.js';
import {
  ENTERTAINMENT_EFFECTS, ENTERTAINMENT_EVENTS, attractionMetaOf,
  entertainmentEventById, entertainmentGroupLabel, isAttractionType,
} from '../data/entertainmentConfig.js';
import { effectiveMallLevel } from './progression.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round2 = (v) => Math.round(v * 100) / 100;
const round1 = (v) => Math.round(v * 10) / 10;
const finiteOr = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

export { attractionMetaOf, isAttractionType };

/** Instâncias de atração abertas, com definição e metadados. */
export function attractionInstances(state) {
  return (state.stores ?? [])
    .filter((instance) => isAttractionType(instance.typeId))
    .map((instance) => ({
      instance,
      def: storeDefById(instance.typeId),
      meta: attractionMetaOf(instance.typeId),
    }))
    .filter((entry) => entry.def && entry.meta);
}

/**
 * Diversidade de entretenimento e seus efeitos com teto: frentes
 * (cinema/alimentação/diversão/experiências) e tipos distintos tornam o
 * shopping mais atrativo — mais fluxo, satisfação, popularidade e tempo de
 * permanência — sem deixar atração substituir loja.
 */
export function entertainmentDiversity(state) {
  const attractions = attractionInstances(state);
  const groups = new Set(attractions.map((a) => a.meta.group));
  const types = new Set(attractions.map((a) => a.instance.typeId));
  const fx = ENTERTAINMENT_EFFECTS;
  const trafficBonus = Math.min(
    fx.trafficCap,
    groups.size * fx.trafficPerGroup + types.size * fx.trafficPerType,
  );
  const satisfactionBonus = round1(Math.min(
    fx.satisfactionCap,
    groups.size * fx.satisfactionPerGroup + types.size * fx.satisfactionPerType,
  ));
  const popularityBonus = round1(Math.min(
    fx.popularityCap,
    groups.size * fx.popularityPerGroup + types.size * fx.popularityPerType,
  ));
  const stayBonusMinutes = Math.min(
    fx.stayMinutesCap, groups.size * fx.stayMinutesPerGroup,
  );
  const avgStayMinutes = attractions.length
    ? attractions.reduce((sum, a) => sum + a.meta.stayMinutes, 0) / attractions.length
    : 0;
  return {
    count: attractions.length,
    groupCount: groups.size,
    groups: [...groups],
    typeCount: types.size,
    trafficBonus: round2(trafficBonus * 100) / 100,
    trafficFactor: 1 + trafficBonus,
    satisfactionBonus,
    popularityBonus,
    stayBonusMinutes,
    avgStayMinutes: Math.round(avgStayMinutes),
    score: Math.round(clamp(
      groups.size * 16 + types.size * 5 + Math.min(attractions.length, 10) * 1.6,
      0, 100,
    )),
  };
}

// ── Estado persistido ────────────────────────────────────────────────────────

export function createEntertainmentState() {
  return {
    activeEvent: null, // { id, startedAt, endsAt, target, baseline, rewardClaimed }
    cooldownUntil: 0,
    lastEventId: null,
    stats: {
      attractionVisitors: 0, // visitantes atendidos em atrações (tick econômico)
      eventsStarted: 0,
      eventsCompleted: 0,
      eventRewards: 0, // R$ de recompensas de evento já pagas
    },
  };
}

/** Garante state.entertainment (cria zerado se não existir). */
export function ensureEntertainmentState(state) {
  if (!state.entertainment || typeof state.entertainment !== 'object') {
    state.entertainment = createEntertainmentState();
  }
  if (!state.entertainment.stats) {
    state.entertainment.stats = createEntertainmentState().stats;
  }
  return state.entertainment;
}

/**
 * Saneia o bloco de entretenimento do save: evento inválido/expirado sai,
 * contadores são limitados. Evento ativo válido sobrevive ao recarregar
 * com o mesmo objetivo/linha de base (recompensa não duplica).
 */
export function sanitizeEntertainmentState(state, raw, now = Date.now()) {
  const clean = createEntertainmentState();
  if (raw && typeof raw === 'object') {
    clean.cooldownUntil = clamp(finiteOr(raw.cooldownUntil, 0), 0, now + 7 * 24 * 3600000);
    clean.lastEventId = entertainmentEventById(raw.lastEventId)?.id ?? null;
    const stats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
    clean.stats.attractionVisitors = clamp(finiteOr(stats.attractionVisitors, 0), 0, 1e12);
    clean.stats.eventsStarted = clamp(Math.round(finiteOr(stats.eventsStarted, 0)), 0, 1e6);
    clean.stats.eventsCompleted = clamp(Math.round(finiteOr(stats.eventsCompleted, 0)), 0, 1e6);
    clean.stats.eventRewards = clamp(finiteOr(stats.eventRewards, 0), 0, 1e15);
    const active = raw.activeEvent;
    const def = active && typeof active === 'object'
      ? entertainmentEventById(active.id)
      : null;
    if (def) {
      const startedAt = finiteOr(active.startedAt, 0);
      const endsAt = finiteOr(active.endsAt, 0);
      const target = finiteOr(active.target, 0);
      const baseline = active.baseline && typeof active.baseline === 'object'
        ? active.baseline
        : {};
      // Só mantém evento íntegro e ainda dentro da duração (+ folga de
      // relógio): expirado ou adulterado é descartado sem punir.
      if (startedAt > 0 && endsAt > now && endsAt - startedAt <= 24 * 3600000
        && target > 0 && target <= 1e12) {
        clean.activeEvent = {
          id: def.id,
          startedAt,
          endsAt,
          target: round2(target),
          baseline: {
            customers: clamp(finiteOr(baseline.customers, 0), 0, 1e15),
            attractionVisitors: clamp(finiteOr(baseline.attractionVisitors, 0), 0, 1e15),
            revenue: clamp(finiteOr(baseline.revenue, 0), 0, 1e15),
          },
          rewardClaimed: active.rewardClaimed === true,
        };
      }
    }
  }
  state.entertainment = clean;
  return clean;
}

// ── Eventos especiais ────────────────────────────────────────────────────────

function reputationOf(state) {
  const raw = Number(state.reputation?.score ?? state.stats?.reputation);
  return Number.isFinite(raw) && raw > 5 ? Math.min(100, raw) : 0;
}

/** Requisitos de um evento cumpridos? Devolve lista de faltas legível. */
export function eventRequirementGaps(state, def) {
  const req = def.requirements ?? {};
  const gaps = [];
  if (req.mallLevel && effectiveMallLevel(state) < req.mallLevel) {
    gaps.push(`shopping nível ${req.mallLevel}`);
  }
  if (req.reputation && reputationOf(state) < req.reputation) {
    gaps.push(`reputação ${req.reputation}`);
  }
  if (req.stores && (state.stores ?? []).length < req.stores) {
    gaps.push(`${req.stores} estabelecimentos abertos`);
  }
  const attractions = attractionInstances(state);
  for (const [group, count] of Object.entries(req.groups ?? {})) {
    const have = attractions.filter((a) => a.meta.group === group).length;
    if (have < count) {
      gaps.push(`atração de ${entertainmentGroupLabel(group).toLowerCase()}`);
    }
  }
  if (req.types?.length) {
    const have = (state.stores ?? []).some((s) => req.types.includes(s.typeId));
    if (!have) {
      const names = req.types
        .map((typeId) => storeDefById(typeId)?.name ?? typeId)
        .join(' ou ');
      gaps.push(names);
    }
  }
  return gaps;
}

/** Objetivo concreto do evento para o tamanho atual do shopping. */
export function eventObjectiveTarget(state, def) {
  const stores = Math.max(1, (state.stores ?? []).length);
  return Math.round(def.objective.base + def.objective.perStore * stores);
}

/**
 * Evento ativo válido no instante (ou null). A economia lê os bônus daqui;
 * evento expirado não rende bônus mesmo antes da sincronização limpar.
 */
export function activeEventOf(state, now = Date.now()) {
  const active = state.entertainment?.activeEvent;
  if (!active) return null;
  const def = entertainmentEventById(active.id);
  if (!def || now >= active.endsAt) return null;
  return { def, active, remainingMs: active.endsAt - now };
}

/** Efeitos temporários do evento ativo (fluxo/popularidade/vendas). */
export function eventEffects(state, now = Date.now()) {
  const current = activeEventOf(state, now);
  if (!current) {
    return { active: false, trafficFactor: 1, popularityBonus: 0, def: null };
  }
  return {
    active: true,
    def: current.def,
    trafficFactor: 1 + current.def.trafficBonus,
    popularityBonus: current.def.popularityBonus,
  };
}

/** Fator de vendas do evento para um estabelecimento (1 = sem bônus). */
export function eventSalesFactor(state, def, now = Date.now()) {
  const current = activeEventOf(state, now);
  if (!current || !def) return 1;
  const bonus = current.def.salesBonus;
  if (!bonus) return 1;
  if (bonus.scope === 'all') return bonus.factor;
  if (bonus.scope === 'category') {
    return def.category === bonus.key ? bonus.factor : 1;
  }
  if (bonus.scope === 'group') {
    return attractionMetaOf(def.id)?.group === bonus.key ? bonus.factor : 1;
  }
  return 1;
}

/**
 * Inicia um evento: valida requisitos, resfriamento, evento já ativo e
 * saldo; cobra o custo no livro-caixa e grava objetivo + linha de base
 * das métricas. Erro não altera o estado nem cobra.
 * metrics: { customers, attractionVisitors, revenue } atuais.
 */
export function startEntertainmentEvent(state, eventId, metrics, now = Date.now()) {
  ensureEntertainmentState(state);
  const def = entertainmentEventById(eventId);
  if (!def) return { ok: false, reason: 'evento-invalido', message: 'Evento desconhecido.' };
  const ent = state.entertainment;
  if (activeEventOf(state, now)) {
    return {
      ok: false, reason: 'evento-ativo',
      message: 'Já há um evento acontecendo. Espere ele terminar para iniciar outro.',
    };
  }
  if (now < (ent.cooldownUntil ?? 0)) {
    const minutes = Math.ceil((ent.cooldownUntil - now) / 60000);
    return {
      ok: false, reason: 'resfriamento',
      message: `A equipe de eventos está descansando: próximo evento em ${minutes} min.`,
    };
  }
  const gaps = eventRequirementGaps(state, def);
  if (gaps.length) {
    return {
      ok: false, reason: 'requisitos',
      message: `${def.name} exige ${gaps.join(', ')}.`,
    };
  }
  if (spendableMoney(state) < def.cost) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente para ${def.name} (custa R$ ${def.cost.toLocaleString('pt-BR')}).`,
    };
  }
  state.stats.money = round2(state.stats.money - def.cost);
  if (state.economy) {
    state.economy.totalEventCosts = round2((state.economy.totalEventCosts ?? 0) + def.cost);
  }
  recordFinanceEvent(state, {
    category: 'atracoes', label: `Evento especial: ${def.name}`,
    amount: -def.cost, now, investment: true,
  });
  ent.activeEvent = {
    id: def.id,
    startedAt: now,
    endsAt: now + def.durationMinutes * 60000,
    target: eventObjectiveTarget(state, def),
    baseline: {
      customers: finiteOr(metrics?.customers, 0),
      attractionVisitors: finiteOr(metrics?.attractionVisitors, 0),
      revenue: finiteOr(metrics?.revenue, 0),
    },
    rewardClaimed: false,
  };
  ent.lastEventId = def.id;
  ent.stats.eventsStarted += 1;
  return { ok: true, def, active: ent.activeEvent };
}

/** Progresso do objetivo do evento ativo contra a linha de base. */
export function eventProgress(state, metrics, now = Date.now()) {
  const current = activeEventOf(state, now);
  if (!current) return null;
  const { def, active } = current;
  const metric = def.objective.metric;
  const currentValue = metric === 'customers'
    ? finiteOr(metrics?.customers, 0)
    : metric === 'attractionVisitors'
      ? finiteOr(metrics?.attractionVisitors, 0)
      : finiteOr(metrics?.revenue, 0);
  const baseValue = metric === 'customers'
    ? active.baseline.customers
    : metric === 'attractionVisitors'
      ? active.baseline.attractionVisitors
      : active.baseline.revenue;
  const progress = Math.max(0, round2(currentValue - baseValue));
  return {
    def,
    progress,
    target: active.target,
    percent: clamp((progress / active.target) * 100, 0, 100),
    complete: progress >= active.target,
    rewardClaimed: active.rewardClaimed,
    remainingMs: current.remainingMs,
    label: def.objective.label,
  };
}

/**
 * Sincroniza o evento com o relógio: objetivo cumprido paga a recompensa
 * uma única vez (dinheiro + XP bônus); evento expirado encerra e entra em
 * resfriamento, sem punição além de perder a recompensa não cumprida.
 * Devolve avisos para a fila de notificações.
 */
export function syncEntertainmentEvent(state, metrics, now = Date.now()) {
  ensureEntertainmentState(state);
  const ent = state.entertainment;
  const notices = [];
  const active = ent.activeEvent;
  if (!active) return notices;
  const def = entertainmentEventById(active.id);
  if (!def) {
    ent.activeEvent = null;
    return notices;
  }
  if (now < active.endsAt) {
    const progress = eventProgress(state, metrics, now);
    if (progress?.complete && !active.rewardClaimed) {
      active.rewardClaimed = true;
      ent.stats.eventsCompleted += 1;
      ent.stats.eventRewards = round2(ent.stats.eventRewards + def.reward.money);
      state.stats.money = round2(state.stats.money + def.reward.money);
      recordFinanceEvent(state, {
        category: 'recompensas', label: `Recompensa do evento ${def.name}`,
        amount: def.reward.money, now,
      });
      if (state.economy) {
        state.economy.totalRewards = round2(
          (state.economy.totalRewards ?? 0) + def.reward.money,
        );
      }
      if (state.missions) {
        state.missions.bonusXp = clamp(
          (state.missions.bonusXp ?? 0) + def.reward.xp, 0, 1e6,
        );
      }
      notices.push({
        type: 'event-complete', def,
        message: `Objetivo do evento ${def.name} cumprido: +R$ ${def.reward.money.toLocaleString('pt-BR')} e +${def.reward.xp} XP`,
      });
    }
    return notices;
  }
  // Expirou: encerra, resfriamento a partir do fim programado.
  ent.activeEvent = null;
  ent.cooldownUntil = active.endsAt + def.cooldownMinutes * 60000;
  notices.push({
    type: 'event-ended', def,
    message: active.rewardClaimed
      ? `O evento ${def.name} terminou. Obrigado pela festa!`
      : `O evento ${def.name} terminou sem cumprir o objetivo.`,
  });
  return notices;
}

/** Catálogo de eventos com estado para a interface. */
export function eventCatalogReport(state, metrics, now = Date.now()) {
  ensureEntertainmentState(state);
  const ent = state.entertainment;
  const current = activeEventOf(state, now);
  const progress = eventProgress(state, metrics, now);
  return {
    active: current
      ? {
        def: current.def,
        remainingMs: current.remainingMs,
        progress: progress?.progress ?? 0,
        target: current.active.target,
        percent: progress?.percent ?? 0,
        complete: progress?.complete ?? false,
        rewardClaimed: current.active.rewardClaimed,
      }
      : null,
    cooldownUntil: ent.cooldownUntil ?? 0,
    cooldownRemainingMs: Math.max(0, (ent.cooldownUntil ?? 0) - now),
    stats: { ...ent.stats },
    events: ENTERTAINMENT_EVENTS.map((def) => {
      const gaps = eventRequirementGaps(state, def);
      const isActive = current?.def.id === def.id;
      const cooling = !current && now < (ent.cooldownUntil ?? 0);
      return {
        def,
        gaps,
        target: eventObjectiveTarget(state, def),
        status: isActive
          ? 'ativo'
          : current
            ? 'outro-ativo'
            : cooling
              ? 'resfriamento'
              : gaps.length
                ? 'bloqueado'
                : spendableMoney(state) < def.cost
                  ? 'sem-saldo'
                  : 'disponivel',
      };
    }),
  };
}
