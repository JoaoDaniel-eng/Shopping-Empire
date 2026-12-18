// Verificação headless da Etapa 15 (administração, departamentos e gestão
// automatizada) sobre o arquivo único: migração de save v13, painel
// administrativo pela interface, contratar equipe/gestor, evoluir gestor,
// comprar melhoria, problema aparecendo e sendo resolvido, automação
// dentro do orçamento, financeiro reconciliando, patrulhas 3D,
// persistência após recarregar, fluxos anteriores, draw calls, mobile e
// zero erros de console.
// Uso: npm run build:single && node scripts/verify-etapa15.mjs

import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/state/gameState.js';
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
  await page.waitForTimeout(1800);
  return { context, page, errors };
}
const snap = (page) => page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
const shot = (page, name) => page.screenshot({ path: join(root, 'screenshots', name) });
const deptOf = (snapshot, id) => snapshot.administration.departments.find((d) => d.id === id);

// Save veterano da Etapa 14 (v13, sem administração): a migração deve
// abrir os departamentos merecidos com equipe mínima, sem custo retroativo.
function veteranSaveV13() {
  const state = createInitialState();
  state.version = 13;
  delete state.administration;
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
  return JSON.parse(JSON.stringify(state));
}

const { context, page, errors } = await openGame(
  { width: 1280, height: 800 }, { seedSave: veteranSaveV13() },
);
let snapshot = await snap(page);
check('migração v13 abre os 8 departamentos com equipe mínima',
  snapshot.administration.totals.departmentsUnlocked === 8
  && snapshot.administration.totals.employees >= 24
  && snapshot.economy.ledger.totalAdministration === 0,
  `${snapshot.administration.totals.employees} funcionários, eficiência média ${Math.round(snapshot.administration.totals.averageEfficiency)}/100`);
check('patrulhas de segurança/limpeza/atendimento circulando (máx. 12)',
  snapshot.administration.patrols.patrolCount >= 3
  && snapshot.administration.patrols.patrolCount <= 12
  && snapshot.administration.patrols.byKind.seguranca >= 1
  && snapshot.administration.patrols.byKind['limpeza-manutencao'] >= 1,
  JSON.stringify(snapshot.administration.patrols.byKind));

// 1) Painel administrativo pela interface (Funcionários → Administração).
await page.click('[data-action="funcionarios"]', { force: true });
await page.waitForTimeout(500);
await page.click('[data-open-administration]', { force: true });
await page.waitForSelector('.admin-dept-card', { timeout: 30000 });
await page.waitForTimeout(500);
const overview = await page.evaluate(() => ({
  cards: document.querySelectorAll('.admin-dept-card').length,
  text: document.querySelector('.panel-administration')?.textContent ?? '',
  bottomButtons: document.querySelectorAll('.hud-bottom .action-button').length,
}));
check('visão geral com 8 departamentos e barra inferior intacta (6 ações)',
  overview.cards === 8 && overview.bottomButtons === 6
  && overview.text.includes('departamentos cuidando do shopping')
  && overview.text.includes('da receita bruta'),
  `${overview.cards} cards, ${overview.bottomButtons} ações`);
await shot(page, 'etapa15-visao-geral.png');

// 2) Detalhe de Segurança: contratar equipe pela interface.
const securityBefore = deptOf(snapshot, 'seguranca');
await page.click('[data-admin-open-dept="seguranca"]', { force: true });
await page.waitForSelector('[data-admin-role]', { timeout: 30000 });
await page.waitForTimeout(400);
const detailText = await page.evaluate(
  () => document.querySelector('.panel-administration')?.textContent ?? '',
);
check('detalhe mostra demanda, capacidade, efeito e projeção',
  detailText.includes('Demanda') && detailText.includes('Capacidade')
  && detailText.includes('Efeito atual') && detailText.includes('projetado'));
await shot(page, 'etapa15-detalhe-departamento.png');
await page.click('[data-admin-hire-staff^="seguranca:"]', { force: true });
await page.waitForTimeout(350);
snapshot = await snap(page);
const securityAfterHire = deptOf(snapshot, 'seguranca');
check('contratar equipe pela interface sobe quadro e eficiência',
  securityAfterHire.headcount === securityBefore.headcount + 1
  && securityAfterHire.efficiency > securityBefore.efficiency
  && snapshot.economy.ledger.totalAdministration > 0,
  `${securityBefore.headcount}→${securityAfterHire.headcount} pessoas, eficiência ${Math.round(securityBefore.efficiency)}→${Math.round(securityAfterHire.efficiency)}`);

// 3) Mercado de gestores: retratos, atributos e contratação com confirmação.
await page.click('[data-admin-tab="gestores"]', { force: true });
await page.waitForSelector('[data-manager-card]', { timeout: 30000 });
await page.waitForTimeout(400);
await page.click('[data-admin-manager-filter="seguranca"]', { force: true });
await page.waitForTimeout(400);
const market = await page.evaluate(() => ({
  cards: document.querySelectorAll('[data-manager-card]').length,
  portraits: document.querySelectorAll('.manager-portrait svg').length,
  text: document.querySelector('.panel-administration')?.textContent ?? '',
}));
check('mercado de gestores com retratos e atributos comparáveis',
  market.cards === 3 && market.portraits === 3
  && market.text.includes('Liderança') && market.text.includes('Especialidade')
  && market.text.includes('Marcos Tavares'),
  `${market.cards} candidatos de segurança`);
await shot(page, 'etapa15-mercado-gestores.png');
await page.click('[data-admin-hire-manager="marcos-tavares"]', { force: true });
await page.waitForTimeout(350);
await page.click('[data-admin-hire-manager-confirm="marcos-tavares"]', { force: true });
await page.waitForTimeout(350);
snapshot = await snap(page);
let security = deptOf(snapshot, 'seguranca');
check('gestor contratado assume o departamento e entra no salário',
  security.managerId === 'marcos-tavares'
  && snapshot.administration.totals.managers >= 1
  && snapshot.staffTotals.departmentSalariesPerMin > 0,
  `gestor ${security.managerId} nível ${security.managerLevel}`);

// 4) Evoluir gestor e comprar melhoria no detalhe.
await page.click('[data-admin-tab="departamentos"]', { force: true });
await page.waitForTimeout(350);
await page.click('[data-admin-open-dept="seguranca"]', { force: true });
await page.waitForSelector('[data-admin-upgrade-manager="seguranca"]', { timeout: 30000 });
const managerLevelBefore = security.managerLevel;
await page.click('[data-admin-upgrade-manager="seguranca"]', { force: true });
await page.waitForTimeout(500);
snapshot = await snap(page);
security = deptOf(snapshot, 'seguranca');
check('evoluir gestor sobe o nível e a especialização',
  security.managerLevel === managerLevelBefore + 1,
  `nível ${managerLevelBefore}→${security.managerLevel}`);
const upgradesBefore = snapshot.administration.totals.upgrades;
await page.click('[data-admin-buy-upgrade^="seguranca:"]', { force: true });
await page.waitForTimeout(500);
snapshot = await snap(page);
check('melhoria de departamento comprada pela interface',
  snapshot.administration.totals.upgrades === upgradesBefore + 1);

// 5) Problema operacional aparece e é resolvido pela interface.
await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  api.state.administration.departments.atendimento.staff = {};
  api.state.administration.departments.atendimento.managerId = null;
  const now = Date.now();
  api.syncAdministration(now);
  api.syncAdministration(now + 100_000);
  api.openAdministration({ tab: 'visao', departmentId: null });
});
await page.waitForSelector('[data-admin-problem]', { timeout: 30000 });
await page.waitForTimeout(450);
snapshot = await snap(page);
check('problema leve aparece com causa, solução e selo',
  snapshot.administration.problems.length >= 1
  && snapshot.administration.problems[0].cause.length > 10
  && snapshot.administration.problems[0].solution.length > 10,
  snapshot.administration.problems.map((p) => p.title).join('; '));
const badgeVisible = await page.evaluate(
  () => !document.querySelector('[data-admin-badge]').hidden,
);
check('selo de problema no botão Funcionários', badgeVisible);
await page.click('[data-admin-tab="automacao"]', { force: true });
await page.waitForTimeout(450);
await shot(page, 'etapa15-problema-automacao.png');
await page.click('[data-admin-resolve]', { force: true });
await page.waitForTimeout(350);
snapshot = await snap(page);
check('resolver problema pela interface limpa a pendência',
  snapshot.administration.problems.length === 0
  && snapshot.administration.stats.problemsResolved >= 1);

// 6) Automação contrata dentro do orçamento e não contrata gestor.
await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  const dept = api.state.administration.departments['limpeza-manutencao'];
  dept.staff = {};
  dept.managerId = null;
  api.openAdministration({ tab: 'automacao', departmentId: null });
});
await page.waitForSelector('[data-admin-automation-toggle="limpeza-manutencao"]', { timeout: 30000 });
await page.waitForTimeout(400);
await page.click('[data-admin-automation-toggle="limpeza-manutencao"]', { force: true });
await page.waitForTimeout(450);
await page.selectOption(
  '[data-admin-auto-setting="limpeza-manutencao:budget"]', '1000',
);
await page.waitForTimeout(350);
await page.selectOption(
  '[data-admin-auto-setting="limpeza-manutencao:maxHires"]', '5',
);
await page.waitForTimeout(350);
await page.selectOption(
  '[data-admin-auto-setting="limpeza-manutencao:targetEfficiency"]', '90',
);
await page.waitForTimeout(350);
const automationBefore = await snap(page);
await page.click('[data-admin-run-automation]', { force: true });
await page.waitForTimeout(400);
snapshot = await snap(page);
const cleaning = deptOf(snapshot, 'limpeza-manutencao');
const automationSpent = snapshot.administration.stats.automationSpent
  - automationBefore.administration.stats.automationSpent;
check('automação contrata equipe dentro do orçamento, sem gestor',
  cleaning.headcount >= 1
  && cleaning.managerId === null
  && automationSpent > 0 && automationSpent <= 1000
  && cleaning.automation.enabled === true
  && cleaning.automation.budget === 1000,
  `${cleaning.headcount} contratado(s), gasto ${automationSpent}`);

// 7) Financeiro reconcilia departamentos; fluxos anteriores preservados.
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openFinance());
await page.waitForTimeout(500);
const financeText = await page.evaluate(
  () => document.querySelector('.panel')?.textContent ?? '',
);
check('financeiro mostra departamentos sem dupla cobrança',
  financeText.includes('Departamentos do shopping')
  && financeText.includes('Salários dos departamentos')
  && financeText.includes('Operação dos departamentos'));
await page.click('[data-action="construir"]', { force: true });
await page.waitForTimeout(500);
snapshot = await snap(page);
check('fluxo anterior: Construir continua abrindo', snapshot.buildMenuOpen === true);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openMissions());
await page.waitForTimeout(500);
snapshot = await snap(page);
check('fluxo anterior: Missões continua abrindo', snapshot.missionsOpen === true);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openStaff());
await page.waitForTimeout(500);
const staffText = await page.evaluate(
  () => document.querySelector('.panel')?.textContent ?? '',
);
check('equipes das lojas separadas da administração',
  staffText.includes('Equipes das lojas')
  && staffText.includes('Administração do shopping'));

// 8) Persistência após recarregar.
const persistedBefore = await snap(page);
await page.reload();
await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
await page.waitForTimeout(1800);
snapshot = await snap(page);
const securityReloaded = deptOf(snapshot, 'seguranca');
const cleaningReloaded = deptOf(snapshot, 'limpeza-manutencao');
check('gestor, equipe, melhoria e automação persistem após recarregar',
  securityReloaded.managerId === 'marcos-tavares'
  && securityReloaded.managerLevel === deptOf(persistedBefore, 'seguranca').managerLevel
  && securityReloaded.headcount === deptOf(persistedBefore, 'seguranca').headcount
  && snapshot.administration.totals.upgrades === persistedBefore.administration.totals.upgrades
  && cleaningReloaded.automation.enabled === true
  && cleaningReloaded.automation.budget === 1000,
  `eficiência média ${Math.round(snapshot.administration.totals.averageEfficiency)}/100`);
check('draw calls medidos com shopping desenvolvido e patrulhas',
  snapshot.drawCalls > 0 && snapshot.drawCalls < 6000,
  `${snapshot.drawCalls} draw calls, ${snapshot.triangles} triângulos`);
check('zero erros de console no desktop', errors.length === 0, errors.join(' | '));
await context.close();

// 9) Mobile: painel legível, sem quebrar a barra inferior.
const mobile = await openGame(
  { width: 390, height: 844 }, { touch: true, seedSave: veteranSaveV13() },
);
await mobile.page.tap('[data-action="funcionarios"]', { force: true });
await mobile.page.waitForTimeout(500);
await mobile.page.tap('[data-open-administration]', { force: true });
await mobile.page.waitForSelector('.admin-dept-card', { timeout: 30000 });
await mobile.page.waitForTimeout(500);
const mobileInfo = await mobile.page.evaluate(() => {
  const panel = document.querySelector('.panel-administration');
  const rect = panel.getBoundingClientRect();
  return {
    panelWidth: rect.width,
    viewportWidth: window.innerWidth,
    bottomButtons: document.querySelectorAll('.hud-bottom .action-button').length,
    cards: document.querySelectorAll('.admin-dept-card').length,
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
});
check('mobile: administração legível sem overflow horizontal',
  mobileInfo.cards === 8 && mobileInfo.bottomButtons === 6
  && mobileInfo.panelWidth <= mobileInfo.viewportWidth
  && !mobileInfo.horizontalOverflow,
  `painel ${Math.round(mobileInfo.panelWidth)}px de ${mobileInfo.viewportWidth}px`);
await shot(mobile.page, 'etapa15-mobile.png');
await mobile.page.tap('[data-admin-open-dept="marketing"]', { force: true });
await mobile.page.waitForSelector('[data-admin-role]', { timeout: 30000 });
await mobile.page.waitForTimeout(450);
const marketingText = await mobile.page.evaluate(
  () => document.querySelector('.panel-administration')?.textContent ?? '',
);
check('marketing preparado sem campanha falsa (Etapa 16 depois)',
  marketingText.includes('Campanhas publicitárias chegam numa próxima etapa')
  && marketingText.includes('potencial de visitantes'));
check('zero erros de console no mobile', mobile.errors.length === 0, mobile.errors.join(' | '));
await mobile.context.close();

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} falha(s): ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 15 verificada: administração, departamentos, gestores, problemas e automação OK.');
