// ─────────────────────────────────────────────────────────────────────────────
// Expansão comercial, marcas, prestígio, contratos, âncoras e setores
// comerciais (Etapa 18) — lógica pura e testável.
//
// - MARCA/PORTE/PRESTÍGIO vêm de src/data/commercialConfig.js (BRANDS).
// - PRESTÍGIO influencia peso no fluxo, vendas e satisfação da loja (tetos),
//   popularidade (prestígio médio das marcas, teto) e reputação (dentro do
//   fator variedade existente, sem inflar a soma — ver reputation.js).
// - ÂNCORAS atraem visitantes para o complexo inteiro (fluxo + popularidade,
//   com tetos) e têm limite de quantidade; uma unidade por tipo de âncora.
// - SETORES COMERCIAIS por categoria: indicadores reais (lojas, variedade,
//   receita, visitantes, satisfação, desenvolvimento) e bônus pequeno de
//   concentração coerente no mesmo setor/andar, somando ao bônus territorial
//   existente sem duplicá-lo — liberdade de posição preservada.
// - CONTRATOS simples para marcas de prestígio alto/âncoras: 3 opções,
//   duração longa, renovação com condições melhores quando o shopping evolui;
//   vencido volta à condição base sem fechar a loja nem punir. A taxa de
//   instalação entra no livro-caixa (economy.totalContractFees); aluguel e
//   participação entram pelas vendas/aluguel da economia única.
//
// Nada aqui conhece Three.js nem DOM. A economia (economy.js) aplica os
// efeitos; construção (construction.js) valida espaço/âncora/contrato.
// ─────────────────────────────────────────────────────────────────────────────

import { CATEGORIES, STORE_CATALOG, categoryLabel, lotById, storeDefById } from '../data/catalog.js';
import {
  COMMERCIAL_EFFECTS, CONTRACT_OPTIONS, brandOf, brandTierOf, contractOptionById,
  contractRequiredFor, contractTierScale, isAnchorType, prestigeTierOf, sizeOf,
} from '../data/commercialConfig.js';
import { sectorById } from '../data/expansionConfig.js';
import { floorLabel } from '../data/floorsConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';
import { brandFeeFactor } from './competition.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round2 = (v) => Math.round(v * 100) / 100;
const finiteOr = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

export { brandOf, brandTierOf, contractRequiredFor, isAnchorType, sizeOf };

// ── Estado persistido ────────────────────────────────────────────────────────

export function createCommercialState() {
  return {
    unlockedBrands: [], // tipos cuja marca já foi desbloqueada (descoberta)
    stats: {
      contractsSigned: 0,
      contractsRenewed: 0,
      contractFeesPaid: 0,
      anchorsBuilt: 0,
    },
  };
}

const validTypeIds = () => new Set(STORE_CATALOG.map((d) => d.id));

/**
 * Saneia state.commercial. Save anterior (sem o bloco) migra derivando as
 * marcas desbloqueadas das lojas já construídas — sem contrato retroativo
 * obrigatório e sem custo: contrato é escolha do jogador a partir daqui.
 */
export function sanitizeCommercialState(state, raw) {
  const commercial = createCommercialState();
  const valid = validTypeIds();
  if (raw && typeof raw === 'object') {
    if (Array.isArray(raw.unlockedBrands)) {
      commercial.unlockedBrands = [...new Set(
        raw.unlockedBrands.filter((id) => valid.has(id)),
      )];
    }
    if (raw.stats && typeof raw.stats === 'object') {
      for (const key of Object.keys(commercial.stats)) {
        commercial.stats[key] = clamp(finiteOr(raw.stats[key], 0), 0, 1e12);
        if (key !== 'contractFeesPaid') commercial.stats[key] = Math.round(commercial.stats[key]);
      }
    }
  }
  // Loja construída implica marca desbloqueada (progresso nunca é roubado).
  for (const store of state.stores ?? []) {
    if (valid.has(store.typeId) && !commercial.unlockedBrands.includes(store.typeId)) {
      commercial.unlockedBrands.push(store.typeId);
    }
  }
  state.commercial = commercial;
  return commercial;
}

export function ensureCommercialState(state) {
  if (!state.commercial || typeof state.commercial !== 'object') {
    sanitizeCommercialState(state, null);
  }
  return state.commercial;
}

/**
 * Registra marcas que acabaram de desbloquear (para descoberta/guia).
 * `isUnlockedFn(def, state)` vem de construction.js para não duplicar a
 * regra de desbloqueio. Devolve as definições novas.
 */
export function syncCommercialUnlocks(state, isUnlockedFn) {
  const commercial = ensureCommercialState(state);
  const known = new Set(commercial.unlockedBrands);
  const newly = [];
  for (const def of STORE_CATALOG) {
    if (known.has(def.id)) continue;
    if (isUnlockedFn(def, state)) {
      commercial.unlockedBrands.push(def.id);
      newly.push(def);
    }
  }
  return newly;
}

// ── Prestígio / âncoras ──────────────────────────────────────────────────────

/** Efeitos do prestígio da marca sobre a própria loja (com tetos). */
export function prestigeEffects(typeId) {
  const brand = brandOf(typeId);
  const tier = prestigeTierOf(brand.prestige);
  const above = Math.max(0, tier.index - 1); // "local" é a base neutra
  const fx = COMMERCIAL_EFFECTS;
  return {
    brand, tier,
    weightFactor: 1 + Math.min(fx.prestigeWeightCap, above * fx.prestigeWeightPerTier),
    salesFactor: 1 + Math.min(fx.prestigeSalesCap, above * fx.prestigeSalesPerTier),
    satisfactionPoints: Math.min(
      fx.prestigeSatisfactionCap, above * fx.prestigeSatisfactionPerTier,
    ),
  };
}

export const anchorInstances = (state) =>
  (state.stores ?? []).filter((s) => isAnchorType(s.typeId));

export const anchorCount = (state) => anchorInstances(state).length;

/** Fluxo extra das âncoras (demanda do complexo inteiro, com teto). */
export function anchorTrafficFactor(state) {
  const fx = COMMERCIAL_EFFECTS;
  return 1 + Math.min(fx.anchorTrafficCap, anchorCount(state) * fx.anchorTrafficPerAnchor);
}

/**
 * Popularidade vinda do prestígio médio das marcas abertas + âncoras
 * (tetos próprios; entra em reputation.popularityFor como parcela única).
 */
export function commercialPopularityBonus(state) {
  const stores = state.stores ?? [];
  if (!stores.length) return { total: 0, prestige: 0, anchors: 0, avgPrestige: 0 };
  const fx = COMMERCIAL_EFFECTS;
  const avgPrestige = stores.reduce(
    (sum, s) => sum + brandOf(s.typeId).prestige, 0,
  ) / stores.length;
  // Prestígio médio de marca local (~35) é neutro; acima disso soma até o teto.
  const prestige = clamp((avgPrestige - 35) / 55, 0, 1) * fx.prestigePopularityCap;
  const anchors = Math.min(
    fx.anchorPopularityCap, anchorCount(state) * fx.anchorPopularityPerAnchor,
  );
  return {
    total: round2(prestige + anchors),
    prestige: round2(prestige),
    anchors: round2(anchors),
    avgPrestige: round2(avgPrestige),
  };
}

/** Pontos de reputação das marcas dentro do fator variedade (teto 2). */
export function brandReputationPoints(state) {
  const stores = state.stores ?? [];
  if (!stores.length) return 0;
  const avgPrestige = stores.reduce(
    (sum, s) => sum + brandOf(s.typeId).prestige, 0,
  ) / stores.length;
  return clamp((avgPrestige - 35) / 55, 0, 1) * 2;
}

// ── Espaço / porte ───────────────────────────────────────────────────────────

/**
 * O lote comporta o porte? Grande/âncora exigem lote de setor desbloqueado
 * (fora da praça inicial) ou andar superior: o modelo maior ocupa o lote
 * inteiro, sem sobreposição nem roubar lote vizinho. Loja grande já
 * construída na praça (save antigo) não é punida — a regra vale para
 * construção nova.
 */
export function lotFitsSize(def, lot) {
  const size = sizeOf(brandOf(def.id).size);
  if (!size.needsSpace) return { ok: true };
  if (!lot) return { ok: false, message: 'Escolha um lote livre do mapa.' };
  if ((lot.floor ?? 0) > 0) return { ok: true };
  if (lot.sectorId && lot.sectorId !== 'praca-inicial') return { ok: true };
  return {
    ok: false,
    message: `${def.name} é ${size.id === 'ancora' ? 'uma loja âncora' : 'uma loja grande'} e precisa de espaço: construa num lote de setor desbloqueado ou num andar superior (a praça inicial é apertada demais).`,
  };
}

// ── Setores comerciais por categoria ─────────────────────────────────────────

/**
 * Bônus de concentração comercial: lojas da mesma categoria no mesmo
 * setor territorial (térreo) ou no mesmo andar ganham bônus pequeno com
 * teto. Soma ao bônus territorial existente (categoria do setor) sem
 * duplicá-lo: são fatores distintos e ambos limitados.
 */
export function clusterBonusFor(state, def, lot, selfStoreId = null) {
  const fx = COMMERCIAL_EFFECTS;
  const empty = {
    active: false, count: 1, salesFactor: 1, salesPercent: 0, satisfactionPoints: 0,
  };
  if (!def || !lot) return empty;
  const areaKey = (lot.floor ?? 0) > 0 ? `andar-${lot.floor}` : (lot.sectorId ?? 'praca-inicial');
  let count = 1; // a própria loja (construída ou hipotética)
  for (const store of state.stores ?? []) {
    if (selfStoreId && store.id === selfStoreId) continue;
    const otherDef = storeDefById(store.typeId);
    if (!otherDef || otherDef.category !== def.category) continue;
    const otherLot = lotById(store.lotId);
    if (!otherLot) continue;
    const otherKey = (otherLot.floor ?? 0) > 0
      ? `andar-${otherLot.floor}` : (otherLot.sectorId ?? 'praca-inicial');
    if (otherKey === areaKey) count += 1;
  }
  if (count < fx.clusterMinStores) return { ...empty, count };
  const extra = count - 1;
  const salesBonus = Math.min(fx.clusterSalesCap, extra * fx.clusterSalesPerExtra);
  return {
    active: true,
    count,
    areaKey,
    salesFactor: 1 + salesBonus,
    salesPercent: round2(salesBonus * 100),
    satisfactionPoints: round2(Math.min(
      fx.clusterSatisfactionCap, extra * fx.clusterSatisfactionPerExtra,
    )),
  };
}

/**
 * Indicadores dos setores comerciais por categoria, a partir do relatório
 * econômico real (computeEconomy): lojas, variedade de tipos, receita,
 * visitantes, satisfação média, desenvolvimento (nível médio + prestígio)
 * e o bônus de concentração vigente. Sem relatório, deriva só do estado.
 */
export function commercialSectorsReport(state, report = null) {
  const econByStore = new Map((report?.stores ?? []).map((s) => [s.storeId, s]));
  return CATEGORIES.map((category) => {
    const instances = (state.stores ?? []).filter(
      (s) => storeDefById(s.typeId)?.category === category.id,
    );
    const types = new Set(instances.map((s) => s.typeId));
    const econ = instances.map((s) => econByStore.get(s.id)).filter(Boolean);
    const revenuePerMin = econ.reduce((sum, s) => sum + s.salesPerMin + s.rentPerMin, 0);
    const visitorsPerMin = econ.reduce((sum, s) => sum + s.customersPerMin, 0);
    const satisfaction = econ.length
      ? econ.reduce((sum, s) => sum + s.satisfaction, 0) / econ.length : 0;
    const avgLevel = instances.length
      ? instances.reduce((sum, s) => sum + (s.level ?? 1), 0) / instances.length : 0;
    const avgPrestige = instances.length
      ? instances.reduce((sum, s) => sum + brandOf(s.typeId).prestige, 0) / instances.length
      : 0;
    const anchors = instances.filter((s) => isAnchorType(s.typeId)).length;
    // Desenvolvimento 0–100: presença, variedade, nível e prestígio.
    const development = instances.length
      ? clamp(
        Math.min(30, instances.length * 6)
          + Math.min(25, types.size * 5)
          + (avgLevel / 10) * 25
          + (avgPrestige / 100) * 20,
        0, 100,
      )
      : 0;
    // Maior concentração da categoria numa área (bônus vigente).
    let bestCluster = { count: instances.length ? 1 : 0, salesPercent: 0, areaLabel: null };
    for (const inst of instances) {
      const def = storeDefById(inst.typeId);
      const lot = lotById(inst.lotId);
      const cluster = clusterBonusFor(state, def, lot, inst.id);
      if (cluster.count > bestCluster.count) {
        bestCluster = {
          count: cluster.count,
          salesPercent: cluster.salesPercent,
          areaLabel: (lot.floor ?? 0) > 0
            ? floorLabel(lot.floor)
            : (sectorById(lot.sectorId)?.name ?? 'Praça Inicial'),
        };
      }
    }
    return {
      category: category.id,
      label: categoryLabel(category.id),
      stores: instances.length,
      types: types.size,
      anchors,
      revenuePerMin: round2(revenuePerMin),
      visitorsPerMin: round2(visitorsPerMin),
      satisfaction: round2(satisfaction),
      avgLevel: round2(avgLevel),
      avgPrestige: round2(avgPrestige),
      development: Math.round(development),
      cluster: bestCluster,
    };
  });
}

// ── Contratos comerciais ─────────────────────────────────────────────────────

/** Contrato saneado de uma instância (save adulterado não inventa benefício). */
export function sanitizeContract(raw, def) {
  if (!raw || typeof raw !== 'object') return null;
  const option = contractOptionById(raw.optionId);
  if (!option || !def) return null;
  const signedAt = finiteOr(raw.signedAt, 0);
  const expiresAt = finiteOr(raw.expiresAt, 0);
  if (!(signedAt > 0) || !(expiresAt > signedAt)) return null;
  // Duração absurda de save adulterado é limitada ao dobro do contrato padrão.
  const maxDuration = COMMERCIAL_EFFECTS.contractDurationMinutes * 60000 * 2;
  return {
    optionId: option.id,
    signedAt,
    expiresAt: Math.min(expiresAt, signedAt + maxDuration),
    tierAtSign: clamp(Math.round(finiteOr(raw.tierAtSign, brandTierOf(def.id).index)), 0, 5),
    mallLevelAtSign: clamp(Math.round(finiteOr(raw.mallLevelAtSign, 1)), 1, 10),
    reputationAtSign: clamp(finiteOr(raw.reputationAtSign, 0), 0, 100),
    renewals: clamp(Math.round(finiteOr(raw.renewals, 0)), 0, 999),
    installationPaid: clamp(finiteOr(raw.installationPaid, 0), 0, 1e12),
  };
}

export const contractActive = (contract, now = Date.now()) =>
  Boolean(contract && contract.expiresAt > now);

/**
 * Efeitos do contrato vigente sobre a loja. Vencido/ausente = condição base
 * (fatores 1, sem punição, loja continua aberta).
 */
export function contractEffects(instance, now = Date.now()) {
  const base = {
    active: false, expired: false, option: null, contract: instance?.contract ?? null,
    rentFactor: 1, salesFactor: 1, attractivenessFactor: 1, satisfactionPoints: 0,
    remainingMinutes: 0,
  };
  const contract = instance?.contract;
  if (!contract) return base;
  const option = contractOptionById(contract.optionId);
  if (!option) return base;
  if (!contractActive(contract, now)) return { ...base, expired: true, option };
  const scale = contractTierScale(brandTierOf(instance.typeId).index);
  const scaled = (factor) => 1 + (factor - 1) * scale;
  return {
    active: true,
    expired: false,
    option,
    contract,
    rentFactor: scaled(option.rentFactor),
    salesFactor: scaled(option.salesFactor),
    attractivenessFactor: scaled(option.attractivenessFactor),
    satisfactionPoints: option.satisfactionPoints * scale,
    remainingMinutes: Math.max(0, Math.round((contract.expiresAt - now) / 60000)),
  };
}

/**
 * Condições melhores na renovação: shopping maior/mais reputado que na
 * assinatura rende desconto na instalação e é dito na interface.
 */
export function contractImprovement(state, instance) {
  const contract = instance?.contract;
  if (!contract) return { improved: false, discountPercent: 0, reasons: [] };
  const reasons = [];
  const mallLevel = Math.round(state.stats?.mallLevel) || 1;
  const reputation = finiteOr(state.reputation?.score ?? state.stats?.reputation, 0);
  if (mallLevel > (contract.mallLevelAtSign ?? 1)) {
    reasons.push(`shopping subiu para o nível ${mallLevel}`);
  }
  if (reputation >= (contract.reputationAtSign ?? 0) + 10) {
    reasons.push(`reputação subiu para ${Math.round(reputation)}`);
  }
  if ((instance.level ?? 1) >= 5) reasons.push(`loja no nível ${instance.level}`);
  const discountPercent = Math.min(50, reasons.length * 20);
  return { improved: reasons.length > 0, discountPercent, reasons };
}

/** Taxa de instalação de assinar/renovar (com desconto de melhoria). */
export function contractInstallationFee(state, def, optionId, instance = null) {
  const option = contractOptionById(optionId);
  if (!option || !def) return null;
  const discount = instance ? contractImprovement(state, instance).discountPercent : 0;
  // Disputa regional pela marca (Etapa 24): vencendo, a marca facilita a
  // instalação; atrás dos rivais, exige condições melhores (teto +25%).
  // Nunca bloqueia a abertura — só ajusta a taxa dentro de limites.
  const disputeFactor = brandFeeFactor(state, def.id);
  return Math.round(
    def.cost * option.installationFactor * (1 - discount / 100) * disputeFactor / 10,
  ) * 10;
}

/**
 * Opções de contrato para uma loja (existente ou hipotética), com taxa e
 * descrição legível. A projeção econômica honesta é feita por quem chama,
 * simulando a economia com o contrato aplicado (projectStoreChange /
 * estimateCandidate com contrato) — mesmo computeEconomy do resultado real.
 */
export function contractOptionsFor(state, def, instance = null) {
  const tier = brandTierOf(def.id);
  const scale = contractTierScale(tier.index);
  return CONTRACT_OPTIONS.map((option) => ({
    ...option,
    fee: contractInstallationFee(state, def, option.id, instance),
    durationMinutes: COMMERCIAL_EFFECTS.contractDurationMinutes,
    scaledRentPercent: Math.round(((1 + (option.rentFactor - 1) * scale) - 1) * 100),
    scaledSalesPercent: Math.round(((1 + (option.salesFactor - 1) * scale) - 1) * 100),
    scaledAttractivenessPercent: Math.round(
      ((1 + (option.attractivenessFactor - 1) * scale) - 1) * 100,
    ),
    scaledSatisfactionPoints: Math.round(option.satisfactionPoints * scale * 10) / 10,
  }));
}

function makeContract(state, def, optionId, fee, now, renewals) {
  return {
    optionId,
    signedAt: now,
    expiresAt: now + COMMERCIAL_EFFECTS.contractDurationMinutes * 60000,
    tierAtSign: brandTierOf(def.id).index,
    mallLevelAtSign: clamp(Math.round(state.stats?.mallLevel) || 1, 1, 10),
    reputationAtSign: clamp(
      finiteOr(state.reputation?.score ?? state.stats?.reputation, 0), 0, 100,
    ),
    renewals,
    installationPaid: fee,
  };
}

/**
 * Assina/renova o contrato de uma loja construída: cobra a instalação pelo
 * livro-caixa e grava condições/prazo na instância. Sem saldo, nada muda.
 * Marcas comuns também podem assinar (benefício opcional); prestígio alto
 * e âncoras são quem "exige" contrato para abrir (fluxo de construção).
 */
export function signContract(state, storeId, optionId, now = Date.now()) {
  const instance = (state.stores ?? []).find((s) => s.id === storeId);
  if (!instance) return { ok: false, reason: 'loja-invalida', message: 'Loja não encontrada.' };
  const def = storeDefById(instance.typeId);
  const option = contractOptionById(optionId);
  if (!def || !option) {
    return { ok: false, reason: 'contrato-invalido', message: 'Opção de contrato desconhecida.' };
  }
  const fee = contractInstallationFee(state, def, optionId, instance);
  if (spendableMoney(state) < fee) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente para a instalação do contrato (${option.name}).`,
    };
  }
  const renewing = Boolean(instance.contract);
  const improvement = contractImprovement(state, instance);
  state.stats.money = round2(state.stats.money - fee);
  if (state.economy) {
    state.economy.totalContractFees = round2((state.economy.totalContractFees ?? 0) + fee);
  }
  if (fee > 0) {
    recordFinanceEvent(state, {
      category: 'construcao',
      label: `${renewing ? 'Renovação' : 'Instalação'} de contrato: ${def.name} (${option.name})`,
      amount: -fee, now, investment: true,
    });
  }
  instance.contract = makeContract(
    state, def, optionId, fee, now, (instance.contract?.renewals ?? 0) + (renewing ? 1 : 0),
  );
  const commercial = ensureCommercialState(state);
  commercial.stats.contractsSigned += 1;
  if (renewing) commercial.stats.contractsRenewed += 1;
  commercial.stats.contractFeesPaid = round2(commercial.stats.contractFeesPaid + fee);
  return {
    ok: true, store: instance, def, option, fee, renewing, improvement,
    contract: instance.contract,
  };
}

/** Contrato pronto para uma loja ainda não construída (fluxo de abertura). */
export function pendingContract(state, def, optionId, now = Date.now()) {
  const option = contractOptionById(optionId);
  if (!option || !def) return null;
  const fee = contractInstallationFee(state, def, optionId, null);
  return { contract: makeContract(state, def, optionId, fee, now, 0), fee, option };
}

// ── Relatório comercial (painel) ─────────────────────────────────────────────

/**
 * Relatório para o painel comercial: setores por categoria, âncoras,
 * contratos vigentes/vencidos e marcas de maior prestígio abertas.
 */
export function commercialReport(state, report = null, now = Date.now()) {
  const sectors = commercialSectorsReport(state, report);
  const contracts = (state.stores ?? [])
    .filter((s) => contractRequiredFor(s.typeId) || s.contract)
    .map((instance) => {
      const def = storeDefById(instance.typeId);
      const fx = contractEffects(instance, now);
      return {
        storeId: instance.id,
        typeId: instance.typeId,
        name: def?.name ?? instance.typeId,
        brand: brandOf(instance.typeId),
        tier: brandTierOf(instance.typeId),
        required: contractRequiredFor(instance.typeId),
        active: fx.active,
        expired: fx.expired,
        optionName: fx.option?.name ?? null,
        remainingMinutes: fx.remainingMinutes,
        improvement: contractImprovement(state, instance),
      };
    });
  const popularity = commercialPopularityBonus(state);
  return {
    sectors,
    anchors: anchorInstances(state).map((instance) => ({
      storeId: instance.id,
      typeId: instance.typeId,
      name: storeDefById(instance.typeId)?.name ?? instance.typeId,
      brand: brandOf(instance.typeId),
      floor: instance.floor ?? 0,
    })),
    anchorCount: anchorCount(state),
    anchorLimit: COMMERCIAL_EFFECTS.anchorLimit,
    anchorTrafficPercent: Math.round((anchorTrafficFactor(state) - 1) * 100),
    contracts,
    activeContracts: contracts.filter((c) => c.active).length,
    popularity,
    stats: ensureCommercialState(state).stats,
  };
}

/** Normaliza texto para busca sem acento/caixa (catálogo avançado). */
export const normalizeSearchText = (value) => String(value ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Filtro/busca/ordenação do catálogo avançado (Etapa 18) — função pura,
 * testada sem DOM. Entradas: { def, brand, size, tier, estimate, attraction }.
 * category: 'todas' | 'atracoes' | id da categoria; size: 'todos' | porte;
 * sort: 'potencial' | 'lucro' | 'preco' | 'prestigio'.
 */
export function filterCatalogEntries(entries, {
  category = 'todas', size = 'todos', search = '', sort = 'potencial',
} = {}) {
  const query = normalizeSearchText(search);
  const filtered = (entries ?? []).filter((entry) => {
    if (category === 'atracoes' && !entry.attraction) return false;
    if (category !== 'todas' && category !== 'atracoes'
      && entry.def.category !== category) return false;
    if (size !== 'todos' && (entry.brand?.size ?? entry.size?.id) !== size) return false;
    if (query) {
      const haystack = normalizeSearchText([
        entry.def.name, entry.def.kind, entry.brand?.name,
        entry.brand?.slogan, entry.tier?.label,
      ].join(' '));
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
  const by = {
    potencial: (a, b) => (b.brand?.potential ?? 0) - (a.brand?.potential ?? 0)
      || a.def.cost - b.def.cost,
    lucro: (a, b) => (b.estimate?.netPerMin ?? -Infinity)
      - (a.estimate?.netPerMin ?? -Infinity),
    preco: (a, b) => a.def.cost - b.def.cost,
    prestigio: (a, b) => (b.brand?.prestige ?? 0) - (a.brand?.prestige ?? 0)
      || (b.brand?.potential ?? 0) - (a.brand?.potential ?? 0),
  }[sort] ?? (() => 0);
  return [...filtered].sort(by);
}
