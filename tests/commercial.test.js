// Etapa 18 — expansão comercial: marcas, portes, prestígio, contratos,
// âncoras, setores comerciais, catálogo avançado e save v18.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, STORE_CATALOG, storeDefById } from '../src/data/catalog.js';
import {
  BRANDS, COMMERCIAL_EFFECTS, CONTRACT_OPTIONS, PRESTIGE_TIERS, STORE_SIZES,
  brandOf, brandTierOf, contractRequiredFor, isAnchorType, prestigeTierOf,
} from '../src/data/commercialConfig.js';
import { createInitialState as createEmptyInitialState, sanitizeState, SAVE_VERSION } from '../src/state/gameState.js';
import {
  buildStore, catalogWithStatus, isUnlocked, requirementLabel, storeStatus,
  validatePlacement,
} from '../src/systems/construction.js';
import {
  computeEconomy, estimateCandidate, ledgerTotals, projectStoreChange,
} from '../src/systems/economy.js';
import {
  anchorCount, anchorTrafficFactor, brandReputationPoints, clusterBonusFor,
  commercialPopularityBonus, commercialReport, commercialSectorsReport,
  contractEffects, contractImprovement, contractInstallationFee,
  contractOptionsFor, filterCatalogEntries, lotFitsSize, pendingContract,
  prestigeEffects, signContract, syncCommercialUnlocks,
} from '../src/systems/commercial.js';
import { maxStaffFor, roleLimitFor } from '../src/systems/staff.js';
import { STAFF_ROLES } from '../src/data/staffConfig.js';
import { levelUpgradeCost } from '../src/systems/upgrades.js';
import { popularityFor, reputationReport } from '../src/systems/reputation.js';
import { metricValue } from '../src/systems/missions.js';
import { unlockCandidates } from '../src/systems/guidance.js';
import { simulateSession } from '../src/systems/sessionSimulation.js';

const NOW = Date.UTC(2026, 11, 18, 12, 0, 0);
const approx = (actual, expected, tol = 0.02, msg = '') => {
  assert.ok(Math.abs(actual - expected) <= tol,
    `${msg} esperado ~${expected}, veio ${actual}`);
};

/** Lojas fictícias só para cumprir requisito de nº de estabelecimentos. */
function seedStores(state, count = 11) {
  for (let i = 0; i < count; i += 1) {
    state.stores.push({
      id: `seed-${i}`, typeId: 'sorveteria', lotId: `lote-seed-${i}`,
      level: 1, employees: 3, staff: [], specialUpgrades: [], floor: 0,
    });
  }
}
function clearSeedStores(state) {
  state.stores = state.stores.filter((store) => !store.id.startsWith('seed-'));
}

function richState(overrides = {}) {
  const state = createInitialState(NOW);
  state.stats.money = 5_000_000;
  state.stats.mallLevel = 8;
  if (state.reputation) state.reputation.score = 80;
  state.stats.reputation = 80;
  state.expansionsUnlocked = [
    'expansao-oeste', 'expansao-leste', 'expansao-norte',
    'expansao-noroeste', 'expansao-nordeste',
  ];
  Object.assign(state, overrides);
  return state;
}

test('catálogo: 44 estabelecimentos, 8 categorias, 14 lojas novas e 5 âncoras', () => {
  assert.equal(STORE_CATALOG.length, 44);
  assert.equal(CATEGORIES.length, 8);
  const newStores = [
    'pizzaria', 'joalheria', 'bolsas', 'esportivos', 'computadores',
    'videogames', 'assistencia', 'barbearia', 'salao', 'clinica-estetica',
    'viagens', 'lavanderia', 'farmacia', 'casa-decor',
  ];
  for (const id of newStores) {
    const def = storeDefById(id);
    assert.ok(def, id);
    assert.ok(def.cost > 0 && def.avgTicket > 0 && def.capacity > 0, id);
    assert.ok(def.model.style && def.model.icon, id);
  }
  const anchors = STORE_CATALOG.filter((def) => isAnchorType(def.id));
  assert.deepEqual(anchors.map((d) => d.id).sort(), [
    'centro-moda', 'cinema-complexo', 'departamentos',
    'grande-tecnologia', 'supermercado',
  ]);
  // Modelos próprios: nenhum estilo repetido entre os 44.
  const styles = STORE_CATALOG.map((d) => d.model.style);
  assert.equal(new Set(styles).size, 44, 'estilo 3D único por estabelecimento');
});

test('marcas: todo o catálogo tem marca fictícia exclusiva com logotipo', () => {
  const names = new Set();
  const logos = new Set();
  for (const def of STORE_CATALOG) {
    const brand = BRANDS[def.id];
    assert.ok(brand, `marca de ${def.id}`);
    assert.ok(brand.name && brand.logo && brand.shape, def.id);
    assert.ok(brand.primary.startsWith('#') && brand.secondary.startsWith('#'), def.id);
    assert.ok(brand.prestige >= 0 && brand.prestige <= 100, def.id);
    assert.ok(brand.potential >= 0 && brand.potential <= 100, def.id);
    assert.ok(STORE_SIZES[brand.size], def.id);
    assert.ok(brand.slogan.length > 3, def.id);
    names.add(brand.name);
    logos.add(brand.logo);
  }
  assert.equal(names.size, 44, 'nomes de marca exclusivos');
  assert.equal(logos.size, 44, 'monogramas exclusivos');
});

test('prestígio: 6 faixas com fronteiras e efeitos com teto', () => {
  assert.equal(PRESTIGE_TIERS.length, 6);
  assert.deepEqual(PRESTIGE_TIERS.map((t) => t.id), [
    'desconhecida', 'local', 'regional', 'reconhecida', 'prestigio', 'referencia',
  ]);
  assert.equal(prestigeTierOf(0).index, 0);
  assert.equal(prestigeTierOf(19).index, 0);
  assert.equal(prestigeTierOf(20).index, 1);
  assert.equal(prestigeTierOf(59).index, 2);
  assert.equal(prestigeTierOf(60).index, 3);
  assert.equal(prestigeTierOf(76).index, 4);
  assert.equal(prestigeTierOf(90).index, 5);
  assert.equal(prestigeTierOf(500).index, 5);
  // Efeitos por loja nunca passam dos tetos, nem na maior marca.
  for (const def of STORE_CATALOG) {
    const fx = prestigeEffects(def.id);
    assert.ok(fx.weightFactor <= 1 + COMMERCIAL_EFFECTS.prestigeWeightCap + 1e-9, def.id);
    assert.ok(fx.salesFactor <= 1 + COMMERCIAL_EFFECTS.prestigeSalesCap + 1e-9, def.id);
    assert.ok(fx.satisfactionPoints <= COMMERCIAL_EFFECTS.prestigeSatisfactionCap + 1e-9, def.id);
  }
  assert.ok(prestigeEffects('cinema-complexo').salesFactor
    > prestigeEffects('cafeteria').salesFactor, 'prestígio maior rende mais');
});

test('porte: vagas, custo de melhoria e espaço exigido sem roubar lote', () => {
  assert.equal(STORE_SIZES.pequeno.slotBonus, 0);
  assert.equal(STORE_SIZES.medio.slotBonus, 1);
  assert.equal(STORE_SIZES.grande.slotBonus, 3);
  assert.equal(STORE_SIZES.ancora.slotBonus, 6);
  // Âncora comporta a equipe base grande nos limites por função.
  const mercado = storeDefById('supermercado');
  assert.ok(maxStaffFor(mercado, 1) >= mercado.staffBase);
  const roleTotal = STAFF_ROLES
    .reduce((sum, role) => sum + roleLimitFor(mercado, role), 0);
  assert.ok(roleTotal >= mercado.staffBase, 'limites por função comportam a base');
  // Melhoria custa conforme o porte (Café médio mantém o preço conhecido).
  assert.equal(levelUpgradeCost(storeDefById('cafeteria'), 1), 780);
  const grande = storeDefById('esportivos');
  const pequeno = storeDefById('joalheria');
  assert.ok(levelUpgradeCost(grande, 1) / grande.cost
    > levelUpgradeCost(pequeno, 1) / pequeno.cost, 'grande paga mais pela melhoria');
  // Grande/âncora: praça inicial não serve; setor desbloqueado e andar servem.
  const state = richState();
  seedStores(state);
  assert.equal(validatePlacement(state, 'esportivos', 'lote-2').reason, 'sem-espaco');
  assert.match(validatePlacement(state, 'esportivos', 'lote-2').message, /setor|andar/);
  assert.equal(validatePlacement(state, 'esportivos', 'lote-leste-1').ok, true);
  assert.equal(lotFitsSize(grande, { sectorId: 'praca-inicial', floor: 0 }).ok, false);
  assert.equal(lotFitsSize(grande, { sectorId: 'praca-inicial', floor: 1 }).ok, true);
  // Pequeno/médio cabem na praça (abertura do jogo intacta).
  assert.equal(validatePlacement(state, 'pizzaria', 'lote-2').ok, true);
});

test('desbloqueio comercial combina nível, reputação, lojas e setores', () => {
  const state = createInitialState(NOW);
  const mercado = storeDefById('supermercado');
  assert.equal(isUnlocked(mercado, state), false);
  assert.match(requirementLabel(mercado), /nível 5/);
  assert.match(requirementLabel(mercado), /reputação 50/);
  assert.match(requirementLabel(mercado), /12 estabelecimentos/);
  assert.match(requirementLabel(mercado), /setor/);
  const rich = richState();
  // Ainda faltam estabelecimentos (só o Café).
  assert.equal(isUnlocked(mercado, rich), false);
  seedStores(rich);
  assert.equal(isUnlocked(mercado, rich), true);
  // Card mostra motivo de bloqueio claro.
  const entry = catalogWithStatus(createInitialState(NOW))
    .find((e) => e.def.id === 'supermercado');
  assert.equal(entry.status, 'bloqueada');
  assert.ok(entry.blockReason.length > 10);
  assert.equal(entry.anchor, true);
  assert.equal(entry.contractRequired, true);
  assert.equal(entry.brand.name, 'Mercado Vale Verde');
});

test('contrato: exigido por prestígio/âncora, opcional para marca comum', () => {
  assert.equal(contractRequiredFor('supermercado'), true);
  assert.equal(contractRequiredFor('cinema-complexo'), true);
  assert.equal(contractRequiredFor('eletronicos'), true, 'TechPoint reconhecida');
  assert.equal(contractRequiredFor('joalheria'), true);
  assert.equal(contractRequiredFor('cafeteria'), false);
  assert.equal(contractRequiredFor('pizzaria'), false);
  assert.equal(CONTRACT_OPTIONS.length, 3);
  const options = contractOptionsFor(richState(), storeDefById('supermercado'));
  assert.equal(options.length, 3);
  for (const option of options) {
    assert.ok(option.fee > 0);
    assert.equal(option.durationMinutes, 240);
  }
});

test('contrato: assinar cobra instalação no livro-caixa e muda a economia', () => {
  const state = richState();
  const built = buildStore(state, 'eletronicos', 'lote-noroeste-1', NOW);
  assert.equal(built.ok, true);
  const storeId = built.store.id;
  const before = computeEconomy(state).stores.find((s) => s.storeId === storeId);
  const moneyBefore = state.stats.money;
  const fee = contractInstallationFee(state, storeDefById('eletronicos'), 'aluguel-garantido', built.store);
  const result = signContract(state, storeId, 'aluguel-garantido', NOW);
  assert.equal(result.ok, true);
  assert.equal(result.fee, fee);
  approx(state.stats.money, moneyBefore - fee);
  approx(ledgerTotals(state.economy).totalContractFees, fee);
  const after = computeEconomy(state).stores.find((s) => s.storeId === storeId);
  assert.ok(after.rentPerMin > before.rentPerMin, 'aluguel garantido aumenta o aluguel');
  assert.equal(after.contract.active, true);
  assert.equal(state.commercial.stats.contractsSigned, 1);
  // Projeção honesta = resultado real (mesmo computeEconomy).
  const projection = projectStoreChange(state, storeId, (cloned) => {
    const target = cloned.stores.find((s) => s.id === storeId);
    target.contract = pendingContract(
      state, storeDefById('eletronicos'), 'participacao-vendas', NOW,
    ).contract;
  });
  const signed = signContract(state, storeId, 'participacao-vendas', NOW);
  assert.equal(signed.ok, true);
  const real = computeEconomy(state).stores.find((s) => s.storeId === storeId);
  approx(real.netPerMin, projection.afterNetPerMin, 0.05, 'projeção = real');
});

test('contrato vencido volta à base sem fechar; renovação melhora condições', () => {
  const state = richState();
  const built = buildStore(state, 'eletronicos', 'lote-noroeste-1', NOW, {
    contractOptionId: 'parceria-comercial',
  });
  assert.equal(built.ok, true);
  assert.ok(built.contractFee > 0, 'instalação cobrada junto da obra');
  const store = built.store;
  const activeFx = contractEffects(store, NOW);
  assert.equal(activeFx.active, true);
  assert.ok(activeFx.attractivenessFactor > 1);
  // Venceu: fatores base, loja continua na economia faturando.
  const later = NOW + 241 * 60000;
  const expiredFx = contractEffects(store, later);
  assert.equal(expiredFx.active, false);
  assert.equal(expiredFx.expired, true);
  assert.equal(expiredFx.rentFactor, 1);
  assert.equal(expiredFx.salesFactor, 1);
  const row = computeEconomy(state).stores.find((s) => s.storeId === store.id);
  assert.ok(row.netPerMin > 0, 'loja segue aberta e lucrativa sem contrato');
  // Shopping evoluiu desde a assinatura → desconto de renovação com motivo.
  store.contract.mallLevelAtSign = 3;
  store.contract.reputationAtSign = 40;
  store.level = 5;
  const improvement = contractImprovement(state, store);
  assert.equal(improvement.improved, true);
  assert.ok(improvement.discountPercent >= 20);
  assert.ok(improvement.reasons.length >= 2);
  const feeBefore = contractInstallationFee(
    state, storeDefById('eletronicos'), 'parceria-comercial', null,
  );
  const renewed = signContract(state, store.id, 'parceria-comercial', later);
  assert.equal(renewed.ok, true);
  assert.equal(renewed.renewing, true);
  assert.ok(renewed.fee < feeBefore, 'renovação com desconto');
  assert.equal(state.commercial.stats.contractsRenewed, 1);
  // Sem saldo / opção inválida: nada cobra.
  state.stats.money = 10;
  const moneyBefore = state.stats.money;
  assert.equal(signContract(state, store.id, 'aluguel-garantido', later).ok, false);
  assert.equal(signContract(state, store.id, 'inexistente', later).ok, false);
  assert.equal(state.stats.money, moneyBefore);
});

test('âncoras: limite de 4, uma por tipo, fluxo e popularidade com teto', () => {
  const state = richState();
  seedStores(state, 13);
  const trafficBefore = computeEconomy(state).footTrafficPerMin;
  const built = buildStore(state, 'supermercado', 'lote-leste-1', NOW, {
    contractOptionId: 'participacao-vendas',
  });
  assert.equal(built.ok, true, built.message);
  assert.equal(anchorCount(state), 1);
  assert.ok(anchorTrafficFactor(state) > 1);
  assert.ok(computeEconomy(state).footTrafficPerMin > trafficBefore,
    'âncora atrai visitantes para o complexo');
  // Segunda unidade do mesmo tipo é bloqueada com motivo claro.
  assert.equal(storeStatus(storeDefById('supermercado'), state), 'construida');
  assert.equal(validatePlacement(state, 'supermercado', 'lote-leste-2').ok, false);
  // Limite de âncoras.
  for (const [typeId, lotId] of [
    ['departamentos', 'lote-leste-2'],
    ['grande-tecnologia', 'lote-noroeste-1'],
    ['centro-moda', 'lote-leste-3'],
  ]) {
    const result = buildStore(state, typeId, lotId, NOW, {
      contractOptionId: 'aluguel-garantido',
    });
    assert.equal(result.ok, true, `${typeId}: ${result.message}`);
  }
  assert.equal(anchorCount(state), 4);
  assert.equal(storeStatus(storeDefById('cinema-complexo'), state), 'limite-ancoras');
  const blocked = validatePlacement(state, 'cinema-complexo', 'lote-nordeste-1');
  assert.equal(blocked.ok, false);
  assert.match(blocked.message, /âncora/);
  // Tetos: fluxo +10% no máximo, popularidade comercial limitada.
  assert.ok(anchorTrafficFactor(state) <= 1 + COMMERCIAL_EFFECTS.anchorTrafficCap + 1e-9);
  const popularity = commercialPopularityBonus(state);
  assert.ok(popularity.anchors <= COMMERCIAL_EFFECTS.anchorPopularityCap);
  assert.ok(popularity.prestige <= COMMERCIAL_EFFECTS.prestigePopularityCap);
  assert.ok(popularityFor(state).score <= 100);
});

test('setores comerciais: indicadores batem com a economia e bônus tem teto', () => {
  const state = richState();
  seedStores(state);
  buildStore(state, 'roupas', 'lote-leste-1', NOW);
  buildStore(state, 'calcados', 'lote-leste-2', NOW);
  buildStore(state, 'bolsas', 'lote-leste-3', NOW);
  buildStore(state, 'pizzaria', 'lote-2', NOW);
  buildStore(state, 'farmacia', 'lote-3', NOW);
  clearSeedStores(state);
  const report = computeEconomy(state);
  const sectors = commercialSectorsReport(state, report);
  assert.equal(sectors.length, 8);
  const moda = sectors.find((s) => s.category === 'moda');
  assert.equal(moda.stores, 3);
  assert.equal(moda.types, 3);
  const modaRows = report.stores.filter((s) => s.category === 'moda');
  approx(moda.revenuePerMin,
    modaRows.reduce((sum, s) => sum + s.salesPerMin + s.rentPerMin, 0), 0.05);
  approx(moda.visitorsPerMin,
    modaRows.reduce((sum, s) => sum + s.customersPerMin, 0), 0.05);
  assert.ok(moda.development > 0 && moda.development <= 100);
  assert.equal(moda.cluster.count, 3);
  assert.ok(moda.cluster.salesPercent > 0);
  assert.ok(moda.cluster.salesPercent <= COMMERCIAL_EFFECTS.clusterSalesCap * 100);
  // Cluster soma ao bônus territorial sem duplicar: os dois aparecem na linha.
  const roupas = report.stores.find((s) => s.typeId === 'roupas');
  assert.equal(roupas.sectorBonusActive, true, 'bônus territorial do Setor Leste');
  assert.ok(roupas.clusterSalesBonusPercent > 0, 'bônus de concentração separado');
  // Pizzaria concentra com o Café na praça (mesma categoria/área).
  const pizzaria = report.stores.find((s) => s.typeId === 'pizzaria');
  assert.equal(pizzaria.clusterCount, 2);
  assert.ok(pizzaria.clusterSalesBonusPercent > 0);
  // Liberdade: loja sozinha na categoria não é punida, só não ganha o bônus.
  const farmacia = report.stores.find((s) => s.typeId === 'farmacia');
  assert.equal(farmacia.clusterCount, 1);
  assert.equal(farmacia.clusterSalesBonusPercent, 0);
  // Teto do cluster mesmo com muitas lojas juntas.
  const cluster = clusterBonusFor(state, storeDefById('roupas'),
    { sectorId: 'expansao-leste', floor: 0 });
  assert.ok(cluster.salesFactor <= 1 + COMMERCIAL_EFFECTS.clusterSalesCap + 1e-9);
  // Relatório comercial completo para o painel.
  const commercial = commercialReport(state, report, NOW);
  assert.equal(commercial.sectors.length, 8);
  assert.equal(commercial.anchorLimit, 4);
});

test('prestígio sem dupla contagem: reputação e popularidade respeitam tetos', () => {
  const state = richState();
  seedStores(state);
  buildStore(state, 'supermercado', 'lote-leste-1', NOW, {
    contractOptionId: 'parceria-comercial',
  });
  clearSeedStores(state);
  const points = brandReputationPoints(state);
  assert.ok(points >= 0 && points <= 2, 'pontos de marca dentro do fator variedade');
  const reputation = reputationReport(state, computeEconomy(state));
  assert.ok(reputation.score <= 100);
  const variety = reputation.factors.find((f) => f.id === 'variedade')
    ?? reputation.factors[0];
  assert.ok(variety.points <= variety.max, 'fator não passa do próprio teto');
});

test('catálogo avançado: busca por nome/marca, filtro porte/categoria, ordenação', () => {
  const state = richState();
  const entries = catalogWithStatus(state).map((entry) => ({
    ...entry,
    attraction: ['cinema-complexo'].includes(entry.def.id) ? {} : null,
    estimate: estimateCandidate(state, entry.def.id),
  }));
  const byBrand = filterCatalogEntries(entries, { search: 'vale verde' });
  assert.deepEqual(byBrand.map((e) => e.def.id), ['supermercado']);
  const byKind = filterCatalogEntries(entries, { search: 'pizzaria' });
  assert.ok(byKind.some((e) => e.def.id === 'pizzaria'));
  const noAccent = filterCatalogEntries(entries, { search: 'clinica serena' });
  assert.deepEqual(noAccent.map((e) => e.def.id), ['clinica-estetica']);
  const anchors = filterCatalogEntries(entries, { size: 'ancora' });
  assert.equal(anchors.length, 5);
  assert.ok(anchors.every((e) => e.brand.size === 'ancora'));
  const saude = filterCatalogEntries(entries, { category: 'saude' });
  assert.deepEqual(saude.map((e) => e.def.id).sort(),
    ['clinica-estetica', 'farmacia']);
  const byPotential = filterCatalogEntries(entries, { sort: 'potencial' });
  for (let i = 1; i < byPotential.length; i += 1) {
    assert.ok(byPotential[i - 1].brand.potential >= byPotential[i].brand.potential);
  }
  const byPrice = filterCatalogEntries(entries, { sort: 'preco' });
  assert.ok(byPrice[0].def.cost <= byPrice[byPrice.length - 1].def.cost);
  const byPrestige = filterCatalogEntries(entries, { sort: 'prestigio' });
  assert.equal(byPrestige[0].def.id, 'cinema-complexo');
  assert.equal(filterCatalogEntries(entries, { search: 'xyzzy' }).length, 0);
});

test('save v18: migração sem perda, sem contrato retroativo, saneamento', () => {
  assert.equal(SAVE_VERSION, 21);
  const veteran = {
    version: 17,
    stats: { money: 123456, mallLevel: 6, reputation: 55 },
    stores: [
      { id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 4, builtAt: 1 },
      {
        id: 'eletronicos-lote-noroeste-1', typeId: 'eletronicos',
        lotId: 'lote-noroeste-1', level: 3, builtAt: 2,
      },
      // Grande já construída na praça inicial: não é removida nem punida.
      { id: 'cinema-lote-2', typeId: 'cinema', lotId: 'lote-2', level: 2, builtAt: 3 },
    ],
    expansionsUnlocked: ['expansao-oeste', 'expansao-noroeste'],
    createdAt: 1,
    updatedAt: NOW,
  };
  const migrated = sanitizeState(veteran, NOW);
  assert.equal(migrated.version, 21);
  assert.equal(migrated.stats.money, 123456);
  assert.equal(migrated.stores.length, 3);
  for (const store of migrated.stores) {
    assert.equal(store.contract ?? null, null, 'sem contrato retroativo obrigatório');
    assert.ok(brandOf(store.typeId).name, 'marca derivada do catálogo');
  }
  assert.ok(migrated.commercial.unlockedBrands.includes('eletronicos'));
  // Contrato válido sobrevive; adulterado é saneado.
  const withContract = sanitizeState({
    version: 18,
    stats: { money: 50000, mallLevel: 5, reputation: 50 },
    stores: [{
      id: 'eletronicos-lote-noroeste-1', typeId: 'eletronicos',
      lotId: 'lote-noroeste-1', level: 2, builtAt: 2,
      contract: {
        optionId: 'aluguel-garantido', signedAt: NOW - 60000,
        expiresAt: NOW + 200 * 60000, tierAtSign: 3, mallLevelAtSign: 5,
        reputationAtSign: 50, renewals: 1, installationPaid: 640,
      },
    }, {
      id: 'cafeteria-lote-2', typeId: 'cafeteria', lotId: 'lote-2',
      level: 1, builtAt: 3,
      contract: { optionId: 'hack', signedAt: 'x', expiresAt: 1e15 },
    }],
    commercial: {
      unlockedBrands: ['supermercado', 'inventada', 42],
      stats: { contractsSigned: -5, contractsRenewed: 2, contractFeesPaid: 1e20, anchorsBuilt: 1 },
    },
    expansionsUnlocked: ['expansao-noroeste'],
    createdAt: 1,
    updatedAt: NOW,
  }, NOW);
  assert.equal(withContract.stores[0].contract.optionId, 'aluguel-garantido');
  assert.equal(withContract.stores[1].contract, null, 'contrato adulterado removido');
  assert.ok(!withContract.commercial.unlockedBrands.includes('inventada'));
  assert.ok(withContract.commercial.stats.contractsSigned >= 0);
  assert.ok(withContract.commercial.stats.contractFeesPaid <= 1e12);
});

test('missões e guia enxergam marcas, âncoras e contratos', () => {
  const state = richState();
  seedStores(state);
  buildStore(state, 'supermercado', 'lote-leste-1', NOW, {
    contractOptionId: 'participacao-vendas',
  });
  clearSeedStores(state);
  assert.equal(metricValue(state, 'anchors'), 1);
  assert.ok(metricValue(state, 'prestigeBrands') >= 1);
  assert.equal(metricValue(state, 'contractsSigned'), 1);
  assert.ok(metricValue(state, 'commercialDevelopment') > 0);
  // Guia aponta a âncora desbloqueada e pagável pela rota comercial.
  const fresh = richState();
  seedStores(fresh);
  const candidate = unlockCandidates(fresh)
    .find((c) => c.id === 'ancora:supermercado' || c.id?.includes('supermercado'));
  assert.ok(candidate, 'candidato de âncora no guia');
  assert.equal(candidate.route, 'comercial');
  assert.equal(candidate.available, true);
  // Marcas desbloqueadas sincronizam sem duplicar.
  syncCommercialUnlocks(fresh, isUnlocked);
  const count = fresh.commercial.unlockedBrands.length;
  syncCommercialUnlocks(fresh, isUnlocked);
  assert.equal(fresh.commercial.unlockedBrands.length, count);
});

test('projeção = real para loja nova, grande, âncora e contrato', () => {
  const state = richState();
  seedStores(state);
  for (const [typeId, lotId, options] of [
    ['pizzaria', 'lote-2', {}],
    ['esportivos', 'lote-leste-1', {}],
    ['supermercado', 'lote-leste-2', { contractOptionId: 'parceria-comercial' }],
  ]) {
    const estimate = estimateCandidate(state, typeId, lotId, undefined, 0, options);
    const moneyBefore = state.stats.money;
    const result = buildStore(state, typeId, lotId, NOW, options);
    assert.equal(result.ok, true, `${typeId}: ${result.message}`);
    const row = computeEconomy(state).stores.find((s) => s.storeId === result.store.id);
    approx(row.netPerMin, estimate.netPerMin, 0.6, `${typeId} projeção`);
    const spent = moneyBefore - state.stats.money;
    approx(spent, storeDefById(typeId).cost + (result.contractFee ?? 0), 0.01,
      `${typeId} custo total`);
  }
});

test('simulação sem regressão de ritmo com o catálogo expandido', () => {
  const result = simulateSession({ maxMinutes: 40, stopAtFloor: false });
  const { milestones, decisions } = result;
  assert.ok(milestones.segundaLoja.minute <= 10);
  assert.ok(milestones.terceiraLoja.minute <= 15);
  assert.ok(milestones.nivel2.minute >= 8 && milestones.nivel2.minute <= 25);
  const expansion = decisions.find((d) => d.kind === 'expansion');
  assert.ok(expansion && expansion.minute >= 20 && expansion.minute <= 35,
    `primeira expansão aos ${expansion?.minute} min`);
  assert.ok(result.longestWait.minutes <= 10);
});

import { initialStores } from '../src/systems/construction.js';
// Fixture pré-Etapa 21: mundo com Café Aurora já construído (save veterano).
// O jogo novo de verdade nasce vazio — isso é testado em career/gameState.
function createInitialState(now) {
  const state = createEmptyInitialState(now);
  state.stores.push(...initialStores());
  const loaded = sanitizeState(JSON.parse(JSON.stringify(state)));
  if (Number.isFinite(now)) {
    loaded.economy.lastAccrualAt = now;
    loaded.economy.lastSeenAt = now;
    if (loaded.offline) loaded.offline.lastAccessAt = now;
  }
  return loaded;
}

