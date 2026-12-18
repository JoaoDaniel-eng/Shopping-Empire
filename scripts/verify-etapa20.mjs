// Verificação headless da Etapa 20 (produtos, estoque e abastecimento)
// sobre o arquivo único e o servidor local: painel de estoque (abas,
// filtros, pedido manual, preço, reposição automática, promoção),
// fornecedores, pedidos, prateleira cheia × vazia no 3D, draw calls,
// mobile, persistência, servidor local e zero erros de console.
// Uso: npm run build:single && npm run build && node scripts/verify-etapa20.mjs

import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/state/gameState.js';
import { buildStore } from '../src/systems/construction.js';
import { accrueEconomy } from '../src/systems/economy.js';
import { storeDefById } from '../src/data/catalog.js';
import { baseRoster } from '../src/systems/staff.js';
import { ensureStoreInventory } from '../src/systems/inventory.js';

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

const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.split('=')[1].split(',') : process.argv.slice(2).filter((a) => !a.startsWith('-'));
const runSection = (name) => only.length === 0 || only.includes(name);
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
  state.inventory = { stores: {}, orders: [], nextOrderSeq: 1 };
  for (const store of state.stores) ensureStoreInventory(state, store, now);
  return JSON.parse(JSON.stringify(state));
}

/** Save com café abastecido, roupas esgotada (auto desligada) e sorveteria. */
function inventorySave() {
  const now = Date.now();
  const start = now - 20 * 60000;
  const state = createInitialState(start);
  state.settings.quality = 'alta';
  state.stats.money = 200000;
  buildStore(state, 'roupas', 'lote-2', start + 60000);
  buildStore(state, 'sorveteria', 'lote-3', start + 120000);
  buildStore(state, 'cosmeticos', 'lote-4', start + 180000);
  state.economy.lastAccrualAt = start + 180000;
  accrueEconomy(state, now - 60000);
  const roupas = state.stores.find((s) => s.typeId === 'roupas');
  const entry = state.inventory.stores[roupas.id];
  for (const row of Object.values(entry.products)) row.qty = 0;
  entry.auto.enabled = false;
  state.inventory.orders = state.inventory.orders.filter((o) => o.storeId !== roupas.id);
  if (state.guidance?.tutorial) state.guidance.tutorial.status = 'concluido';
  state.offline.lastAccessAt = now;
  state.economy.lastSeenAt = now;
  state.economy.lastAccrualAt = now;
  state.updatedAt = now;
  return JSON.parse(JSON.stringify(state));
}

const browser = await chromium.launch({
  executablePath: findChromium(),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});

async function openGame(viewport, { touch = false, seedSave = null, url = null } = {}) {
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  if (seedSave) {
    await context.addInitScript((save) => {
      if (!window.localStorage.getItem('shopping-empire-save')) {
        window.localStorage.setItem('shopping-empire-save', JSON.stringify(save));
      }
    }, seedSave);
  }
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto(url ?? `file://${gameFile}`);
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(2200);
  return { context, page, errors };
}
const snap = (page) => page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
const shot = async (page, name) => {
  try {
    await page.screenshot({ path: join(root, 'screenshots', name), animations: 'disabled', timeout: 90000 });
  } catch {
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(root, 'screenshots', name), animations: 'disabled', timeout: 90000 });
  }
};

// ── 1) Cena: prateleira cheia × vazia + draw calls ────────────────────────
if (runSection('cena')) {
  const { context, page, errors } = await openGame(
    { width: 1280, height: 860 }, { seedSave: inventorySave() },
  );
  let snapshot = await snap(page);
  check('expositores de estoque na cena', snapshot.inventory.scene.displays >= 4,
    `${snapshot.inventory.scene.displays} expositores`);
  check('loja esgotada detectada', snapshot.inventory.totals.outCount >= 3,
    `${snapshot.inventory.totals.outCount} esgotados`);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(-17, -6, 34));
  await page.waitForTimeout(1800);
  await shot(page, 'etapa20-prateleira-cheia.png');
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(17, -6, 34));
  await page.waitForTimeout(1800);
  await shot(page, 'etapa20-prateleira-vazia.png');
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 15, 58));
  await page.waitForTimeout(2000);
  const entrance = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  console.log(`PERF entrada: ${entrance.drawCalls} draw calls`);
  check('draw calls da entrada sem explosão', entrance.drawCalls < 3400,
    `${entrance.drawCalls} draw calls`);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
  await page.waitForFunction(
    () => window.__SHOPPING_EMPIRE__.sceneProfile().cameraDistance > 80,
    null, { timeout: 90000 },
  ).catch(() => {});
  await page.waitForTimeout(1200);
  const overview = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  console.log(`PERF visão geral: ${overview.drawCalls} draw calls`);
  check('draw calls da visão geral (LOD sem expositores)', overview.drawCalls < 2600,
    `${overview.drawCalls} draw calls`);
  check('zero erros de console (cena)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── 2) Painel de estoque desktop ──────────────────────────────────────────
if (runSection('painel')) {
  const { context, page, errors } = await openGame(
    { width: 1280, height: 860 }, { seedSave: inventorySave() },
  );
  await page.click('[data-action="estoque"]');
  await page.waitForSelector('[data-inv-tab="fornecedores"]');
  const panelText = await page.textContent('[data-panel-body]');
  check('painel abre com visão geral e esgotados',
    /Produtos e estoque/.test(panelText) && /esgotado/.test(panelText));
  await shot(page, 'etapa20-painel-estoque.png');

  // Lojas e produtos: expandir café, pedir manual, ajustar preço, promo.
  await page.click('[data-inv-tab="lojas"]');
  await page.waitForSelector('[data-inv-store-toggle]');
  await page.evaluate(() => {
    document.querySelector('[data-inv-store-toggle="cafe-aurora"]')?.click();
  });
  await page.waitForSelector('[data-inv-order]');
  const before = await snap(page);
  await page.evaluate(() => {
    document.querySelector('[data-inv-order]')?.click();
  });
  await page.waitForTimeout(700);
  let snapshot = await snap(page);
  check('pedido manual criado pela interface',
    snapshot.inventory.orders.length > before.inventory.orders.length
      && snapshot.inventory.stats.supplyCost > before.inventory.stats.supplyCost,
    `${snapshot.inventory.orders.length} pedidos`);
  await page.evaluate(() => {
    document.querySelector('[data-inv-price-up]')?.click();
  });
  await page.waitForTimeout(500);
  snapshot = await snap(page);
  const cafe = snapshot.inventory.stores.find((s) => s.storeId === 'cafe-aurora');
  check('preço ajustado pela interface',
    cafe.products.some((p) => p.price > p.defaultPrice));
  await shot(page, 'etapa20-loja-produtos.png');

  // Fornecedores + pedidos.
  await page.click('[data-inv-tab="fornecedores"]');
  await page.waitForSelector('[data-inv-supplier]');
  const suppliersText = await page.textContent('[data-panel-body]');
  check('fornecedores com preço/prazo/confiabilidade',
    /Distribuidora da Praça/.test(suppliersText) && /confiabilidade/.test(suppliersText));
  await shot(page, 'etapa20-fornecedores.png');
  await page.click('[data-inv-tab="pedidos"]');
  await page.waitForTimeout(500);
  const ordersText = await page.textContent('[data-panel-body]');
  check('aba de pedidos mostra o pedido a caminho', /chega em/.test(ordersText));
  await shot(page, 'etapa20-pedidos.png');

  // Painel continua clicável durante ticks (números no lugar).
  await page.click('[data-inv-tab="lojas"]');
  await page.waitForTimeout(2600);
  const stillOpen = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.snapshot().inventory.panelOpen,
  );
  check('painel aberto e vivo durante os ticks', stillOpen === true);

  // Persistência: recarregar mantém pedidos/estoque/preço.
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(2000);
  snapshot = await snap(page);
  check('persistência após recarregar (pedidos e estoque)',
    snapshot.inventory.orders.length >= 1 && snapshot.inventory.totals.products >= 12,
    `${snapshot.inventory.orders.length} pedidos, ${snapshot.inventory.totals.products} produtos`);
  check('zero erros de console (painel)', errors.length === 0, errors.join(' | '));
  await context.close();
}


// ── 2b) Draw calls com shopping desenvolvido (comparável à Etapa 18) ─────
if (runSection('performance')) {
  const { context, page, errors } = await openGame(
    { width: 1280, height: 800 }, { seedSave: developedSave() },
  );
  await page.waitForTimeout(4500);
  let snapshot = await snap(page);
  console.log(`PERF desenvolvido: ${snapshot.inventory.scene.displays} expositores, ${snapshot.stores.length} lojas`);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 15, 58));
  await page.waitForTimeout(2200);
  let profile = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  console.log(`PERF entrada desenvolvido: ${profile.drawCalls} draw calls`);
  check('draw calls entrada desenvolvido sem explosão', profile.drawCalls < 3400,
    `${profile.drawCalls} draw calls`);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
  await page.waitForFunction(
    () => window.__SHOPPING_EMPIRE__.sceneProfile().cameraDistance > 80,
    null, { timeout: 90000 },
  ).catch(() => {});
  await page.waitForTimeout(1200);
  profile = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  console.log(`PERF visão geral desenvolvido: ${profile.drawCalls} draw calls`);
  check('draw calls visão geral desenvolvido sem explosão', profile.drawCalls < 2600,
    `${profile.drawCalls} draw calls`);
  await page.screenshot({ path: 'screenshots/etapa20-visao-geral.png' });
  check('zero erros de console (performance)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── 3) Mobile ─────────────────────────────────────────────────────────────
if (runSection('mobile')) {
  const { context, page, errors } = await openGame(
    { width: 390, height: 844 }, { touch: true, seedSave: inventorySave() },
  );
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.setQuality('baixa'));
  await page.tap('[data-action="estoque"]');
  await page.waitForSelector('[data-inv-tab="lojas"]');
  await page.tap('[data-inv-tab="lojas"]');
  await page.waitForTimeout(600);
  await shot(page, 'etapa20-mobile.png');
  const overflow = await page.evaluate(() => {
    const panel = document.querySelector('[data-panel]');
    return panel ? panel.scrollWidth - panel.clientWidth : 999;
  });
  check('painel mobile sem transbordo horizontal', overflow <= 2, `overflow ${overflow}px`);
  check('zero erros de console (mobile)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── 4) Servidor local ─────────────────────────────────────────────────────
if (runSection('servidor')) {
  const port = 3220;
  const server = spawn('node', ['server/index.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), DATABASE_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    let health = null;
    for (let i = 0; i < 40 && !health; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/health`);
        if (res.ok) health = await res.json();
      } catch { /* subindo */ }
      if (!health) await new Promise((r) => setTimeout(r, 500));
    }
    check('servidor local responde /health', Boolean(health),
      health ? `versão ${health.version} db ${health.db}` : 'sem resposta');
    if (health) {
      const { context, page, errors } = await openGame(
        { width: 1024, height: 768 },
        { seedSave: inventorySave(), url: `http://127.0.0.1:${port}/` },
      );
      await page.click('[data-action="estoque"]');
      await page.waitForSelector('[data-inv-tab="pedidos"]');
      check('painel de estoque abre no servidor local', true);
      check('zero erros de console (servidor)', errors.length === 0, errors.join(' | '));
      await context.close();
    }
  } finally {
    server.kill('SIGTERM');
  }
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} falha(s): ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 20 verificada: tudo OK.');
