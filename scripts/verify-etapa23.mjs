// Verificação headless da Etapa 23 (mobilidade urbana): painel aberto pelo
// botão Transporte, ponto/linha/táxi/bicicletário comprados pela interface,
// ônibus parando e trocando passageiros, gente aguardando, táxi/bike/moto
// circulando, repartição modal, draw calls, mobile e zero erros de console.
// Uso: npm run build:single && node scripts/verify-etapa23.mjs
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/state/gameState.js';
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
  await page.waitForTimeout(2000);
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
const buy = async (page, actionId) => {
  await page.click(`[data-mobility-buy="${actionId}"]`, { force: true });
  await page.waitForTimeout(400);
};

// ── Desktop: comprar pela interface e ver o entorno vivo ─────────────────
{
  const { context, page, errors } = await openGame({ width: 1280, height: 860 });
  const version = await page.evaluate(() => window.__SHOPPING_EMPIRE__.version);
  check('versão 0.23.0', version.startsWith('0.23.0'), version);

  await page.click('[data-action="mobilidade"]');
  await page.waitForTimeout(1200);
  const panelText = await page.evaluate(
    () => document.querySelector('.panel')?.innerText ?? '',
  );
  check('painel de mobilidade abre pelo botão Transporte',
    panelText.includes('Mobilidade urbana')
    && panelText.includes('Visitantes por meio de transporte'));
  await buy(page, 'stop:ponto-entrada');
  await buy(page, 'stop:ponto-leste');
  await buy(page, 'line:circular-praca');
  await buy(page, 'add-bus:circular-praca');
  await buy(page, 'track:taxi');
  await buy(page, 'track:bicicletario');
  await buy(page, 'track:motos');
  await buy(page, 'track:calcadas');
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.advanceEconomy(10 * 60000));
  await page.waitForTimeout(800);
  const report = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.mobilityReport(),
  );
  const m = report.mobility;
  check('repartição modal soma o fluxo',
    Math.abs(m.modes.reduce((s, x) => s + x.perMin, 0)
      - m.estimatedTotalPerMin) < 0.1,
    m.modes.map((x) => `${x.label} ${x.sharePercent}%`).join(' · '));
  check('ônibus transporta passageiros', m.modePerMin.onibus > 0.5
    && m.stats.busPassengers > 0,
    `${m.modePerMin.onibus}/min, total ${Math.round(m.stats.busPassengers)}`);
  check('acesso atrai clientes (bônus visível)', m.accessBonus > 0,
    `+${m.accessBonusPercent}%`);
  console.log(`MOBILIDADE receita ${m.revenuePerMin}/min custo ${m.costPerMin}/min `
    + `líquido ${m.netPerMin}/min · trânsito ${m.congestion.status} `
    + `${m.congestion.loadPercent}% · eficiência ${m.efficiency}/100`);
  await page.evaluate(() => { document.querySelector('.panel').scrollTop = 0; });
  await page.waitForTimeout(400);
  await shot(page, 'etapa23-painel-mobilidade.png');

  // Fecha o painel e olha o ponto com gente aguardando + ônibus.
  await page.click('[data-action="mobilidade"]');
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(-6, 31, 40));
  await page.waitForFunction(
    () => window.__SHOPPING_EMPIRE__.mobilitySceneState().busStopsServed > 0,
    null, { timeout: 60000 },
  ).catch(() => {});
  await page.waitForTimeout(2500);
  const scene = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.mobilitySceneState(),
  );
  check('ônibus circulando e parando nos pontos',
    scene.busesCirculating >= 1 && scene.busStopsServed > 0,
    JSON.stringify(scene));
  check('embarque/desembarque de passageiros', scene.passengersExchanged > 0,
    `${scene.passengersExchanged} trocas`);
  check('gente aguardando nos pontos', scene.waitingVisible > 0,
    `${scene.waitingVisible} aguardando`);
  check('táxi/bike/moto ativos no entorno',
    scene.taxisActive >= 1 && scene.bikesVisible >= 1 && scene.motosVisible >= 1,
    JSON.stringify({
      taxis: scene.taxisActive, bikes: scene.bikesVisible, motos: scene.motosVisible,
    }));
  await shot(page, 'etapa23-ponto-onibus.png');

  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(2, 30, 46));
  await page.waitForTimeout(3000);
  await shot(page, 'etapa23-onibus-embarcando.png');
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 18, 58));
  await page.waitForTimeout(2500);
  await shot(page, 'etapa23-entorno-vivo.png');
  const entrance = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.sceneProfile(),
  );
  console.log(`PERF entrada: ${entrance.drawCalls} draw calls`);
  check('draw calls da entrada sem explosão', entrance.drawCalls < 3600,
    `${entrance.drawCalls} (Etapa 22: ~2557)`);

  await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
  await page.waitForFunction(
    () => window.__SHOPPING_EMPIRE__.sceneProfile().cameraDistance > 80,
    null, { timeout: 90000 },
  ).catch(() => {});
  await page.waitForTimeout(1800);
  const overview = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.sceneProfile(),
  );
  console.log(`PERF visão geral: ${overview.drawCalls} draw calls`);
  check('draw calls da visão geral sem explosão', overview.drawCalls < 2800,
    `${overview.drawCalls} (Etapa 22: ~1340)`);

  // Persistência: recarrega e a mobilidade continua lá.
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  const persisted = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.mobilityReport().mobility,
  );
  check('mobilidade persiste após recarregar',
    persisted.stopsBuilt === 2 && persisted.activeLines === 1
    && persisted.busesCirculating === 2);
  check('zero erros de console (desktop)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Mobile: painel clicável sem estourar a tela ──────────────────────────
{
  const { context, page, errors } = await openGame(
    { width: 390, height: 844 }, { touch: true },
  );
  await page.tap('[data-action="mobilidade"]');
  await page.waitForTimeout(1200);
  await buy(page, 'stop:ponto-entrada');
  await buy(page, 'stop:ponto-leste');
  await buy(page, 'line:circular-praca');
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  check('painel mobile sem rolagem lateral', fits);
  await shot(page, 'etapa23-mobile.png');
  await page.tap('[data-action="mobilidade"]');
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(-6, 31, 44));
  await page.waitForTimeout(3000);
  const scene = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.mobilitySceneState(),
  );
  check('mobile com ônibus e aguardando', scene.busesCirculating >= 1,
    JSON.stringify(scene));
  check('zero erros de console (mobile)', errors.length === 0, errors.join(' | '));
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} falha(s): ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 23 verificada.');
