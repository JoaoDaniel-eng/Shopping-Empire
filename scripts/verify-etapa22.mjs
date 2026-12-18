// Verificação headless da Etapa 22 Fase 2 (identidade low-poly replicada):
// mapa cheio de gente variada/famílias, funcionários por cargo, entregadores
// ligados a pedidos pendentes, estacionamento com tipos de veículo, LOD
// distante na visão geral, draw calls/FPS, mobile e zero erros de console.
// Uso: npm run build:single && node scripts/verify-etapa22.mjs
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/state/gameState.js';
import { storeDefById } from '../src/data/catalog.js';
import { baseRoster } from '../src/systems/staff.js';
import { ensureStoreInventory } from '../src/systems/inventory.js';
import { productsForType } from '../src/data/productsConfig.js';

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
  state.reputation = { ...state.reputation, score: 80 };
  state.stats.reputation = 80;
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
      id: `${typeId}-dev`, typeId, lotId, level: 2,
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
  // Pedidos pendentes: entregadores devem aparecer a caminho das lojas.
  const cafeProduct = productsForType(storeDefById('cafeteria'))[0].id;
  const roupasProduct = productsForType(storeDefById('roupas'))[0].id;
  state.inventory.orders = [
    {
      id: 'pedido-1', storeId: 'cafeteria-dev', supplierId: 'distribuidora-praca',
      items: { [cafeProduct]: 40 }, units: 40, cost: 800, orderedAt: now,
      deliverAt: now + 30 * 60000, leadMinutes: 30, status: 'pendente', auto: false,
    },
    {
      id: 'pedido-2', storeId: 'roupas-dev', supplierId: 'distribuidora-praca',
      items: { [roupasProduct]: 30 }, units: 30, cost: 900, orderedAt: now,
      deliverAt: now + 30 * 60000, leadMinutes: 30, status: 'pendente', auto: true,
    },
  ];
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
  await page.waitForTimeout(3000);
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

// ── Desktop: gente variada, funcionários, entregadores, veículos ──────────
{
  const { context, page, errors } = await openGame({ width: 1280, height: 860 });
  const version = await page.evaluate(() => window.__SHOPPING_EMPIRE__.version);
  check('versão 0.22.0', version.startsWith('0.22.0'), version);

  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 6, 44));
  await page.waitForTimeout(2500);
  await shot(page, 'etapa22-fase2-mapa-cheio.png');

  const lowpoly = await page.evaluate(() => window.__SHOPPING_EMPIRE__.lowpolyState());
  const kinds = Object.keys(lowpoly.visitors.walkerKinds);
  check('visitantes variados no mapa', kinds.length >= 4, kinds.join(', '));
  check('famílias passeando', lowpoly.visitors.families >= 1,
    `${lowpoly.visitors.families} famílias`);
  check('funcionários low-poly nas lojas', lowpoly.staffCount >= 20,
    `${lowpoly.staffCount} funcionários`);
  check('entregadores a caminho (pedidos pendentes)',
    lowpoly.visitors.delivery.active >= 1,
    JSON.stringify(lowpoly.visitors.delivery));
  check('tráfego com táxi/ônibus/entrega',
    ['taxi', 'onibus', 'entrega'].every((t) => lowpoly.parking.vehicles.ambientTypes.includes(t)),
    lowpoly.parking.vehicles.ambientTypes.join(', '));
  const parkedTypes = Object.keys(lowpoly.parking.vehicles.typeCounts ?? {});
  check('tipos de veículo no estacionamento', parkedTypes.length >= 3,
    parkedTypes.join(', '));

  // Entregador/família de perto: entrada da praça.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(-6, 18, 30));
  await page.waitForTimeout(2200);
  await shot(page, 'etapa22-fase2-entrada-gente.png');

  // Estacionamento com os tipos de veículo.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 32, 52));
  await page.waitForTimeout(2500);
  await shot(page, 'etapa22-fase2-estacionamento.png');

  // Draw calls na entrada (perto, articulado) e FPS headless.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 15, 58));
  await page.waitForTimeout(2000);
  const entrance = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  console.log(`PERF entrada: ${entrance.drawCalls} draw calls, ${entrance.meshes} malhas visíveis`);
  check('draw calls da entrada sem explosão', entrance.drawCalls < 3400,
    `${entrance.drawCalls} draw calls`);
  const fps = await page.evaluate(() => window.__SHOPPING_EMPIRE__.qualityState().fps);
  console.log(`PERF FPS headless (swiftshader): ${fps}`);
  check('FPS headless registrado', fps > 0, `${fps} fps`);

  // Visão geral: LOD distante fundido entra.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
  await page.waitForFunction(
    () => window.__SHOPPING_EMPIRE__.sceneProfile().cameraDistance > 80,
    null, { timeout: 90000 },
  ).catch(() => {});
  await page.waitForTimeout(1800);
  const overview = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  const overviewLod = await page.evaluate(() => window.__SHOPPING_EMPIRE__.lowpolyState());
  console.log(`PERF visão geral: ${overview.drawCalls} draw calls`);
  check('LOD distante ativo na visão geral', overviewLod.visitors.farLod === true);
  check('draw calls da visão geral sem explosão', overview.drawCalls < 2600,
    `${overview.drawCalls} draw calls`);
  await shot(page, 'etapa22-fase2-visao-geral.png');
  check('zero erros de console (desktop)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Mobile ──────────────────────────────────────────────────────────────────
{
  const { context, page, errors } = await openGame(
    { width: 390, height: 844 }, { touch: true },
  );
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 10, 46));
  await page.waitForTimeout(2500);
  await shot(page, 'etapa22-fase2-mobile.png');
  const lowpoly = await page.evaluate(() => window.__SHOPPING_EMPIRE__.lowpolyState());
  check('mobile com gente variada', lowpoly.visitors.visibleWalkers >= 3,
    `${lowpoly.visitors.visibleWalkers} visitantes visíveis`);
  check('zero erros de console (mobile)', errors.length === 0, errors.join(' | '));
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} falha(s): ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 22 Fase 2 verificada.');
