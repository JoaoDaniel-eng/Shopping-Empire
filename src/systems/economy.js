// ─────────────────────────────────────────────────────────────────────────────
// Sistema econômico e faturamento (Prompt 03) + equipe (Prompt 05) +
// melhorias/progressão (Prompt 06) — lógica pura e testável.
//
// Não conhece Three.js nem DOM: lê o estado (lojas, nível do shopping,
// saldo, livro-caixa) e os dados (catálogo + economyConfig) e devolve
// números. A HUD só exibe; quem credita/debita é accrueEconomy().
//
// Modelo (determinístico, sem aleatoriedade — a receita não "pula"):
// 1. Um fluxo de clientes/min entra no shopping: base + por loja aberta +
//    variedade de categorias + nível do shopping.
// 2. O fluxo é dividido entre as lojas pela atratividade (categoria/nível).
// 3. Cada loja atende até o MENOR limite entre: clientes que chegaram,
//    capacidade física (capacity × giro da categoria × nível) e capacidade
//    da equipe (funcionários × atendimento por funcionário da categoria).
// 4. Vendas/min = atendidos × ticket médio × produtividade (equipe) × nível.
// 5. Aluguel/min = custo da loja × taxa da categoria × nível — receita do
//    shopping, complementar e separada das vendas.
// 6. Despesas/min = salários + manutenção (% do custo) + operacional do
//    shopping dividido entre as lojas.
// 7. Lucro líquido/min = vendas + aluguel − despesas (positivo desde o
//    início nos cenários alcançáveis; ver testes).
//
// Integridade:
// - accrueEconomy credita pelo tempo REAL decorrido desde lastAccrualAt;
//   chamar duas vezes com o mesmo instante não credita duas vezes, e
//   relógio voltando não gera ganho (o marco é reajustado).
// - Ao carregar a página, o estado é saneado com lastAccrualAt = agora
//   (ver gameState.js): a ausência é tratada pelo sistema de ganhos
//   offline (systems/offline.js, Prompt 10), nunca pelo tick online.
// - O saldo nunca fica negativo: se as despesas superassem saldo + receita
//   do período, só é cobrado o que existe (livro-caixa reflete o real).
// ─────────────────────────────────────────────────────────────────────────────

import { ALL_LOTS, lotById, storeDefById } from '../data/catalog.js';
import { floorLabel } from '../data/floorsConfig.js';
import { architectureEffects, circulationReport, floorAttractivenessFactor } from './floors.js';
import { ECONOMY_CONFIG } from '../data/economyConfig.js';
import { MALL_CONFIG } from '../data/upgradesConfig.js';
import { baseRoster, rosterForInstance, staffEffects } from './staff.js';
import { storeUpgradeEffects } from './upgrades.js';
import { effectiveMallLevel } from './progression.js';
import { popularityTrafficFactor } from './reputation.js';
import { isLotUnlocked, sectorBonusFor } from './expansion.js';
import { decorationEffects, decorationSectorBonus } from './decoration.js';
import { processCareer } from './career.js';
import { parkingReport } from './parking.js';
import {
  attractionMetaOf, entertainmentDiversity, eventEffects, eventSalesFactor,
} from './entertainment.js';
import { ENTERTAINMENT_EFFECTS } from '../data/entertainmentConfig.js';
import { administrationEffects } from './administration.js';
import { marketingEffects, accrueMarketingAttribution } from './marketing.js';
import {
  attractionConservationFactor, operationsEffects,
} from './operations.js';
import { MARKETING_CAPS } from '../data/marketingConfig.js';
import {
  anchorCount, anchorTrafficFactor, brandOf, brandTierOf, clusterBonusFor,
  contractEffects, contractRequiredFor, isAnchorType, lotFitsSize,
  pendingContract, prestigeEffects, sizeOf,
} from './commercial.js';
import {
  drawReserveForObligations, recordContinuous,
} from './financeCore.js';
import {
  consumeInventory, ensureAllStoreInventory, inventoryBasket,
  processDeliveries, syncAutoRestock,
} from './inventory.js';
import { INVENTORY_CONFIG } from '../data/productsConfig.js';
import { mobilityReport, processMobility } from './mobility.js';
import { competitionFlow, processCompetition } from './competition.js';
import {
  processSpecialVisitors, programEffects, specialFlow, storeSpecialFactor,
} from './specialVisitors.js';
import {
  processSeasonal, seasonalEffects, seasonalSalesFactor,
} from './seasonal.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round2 = (v) => Math.round(v * 100) / 100;

/** Livro-caixa zerado (totais acumulados desde a ativação da economia). */
export function createLedger(now = Date.now()) {
  return {
    totalSales: 0, // vendas acumuladas das lojas
    totalRent: 0, // aluguel acumulado recebido das lojas
    totalSalaries: 0, // salários acumulados pagos
    totalMaintenance: 0, // manutenção acumulada
    totalOperational: 0, // custos operacionais acumulados
    totalConstruction: 0, // gasto acumulado construindo lojas
    totalStaffing: 0, // gasto acumulado com contratações e treinamentos
    totalUpgrades: 0, // gasto acumulado com melhorias de lojas (Prompt 06)
    totalExpansion: 0, // gasto acumulado comprando setores (Prompt 07)
    totalRewards: 0, // recompensas de missões/conquistas/nível recebidas (Prompt 08)
    totalOfflineEarnings: 0, // lucro offline já coletado (Prompt 10)
    totalOfflineUpgrades: 0, // gasto com melhorias offline (Prompt 10)
    totalDecorations: 0, // gasto comprando decorações (Etapa 11)
    totalDecorationSales: 0, // reembolsos de decorações vendidas (Etapa 11)
    totalParkingRevenue: 0, // receita acumulada do estacionamento pago (Etapa 12)
    totalInfrastructure: 0, // gasto com melhorias de infraestrutura (Etapa 12)
    totalArchitecture: 0, // gasto com andares e arquitetura (Etapa 13)
    totalAttractionRevenue: 0, // ingressos das atrações (já dentro de totalSales)
    totalEventCosts: 0, // gasto iniciando eventos especiais (Etapa 14)
    totalDepartmentSalaries: 0, // salários dos departamentos (parte de totalSalaries, Etapa 15)
    totalDepartmentOperations: 0, // operação dos departamentos (parte de totalOperational)
    totalAdministration: 0, // contratações/melhorias/problemas da administração (Etapa 15)
    totalMarketingCosts: 0, // campanhas/promoções/eventos/espaços (Etapa 16)
    totalMarketingRevenue: 0, // receita adicional atribuída ao marketing (parte de totalSales)
    totalOperationalQualityCosts: 0, // infra de segurança/ocorrências/manutenções (Etapa 17)
    totalOperationalQualityOperations: 0, // operação da infra de segurança (parte de totalOperational)
    totalContractFees: 0, // taxas de instalação de contratos comerciais (Etapa 18)
    totalLoanReceived: 0, // principal de empréstimos recebido (Etapa 19; não é receita)
    totalLoanPayments: 0, // parcelas/quitações pagas (Etapa 19)
    totalLoanInterest: 0, // parte de juros dentro dos pagamentos (Etapa 19)
    totalSupplyCosts: 0, // abastecimento de estoque pago a fornecedores (Etapa 20)
    totalMobilityRevenue: 0, // tarifas/concessões de mobilidade (Etapa 23)
    totalMobilityCosts: 0, // operação de ônibus/manutenção viária (Etapa 23)
    totalMobilityInvestment: 0, // pontos/linhas/vias comprados (Etapa 23)
    totalCompetitionCosts: 0, // campanhas competitivas regionais (Etapa 24)
    totalRelationshipCosts: 0, // programa de relacionamento/eventos VIP (Etapa 25)
    totalSeasonalCosts: 0, // organização/atividades/operação sazonal (Etapa 26)
    totalSeasonalRewards: 0, // recompensas de datas comemorativas (Etapa 26)
    lastAccrualAt: now, // marco do último crédito (tempo real)
    lastSeenAt: now, // último instante com o jogador presente (offline)
  };
}

/** Totais derivados do livro-caixa (sempre consistentes entre si). */
export function ledgerTotals(ledger) {
  const totalRevenue = ledger.totalSales + ledger.totalRent + (ledger.totalParkingRevenue ?? 0)
    + (ledger.totalMobilityRevenue ?? 0);
  const totalExpenses = ledger.totalSalaries + ledger.totalMaintenance + ledger.totalOperational
    + (ledger.totalSupplyCosts ?? 0) + (ledger.totalMobilityCosts ?? 0);
  return {
    totalSales: ledger.totalSales,
    totalRent: ledger.totalRent,
    totalRevenue,
    totalSalaries: ledger.totalSalaries,
    totalMaintenance: ledger.totalMaintenance,
    totalOperational: ledger.totalOperational,
    totalExpenses,
    totalConstruction: ledger.totalConstruction,
    totalStaffing: ledger.totalStaffing ?? 0,
    totalUpgrades: ledger.totalUpgrades ?? 0,
    totalExpansion: ledger.totalExpansion ?? 0,
    totalRewards: ledger.totalRewards ?? 0,
    totalOfflineEarnings: ledger.totalOfflineEarnings ?? 0,
    totalOfflineUpgrades: ledger.totalOfflineUpgrades ?? 0,
    totalDecorations: ledger.totalDecorations ?? 0,
    totalDecorationSales: ledger.totalDecorationSales ?? 0,
    totalParkingRevenue: ledger.totalParkingRevenue ?? 0,
    totalInfrastructure: ledger.totalInfrastructure ?? 0,
    totalArchitecture: ledger.totalArchitecture ?? 0,
    // Ingressos são parte das vendas (não somam de novo no total).
    totalAttractionRevenue: ledger.totalAttractionRevenue ?? 0,
    totalEventCosts: ledger.totalEventCosts ?? 0,
    totalDepartmentSalaries: ledger.totalDepartmentSalaries ?? 0,
    totalDepartmentOperations: ledger.totalDepartmentOperations ?? 0,
    totalAdministration: ledger.totalAdministration ?? 0,
    totalMarketingCosts: ledger.totalMarketingCosts ?? 0,
    totalMarketingRevenue: ledger.totalMarketingRevenue ?? 0,
    totalOperationalQualityCosts: ledger.totalOperationalQualityCosts ?? 0,
    totalOperationalQualityOperations: ledger.totalOperationalQualityOperations ?? 0,
    totalContractFees: ledger.totalContractFees ?? 0,
    totalLoanReceived: ledger.totalLoanReceived ?? 0,
    totalLoanPayments: ledger.totalLoanPayments ?? 0,
    totalLoanInterest: ledger.totalLoanInterest ?? 0,
    totalSupplyCosts: ledger.totalSupplyCosts ?? 0,
    totalMobilityRevenue: ledger.totalMobilityRevenue ?? 0,
    totalMobilityCosts: ledger.totalMobilityCosts ?? 0,
    totalMobilityInvestment: ledger.totalMobilityInvestment ?? 0,
    totalCompetitionCosts: ledger.totalCompetitionCosts ?? 0,
    totalRelationshipCosts: ledger.totalRelationshipCosts ?? 0,
    totalSeasonalCosts: ledger.totalSeasonalCosts ?? 0,
    totalSeasonalRewards: ledger.totalSeasonalRewards ?? 0,
    // Lucro operacional acumulado (receita − despesas do dia a dia).
    // Construção é investimento e aparece separada; saldo ≈ inicial +
    // lucro operacional − construção (numa partida nova, exato).
    totalNetProfit: totalRevenue - totalExpenses,
  };
}

/**
 * Instante de referência da economia: o marco do livro-caixa (atualizado a
 * cada tick pelo accrueEconomy). Usar o relógio de parede aqui fazia
 * contrato/evento/promoção expirarem fora do tempo de jogo do estado —
 * projeção e resultado real divergiam quando o estado era simulado ou
 * restaurado com outro marco (causa dos 2 testes comerciais da Etapa 18).
 */
export function economyNow(state) {
  const mark = state?.economy?.lastAccrualAt;
  return Number.isFinite(mark) && mark > 0 ? mark : Date.now();
}

/**
 * Padrão de clientes (Etapa 21): a conta aberta do fluxo. Cada parcela é
 * clientes/min de verdade, na ordem em que entra no cálculo — somando as
 * parcelas chega-se exatamente ao fluxo usado pela economia (projeção =
 * real). Lojas/variedade/nível somam; âncora, beleza, reputação,
 * entretenimento, marketing, evento e qualidade multiplicam com tetos;
 * estacionamento é o freio/acelerador final.
 */
export function customerFlowReport(state, config = ECONOMY_CONFIG, now = economyNow(state)) {
  const stores = state.stores ?? [];
  const f = config.footTraffic;
  const categories = new Set(
    stores.map((s) => storeDefById(s.typeId)?.category).filter(Boolean),
  );
  const parts = [];
  const add = (id, label, value, detail = '') => {
    parts.push({ id, label, value: round2(value), detail });
    return value;
  };
  if (stores.length === 0) {
    return {
      parts, basePerMin: 0, demandPerMin: 0, totalPerMin: 0,
      parkingFactor: 1, marketingFactor: 1, beautyScore: decorationEffects(state).beauty.score,
      stores: 0, categories: 0, anchors: 0,
    };
  }
  let flow = add('base', 'Movimento base da praça', f.basePerMin);
  flow += add('lojas', `Lojas abertas (${stores.length})`, f.perStorePerMin * stores.length,
    `+${f.perStorePerMin}/min por loja`);
  flow += add('variedade', `Variedade de categorias (${categories.size})`,
    f.perExtraCategoryPerMin * Math.max(0, categories.size - 1),
    `+${f.perExtraCategoryPerMin}/min por categoria extra`);
  flow += add('nivel', `Nível do shopping (${effectiveMallLevel(state)})`,
    f.perMallLevelPerMin * Math.max(0, effectiveMallLevel(state) - 1));
  const applyFactor = (id, label, factor, detail = '') => {
    const delta = flow * (factor - 1);
    flow += add(id, label, delta, detail);
    return factor;
  };
  const anchors = anchorCount(state);
  applyFactor('ancoras', `Lojas-âncora (${anchors})`, anchorTrafficFactor(state),
    anchors ? 'destino do complexo, teto +10%' : 'nenhuma âncora ainda');
  const decor = decorationEffects(state);
  // Beleza (Etapa 21): efeito direto e visível no fluxo, retorno
  // decrescente via aboveBase, teto +6% — além da popularidade existente.
  const beautyFactor = 1 + decor.aboveBase * 0.06;
  applyFactor('beleza', `Beleza do shopping (${Math.round(decor.beauty.score)}/100)`,
    beautyFactor, 'decoração bem distribuída atrai, teto +6%');
  applyFactor('reputacao', 'Reputação e popularidade', popularityTrafficFactor(state));
  applyFactor('entretenimento', 'Entretenimento e atrações',
    entertainmentDiversity(state).trafficFactor);
  const marketing = marketingEffects(state, now);
  const event = eventEffects(state, now);
  const combined = Math.min(
    1 + MARKETING_CAPS.combinedTemporaryTrafficCap,
    marketing.trafficFactor * event.trafficFactor,
  );
  const capScale = marketing.trafficFactor * event.trafficFactor > 0
    ? combined / (marketing.trafficFactor * event.trafficFactor) : 1;
  applyFactor('marketing', 'Marketing ativo',
    1 + (marketing.trafficFactor - 1) * capScale,
    marketing.active ? 'campanha no ar; decai ao acabar' : 'nenhuma campanha ativa');
  applyFactor('evento', 'Evento especial',
    1 + (event.trafficFactor - 1) * capScale,
    event.active ? 'evento em andamento' : 'nenhum evento ativo');
  applyFactor('qualidade', 'Limpeza, segurança e conservação',
    operationsEffects(state).trafficFactor, 'teto −3%/+2%');
  // Concorrência regional (Etapa 24): participação de mercado conquistada
  // pela atratividade real vira parcela visível, com piso no início
  // (menos de 3 lojas = fator 1) e tetos +10%/−6%.
  const competition = competitionFlow(state, now);
  applyFactor('concorrencia', 'Concorrência e mercado regional',
    competition.factor,
    competition.protectedStart
      ? `participação ${competition.sharePercent.toLocaleString('pt-BR')}% da região · início protegido, sem efeito ainda`
      : `participação ${competition.sharePercent.toLocaleString('pt-BR')}% da região · tetos +10%/−6%`);
  // Visitantes especiais e fidelidade (Etapa 25): fatia nomeada do mesmo
  // fluxo — fidelidade acumulada, programa de relacionamento e
  // visibilidade temporária (influenciador/celebridade/evento), teto +6%
  // e sem penalidade (presença não gera visitante contado duas vezes).
  const special = specialFlow(state, now);
  applyFactor('especiais', 'Visitantes especiais e fidelidade', special.factor,
    special.bonus > 0
      ? `fidelidade +${(special.loyaltyBonus * 100).toFixed(1)}% · programa +${(special.programBonus * 100).toFixed(1)}% · visibilidade +${(special.temporaryBonus * 100).toFixed(1)}% · teto +6%`
      : 'conheça clientes fiéis, VIPs e influenciadores no botão Clientes');
  // Calendário sazonal (Etapa 26): comemoração organizada atrai movimento
  // numa parcela própria com teto +12% — sem organizar, efeito zero. A
  // campanha sazonal continua no marketing (teto combinado de sempre).
  const seasonal = seasonalEffects(state, now);
  applyFactor('sazonal', 'Data comemorativa organizada', seasonal.factor,
    seasonal.active
      ? `${seasonal.event.name} (${seasonal.tier.label})${seasonal.activityActive ? ' · atividade na praça' : ''} · teto +12%`
      : 'organize a data atual no botão Eventos');
  const demandPerMin = flow;
  // Mobilidade urbana (Etapa 23): o mesmo fluxo repartido por meio de
  // transporte. Acesso (ônibus/táxi/bike/vias) atrai quem não tem carro;
  // congestionamento freia com teto; o estacionamento só recebe a demanda
  // de quem vem de carro/moto — ninguém é contado duas vezes.
  const mobility = mobilityReport(state, demandPerMin, now);
  flow += add('mobilidade', 'Transporte e acesso (ônibus, táxi, bike)',
    demandPerMin * mobility.accessBonus,
    mobility.accessBonus > 0
      ? `repartição: ${mobility.modes.map((m) => `${m.label} ${m.sharePercent}%`).join(' · ')}`
      : 'sem transporte construído ainda — veja o painel de Mobilidade');
  flow += add('transito', 'Trânsito no entorno',
    -demandPerMin * mobility.congestionPenalty,
    mobility.congestionPenalty > 0
      ? `${mobility.congestion.status} (${mobility.congestion.loadPercent}% da capacidade das vias${mobility.congestion.peak.isPeak ? ', horário de pico' : ''})`
      : 'trânsito livre');
  const parkingDemandInput = flow * mobility.parkingDemandFactor;
  const parking = parkingReport(state, parkingDemandInput);
  const parkingDelta = flow * (parking.trafficFactor - 1);
  add('estacionamento', 'Estacionamento e acesso', parkingDelta,
    parking.trafficFactor >= 1 ? 'vagas folgadas' : 'estacionamento apertado');
  return {
    parts,
    basePerMin: round2(parts.slice(0, 4).reduce((sum, part) => sum + part.value, 0)),
    demandPerMin: round2(demandPerMin),
    totalPerMin: round2(flow + parkingDelta),
    mobility,
    competition,
    specialVisitors: special,
    seasonal: { active: seasonal.active, bonus: seasonal.bonus, eventId: seasonal.event?.id ?? null },
    parkingDemandInput: round2(parkingDemandInput),
    parkingFactor: parking.trafficFactor,
    marketingFactor: marketing.trafficFactor,
    beautyScore: decor.beauty.score,
    beautyFactor,
    stores: stores.length,
    categories: categories.size,
    anchors,
  };
}

/** Fluxo de clientes/min que entra no shopping com as lojas atuais. */
export function demandTrafficPerMin(state, config = ECONOMY_CONFIG, now = economyNow(state)) {
  return customerFlowReport(state, config, now).demandPerMin;
}

/**
 * Fluxo real de clientes/min: demanda × adequação do estacionamento
 * (Etapa 12). Vagas folgadas dão bônus pequeno, estacionamento apertado
 * reduz um pouco — um fator entre vários, com tetos claros.
 */
export function footTrafficPerMin(state, config = ECONOMY_CONFIG, now = economyNow(state)) {
  return customerFlowReport(state, config, now).totalPerMin;
}

/** Produtividade da loja conforme a equipe em relação à equipe base. */
export function productivityFor(employees, staffBase, config = ECONOMY_CONFIG) {
  const p = config.productivity;
  const ratio = staffBase > 0 ? employees / staffBase : 1;
  return clamp(p.floor + p.slope * ratio, p.floor, p.cap);
}

/**
 * Economia completa do shopping no instante atual (valores por minuto).
 * Devolve o detalhe por loja e os totais — a soma das lojas é o total.
 */
export function computeEconomy(state, config = ECONOMY_CONFIG, now = economyNow(state)) {
  const instances = (state.stores ?? []).filter((s) => storeDefById(s.typeId));
  const flowReport = customerFlowReport(state, config, now);
  const demandTraffic = flowReport.demandPerMin;
  const parking = parkingReport(state, flowReport.parkingDemandInput ?? demandTraffic);
  const traffic = flowReport.totalPerMin;
  const mobility = flowReport.mobility ?? mobilityReport(state, demandTraffic, now);
  const circulation = circulationReport(state, traffic);
  const architecture = architectureEffects(state);
  const administration = administrationEffects(state);
  const marketing = marketingEffects(state, now);
  const quality = operationsEffects(state);

  // Pesos de atratividade para dividir o fluxo de clientes.
  const weights = instances.map((inst) => {
    const def = storeDefById(inst.typeId);
    // Nível e melhorias especiais aumentam a atratividade (Prompt 06).
    const upgrades = storeUpgradeEffects(def, inst);
    // Pavimento superior atrai menos que o térreo; circulação folgada e
    // arquitetura cuidada aproximam (sem passar do térreo) — Etapa 13.
    // Prestígio da marca + benefício comercial do contrato (Etapa 18, tetos).
    const prestige = prestigeEffects(def.id);
    const contract = contractEffects(inst, now);
    return Math.max(0, def.attractiveness) * upgrades.attractivenessFactor
      * floorAttractivenessFactor(state, inst.floor ?? 0)
      * prestige.weightFactor * contract.attractivenessFactor;
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0) || 1;
  const genericOperationalTotal = instances.length
    ? (config.expenses.operationalBasePerMin
      + config.expenses.operationalPerStorePerMin * instances.length)
      * administration.operationalExpenseFactor
    : 0;
  const operationalShare = instances.length ? genericOperationalTotal / instances.length : 0;
  // Departamentos (Etapa 15) são custo central do shopping inteiro, não
  // rateio arbitrário por loja: entram uma vez nos totais/livro-caixa e o
  // líquido de cada loja continua sendo o resultado marginal dela.
  const administrationTotal = instances.length ? administration.totalCostPerMin : 0;
  // Infraestrutura de segurança (Etapa 17): operação central, uma vez só.
  const qualityTotal = instances.length ? quality.operatingPerMin : 0;
  // Programa de relacionamento (Etapa 25): operação central, uma vez só.
  const relationshipTotal = instances.length ? programEffects(state).costPerMin : 0;
  const seasonalTotal = instances.length ? seasonalEffects(state, now).operationPerMin : 0;
  const administrationShare = 0;

  const stores = instances.map((inst, i) => {
    const def = storeDefById(inst.typeId);
    const cat = config.categories[def.category];
    const employees = rosterForInstance(inst, def).length;
    const level = Math.max(1, inst.level ?? 1);

    const allocatedCustomers = traffic * (weights[i] / totalWeight);
    // Equipe individual (Prompt 05): cada função entra com seu efeito —
    // atendente na velocidade, caixa na capacidade, vendedor no ticket,
    // supervisor na produtividade da equipe e gerente no geral +
    // especialidade. Equipe completa soma o bônus de automação.
    const roster = rosterForInstance(inst, def);
    const staff = staffEffects(roster, def, config);
    // Melhorias da loja (Prompt 06): nível com ênfase da categoria +
    // melhorias especiais entram em capacidade, velocidade, eficiência
    // da equipe, ticket, aluguel, manutenção e satisfação.
    const upgrades = storeUpgradeEffects(def, inst);
    const staffThroughput = staff.serviceWeight * cat.customersPerEmployeePerMin
      * (1 + staff.teamBonus) * (1 + staff.serviceBonus)
      * upgrades.serviceSpeedFactor;
    // Atração (Etapa 14): funcionamento por sessão/uso — capacidade de
    // visitantes simultâneos ÷ tempo médio de utilização = vazão da sessão;
    // equipe e especiais de velocidade aceleram o giro (fila anda), e a
    // equipe continua sendo um teto real de atendimento.
    const attractionMeta = attractionMetaOf(def.id);
    let capacityThroughput = def.capacity * cat.turnoverPerMin
      * upgrades.capacityFactor
      * (1 + staff.capacityBonus);
    let attraction = null;
    if (attractionMeta) {
      const sessionCapacity = attractionMeta.sessionCapacity
        * upgrades.capacityFactor * (1 + staff.capacityBonus);
      const baseStaffThroughput = Math.max(
        0.1, def.staffBase * cat.customersPerEmployeePerMin,
      );
      const serviceFactor = clamp(
        staffThroughput / baseStaffThroughput, 0.35, 1.8,
      );
      const sessionThroughput = (sessionCapacity / attractionMeta.sessionMinutes)
        * (0.82 + 0.28 * serviceFactor)
        // Equipamento desgastado (Etapa 17) atende menos por sessão.
        * attractionConservationFactor(state, inst.id);
      capacityThroughput = sessionThroughput;
      const throughput = Math.min(sessionThroughput, staffThroughput);
      const served = Math.min(allocatedCustomers, throughput);
      const occupancy = clamp(
        served * attractionMeta.sessionMinutes, 0, sessionCapacity,
      );
      // Fila funcional: quem chega além da vazão aguarda; a fila estimada
      // cresce com o excesso e com o tempo de sessão, e a espera é a fila
      // dividida pela vazão de atendimento (equipe/especiais reduzem).
      const excessPerMin = Math.max(0, allocatedCustomers - throughput);
      const queueVisitors = excessPerMin
        * Math.min(attractionMeta.sessionMinutes, 12) * 0.24;
      const waitMinutes = throughput > 0 ? queueVisitors / throughput : 0;
      attraction = {
        group: attractionMeta.group,
        interaction: attractionMeta.interaction,
        sessionCapacity: round2(sessionCapacity),
        sessionMinutes: attractionMeta.sessionMinutes,
        ticketPrice: attractionMeta.ticketPrice,
        stayMinutes: attractionMeta.stayMinutes,
        throughputPerMin: throughput,
        occupancy: round2(occupancy),
        occupancyPercent: sessionCapacity > 0
          ? clamp((occupancy / sessionCapacity) * 100, 0, 100)
          : 0,
        queueVisitors: round2(queueVisitors),
        waitMinutes: round2(waitMinutes),
        visitorsPerMin: served,
      };
    }
    const customersPerMin = Math.min(allocatedCustomers, capacityThroughput, staffThroughput);
    const productivity = productivityFor(staff.productivityWeight, def.staffBase, config)
      * (1 + staff.teamBonus) * upgrades.staffEfficiencyFactor;
    // Bônus de setor (Prompt 07): categoria combinando com o setor do lote
    // vende mais e satisfaz mais. Sem obrigatoriedade de posição.
    const sectorBonus = sectorBonusFor(def, lotById(inst.lotId));
    // Atratividade do setor decorado (Etapa 11): decorações colocadas na
    // área da loja valorizam o passeio e vendem um pouco mais (com teto).
    const decorBonus = decorationSectorBonus(state, lotById(inst.lotId)?.sectorId, undefined, inst.floor ?? 0);
    // Expansão comercial (Etapa 18): prestígio da marca, concentração da
    // categoria no setor/andar e contrato vigente — fatores com teto que
    // somam aos existentes sem duplicar (projeção usa o mesmo cálculo).
    const prestige = prestigeEffects(def.id);
    const clusterBonus = clusterBonusFor(state, def, lotById(inst.lotId), inst.id);
    const contract = contractEffects(inst, now);
    // Multiplicador comercial comum (equipe, nível, setor, decoração,
    // prestígio, cluster, contrato, temporários com teto, administração).
    const salesMultiplier = productivity
      * (1 + staff.ticketBonus) * (1 + staff.salesBonus)
      * upgrades.ticketFactor * sectorBonus.salesFactor * decorBonus.salesFactor
      * prestige.salesFactor * clusterBonus.salesFactor * contract.salesFactor
      * Math.min(
        MARKETING_CAPS.combinedTemporarySalesCap,
        // Etapa 26: fator sazonal das categorias do evento entra no MESMO
        // teto combinado temporário — marketing+evento+sazonal não estoura.
        eventSalesFactor(state, def, now) * marketing.salesFactorFor(def)
          * seasonalSalesFactor(state, def, now),
      )
      * administration.operationsSalesFactor
      // Etapa 25: afinidade premium/fiel dos especiais presentes (teto)
      // menos o desconto real do programa de relacionamento.
      * storeSpecialFactor(state, def, now);
    const potentialCustomers = Math.min(capacityThroughput, staffThroughput);
    let salesPerMin;
    let potentialSalesPerMin;
    let basket = null;
    if (attractionMeta) {
      // Atração: ingresso por sessão (Etapa 14), sem produtos duplicando.
      salesPerMin = customersPerMin * attractionMeta.ticketPrice * salesMultiplier;
      potentialSalesPerMin = potentialCustomers * attractionMeta.ticketPrice * salesMultiplier;
    } else {
      // Etapa 20: a receita nasce da cesta de produtos da loja (preço ×
      // unidades, demanda por preço, disponibilidade de estoque). É a
      // decomposição do ticket médio — não uma receita somada à antiga.
      basket = inventoryBasket(state, inst, def, customersPerMin, salesMultiplier, now);
      salesPerMin = basket.salesPerMin;
      const potentialBasket = inventoryBasket(
        state, inst, def, potentialCustomers, salesMultiplier, now,
      );
      potentialSalesPerMin = potentialBasket.salesPerMin;
      basket.potentialCogsPerMin = potentialBasket.cogsPerMin;
    }
    const cogsPerMin = basket?.cogsPerMin ?? 0;
    const potentialCogsPerMin = basket?.potentialCogsPerMin ?? 0;

    const rentPerMin = def.cost * cat.rentRatePerMin * upgrades.rentFactor * contract.rentFactor;
    const salariesPerMin = staff.salariesPerMin;
    const maintenancePerMin = def.cost * config.expenses.maintenanceRatePerMin
      * upgrades.maintenanceFactor
      // Limpeza/manutenção + financeiro (Etapa 15), com teto combinado.
      * administration.maintenanceExpenseFactor;
    // Satisfação do cliente (0–100): fila derruba, sobra de capacidade,
    // equipe completa, gerente/supervisor, nível e melhorias levantam.
    // Alimenta a satisfação dos visitantes e a reputação (reputation.js).
    const sat = MALL_CONFIG.satisfaction;
    const queueRatio = allocatedCustomers > 0 ? customersPerMin / allocatedCustomers : 1;
    // Atração: a penalidade vem da espera estimada da fila (minutos), com
    // teto próprio; fila curta/inexistente dá o bônus de folga.
    const queuePenalty = attraction
      ? (attraction.waitMinutes >= 1
        ? clamp(attraction.waitMinutes * 0.85, 0,
          ENTERTAINMENT_EFFECTS.queueSatisfactionPenaltyCap)
        : -sat.spareCapacityBonus)
      : (queueRatio < 1 ? (1 - queueRatio) * sat.queuePenaltyMax : -sat.spareCapacityBonus);
    const satisfaction = clamp(
      sat.base
        - queuePenalty
        + (staff.automationComplete ? sat.automationBonus : 0)
        + (staff.hasManager ? sat.managerBonus : 0)
        + (staff.roleCounts.supervisor > 0 ? sat.supervisorBonus : 0)
        + Math.min(sat.storeLevelBonusCap, (level - 1) * sat.perStoreLevel)
        + upgrades.satisfactionBonus
        + sectorBonus.satisfactionPoints
        + decorBonus.satisfactionPoints
        + prestige.satisfactionPoints
        + clusterBonus.satisfactionPoints
        + contract.satisfactionPoints
        + (staff.satisfactionBonus ?? 0)
        + ((inst.floor ?? 0) > 0 ? circulation.satisfactionBonus : 0)
        + clamp((productivity - 1) * sat.productivityWeight,
          -sat.productivityBonusCap, sat.productivityBonusCap)
        // Etapa 20: prateleira esgotada derruba a satisfação de forma
        // gradual e proporcional à cesta indisponível (teto pequeno).
        - (basket ? basket.unavailableShare * INVENTORY_CONFIG.stockoutSatisfactionPenalty : 0),
      sat.min, sat.max,
    );
    const expensesPerMin = salariesPerMin + maintenancePerMin + operationalShare + administrationShare;
    const grossPerMin = salesPerMin + rentPerMin;

    return {
      storeId: inst.id,
      typeId: def.id,
      lotId: inst.lotId,
      floor: inst.floor ?? 0,
      floorLabel: floorLabel(inst.floor ?? 0),
      floorAttractivenessFactor: floorAttractivenessFactor(state, inst.floor ?? 0),
      name: (inst.floor ?? 0) > 0 ? `${def.name} · ${floorLabel(inst.floor)}` : def.name,
      baseName: def.name,
      kind: def.kind,
      category: def.category,
      level,
      employees,
      staffBase: def.staffBase,
      capacity: def.capacity,
      allocatedCustomersPerMin: allocatedCustomers,
      capacityThroughputPerMin: capacityThroughput,
      staffThroughputPerMin: staffThroughput,
      customersPerMin,
      productivity,
      roleCounts: staff.roleCounts,
      ticketBonus: staff.ticketBonus,
      capacityBonus: staff.capacityBonus,
      teamBonus: staff.teamBonus,
      satisfaction,
      specialUpgrades: upgrades.specialIds,
      sectorId: sectorBonus.sector?.id ?? null,
      sectorName: sectorBonus.sector?.name ?? null,
      sectorIdentity: sectorBonus.sector?.identity ?? null,
      sectorBonusActive: sectorBonus.active,
      sectorSalesBonusPercent: sectorBonus.salesPercent,
      sectorSatisfactionBonus: sectorBonus.satisfactionPoints,
      decorSalesBonusPercent: decorBonus.salesPercent,
      decorSatisfactionBonus: decorBonus.satisfactionPoints,
      decorCountInSector: decorBonus.count,
      brand: brandOf(def.id),
      brandTier: brandTierOf(def.id),
      size: sizeOf(brandOf(def.id).size),
      anchor: isAnchorType(def.id),
      contractRequired: contractRequiredFor(def.id),
      contract: {
        active: contract.active, expired: contract.expired,
        optionId: contract.option?.id ?? null,
        optionName: contract.option?.name ?? null,
        remainingMinutes: contract.remainingMinutes,
        rentFactor: contract.rentFactor, salesFactor: contract.salesFactor,
      },
      clusterCount: clusterBonus.count,
      clusterSalesBonusPercent: clusterBonus.salesPercent,
      clusterSatisfactionBonus: clusterBonus.satisfactionPoints,
      upgradeEffects: upgrades,
      isAttraction: Boolean(attraction),
      attraction,
      automationComplete: staff.automationComplete,
      automationSalesBonus: staff.automationSalesBonus,
      hasManager: staff.hasManager,
      managerName: staff.managerName,
      salesPerMin,
      potentialSalesPerMin,
      cogsPerMin,
      // Líquido verdadeiro da loja: já desconta o custo de mercadoria da
      // cesta (pago nos pedidos ao fornecedor). cashNetPerMin é o caixa
      // operacional antes do abastecimento.
      cashNetPerMin: salesPerMin + rentPerMin - expensesPerMin,
      economicNetPerMin: salesPerMin + rentPerMin - expensesPerMin - cogsPerMin,
      inventory: basket ? {
        rows: basket.rows,
        unavailableShare: basket.unavailableShare,
        promo: basket.promo,
        lockedProducts: basket.lockedProducts,
      } : null,
      rentPerMin,
      salariesPerMin,
      maintenancePerMin,
      operationalPerMin: operationalShare,
      administrationPerMin: administrationShare,
      expensesPerMin,
      grossPerMin,
      netPerMin: grossPerMin - expensesPerMin - cogsPerMin,
      potentialNetPerMin: potentialSalesPerMin + rentPerMin - expensesPerMin - potentialCogsPerMin,
      cost: def.cost,
    };
  });

  const sum = (key) => stores.reduce((acc, s) => acc + s[key], 0);
  const storeEmployees = sum('employees');
  const storeSalariesPerMin = sum('salariesPerMin');
  const totals = {
    stores: stores.length,
    employees: storeEmployees + administration.employees,
    storeEmployees,
    departmentEmployees: administration.employees,
    customersPerMin: sum('customersPerMin'),
    salesPerMin: sum('salesPerMin'),
    rentPerMin: sum('rentPerMin'),
    grossPerMin: sum('grossPerMin'),
    salariesPerMin: storeSalariesPerMin + administration.salariesPerMin,
    storeSalariesPerMin,
    departmentSalariesPerMin: administration.salariesPerMin,
    maintenancePerMin: sum('maintenancePerMin'),
    operationalPerMin: genericOperationalTotal + administration.operatingPerMin + qualityTotal,
    qualityOperatingPerMin: qualityTotal,
    genericOperationalPerMin: genericOperationalTotal,
    departmentOperatingPerMin: administration.operatingPerMin,
    administrationPerMin: administrationTotal,
    expensesPerMin: sum('expensesPerMin') + administrationTotal + qualityTotal
      + relationshipTotal + seasonalTotal + (instances.length ? mobility.costPerMin : 0),
    // Etapa 12: receita do estacionamento pago entra no bruto/líquido do
    // shopping como linha própria (complementar às lojas).
    parkingPerMin: parking.revenuePerMin,
    mobilityRevenuePerMin: instances.length ? mobility.revenuePerMin : 0,
    mobilityCostPerMin: instances.length ? mobility.costPerMin : 0,
    mobilityNetPerMin: instances.length ? mobility.netPerMin : 0,
    relationshipCostPerMin: relationshipTotal,
    seasonalCostPerMin: seasonalTotal,
    cogsPerMin: sum('cogsPerMin'),
    storesNetPerMin: sum('netPerMin'),
    netPerMin: sum('netPerMin') + parking.revenuePerMin
      + (instances.length ? mobility.netPerMin : 0) - administrationTotal - qualityTotal
      - relationshipTotal - seasonalTotal,
    cashNetPerMin: sum('cashNetPerMin') + parking.revenuePerMin
      + (instances.length ? mobility.netPerMin : 0) - administrationTotal - qualityTotal
      - relationshipTotal - seasonalTotal,
  };
  totals.grossPerMin += parking.revenuePerMin + totals.mobilityRevenuePerMin;
  // Etapa 14: ingressos das atrações são parte das vendas — a participação
  // é reportada para o equilíbrio atração × loja ficar visível.
  const attractionStores = stores.filter((s) => s.isAttraction);
  totals.attractionRevenuePerMin = attractionStores
    .reduce((acc, s) => acc + s.salesPerMin, 0);
  totals.storeRevenuePerMin = totals.salesPerMin - totals.attractionRevenuePerMin;
  totals.attractionSharePercent = totals.salesPerMin > 0
    ? (totals.attractionRevenuePerMin / totals.salesPerMin) * 100
    : 0;
  totals.attractionVisitorsPerMin = attractionStores
    .reduce((acc, s) => acc + s.customersPerMin, 0);
  totals.attractionQueueVisitors = attractionStores
    .reduce((acc, s) => acc + (s.attraction?.queueVisitors ?? 0), 0);
  totals.attractions = attractionStores.length;
  totals.anchors = anchorCount(state);
  totals.activeContracts = stores.filter((s) => s.contract.active).length;
  totals.economicNetPerMin = totals.netPerMin;
  totals.grossPerHour = totals.grossPerMin * 60;
  totals.netPerHour = totals.netPerMin * 60;
  // Satisfação média ponderada pelos clientes atendidos (reputação).
  totals.satisfaction = totals.customersPerMin > 0
    ? stores.reduce((acc, s) => acc + s.satisfaction * s.customersPerMin, 0)
      / totals.customersPerMin
    : (stores.length
      ? stores.reduce((acc, s) => acc + s.satisfaction, 0) / stores.length
      : 75);

  return {
    footTrafficPerMin: traffic, demandTrafficPerMin: demandTraffic, parking, mobility,
    customerFlow: {
      ...flowReport,
      servedPerMin: round2(totals.customersPerMin),
      waitingPerMin: round2(Math.max(0, traffic - totals.customersPerMin)),
    },
    circulation, architecture, stores, totals,
    entertainment: entertainmentDiversity(state),
    event: eventEffects(state, now),
    administration,
    quality,
    commercial: {
      anchors: anchorCount(state),
      anchorTrafficFactor: anchorTrafficFactor(state),
      activeContracts: totals.activeContracts,
    },
    marketing: {
      active: marketing.active,
      trafficBonus: marketing.trafficBonus,
      popularityBonus: marketing.popularityBonus,
      reach: marketing.reach,
      entries: marketing.entries.map((e) => ({
        kind: e.kind, id: e.def.id, name: e.def.name, color: e.def.color,
      })),
    },
  };
}

/**
 * Estimativa real de uma loja ainda não construída: simula o shopping com
 * ela aberta (o fluxo de clientes se redistribui) e devolve a economia
 * dela. É o número exibido no menu de construção — calculado, não decorativo.
 */
export function estimateCandidate(state, typeId, lotId = null, config = ECONOMY_CONFIG, floor = null, options = {}) {
  const def = storeDefById(typeId);
  if (!def) return null;
  // Sem lote/andar alvo e tipo já aberto: devolve a unidade existente.
  // Com lote ou andar (filial), simula a nova unidade de verdade.
  if (!lotId && (floor === null || floor === 0)) {
    const existing = computeEconomy(state, config, economyNow(state)).stores
      .find((s) => s.typeId === typeId && (s.floor ?? 0) === 0);
    if (existing) return existing;
  }
  // Lote da estimativa: o lote-alvo escolhido, senão um lote livre do setor
  // da categoria (para a projeção mostrar o bônus alcançável), senão o
  // primeiro lote livre desbloqueado. A prévia de posicionamento recalcula
  // com o lote exato — projeção e resultado usam o mesmo computeEconomy.
  const occupied = new Set((state.stores ?? []).map((s) => s.lotId));
  const freeUnlocked = ALL_LOTS.filter(
    (lot) => (floor === null || (lot.floor ?? 0) === floor)
      && isLotUnlocked(state, lot) && !occupied.has(lot.id)
      && lotFitsSize(def, lot).ok
      && !(state.stores ?? []).some(
        (s) => s.typeId === typeId && (s.floor ?? 0) === (lot.floor ?? 0),
      ),
  );
  const targetLot = (lotId && lotById(lotId))
    || freeUnlocked.find((lot) => sectorBonusFor(def, lot).active)
    || freeUnlocked[0]
    || null;
  const hypothetical = {
    ...state,
    stores: [
      ...state.stores,
      {
        id: targetLot ? `${typeId}-${targetLot.id}` : `estimativa-${typeId}`, typeId, lotId: targetLot?.id ?? null, level: 1,
        employees: def.staffBase, staff: baseRoster(def, targetLot ? `${typeId}-${targetLot.id}` : `estimativa-${typeId}`),
        specialUpgrades: [], floor: targetLot?.floor ?? 0,
        builtAt: null,
        contract: options.contractOptionId
          ? pendingContract(state, def, options.contractOptionId)?.contract ?? null
          : null,
      },
    ],
  };
  const hypotheticalReport = computeEconomy(hypothetical, config, economyNow(state));
  const estimate = hypotheticalReport.stores
    .find((s) => s.storeId === (targetLot ? `${typeId}-${targetLot.id}` : `estimativa-${typeId}`)) ?? null;
  if (estimate) {
    estimate.estimateLotId = targetLot?.id ?? null;
    // Líquido total do shopping com a loja hipotética (simulação de
    // sessão usa para medir canibalização sem recalcular a economia).
    estimate.mallNetPerMin = hypotheticalReport.totals.netPerMin;
  }
  return estimate;
}

/**
 * Projeção honesta de uma mudança de equipe (contratar/evoluir/demitir):
 * simula a economia do shopping com a mudança aplicada numa cópia do
 * estado e devolve a variação do lucro líquido/min da loja e do shopping.
 * É o número exibido antes de confirmar — e bate com o resultado real
 * depois da ação, porque usa exatamente o mesmo computeEconomy.
 * `mutate(clonedState)` deve aplicar a mudança na cópia (ex.: empurrar o
 * candidato para o quadro da loja).
 */
export function projectStoreChange(state, storeId, mutate, config = ECONOMY_CONFIG) {
  const before = computeEconomy(state, config, economyNow(state));
  const beforeStore = before.stores.find((s) => s.storeId === storeId) ?? null;
  const cloned = {
    ...state,
    stats: { ...state.stats },
    stores: JSON.parse(JSON.stringify(state.stores ?? [])),
    administration: state.administration
      ? JSON.parse(JSON.stringify(state.administration)) : state.administration,
  };
  mutate(cloned);
  const after = computeEconomy(cloned, config, economyNow(state));
  const afterStore = after.stores.find((s) => s.storeId === storeId) ?? null;
  return {
    beforeStore,
    afterStore,
    storeNetDeltaPerMin: (afterStore?.netPerMin ?? 0) - (beforeStore?.netPerMin ?? 0),
    mallNetDeltaPerMin: after.totals.netPerMin - before.totals.netPerMin,
    beforeNetPerMin: beforeStore?.netPerMin ?? 0,
    afterNetPerMin: afterStore?.netPerMin ?? 0,
  };
}

/** Nome original da projeção (Prompt 05); mesma simulação honesta. */
export const projectStaffChange = projectStoreChange;

/**
 * Credita a economia pelo tempo real decorrido desde o último marco.
 * Idempotente no mesmo instante, imune a relógio voltando e com piso zero
 * no saldo. Devolve o que foi realmente creditado/cobrado (para o feedback
 * visual por loja e para os testes).
 */
export function accrueEconomy(state, now = Date.now(), config = ECONOMY_CONFIG) {
  const ledger = state.economy;
  const zero = {
    elapsedMs: 0, sales: 0, rent: 0, parking: 0, gross: 0, expenses: 0, net: 0,
    customersServed: 0, netPerMin: 0, perStore: [], supplyCost: 0,
    deliveries: 0, autoOrders: 0, lostRevenue: 0, unitsSold: 0,
    mobilityRevenue: 0, mobilityCost: 0, relationshipCost: 0, seasonalCost: 0,
    thematicUnits: 0,
  };
  if (!ledger || !Number.isFinite(now)) return zero;
  if (!Number.isFinite(ledger.lastAccrualAt)) {
    ledger.lastAccrualAt = now;
    return zero;
  }
  if (now <= ledger.lastAccrualAt) {
    if (now < ledger.lastAccrualAt) ledger.lastAccrualAt = now;
    return zero;
  }

  const startMs = ledger.lastAccrualAt;
  const elapsedMs = now - startMs;
  const minutes = elapsedMs / 60000;
  ensureAllStoreInventory(state, startMs);

  // Etapa 20: o período anda em subpassos de até 1 minuto de jogo para
  // entregas, consumo de estoque e reposição acontecerem em ordem — venda
  // nunca passa do estoque e pedido nunca é pago duas vezes.
  const steps = Math.max(1, Math.min(240, Math.ceil(minutes)));
  const stepMinutes = minutes / steps;
  const agg = {
    sales: 0, rent: 0, parking: 0, expenses: 0, salaries: 0, maintenance: 0,
    operational: 0, departmentSalaries: 0, departmentOperations: 0,
    qualityOperations: 0, attractionRevenue: 0, attractionVisitors: 0,
    customersServed: 0, supplyCost: 0, deliveries: 0, autoOrders: 0,
    lostRevenue: 0, unitsSold: 0, administration: 0,
    mobilityRevenue: 0, mobilityCost: 0, relationshipCost: 0, seasonalCost: 0,
    thematicUnits: 0, thematicUnitsBeforeStep: 0,
  };
  const perStoreMap = new Map();
  let report = null;
  for (let step = 0; step < steps; step += 1) {
    const stepStartMs = startMs + Math.round(step * stepMinutes * 60000);
    const stepEndMs = step === steps - 1
      ? now : startMs + Math.round((step + 1) * stepMinutes * 60000);
    agg.deliveries += processDeliveries(state, stepStartMs).length;
    ledger.lastAccrualAt = stepStartMs;
    report = computeEconomy(state, config, stepStartMs);
    const t = report.totals;
    // Vendas reais: atração por ingresso; loja consome o estoque da cesta.
    let stepSales = 0;
    const stepSalesByStore = {};
    for (const storeEcon of report.stores) {
      const instance = state.stores.find((s) => s.id === storeEcon.storeId);
      let storeSales;
      if (storeEcon.inventory?.rows?.length && instance) {
        const consumed = consumeInventory(
          state, instance, storeEcon.inventory.rows, stepMinutes, stepEndMs,
        );
        storeSales = consumed.revenue;
        agg.unitsSold += consumed.units;
        agg.thematicUnits += consumed.thematicUnits ?? 0;
        agg.lostRevenue += consumed.lostRevenue;
      } else {
        storeSales = storeEcon.salesPerMin * stepMinutes;
      }
      stepSales += storeSales;
      stepSalesByStore[storeEcon.storeId] = storeSales;
      const row = perStoreMap.get(storeEcon.storeId) ?? {
        storeId: storeEcon.storeId, sales: 0, rent: 0, expenses: 0, supply: 0,
      };
      row.sales += storeSales;
      row.rent += storeEcon.rentPerMin * stepMinutes;
      perStoreMap.set(storeEcon.storeId, row);
    }
    const stepRent = t.rentPerMin * stepMinutes;
    const stepParking = (t.parkingPerMin ?? 0) * stepMinutes;
    const stepMobilityRevenue = (t.mobilityRevenuePerMin ?? 0) * stepMinutes;
    const stepGross = stepSales + stepRent + stepParking + stepMobilityRevenue;
    const plannedExpenses = t.expensesPerMin * stepMinutes;
    const available = Math.max(0, state.stats.money) + stepGross;
    const stepExpenses = Math.min(plannedExpenses, available);
    const expenseScale = plannedExpenses > 0 ? stepExpenses / plannedExpenses : 1;
    state.stats.money = round2(Math.max(0, state.stats.money + stepGross - stepExpenses));
    for (const storeEcon of report.stores) {
      const row = perStoreMap.get(storeEcon.storeId);
      if (row) row.expenses += storeEcon.expensesPerMin * stepMinutes * expenseScale;
    }
    agg.sales += stepSales;
    agg.rent += stepRent;
    agg.parking += stepParking;
    agg.mobilityRevenue += stepMobilityRevenue;
    agg.mobilityCost += (t.mobilityCostPerMin ?? 0) * stepMinutes * expenseScale;
    processMobility(state, report.mobility, stepMinutes);
    processCompetition(state, stepMinutes, stepEndMs, report.customerFlow.totalPerMin);
    // Etapa 25: visitas/fidelidade/avaliações; gasto atribuído às vendas
    // reais deste subpasso (nenhum dinheiro novo é criado aqui).
    processSpecialVisitors(state, stepMinutes, stepEndMs, {
      storeSales: stepSalesByStore,
    });
    agg.relationshipCost += (t.relationshipCostPerMin ?? 0) * stepMinutes * expenseScale;
    agg.seasonalCost += (t.seasonalCostPerMin ?? 0) * stepMinutes * expenseScale;
    // Etapa 26: o calendário interno anda com o tempo de jogo processado
    // e a edição acumula visitantes/receita/unidades temáticas reais.
    processSeasonal(state, stepMinutes, stepEndMs, {
      customersServed: t.customersPerMin * stepMinutes,
      revenue: stepSales,
      thematicUnits: agg.thematicUnits - (agg.thematicUnitsBeforeStep ?? 0),
      satisfaction: t.satisfaction,
    });
    agg.thematicUnitsBeforeStep = agg.thematicUnits;
    agg.expenses += stepExpenses;
    agg.salaries += t.salariesPerMin * stepMinutes * expenseScale;
    agg.maintenance += t.maintenancePerMin * stepMinutes * expenseScale;
    agg.operational += t.operationalPerMin * stepMinutes * expenseScale;
    agg.departmentSalaries += (t.departmentSalariesPerMin ?? 0) * stepMinutes * expenseScale;
    agg.departmentOperations += (t.departmentOperatingPerMin ?? 0) * stepMinutes * expenseScale;
    agg.qualityOperations += (t.qualityOperatingPerMin ?? 0) * stepMinutes * expenseScale;
    agg.attractionRevenue += (t.attractionRevenuePerMin ?? 0) * stepMinutes;
    agg.attractionVisitors += (t.attractionVisitorsPerMin ?? 0) * stepMinutes;
    agg.customersServed += t.customersPerMin * stepMinutes;
    agg.administration += (t.administrationPerMin ?? 0) * stepMinutes * expenseScale;
    // Reposição automática depois das vendas do subpasso (paga do saldo).
    const placed = syncAutoRestock(state, stepEndMs);
    agg.autoOrders += placed.length;
    for (const order of placed) {
      agg.supplyCost += order.cost;
      const row = perStoreMap.get(order.storeId);
      if (row) row.supply += order.cost;
    }
    agg.deliveries += processDeliveries(state, stepEndMs).length;
    // Etapa 21: XP/moral/treinamento pelo tempo trabalhado neste subpasso.
    const activity = {};
    for (const storeEcon of report.stores) {
      activity[storeEcon.storeId] = storeEcon.allocatedCustomersPerMin > 0
        ? clamp(storeEcon.customersPerMin / Math.max(1, storeEcon.allocatedCustomersPerMin) + 0.35, 0.25, 1.6)
        : 0.4;
    }
    processCareer(state, stepMinutes, stepEndMs, activity);
  }
  const t = report.totals;
  const gross = agg.sales + agg.rent + agg.parking + agg.mobilityRevenue;
  const net = gross - agg.expenses - agg.supplyCost;

  ledger.totalSales = round2(ledger.totalSales + agg.sales);
  ledger.totalRent = round2(ledger.totalRent + agg.rent);
  ledger.totalParkingRevenue = round2((ledger.totalParkingRevenue ?? 0) + agg.parking);
  ledger.totalMobilityRevenue = round2(
    (ledger.totalMobilityRevenue ?? 0) + agg.mobilityRevenue);
  ledger.totalMobilityCosts = round2(
    (ledger.totalMobilityCosts ?? 0) + agg.mobilityCost);
  ledger.totalRelationshipCosts = round2(
    (ledger.totalRelationshipCosts ?? 0) + agg.relationshipCost);
  ledger.totalSeasonalCosts = round2(
    (ledger.totalSeasonalCosts ?? 0) + agg.seasonalCost);
  ledger.totalAttractionRevenue = round2(
    (ledger.totalAttractionRevenue ?? 0) + agg.attractionRevenue,
  );
  if (state.entertainment?.stats) {
    state.entertainment.stats.attractionVisitors = round2(Math.min(
      1e12,
      (state.entertainment.stats.attractionVisitors ?? 0) + agg.attractionVisitors,
    ));
  }
  ledger.totalSalaries = round2(ledger.totalSalaries + agg.salaries);
  ledger.totalMaintenance = round2(ledger.totalMaintenance + agg.maintenance);
  ledger.totalOperational = round2(ledger.totalOperational + agg.operational);
  ledger.totalDepartmentSalaries = round2(
    (ledger.totalDepartmentSalaries ?? 0) + agg.departmentSalaries,
  );
  ledger.totalDepartmentOperations = round2(
    (ledger.totalDepartmentOperations ?? 0) + agg.departmentOperations,
  );
  ledger.totalOperationalQualityOperations = round2(
    (ledger.totalOperationalQualityOperations ?? 0) + agg.qualityOperations,
  );
  recordContinuous(state, startMs, now, {
    sales: agg.sales,
    rent: agg.rent,
    parking: agg.parking,
    attraction: agg.attractionRevenue,
    salaries: agg.salaries,
    maintenance: agg.maintenance,
    operational: agg.operational + agg.relationshipCost + agg.seasonalCost,
    mobilityRevenue: agg.mobilityRevenue,
    mobilityCost: agg.mobilityCost,
  }, state.stats.money);
  drawReserveForObligations(state);
  ledger.lastAccrualAt = now;

  const missionStats = state.missions?.stats;
  if (missionStats) {
    missionStats.customersServed = round2(
      Math.min(1e12, (missionStats.customersServed ?? 0) + agg.customersServed),
    );
    if (t.netPerMin > (missionStats.bestNetPerMin ?? 0)) {
      missionStats.bestNetPerMin = round2(t.netPerMin);
    }
  }

  let marketingAttribution = null;
  if (report.marketing?.active) {
    const counterfactual = computeEconomy({
      ...state,
      marketing: {
        ...state.marketing,
        activeCampaigns: [], activePromotions: [],
        activePromoEvent: null, activeOpening: null,
      },
    }, config, now);
    marketingAttribution = {
      extraVisitors: Math.max(0, report.footTrafficPerMin - counterfactual.footTrafficPerMin) * minutes,
      extraCustomers: Math.max(0, t.customersPerMin - counterfactual.totals.customersPerMin) * minutes,
      // Etapa 20: retorno de marketing é contribuição (bruto − mercadoria),
      // não receita bruta inflada pela cesta de produtos.
      extraRevenue: ((t.grossPerMin - t.cogsPerMin)
        - (counterfactual.totals.grossPerMin - counterfactual.totals.cogsPerMin)) * minutes,
      extraNet: (t.netPerMin - counterfactual.totals.netPerMin) * minutes,
    };
    accrueMarketingAttribution(state, minutes, marketingAttribution, now);
    ledger.totalMarketingRevenue = round2(
      (ledger.totalMarketingRevenue ?? 0) + marketingAttribution.extraRevenue,
    );
  }

  return {
    elapsedMs,
    marketingAttribution,
    attractionRevenue: agg.attractionRevenue,
    attractionVisitors: agg.attractionVisitors,
    sales: agg.sales,
    rent: agg.rent,
    parking: agg.parking,
    mobilityRevenue: agg.mobilityRevenue,
    mobilityCost: agg.mobilityCost,
    relationshipCost: agg.relationshipCost,
    gross,
    expenses: agg.expenses,
    supplyCost: round2(agg.supplyCost),
    deliveries: agg.deliveries,
    autoOrders: agg.autoOrders,
    lostRevenue: round2(agg.lostRevenue),
    unitsSold: round2(agg.unitsSold),
    net,
    customersServed: agg.customersServed,
    administration: agg.administration,
    netPerMin: t.netPerMin,
    cashNetPerMin: t.cashNetPerMin,
    economicNetPerMin: t.economicNetPerMin,
    perStore: [...perStoreMap.values()].map((row) => ({
      storeId: row.storeId,
      sales: row.sales,
      rent: row.rent,
      expenses: row.expenses,
      supply: row.supply,
      net: row.sales + row.rent - row.expenses - row.supply,
    })),
  };
}

// ── Formatação de dinheiro ──────────────────────────────────────────────────

/** Valor completo em reais, sem centavos: 25000 -> "R$ 25.000". */
export function formatMoney(value) {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}R$ ${Math.abs(rounded).toLocaleString('pt-BR')}`;
}

/**
 * Valor abreviado para a HUD: 999 -> "R$ 999", 1000 -> "R$ 1 mil",
 * 25000 -> "R$ 25 mil", 1250000 -> "R$ 1,25 mi", 1e9 -> "R$ 1 bi".
 * Arredonda para 2 casas e promove de unidade na fronteira
 * (999.999 vira "R$ 1 mi", nunca "R$ 1000 mil").
 */
export function formatMoneyCompact(value, config = ECONOMY_CONFIG) {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const units = config.formatting.units;
  for (let i = 0; i < units.length; i++) {
    const { limit, suffix } = units[i];
    if (abs >= limit) {
      let scaled = Math.round((abs / limit) * 100) / 100;
      let unit = suffix;
      if (scaled >= 1000 && i > 0) {
        scaled = Math.round((abs / units[i - 1].limit) * 100) / 100;
        unit = units[i - 1].suffix;
      }
      const text = scaled.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
      return `${sign}R$ ${text} ${unit}`;
    }
  }
  return `${sign}R$ ${Math.round(abs).toLocaleString('pt-BR')}`;
}

/** Taxa por minuto com centavos quando pequena: "R$ 52,90/min". */
export function formatMoneyPerMin(value) {
  if (Math.abs(value) >= 1000) return `${formatMoneyCompact(value)}/min`;
  const text = Math.abs(value).toLocaleString('pt-BR', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  return `${value < 0 ? '-' : ''}R$ ${text}/min`;
}
