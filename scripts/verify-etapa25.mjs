// Verificação headless da Etapa 25 (clientes VIP, personalidades e
// visitantes especiais): Central de Relacionamento pelo botão Clientes,
// abas, benefício/evento/resgate pela interface, especiais reconhecíveis
// no mapa, persistência, mobile, draw calls nas mesmas vistas da Etapa 23
// (entrada ~3.504 / visão geral ~1.539 com mobilidade) e zero console.
// Uso: npm run build:single && node scripts/verify-etapa25.mjs
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/state/gameState.js';
import { storeDefById } from '../src/data/catalog.js';
import { baseRoster } from '../src/systems/staff.js';
import { ensureStoreInventory } from '../src/systems/inventory.js';
import { buyMobility } from '../src/systems/mobility.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const gameFile = join(root, 'shopping-empire.html');
if (!existsSync(gameFile)) {
  console.error('shopping-empire.html não encontrado. Rode antes: npm run build:single');
  process.exit(1);
}
mkdirSync(join(root, 'screenshots'), { recursive: true });

function findChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const cache = join(homedir(), '.cache', 'ms-playwright');
  if (!existsSync(cache)) return undefined;
  for (const dir of readdirSync(cache).sort().reverse()) {
    for (const rel of ['chrome-linux/chrome', 'chrome-linux/headless_shell']) {
      const candidate = join(cache, dir, rel);
      if (existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
};

function developedSave() {
  const state = createInitialState();
  state.settings.quality = 'alta';
  state.stats.money = 3_000_000;
  state.stats.mallLevel = 8;
  state.reputation = { ...state.reputation, score: 82 };
  state.stats.reputation = 82;
  state.expansionsUnlocked = [
    'expansao-oeste', 'expansao-leste', 'expansao-norte',
    'expansao-noroeste', 'expansao-nordeste',
  ];
  const plan = [
    ['cafeteria', 'lote-cafe'], ['roupas', 'lote-2'], ['celulares', 'lote-3'],
    ['cosmeticos', 'lote-4'], ['sorveteria', 'lote-5'],
    ['restaurante', 'lote-oeste-1'], ['calcados', 'lote-oeste-2'],
    ['eletronicos', 'lote-noroeste-1'], ['perfumaria', 'lote-leste-1'],
    ['fliperama', 'lote-nordeste-1'], ['hamburgueria', 'lote-oeste-3'],
    ['acessorios', 'lote-norte-1'], ['petshop', 'lote-nordeste-2'],
    ['cinema', 'lote-norte-2'],
  ];
  state.stores = plan.map(([typeId, lotId]) => {
    const def = storeDefById(typeId);
    return {
      id: `${typeId}-dev`, typeId, lotId, level: 4,
      employees: def.staffBase, staff: baseRoster(def, `${typeId}-dev`),
      specialUpgrades: [], floor: 0, builtAt: null, contract: null,
    };
  });
  if (state.guidance?.tutorial) state.guidance.tutorial.status = 'concluido';
  const now = Date.now();
  state.economy.lastAccrualAt = now;
  state.offline.lastAccessAt = now;
  state.inventory = { stores: {}, orders: [], nextOrderSeq: 3 };
  for (const store of state.stores) ensureStoreInventory(state, store, now);
  // Mesma mobilidade comprada na verificação da Etapa 23 (comparação justa
  // de draw calls nas mesmas vistas).
  for (const action of [
    'stop:ponto-entrada', 'stop:ponto-leste', 'line:circular-praca',
    'add-bus:circular-praca', 'track:taxi', 'track:bicicletario',
    'track:motos', 'track:calcadas',
  ]) buyMobility(state, action, now);
  state.stats.money = 3_000_000;
  // Relacionamento já vivo: fiéis, VIP e influenciadora presentes agora,
  // avaliações reais registradas e uma oportunidade pronta para resgatar.
  const sv = state.specialVisitors;
  const present = [
    ['helena-prado', 'roupas-dev', 320, 14],
    ['bia-trends', 'cosmeticos-dev', 150, 6],
    ['dona-cleusa', 'cafeteria-dev', 540, 22],
    ['marcos-invest', 'celulares-dev', 180, 5],
    ['casal-viajante', 'sorveteria-dev', 90, 3],
    ['familia-rocha', 'fliperama-dev', 260, 11],
  ];
  for (const [id, storeId, points, visits] of present) {
    Object.assign(sv.people[id], {
      visits, loyaltyPoints: points, satisfaction: 84,
      totalSpend: visits * 420, favoriteStoreId: storeId,
      currentStoreId: storeId, presentUntil: now + 45 * 60000,
      lastVisitAt: now - 3600000, nextVisitAt: now + 45 * 60000,
    });
  }
  sv.stats.visits = 61;
  sv.stats.vipVisits = 14;
  sv.stats.influencerVisits = 6;
  sv.stats.attributedSpend = 25620;
  sv.stats.reviewsPosted = 2;
  sv.stats.positiveReviews = 2;
  sv.reviews = [
    {
      personId: 'bia-trends', storeId: 'cosmeticos-dev', score: 81,
      weakest: 'acessibilidade',
      comment: 'Vitrine linda e equipe que entende do produto. Volto!',
      at: now - 1800000,
    },
    {
      personId: 'helena-prado', storeId: 'roupas-dev', score: 86,
      weakest: 'variedade',
      comment: 'Atendimento de outro nível. Experiência premium de verdade.',
      at: now - 3600000,
    },
  ];
  sv.opportunities = [{
    id: 'opp-marcos-invest-verify', personId: 'marcos-invest',
    title: 'Empresário avalia investir',
    description: 'Mostre força comercial: alcance a reputação pedida.',
    metric: 'reputation', target: 60, rewardMoney: 9000, rewardXp: 120,
    claimed: false, createdAt: now - 3600000, expiresAt: now + 6 * 86400000,
  }];
  sv.history = present.map(([id, storeId]) => ({
    personId: id, storeId, spend: 420, at: now - 7200000,
  }));
  return JSON.parse(JSON.stringify(state));
}

const browser = await chromium.launch({
  executablePath: findChromium(),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});

async function openGame(viewport, { touch = false } = {}) {
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  await context.addInitScript((save) => {
    if (!window.localStorage.getItem('shopping-empire-save')) {
      window.localStorage.setItem('shopping-empire-save', JSON.stringify(save));
    }
  }, developedSave());
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto(`file://${gameFile}`);
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  return { context, page, errors };
}
const shot = async (page, name) => {
  try {
    await page.screenshot({ path: join(root, 'screenshots', name), animations: 'disabled', timeout: 90000 });
  } catch {
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(root, 'screenshots', name), animations: 'disabled', timeout: 90000 });
  }
};

// ── Desktop: Central de Relacionamento e ações pela interface ────────────
{
  const { context, page, errors } = await openGame({ width: 1280, height: 860 });
  const version = await page.evaluate(() => window.__SHOPPING_EMPIRE__.version);
  check('versão 0.25.0', version.startsWith('0.25.0'), version);

  const scene = await page.evaluate(() => window.__SHOPPING_EMPIRE__.specialSceneState());
  check('especiais presentes no mapa (pool com teto)',
    scene.visible >= 4 && scene.visible <= 6,
    `${scene.visible} visíveis: ${scene.ids.join(', ')}`);

  await page.click('[data-action="clientes"]');
  await page.waitForTimeout(700);
  const panelText = await page.evaluate(
    () => document.querySelector('.panel')?.textContent ?? '',
  );
  check('Central de Relacionamento abre pelo botão Clientes',
    panelText.includes('Central de Relacionamento')
      && panelText.includes('Helena Prado')
      && panelText.includes('Rostos conhecidos'));
  const report = await page.evaluate(() => window.__SHOPPING_EMPIRE__.specialReport());
  check('relatório: presentes, fidelidade e teto de fluxo',
    report.present.length >= 4 && report.loyalCount >= 3
      && report.flow.bonusPercent <= 6,
    `${report.present.length} presentes · ${report.loyalCount} fiéis · fluxo +${report.flow.bonusPercent}%`);
  await shot(page, 'etapa25-central-relacionamento.png');

  await page.click('[data-special-tab="fidelidade"]');
  await page.waitForTimeout(600);
  const loyaltyText = await page.evaluate(
    () => document.querySelector('.panel')?.textContent ?? '',
  );
  check('aba Fidelidade com níveis e histórico',
    loyaltyText.includes('Cliente VIP') && loyaltyText.includes('Visitas recentes'));

  await page.click('[data-special-tab="avaliacoes"]');
  await page.waitForTimeout(600);
  const reviewsText = await page.evaluate(
    () => document.querySelector('.panel')?.textContent ?? '',
  );
  check('aba Avaliações com condições reais e atalho',
    reviewsText.includes('Condições avaliadas')
      && reviewsText.includes('Bia Trends')
      && reviewsText.includes('Ir resolver'));
  await shot(page, 'etapa25-avaliacoes.png');

  await page.click('[data-special-tab="oportunidades"]');
  await page.waitForTimeout(600);
  const oppText = await page.evaluate(
    () => document.querySelector('.panel')?.textContent ?? '',
  );
  check('aba Oportunidades com eventos especiais',
    oppText.includes('Empresário avalia investir')
      && oppText.includes('Eventos com visitantes especiais'));
  await page.waitForTimeout(2500); // ticks rodando: botão não pode desanexar
  const moneyBeforeClaim = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.state.stats.money,
  );
  await page.click('[data-special-claim="opp-marcos-invest-verify"]', { force: true });
  await page.waitForTimeout(700);
  const claimed = await page.evaluate(() => ({
    money: window.__SHOPPING_EMPIRE__.state.stats.money,
    claimed: window.__SHOPPING_EMPIRE__.state.specialVisitors.stats.opportunitiesClaimed,
  }));
  check('oportunidade resgatada pela interface, uma vez',
    claimed.claimed === 1 && claimed.money > moneyBeforeClaim,
    `+R$ ${Math.round(claimed.money - moneyBeforeClaim)}`);

  await page.click('[data-special-event="encontro-colecionadores"]', { force: true });
  await page.waitForTimeout(700);
  const eventState = await page.evaluate(() => ({
    active: window.__SHOPPING_EMPIRE__.specialReport().activeEvent?.def.id ?? null,
    costs: window.__SHOPPING_EMPIRE__.state.economy.totalRelationshipCosts ?? 0,
  }));
  check('evento especial iniciado pela interface, custo registrado',
    eventState.active === 'encontro-colecionadores' && eventState.costs >= 2200,
    `custos R$ ${Math.round(eventState.costs)}`);
  await shot(page, 'etapa25-oportunidades-eventos.png');

  await page.click('[data-special-tab="relacionamento"]');
  await page.waitForTimeout(600);
  await page.click('[data-special-benefit="clube-fidelidade"]', { force: true });
  await page.waitForTimeout(700);
  const program = await page.evaluate(() => ({
    active: window.__SHOPPING_EMPIRE__.state.specialVisitors.program.active,
    costPerMin: window.__SHOPPING_EMPIRE__.specialReport().program.costPerMin,
  }));
  check('benefício do programa ativado com custo/min real',
    program.active.includes('clube-fidelidade') && program.costPerMin === 1.6,
    JSON.stringify(program));

  // Especiais reconhecíveis no mapa, perto da praça.
  await page.click('[data-action="clientes"]');
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 8, 34));
  await page.waitForTimeout(2500);
  await shot(page, 'etapa25-especiais-no-mapa.png');

  // Draw calls nas mesmas vistas da Etapa 23 (entrada e visão geral).
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 18, 58));
  await page.waitForTimeout(2500);
  const entrance = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  console.log(`PERF entrada: ${entrance.drawCalls} draw calls`);
  check('draw calls da entrada sem piora relevante (Etapa 23: ~3504)',
    entrance.drawCalls < 3650, `${entrance.drawCalls}`);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
  await page.waitForFunction(
    () => window.__SHOPPING_EMPIRE__.sceneProfile().cameraDistance > 80,
    null, { timeout: 90000 },
  ).catch(() => {});
  await page.waitForTimeout(1800);
  const overview = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  console.log(`PERF visão geral: ${overview.drawCalls} draw calls`);
  check('draw calls da visão geral sem piora relevante (Etapa 23: ~1539)',
    overview.drawCalls < 1750, `${overview.drawCalls}`);

  // Persistência: recarregar mantém programa, evento e resgate (save v24).
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(1800);
  const persisted = await page.evaluate(() => ({
    version: window.__SHOPPING_EMPIRE__.state.version,
    program: window.__SHOPPING_EMPIRE__.state.specialVisitors.program.active,
    claimed: window.__SHOPPING_EMPIRE__.state.specialVisitors.stats.opportunitiesClaimed,
    visits: window.__SHOPPING_EMPIRE__.state.specialVisitors.stats.visits,
  }));
  check('persistência após recarregar (save v24)',
    persisted.version === 24
      && persisted.program.includes('clube-fidelidade')
      && persisted.claimed === 1 && persisted.visits >= 61,
    JSON.stringify(persisted));
  check('zero erros de console (desktop)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Mobile: botão Clientes tocável, painel sem rolagem lateral ───────────
{
  const { context, page, errors } = await openGame(
    { width: 390, height: 844 }, { touch: true },
  );
  await page.tap('[data-action="clientes"]');
  await page.waitForTimeout(800);
  const mobile = await page.evaluate(() => {
    const panel = document.querySelector('.panel');
    return {
      open: Boolean(panel && !panel.hidden),
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      text: panel?.textContent ?? '',
    };
  });
  check('mobile: Central de Relacionamento abre no toque',
    mobile.open && mobile.text.includes('Central de Relacionamento'));
  check('mobile: sem rolagem lateral',
    mobile.scrollWidth <= mobile.innerWidth + 1,
    `${mobile.scrollWidth} <= ${mobile.innerWidth}`);
  await page.tap('[data-special-tab="avaliacoes"]');
  await page.waitForTimeout(600);
  await shot(page, 'etapa25-mobile.png');
  check('zero erros de console (mobile)', errors.length === 0, errors.join(' | '));
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} falha(s): ${failures.join(', ')}`);
  process.exit(1);
}
console.log('\nEtapa 25 verificada: Central de Relacionamento, benefício, evento, resgate, persistência, mobile e draw calls OK.');
