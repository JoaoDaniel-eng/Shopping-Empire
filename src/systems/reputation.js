// ─────────────────────────────────────────────────────────────────────────────
// Reputação, satisfação e popularidade (Prompt 09) — lógica pura e testável.
//
// Evolução do cálculo que existia (reputação 3,0–5,0 do Prompt 06), sem
// sistema paralelo e sem duplicar contas: a satisfação por loja continua
// sendo calculada na economia (economy.js) e aqui ela vira um dos
// componentes da satisfação dos visitantes e da reputação geral.
//
// Modelo:
// - REPUTAÇÃO 0–100: pontuação-alvo = soma de fatores reais com teto
//   (presença, variedade, nível das lojas, qualidade do atendimento,
//   capacidade vs. demanda/fila, infraestrutura, organização e satisfação
//   dos visitantes). A pontuação exibida persegue o alvo gradualmente
//   (suavização exponencial, subida mais rápida que a queda) e é
//   persistida: não pula a cada ação, não oscila e não exige ficar
//   conectado — com o jogo fechado ela simplesmente fica onde estava.
// - CATEGORIAS: Desconhecido → Local → Popular → Reconhecido →
//   Prestigiado → Referência comercial, pela pontuação suavizada. Cada
//   categoria alcançada libera uma decoração real no mapa (persistida e
//   nunca retirada, mesmo se a categoria cair depois) e aumenta a atração
//   via popularidade. Nenhuma trava nova sobre lojas/expansões.
// - SATISFAÇÃO DOS VISITANTES 0–100: espera/fila, qualidade nas lojas,
//   variedade, disponibilidade (capacidade ociosa), organização e
//   infraestrutura — componentes reais, sem fingir emoção individual.
// - AVALIAÇÃO POR LOJA 0–100 (estrelas = avaliação/20): nível, equipe,
//   fila, produtividade, melhorias especiais e bônus de setor.
// - POPULARIDADE 0–100: função de reputação, lojas/variedade, expansões e
//   nível do shopping. É ela que mexe no fluxo potencial de visitantes
//   (substitui o ajuste leve de reputação do Prompt 06, sem duplicar):
//   início aproximadamente neutro, complexo desenvolvido ~+35% de fluxo.
//   Popularidade é um fator entre vários (fluxo base, lojas, variedade,
//   nível e capacidade continuam mandando no resultado).
//
// Este módulo não conhece Three.js, DOM nem a economia: recebe o relatório
// econômico pronto (computeEconomy) e o estado. A popularidade, usada pelo
// fluxo dentro da própria economia, depende só do estado persistido —
// assim projeções e resultado real usam exatamente o mesmo número.
// ─────────────────────────────────────────────────────────────────────────────

import { LOTS, categoryLabel, lotById, storeDefById } from '../data/catalog.js';
import {
  REPUTATION_CATEGORIES, REPUTATION_CONFIG, REPUTATION_DECOR_IDS,
} from '../data/reputationConfig.js';
import { decorationEffects } from './decoration.js';
import { entertainmentDiversity, eventEffects } from './entertainment.js';
import { parkingReport } from './parking.js';
import { mobilityReport } from './mobility.js';
import { architectureEffects, circulationReport, unlockedFloor } from './floors.js';
import { administrationEffects } from './administration.js';
import { operationsEffects } from './operations.js';
import { marketingEffects } from './marketing.js';
import { brandReputationPoints, commercialPopularityBonus } from './commercial.js';
import { specialPopularityBonus } from './specialVisitors.js';
import { seasonalPopularityBonus } from './seasonal.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;
const finiteOr = (v, fallback) => (Number.isFinite(v) ? v : fallback);

/** Categoria correspondente a uma pontuação (com índice 0–5). */
export function categoryForScore(score) {
  const value = clamp(finiteOr(score, 0), 0, 100);
  let found = REPUTATION_CATEGORIES[0];
  let index = 0;
  REPUTATION_CATEGORIES.forEach((category, i) => {
    if (value >= category.min) {
      found = category;
      index = i;
    }
  });
  return { ...found, index };
}

/** Estrelas de leitura rápida derivadas de uma pontuação 0–100. */
export const starsForScore = (score) => round1(clamp(finiteOr(score, 0), 0, 100) / 20);

/** Pontuação suavizada persistida (com reserva para saves/fixtures). */
export function reputationScoreOf(state) {
  const persisted = Number(state?.reputation?.score);
  if (Number.isFinite(persisted)) return clamp(persisted, 0, 100);
  const legacy = Number(state?.stats?.reputation);
  // Valor legado 0–5 (save anterior ao Prompt 09) não é pontuação 0–100:
  // quem migra deriva a pontuação do estado real (sanitizeReputationState).
  if (Number.isFinite(legacy) && legacy > 5) return clamp(legacy, 0, 100);
  return 20;
}

function storeCategories(state) {
  return new Set(
    (state.stores ?? []).map((s) => storeDefById(s.typeId)?.category).filter(Boolean),
  );
}

/**
 * Popularidade atual (0–100) e o fator de fluxo que ela aplica.
 * Depende só do estado persistido (reputação suavizada, lojas, categorias,
 * expansões, nível) — é o número que economy.footTrafficPerMin usa.
 */
export function popularityFor(state, config = REPUTATION_CONFIG) {
  const p = config.popularity;
  const stores = (state.stores ?? []).length;
  const categories = storeCategories(state).size;
  const expansions = (state.expansionsUnlocked ?? []).length;
  const mallLevel = clamp(Math.round(state.stats?.mallLevel) || 1, 1, 10);
  const reputation = reputationScoreOf(state);
  const parts = {
    reputation: reputation * p.reputationWeight,
    // Beleza do shopping (Etapa 11): bônus pequeno e com teto, só sobre a
    // beleza acima do paisagismo base — shopping bonito atrai mais gente.
    beauty: decorationEffects(state).popularityBonus,
    // Arquitetura/andares (Etapa 13): bônus com teto próprio.
    architecture: architectureEffects(state).popularityBonus,
    // Entretenimento (Etapa 14): diversidade de atrações + evento ativo,
    // bônus com teto próprio (evento é temporário).
    entertainment: entertainmentDiversity(state).popularityBonus
      + eventEffects(state).popularityBonus,
    // Marketing (Etapa 15): força da marca do departamento, com teto.
    administration: administrationEffects(state).marketingPopularity,
    // Campanhas/promoções/eventos (Etapa 16): popularidade temporária com
    // teto próprio e decaimento — some quando a ação termina.
    marketing: marketingEffects(state).popularityBonus,
    // Marcas/âncoras (Etapa 18): prestígio médio + âncoras, tetos próprios.
    commercial: commercialPopularityBonus(state).total,
    // Visitantes especiais (Etapa 25): avaliações recentes + fidelidade,
    // teto +4 (avaliação ruim tira no máximo 1 ponto — sem punição injusta).
    specialVisitors: specialPopularityBonus(state),
    // Data comemorativa organizada (Etapa 26): teto +5, some ao encerrar.
    seasonal: seasonalPopularityBonus(state),
    stores: p.storesMax * Math.sqrt(clamp(stores, 0, 15) / 15),
    categories: p.categoriesMax * (clamp(categories, 1, 6) - 1) / 5,
    expansions: p.expansionsMax * clamp(expansions, 0, 5) / 5,
    mallLevel: p.mallLevelMax * (mallLevel - 1) / 9,
  };
  const score = clamp(Object.values(parts).reduce((sum, v) => sum + v, 0), 0, 100);
  const trafficFactor = 1 + (score - p.trafficReference) * p.trafficWeight;
  return {
    score: round1(score),
    parts,
    trafficFactor,
    trafficPercent: round1((trafficFactor - 1) * 100),
  };
}

/** Fator multiplicador do fluxo de visitantes vindo da popularidade. */
export function popularityTrafficFactor(state, config = REPUTATION_CONFIG) {
  if (!(state.stores ?? []).length) return 1;
  return popularityFor(state, config).trafficFactor;
}

// ── Métricas compartilhadas (estado + relatório econômico) ──────────────────

function sharedMetrics(state, report) {
  const instances = state.stores ?? [];
  const econStores = report?.stores ?? [];
  const instanceById = new Map(instances.map((s) => [s.id, s]));
  const categories = storeCategories(state);
  const expansions = (state.expansionsUnlocked ?? []).length;
  const mallLevel = clamp(Math.round(state.stats?.mallLevel) || 1, 1, 10);

  const avgStoreLevel = instances.length
    ? instances.reduce((sum, s) => sum + clamp(s.level ?? 1, 1, 10), 0) / instances.length
    : 1;

  // Qualidade do atendimento por loja (0–1): equipe completa, gerente,
  // supervisor e nível médio da equipe.
  const serviceQualityOf = (econ) => {
    const instance = instanceById.get(econ.storeId);
    const roster = instance?.staff ?? [];
    const avgStaffLevel = roster.length
      ? roster.reduce((sum, e) => sum + clamp(e.level ?? 1, 1, 5), 0) / roster.length
      : 1;
    const w = REPUTATION_CONFIG.factors.service;
    return clamp(
      (econ.automationComplete ? w.completeWeight : 0)
        + (econ.hasManager ? w.managerWeight : 0)
        + ((econ.roleCounts?.supervisor ?? 0) > 0 ? w.supervisorWeight : 0)
        + w.staffLevelWeight * (avgStaffLevel - 1) / 4,
      0, 1,
    );
  };
  const avgServiceQuality = econStores.length
    ? econStores.reduce((sum, s) => sum + serviceQualityOf(s), 0) / econStores.length
    : 0;
  const supervisedRatio = econStores.length
    ? econStores.filter((s) => (s.roleCounts?.supervisor ?? 0) > 0 || s.hasManager).length
      / econStores.length
    : 0;
  const automatedCount = econStores.filter((s) => s.automationComplete).length;

  // Fila: fração da demanda que chega a ser atendida; e capacidade ociosa
  // (headroom) entre o atendido e o teto físico/equipe.
  const traffic = report?.footTrafficPerMin ?? 0;
  const served = report?.totals?.customersPerMin ?? 0;
  const servedRatio = traffic > 0 ? clamp(served / traffic, 0, 1) : 1;
  const potential = econStores.reduce(
    (sum, s) => sum + Math.min(s.capacityThroughputPerMin ?? 0, s.staffThroughputPerMin ?? 0),
    0,
  );
  const headroomRatio = potential > 0 ? clamp((potential - served) / potential, 0, 1) : 0;

  // Organização dos setores: entre as lojas em lotes de setor, quantas
  // estão no setor da própria categoria (bônus ativo).
  const sectorStores = econStores.filter((s) => s.sectorId && s.sectorId !== 'praca-inicial');
  const sectorBonusStores = sectorStores.filter((s) => s.sectorBonusActive).length;
  const org = REPUTATION_CONFIG.factors.organization;
  const sectorScore = sectorStores.length
    ? org.neutralSectorScore
      + (1 - org.neutralSectorScore) * (sectorBonusStores / sectorStores.length)
    : org.neutralSectorScore;

  return {
    instances, econStores, instanceById, categories, expansions, mallLevel,
    avgStoreLevel, serviceQualityOf, avgServiceQuality, supervisedRatio,
    automatedCount, traffic, served, servedRatio, potential, headroomRatio,
    sectorStores, sectorBonusStores, sectorScore,
    storeSatisfaction: report?.totals?.satisfaction ?? 75,
  };
}

// ── Avaliação por loja ───────────────────────────────────────────────────────

/**
 * Avaliação 0–100 de uma loja a partir da linha dela no relatório
 * econômico + instância (nível da equipe). Devolve os fatores com pontos
 * para o painel mostrar o que mais pesa.
 */
export function storeRating(econ, instance, config = REPUTATION_CONFIG) {
  const r = config.storeRating;
  const roster = instance?.staff ?? [];
  const avgStaffLevel = roster.length
    ? roster.reduce((sum, e) => sum + clamp(e.level ?? 1, 1, 5), 0) / roster.length
    : 1;
  const w = config.factors.service;
  const serviceQuality = clamp(
    (econ.automationComplete ? w.completeWeight : 0)
      + (econ.hasManager ? w.managerWeight : 0)
      + ((econ.roleCounts?.supervisor ?? 0) > 0 ? w.supervisorWeight : 0)
      + w.staffLevelWeight * (avgStaffLevel - 1) / 4,
    0, 1,
  );
  const allocated = econ.allocatedCustomersPerMin ?? 0;
  const queueRatio = allocated > 0
    ? clamp((econ.customersPerMin ?? 0) / allocated, 0, 1)
    : 1;
  const queueScore = clamp((queueRatio - r.queueRatioFloor) / (1 - r.queueRatioFloor), 0, 1);
  const factors = [
    {
      id: 'base', label: 'Loja aberta e funcionando',
      points: r.base, max: r.base, detail: 'presença no shopping',
    },
    {
      id: 'level', label: 'Nível da loja',
      points: r.levelMax * ((clamp(econ.level ?? 1, 1, 10) - 1) / 9) ** 0.8,
      max: r.levelMax, detail: `nível ${econ.level ?? 1} de 10`,
    },
    {
      id: 'service', label: 'Equipe e atendimento',
      points: r.serviceMax * (r.serviceFloor + (1 - r.serviceFloor) * serviceQuality),
      max: r.serviceMax,
      detail: econ.automationComplete
        ? 'equipe completa (automatizada)'
        : `${econ.employees ?? roster.length} funcionário(s)${econ.hasManager ? ' · com gerente' : ''}${(econ.roleCounts?.supervisor ?? 0) > 0 ? ' · com supervisor' : ''}`,
    },
    {
      id: 'queue', label: 'Fila e espera',
      points: r.queueMax * queueScore, max: r.queueMax,
      detail: queueRatio >= 0.98
        ? 'atende todo mundo sem fila'
        : `atende ${Math.round(queueRatio * 100)}% de quem chega`,
    },
    {
      id: 'productivity', label: 'Produtividade',
      points: r.productivityMax * clamp(((econ.productivity ?? 1) - 0.7) / 0.9, 0, 1),
      max: r.productivityMax,
      detail: `${Math.round((econ.productivity ?? 1) * 100)}% de produtividade`,
    },
    {
      id: 'specials', label: 'Melhorias especiais',
      points: r.specialsMax * clamp((econ.specialUpgrades?.length ?? 0) / 3, 0, 1),
      max: r.specialsMax,
      detail: `${econ.specialUpgrades?.length ?? 0} de 3 instaladas`,
    },
    {
      id: 'sector', label: 'Bônus de setor',
      points: econ.sectorBonusActive ? r.sectorBonus : 0, max: r.sectorBonus,
      detail: econ.sectorBonusActive
        ? `no setor certo (${econ.sectorName})`
        : 'sem bônus de setor',
    },
  ];
  const score = clamp(factors.reduce((sum, f) => sum + f.points, 0), 0, 100);
  return {
    storeId: econ.storeId, name: econ.name, typeId: econ.typeId,
    score: round1(score), stars: starsForScore(score),
    satisfaction: econ.satisfaction ?? 0,
    queueRatio, serviceQuality, factors,
  };
}

/** Avaliações de todas as lojas, da melhor para a pior. */
export function storeRatings(state, report, config = REPUTATION_CONFIG) {
  const instanceById = new Map((state.stores ?? []).map((s) => [s.id, s]));
  return (report?.stores ?? [])
    .map((econ) => storeRating(econ, instanceById.get(econ.storeId), config))
    .sort((a, b) => b.score - a.score);
}

/**
 * Relatório de estacionamento coerente com o relatório econômico: usa o
 * que a economia já calculou (mesma demanda) ou recalcula da demanda.
 */
function parkingFor(state, report) {
  if (report?.parking) return report.parking;
  const demand = report?.demandTrafficPerMin ?? report?.footTrafficPerMin ?? 0;
  return parkingReport(state, demand);
}

// ── Satisfação dos visitantes ────────────────────────────────────────────────

/**
 * Satisfação dos visitantes 0–100 com os componentes principais.
 * Reaproveita a satisfação por loja da economia como "qualidade percebida"
 * (sem recalcular) e soma espera, variedade, disponibilidade, organização
 * e infraestrutura — tudo de dados reais do estado/relatório.
 */
export function visitorSatisfaction(state, report, config = REPUTATION_CONFIG) {
  const m = sharedMetrics(state, report);
  const weights = config.visitorSatisfaction.weights;
  const waitScore = 100 * clamp((m.servedRatio - 0.2) / 0.8, 0, 1) ** 0.7;
  const varietyScore = 35 + 65 * (clamp(m.categories.size, 1, 6) - 1) / 5;
  const availabilityScore = 15 + 85 * clamp(m.headroomRatio / 0.45, 0, 1);
  const organizationScore = 100 * m.sectorScore;
  const infrastructureScore = 30
    + 45 * clamp(m.expansions, 0, 5) / 5
    + 25 * (m.mallLevel - 1) / 9;
  const components = [
    {
      id: 'wait', label: 'Tempo de espera', score: waitScore, weight: weights.wait,
      detail: m.servedRatio >= 0.98
        ? 'sem filas: todos são atendidos'
        : `${Math.round(m.servedRatio * 100)}% dos visitantes são atendidos sem esperar demais`,
    },
    {
      id: 'quality', label: 'Qualidade nas lojas', score: m.storeSatisfaction,
      weight: weights.quality,
      detail: 'satisfação média de quem compra nas lojas',
    },
    {
      id: 'variety', label: 'Variedade', score: varietyScore, weight: weights.variety,
      detail: `${m.categories.size} categoria(s) de lojas abertas`,
    },
    {
      id: 'availability', label: 'Disponibilidade', score: availabilityScore,
      weight: weights.availability,
      detail: m.headroomRatio > 0.25
        ? 'lojas com folga para atender'
        : 'lojas perto do limite de atendimento',
    },
    {
      id: 'organization', label: 'Organização', score: organizationScore,
      weight: weights.organization,
      detail: m.sectorStores.length
        ? `${m.sectorBonusStores} de ${m.sectorStores.length} loja(s) de setor no lugar certo`
        : 'praça principal organizada',
    },
    {
      id: 'infrastructure', label: 'Infraestrutura', score: infrastructureScore,
      weight: weights.infrastructure,
      detail: `${m.expansions} setor(es) com pracinha e estacionamento · shopping nível ${m.mallLevel}`,
    },
  ];
  // Beleza e decoração (Etapa 11): bônus direto com teto sobre a média
  // ponderada — ambiente bonito deixa o visitante mais satisfeito, e essa
  // satisfação alimenta a reputação pelo fator existente (sem dupla
  // contagem). O componente aparece no painel com a composição da beleza.
  const decor = decorationEffects(state);
  components.push({
    id: 'beauty', label: 'Beleza e decoração', score: decor.beauty.score,
    weight: 0,
    detail: decor.satisfactionBonus > 0
      ? `beleza ${Math.round(decor.beauty.score)}/100 · +${decor.satisfactionBonus.toLocaleString('pt-BR')} pontos de satisfação`
      : `beleza ${Math.round(decor.beauty.score)}/100 · decore em Decorar para agradar mais`,
  });
  // Conveniência do estacionamento (Etapa 12): vagas folgadas, preço justo
  // e infraestrutura cuidada agradam; lotado ou caro pesa. Bônus direto com
  // teto, como a beleza — alimenta a reputação pelo fator satisfação, sem
  // contar duas vezes.
  const parking = parkingFor(state, report);
  components.push({
    id: 'parking', label: 'Estacionamento', score: parking.adequacyScore,
    weight: 0,
    detail: `${parking.capacity} vaga(s), ${parking.status} · preço ${parking.priceLabel} por permanência · ${
      parking.satisfactionBonus >= 0 ? '+' : ''}${parking.satisfactionBonus.toLocaleString('pt-BR')} pontos de satisfação`,
  });
  const architecture = architectureEffects(state);
  const circulation = report?.circulation ?? circulationReport(state, report?.footTrafficPerMin);
  components.push({
    id: 'architecture', label: 'Arquitetura e circulação',
    score: clamp(45 + architecture.level * 2 + unlockedFloor(state) * 10
      + circulation.satisfactionBonus * 6, 0, 100),
    weight: 0,
    detail: unlockedFloor(state) > 0
      ? `${unlockedFloor(state)} andar(es) superior(es) · circulação ${circulation.status} (${circulation.capacity}/${circulation.demand} pessoas/min) · +${architecture.satisfactionBonus.toLocaleString('pt-BR')} pontos de satisfação`
      : `arquitetura nível ${architecture.level} · +${architecture.satisfactionBonus.toLocaleString('pt-BR')} pontos de satisfação`,
  });
  // Diversidade de entretenimento (Etapa 14): bônus direto com teto, como
  // beleza/estacionamento — alimenta a reputação pelo fator satisfação
  // existente, sem contar duas vezes.
  const entertainment = entertainmentDiversity(state);
  components.push({
    id: 'entertainment', label: 'Entretenimento e atrações',
    score: entertainment.score, weight: 0,
    detail: entertainment.count
      ? `${entertainment.count} atração(ões) em ${entertainment.groupCount} frente(s) · permanência média ~${entertainment.avgStayMinutes} min · +${entertainment.satisfactionBonus.toLocaleString('pt-BR')} pontos de satisfação`
      : 'nenhuma atração ainda · construa cinema, boliche ou parque infantil para segurar o visitante',
  });
  // Departamentos (Etapa 15) + qualidade operacional por área (Etapa 17),
  // SEM dupla contagem: atendimento e coordenação continuam vindo da
  // eficiência dos departamentos; limpeza e segurança passam a ser
  // medidas por área (nível de limpeza/cobertura reais), somadas à
  // conservação e às ocorrências ativas, tudo com tetos por componente.
  const administration = administrationEffects(state);
  const quality = operationsEffects(state);
  const administrationBonus = round1(clamp(
    (administration.satisfactionParts?.customer ?? 0)
      + (administration.satisfactionParts?.general ?? 0)
      + quality.satisfactionBonus,
    -10, 10,
  ));
  components.push({
    id: 'administration', label: 'Administração e departamentos',
    score: administration.averageEfficiency,
    weight: 0,
    detail: `${administration.totals.departmentsUnlocked} departamento(s) · eficiência média ${Math.round(administration.averageEfficiency)}/100 · atendimento e coordenação na satisfação`,
  });
  components.push({
    id: 'operational-quality', label: 'Limpeza, segurança e conservação',
    score: quality.quality,
    weight: 0,
    detail: `limpeza ${Math.round(quality.cleanliness)}/100 · segurança ${Math.round(quality.coverage)}/100 · conservação ${Math.round(quality.conservation)}/100${quality.occurrences ? ` · ${quality.occurrences} ocorrência(s) ativa(s)` : ''} · ${quality.satisfactionBonus >= 0 ? '+' : ''}${quality.satisfactionBonus.toLocaleString('pt-BR')} pontos de satisfação`,
  });
  // Mobilidade urbana (Etapa 23): acesso fácil agrada, congestionamento
  // pesa — bônus direto com teto, como estacionamento/beleza.
  const mobility = report?.mobility
    ?? mobilityReport(state, report?.demandTrafficPerMin ?? 0);
  components.push({
    id: 'mobility', label: 'Mobilidade e transporte',
    score: mobility.efficiency, weight: 0,
    detail: mobility.activeLines || mobility.stopsBuilt
      ? `${mobility.activeLines} linha(s) de ônibus · ${mobility.stopsBuilt} ponto(s) · trânsito ${mobility.congestion.status} · ${mobility.satisfactionBonus >= 0 ? '+' : ''}${mobility.satisfactionBonus.toLocaleString('pt-BR')} pontos de satisfação`
      : 'sem transporte construído · pontos de ônibus e táxi atraem quem não tem carro',
  });
  const score = clamp(
    components.reduce((sum, c) => sum + c.score * c.weight, 0)
      + decor.satisfactionBonus + parking.satisfactionBonus
      + architecture.satisfactionBonus + entertainment.satisfactionBonus
      + administrationBonus + mobility.satisfactionBonus,
    0, 100,
  );
  return {
    score: round1(score), components, metrics: m,
    beauty: decor.beauty, beautyBonus: decor.satisfactionBonus,
    parking, parkingBonus: parking.satisfactionBonus,
    architecture, architectureBonus: architecture.satisfactionBonus, circulation,
    entertainment, entertainmentBonus: entertainment.satisfactionBonus,
    administration, administrationBonus,
    quality, qualityBonus: quality.satisfactionBonus,
    mobility, mobilityBonus: mobility.satisfactionBonus,
  };
}

// ── Pontuação-alvo da reputação ──────────────────────────────────────────────

/**
 * Pontuação-alvo 0–100 e o detalhamento fator a fator (pontos/teto).
 * É para onde a reputação suavizada caminha com o estado atual.
 */
export function reputationTarget(state, report, config = REPUTATION_CONFIG) {
  const satisfaction = visitorSatisfaction(state, report, config);
  const m = satisfaction.metrics;
  const f = config.factors;
  const stores = m.instances.length;
  const factors = [
    {
      id: 'presence', label: 'Presença no bairro',
      points: stores > 0 ? f.presence.max : 0, max: f.presence.max,
      detail: 'shopping aberto e funcionando',
    },
    {
      id: 'variety', label: 'Lojas e variedade',
      // Marcas de prestígio (Etapa 18) somam dentro do mesmo teto de
      // variedade: shopping com marcas fortes é mais conhecido, sem
      // inflar a soma dos fatores nem passar de 100.
      points: Math.min(f.variety.max,
        f.variety.storesMax * Math.sqrt(clamp(stores, 0, f.variety.maxStores) / f.variety.maxStores)
        + f.variety.categoriesMax * (clamp(m.categories.size, 1, f.variety.maxCategories) - 1)
          / (f.variety.maxCategories - 1)
        + brandReputationPoints(state)),
      max: f.variety.max,
      detail: `${stores} loja(s) em ${m.categories.size} categoria(s) · marcas +${brandReputationPoints(state).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}`,
    },
    {
      id: 'storeLevel', label: 'Nível dos estabelecimentos',
      points: f.storeLevel.max * ((m.avgStoreLevel - 1) / 9) ** 0.8,
      max: f.storeLevel.max,
      detail: `nível médio ${m.avgStoreLevel.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} de 10`,
    },
    {
      id: 'service', label: 'Qualidade do atendimento',
      points: f.service.max * (f.service.floor + (1 - f.service.floor) * m.avgServiceQuality),
      max: f.service.max,
      detail: m.automatedCount
        ? `${m.automatedCount} loja(s) com equipe completa`
        : 'equipes base, sem automação ainda',
    },
    {
      id: 'capacity', label: 'Capacidade de atendimento',
      points: f.capacity.max
        * clamp((m.servedRatio - f.capacity.ratioFloor) / (1 - f.capacity.ratioFloor), 0, 1),
      max: f.capacity.max,
      detail: m.servedRatio >= 0.98
        ? 'atende toda a demanda, sem fila'
        : `atende ${Math.round(m.servedRatio * 100)}% da demanda (fila no resto)`,
    },
    {
      id: 'infrastructure', label: 'Infraestrutura',
      // Etapa 12: dentro dos mesmos 12 pontos, o estacionamento e as
      // melhorias de infraestrutura valem até 3 (adequação + trilhas).
      points: Math.min(f.infrastructure.max,
        f.infrastructure.sectorsMax * clamp(m.expansions, 0, f.infrastructure.maxSectors)
          / f.infrastructure.maxSectors
        + f.infrastructure.mallLevelMax * (m.mallLevel - 1) / (f.infrastructure.maxMallLevel - 1)
        + (f.infrastructure.parkingMax ?? 0) * satisfaction.parking.infraQuality
        // Etapa 13: andares/arquitetura dentro do mesmo teto de 12.
        + Math.min(2, unlockedFloor(state) * 0.6
          + architectureEffects(state).level * 0.08)),
      max: f.infrastructure.max,
      detail: `${m.expansions} de 5 setores · ${unlockedFloor(state)} andar(es) superior(es) · ${satisfaction.parking.capacity} vaga(s) (${satisfaction.parking.status})`,
    },
    {
      id: 'organization', label: 'Organização e segurança',
      // Segurança (Etapas 15+17) dentro do mesmo teto de organização:
      // a cobertura real das áreas vale até ±2,5 pontos, sem inflar a soma
      // nem contar a eficiência do departamento uma segunda vez.
      points: clamp(
        f.organization.sectorMax * m.sectorScore
          + f.organization.supervisionMax * m.supervisedRatio
          + satisfaction.quality.securityReputation,
        0, f.organization.max,
      ),
      max: f.organization.max,
      detail: `${m.sectorStores.length
        ? `${m.sectorBonusStores} de ${m.sectorStores.length} loja(s) de setor no lugar certo`
        : 'praça mista organizada'} · cobertura de segurança ${Math.round(satisfaction.quality.coverage)}/100 · limpeza ${Math.round(satisfaction.quality.cleanliness)}/100`,
    },
    {
      id: 'satisfaction', label: 'Satisfação dos visitantes',
      points: f.satisfaction.max
        * clamp((satisfaction.score - f.satisfaction.floor) / f.satisfaction.span, 0, 1),
      max: f.satisfaction.max,
      detail: `visitantes em ${Math.round(satisfaction.score)}/100`,
    },
  ];
  const target = clamp(factors.reduce((sum, factor) => sum + factor.points, 0), 0, 100);
  return { target: round1(target), factors, satisfaction, metrics: m };
}

// ── Estado persistido: derivação, saneamento e sincronização ────────────────

function decorationsUpTo(peakIndex) {
  return REPUTATION_CATEGORIES
    .slice(0, peakIndex + 1)
    .filter((c) => c.decor)
    .map((c) => c.decor.id);
}

/**
 * Estado de reputação derivado do estado real do shopping (partida nova ou
 * migração de save antigo): a pontuação nasce no alvo atual — sem salto
 * artificial e sem enxurrada de avisos (marcos já alcançados nascem
 * marcados como avisados).
 */
export function deriveReputationState(state, report, now = Date.now()) {
  const { target, satisfaction } = reputationTarget(state, report);
  const category = categoryForScore(target);
  const ratings = storeRatings(state, report);
  const popularity = popularityFor({ ...state, reputation: { score: target } });
  const storeRatingNotified = {};
  for (const rating of ratings) {
    const reached = REPUTATION_CONFIG.storeRating.milestones
      .filter((milestone) => rating.score >= milestone);
    if (reached.length) storeRatingNotified[rating.storeId] = Math.max(...reached);
  }
  return {
    score: target,
    target,
    peakCategoryIndex: category.index,
    decorations: decorationsUpTo(category.index),
    notified: {
      satisfaction: REPUTATION_CONFIG.satisfactionMilestones
        .filter((milestone) => satisfaction.score >= milestone),
      popularity: REPUTATION_CONFIG.popularity.milestones
        .filter((milestone) => popularity.score >= milestone),
      storeRatings: storeRatingNotified,
    },
    lastSyncAt: now,
  };
}

/**
 * Saneia state.reputation a partir do save. Save sem reputação (anterior ao
 * Prompt 09) deriva do estado real; valores adulterados são limitados e
 * decorações/marcos inválidos descartados. O relógio de suavização parte
 * do agora: tempo com o jogo fechado não move a reputação.
 */
export function sanitizeReputationState(state, raw, report, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || !Number.isFinite(Number(raw.score))) {
    state.reputation = deriveReputationState(state, report, now);
  } else {
    const score = clamp(Number(raw.score), 0, 100);
    const category = categoryForScore(score);
    const peakCategoryIndex = clamp(
      Math.max(Math.round(Number(raw.peakCategoryIndex)) || 0, category.index),
      0, REPUTATION_CATEGORIES.length - 1,
    );
    const validDecor = new Set(REPUTATION_DECOR_IDS);
    const decorations = [...new Set([
      ...(Array.isArray(raw.decorations) ? raw.decorations.filter((id) => validDecor.has(id)) : []),
      ...decorationsUpTo(peakCategoryIndex),
    ])];
    const milestoneList = (value, allowed) => (Array.isArray(value)
      ? [...new Set(value.map(Number).filter((n) => allowed.includes(n)))]
      : []);
    const storeRatingsNotified = {};
    if (raw.notified?.storeRatings && typeof raw.notified.storeRatings === 'object') {
      const validStoreIds = new Set((state.stores ?? []).map((s) => s.id));
      for (const [storeId, milestone] of Object.entries(raw.notified.storeRatings)) {
        const value = Number(milestone);
        if (validStoreIds.has(storeId)
          && REPUTATION_CONFIG.storeRating.milestones.includes(value)) {
          storeRatingsNotified[storeId] = value;
        }
      }
    }
    state.reputation = {
      score: round2(score),
      target: clamp(finiteOr(Number(raw.target), score), 0, 100),
      peakCategoryIndex,
      decorations,
      notified: {
        satisfaction: milestoneList(
          raw.notified?.satisfaction, REPUTATION_CONFIG.satisfactionMilestones,
        ),
        popularity: milestoneList(
          raw.notified?.popularity, REPUTATION_CONFIG.popularity.milestones,
        ),
        storeRatings: storeRatingsNotified,
      },
      lastSyncAt: now,
    };
  }
  state.stats.reputation = round1(state.reputation.score);
  return state.reputation;
}

/**
 * Avança a reputação suavizada em direção ao alvo pelo tempo de jogo
 * decorrido, atualiza categoria/decorações e coleta eventos discretos
 * (subiu de categoria, marco de satisfação/popularidade, loja com
 * avaliação elevada) — cada marco avisa uma única vez.
 */
export function syncReputation(state, report, now = Date.now()) {
  if (!state.reputation || !Number.isFinite(state.reputation.score)) {
    sanitizeReputationState(state, state.reputation, report, now);
  }
  const rep = state.reputation;
  const { target, satisfaction } = reputationTarget(state, report);
  const ratings = storeRatings(state, report);

  const lastSyncAt = finiteOr(rep.lastSyncAt, now);
  const elapsedSeconds = clamp((now - lastSyncAt) / 1000, 0,
    REPUTATION_CONFIG.smoothing.maxStepSeconds);
  const tau = target >= rep.score
    ? REPUTATION_CONFIG.smoothing.riseTauSeconds
    : REPUTATION_CONFIG.smoothing.fallTauSeconds;
  const step = 1 - Math.exp(-elapsedSeconds / tau);
  rep.score = round2(clamp(rep.score + (target - rep.score) * step, 0, 100));
  if (Math.abs(target - rep.score) < 0.01) rep.score = target;
  rep.target = target;
  rep.lastSyncAt = now;
  state.stats.reputation = round1(rep.score);

  const category = categoryForScore(rep.score);
  const events = [];
  let decorationsChanged = false;
  if (category.index > rep.peakCategoryIndex) {
    rep.peakCategoryIndex = category.index;
    const unlocked = decorationsUpTo(category.index)
      .filter((id) => !rep.decorations.includes(id));
    rep.decorations = [...rep.decorations, ...unlocked];
    decorationsChanged = unlocked.length > 0;
    events.push({
      type: 'category', category, decor: category.decor,
      score: rep.score,
    });
  }

  const popularity = popularityFor(state);
  for (const milestone of REPUTATION_CONFIG.satisfactionMilestones) {
    if (satisfaction.score >= milestone && !rep.notified.satisfaction.includes(milestone)) {
      rep.notified.satisfaction.push(milestone);
      events.push({ type: 'satisfaction', milestone, value: satisfaction.score });
    }
  }
  for (const milestone of REPUTATION_CONFIG.popularity.milestones) {
    if (popularity.score >= milestone && !rep.notified.popularity.includes(milestone)) {
      rep.notified.popularity.push(milestone);
      events.push({ type: 'popularity', milestone, value: popularity.score });
    }
  }
  for (const rating of ratings) {
    const notified = rep.notified.storeRatings[rating.storeId] ?? 0;
    const reached = REPUTATION_CONFIG.storeRating.milestones
      .filter((milestone) => rating.score >= milestone && milestone > notified);
    if (reached.length) {
      const milestone = Math.max(...reached);
      rep.notified.storeRatings[rating.storeId] = milestone;
      events.push({
        type: 'storeRating', storeId: rating.storeId, name: rating.name,
        milestone, rating: rating.score, stars: rating.stars,
      });
    }
  }

  return {
    score: rep.score,
    target,
    category,
    peakCategoryIndex: rep.peakCategoryIndex,
    decorations: [...rep.decorations],
    decorationsChanged,
    satisfaction,
    popularity,
    ratings,
    events,
  };
}

// ── Relatório para o painel ──────────────────────────────────────────────────

function buildTips(state, report, targetInfo, ratings) {
  const m = targetInfo.metrics;
  const positives = [];
  const improvements = [];

  for (const factor of [...targetInfo.factors]
    .sort((a, b) => (b.points / b.max) - (a.points / a.max))) {
    if (factor.points / factor.max >= 0.72 && positives.length < 3) {
      positives.push(`${factor.label}: ${factor.detail}.`);
    }
  }
  if (ratings[0] && ratings[0].score >= 75) {
    positives.push(
      `${ratings[0].name} é a loja mais bem avaliada (${Math.round(ratings[0].score)}/100).`,
    );
  }

  // Fila: loja que menos atende quem chega, com a dica certa pelo gargalo.
  const queued = [...m.econStores]
    .filter((s) => s.allocatedCustomersPerMin > 0)
    .sort((a, b) => (a.customersPerMin / a.allocatedCustomersPerMin)
      - (b.customersPerMin / b.allocatedCustomersPerMin))[0];
  if (queued && queued.customersPerMin / queued.allocatedCustomersPerMin < 0.78) {
    const staffBottleneck = queued.staffThroughputPerMin < queued.capacityThroughputPerMin;
    improvements.push(staffBottleneck
      ? `Fila no ${queued.name}: contrate um atendente ou caixa, ou evolua a equipe.`
      : `Fila no ${queued.name}: suba o nível da loja para ampliar a capacidade.`);
  }
  if (m.categories.size < 6) {
    const present = m.categories;
    const missing = ['alimentacao', 'moda', 'tecnologia', 'beleza', 'lazer', 'servicos', 'casa', 'saude']
      .filter((id) => !present.has(id))
      .map((id) => categoryLabel(id).toLowerCase());
    const freeUnlocked = LOTS.filter((lot) => {
      const occupied = (state.stores ?? []).some((s) => s.lotId === lot.id);
      const unlocked = lot.sectorId === 'praca-inicial'
        || (state.expansionsUnlocked ?? []).includes(lot.sectorId);
      return !occupied && unlocked;
    }).length;
    improvements.push(freeUnlocked > 0
      ? `Pouca variedade (${m.categories.size} categoria(s)): abra uma loja de ${missing[0]} num lote livre.`
      : `Pouca variedade (${m.categories.size} categoria(s)): desbloqueie um setor para abrir lojas de ${missing[0]}.`);
  }
  const withoutSupervisor = m.econStores
    .filter((s) => (s.roleCounts?.supervisor ?? 0) === 0 && !s.hasManager).length;
  if (m.instances.length >= 2 && withoutSupervisor > 0) {
    improvements.push(
      `${withoutSupervisor} loja(s) sem supervisor nem gerente: supervisão melhora atendimento e organização.`,
    );
  }
  const sectorMismatch = m.sectorStores.filter((s) => !s.sectorBonusActive);
  if (sectorMismatch.length) {
    improvements.push(
      `${sectorMismatch.length} loja(s) fora do setor da categoria (ex.: ${sectorMismatch[0].name}): no setor certo ganham +12% de vendas e +4 de satisfação.`,
    );
  }
  const circulation = report?.circulation ?? circulationReport(state, report?.footTrafficPerMin);
  if ((circulation.status === 'apertada' || circulation.status === 'insuficiente')
    && improvements.length < 4) {
    improvements.push(
      `Circulação vertical ${circulation.status} (${circulation.capacity}/${circulation.demand} pessoas/min): melhore escadas rolantes e elevadores no painel do shopping — fila no átrio derruba a satisfação das lojas superiores.`,
    );
  }
  const parking = parkingFor(state, report);
  if ((parking.status === 'apertado' || parking.status === 'lotado')
    && improvements.length < 4) {
    improvements.push(
      `Estacionamento ${parking.status} (${parking.capacity} vaga(s) para a demanda atual): expanda as vagas ou o fluxo em Infraestrutura — visitante sem vaga desiste.`,
    );
  }
  if (m.expansions < 5 && improvements.length < 4) {
    improvements.push(
      'Infraestrutura: desbloqueie o próximo setor para mais pracinhas, estacionamento e lotes.',
    );
  }
  const weakest = ratings[ratings.length - 1];
  if (weakest && weakest.score < 60 && improvements.length < 4) {
    improvements.push(
      `${weakest.name} tem a menor avaliação (${Math.round(weakest.score)}/100): evolua o nível e reforce a equipe dela.`,
    );
  }
  if (!positives.length) {
    positives.push('O shopping está aberto e atendendo: cada loja nova levanta a reputação.');
  }
  if (!improvements.length) {
    improvements.push('Nada urgente: mantenha equipes completas e lojas evoluindo.');
  }
  return { positives: positives.slice(0, 3), improvements: improvements.slice(0, 4) };
}

/**
 * Relatório completo do painel de reputação (sem mutar o estado além de
 * garantir que state.reputation exista). Números reais do estado/relatório.
 */
export function reputationReport(state, report) {
  if (!state.reputation || !Number.isFinite(state.reputation.score)) {
    sanitizeReputationState(state, state.reputation, report);
  }
  const rep = state.reputation;
  const targetInfo = reputationTarget(state, report);
  const ratings = storeRatings(state, report);
  const popularity = popularityFor(state);
  const category = categoryForScore(rep.score);
  const nextCategory = REPUTATION_CATEGORIES[category.index + 1] ?? null;
  const traffic = report?.footTrafficPerMin ?? 0;
  const trafficWithoutPopularity = popularity.trafficFactor > 0
    ? traffic / popularity.trafficFactor
    : traffic;
  const averageRating = ratings.length
    ? ratings.reduce((sum, r) => sum + r.score, 0) / ratings.length
    : 0;
  return {
    score: round1(rep.score),
    target: targetInfo.target,
    stars: starsForScore(rep.score),
    category,
    nextCategory: nextCategory
      ? { ...nextCategory, index: category.index + 1, missing: round1(nextCategory.min - rep.score) }
      : null,
    progressToNext: nextCategory
      ? clamp((rep.score - category.min) / (nextCategory.min - category.min), 0, 1)
      : 1,
    peakCategory: {
      ...REPUTATION_CATEGORIES[rep.peakCategoryIndex],
      index: rep.peakCategoryIndex,
    },
    decorations: [...rep.decorations],
    beauty: decorationEffects(state),
    factors: targetInfo.factors,
    satisfaction: targetInfo.satisfaction,
    popularity: {
      ...popularity,
      footTrafficPerMin: round1(traffic),
      extraVisitorsPerMin: round1(traffic - trafficWithoutPopularity),
    },
    ratings,
    averageRating: round1(averageRating),
    tips: buildTips(state, report, targetInfo, ratings),
    categories: REPUTATION_CATEGORIES.map((c, index) => ({
      ...c, index,
      reached: index <= rep.peakCategoryIndex,
      current: index === category.index,
    })),
  };
}
