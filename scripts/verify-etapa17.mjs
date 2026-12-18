// Verificação headless da Etapa 17 (segurança, limpeza, manutenção e
// qualidade operacional) sobre o arquivo único: migração de save v15,
// painel de qualidade pela interface, distribuição de equipe respondendo
// na área, sujeira visual controlada surgindo/sumindo, infraestrutura de
// segurança comprada e visível, ocorrência e manutenção resolvidas pela
// interface, persistência, fluxos anteriores, draw calls, mobile e zero
// erros de console.
// Uso: npm run build:single && node scripts/verify-etapa17.mjs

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

// Save veterano da Etapa 16 (v15, sem operations): migração com níveis
// honestos, equipe existente virando pessoas nomeadas, sem custo retroativo.
function veteranSaveV15() {
  const state = createInitialState();
  state.version = 15;
  delete state.operations;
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
  { width: 1280, height: 800 }, { seedSave: veteranSaveV15() },
);
let snapshot = await snap(page);
check('migração v15 cria áreas/pessoas nomeadas sem custo retroativo',
  snapshot.quality.areas.length >= 9
  && snapshot.quality.people.length >= 2
  && snapshot.quality.totals.cleanliness >= 55
  && snapshot.quality.occurrences.length === 0
  && (snapshot.economy.ledger.totalOperationalQualityCosts ?? 0) === 0,
  `${snapshot.quality.areas.length} áreas, ${snapshot.quality.people.length} pessoas, limpeza ${Math.round(snapshot.quality.totals.cleanliness)}/100`);

// 1) Painel de qualidade pela interface.
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openQuality());
await page.waitForSelector('[data-quality-area="praca"]', { timeout: 30000 });
await page.waitForTimeout(600);
const panelInfo = await page.evaluate(() => ({
  areas: document.querySelectorAll('[data-quality-area]').length,
  people: document.querySelectorAll('[data-quality-person]').length,
  structures: document.querySelectorAll('[data-quality-structure]').length,
  infra: document.querySelectorAll('[data-quality-infra]').length,
  text: document.querySelector('.panel-administration')?.textContent ?? '',
}));
check('painel de qualidade completo e legível',
  panelInfo.areas >= 9 && panelInfo.people >= 2
  && panelInfo.structures >= 6 && panelInfo.infra === 3
  && panelInfo.text.includes('Limpeza geral')
  && panelInfo.text.includes('Áreas de cobertura'),
  `${panelInfo.areas} áreas, ${panelInfo.people} pessoas, ${panelInfo.structures} estruturas`);
await shot(page, 'etapa17-painel-qualidade.png');

// 2) Distribuir equipe pela interface e ver a área responder.
const parkingBefore = snapshot.quality.areas
  .find((a) => a.id === 'estacionamento').allocated.limpeza;
await page.click('[data-quality-assign="limpeza:estacionamento:1"]');
await page.waitForTimeout(700);
snapshot = await snap(page);
const parkingAfter = snapshot.quality.areas
  .find((a) => a.id === 'estacionamento').allocated.limpeza;
check('distribuição pela interface move limpeza para o estacionamento',
  parkingAfter > parkingBefore,
  `capacidade ${parkingBefore} -> ${parkingAfter}`);

// 3) Sujeira visual controlada surge com limpeza baixa e some ao recuperar.
await page.evaluate(() => {
  const game = window.__SHOPPING_EMPIRE__;
  game.state.operations.areas.praca.cleanliness = 28;
  game.syncOperations();
});
await page.waitForTimeout(500);
snapshot = await snap(page);
const dirtWhenDirty = snapshot.quality.scene.dirtByArea.praca ?? 0;
check('sujeira controlada aparece na praça suja (teto pequeno)',
  dirtWhenDirty >= 3 && dirtWhenDirty <= 6,
  `${dirtWhenDirty} elemento(s) de sujeira`);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openQuality());
await page.waitForTimeout(300);
await page.keyboard.press('Escape');
await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 15, 58));
await page.waitForTimeout(1600);
await shot(page, 'etapa17-area-sujeira-equipe.png');
await page.evaluate(() => {
  const game = window.__SHOPPING_EMPIRE__;
  game.state.operations.areas.praca.cleanliness = 96;
  game.syncOperations();
});
await page.waitForTimeout(500);
snapshot = await snap(page);
check('sujeira some quando a limpeza recupera',
  (snapshot.quality.scene.dirtByArea.praca ?? 0) === 0);

// 4) Infraestrutura de segurança comprada pela interface e visível no mapa.
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openQuality());
await page.waitForSelector('[data-quality-buy-infra="cameras"]', { timeout: 30000 });
for (const infraId of ['cameras', 'postos', 'central-monitoramento']) {
  await page.click(`[data-quality-buy-infra="${infraId}"]`);
  await page.waitForTimeout(650);
}
snapshot = await snap(page);
check('câmeras, posto e central comprados e presentes na cena',
  snapshot.quality.securityInfra.every((s) => s.level >= 1)
  && snapshot.quality.scene.cameras >= 1
  && snapshot.quality.scene.posts >= 1
  && snapshot.quality.scene.monitoring >= 1
  && snapshot.quality.totals.operatingPerMin > 0,
  `${snapshot.quality.scene.cameras} câmeras, ${snapshot.quality.scene.posts} posto(s), operação R$ ${snapshot.quality.totals.operatingPerMin}/min`);
await page.keyboard.press('Escape');
await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 15, 58));
await page.waitForTimeout(1600);
await shot(page, 'etapa17-seguranca-cameras-posto.png');

// 5) Ocorrência e manutenção pendente resolvidas pela interface.
await page.evaluate(() => {
  const game = window.__SHOPPING_EMPIRE__;
  game.state.operations.occurrences.push({
    id: 'ocorrencia-verificacao', typeId: 'objeto-perdido',
    title: 'Objeto perdido aguardando o dono',
    description: 'Uma bolsa foi esquecida num banco da praça.',
    solution: 'Recolher, registrar e guardar para devolução.',
    departmentId: 'seguranca', areaId: 'praca', severity: 1,
    createdAt: Date.now(), resolveCost: 0,
  });
  game.state.operations.structures.iluminacao = 40;
  game.syncOperations();
});
await page.waitForTimeout(500);
snapshot = await snap(page);
check('ocorrência e manutenção pendente sinalizadas',
  snapshot.quality.occurrences.length === 1
  && snapshot.quality.pendingMaintenances.some((s) => s.id === 'iluminacao')
  && snapshot.quality.scene.occurrenceMarkers >= 1
  && snapshot.quality.scene.maintenanceSigns >= 1);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(0, 15, 58));
await page.waitForTimeout(1400);
await shot(page, 'etapa17-manutencao-ocorrencia.png');
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openQuality());
await page.waitForSelector('[data-quality-resolve="ocorrencia-verificacao"]', { timeout: 30000 });
await page.click('[data-quality-resolve="ocorrencia-verificacao"]');
await page.waitForTimeout(650);
await page.click('[data-quality-maintenance="iluminacao"] [data-quality-maintain]');
await page.waitForTimeout(650);
snapshot = await snap(page);
check('ocorrência resolvida e manutenção concluída pela interface',
  snapshot.quality.occurrences.length === 0
  && snapshot.quality.structures.find((s) => s.id === 'iluminacao').conservation >= 90
  && snapshot.quality.stats.occurrencesResolved >= 1
  && snapshot.quality.stats.maintenancesDone >= 1);

// 6) Persistência após recarregar + fluxos anteriores + draw calls.
await page.reload();
await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
await page.waitForTimeout(1800);
snapshot = await snap(page);
check('persistência: infraestrutura, equipe e lojas sobrevivem ao recarregar',
  snapshot.quality.securityInfra.every((s) => s.level >= 1)
  && snapshot.quality.people.length >= 2
  && snapshot.stores.length === 12
  && snapshot.quality.stats.maintenancesDone >= 1);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openMarketing('campanhas'));
await page.waitForSelector('[data-mkt-campaign]', { timeout: 30000 });
await page.waitForTimeout(400);
check('fluxo anterior (marketing) preservado e draw calls sob controle',
  snapshot.drawCalls > 0 && snapshot.drawCalls < 6500,
  `${snapshot.drawCalls} draw calls, ${snapshot.triangles} triângulos`);
check('zero erros de console no desktop', errors.length === 0, errors.join(' | '));
await context.close();

// 7) Mobile: painel de qualidade legível, barra inferior intacta.
const mobile = await openGame(
  { width: 390, height: 844 }, { touch: true, seedSave: veteranSaveV15() },
);
await mobile.page.evaluate(() => window.__SHOPPING_EMPIRE__.openQuality());
await mobile.page.waitForSelector('[data-quality-area="praca"]', { timeout: 30000 });
await mobile.page.waitForTimeout(700);
const mobileInfo = await mobile.page.evaluate(() => ({
  bottomButtons: document.querySelectorAll('.hud-bottom .action-button').length,
  horizontalScroll: document.documentElement.scrollWidth > window.innerWidth + 2,
  areas: document.querySelectorAll('[data-quality-area]').length,
}));
check('mobile legível, sem rolagem lateral e barra intacta',
  mobileInfo.bottomButtons === 6 && !mobileInfo.horizontalScroll
  && mobileInfo.areas >= 9,
  `${mobileInfo.areas} áreas no celular`);
await shot(mobile.page, 'etapa17-mobile.png');
check('zero erros de console no mobile', mobile.errors.length === 0,
  mobile.errors.join(' | '));
await mobile.context.close();
await browser.close();

if (failures.length) {
  console.error(`\n${failures.length} verificação(ões) falharam: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 17 verificada: todas as checagens passaram.');
