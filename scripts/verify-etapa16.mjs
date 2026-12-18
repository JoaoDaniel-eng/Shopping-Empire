// Verificação headless da Etapa 16 (marketing, publicidade e campanhas)
// sobre o arquivo único: migração de save v14, central de marketing pela
// interface, público-alvo, contratar campanha e ver fluxo/materiais,
// promoção, espaço publicitário, inauguração com balões, evento
// promocional, relatório de retorno após encerrar, persistência,
// fluxos anteriores, draw calls, mobile e zero erros de console.
// Uso: npm run build:single && node scripts/verify-etapa16.mjs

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
const shot = (page, name) => page.screenshot({ path: join(root, 'screenshots', name) });

// Save veterano da Etapa 15 (v14, sem marketing): migração sem custo
// retroativo, departamento de marketing já ativo pelo tamanho.
function veteranSaveV14() {
  const state = createInitialState();
  state.version = 14;
  delete state.marketing;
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

const { context, page, errors } = await openGame(
  { width: 1280, height: 800 }, { seedSave: veteranSaveV14() },
);
let snapshot = await snap(page);
check('migração v14 cria marketing vazio, sem custo retroativo',
  snapshot.marketing.active.length === 0
  && snapshot.marketing.history.length === 0
  && snapshot.marketing.departmentActive === true
  && (snapshot.economy.ledger.totalMarketingCosts ?? 0) === 0,
  `departamento ativo, eficiência de campanha ${Math.round(snapshot.marketing.teamFactor * 100)}%`);
const trafficBefore = await page.evaluate(
  () => window.__SHOPPING_EMPIRE__.economyReport().footTrafficPerMin,
);

// 1) Central de Marketing pela interface (Funcionários → Administração → Marketing).
await page.click('[data-action="funcionarios"]', { force: true });
await page.waitForTimeout(500);
await page.click('[data-open-administration]', { force: true });
await page.waitForSelector('[data-admin-tab="marketing"]', { timeout: 30000 });
await page.click('[data-admin-tab="marketing"]', { force: true });
await page.waitForSelector('[data-mkt-section="campanhas"]', { timeout: 30000 });
await page.waitForTimeout(500);
const central = await page.evaluate(() => ({
  text: document.querySelector('.panel-administration')?.textContent ?? '',
  bottomButtons: document.querySelectorAll('.hud-bottom .action-button').length,
  sections: document.querySelectorAll('[data-mkt-section]').length,
}));
check('central de marketing com resumo e barra inferior intacta (6 ações)',
  central.text.includes('Central de Marketing')
  && central.text.includes('Popularidade')
  && central.text.includes('Alcance ativo')
  && central.sections === 7 && central.bottomButtons === 6,
  `${central.sections} seções, ${central.bottomButtons} ações`);
await shot(page, 'etapa16-central-marketing.png');

// 2) Público-alvo: escolher segmento com afinidade.
await page.click('[data-mkt-section="publico"]', { force: true });
await page.waitForSelector('[data-mkt-segment="jovens"]', { timeout: 30000 });
await page.waitForTimeout(400);
const audienceText = await page.evaluate(
  () => document.querySelector('.panel-administration')?.textContent ?? '',
);
check('segmentos com afinidade real do shopping',
  audienceText.includes('Famílias') && audienceText.includes('Afinidade')
  && audienceText.includes('Rendimento da campanha'));
await page.click('[data-mkt-segment="jovens"]', { force: true });
await page.waitForTimeout(400);
await shot(page, 'etapa16-publico-alvo.png');

// 3) Contratar campanha pela interface e ver fluxo/popularidade responderem.
await page.click('[data-mkt-section="campanhas"]', { force: true });
await page.waitForSelector('[data-mkt-campaign]', { timeout: 30000 });
await page.waitForTimeout(400);
const campaignCards = await page.evaluate(() => ({
  cards: document.querySelectorAll('[data-mkt-campaign]').length,
  text: document.querySelector('.panel-administration')?.textContent ?? '',
}));
check('catálogo com 12 campanhas, alcance e estimativa honesta',
  campaignCards.cards === 12
  && campaignCards.text.includes('Publicidade local')
  && campaignCards.text.includes('Grande alcance')
  && campaignCards.text.includes('Estimativa honesta'),
  `${campaignCards.cards} campanhas`);
await page.click('[data-mkt-start-campaign="anuncios-digitais"]', { force: true });
await page.waitForTimeout(600);
snapshot = await snap(page);
const trafficAfter = await page.evaluate(
  () => window.__SHOPPING_EMPIRE__.economyReport().footTrafficPerMin,
);
check('campanha no ar aumenta fluxo potencial e popularidade',
  snapshot.marketing.active.some((a) => a.id === 'anuncios-digitais')
  && trafficAfter > trafficBefore
  && snapshot.marketing.effects.popularityBonus > 0,
  `fluxo ${trafficBefore.toFixed(1)}→${trafficAfter.toFixed(1)}/min, popularidade +${snapshot.marketing.effects.popularityBonus}`);

// 4) Espaços publicitários: instalar totem + painel e ver no mapa.
await page.click('[data-mkt-section="espacos"]', { force: true });
await page.waitForSelector('[data-mkt-buy-space="totem-entrada"]', { timeout: 30000 });
await page.waitForTimeout(400);
await page.click('[data-mkt-buy-space="totem-entrada"]', { force: true });
await page.waitForTimeout(450);
await page.click('[data-mkt-buy-space="painel-digital-praca"]', { force: true });
await page.waitForTimeout(450);
await page.click('[data-mkt-buy-space="banners-entrada"]', { force: true });
await page.waitForTimeout(600);
snapshot = await snap(page);
check('espaços publicitários instalados e desenhados no mapa',
  snapshot.marketing.adSpaces.filter((s) => s.level > 0).length === 3
  && snapshot.marketing.scene.meshes > 10,
  `${snapshot.marketing.scene.meshes} meshes de publicidade`);
// Fecha o painel para ver os materiais com a arte da campanha.
await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
await page.keyboard.press('Escape');
await page.waitForTimeout(900);
await shot(page, 'etapa16-campanha-materiais-mapa.png');

// 5) Promoção + evento promocional pela interface.
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openMarketing('promocoes'));
await page.waitForSelector('[data-mkt-start-promotion="liquidacao-roupas"]', { timeout: 30000 });
await page.waitForTimeout(400);
await page.click('[data-mkt-start-promotion="liquidacao-roupas"]', { force: true });
await page.waitForTimeout(500);
await page.click('[data-mkt-section="eventos"]', { force: true });
await page.waitForSelector('[data-mkt-start-event="semana-consumidor"]', { timeout: 30000 });
await page.waitForTimeout(400);
await page.click('[data-mkt-start-event="semana-consumidor"]', { force: true });
await page.waitForTimeout(600);
snapshot = await snap(page);
check('promoção e evento promocional ativos com objetivo',
  snapshot.marketing.active.some((a) => a.kind === 'promocao')
  && snapshot.marketing.active.some((a) => a.kind === 'evento'),
  snapshot.marketing.active.map((a) => a.name).join('; '));
await shot(page, 'etapa16-evento-promocional.png');

// 6) Inauguração: registra (como ao construir) e organiza pela interface.
await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  api.state.marketing.pendingOpenings.unshift({
    key: 'loja:cinema-veterano', label: 'Cinema Luz', kind: 'atracao',
    cost: 6000, createdAt: Date.now(), expiresAt: Date.now() + 30 * 60000,
  });
  api.openMarketing('visao');
});
await page.waitForSelector('[data-mkt-start-opening]', { timeout: 30000 });
await page.waitForTimeout(400);
await page.click('[data-mkt-start-opening]', { force: true });
await page.waitForTimeout(700);
snapshot = await snap(page);
check('inauguração ativa com balões na entrada',
  snapshot.marketing.active.some((a) => a.kind === 'abertura')
  && snapshot.marketing.scene.balloons >= 10,
  `${snapshot.marketing.scene.balloons} balões`);
await page.keyboard.press('Escape');
await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  api.camera.focusOn(0, 18, 46);
});
await page.waitForTimeout(1000);
await shot(page, 'etapa16-inauguracao.png');

// 7) Avança o relógio: atribuição real e relatório após encerrar.
await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  api.advanceEconomy(10 * 60000);
});
await page.waitForTimeout(600);
snapshot = await snap(page);
const campaignAccrued = snapshot.marketing.active
  .find((a) => a.id === 'anuncios-digitais')?.accrued;
check('atribuição de retorno durante a campanha (contrafactual)',
  campaignAccrued && campaignAccrued.extraVisitors > 0
  && campaignAccrued.extraRevenue > 0,
  campaignAccrued
    ? `+${Math.round(campaignAccrued.extraVisitors)} visitantes, receita adicional R$ ${Math.round(campaignAccrued.extraRevenue)}`
    : 'sem atribuição');
await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  api.advanceEconomy(20 * 60000);
  api.syncMarketing(Date.now() + 40 * 60000);
  api.openMarketing('relatorios');
});
await page.waitForSelector('[data-mkt-history]', { timeout: 30000 });
await page.waitForTimeout(500);
snapshot = await snap(page);
const reportText = await page.evaluate(
  () => document.querySelector('.panel-administration')?.textContent ?? '',
);
check('relatório de retorno com histórico, custo por visitante e resultado',
  snapshot.marketing.history.length >= 1
  && reportText.includes('Custo por visitante')
  && reportText.includes('Resultado real atribuído'),
  `${snapshot.marketing.history.length} ação(ões) no histórico, resultado R$ ${Math.round(snapshot.marketing.historyTotals.result)}`);
await shot(page, 'etapa16-relatorio-retorno.png');

// 8) Persistência após recarregar + fluxos anteriores + draw calls.
await page.reload();
await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
await page.waitForTimeout(1800);
snapshot = await snap(page);
check('persistência: histórico e espaços sobrevivem ao recarregar',
  snapshot.marketing.history.length >= 1
  && snapshot.marketing.adSpaces.filter((s) => s.level > 0).length === 3
  && snapshot.stores.length === 12,
  `${snapshot.marketing.history.length} no histórico`);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openMarketing('campanhas'));
await page.waitForSelector('[data-mkt-campaign]', { timeout: 30000 });
await page.waitForTimeout(400);
check('draw calls sob controle com materiais de marketing',
  snapshot.drawCalls > 0 && snapshot.drawCalls < 6500,
  `${snapshot.drawCalls} draw calls, ${snapshot.triangles} triângulos`);
check('zero erros de console no desktop', errors.length === 0, errors.join(' | '));
await context.close();

// 9) Mobile: central legível, barra inferior intacta.
const mobile = await openGame(
  { width: 390, height: 844 }, { touch: true, seedSave: veteranSaveV14() },
);
await mobile.page.evaluate(() => window.__SHOPPING_EMPIRE__.openMarketing('campanhas'));
await mobile.page.waitForSelector('[data-mkt-campaign]', { timeout: 30000 });
await mobile.page.waitForTimeout(700);
const mobileInfo = await mobile.page.evaluate(() => ({
  bottomButtons: document.querySelectorAll('.hud-bottom .action-button').length,
  horizontalScroll: document.documentElement.scrollWidth > window.innerWidth + 2,
  cards: document.querySelectorAll('[data-mkt-campaign]').length,
}));
check('mobile legível, sem rolagem lateral e barra intacta',
  mobileInfo.bottomButtons === 6 && !mobileInfo.horizontalScroll
  && mobileInfo.cards === 12,
  `${mobileInfo.cards} campanhas no celular`);
await shot(mobile.page, 'etapa16-mobile.png');
check('zero erros de console no mobile', mobile.errors.length === 0,
  mobile.errors.join(' | '));
await mobile.context.close();
await browser.close();

if (failures.length) {
  console.error(`\n${failures.length} verificação(ões) falharam: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 16 verificada: todas as checagens passaram.');
