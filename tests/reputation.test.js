// Testes do Prompt 09: reputação 0–100 por fatores reais, suavização
// anti-oscilação, categorias com decoração, satisfação dos visitantes,
// avaliação por loja, popularidade no fluxo, eventos discretos, conquistas
// e migração v7 → v14 sem regressão.

import assert from 'node:assert/strict';
import test from 'node:test';

import { LOTS, STORE_CATALOG, storeDefById } from '../src/data/catalog.js';
import { MANAGER_CANDIDATES } from '../src/data/staffConfig.js';
import { specialsForCategory } from '../src/data/upgradesConfig.js';
import {
  REPUTATION_CATEGORIES, REPUTATION_CONFIG,
} from '../src/data/reputationConfig.js';
import { createInitialState as createEmptyInitialState, sanitizeState } from '../src/state/gameState.js';
import {
  computeEconomy, estimateCandidate, footTrafficPerMin,
} from '../src/systems/economy.js';
import {
  claimMissionReward, ensureDailyMissions, metricValue, missionReport,
} from '../src/systems/missions.js';
import { effectiveMallLevel, mallXpBreakdown } from '../src/systems/progression.js';
import {
  categoryForScore, popularityFor, reputationReport, reputationTarget,
  starsForScore, storeRating, storeRatings, syncReputation,
  visitorSatisfaction,
} from '../src/systems/reputation.js';
import { baseRoster } from '../src/systems/staff.js';
import {
  administrationReport, hireDepartmentStaff, syncAdministrationUnlocks,
} from '../src/systems/administration.js';

const ALL_SECTORS = [
  'expansao-oeste', 'expansao-leste', 'expansao-norte',
  'expansao-noroeste', 'expansao-nordeste',
];

function fullRoster(def, storeId, level = 3, managerIndex = null) {
  const roles = ['atendente', 'atendente', 'vendedor', 'vendedor', 'caixa', 'caixa', 'supervisor'];
  const staff = roles.map((role, i) => ({
    id: `${storeId}-f${i}`, name: `F${i}`, role, level,
  }));
  // Só há 4 gerentes nomeados no jogo: as demais lojas ficam sem gerente
  // (equipe completa/automatizada só nas lojas com gerente).
  if (managerIndex !== null && MANAGER_CANDIDATES[managerIndex]) {
    const manager = MANAGER_CANDIDATES[managerIndex];
    staff.push({
      id: `${storeId}-gerente`, name: manager.name, role: 'gerente',
      level, managerId: manager.id,
    });
  }
  return staff;
}

/** Cenário real montado com o catálogo/lotes verdadeiros do jogo. */
function scenario({
  storeCount = 1, level = 1, expansions = [], fullStaff = false,
  specials = 0, mallLevel = 1, score = null,
} = {}) {
  const state = createInitialState(1000000);
  state.expansionsUnlocked = [...expansions];
  state.stats.mallLevel = mallLevel;
  const used = new Set();
  state.stores = STORE_CATALOG.slice(0, storeCount).map((def, index) => {
    const lot = def.id === 'cafeteria'
      ? LOTS.find((l) => l.id === 'lote-cafe')
      : LOTS.find((l) => !used.has(l.id));
    used.add(lot.id);
    const id = def.id === 'cafeteria' ? 'cafe-aurora' : def.id;
    return {
      id, typeId: def.id, lotId: lot.id, level, employees: 0,
      staff: fullStaff ? fullRoster(def, id, 3, index < 4 ? index : null) : baseRoster(def, id),
      specialUpgrades: specialsForCategory(def.category)
        .slice(0, specials).map((s) => s.id),
      floor: 0, builtAt: null,
    };
  });
  for (const store of state.stores) store.employees = store.staff.length;
  if (score !== null) {
    state.reputation.score = score;
    state.stats.reputation = score;
  } else if (mallLevel >= 3) {
    // Cenário desenvolvido pressupõe reputação e departamentos compatíveis
    // com o tamanho (Etapa 15), não a estrutura inicial de uma loja só.
    const derivedScore = mallLevel >= 8 ? 82 : mallLevel >= 5 ? 62 : 45;
    state.reputation.score = derivedScore;
    state.stats.reputation = derivedScore;
  }
  syncAdministrationUnlocks(state, 1000000);
  if (mallLevel >= 3) {
    // Shopping desenvolvido bem administrado: equipes proporcionais à
    // demanda, não só a pessoa inicial de cada departamento básico.
    state.stats.money = 10000000;
    for (const dept of administrationReport(state).departments) {
      let guard = 0;
      while (dept.activated && guard < 30) {
        const current = administrationReport(state).byId[dept.id];
        if (current.efficiency >= 72 || current.headcount >= current.vacancy) break;
        const role = current.staff[guard % 2 === 0 ? 0 : 1];
        if (!hireDepartmentStaff(state, dept.id, role.id, 1000000).ok) break;
        guard += 1;
      }
    }
  }
  return state;
}

const targetOf = (state) => reputationTarget(state, computeEconomy(state));

test('cenários de referência: início Local, praça Popular, complexo Referência', () => {
  const inicio = scenario();
  const praca = scenario({ storeCount: 5, mallLevel: 2 });
  const meio = scenario({
    storeCount: 10, level: 3, expansions: ALL_SECTORS.slice(0, 2), mallLevel: 4,
  });
  const complexo = scenario({
    storeCount: 15, level: 7, expansions: ALL_SECTORS,
    fullStaff: true, specials: 2, mallLevel: 8,
  });
  // Complexo desenvolvido também investiu em infraestrutura (Etapa 12):
  // sem isso o estacionamento lotado segura a reputação em Prestigiado.
  complexo.parking.tracks = {
    vagas: 4, pavimentacao: 2, iluminacao: 2, fluxo: 2, cobranca: 2,
  };

  const targets = [inicio, praca, meio, complexo].map((s) => targetOf(s).target);
  assert.ok(targets[0] >= 15 && targets[0] <= 30, `início ${targets[0]}`);
  assert.equal(categoryForScore(targets[0]).id, 'local');
  assert.ok(targets[1] >= 35 && targets[1] <= 48, `praça cheia ${targets[1]}`);
  assert.equal(categoryForScore(targets[1]).id, 'popular');
  assert.ok(targets[2] > targets[1] && targets[2] < 65, `meio ${targets[2]}`);
  assert.ok(targets[3] >= 85 && targets[3] < 100, `complexo ${targets[3]}`);
  assert.ok(targets[3] > targets[2], 'crescimento gradual entre estágios');

  // Satisfação dos visitantes acompanha o desenvolvimento.
  const satisfactions = [inicio, praca, meio, complexo]
    .map((s) => visitorSatisfaction(s, computeEconomy(s)).score);
  assert.ok(satisfactions[0] >= 40 && satisfactions[0] <= 60, `início ${satisfactions[0]}`);
  assert.ok(satisfactions[3] >= 88, `complexo ${satisfactions[3]}`);
  assert.ok(satisfactions[1] > satisfactions[0] && satisfactions[2] > satisfactions[1]);
});

test('fatores somam o alvo, tetos somam 100 e nenhum domina sozinho', () => {
  const state = scenario({
    storeCount: 10, level: 4, expansions: ALL_SECTORS.slice(0, 3),
    fullStaff: true, specials: 1, mallLevel: 5,
  });
  const { target, factors } = targetOf(state);
  const sum = factors.reduce((acc, f) => acc + f.points, 0);
  assert.ok(Math.abs(sum - target) < 0.15, `${sum} ≈ ${target}`);
  assert.equal(factors.reduce((acc, f) => acc + f.max, 0), 100);
  for (const factor of factors) {
    assert.ok(factor.points >= 0 && factor.points <= factor.max, factor.id);
    assert.ok(factor.max <= 18, `${factor.id} não domina`);
    assert.ok(factor.label && factor.detail, factor.id);
  }
});

test('monotonicidade: lojas, nível, equipe, setor e fila mexem no alvo', () => {
  const base = scenario({ storeCount: 5, mallLevel: 2 });
  const baseTarget = targetOf(base).target;

  const moreStores = scenario({
    storeCount: 8, expansions: ALL_SECTORS.slice(0, 2), mallLevel: 3,
  });
  assert.ok(targetOf(moreStores).target > baseTarget, 'mais lojas/variedade sobe');

  const leveled = scenario({ storeCount: 5, level: 5, mallLevel: 2 });
  assert.ok(targetOf(leveled).target > baseTarget, 'nível das lojas sobe');

  const staffed = scenario({ storeCount: 5, mallLevel: 2, fullStaff: true });
  assert.ok(targetOf(staffed).target > baseTarget, 'equipe completa sobe');

  // Fila: demitir quase todo mundo derruba capacidade e satisfação.
  const queued = scenario({ storeCount: 5, mallLevel: 2 });
  for (const store of queued.stores) {
    store.staff = store.staff.slice(0, 1);
    store.employees = 1;
  }
  assert.ok(targetOf(queued).target < baseTarget, 'fila derruba o alvo');
  assert.ok(
    visitorSatisfaction(queued, computeEconomy(queued)).score
      < visitorSatisfaction(base, computeEconomy(base)).score,
    'fila derruba a satisfação dos visitantes',
  );
});

test('categorias: limiares claros das seis faixas do Joao', () => {
  const expected = [
    [0, 'desconhecido'], [14.9, 'desconhecido'], [15, 'local'],
    [34.9, 'local'], [35, 'popular'], [54.9, 'popular'],
    [55, 'reconhecido'], [71.9, 'reconhecido'], [72, 'prestigiado'],
    [87.9, 'prestigiado'], [88, 'referencia'], [100, 'referencia'],
  ];
  for (const [score, id] of expected) {
    assert.equal(categoryForScore(score).id, id, `pontuação ${score}`);
  }
  assert.deepEqual(
    REPUTATION_CATEGORIES.map((c) => c.label),
    ['Desconhecido', 'Local', 'Popular', 'Reconhecido', 'Prestigiado', 'Referência comercial'],
  );
  // Cada categoria a partir de Local tem decoração real nomeada.
  for (const category of REPUTATION_CATEGORIES.slice(1)) {
    assert.ok(category.decor?.id && category.decor?.label, category.id);
  }
});

test('suavização: sem salto, subida gradual, queda mais lenta, fechado não move', () => {
  const state = scenario({ storeCount: 5, mallLevel: 2, score: 21 });
  state.reputation.peakCategoryIndex = 1;
  state.reputation.decorations = ['bandeiras-da-praca'];
  const t0 = 2000000;
  state.reputation.lastSyncAt = t0;
  const report = computeEconomy(state);
  const { target } = reputationTarget(state, report);
  assert.ok(target > 35, `alvo da praça cheia ${target}`);

  // Mesmo instante: nada se move (sem oscilação por ação/tick).
  let sync = syncReputation(state, report, t0);
  assert.equal(sync.score, 21);
  // 30 segundos de jogo: sobe um pouco, longe de teleportar ao alvo.
  sync = syncReputation(state, report, t0 + 30000);
  assert.ok(sync.score > 21 && sync.score < 25, `30s → ${sync.score}`);
  // 10 minutos: aproxima do alvo sem passar dele.
  sync = syncReputation(state, report, t0 + 600000);
  assert.ok(sync.score > 33 && sync.score <= target, `10min → ${sync.score}`);

  // Queda é mais lenta que a subida: mesmo tempo, movimento menor.
  const falling = scenario({ score: 60 });
  falling.reputation.lastSyncAt = t0;
  const fallSync = syncReputation(falling, computeEconomy(falling), t0 + 120000);
  const rising = scenario({ storeCount: 5, mallLevel: 2, score: 21 });
  rising.reputation.lastSyncAt = t0;
  const riseSync = syncReputation(rising, computeEconomy(rising), t0 + 120000);
  assert.ok(60 - fallSync.score < riseSync.score - 21,
    `queda ${60 - fallSync.score} < subida ${riseSync.score - 21}`);
  assert.ok(fallSync.score > 50, 'queda não é punitiva');

  // Recarregar (saneamento) zera o relógio: ausência não move a reputação.
  const reloaded = sanitizeState(JSON.parse(JSON.stringify(state)), t0 + 86400000);
  assert.equal(reloaded.reputation.score, state.reputation.score);
  assert.equal(reloaded.reputation.lastSyncAt, t0 + 86400000);
});

test('subir de categoria libera decoração uma vez; cair não retira desbloqueio', () => {
  const state = scenario({ storeCount: 5, mallLevel: 2, score: 34.5 });
  state.reputation.peakCategoryIndex = 1;
  state.reputation.decorations = ['bandeiras-da-praca'];
  state.reputation.lastSyncAt = 3000000;
  const report = computeEconomy(state);

  const sync = syncReputation(state, report, 3000000 + 120000);
  assert.ok(sync.score >= 35, `score ${sync.score}`);
  assert.equal(sync.category.id, 'popular');
  assert.ok(sync.decorations.includes('iluminacao-festiva'));
  assert.equal(sync.events.filter((e) => e.type === 'category').length, 1);
  assert.equal(sync.events[0].decor.id, 'iluminacao-festiva');

  // Sincronizar de novo não repete o aviso nem duplica a decoração.
  const again = syncReputation(state, report, 3000000 + 180000);
  assert.equal(again.events.filter((e) => e.type === 'category').length, 0);
  assert.equal(
    again.decorations.filter((id) => id === 'iluminacao-festiva').length, 1,
  );

  // Shopping esvazia: categoria cai devagar, decoração fica para sempre.
  const emptied = scenario({ score: sync.score });
  emptied.reputation = state.reputation;
  emptied.reputation.lastSyncAt = 4000000;
  const fallen = syncReputation(emptied, computeEconomy(emptied), 4000000 + 1800000);
  assert.ok(fallen.decorations.includes('iluminacao-festiva'));
  assert.equal(fallen.peakCategoryIndex, 2);
});

test('satisfação dos visitantes: componentes reais e legíveis', () => {
  const state = scenario({ storeCount: 5, mallLevel: 2 });
  const { score, components } = visitorSatisfaction(state, computeEconomy(state));
  assert.ok(score >= 0 && score <= 100);
  assert.deepEqual(
    components.map((c) => c.id),
    ['wait', 'quality', 'variety', 'availability', 'organization', 'infrastructure', 'beauty', 'parking', 'architecture', 'entertainment', 'administration', 'operational-quality', 'mobility'],
  );
  const weightSum = components.reduce((acc, c) => acc + c.weight, 0);
  assert.ok(Math.abs(weightSum - 1) < 0.001);
  for (const component of components) {
    assert.ok(component.score >= 0 && component.score <= 100, component.id);
    assert.ok(component.label && component.detail, component.id);
  }
  // Variedade maior → componente de variedade maior.
  const varied = scenario({ storeCount: 12, level: 3, expansions: ALL_SECTORS.slice(0, 3), mallLevel: 5 });
  const variedSat = visitorSatisfaction(varied, computeEconomy(varied));
  assert.ok(
    variedSat.components.find((c) => c.id === 'variety').score
      > components.find((c) => c.id === 'variety').score,
  );
});

test('avaliação por loja: nível, equipe, fila e setor pesam; estrelas derivadas', () => {
  const inicio = scenario();
  const cafe = storeRatings(inicio, computeEconomy(inicio))[0];
  assert.ok(cafe.score >= 40 && cafe.score <= 58, `Café inicial ${cafe.score}`);
  assert.equal(cafe.stars, starsForScore(cafe.score));

  const developed = scenario({
    storeCount: 15, level: 7, expansions: ALL_SECTORS,
    fullStaff: true, specials: 2, mallLevel: 8,
  });
  const ratings = storeRatings(developed, computeEconomy(developed));
  assert.ok(ratings[0].score >= 85, `melhor loja ${ratings[0].score}`);
  assert.ok(ratings.at(-1).score >= 75, `pior loja ${ratings.at(-1).score} (sem gerente)`);
  assert.ok(ratings[0].score >= ratings.at(-1).score, 'ordenada da melhor p/ pior');
  const factorSum = ratings[0].factors.reduce((acc, f) => acc + f.points, 0);
  assert.ok(Math.abs(factorSum - ratings[0].score) < 0.15);

  // Mesma loja, com e sem fila: avaliação responde.
  const econ = computeEconomy(developed).stores[0];
  const instance = developed.stores[0];
  const noQueue = storeRating(econ, instance).score;
  const withQueue = storeRating(
    { ...econ, allocatedCustomersPerMin: econ.customersPerMin * 3 }, instance,
  ).score;
  assert.ok(withQueue < noQueue, 'fila derruba a avaliação');
  const sectorBonus = storeRating(
    { ...econ, sectorBonusActive: true, sectorName: 'Setor Oeste' }, instance,
  ).score;
  assert.ok(sectorBonus > noQueue, 'bônus de setor levanta a avaliação');
});

test('popularidade: início neutro, complexo atrai bem mais, fluxo reflete', () => {
  const inicio = scenario();
  const inicioPop = popularityFor(inicio);
  assert.ok(Math.abs(inicioPop.trafficPercent) < 3,
    `início ${inicioPop.trafficPercent}% (aprox. neutro)`);

  const complexo = scenario({
    storeCount: 15, level: 7, expansions: ALL_SECTORS,
    fullStaff: true, specials: 2, mallLevel: 8, score: 91,
  });
  const complexoPop = popularityFor(complexo);
  assert.ok(complexoPop.score >= 85, `popularidade ${complexoPop.score}`);
  assert.ok(complexoPop.trafficPercent >= 28,
    `fluxo +${complexoPop.trafficPercent}%`);

  // O fluxo da economia usa a popularidade (sem duplicar o ajuste antigo):
  // mesma loja, reputação alta atrai mais visitantes potenciais.
  const famous = scenario({ storeCount: 5, mallLevel: 2, score: 85 });
  const unknown = scenario({ storeCount: 5, mallLevel: 2, score: 10 });
  assert.ok(footTrafficPerMin(famous) > footTrafficPerMin(unknown) * 1.15);
  // Economia inicial não desaba: Café continua lucrando como antes.
  const cafeNet = computeEconomy(inicio).stores[0].netPerMin;
  assert.ok(cafeNet >= 40, `líquido inicial ${cafeNet}/min`);

  // Projeção do menu de construção bate com o resultado real (mesmo fluxo).
  const estimate = estimateCandidate(inicio, 'sorveteria', 'lote-2');
  const built = scenario({ storeCount: 1 });
  built.stores.push({
    id: 'sorveteria', typeId: 'sorveteria', lotId: 'lote-2', level: 1,
    employees: 3, staff: baseRoster(storeDefById('sorveteria'), 'sorveteria'),
    specialUpgrades: [], floor: 0, builtAt: null,
  });
  const actual = computeEconomy(built).stores.find((s) => s.typeId === 'sorveteria');
  assert.ok(Math.abs(estimate.netPerMin - actual.netPerMin) < 0.01,
    `estimativa ${estimate.netPerMin} ≈ real ${actual.netPerMin}`);
});

test('eventos discretos: marcos de satisfação/popularidade/avaliação uma vez só', () => {
  const state = scenario({
    storeCount: 10, level: 4, expansions: ALL_SECTORS.slice(0, 3),
    fullStaff: true, specials: 1, mallLevel: 5, score: 70,
  });
  state.reputation.peakCategoryIndex = 3;
  state.reputation.notified = { satisfaction: [], popularity: [], storeRatings: {} };
  state.reputation.lastSyncAt = 5000000;
  const report = computeEconomy(state);

  const first = syncReputation(state, report, 5000000);
  const types = first.events.map((e) => e.type);
  assert.ok(types.includes('satisfaction'), `eventos ${types}`);
  assert.ok(types.includes('popularity'), `eventos ${types}`);
  assert.ok(types.includes('storeRating'), `eventos ${types}`);

  const second = syncReputation(state, report, 5000000 + 60000);
  assert.equal(second.events.length, 0, 'sem repetir a cada tick');
});

test('relatório do painel: progresso, dicas acionáveis e desbloqueios', () => {
  const state = scenario();
  const report = reputationReport(state, computeEconomy(state));
  assert.equal(report.category.id, 'local');
  assert.equal(report.nextCategory.id, 'popular');
  assert.ok(report.nextCategory.missing > 0);
  assert.ok(report.progressToNext >= 0 && report.progressToNext < 1);
  assert.ok(report.tips.positives.length >= 1);
  assert.ok(report.tips.improvements.some((tip) => /fila|variedade/i.test(tip)),
    `dicas: ${report.tips.improvements}`);
  assert.equal(report.categories.length, 6);
  assert.ok(report.categories[1].reached, 'bandeiras da praça liberadas');
  assert.ok(!report.categories[2].reached);
  assert.ok(report.popularity.footTrafficPerMin > 0);
  assert.equal(report.ratings.length, 1);
});

test('conquistas de reputação prontas e resgatáveis uma vez; métricas reais', () => {
  const state = scenario({
    storeCount: 15, level: 7, expansions: ALL_SECTORS,
    fullStaff: true, specials: 2, mallLevel: 8, score: 76,
  });
  const report = computeEconomy(state);
  assert.equal(metricValue(state, 'reputation', report), 76);
  assert.ok(metricValue(state, 'visitorSatisfaction', report) >= 80);
  assert.ok(metricValue(state, 'bestStoreRating', report) >= 80);

  const missions = missionReport(state, report, new Date(2026, 11, 16, 12));
  const byId = Object.fromEntries(missions.achievements.map((a) => [a.id, a]));
  assert.equal(byId['nome-na-praca'].status, 'ready');
  assert.equal(byId['shopping-reconhecido'].status, 'ready');
  assert.equal(byId['shopping-prestigiado'].status, 'ready');
  assert.equal(byId['referencia-comercial'].status, 'active');
  assert.equal(byId['visitantes-felizes'].status, 'ready');
  assert.equal(byId['loja-querida'].status, 'ready');

  const moneyBefore = state.stats.money;
  const claim = claimMissionReward(
    state, 'achievement', 'shopping-prestigiado', report, new Date(2026, 11, 16, 12),
  );
  assert.equal(claim.ok, true);
  assert.equal(state.stats.money, moneyBefore + 20000);
  assert.equal(
    claimMissionReward(state, 'achievement', 'shopping-prestigiado', report).reason,
    'ja-resgatada',
  );
});

test('diária de satisfação/reputação só entra quando há espaço para subir', () => {
  // Shopping no topo: satisfação alta demais não pede diária impossível.
  const topo = scenario({
    storeCount: 15, level: 10, expansions: ALL_SECTORS,
    fullStaff: true, specials: 3, mallLevel: 10, score: 96,
  });
  topo.parking.tracks = {
    vagas: 5, pavimentacao: 3, iluminacao: 3, fluxo: 3, cobranca: 3,
  };
  topo.reputation.target = 96;
  for (let day = 1; day <= 14; day++) {
    const date = new Date(2026, 11, day, 12);
    topo.missions.daily = null;
    const { daily } = ensureDailyMissions(topo, date, computeEconomy(topo));
    assert.ok(
      !daily.missions.some((m) => m.templateId === 'satisfacao-facil'),
      `dia ${day}: sem diária de satisfação no teto`,
    );
    assert.ok(
      !daily.missions.some((m) => m.templateId === 'reputacao-media'),
      `dia ${day}: sem diária de reputação no teto`,
    );
  }
  // Início de jogo: a diária de satisfação é elegível e mede pela base.
  const inicio = scenario();
  let found = false;
  for (let day = 1; day <= 31 && !found; day++) {
    const date = new Date(2027, 0, day, 12);
    inicio.missions.daily = null;
    const { daily } = ensureDailyMissions(inicio, date, computeEconomy(inicio));
    const entry = daily.missions.find((m) => m.templateId === 'satisfacao-facil');
    if (entry) {
      found = true;
      assert.ok('visitorSatisfaction' in daily.baseline);
      assert.equal(entry.target, 3);
    }
  }
  assert.ok(found, 'diária de satisfação aparece em algum dia do mês');
});

test('migração v7 → v14: deriva do estado, sem regredir nível nem spammar avisos', () => {
  const veteran = scenario({
    storeCount: 10, level: 4, expansions: ALL_SECTORS.slice(0, 3),
    fullStaff: true, specials: 1, mallLevel: 6,
  });
  const v7 = JSON.parse(JSON.stringify(veteran));
  v7.version = 7;
  v7.stats.reputation = 4.8; // escala antiga 0–5
  delete v7.reputation;

  const migrated = sanitizeState(v7, 6000000);
  assert.equal(migrated.version, 24);
  assert.ok(migrated.stats.reputation >= 64,
    `reputação derivada ${migrated.stats.reputation}`);
  assert.ok(migrated.stats.mallLevel >= 6, 'nível guardado não regride');
  assert.ok(migrated.reputation.decorations.includes('fonte-dourada'));
  // Marcos já alcançados nascem avisados: sincronizar não gera enxurrada.
  const sync = syncReputation(migrated, computeEconomy(migrated), 6000000);
  assert.equal(sync.events.length, 0);
  // XP lê a nova pontuação.
  const xp = mallXpBreakdown(migrated);
  assert.ok(xp.parts.reputation > 40, `XP de reputação ${xp.parts.reputation}`);
  assert.ok(effectiveMallLevel(migrated) >= 6);
});

test('saneamento: reputação adulterada é limitada e decorações validadas', () => {
  const raw = JSON.parse(JSON.stringify(scenario()));
  raw.version = 8;
  raw.reputation = {
    score: 9999, target: -50, peakCategoryIndex: 99,
    decorations: ['arco-festivo', 'decoracao-falsa', 'arco-festivo'],
    notified: {
      satisfaction: [70, 12345], popularity: [25, 'x'],
      storeRatings: { 'cafe-aurora': 80, 'loja-falsa': 90, 'cafe-aurora2': 77 },
    },
    lastSyncAt: 1,
  };
  const s = sanitizeState(raw, 7000000);
  assert.equal(s.reputation.score, 100);
  assert.equal(s.stats.reputation, 100);
  assert.equal(s.reputation.peakCategoryIndex, 5);
  assert.ok(s.reputation.decorations.includes('arco-festivo'));
  assert.ok(s.reputation.decorations.includes('monumento-estrela'));
  assert.ok(!s.reputation.decorations.includes('decoracao-falsa'));
  assert.deepEqual(s.reputation.notified.satisfaction, [70]);
  assert.deepEqual(s.reputation.notified.popularity, [25]);
  assert.deepEqual(s.reputation.notified.storeRatings, { 'cafe-aurora': 80 });
  assert.equal(s.reputation.lastSyncAt, 7000000);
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

