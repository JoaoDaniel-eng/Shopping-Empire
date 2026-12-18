// Verificação headless do Prompt 09 (reputação e satisfação) sobre o
// arquivo único shopping-empire.html: painel de reputação com fatores,
// melhorar o shopping e ver reputação/popularidade responderem, subir de
// categoria com aviso e decoração aparecendo no mapa, avaliação de loja,
// persistência após recarregar, shopping desenvolvido semeado, mobile e
// zero erros de console. Capturas em screenshots/prompt09-*.png.
// Uso: npm run build:single && node scripts/verify-prompt09.mjs

import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { LOTS, STORE_CATALOG, storeDefById } from '../src/data/catalog.js';
import { MANAGER_CANDIDATES } from '../src/data/staffConfig.js';
import { specialsForCategory } from '../src/data/upgradesConfig.js';
import { createInitialState } from '../src/state/gameState.js';
import { baseRoster } from '../src/systems/staff.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const gameFile = join(root, 'shopping-empire.html');
if (!existsSync(gameFile)) {
  console.error('shopping-empire.html não encontrado. Rode antes: npm run build:single');
  process.exit(1);
}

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

/** Save de shopping desenvolvido (complexo) para painel/decorações. */
function developedSeed() {
  const state = createInitialState();
  state.stats.money = 400000;
  state.stats.mallLevel = 8;
  state.expansionsUnlocked = [
    'expansao-oeste', 'expansao-leste', 'expansao-norte',
    'expansao-noroeste', 'expansao-nordeste',
  ];
  const used = new Set();
  state.stores = STORE_CATALOG.map((def, index) => {
    const lot = def.id === 'cafeteria'
      ? LOTS.find((l) => l.id === 'lote-cafe')
      : LOTS.find((l) => !used.has(l.id));
    used.add(lot.id);
    const id = def.id === 'cafeteria' ? 'cafe-aurora' : def.id;
    const roles = ['atendente', 'atendente', 'vendedor', 'vendedor', 'caixa', 'caixa', 'supervisor'];
    const staff = roles.map((role, i) => ({
      id: `${id}-f${i}`, name: `Equipe ${i + 1}`, role, level: 3,
    }));
    // Só 4 gerentes nomeados existem: as outras lojas têm supervisor.
    if (index < MANAGER_CANDIDATES.length) {
      const manager = MANAGER_CANDIDATES[index];
      staff.push({
        id: `${id}-gerente`, name: manager.name, role: 'gerente',
        level: 3, managerId: manager.id,
      });
    }
    return {
      id, typeId: def.id, lotId: lot.id, level: 7, employees: staff.length,
      staff,
      specialUpgrades: specialsForCategory(def.category).slice(0, 2).map((s) => s.id),
      floor: 0, builtAt: null,
    };
  });
  state.reputation = {
    score: 89, target: 89, peakCategoryIndex: 5,
    decorations: [
      'bandeiras-da-praca', 'iluminacao-festiva', 'fonte-dourada',
      'arco-festivo', 'monumento-estrela',
    ],
    notified: {
      satisfaction: [70, 80, 90], popularity: [25, 50, 75, 90],
      storeRatings: {},
    },
    lastSyncAt: Date.now(),
  };
  state.stats.reputation = 89;
  return state;
}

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
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto(`file://${gameFile}`);
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 20000 });
  await page.waitForTimeout(1800);
  return { context, page, errors };
}

const shot = (page, name) => page.screenshot({ path: join(root, 'screenshots', name) });

// ── Desktop: partida nova ────────────────────────────────────────────────────
{
  const { context, page, errors } = await openGame({ width: 1440, height: 900 });
  const snap = await page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
  check('início: reputação Local 15–30', snap.reputation.score >= 15
    && snap.reputation.score <= 30 && snap.reputation.categoryId === 'local',
  `${snap.reputation.score} ${snap.reputation.category}`);
  check('início: bandeiras da praça visíveis',
    snap.reputationDecorations['bandeiras-da-praca'] === true);
  check('início: popularidade aprox. neutra no fluxo',
    Math.abs(snap.reputation.trafficPercent) < 3,
    `${snap.reputation.trafficPercent}%`);

  const hudText = await page.textContent('[data-reputation-open]');
  check('HUD mostra pontuação e categoria', /2\d\/100/.test(hudText)
    && hudText.includes('Local'), hudText.trim());

  await page.click('[data-reputation-open]');
  await page.waitForTimeout(600);
  const panelText = await page.textContent('[data-panel-body]');
  check('painel: fatores, satisfação, popularidade e dicas',
    panelText.includes('O que forma a reputação')
    && panelText.includes('Satisfação dos visitantes')
    && panelText.includes('Popularidade')
    && panelText.includes('O que melhorar')
    && panelText.includes('Avaliação das lojas')
    && panelText.includes('Categorias e desbloqueios'));
  await shot(page, 'prompt09-painel-inicio.png');

  // Melhorar de verdade: construir as outras 4 lojas da praça.
  const before = await page.evaluate(() => window.__SHOPPING_EMPIRE__.reputationReport());
  await page.evaluate(() => {
    const game = window.__SHOPPING_EMPIRE__;
    game.state.stats.money = 200000;
    for (const typeId of ['sorveteria', 'hamburgueria', 'restaurante', 'roupas']) {
      game.startPlacement(typeId);
      game.confirmPlacement();
    }
  });
  await page.waitForTimeout(800);
  const after = await page.evaluate(() => window.__SHOPPING_EMPIRE__.reputationReport());
  check('construir sobe o alvo de reputação', after.target > before.target + 8,
    `${before.target} → ${after.target}`);
  check('construir sobe popularidade/fluxo',
    after.popularity.score > before.popularity.score
    && after.popularity.trafficPercent > before.popularity.trafficPercent,
    `${before.popularity.score} → ${after.popularity.score}`);

  // Suavização em tempo de jogo: adianta o relógio de sincronização e
  // espera o tick — a pontuação caminha até cruzar Popular (35), com
  // aviso e decoração de iluminação festiva aparecendo.
  await page.evaluate(() => {
    // Registra todos os toasts exibidos (a fila é discreta e o aviso de
    // categoria pode expirar antes da leitura em renderização lenta).
    window.__toastHistory = [];
    const toast = document.querySelector('[data-toast]');
    new MutationObserver(() => {
      if (!toast.hidden && toast.textContent) {
        window.__toastHistory.push(toast.textContent);
      }
    }).observe(toast, { attributes: true, childList: true, characterData: true, subtree: true });
    const game = window.__SHOPPING_EMPIRE__;
    game.state.reputation.score = 34.4;
    game.state.reputation.lastSyncAt = Date.now() - 180000;
  });
  await page.waitForFunction(
    () => window.__SHOPPING_EMPIRE__.snapshot().reputation.categoryId === 'popular',
    null, { timeout: 90000 },
  );
  const snap2 = await page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
  check('subiu para Popular com suavização', snap2.reputation.score >= 35,
    `${snap2.reputation.score}`);
  check('decoração Iluminação Festiva visível no mapa',
    snap2.reputationDecorations['iluminacao-festiva'] === true);
  await page.waitForFunction(
    () => (window.__toastHistory ?? []).some((t) => /Popular/.test(t)),
    null, { timeout: 60000 },
  ).catch(() => {});
  const toastText = await page.evaluate(() => (window.__toastHistory ?? [])
    .find((t) => /Popular/.test(t)) ?? '');
  check('aviso discreto de subida de categoria',
    /Popular|Iluminação Festiva|Reputação/.test(toastText), toastText);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.openReputation());
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await shot(page, 'prompt09-decoracao.png');

  // Avaliação da loja no painel dela.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.selectStore('cafe-aurora'));
  await page.waitForTimeout(600);
  const storeText = await page.textContent('[data-panel-body]');
  check('painel da loja mostra avaliação com fatores',
    storeText.includes('Avaliação da loja') && storeText.includes('o que mais pesa'));
  await shot(page, 'prompt09-avaliacao-loja.png');

  // Fluxos anteriores preservados.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.openFinance());
  await page.waitForTimeout(400);
  const financeText = await page.textContent('[data-panel-body]');
  check('painel financeiro consistente com popularidade',
    financeText.includes('Popularidade') && financeText.includes('Fluxo de visitantes'));
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.openMissions('conquistas'));
  await page.waitForTimeout(400);
  const missionsText = await page.textContent('[data-panel-body]');
  check('conquistas de reputação no painel de missões',
    missionsText.includes('Reputação') && missionsText.includes('Nome na praça'));

  // Persistência após recarregar.
  const scoreBefore = snap2.reputation.score;
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  const snap3 = await page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
  check('persistência: pontuação/categoria/decoração após recarregar',
    snap3.reputation.categoryId === 'popular'
    && snap3.reputationDecorations['iluminacao-festiva'] === true
    && Math.abs(snap3.reputation.score - scoreBefore) < 3,
    `${scoreBefore} → ${snap3.reputation.score}`);
  check('desktop: zero erros de console', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Shopping desenvolvido semeado ────────────────────────────────────────────
{
  const { context, page, errors } = await openGame(
    { width: 1440, height: 900 }, { seedSave: developedSeed() },
  );
  const snap = await page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
  check('desenvolvido: Referência comercial e 5 decorações',
    snap.reputation.categoryId === 'referencia'
    && Object.values(snap.reputationDecorations).every(Boolean),
    `${snap.reputation.score} ${snap.reputation.category}`);
  check('desenvolvido: satisfação e popularidade altas',
    snap.reputation.satisfaction >= 85 && snap.reputation.popularity >= 80,
    `satisfação ${snap.reputation.satisfaction}, popularidade ${snap.reputation.popularity}, fluxo +${snap.reputation.trafficPercent}%`);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
  await page.waitForTimeout(1600);
  await shot(page, 'prompt09-mapa-desenvolvido.png');
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.openReputation());
  await page.waitForTimeout(600);
  await shot(page, 'prompt09-painel-desenvolvido.png');
  check('desenvolvido: zero erros de console', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Mobile ───────────────────────────────────────────────────────────────────
{
  const { context, page, errors } = await openGame(
    { width: 390, height: 844 }, { touch: true },
  );
  await page.tap('[data-reputation-open]');
  await page.waitForTimeout(700);
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    panelVisible: !document.querySelector('[data-panel]').hidden,
  }));
  check('mobile: painel de reputação legível sem rolagem lateral',
    overflow.panelVisible && overflow.scrollWidth <= overflow.innerWidth + 1,
    JSON.stringify(overflow));
  await shot(page, 'prompt09-mobile.png');
  check('mobile: zero erros de console', errors.length === 0, errors.join(' | '));
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} falha(s): ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nPrompt 09 verificado: todos os checks passaram.');
