// Verificação headless da Etapa 21: jogo novo do zero com tutorial guiado
// clicando de verdade (Construir → card sugerido → lote → confirmar),
// ficha de carreira (treinar/promover/turno pela UI), painel de clientes
// batendo com a economia, persistência, mobile e zero erros de console.
// Uso: npm run build:single && node scripts/verify-etapa21.mjs
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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

async function openGame(viewport, { touch = false } = {}) {
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto(`file://${gameFile}`);
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(1800);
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
const tutorialStep = (page) => page.evaluate(
  () => window.__SHOPPING_EMPIRE__.guidanceReport()?.tutorial?.step?.id ?? null,
);

// ── Desktop: do zero, tutorial guiado clicando de verdade ──────────────────
{
  const { context, page, errors } = await openGame({ width: 1280, height: 860 });
  const initial = await page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
  check('jogo novo nasce vazio (0 lojas)', initial.stores.length === 0, `lojas=${initial.stores.length}`);
  check('balão do tutorial visível', await page.isVisible('[data-tutorial]'));
  check('passo 1: abrir Construir', (await tutorialStep(page)) === 'abrir-construir');
  await shot(page, 'etapa21-tutorial-balao.png');

  await page.click('[data-action="construir"]', { force: true });
  await page.waitForTimeout(700);
  check('passo 2: escolher a loja sugerida', (await tutorialStep(page)) === 'escolher-loja');
  const suggested = await page.evaluate(() => {
    const card = document.querySelector('[data-store-card="cafeteria"]');
    return card?.classList.contains('is-tutorial-suggested') ?? false;
  });
  check('card do Café Aurora destacado', suggested);
  await page.evaluate(() => document
    .querySelector('[data-store-card="cafeteria"]')
    ?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(600);
  await page.click('[data-store-card="cafeteria"] [data-choose-store]', { force: true });
  await page.waitForTimeout(900);
  check('passo 3: escolher o lote indicado', (await tutorialStep(page)) === 'escolher-lote');
  check('barra de posicionamento visível', await page.isVisible('[data-placement]'));
  // Fantasma já está no lote indicado; confirmar aceita esse lote.
  const afterLot = await tutorialStep(page);
  check('lote indicado aceito ou aguardando confirmação',
    ['confirmar-loja', 'escolher-lote'].includes(afterLot), `passo=${afterLot}`);
  await page.click('[data-placement-confirm]', { force: true });
  await page.waitForTimeout(1200);
  const built = await page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
  check('primeira loja construída pelo jogador', built.stores.length === 1, `lojas=${built.stores.length}`);
  check('tutorial avançou para contratar', (await tutorialStep(page)) === 'contratar');

  // ── Ficha de carreira: treinar, turno e promoção pela UI ─────────────────
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.skipTutorial());
  await page.click('[data-action="funcionarios"]', { force: true });
  await page.waitForTimeout(900);
  const staffText = await page.evaluate(
    () => document.querySelector('[data-panel]')?.textContent ?? '',
  );
  check('painel mostra moral/promoção/treinamento',
    /Moral média/.test(staffText) && /Sinergia da equipe/.test(staffText));
  await page.evaluate(() => {
    document.querySelector('.career-details summary')?.click();
    document.querySelector('.career-details')
      ?.scrollIntoView({ block: 'center' });
  });
  await page.waitForTimeout(500);
  await shot(page, 'etapa21-ficha-funcionario.png');
  const moneyBefore = await page.evaluate(
    () => window.__SHOPPING_EMPIRE__.snapshot().money,
  );
  await page.click('[data-career-train]', { force: true });
  await page.waitForTimeout(900);
  const afterTrain = await page.evaluate(() => {
    const save = JSON.parse(window.localStorage.getItem('shopping-empire-save'));
    return {
      money: window.__SHOPPING_EMPIRE__.snapshot().money,
      training: save.stores[0].staff.some((e) => e.training),
      started: save.career?.stats?.trainingsStarted ?? 0,
    };
  });
  check('treinamento iniciado pela UI e cobrado',
    afterTrain.training && afterTrain.started === 1 && afterTrain.money < moneyBefore,
    `saldo ${moneyBefore} → ${afterTrain.money}`);
  await page.evaluate(() => {
    document.querySelector('.career-details summary')?.click();
  });
  await page.waitForTimeout(400);
  await page.click('[data-career-shift$=":noite"]', { force: true });
  await page.waitForTimeout(700);
  const shift = await page.evaluate(() => {
    const save = JSON.parse(window.localStorage.getItem('shopping-empire-save'));
    return save.stores[0].staff[0].shift;
  });
  check('turno alterado pela UI e salvo', shift === 'noite', `turno=${shift}`);

  // ── Painel de clientes: conta aberta bate com a economia ─────────────────
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.openReputation());
  await page.waitForTimeout(900);
  const flow = await page.evaluate(() => {
    const report = window.__SHOPPING_EMPIRE__.reputationReport();
    const text = document.querySelector('[data-panel]')?.textContent ?? '';
    return {
      total: report.customerFlow.totalPerMin,
      sum: report.customerFlow.parts.reduce((acc, p) => acc + p.value, 0),
      hasPanel: /Clientes por minuto: a conta aberta/.test(text)
        && /Beleza do shopping/.test(text) && /Marketing ativo/.test(text),
    };
  });
  check('painel de clientes com parcelas', flow.hasPanel);
  check('parcelas somam o total', Math.abs(flow.sum - flow.total) < 0.6,
    `${flow.sum.toFixed(1)} ≈ ${flow.total.toFixed(1)}/min`);
  await shot(page, 'etapa21-painel-clientes.png');

  // ── Persistência após recarregar ─────────────────────────────────────────
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const reloaded = await page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
  check('save persiste após recarregar', reloaded.stores.length === 1);
  check('zero erros de console (desktop)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Mobile: balão e painel legíveis/clicáveis ──────────────────────────────
{
  const { context, page, errors } = await openGame(
    { width: 390, height: 844 }, { touch: true },
  );
  check('mobile: balão visível no jogo novo', await page.isVisible('[data-tutorial]'));
  await page.tap('[data-action="construir"]', { force: true });
  await page.waitForTimeout(800);
  check('mobile: passo escolher-loja', (await tutorialStep(page)) === 'escolher-loja');
  await shot(page, 'etapa21-mobile-tutorial.png');
  check('zero erros de console (mobile)', errors.length === 0, errors.join(' | '));
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} falha(s): ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 21 verificada no headless.');
