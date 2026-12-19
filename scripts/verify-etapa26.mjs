// Verificação headless da Etapa 26 (calendário sazonal, datas
// comemorativas e grandes eventos): Central de Eventos pelo botão Eventos,
// organizar Natal pela interface (decoração 3D no mapa), atividade,
// campanha sazonal, objetivo/recompensa, Halloween no mapa, persistência,
// mobile, draw calls nas mesmas vistas com evento ativo e zero console.
// Uso: npm run build:single && node scripts/verify-etapa26.mjs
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
import { organizeSeasonalEvent, processSeasonal } from '../src/systems/seasonal.js';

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

function developedSave(calendarMinutes, organizeId = null) {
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
  for (const action of [
    'stop:ponto-entrada', 'stop:ponto-leste', 'line:circular-praca',
    'add-bus:circular-praca', 'track:taxi', 'track:bicicletario',
    'track:motos', 'track:calcadas',
  ]) buyMobility(state, action, now);
  state.stats.money = 3_000_000;
  // Calendário interno na data desejada (15 nov ano 1 + minutos).
  processSeasonal(state, calendarMinutes, now, {});
  if (organizeId) {
    organizeSeasonalEvent(state, organizeId, 'festival', now, { flowPerMin: 120 });
    state.stats.money = 3_000_000;
  }
  return JSON.parse(JSON.stringify(state));
}

const browser = await chromium.launch({
  executablePath: findChromium(),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});

async function openGame(viewport, save, { touch = false } = {}) {
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  await context.addInitScript((s) => {
    if (!window.localStorage.getItem('shopping-empire-save')) {
      window.localStorage.setItem('shopping-empire-save', JSON.stringify(s));
    }
  }, save);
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

// ── Desktop: Natal organizado pela interface ─────────────────────────────
// 5 de dezembro do ano 1 = 20 dias após 15 de novembro = 100 min de jogo.
{
  const { context, page, errors } = await openGame(
    { width: 1280, height: 860 }, developedSave(100),
  );
  const version = await page.evaluate(() => window.__SHOPPING_EMPIRE__.version);
  check('versão 0.26.0', version.startsWith('0.26.0'), version);

  await page.click('[data-action="eventos"]');
  await page.waitForTimeout(700);
  const panelText = await page.evaluate(
    () => document.querySelector('.panel')?.textContent ?? '',
  );
  check('Central de Eventos abre pelo botão Eventos com calendário',
    panelText.includes('Central de Eventos')
      && panelText.includes('Natal no Shopping')
      && panelText.includes('Ano inteiro')
      && panelText.includes('Dezembro'));
  await shot(page, 'etapa26-central-eventos.png');

  await page.click('[data-seasonal-select="natal"]', { force: true });
  await page.waitForTimeout(600);
  const eventText = await page.evaluate(
    () => document.querySelector('.panel')?.textContent ?? '',
  );
  check('aba Evento com níveis de qualidade e produto temático',
    eventText.includes('Grande festival')
      && eventText.includes('Celebração de prestígio')
      && eventText.includes('Kit presente de Natal'));

  await page.waitForTimeout(2500); // ticks: botão não pode desanexar
  await page.click('[data-seasonal-organize="natal:festival"]', { force: true });
  await page.waitForTimeout(900);
  const organized = await page.evaluate(() => ({
    scene: window.__SHOPPING_EMPIRE__.seasonalSceneState(),
    report: window.__SHOPPING_EMPIRE__.seasonalReport(),
    costs: window.__SHOPPING_EMPIRE__.state.economy.totalSeasonalCosts ?? 0,
  }));
  check('Natal organizado: tema na cena, objetivo e custo registrados',
    organized.scene.theme === 'natal'
      && organized.scene.visitorTheme === 'natal'
      && organized.report.organized?.def.id === 'natal'
      && organized.report.organized.edition.objectiveTarget > 0
      && organized.costs > 0,
    `tema ${organized.scene.theme} · malhas ${organized.scene.layer.meshes} · partículas ${organized.scene.layer.particles}`);
  check('fluxo sazonal dentro do teto +12%',
    organized.report.effects.bonusPercent <= 12,
    `+${organized.report.effects.bonusPercent}%`);

  await page.click('[data-seasonal-activity]', { force: true });
  await page.waitForTimeout(700);
  const activity = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.seasonalReport().organized?.activity,
  );
  check('atividade temática iniciada pela interface',
    activity?.name === 'Foto com o Papai Noel', activity?.name ?? 'nenhuma');

  await page.click('[data-seasonal-campaign]', { force: true });
  await page.waitForTimeout(700);
  const campaign = await page.evaluate(() => ({
    campaigns: window.__SHOPPING_EMPIRE__.seasonalReport().stats.campaigns,
    marketing: JSON.stringify(window.__SHOPPING_EMPIRE__.state.marketing)
      .includes('campanha-sazonal'),
  }));
  check('campanha sazonal no centro de marketing existente',
    campaign.campaigns === 1 && campaign.marketing);

  // Objetivo cumprido -> recompensa pela interface (uma vez).
  await page.evaluate(() => {
    const s = window.__SHOPPING_EMPIRE__.state;
    const edition = s.seasonal.editions['natal@1'];
    edition.visitors = edition.objectiveTarget + 10;
    edition.objectiveMet = true;
  });
  await page.click('[data-seasonal-tab="resultados"]', { force: true });
  await page.waitForTimeout(400);
  await page.click('[data-seasonal-tab="evento"]', { force: true });
  await page.waitForTimeout(600);
  const moneyBefore = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.state.stats.money,
  );
  await page.click('[data-seasonal-claim="natal@1"]', { force: true });
  await page.waitForTimeout(700);
  const claimed = await page.evaluate(() => ({
    money: window.__SHOPPING_EMPIRE__.state.stats.money,
    cosmetics: window.__SHOPPING_EMPIRE__.state.seasonal.cosmetics,
  }));
  check('recompensa resgatada com cosmético permanente',
    claimed.money > moneyBefore
      && claimed.cosmetics.includes('arvore-natal-gigante'),
    claimed.cosmetics.join(', '));

  await page.click('[data-seasonal-tab="decoracao"]', { force: true });
  await page.waitForTimeout(600);
  await shot(page, 'etapa26-decoracao-cosmeticos.png');

  // Natal no mapa em zoom de jogo.
  await page.click('[data-action="eventos"]');
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 4, 40));
  await page.waitForTimeout(2500);
  await shot(page, 'etapa26-natal-no-mapa.png');

  // Draw calls nas mesmas vistas, com evento ativo.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 18, 58));
  await page.waitForTimeout(2500);
  const entrance = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  console.log(`PERF entrada (Natal ativo): ${entrance.drawCalls} draw calls`);
  check('draw calls da entrada sem piora relevante (Etapa 25: ~2588–3174)',
    entrance.drawCalls < 3400, `${entrance.drawCalls}`);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
  await page.waitForFunction(
    () => window.__SHOPPING_EMPIRE__.sceneProfile().cameraDistance > 80,
    null, { timeout: 90000 },
  ).catch(() => {});
  await page.waitForTimeout(1800);
  const overview = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  console.log(`PERF visão geral (Natal ativo): ${overview.drawCalls} draw calls`);
  check('draw calls da visão geral sem piora relevante (Etapa 25: ~1423)',
    overview.drawCalls < 1650, `${overview.drawCalls}`);

  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(1800);
  const persisted = await page.evaluate(() => ({
    version: window.__SHOPPING_EMPIRE__.state.version,
    organized: window.__SHOPPING_EMPIRE__.state.seasonal.organized?.eventId ?? null,
    cosmetics: window.__SHOPPING_EMPIRE__.state.seasonal.cosmetics,
    theme: window.__SHOPPING_EMPIRE__.seasonalSceneState().theme,
  }));
  check('persistência após recarregar (save v25, Natal e cosmético)',
    persisted.version === 25 && persisted.organized === 'natal'
      && persisted.cosmetics.includes('arvore-natal-gigante')
      && persisted.theme === 'natal',
    JSON.stringify(persisted));
  check('zero erros de console (desktop Natal)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Halloween organizado no mapa ─────────────────────────────────────────
// 25 de outubro do ano 2: 15 nov ano1 -> 25 out ano2 = 340 dias = 1700 min.
{
  const { context, page, errors } = await openGame(
    { width: 1280, height: 860 }, developedSave(1700, 'halloween'),
  );
  const scene = await page.evaluate(() => window.__SHOPPING_EMPIRE__.seasonalSceneState());
  check('Halloween organizado com tema e acessórios',
    scene.theme === 'halloween' && scene.visitorTheme === 'halloween',
    `malhas ${scene.layer.meshes} · partículas ${scene.layer.particles}`);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 4, 40));
  await page.waitForTimeout(2500);
  await shot(page, 'etapa26-halloween-no-mapa.png');
  check('zero erros de console (Halloween)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Mobile: botão Eventos tocável, sem rolagem lateral ───────────────────
{
  const { context, page, errors } = await openGame(
    { width: 390, height: 844 }, developedSave(100), { touch: true },
  );
  await page.tap('[data-action="eventos"]');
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
  check('mobile: Central de Eventos abre no toque',
    mobile.open && mobile.text.includes('Central de Eventos'));
  check('mobile: sem rolagem lateral',
    mobile.scrollWidth <= mobile.innerWidth + 1,
    `${mobile.scrollWidth} <= ${mobile.innerWidth}`);
  await page.tap('[data-seasonal-tab="calendario"]');
  await page.waitForTimeout(600);
  await shot(page, 'etapa26-mobile.png');
  check('zero erros de console (mobile)', errors.length === 0, errors.join(' | '));
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} verificação(ões) falharam: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 26 verificada: calendário, Natal/Halloween no mapa, Central de Eventos, mobile e desempenho.');
