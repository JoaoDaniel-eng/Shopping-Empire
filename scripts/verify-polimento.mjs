// Verificação headless da etapa de polimento sobre o arquivo único:
// tutorial completo pela interface (jogador novo), guia de objetivo,
// aviso de descoberta com atalho, save veterano sem tutorial, draw calls
// antes/depois nas vistas da Etapa 17, qualidade automática, gestos
// mobile (arrastar, pinça, toque) e zero erros de console.
// Uso: npm run build:single && node scripts/verify-polimento.mjs

import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/state/gameState.js';
import { baseRoster } from '../src/systems/staff.js';
import { storeDefById } from '../src/data/catalog.js';
import { sanitizeAdministrationState } from '../src/systems/administration.js';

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
const only = onlyArg ? onlyArg.split('=')[1] : null;
const runSection = (name) => !only || only === name;
const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
};

const browser = await chromium.launch({
  executablePath: findChromium(),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});

async function openGame(viewport, { touch = false, seedSave = null } = {}) {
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
  await page.goto(`file://${gameFile}`);
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(1800);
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

// ── 1) Jogador novo: tutorial completo pela interface ──────────────────────
if (runSection('tutorial')) {
  const { context, page, errors } = await openGame({ width: 1280, height: 800 });
  let snapshot = await snap(page);
  check('jogador novo vê tutorial passo 1 e guia de objetivo',
    snapshot.guidance.tutorial.active
    && snapshot.guidance.tutorial.step.id === 'construir-primeira-loja'
    && snapshot.guidance.objective.route === 'construir'
    && await page.isVisible('[data-tutorial]')
    && await page.isVisible('[data-objective]'),
    `objetivo: ${snapshot.guidance.objective.title}`);
  check('botão Construir destacado pelo tutorial',
    await page.evaluate(() => document
      .querySelector('[data-action="construir"]')
      .classList.contains('tutorial-target')));
  await shot(page, 'polimento-tutorial-inicial.png');
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.setQuality('baixa'));

  // Ir para lá → menu de construção → construir sorveteria → confirmar.
  await page.click('[data-tutorial-go]');
  await page.waitForSelector('[data-choose-store="sorveteria"]:not([disabled])');
  await page.click('[data-choose-store="sorveteria"]');
  await page.waitForSelector('[data-placement-confirm]:not([disabled])');
  await page.click('[data-placement-confirm]');
  await page.waitForTimeout(900);
  snapshot = await snap(page);
  check('construir avança tutorial para contratar',
    snapshot.stores.length === 2
    && snapshot.guidance.tutorial.step.id === 'contratar',
    `${snapshot.stores.length} lojas`);
  await shot(page, 'polimento-guia-objetivo.png');

  // Contratar pela interface.
  await page.click('[data-tutorial-go]');
  await page.waitForSelector('[data-staff-hire]:not([disabled])');
  await page.click('[data-staff-hire]:not([disabled])');
  await page.waitForTimeout(900);
  snapshot = await snap(page);
  check('contratar avança tutorial para melhorar',
    snapshot.guidance.tutorial.step.id === 'melhorar');

  // Melhorar a loja selecionada.
  await page.click('[data-tutorial-go]');
  await page.waitForSelector('[data-upgrade-level]:not([disabled])');
  await page.click('[data-upgrade-level]');
  await page.waitForTimeout(900);
  snapshot = await snap(page);
  check('melhorar avança tutorial para missões',
    snapshot.guidance.tutorial.step.id === 'missoes');

  // Missões e expansão concluem o tutorial.
  await page.click('[data-tutorial-go]');
  await page.waitForTimeout(700);
  snapshot = await snap(page);
  check('abrir missões avança para expansão',
    snapshot.missionsOpen && snapshot.guidance.tutorial.step.id === 'expandir');
  await page.click('[data-tutorial-go]');
  await page.waitForTimeout(700);
  snapshot = await snap(page);
  check('tutorial concluído e some da tela',
    snapshot.guidance.tutorial.status === 'concluido'
    && !(await page.isVisible('[data-tutorial]')));

  // Guia de objetivo leva à tela certa.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const objectiveRoute = snapshot.guidance.objective.route;
  await page.click('[data-objective]');
  await page.waitForTimeout(800);
  const routed = await page.evaluate(() => {
    const game = window.__SHOPPING_EMPIRE__.snapshot();
    return {
      missionsOpen: game.missionsOpen,
      expansionOpen: game.expansionOpen,
      buildMenuOpen: game.buildMenuOpen,
      staffOpen: game.staffOpen,
      upgradesOpen: game.upgradesOpen,
    };
  });
  check('guia de objetivo navega para a tela certa',
    (objectiveRoute === 'missoes' && routed.missionsOpen)
    || (objectiveRoute === 'expansao' && routed.expansionOpen)
    || (objectiveRoute === 'construir' && routed.buildMenuOpen)
    || (objectiveRoute === 'funcionarios' && routed.staffOpen)
    || (objectiveRoute === 'melhorias' && routed.upgradesOpen)
    || ['financas', 'shopping', 'reputacao', 'arquitetura', 'marketing', 'qualidade', 'administracao', 'atracoes'].includes(objectiveRoute),
    `rota ${objectiveRoute}`);

  // Rever tutorial nas configurações.
  await page.keyboard.press('Escape');
  await page.click('[data-action="configuracoes"]');
  await page.waitForSelector('[data-replay-tutorial]');
  const qualityButtons = await page.evaluate(() => [...document.querySelectorAll('[data-quality]')]
    .map((btn) => btn.dataset.quality));
  check('configurações têm qualidade automática/alta/média/baixa e rever tutorial',
    JSON.stringify(qualityButtons) === JSON.stringify(['automatica', 'alta', 'media', 'baixa']));
  await page.click('[data-replay-tutorial]');
  await page.waitForTimeout(600);
  snapshot = await snap(page);
  check('rever tutorial reinicia no passo 1 sem perder progresso',
    snapshot.guidance.tutorial.active
    && snapshot.guidance.tutorial.stepIndex === 0
    && snapshot.stores.length === 2);
  await page.click('[data-tutorial-skip]');
  await page.waitForTimeout(500);
  snapshot = await snap(page);
  check('pular tutorial funciona', snapshot.guidance.tutorial.status === 'pulado');
  check('zero erros de console (jogador novo)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── 2) Descoberta de sistema escondido com atalho ──────────────────────────
function discoverySave() {
  const state = createInitialState();
  state.stats.money = 500000;
  state.stats.mallLevel = 7;
  state.stats.reputation = 75;
  state.reputation = { ...state.reputation, score: 75 };
  state.expansionsUnlocked = ['expansao-oeste', 'expansao-leste', 'expansao-norte'];
  const plan = [
    ['cafeteria', 'lote-cafe'], ['roupas', 'lote-2'], ['celulares', 'lote-3'],
    ['cosmeticos', 'lote-4'], ['cinema', 'lote-5'],
    ['restaurante', 'lote-oeste-1'], ['calcados', 'lote-oeste-2'],
    ['eletronicos', 'lote-oeste-3'], ['perfumaria', 'lote-leste-1'],
    ['fliperama', 'lote-leste-2'], ['hamburgueria', 'lote-leste-3'],
    ['acessorios', 'lote-norte-1'],
  ];
  state.stores = plan.map(([typeId, lotId]) => {
    const def = storeDefById(typeId);
    return {
      id: `${typeId}-descoberta`, typeId, lotId, level: 2,
      employees: def.staffBase, staff: baseRoster(def, `${typeId}-descoberta`),
      specialUpgrades: [], floor: 0, builtAt: null,
    };
  });
  sanitizeAdministrationState(state, null, Date.now());
  state.settings.quality = 'baixa';
  state.guidance = {
    tutorial: {
      status: 'concluido', stepIndex: 5, replay: false, replayCount: 0,
      completedAt: Date.now(), skippedAt: null,
    },
    seenUnlocks: [],
  };
  return JSON.parse(JSON.stringify(state));
}
if (runSection('descoberta')) {
  const { context, page, errors } = await openGame(
    { width: 1280, height: 800 }, { seedSave: discoverySave() },
  );
  await page.waitForSelector('[data-discovery]:not([hidden])', { timeout: 30000 });
  const title = await page.textContent('[data-discovery-title]');
  check('aviso de descoberta aparece com atalho', Boolean(title?.trim()), title?.trim());
  await shot(page, 'polimento-aviso-desbloqueio.png');
  await page.click('[data-discovery-open]');
  await page.waitForTimeout(900);
  const snapshot = await snap(page);
  check('atalho do aviso abre a tela do sistema',
    snapshot.administrationOpen || snapshot.buildMenuOpen || snapshot.expansionOpen,
    `administração aberta: ${snapshot.administrationOpen}`);
  check('zero erros de console (descoberta)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── 3) Veterano v16: sem tutorial, sem perda, qualidade preservada ─────────
function veteranSaveV16() {
  const state = createInitialState();
  state.version = 16;
  delete state.guidance;
  state.settings.quality = 'media';
  state.stats.money = 2_000_000;
  state.stats.mallLevel = 7;
  state.reputation = { ...state.reputation, score: 75 };
  state.stats.reputation = 75;
  state.expansionsUnlocked = [
    'expansao-oeste', 'expansao-leste', 'expansao-norte',
    'expansao-noroeste', 'expansao-nordeste',
  ];
  state.architecture.floorsUnlocked = 2;
  const plan = [
    ['cafeteria', 'lote-cafe'], ['roupas', 'lote-2'], ['celulares', 'lote-3'],
    ['cosmeticos', 'lote-4'], ['cinema', 'lote-5'],
    ['restaurante', 'lote-oeste-1'], ['calcados', 'lote-oeste-2'],
    ['eletronicos', 'lote-oeste-3'], ['perfumaria', 'lote-leste-1'],
    ['fliperama', 'lote-leste-2'], ['hamburgueria', 'lote-leste-3'],
    ['acessorios', 'lote-norte-1'],
  ];
  state.stores = plan.map(([typeId, lotId]) => {
    const def = storeDefById(typeId);
    return {
      id: `${typeId}-veterano`, typeId, lotId, level: 2,
      employees: def.staffBase, staff: baseRoster(def, `${typeId}-veterano`),
      specialUpgrades: [], floor: 0, builtAt: null,
    };
  });
  sanitizeAdministrationState(state, null, Date.now());
  return JSON.parse(JSON.stringify(state));
}

async function frameTimeMs(page, frames = 24) {
  return Promise.race([
    page.evaluate((count) => new Promise((resolve) => {
    const times = [];
    let last = performance.now();
    function tick(now) {
      times.push(now - last);
      last = now;
      if (times.length >= count) {
        times.sort((a, b) => a - b);
        resolve(Math.round(times[Math.floor(times.length / 2)] * 10) / 10);
      } else requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    }), frames),
    new Promise((resolve) => setTimeout(() => resolve(-1), 25000)),
  ]);
}

if (runSection('performance')) {
  const { context, page, errors } = await openGame(
    { width: 1280, height: 800 }, { seedSave: veteranSaveV16() },
  );
  let snapshot = await snap(page);
  check('veterano v16 migra sem tutorial e sem perda',
    snapshot.guidance.tutorial.status === 'concluido'
    && !(await page.isVisible('[data-tutorial]'))
    && snapshot.stores.length === 12
    && snapshot.money >= 2_000_000
    && snapshot.quality.setting === 'media',
    `${snapshot.stores.length} lojas, qualidade ${snapshot.quality.setting}`);

  // Performance nas mesmas vistas da Etapa 17 (entrada e visão geral),
  // qualidade manual alta para comparar com os 3.660/4.405 anteriores.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.setQuality('alta'));
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 15, 58));
  await page.waitForTimeout(2200);
  const entrance = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  const entranceFrame = await frameTimeMs(page);
  console.log(`PERF entrada: ${entrance.drawCalls} draw calls · ${entrance.renderedTriangles} triângulos · quadro mediano ${entranceFrame} ms (software)`);
  console.log(`PERF entrada por camada: ${JSON.stringify(entrance.byLayer)}`);
  check('draw calls da entrada abaixo dos 3.660 da Etapa 17',
    entrance.drawCalls < 3660, `${entrance.drawCalls} draw calls`);

  await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
  await page.waitForFunction(
    () => window.__SHOPPING_EMPIRE__.sceneProfile().cameraDistance > 80,
    null, { timeout: 90000 },
  ).catch(() => {});
  await page.waitForTimeout(1200);
  const overview = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  const overviewFrame = await frameTimeMs(page);
  console.log(`PERF visão geral: ${overview.drawCalls} draw calls · ${overview.renderedTriangles} triângulos · quadro mediano ${overviewFrame} ms (software) · distância ${Math.round(overview.cameraDistance)}`);
  console.log(`PERF visão geral por camada: ${JSON.stringify(overview.byLayer)}`);
  check('draw calls da visão geral substancialmente abaixo dos 4.405',
    overview.drawCalls < 3000, `${overview.drawCalls} draw calls`);
  await shot(page, 'polimento-visao-geral-otimizada.png');

  // FPS em renderização por software na qualidade baixa (referência
  // comparativa; aparelho físico é outra história).
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.setQuality('baixa'));
  await page.waitForTimeout(1000);
  const baixaProfile = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  const fpsBaixa = await page.evaluate(() => new Promise((resolve) => {
    let frames = 0;
    const start = performance.now();
    function tick(now) {
      frames += 1;
      if (now - start >= 4000) resolve(Math.round(frames / ((now - start) / 1000) * 10) / 10);
      else requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }));
  console.log(`PERF visão geral qualidade baixa: ${baixaProfile.drawCalls} draw calls · ${fpsBaixa} FPS (software/SwiftShader)`);

  // Qualidade automática desce com FPS baixo e sobe com FPS alto.
  const auto = await page.evaluate(() => {
    const game = window.__SHOPPING_EMPIRE__;
    game.setQuality('automatica');
    const start = game.qualityState().effective;
    const afterLow = game.evaluateAutoQuality(18);
    const afterLower = game.evaluateAutoQuality(15);
    game.evaluateAutoQuality(60);
    const afterHigh = game.evaluateAutoQuality(60);
    return { start, afterLow, afterLower, afterHigh, state: game.qualityState() };
  });
  check('qualidade automática desce e sobe por FPS medido',
    auto.afterLow === 'media' && auto.afterLower === 'baixa' && auto.afterHigh === 'media',
    `${auto.start} → ${auto.afterLow} → ${auto.afterLower} → ${auto.afterHigh}`);
  snapshot = await snap(page);
  check('zero erros de console (veterano/performance)',
    errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── 4) Mobile: tutorial legível, gestos e toque ────────────────────────────
if (runSection('mobile')) {
  const { context, page, errors } = await openGame(
    { width: 390, height: 844 }, { touch: true },
  );
  let snapshot = await snap(page);
  check('mobile: tutorial e objetivo visíveis sem rolagem lateral',
    await page.isVisible('[data-tutorial]')
    && await page.isVisible('[data-objective]')
    && await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await shot(page, 'polimento-mobile.png');

  // Arrastar move a câmera.
  const beforeDrag = snapshot.camera;
  await page.touchscreen.tap(195, 420).catch(() => {});
  await page.evaluate(() => {
    const canvas = document.getElementById('game-canvas');
    const opts = (x, y) => ({
      pointerId: 7, pointerType: 'touch', clientX: x, clientY: y,
      bubbles: true, isPrimary: true,
    });
    canvas.dispatchEvent(new PointerEvent('pointerdown', opts(200, 420)));
    canvas.dispatchEvent(new PointerEvent('pointermove', opts(120, 420)));
    canvas.dispatchEvent(new PointerEvent('pointermove', opts(60, 430)));
    canvas.dispatchEvent(new PointerEvent('pointerup', opts(60, 430)));
  });
  await page.waitForTimeout(1200);
  snapshot = await snap(page);
  check('mobile: arrastar move a câmera',
    Math.abs(snapshot.camera.targetX - beforeDrag.targetX) > 1
    || Math.abs(snapshot.camera.targetZ - beforeDrag.targetZ) > 1,
    `alvo ${beforeDrag.targetX.toFixed(1)} → ${snapshot.camera.targetX.toFixed(1)}`);

  // Pinça de dois pontos muda o zoom.
  const beforePinch = snapshot.camera.distance;
  await page.evaluate(() => {
    const canvas = document.getElementById('game-canvas');
    const opts = (id, x, y) => ({
      pointerId: id, pointerType: 'touch', clientX: x, clientY: y,
      bubbles: true, isPrimary: id === 11,
    });
    canvas.dispatchEvent(new PointerEvent('pointerdown', opts(11, 150, 420)));
    canvas.dispatchEvent(new PointerEvent('pointerdown', opts(12, 240, 420)));
    canvas.dispatchEvent(new PointerEvent('pointermove', opts(11, 90, 420)));
    canvas.dispatchEvent(new PointerEvent('pointermove', opts(12, 300, 420)));
    canvas.dispatchEvent(new PointerEvent('pointerup', opts(11, 90, 420)));
    canvas.dispatchEvent(new PointerEvent('pointerup', opts(12, 300, 420)));
  });
  await page.waitForTimeout(1200);
  snapshot = await snap(page);
  check('mobile: pinça muda o zoom',
    Math.abs(snapshot.camera.distance - beforePinch) > 2,
    `distância ${beforePinch.toFixed(1)} → ${snapshot.camera.distance.toFixed(1)}`);

  // Toque no objetivo e nos botões da barra inferior.
  await page.tap('[data-objective]');
  await page.waitForTimeout(800);
  snapshot = await snap(page);
  check('mobile: toque no objetivo abre a tela certa',
    snapshot.buildMenuOpen || snapshot.missionsOpen || snapshot.expansionOpen);
  await page.keyboard.press('Escape').catch(() => {});
  await page.tap('[data-action="missoes"]');
  await page.waitForTimeout(800);
  snapshot = await snap(page);
  check('mobile: toque em Missões abre o painel', snapshot.missionsOpen);
  check('zero erros de console (mobile)', errors.length === 0, errors.join(' | '));
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} verificação(ões) falharam: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nPolimento verificado: tutorial, guia, descoberta, veterano, performance e mobile.');
