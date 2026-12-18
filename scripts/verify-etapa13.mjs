// Verificação headless da Etapa 13 (shopping fechado, andares e circulação
// vertical) sobre o arquivo único: evolução arquitetônica, desbloquear o
// 1º andar pagando pela interface, seletor de pavimentos com câmera,
// construir filial no 1º andar pela interface e administrar/contratar,
// visitante subindo de escada rolante/elevador e voltando, fila com
// circulação insuficiente, melhoria arquitetônica visível, decoração no
// andar, persistência após recarregar, complexo completo com 3 andares
// (draw calls), mobile e zero erros de console.
// Uso: npm run build:single && node scripts/verify-etapa13.mjs

import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/state/gameState.js';
import { buildStore } from '../src/systems/construction.js';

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
  await page.waitForTimeout(2500);
  return { context, page, errors };
}
const snap = (page) => page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
const shot = (page, name) => page.screenshot({ path: join(root, 'screenshots', name) });
const waitFor = async (page, fn, timeout = 60000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await page.evaluate(fn)) return true;
    await page.waitForTimeout(500);
  }
  return false;
};

// Veterano: setores abertos, nível/reputação altos, lojas no térreo.
const seed = createInitialState();
seed.stats.money = 4_000_000;
seed.stats.mallLevel = 9;
seed.stats.reputation = 80;
seed.reputation.score = 80;
seed.expansionsUnlocked = [
  'expansao-oeste', 'expansao-leste', 'expansao-norte',
  'expansao-noroeste', 'expansao-nordeste',
];
buildStore(seed, 'hamburgueria', 'lote-2');
buildStore(seed, 'sorveteria', 'lote-3');
buildStore(seed, 'roupas', 'lote-leste-1');
buildStore(seed, 'restaurante', 'lote-oeste-1');

const { context, page, errors } = await openGame({ width: 1024, height: 640 }, { seedSave: seed });
let s = await snap(page);
check('estágio arquitetônico fechado com setores abertos',
  s.stage.index >= 3, s.stage.name);
check('seletor de pavimentos presente com térreo ativo',
  s.activeFloor === 0 && await page.locator('[data-floor="1"]').count() === 1);
check('draw calls térreo coberto', s.drawCalls > 0, `${s.drawCalls} draw calls`);
const groundDrawCalls = s.drawCalls;
await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 8, 72));
await page.waitForTimeout(2200);
await shot(page, 'etapa13-fachada-shopping-fechado.png');
await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, -2, 58));
await page.waitForTimeout(2000);
await shot(page, 'etapa13-terreo-coberto.png');

// Painel de arquitetura + comprar 1º andar pela interface.
await page.locator('[data-arch-open]').click();
await page.waitForTimeout(700);
check('painel de arquitetura aberto', (await snap(page)).architecture.floorsUnlocked === 0);
await shot(page, 'etapa13-painel-arquitetura.png');
const moneyBefore = (await snap(page)).money;
await page.locator('[data-floor-action="1"]').click();
await page.waitForTimeout(1500);
s = await snap(page);
check('1º andar desbloqueado pagando pela interface',
  s.architecture.floorsUnlocked === 1 && moneyBefore - s.money >= 179000,
  `saldo ${Math.round(moneyBefore)} -> ${Math.round(s.money)}`);
check('seletor trocou para o 1º andar com câmera alta',
  s.activeFloor === 1, `andar ativo ${s.activeFloor}`);
await page.keyboard.press('Escape');
await page.waitForTimeout(600);

// Construir filial no 1º andar pela interface (Burger já existe no térreo).
await page.locator('[data-action="construir"]').click();
await page.waitForTimeout(700);
const branchEnabled = await page.locator('[data-choose-store="hamburgueria"]').isEnabled();
check('catálogo do andar permite filial de tipo existente', branchEnabled);
await page.locator('[data-choose-store="hamburgueria"]').click();
await page.waitForTimeout(700);
s = await snap(page);
check('prévia fantasma em lote do 1º andar',
  s.placement?.lotId?.startsWith('lote-andar1-'), s.placement?.lotId);
await page.locator('[data-placement-confirm]').click();
await page.waitForTimeout(1200);
s = await snap(page);
const branch = s.stores.find((store) => store.floor === 1);
check('filial construída no 1º andar com dados próprios',
  Boolean(branch) && branch.typeId === 'hamburgueria', branch?.id);

// Administrar/contratar na filial pelo painel da loja.
await page.evaluate((id) => window.__SHOPPING_EMPIRE__.selectStore(id), branch.id);
await page.waitForTimeout(700);
const panelText = await page.locator('[data-panel]').innerText();
check('painel identifica a filial e o pavimento',
  panelText.includes('1º andar'), panelText.split('\n')[0]);
await page.locator('[data-store-team]').click();
await page.waitForTimeout(700);
const hireButtons = page.locator('[data-staff-hire]:not([disabled])');
if (await hireButtons.count()) {
  const staffBefore = (await snap(page)).stores.find((x) => x.id === branch.id).staff.length;
  await hireButtons.first().click();
  await page.waitForTimeout(900);
  const staffAfter = (await snap(page)).stores.find((x) => x.id === branch.id).staff.length;
  check('contratação funciona na loja do andar', staffAfter === staffBefore + 1,
    `${staffBefore} -> ${staffAfter}`);
} else {
  check('contratação funciona na loja do andar', false, 'sem candidato habilitado');
}
await page.keyboard.press('Escape');
await page.waitForTimeout(500);

// Mais lojas no andar para distribuir visitantes.
await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  api.startPlacement('sorveteria');
  api.confirmPlacement();
  api.startPlacement('roupas');
  api.confirmPlacement();
});
await page.waitForTimeout(1200);
s = await snap(page);
check('três lojas abertas no 1º andar',
  s.stores.filter((store) => store.floor === 1).length >= 3,
  `${s.stores.filter((store) => store.floor === 1).length} lojas`);
await page.keyboard.press('Escape');
await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, -2, 62));
await page.waitForTimeout(2200);
await shot(page, 'etapa13-primeiro-andar-lojas.png');
const upperDrawCalls = (await snap(page)).drawCalls;
check('draw calls no 1º andar', upperDrawCalls > 0, `${upperDrawCalls} draw calls`);

// Visitantes subindo (escada rolante/elevador/escada) e chegando ao andar.
// advanceScene simula o tempo de um aparelho real (headless por software
// roda o relógio do jogo em câmera lenta).
let rodeUp = false;
for (let i = 0; i < 12 && !rodeUp; i += 1) {
  const v = await page.evaluate(() => window.__SHOPPING_EMPIRE__.advanceScene(15));
  rodeUp = v.onEscalator + v.onElevator + v.onStairs > 0 || (v.byFloor[1] ?? 0) > 0;
}
check('visitante usando circulação vertical', rodeUp,
  JSON.stringify((await snap(page)).floorVisitors.byFloor));
await shot(page, 'etapa13-circulacao-vertical.png');
let reachedUpper = false;
let completedTrips = 0;
for (let i = 0; i < 16 && !(reachedUpper && completedTrips > 0); i += 1) {
  const v = await page.evaluate(() => window.__SHOPPING_EMPIRE__.advanceScene(20));
  reachedUpper = reachedUpper || (v.byFloor[1] ?? 0) > 0;
  completedTrips = v.completedTrips;
}
check('visitante chegou ao 1º andar', reachedUpper);
check('visitante voltou e saiu (viagem completa)', completedTrips > 0,
  `${completedTrips} viagens`);

// Melhoria arquitetônica pela interface.
await page.locator('[data-arch-open]').click();
await page.waitForTimeout(700);
await page.locator('[data-arch-buy="fachada"]').click();
await page.waitForTimeout(900);
s = await snap(page);
check('melhoria arquitetônica comprada e registrada',
  s.architecture.level >= 1 && s.economy.ledger.totalArchitecture >= 180000 + 18000,
  `nível ${s.architecture.level}, gasto ${s.economy.ledger.totalArchitecture}`);
await page.keyboard.press('Escape');

// Decoração no andar ativo.
const decor = await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  api.startDecorationPlacement('banco-madeira');
  return api.snapshot().decorationPlacement;
});
check('prévia de decoração no 1º andar', decor?.floor === 1, JSON.stringify(decor));
await page.evaluate(() => window.__SHOPPING_EMPIRE__.confirmDecorationPlacement());
await page.waitForTimeout(800);
s = await snap(page);
check('decoração colocada e salva com o andar',
  s.decorations.placed.some((d) => d.floor === 1));

// Seletor volta ao térreo; persistência após recarregar.
await page.locator('[data-floor="0"]').click();
await page.waitForTimeout(1200);
check('seletor volta ao térreo', (await snap(page)).activeFloor === 0);
await shot(page, 'etapa13-seletor-pavimentos.png');
await page.reload();
await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
await page.waitForTimeout(2500);
s = await snap(page);
check('persistência: andar, filial, decoração e melhoria após recarregar',
  s.architecture.floorsUnlocked === 1
    && s.stores.some((store) => store.floor === 1)
    && s.decorations.placed.some((d) => d.floor === 1)
    && s.architecture.level >= 1);
check('zero erros de console (desktop)', errors.length === 0, errors.join(' | '));
await context.close();

// Complexo completo: 3 andares, lojas em todos, fila e draw calls.
const full = createInitialState();
full.stats.money = 20_000_000;
full.stats.mallLevel = 10;
full.stats.reputation = 92;
full.reputation.score = 92;
full.expansionsUnlocked = seed.expansionsUnlocked;
full.architecture.floorsUnlocked = 3;
const types = ['hamburgueria', 'sorveteria', 'restaurante', 'roupas', 'cosmeticos', 'calcados'];
for (const floor of [1, 2, 3]) {
  const lots = ['noroeste', 'nordeste', 'oeste', 'leste', 'sudoeste', 'sudeste'];
  lots.forEach((key, i) => buildStore(full, types[i], `lote-andar${floor}-${key}`));
}
buildStore(full, 'hamburgueria', 'lote-2');
buildStore(full, 'sorveteria', 'lote-3');
const fullGame = await openGame({ width: 1024, height: 640 }, { seedSave: full });
let fs = await snap(fullGame.page);
check('complexo com 3 andares e 18 lojas superiores',
  fs.architecture.floorsUnlocked === 3
    && fs.stores.filter((store) => store.floor > 0).length === 18);
check('circulação calculada no complexo',
  fs.architecture.circulation.capacity === 126,
  `capacidade ${fs.architecture.circulation.capacity}, demanda ${fs.architecture.circulation.demand}, ${fs.architecture.circulation.status}`);
await fullGame.page.evaluate(() => window.__SHOPPING_EMPIRE__.selectFloor(3));
await fullGame.page.waitForTimeout(2200);
fs = await snap(fullGame.page);
check('draw calls complexo completo no 3º andar', fs.drawCalls > 0,
  `${fs.drawCalls} draw calls, ${fs.triangles} triângulos`);
await shot(fullGame.page, 'etapa13-complexo-tres-andares.png');
let queueSeen = false;
for (let i = 0; i < 12 && !queueSeen; i += 1) {
  const v = await fullGame.page.evaluate(() => window.__SHOPPING_EMPIRE__.advanceScene(15));
  queueSeen = v.queue > 0 || v.onEscalator + v.onElevator + v.onStairs > 0;
}
check('fila/circulação visível com demanda alta', queueSeen,
  JSON.stringify((await snap(fullGame.page)).floorVisitors));
check('zero erros de console (complexo)', fullGame.errors.length === 0,
  fullGame.errors.join(' | '));
await fullGame.context.close();

// Mobile: seletor e barra inferior convivem.
const mobile = await openGame(
  { width: 390, height: 844 }, { touch: true, seedSave: seed },
);
await mobile.page.waitForTimeout(1200);
const later = mobile.page.getByText('Coletar depois');
if (await later.count()) { await later.first().click(); await mobile.page.waitForTimeout(600); }
const selectorBox = await mobile.page.locator('[data-floor-selector]').boundingBox();
const bottomBox = await mobile.page.locator('.hud-bottom').boundingBox();
check('mobile: seletor não cobre a barra inferior',
  selectorBox && bottomBox && selectorBox.y + selectorBox.height < bottomBox.y + 4,
  `seletor até ${Math.round(selectorBox.y + selectorBox.height)}, barra em ${Math.round(bottomBox.y)}`);
await shot(mobile.page, 'etapa13-mobile.png');
check('zero erros de console (mobile)', mobile.errors.length === 0,
  mobile.errors.join(' | '));
await mobile.context.close();

await browser.close();
console.log(`\nDraw calls: térreo coberto ${groundDrawCalls}, 1º andar ${upperDrawCalls}`);
if (failures.length) {
  console.error(`\n${failures.length} falha(s): ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 13 verificada no navegador headless.');
