// Verificação headless da Etapa 11 (decoração e personalização) sobre o
// arquivo único shopping-empire.html: catálogo por categorias com
// miniaturas/preços/requisitos, prévia fantasma válida/inválida, girar,
// comprar várias categorias, cancelar sem cobrar, visitante sentado no
// banco, mover, vender com reembolso, beleza subindo com efeitos,
// persistência após recarregar e após expandir, fluxos anteriores
// preservados, draw calls com muitas decorações, mobile e zero erros de
// console. Capturas em screenshots/etapa11-*.png.
// Uso: npm run build:single && node scripts/verify-etapa11.mjs

import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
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
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto(`file://${gameFile}`);
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(2000);
  return { context, page, errors };
}

const snap = (page) => page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
const shot = (page, name) => page.screenshot({ path: join(root, 'screenshots', name) });

// ── Desktop: fluxo completo do jogador ──────────────────────────────────────
const seed = createInitialState();
seed.stats.money = 80000;
const { context, page, errors } = await openGame(
  { width: 1280, height: 800 }, { seedSave: seed },
);

let s = await snap(page);
check('save v10 e beleza inicial 15', s.decorations.beauty === 15 && s.decorations.count === 0,
  `beleza ${s.decorations.beauty}`);
const drawCallsBefore = s.drawCalls;
console.log(`     draw calls antes: ${drawCallsBefore}, triângulos ${s.triangles}`);
await shot(page, 'etapa11-praca-antes.png');

// Catálogo pelo botão Decorar da barra inferior.
await page.click('[data-action="decorar"]');
await page.waitForTimeout(700);
s = await snap(page);
check('catálogo Decorar abre', s.decorMenuOpen === true);
const catalogInfo = await page.evaluate(() => ({
  cards: document.querySelectorAll('[data-decor-card]').length,
  tabs: document.querySelectorAll('[data-decor-category]').length,
  thumbs: [...document.querySelectorAll('[data-decor-thumb]')]
    .filter((img) => img.src.startsWith('data:image')).length,
  lockedText: document.querySelector('[data-decor-card="fonte-pequena"]')?.textContent ?? '',
  beautyHeader: document.querySelector('[data-decor-beauty]')?.textContent ?? '',
}));
check('23 objetos, 11 abas (todas + 10 categorias), miniaturas reais',
  catalogInfo.cards === 23 && catalogInfo.tabs === 11 && catalogInfo.thumbs === 23,
  JSON.stringify(catalogInfo).slice(0, 160));
check('item bloqueado mostra requisito', /Requer:.*nível 3/.test(catalogInfo.lockedText));
check('cabeçalho mostra beleza e limite', /Beleza 15\/100/.test(catalogInfo.beautyHeader)
  && /0\/80/.test(catalogInfo.beautyHeader));
await shot(page, 'etapa11-catalogo.png');

// Escolhe o banco: prévia fantasma, inválido na fonte, girar, válido, comprar.
await page.click('[data-choose-decor="banco-madeira"]');
await page.waitForTimeout(600);
s = await snap(page);
check('prévia de posicionamento ativa e válida',
  Boolean(s.decorationPlacement) && s.decorationPlacement.valid === true,
  JSON.stringify(s.decorationPlacement));
await page.evaluate(() => window.__SHOPPING_EMPIRE__.moveDecorationPreview(0, 0));
await page.waitForTimeout(400);
s = await snap(page);
const confirmDisabled = await page.evaluate(
  () => document.querySelector('[data-placement-confirm]').disabled,
);
check('prévia na fonte central é inválida e confirmar desabilita',
  s.decorationPlacement.valid === false && confirmDisabled === true,
  s.decorationPlacement.message);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.moveDecorationPreview(12, 18));
await page.click('[data-placement-rotate]');
await page.waitForTimeout(300);
s = await snap(page);
check('botão Girar roda 45°', s.decorationPlacement.rotation === 45);
await page.keyboard.press('r');
await page.waitForTimeout(300);
s = await snap(page);
check('tecla R roda de volta para 90°', s.decorationPlacement.rotation === 90);
await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  api.moveDecorationPreview(12, 18);
  api.camera.focusOn(10, 15, 44);
});
await page.waitForTimeout(1400);
await shot(page, 'etapa11-previa-posicionamento.png');
const moneyBeforeBuy = s.money;
await page.click('[data-placement-confirm]');
await page.waitForTimeout(800);
s = await snap(page);
check('banco comprado e colocado (cobrança única de R$ 400)',
  s.decorations.count === 1 && (moneyBeforeBuy - s.money) > 300 && (moneyBeforeBuy - s.money) < 450,
  `count ${s.decorations.count}, Δ ${Math.round(moneyBeforeBuy - s.money)}`);
check('beleza subiu com o banco', s.decorations.beauty > 15, `${s.decorations.beauty}`);
// Continua posicionando o mesmo objeto: cancelar não cobra.
const moneyAfterBuy = s.money;
await page.click('[data-placement-cancel]');
await page.waitForTimeout(400);
s = await snap(page);
check('cancelar não cobra e fecha a prévia',
  !s.decorationPlacement && s.money >= moneyAfterBuy - 2); // saldo só sobe com a economia

// Mais categorias pela interface (árvore, canteiro, poste, placa, pedra, lixeira).
const placements = [
  ['arvore-sombra', -12, -19], ['canteiro-flores', -12, 18],
  ['poste-luminaria', 12, -19], ['placa-boas-vindas', 20, 19],
  ['pedra-jardim', -7, 23], ['lixeira-parque', -20, 19],
];
for (const [typeId, x, z] of placements) {
  // Escolher pelo catálogo já foi provado com o banco; aqui o início é
  // direto e a confirmação continua pelo botão da barra de posicionamento.
  await page.evaluate((id) => {
    window.__SHOPPING_EMPIRE__.startDecorationPlacement(id);
  }, typeId);
  await page.waitForTimeout(350);
  await page.evaluate(([px, pz]) => {
    window.__SHOPPING_EMPIRE__.moveDecorationPreview(px, pz);
  }, [x, z]);
  await page.waitForTimeout(250);
  await page.click('[data-placement-confirm]');
  await page.waitForTimeout(500);
  await page.click('[data-placement-cancel]');
  await page.waitForTimeout(250);
}
s = await snap(page);
check('7 decorações de 7 categorias colocadas', s.decorations.count === 7,
  `beleza ${s.decorations.beauty}`);
check('efeitos de beleza ativos (satisfação/popularidade)',
  s.decorations.satisfactionBonus > 2 && s.decorations.popularityBonus > 2,
  `+${s.decorations.satisfactionBonus}/+${s.decorations.popularityBonus}`);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 4, 58));
await page.waitForTimeout(1600);
await shot(page, 'etapa11-praca-decorada.png');

// Visitante sentado no banco colocado.
await page.waitForTimeout(2500);
s = await snap(page);
check('visitante sentado no banco colocado', s.decorations.visitors.seated >= 1,
  JSON.stringify(s.decorations.visitors));
const benchId = s.decorations.placed.find((d) => d.typeId === 'banco-madeira').id;
await page.evaluate((id) => window.__SHOPPING_EMPIRE__.selectDecoration(id), benchId);
await page.waitForTimeout(1400);
await shot(page, 'etapa11-visitante-banco.png');
s = await snap(page);
check('painel da decoração abre ao tocar/selecionar', s.decorationPanelOpen === true);

// Mover o banco (sem custo) e vender a lixeira (reembolso de 50%).
const moneyBeforeMove = s.money;
await page.click('[data-decor-move]');
await page.waitForTimeout(400);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.moveDecorationPreview(14, 18));
await page.click('[data-placement-confirm]');
await page.waitForTimeout(700);
s = await snap(page);
const bench = s.decorations.placed.find((d) => d.id === benchId);
check('banco movido sem custo', bench.x === 14 && s.money >= moneyBeforeMove - 2,
  `x ${bench.x}`);
const binId = s.decorations.placed.find((d) => d.typeId === 'lixeira-parque').id;
await page.evaluate((id) => window.__SHOPPING_EMPIRE__.selectDecoration(id), binId);
await page.waitForTimeout(600);
const moneyBeforeSell = (await snap(page)).money;
await page.click('[data-decor-sell]');
await page.waitForTimeout(400);
await page.click('[data-decor-sell]'); // confirmação inline
await page.waitForTimeout(700);
s = await snap(page);
check('lixeira vendida com reembolso de R$ 90 (50%)',
  s.decorations.count === 6 && (s.money - moneyBeforeSell) > 60 && (s.money - moneyBeforeSell) < 160,
  `count ${s.decorations.count}, Δ ${Math.round(s.money - moneyBeforeSell)}`);
check('livro-caixa registra decoração e reembolso',
  s.economy.ledger.totalDecorations > 0 && s.economy.ledger.totalDecorationSales === 90,
  JSON.stringify(s.economy.ledger).slice(0, 140));

// Painel de reputação mostra a beleza; financeiro idem.
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openReputation());
await page.waitForTimeout(700);
const reputationText = await page.evaluate(
  () => document.querySelector('[data-panel-body]')?.textContent ?? '',
);
check('reputação mostra seção de beleza', /Beleza e decoração/.test(reputationText));
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openFinance());
await page.waitForTimeout(700);
const financeText = await page.evaluate(
  () => document.querySelector('[data-panel-body]')?.textContent ?? '',
);
check('financeiro mostra beleza e gasto em decoração',
  /Beleza do shopping/.test(financeText) && /gasto em decoração/.test(financeText));

// Persistência após recarregar.
const countBeforeReload = s.decorations.count;
const beautyBeforeReload = s.decorations.beauty;
await page.reload();
await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
await page.waitForTimeout(2000);
s = await snap(page);
check('decorações persistem após recarregar',
  s.decorations.count === countBeforeReload
    && Math.abs(s.decorations.beauty - beautyBeforeReload) < 0.2,
  `count ${s.decorations.count}, beleza ${s.decorations.beauty}`);

// Expansão preserva decorações e libera decorar o setor novo.
await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  api.state.stats.money = 200000;
  api.state.stats.mallLevel = 3;
});
const expansion = await page.evaluate(
  () => window.__SHOPPING_EMPIRE__.buyExpansion('expansao-oeste'),
);
await page.waitForTimeout(1200);
s = await snap(page);
check('expandir preserva as decorações',
  expansion.ok === true && s.decorations.count === countBeforeReload,
  JSON.stringify(expansion).slice(0, 120));
await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  api.startDecorationPlacement('fonte-pequena');
  api.moveDecorationPreview(-46.8, 20.8);
});
await page.waitForTimeout(500);
s = await snap(page);
check('espaço reservado do setor aceita a fonte',
  s.decorationPlacement?.valid === true, JSON.stringify(s.decorationPlacement));
await page.evaluate(() => window.__SHOPPING_EMPIRE__.confirmDecorationPlacement());
await page.waitForTimeout(800);
s = await snap(page);
check('fonte colocada no setor novo', s.decorations.count === countBeforeReload + 1);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.cancelDecorationPlacement());

// Fluxos anteriores preservados: construir loja, missões, offline.
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openBuildMenu());
await page.waitForTimeout(600);
s = await snap(page);
check('menu de construção continua abrindo', s.buildMenuOpen === true);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openMissions('conquistas'));
await page.waitForTimeout(700);
const missionsText = await page.evaluate(
  () => document.querySelector('[data-panel-body]')?.textContent ?? '',
);
check('conquistas de decoração aparecem', /Primeiro toque|Praça decorada|Beleza/.test(missionsText));
const offline = await page.evaluate(() => window.__SHOPPING_EMPIRE__.offlineReport());
check('relatório offline continua funcionando', typeof offline.capHours === 'number');

// Muitas decorações: draw calls com a camada fundida.
await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  api.state.stats.money = 5000000;
  api.state.stats.mallLevel = 10;
  api.state.reputation.peakCategoryIndex = 5;
  api.state.missions.claimedAchievements = ['beleza-50'];
  for (const id of ['expansao-leste', 'expansao-norte', 'expansao-noroeste', 'expansao-nordeste']) {
    api.buyExpansion(id);
  }
});
await page.waitForTimeout(1500);
const filled = await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  const types = ['arvore-sombra', 'canteiro-flores', 'banco-madeira', 'poste-luminaria',
    'lixeira-parque', 'pedra-jardim', 'arvore-florida', 'banco-curvo'];
  let placed = 0;
  let count = api.snapshot().decorations.count;
  for (let x = -52; x <= 52 && count < 80; x += 2.5) {
    for (let z = -72; z <= 26 && count < 80; z += 2.5) {
      const typeId = types[(placed + Math.abs(Math.round(x + z))) % types.length];
      if (api.placeDecorationDirect(typeId, x, z, 0, false).ok) {
        placed += 1;
        count += 1;
      }
    }
  }
  api.syncDecorationScene();
  return { placed, count };
});
await page.waitForTimeout(2000);
s = await snap(page);
console.log(`     decorações: ${s.decorations.count}, beleza ${s.decorations.beauty}, `
  + `malhas da camada ${s.decorations.scene.meshes}, partes animadas ${s.decorations.scene.animatedParts}`);
console.log(`     draw calls depois: ${s.drawCalls} (antes ${drawCallsBefore}), triângulos ${s.triangles}`);
check('muitas decorações colocadas sem explodir draw calls',
  filled.count >= 60 && s.decorations.scene.meshes < 140 && s.drawCalls < 2200,
  `count ${filled.count}, drawCalls ${s.drawCalls}`);
await page.click('[data-close]');
await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
await page.waitForTimeout(2000);
await shot(page, 'etapa11-complexo-decorado.png');
check('zero erros de console (desktop)', errors.length === 0, errors.join(' | ').slice(0, 300));
await context.close();

// ── Mobile: barra com 6 ações, catálogo e posicionamento ────────────────────
const mobileSeed = createInitialState();
mobileSeed.stats.money = 30000;
const mobile = await openGame(
  { width: 390, height: 844 }, { touch: true, seedSave: mobileSeed },
);
await mobile.page.tap('[data-action="decorar"]');
await mobile.page.waitForTimeout(800);
let ms = await snap(mobile.page);
check('mobile: catálogo abre pela barra inferior', ms.decorMenuOpen === true);
await shot(mobile.page, 'etapa11-mobile-catalogo.png');
await mobile.page.tap('[data-choose-decor="canteiro-flores"]');
await mobile.page.waitForTimeout(600);
ms = await snap(mobile.page);
check('mobile: prévia ativa', Boolean(ms.decorationPlacement));
await shot(mobile.page, 'etapa11-mobile-previa.png');
await mobile.page.tap('[data-placement-confirm]');
await mobile.page.waitForTimeout(800);
ms = await snap(mobile.page);
check('mobile: decoração colocada', ms.decorations.count === 1);
await mobile.page.tap('[data-placement-cancel]');
await mobile.page.waitForTimeout(600);
await shot(mobile.page, 'etapa11-mobile.png');
check('zero erros de console (mobile)', mobile.errors.length === 0,
  mobile.errors.join(' | ').slice(0, 300));
await mobile.context.close();

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} verificação(ões) falharam: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 11 verificada: tudo OK.');
