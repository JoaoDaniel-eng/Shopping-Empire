// Verificação headless da Etapa 14 (entretenimento, lazer e atrações
// especiais) sobre o arquivo único: catálogo de atrações no Construir,
// construir tipos diferentes pela interface, visitantes interagindo e em
// fila, painel de entretenimento com números batendo com a simulação,
// melhorar atração (especial próprio), iniciar evento e ver
// banner/fluxo/objetivo, persistência após recarregar, fluxos anteriores
// preservados, draw calls com várias atrações + evento, mobile e zero
// erros de console.
// Uso: npm run build:single && node scripts/verify-etapa14.mjs

import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/state/gameState.js';
import { buildStore } from '../src/systems/construction.js';
import { baseRoster } from '../src/systems/staff.js';
import { storeDefById } from '../src/data/catalog.js';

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

// Save veterano: shopping desenvolvido com lojas e dinheiro para atrações.
function veteranSave() {
  const state = createInitialState();
  state.stats.money = 900000;
  state.stats.mallLevel = 7;
  state.reputation = { ...state.reputation, score: 68 };
  state.stats.reputation = 68;
  state.expansionsUnlocked = [
    'expansao-oeste', 'expansao-leste', 'expansao-norte', 'expansao-nordeste',
  ];
  const plan = [
    ['sorveteria', 'lote-2'], ['hamburgueria', 'lote-3'],
    ['roupas', 'lote-4'], ['restaurante', 'lote-oeste-1'],
    ['eletronicos', 'lote-norte-1'], ['cosmeticos', 'lote-norte-2'],
  ];
  for (const [typeId, lotId] of plan) {
    const def = storeDefById(typeId);
    state.stores.push({
      id: `${typeId}-${lotId}`, typeId, lotId, level: 2,
      employees: def.staffBase, staff: baseRoster(def, `${typeId}-${lotId}`),
      specialUpgrades: [], floor: 0, builtAt: null,
    });
  }
  return JSON.parse(JSON.stringify(state));
}

const { context, page, errors } = await openGame(
  { width: 1440, height: 900 }, { seedSave: veteranSave() },
);

// 1) Catálogo de atrações no Construir (aba Atrações, 13 cards com sessão).
await page.click('[data-action="construir"]');
await page.waitForTimeout(800);
await page.click('[data-category="atracoes"]');
await page.waitForTimeout(800);
const catalogInfo = await page.evaluate(() => ({
  cards: document.querySelectorAll('[data-store-card]').length,
  attractionLines: document.querySelectorAll('.build-attraction').length,
  thumbs: [...document.querySelectorAll('[data-store-card] img')]
    .filter((img) => img.src.startsWith('data:image')).length,
  text: document.querySelector('[data-build-grid]')?.textContent ?? '',
}));
check('aba Atrações lista as 13 atrações com miniatura e sessão/ingresso',
  catalogInfo.cards === 13 && catalogInfo.attractionLines === 13
  && catalogInfo.thumbs === 13
  && catalogInfo.text.includes('visitantes/sessão')
  && catalogInfo.text.includes('ingresso'),
  `${catalogInfo.cards} cards, ${catalogInfo.thumbs} miniaturas`);
await shot(page, 'etapa14-catalogo-atracoes.png');

// 2) Construir cinema, praça de alimentação e boliche pela interface.
async function buildViaUi(typeId, lotId) {
  await page.evaluate(() => {
    const api = window.__SHOPPING_EMPIRE__;
    if (!api.snapshot().buildMenuOpen) api.openBuildMenu();
  });
  await page.waitForTimeout(600);
  await page.click('[data-category="atracoes"]');
  await page.waitForTimeout(500);
  await page.click(`[data-choose-store="${typeId}"]`);
  await page.waitForTimeout(700);
  // Mira a câmera no lote e clica até a prévia ficar válida (confirmar
  // habilita) — renderização por software às vezes atrasa o enquadramento.
  for (let attempt = 0; attempt < 6; attempt++) {
    const pos = await page.evaluate((id) => {
      const api = window.__SHOPPING_EMPIRE__;
      const lot = api.snapshot().freeLots.includes(id);
      void lot;
      return api.lotScreenPosition(id);
    }, lotId);
    await page.mouse.click(pos.x, pos.y);
    await page.waitForTimeout(900);
    const enabled = await page.evaluate(
      () => !document.querySelector('[data-placement-confirm]').disabled,
    );
    if (enabled) break;
    await page.evaluate((id) => {
      const api = window.__SHOPPING_EMPIRE__;
      const pos2 = api.lotScreenPosition(id);
      void pos2;
      api.camera.focusOn(
        api.state.stores.length ? 0 : 0, 0, 70,
      );
    }, lotId);
    await page.waitForTimeout(900);
  }
  await page.evaluate(
    () => document.querySelector('[data-placement-confirm]').click(),
  );
  await page.waitForTimeout(900);
}
await buildViaUi('cinema', 'lote-nordeste-1');
await buildViaUi('praca-alimentacao', 'lote-oeste-2');
await buildViaUi('boliche', 'lote-nordeste-2');
await buildViaUi('parque-infantil', 'lote-leste-1');
let snapshot = await snap(page);
const builtTypes = snapshot.stores.map((s) => s.typeId);
check('4 atrações construídas pela interface (cinema/praça/boliche/parque)',
  ['cinema', 'praca-alimentacao', 'boliche', 'parque-infantil']
    .every((t) => builtTypes.includes(t)),
  builtTypes.join(','));
const cinemaEcon = snapshot.entertainment.built.find((a) => a.name.includes('Cinema'));
check('cinema com sessão/ocupação/fila calculadas',
  Boolean(cinemaEcon) && cinemaEcon.sessionCapacity >= 60
  && cinemaEcon.occupancy > 0 && cinemaEcon.ticketPrice === 38,
  cinemaEcon
    ? `ocupação ${Math.round(cinemaEcon.occupancy)}/${Math.round(cinemaEcon.sessionCapacity)}, fila ${Math.round(cinemaEcon.queueVisitors)}, espera ${cinemaEcon.waitMinutes.toFixed(1)}min`
    : 'sem cinema');
check('participação das atrações na receita é complementar',
  snapshot.entertainment.attractionSharePercent > 3
  && snapshot.entertainment.attractionSharePercent < 60,
  `${snapshot.entertainment.attractionSharePercent.toFixed(1)}% das vendas`);

// 3) Visitantes interagindo e em fila (cena avança, agentes aparecem).
await page.evaluate(() => {
  document.querySelector('[data-close]')?.click();
  window.__SHOPPING_EMPIRE__.camera.focusOn(31, -46, 46);
  window.__SHOPPING_EMPIRE__.advanceScene(14);
});
await page.waitForTimeout(1200);
snapshot = await snap(page);
check('visitantes usando atrações e aguardando na fila na cena',
  snapshot.attractionVisitors.total >= 6 && snapshot.attractionVisitors.queue >= 1,
  JSON.stringify(snapshot.attractionVisitors));
await shot(page, 'etapa14-cinema-fila.png');
await page.evaluate(() => {
  window.__SHOPPING_EMPIRE__.camera.focusOn(-39, -4, 44);
  window.__SHOPPING_EMPIRE__.advanceScene(10);
});
await page.waitForTimeout(1000);
await shot(page, 'etapa14-praca-boliche-parque.png');

// 4) Painel de entretenimento: números batem com a simulação.
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openEntertainment());
await page.waitForSelector('[data-attraction-card]', { timeout: 30000 });
await page.waitForTimeout(900);
const panelInfo = await page.evaluate(() => ({
  text: document.querySelector('[data-panel-body]')?.textContent ?? '',
  builtCards: document.querySelectorAll('[data-attraction-card]').length,
  availableCards: document.querySelectorAll('[data-attraction-available]').length,
}));
snapshot = await snap(page);
check('painel lista construídas e catálogo com fila/espera/satisfação',
  panelInfo.builtCards === 4 && panelInfo.availableCards === 13
  && panelInfo.text.includes('fila') && panelInfo.text.includes('espera')
  && panelInfo.text.includes('diversidade'),
  `${panelInfo.builtCards} construídas, ${panelInfo.availableCards} no catálogo`);
await shot(page, 'etapa14-painel-entretenimento.png');

// 5) Melhorar a atração: nível + especial próprio (nova sala do cinema).
const upgradeResult = await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  const cinema = api.state.stores.find((s) => s.typeId === 'cinema');
  api.selectStore(cinema.id);
  const level = api.upgradeStoreLevel();
  const special = api.buySpecial('cinema-novas-salas');
  const report = api.entertainmentReport();
  const built = report.built.find((a) => a.storeId === cinema.id);
  return {
    levelOk: level.ok, specialOk: special.ok,
    capacity: built.sessionCapacity, specials: cinema.specialUpgrades,
  };
});
check('especial próprio do cinema comprado e capacidade da sessão sobe',
  upgradeResult.levelOk && upgradeResult.specialOk
  && upgradeResult.capacity > 64
  && upgradeResult.specials.includes('cinema-novas-salas'),
  `capacidade ${Math.round(upgradeResult.capacity)}`);

// 6) Evento: iniciar Semana de Cinema pela aba de eventos.
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openEntertainment('eventos'));
await page.waitForTimeout(900);
const eventCards = await page.evaluate(
  () => document.querySelectorAll('[data-event-card]').length,
);
check('aba de eventos lista os 7 eventos com custo/objetivo/recompensa',
  eventCards === 7, `${eventCards} eventos`);
const trafficBefore = await page.evaluate(
  () => window.__SHOPPING_EMPIRE__.economyReport().footTrafficPerMin,
);
await page.evaluate(
  () => document.querySelector('[data-start-event="semana-cinema"]').click(),
);
await page.waitForTimeout(1200);
const eventState = await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  return {
    active: api.state.entertainment.activeEvent,
    bannerVisible: !document.querySelector('[data-event-banner]').hidden,
    bannerText: document.querySelector('[data-event-banner]')?.textContent ?? '',
    traffic: api.economyReport().footTrafficPerMin,
    panelText: document.querySelector('[data-panel-body]')?.textContent ?? '',
  };
});
check('evento ativo com banner, objetivo e fluxo maior',
  Boolean(eventState.active) && eventState.active.id === 'semana-cinema'
  && eventState.bannerVisible
  && eventState.bannerText.includes('Semana de Cinema')
  && eventState.traffic > trafficBefore
  && eventState.panelText.includes('acontecendo agora'),
  `fluxo ${trafficBefore.toFixed(1)} -> ${eventState.traffic.toFixed(1)}/min`);
await page.evaluate(() => {
  window.__SHOPPING_EMPIRE__.camera.focusOn(8, -14, 62);
  window.__SHOPPING_EMPIRE__.advanceScene(8);
});
await page.waitForTimeout(800);
await shot(page, 'etapa14-evento-ativo.png');

// 7) Objetivo do evento progride com o tick econômico real.
const progressBefore = await page.evaluate(
  () => window.__SHOPPING_EMPIRE__.entertainmentReport().events.active.progress,
);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.advanceEconomy(5 * 60000));
await page.waitForTimeout(800);
const progressAfter = await page.evaluate(
  () => window.__SHOPPING_EMPIRE__.entertainmentReport().events.active.progress,
);
check('objetivo do evento progride com visitantes reais das atrações',
  progressAfter > progressBefore,
  `${Math.round(progressBefore)} -> ${Math.round(progressAfter)}`);

// 8) Persistência: recarregar mantém atrações, especial e evento ativo.
await page.evaluate(() => {
  // força o autosave imediato pelo tick
  window.__SHOPPING_EMPIRE__.advanceEconomy(1000);
});
await page.waitForTimeout(12000);
await page.reload();
await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
await page.waitForTimeout(2500);
snapshot = await snap(page);
const persistedCinema = snapshot.stores.find((s) => s.typeId === 'cinema');
check('persistência após recarregar (atrações, especial, evento, save v13)',
  snapshot.entertainment.built.length === 4
  && persistedCinema?.specialUpgrades.includes('cinema-novas-salas')
  && snapshot.entertainment.events.active?.def.id === 'semana-cinema',
  `save v${await page.evaluate(() => window.__SHOPPING_EMPIRE__.state.version)}`);

// 9) Fluxos anteriores preservados + draw calls com atrações e evento.
const priorFlows = await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  return {
    finance: api.economyReport().totals.netPerMin > 0,
    missions: api.missionsReport().achievements.length >= 56,
    reputation: api.reputationReport().score > 0,
    parking: api.infrastructureReport().parking.capacity > 0,
  };
});
check('fluxos anteriores preservados (finanças/missões/reputação/estacionamento)',
  Object.values(priorFlows).every(Boolean), JSON.stringify(priorFlows));
const drawCalls = await page.evaluate(async () => {
  const api = window.__SHOPPING_EMPIRE__;
  api.overview();
  api.advanceScene(6);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  return api.snapshot().drawCalls ?? null;
});
console.log(`INFO draw calls (complexo com atrações + evento): ${drawCalls ?? 'n/d'}`);
await shot(page, 'etapa14-visao-geral.png');
check('zero erros de console (desktop)', errors.length === 0, errors.join(' | '));
await context.close();

// 10) Mobile: painel de entretenimento legível e clicável.
const mobile = await openGame(
  { width: 390, height: 844 }, { touch: true, seedSave: veteranSave() },
);
await mobile.page.evaluate(() => window.__SHOPPING_EMPIRE__.openEntertainment());
await mobile.page.waitForTimeout(1000);
const mobileInfo = await mobile.page.evaluate(() => {
  const panel = document.querySelector('[data-panel]');
  return {
    panelVisible: panel && !panel.hidden,
    builtCards: document.querySelectorAll('[data-attraction-available]').length,
    bottomButtons: document.querySelectorAll('.hud-bottom .action-button').length,
  };
});
check('mobile: painel de entretenimento abre e barra inferior intacta (6 ações)',
  mobileInfo.panelVisible && mobileInfo.builtCards === 13
  && mobileInfo.bottomButtons === 6,
  JSON.stringify(mobileInfo));
await shot(mobile.page, 'etapa14-mobile.png');
check('zero erros de console (mobile)', mobile.errors.length === 0,
  mobile.errors.join(' | '));
await mobile.context.close();

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} falha(s): ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 14 verificada: todas as checagens passaram.');
