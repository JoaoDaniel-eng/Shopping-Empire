// Verificação headless da Etapa 18 (expansão comercial) sobre o arquivo
// único: catálogo avançado (busca/filtro/ordenação), construir lojas novas
// de portes diferentes e uma âncora pela interface com escolha de contrato,
// assinar contrato no painel da loja, painel de setores comerciais batendo
// com a economia, persistência após recarregar, draw calls nas vistas do
// polimento (entrada/overview), mobile e zero erros de console.
// Uso: npm run build:single && node scripts/verify-etapa18.mjs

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

/** Save desenvolvido: setores abertos, nível/reputação altos, lojas variadas. */
function developedSave() {
  const state = createInitialState();
  state.settings.quality = 'media';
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
  sanitizeAdministrationState(state, null, Date.now());
  return JSON.parse(JSON.stringify(state));
}

// ── 1) Catálogo avançado + construção de portes diferentes + âncora ────────
if (runSection('catalogo')) {
  const { context, page, errors } = await openGame(
    { width: 1280, height: 800 }, { seedSave: developedSave() },
  );
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.setQuality('baixa'));
  let snapshot = await snap(page);
  check('save desenvolvido abre com 13 lojas e setores comerciais',
    snapshot.stores.length === 13 && snapshot.commercial.sectors.length === 8,
    `${snapshot.stores.length} lojas`);

  await page.click('[data-action="construir"]');
  await page.waitForSelector('[data-build-search]');
  const cardCount = await page.evaluate(
    () => document.querySelectorAll('[data-store-card]').length,
  );
  check('catálogo mostra os 44 estabelecimentos', cardCount === 44, `${cardCount} cards`);

  // Busca por marca.
  await page.fill('[data-build-search]', 'vale verde');
  await page.waitForTimeout(500);
  const searchCards = await page.evaluate(
    () => [...document.querySelectorAll('[data-store-card]')].map((el) => el.dataset.storeCard),
  );
  check('busca por marca encontra a âncora',
    searchCards.length === 1 && searchCards[0] === 'supermercado',
    searchCards.join(','));
  await page.fill('[data-build-search]', '');

  // Filtro por porte: âncoras.
  await page.selectOption('[data-build-size]', 'ancora');
  await page.waitForTimeout(500);
  const anchorCards = await page.evaluate(
    () => document.querySelectorAll('[data-store-card]').length,
  );
  check('filtro de porte mostra as 5 âncoras', anchorCards === 5, `${anchorCards} cards`);
  await shot(page, 'etapa18-catalogo-filtros.png');

  // Ordenação por potencial: primeiro card tem potencial >= último.
  await page.selectOption('[data-build-size]', 'todos');
  await page.selectOption('[data-build-sort]', 'potencial');
  await page.waitForTimeout(500);
  const potentials = await page.evaluate(() => [...document.querySelectorAll('.build-commercial-line')]
    .map((el) => Number(el.textContent.match(/potencial (\d+)/)?.[1] ?? 0)));
  check('ordenação por potencial decrescente',
    potentials.length === 44 && potentials[0] >= potentials[potentials.length - 1],
    `${potentials[0]} → ${potentials[potentials.length - 1]}`);

  // Construir loja nova pequena (barbearia) pela interface.
  await page.fill('[data-build-search]', 'barbearia');
  await page.waitForSelector('[data-choose-store="barbearia"]:not([disabled])');
  await page.click('[data-choose-store="barbearia"]');
  await page.waitForSelector('[data-placement-confirm]:not([disabled])');
  await page.click('[data-placement-confirm]');
  await page.waitForTimeout(1000);
  snapshot = await snap(page);
  check('loja nova pequena construída pela interface',
    snapshot.stores.some((s) => s.typeId === 'barbearia'),
    `${snapshot.stores.length} lojas`);

  // Construir loja grande (esportivos) — exige setor/andar.
  await page.click('[data-action="construir"]');
  await page.fill('[data-build-search]', 'ritmo livre');
  await page.waitForSelector('[data-choose-store="esportivos"]:not([disabled])');
  await page.click('[data-choose-store="esportivos"]');
  await page.waitForSelector('[data-placement-confirm]:not([disabled])');
  const placementText = await page.textContent('[data-placement]');
  check('prévia da loja grande mostra marca e custo',
    /Ritmo Livre/.test(placementText), placementText.trim().slice(0, 90));
  await page.click('[data-placement-confirm]');
  await page.waitForTimeout(1000);
  snapshot = await snap(page);
  const esportivos = snapshot.stores.find((s) => s.typeId === 'esportivos');
  check('loja grande construída em setor desbloqueado',
    Boolean(esportivos) && esportivos.lotId !== 'lote-2',
    esportivos?.lotId);

  // Âncora com escolha de contrato antes de posicionar.
  await page.click('[data-action="construir"]');
  await page.fill('[data-build-search]', 'supermercado');
  await page.waitForSelector('[data-choose-store="supermercado"]:not([disabled])');
  await page.click('[data-choose-store="supermercado"]');
  await page.waitForSelector('[data-contract-choice="participacao-vendas"]');
  const contractText = await page.textContent('[data-panel-body]');
  check('escolha de contrato da âncora com projeção honesta',
    /Contrato com Mercado Vale Verde/.test(contractText)
    && /Projeção honesta/.test(contractText)
    && /Aluguel garantido/.test(contractText)
    && /Parceria comercial/.test(contractText));
  await shot(page, 'etapa18-contrato-prestigio.png');
  const ledgerBefore = (await snap(page)).economy.ledger;
  await page.click('[data-contract-choice="participacao-vendas"]');
  await page.waitForSelector('[data-placement-confirm]:not([disabled])');
  await page.click('[data-placement-confirm]');
  await page.waitForTimeout(1200);
  snapshot = await snap(page);
  const mercado = snapshot.stores.find((s) => s.typeId === 'supermercado');
  check('âncora construída com contrato ativo',
    Boolean(mercado?.contract?.optionId === 'participacao-vendas')
    && snapshot.commercial.anchorCount === 1
    && snapshot.commercial.activeContracts >= 1,
    `âncoras ${snapshot.commercial.anchorCount}, contratos ${snapshot.commercial.activeContracts}`);
  const constructionSpent = snapshot.economy.ledger.totalConstruction
    - ledgerBefore.totalConstruction;
  const contractSpent = snapshot.economy.ledger.totalContractFees
    - (ledgerBefore.totalContractFees ?? 0);
  check('custo total da âncora = obra + instalação do contrato no livro-caixa',
    constructionSpent === 90000 && contractSpent === 1800,
    `obra ${constructionSpent} + instalação ${contractSpent}`);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(39, 0, 62));
  await page.waitForTimeout(1600);
  await shot(page, 'etapa18-ancora.png');
  const storePanelEarly = await page.evaluate(() => {
    const el = document.querySelector('[data-store-commercial]');
    return Boolean(el && /Mercado Vale Verde/.test(el.textContent)
      && /Contrato ativo/.test(el.textContent));
  });
  check('painel da âncora mostra marca, prestígio e contrato ativo', storePanelEarly);
  await page.click('[data-close]').catch(() => {});
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
  await page.waitForTimeout(2000);
  await shot(page, 'etapa18-lojas-novas-mapa.png');

  // Painel de setores comerciais batendo com o snapshot.
  await page.click('[data-action="construir"]');
  await page.waitForSelector('[data-commercial-open]');
  await page.click('[data-commercial-open]');
  await page.waitForSelector('[data-commercial-sector="moda"]');
  const sectorCards = await page.evaluate(
    () => document.querySelectorAll('[data-commercial-sector]').length,
  );
  snapshot = await snap(page);
  const modaText = await page.textContent('[data-commercial-sector="moda"]');
  const moda = snapshot.commercial.sectors.find((s) => s.category === 'moda');
  check('painel de setores: 8 categorias com indicadores da economia',
    sectorCards === 8 && modaText.includes(`${moda.stores} loja(s)`),
    `moda ${moda.stores} lojas, desenvolvimento ${moda.development}/100`);
  await page.evaluate(() => {
    document.querySelector('[data-panel]').scrollTop = 0;
  });
  await page.waitForTimeout(400);
  await shot(page, 'etapa18-setores.png');

  // Persistência: recarregar mantém âncora, contrato e lojas novas.
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(1800);
  snapshot = await snap(page);
  check('persistência após recarregar (âncora + contrato + lojas novas)',
    snapshot.stores.some((s) => s.typeId === 'supermercado' && s.contract)
    && snapshot.stores.some((s) => s.typeId === 'barbearia')
    && snapshot.stores.some((s) => s.typeId === 'esportivos'),
    `${snapshot.stores.length} lojas`);
  check('zero erros de console (catálogo/construção)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── 2) Draw calls nas vistas do polimento (veterano) ───────────────────────
if (runSection('performance')) {
  const { context, page, errors } = await openGame(
    { width: 1280, height: 800 }, { seedSave: developedSave() },
  );
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.setQuality('alta'));
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 15, 58));
  await page.waitForTimeout(2200);
  const entrance = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  console.log(`PERF entrada: ${entrance.drawCalls} draw calls · ${entrance.renderedTriangles} triângulos`);
  console.log(`PERF entrada por camada: ${JSON.stringify(entrance.byLayer)}`);
  check('draw calls da entrada sem regressão feia (polimento: 2.684)',
    entrance.drawCalls < 3400, `${entrance.drawCalls} draw calls`);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
  await page.waitForFunction(
    () => window.__SHOPPING_EMPIRE__.sceneProfile().cameraDistance > 80,
    null, { timeout: 90000 },
  ).catch(() => {});
  await page.waitForTimeout(1200);
  const overview = await page.evaluate(() => window.__SHOPPING_EMPIRE__.sceneProfile());
  console.log(`PERF visão geral: ${overview.drawCalls} draw calls · ${overview.renderedTriangles} triângulos · distância ${Math.round(overview.cameraDistance)}`);
  console.log(`PERF visão geral por camada: ${JSON.stringify(overview.byLayer)}`);
  check('draw calls da visão geral sem regressão feia (polimento: 1.632)',
    overview.drawCalls < 2600, `${overview.drawCalls} draw calls`);
  check('zero erros de console (performance)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── 3) Mobile: catálogo avançado legível e clicável ────────────────────────
if (runSection('mobile')) {
  const { context, page, errors } = await openGame(
    { width: 390, height: 844 }, { touch: true, seedSave: developedSave() },
  );
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.setQuality('baixa'));
  await page.tap('[data-action="construir"]');
  await page.waitForSelector('[data-build-search]');
  await page.fill('[data-build-search]', 'joalheria');
  await page.waitForTimeout(600);
  const cards = await page.evaluate(
    () => [...document.querySelectorAll('[data-store-card]')].map((el) => el.dataset.storeCard),
  );
  check('mobile: busca filtra o catálogo', cards.length === 1 && cards[0] === 'joalheria',
    cards.join(','));
  check('mobile: sem rolagem lateral',
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await shot(page, 'etapa18-mobile.png');
  await page.tap('[data-choose-store="joalheria"]');
  await page.waitForSelector('[data-contract-choice="aluguel-garantido"]');
  check('mobile: contrato da marca de prestígio abre legível',
    await page.isVisible('[data-contract-choice="aluguel-garantido"]'));
  await page.tap('[data-contract-cancel]');
  await page.waitForTimeout(600);
  const snapshot = await snap(page);
  check('mobile: cancelar contrato não cobra nem constrói',
    !snapshot.stores.some((s) => s.typeId === 'joalheria'));
  check('zero erros de console (mobile)', errors.length === 0, errors.join(' | '));
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} verificação(ões) falharam: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 18 verificada: catálogo, portes, âncora, contrato, setores, persistência, performance e mobile.');
