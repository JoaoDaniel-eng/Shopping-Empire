// Verificação headless da Etapa 24 (concorrência e mercado regional):
// Central de Mercado pelo botão Mercado, abas, campanha lançada pela
// interface, prêmio resgatável quando vencendo, persistência, mobile e
// zero erros de console.
// Uso: npm run build:single && node scripts/verify-etapa24.mjs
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

// ── Desktop: Central de Mercado, abas, campanha e prêmio pela interface ──
{
  const { context, page, errors } = await openGame({ width: 1280, height: 860 });
  const version = await page.evaluate(() => window.__SHOPPING_EMPIRE__.version);
  check('versão 0.24.0', version.startsWith('0.24.0'), version);

  await page.click('[data-action="mercado"]');
  await page.waitForTimeout(700);
  const panelText = await page.evaluate(
    () => document.querySelector('.panel')?.textContent ?? '',
  );
  check('Central de Mercado abre pelo botão',
    panelText.includes('Central de Mercado') && panelText.includes('Participação de mercado'));
  const report = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.competitionReport(),
  );
  check('seis concorrentes e participação somando 100%',
    report.rivals.length === 6
      && Math.abs(report.flow.sharePercent
        + report.rivals.reduce((s, r) => s + r.sharePercent, 0) - 100) < 0.6,
    `você ${report.flow.sharePercent}% · ${report.ranking.playerPosition}º · fator ${report.flow.factor}`);
  await shot(page, 'etapa24-central-mercado.png');

  await page.click('[data-competition-tab="concorrentes"]');
  await page.waitForTimeout(600);
  const rivalsText = await page.evaluate(
    () => document.querySelector('.panel')?.textContent ?? '',
  );
  check('aba Concorrentes com mapa e perfis',
    rivalsText.includes('Mapa regional') && rivalsText.includes('Reserva Boulevard')
      && rivalsText.includes('Galeria Popular'));
  await shot(page, 'etapa24-concorrentes.png');

  await page.click('[data-competition-tab="ranking"]');
  await page.waitForTimeout(600);
  const rankingText = await page.evaluate(
    () => document.querySelector('.panel')?.textContent ?? '',
  );
  check('aba Ranking com eventos competitivos',
    rankingText.includes('Ranking regional')
      && rankingText.includes('Melhor shopping da região'));
  const claimable = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('[data-competition-claim]')]
      .find((b) => !b.disabled);
    return btn?.dataset.competitionClaim ?? null;
  });
  if (claimable) {
    const awardBefore = await page.evaluate(
      () => window.__SHOPPING_EMPIRE__.state.competition.stats.awardMoney ?? 0,
    );
    await page.click(`[data-competition-claim="${claimable}"]`, { force: true });
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => ({
      awardMoney: window.__SHOPPING_EMPIRE__.state.competition.stats.awardMoney ?? 0,
      awards: window.__SHOPPING_EMPIRE__.state.competition.stats.awardsWon,
    }));
    check('prêmio regional resgatado pela interface',
      after.awardMoney > awardBefore && after.awards === 1,
      `+R$ ${Math.round(after.awardMoney - awardBefore)}`);
  } else {
    check('prêmio regional resgatado pela interface', false, 'nenhum evento vencível');
  }
  await shot(page, 'etapa24-ranking.png');

  await page.click('[data-competition-tab="oportunidades"]');
  await page.waitForTimeout(600);
  const oppText = await page.evaluate(
    () => document.querySelector('.panel')?.textContent ?? '',
  );
  check('aba Oportunidades com marcas e campanhas',
    oppText.includes('Marcas disputadas')
      && oppText.includes('Campanhas competitivas'));
  const costsBefore = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.state.economy.totalCompetitionCosts ?? 0,
  );
  await page.waitForTimeout(2500); // ticks rodando: botão não pode desanexar
  await page.click('[data-competition-campaign="semana-descontos"]', { force: true });
  await page.waitForTimeout(700);
  const campaign = await page.evaluate(() => ({
    costs: window.__SHOPPING_EMPIRE__.state.economy.totalCompetitionCosts ?? 0,
    active: window.__SHOPPING_EMPIRE__.state.competition.campaigns.active
      .map((c) => c.id),
    share: window.__SHOPPING_EMPIRE__.competitionReport().flow.sharePercent,
  }));
  check('campanha competitiva lançada pela interface, cobrada uma vez',
    campaign.active.includes('semana-descontos')
      && campaign.costs - costsBefore === 2600,
    `participação ${campaign.share}%`);
  await shot(page, 'etapa24-oportunidades.png');

  await page.click('[data-competition-tab="relatorios"]');
  await page.waitForTimeout(600);
  const reportsText = await page.evaluate(
    () => document.querySelector('.panel')?.textContent ?? '',
  );
  check('aba Relatórios com histórico e troféus',
    reportsText.includes('Evolução da participação')
      && reportsText.includes('Troféus regionais'));

  // Persistência: recarregar mantém campanha e prêmio.
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const persisted = await page.evaluate(() => ({
    active: window.__SHOPPING_EMPIRE__.state.competition.campaigns.active.length,
    awards: window.__SHOPPING_EMPIRE__.state.competition.stats.awardsWon,
    version: window.__SHOPPING_EMPIRE__.state.version,
  }));
  check('persistência após recarregar (save v23)',
    persisted.active >= 1 && persisted.awards === 1 && persisted.version === 23,
    JSON.stringify(persisted));
  check('zero erros de console (desktop)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Mobile: botão Mercado tocável, painel sem rolagem lateral ────────────
{
  const { context, page, errors } = await openGame(
    { width: 390, height: 844 }, { touch: true },
  );
  await page.tap('[data-action="mercado"]');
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
  check('mobile: Central de Mercado abre no toque',
    mobile.open && mobile.text.includes('Central de Mercado'));
  check('mobile: sem rolagem lateral',
    mobile.scrollWidth <= mobile.innerWidth + 1,
    `${mobile.scrollWidth} <= ${mobile.innerWidth}`);
  await page.tap('[data-competition-tab="concorrentes"]');
  await page.waitForTimeout(600);
  await shot(page, 'etapa24-mobile.png');
  check('zero erros de console (mobile)', errors.length === 0, errors.join(' | '));
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} falha(s): ${failures.join(', ')}`);
  process.exit(1);
}
console.log('\nEtapa 24 verificada: Central de Mercado, campanha, prêmio, persistência e mobile OK.');
