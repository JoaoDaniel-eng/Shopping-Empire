// Verificação headless do Prompt 10 (ganhos offline) sobre o arquivo único
// shopping-empire.html: retorno após 1h com painel e coleta única, retorno
// após 9h com teto de 2h, fechar sem coletar e reabrir com a mesma
// recompensa, melhorias offline compráveis no painel financeiro, retorno
// com teto já ampliado, aba em segundo plano, mobile e zero erros de
// console. A ausência é simulada pelo marco de último acesso do save
// semeado (sem botão na interface). Capturas em screenshots/prompt10-*.png.
// Uso: npm run build:single && node scripts/verify-prompt10.mjs

import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/state/gameState.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const gameFile = join(root, 'shopping-empire.html');
if (!existsSync(gameFile)) {
  console.error('shopping-empire.html não encontrado. Rode antes: npm run build:single');
  process.exit(1);
}

const HOUR = 3600000;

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

/** Save semeado com ausência simulada (último acesso no passado). */
function seedWithAbsence(absenceMs, { capLevel = 0 } = {}) {
  const state = createInitialState();
  const lastAccess = Date.now() - absenceMs;
  state.offline.lastAccessAt = lastAccess;
  state.offline.capLevel = capLevel;
  state.economy.lastSeenAt = lastAccess;
  state.economy.lastAccrualAt = lastAccess;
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
const snap = (page) => page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());

// ── Desktop: retorno após 1h, coleta única, melhorias compráveis ────────────
{
  const { context, page, errors } = await openGame(
    { width: 1440, height: 900 }, { seedSave: seedWithAbsence(HOUR) },
  );
  const before = await snap(page);
  check('retorno 1h: painel de retorno aberto com pendente',
    before.offlineReturnOpen === true && before.offline.pending?.net > 0,
    `pendente R$ ${before.offline.pending?.net}`);
  const panelText = await page.textContent('[data-offline-return]');
  check('painel: decomposição completa (tempo, receita, despesas, eficiência)',
    panelText.includes('Bem-vindo de volta')
    && panelText.includes('Tempo ausente')
    && panelText.includes('Tempo contabilizado')
    && panelText.includes('Receita das lojas')
    && panelText.includes('Despesas descontadas')
    && panelText.includes('Ajuste de eficiência (55%')
    && panelText.includes('Lucro final a coletar'));
  await shot(page, 'prompt10-retorno.png');

  const moneyBefore = before.money;
  const pendingNet = before.offline.pending.net;
  await page.click('[data-offline-collect-main]');
  await page.waitForTimeout(700);
  const afterCollect = await snap(page);
  check('coletar: painel fecha, saldo sobe o valor pendente, coleta registrada',
    afterCollect.offlineReturnOpen === false
    && afterCollect.offline.pending === null
    && afterCollect.offline.collections === 1
    && Math.abs(afterCollect.money - moneyBefore - pendingNet) < 120,
    `${moneyBefore} → ${afterCollect.money} (pendente ${pendingNet})`);

  const secondCollect = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.collectOffline(),
  );
  const afterSecond = await snap(page);
  check('coletar de novo não duplica',
    secondCollect.ok === false
    && Math.abs(afterSecond.money - afterCollect.money) < 120);

  // Melhorias offline no painel financeiro.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.openFinance());
  await page.waitForTimeout(500);
  const financeText = await page.textContent('[data-panel-body]');
  check('financeiro: seção de ganhos offline com trilhas e eficiência',
    financeText.includes('Ganhos offline')
    && financeText.includes('Tempo máximo de ausência')
    && financeText.includes('Eficiência operacional')
    && financeText.includes('Eficiência offline atual: 55%'));
  await page.evaluate(() => {
    document.querySelector('[data-offline-buy="cap"]')
      ?.scrollIntoView({ block: 'center' });
  });
  await page.waitForTimeout(400);
  await shot(page, 'prompt10-melhorias.png');
  const moneyBeforeBuy = (await snap(page)).money;
  await page.click('[data-offline-buy="cap"]', { force: true });
  await page.waitForTimeout(600);
  const afterCapBuy = await snap(page);
  check('comprar teto: 2h → 4h cobrando R$ 5.000',
    afterCapBuy.offline.capLevel === 1 && afterCapBuy.offline.capHours === 4
    && Math.abs(moneyBeforeBuy - afterCapBuy.money - 5000) < 120,
    `${moneyBeforeBuy} → ${afterCapBuy.money}`);
  await page.click('[data-offline-buy="efficiency"]', { force: true });
  await page.waitForTimeout(600);
  const afterEffBuy = await snap(page);
  check('comprar eficiência: nível 1, eficiência 59%',
    afterEffBuy.offline.efficiencyLevel === 1
    && Math.abs(afterEffBuy.offline.efficiency - 0.59) < 0.001,
    `${afterEffBuy.offline.efficiency}`);

  // Fluxos anteriores: conquista de retorno nas missões.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.openMissions('conquistas'));
  await page.waitForTimeout(500);
  const missionsText = await page.textContent('[data-panel-body]');
  check('conquistas de ganhos offline no painel de missões',
    missionsText.includes('Ganhos offline')
    && missionsText.includes('Bem-vindo de volta'));

  // Recarregar logo depois: sem painel, teto comprado persiste.
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  const reloaded = await snap(page);
  check('recarregar: sem painel novo, melhorias persistem',
    reloaded.offlineReturnOpen === false
    && reloaded.offline.capHours === 4
    && reloaded.offline.efficiencyLevel === 1
    && reloaded.offline.collections === 1);
  check('desktop 1h: zero erros de console', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Desktop: 9h fora com teto de 2h; fechar sem coletar mantém a recompensa ─
{
  const { context, page, errors } = await openGame(
    { width: 1440, height: 900 }, { seedSave: seedWithAbsence(9 * HOUR) },
  );
  const before = await snap(page);
  const panelText = await page.textContent('[data-offline-return]');
  check('retorno 9h: painel diz que contabilizou o teto de 2h',
    before.offlineReturnOpen === true
    && before.offline.pending?.capped === true
    && before.offline.pending?.countedMs === 2 * HOUR
    && panelText.includes('contabilizamos 2h'));
  await shot(page, 'prompt10-teto.png');
  const pendingNet = before.offline.pending.net;
  const pendingId = before.offline.pending.id;

  // "Coletar depois" + recarregar = mesma recompensa esperando.
  await page.click('[data-offline-later]');
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  const reopened = await snap(page);
  check('fechar sem coletar: mesma recompensa ao reabrir, sem somar',
    reopened.offlineReturnOpen === true
    && reopened.offline.pending?.id === pendingId
    && Math.abs(reopened.offline.pending.net - pendingNet) < 0.01,
    `R$ ${pendingNet}`);
  await page.click('[data-offline-collect-main]');
  await page.waitForTimeout(600);
  const collected = await snap(page);
  check('coleta após reabrir credita uma vez',
    collected.offline.collections === 1 && collected.offline.pending === null);
  check('desktop 9h: zero erros de console', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Desktop: retorno com teto já ampliado (4h) ──────────────────────────────
{
  const { context, page, errors } = await openGame(
    { width: 1440, height: 900 },
    { seedSave: seedWithAbsence(9 * HOUR, { capLevel: 1 }) },
  );
  const before = await snap(page);
  check('teto ampliado: 9h fora contabiliza 4h',
    before.offline.pending?.countedMs === 4 * HOUR
    && before.offline.pending?.capHours === 4);
  await page.click('[data-offline-collect-main]');
  await page.waitForTimeout(500);
  check('desktop teto ampliado: zero erros de console',
    errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Aba em segundo plano: tick não credita escondido; retorno curto tem carência
{
  const { context, page, errors } = await openGame({ width: 1280, height: 800 });
  const other = await context.newPage();
  await other.goto('about:blank');
  await other.bringToFront();
  await page.waitForTimeout(2600);
  const hiddenState = await page.evaluate(() => ({
    hidden: document.hidden,
    money: window.__SHOPPING_EMPIRE__.state.stats.money,
  }));
  await page.bringToFront();
  await page.waitForTimeout(900);
  const back = await snap(page);
  check('segundo plano curto: carência sem painel offline',
    back.offlineReturnOpen === false && back.offline.pending === null,
    `hidden=${hiddenState.hidden}`);
  // Ausência longa em segundo plano pela mesma regra (gancho de teste).
  const simulated = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.simulateOfflineAbsence(30 * 60000),
  );
  const simSnap = await snap(page);
  check('segundo plano longo: vira recompensa offline com eficiência reduzida',
    simulated.status === 'pending' && simSnap.offlineReturnOpen === true
    && simSnap.offline.pending.efficiency < 1);
  await page.click('[data-offline-collect-main]');
  await page.waitForTimeout(500);
  check('segundo plano: zero erros de console', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Mobile: painel de retorno legível e coletável por toque ─────────────────
{
  const { context, page, errors } = await openGame(
    { width: 390, height: 844 },
    { touch: true, seedSave: seedWithAbsence(HOUR) },
  );
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    panelVisible: !document.querySelector('[data-offline-return]').hidden,
  }));
  check('mobile: painel de retorno legível sem rolagem lateral',
    layout.panelVisible && layout.scrollWidth <= layout.innerWidth + 1,
    JSON.stringify(layout));
  await shot(page, 'prompt10-mobile.png');
  await page.tap('[data-offline-collect-main]');
  await page.waitForTimeout(700);
  const after = await snap(page);
  check('mobile: coleta por toque funciona',
    after.offlineReturnOpen === false && after.offline.collections === 1);
  check('mobile: zero erros de console', errors.length === 0, errors.join(' | '));
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} falha(s): ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nPrompt 10 verificado: todos os checks passaram.');
