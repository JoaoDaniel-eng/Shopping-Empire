// Verificação headless da Etapa 12 (estacionamento, acessos e
// infraestrutura) sobre o arquivo único shopping-empire.html: veículos
// entrando/estacionando alinhados na vaga/saindo sem sobreposição, painel
// de infraestrutura com números do mapa, compra de expansão de vagas e
// das demais trilhas, troca de preço respondendo em receita/satisfação,
// visitante caminhando do estacionamento à praça, persistência após
// recarregar e após expandir setor, estacionamento cheio (draw calls),
// mobile e zero erros de console. Capturas em screenshots/etapa12-*.png.
// Uso: npm run build:single && node scripts/verify-etapa12.mjs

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
  await page.waitForTimeout(2500);
  return { context, page, errors };
}

const snap = (page) => page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
const shot = (page, name) => page.screenshot({ path: join(root, 'screenshots', name) });
const waitFor = async (page, fn, timeout = 30000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await page.evaluate(fn)) return true;
    await page.waitForTimeout(400);
  }
  return false;
};

// ── Desktop: fluxo completo ─────────────────────────────────────────────────
const seed = createInitialState();
seed.stats.money = 400000;
const { context, page, errors } = await openGame(
  { width: 1280, height: 800 }, { seedSave: seed },
);

let s = await snap(page);
check('capacidade inicial de 14 vagas na rua da praça',
  s.parking.capacity === 14, `capacidade ${s.parking.capacity}`);
check('veículos presentes reconstruídos ao abrir',
  s.parking.scene.vehicles.present >= 6,
  `${s.parking.scene.vehicles.present} veículos, ${s.parking.scene.vehicles.parked} estacionados`);
const parkedAligned = s.parking.scene.vehicles.vehicles
  .filter((v) => v.phase === 'parked')
  .every((v) => Math.abs(v.x - v.slotX) < 0.02 && Math.abs(v.z - v.slotZ) < 0.02);
check('veículos estacionados alinhados dentro da vaga', parkedAligned);
const reserved = s.parking.scene.vehicles.reservedSlots;
check('nenhuma vaga reservada por dois veículos',
  new Set(reserved).size === reserved.length, `${reserved.length} reservas`);
check('receita do estacionamento complementar às lojas',
  s.parking.revenuePerMin > 0 && s.parking.revenuePerMin < 10,
  `R$ ${s.parking.revenuePerMin}/min`);

await page.evaluate(() => window.__SHOPPING_EMPIRE__.focusParkingArea('principal-oeste'));
await page.waitForTimeout(1800);
await shot(page, 'etapa12-estacionamento-principal.png');

// Veículo entrando e manobrando até a vaga.
await page.evaluate(() => window.__SHOPPING_EMPIRE__.spawnParkingVehicle());
const enteringVisible = await waitFor(page, () => {
  const v = window.__SHOPPING_EMPIRE__.parkingSceneState().vehicles;
  return v.vehicles.some((car) => car.phase === 'entering' && car.x > -42);
}, 30000);
const enteringId = await page.evaluate(() => {
  const v = window.__SHOPPING_EMPIRE__.parkingSceneState().vehicles;
  return v.vehicles.find((car) => car.phase === 'entering')?.id ?? null;
});
check('veículo entrando pelo acesso e circulando na via', enteringVisible);
await shot(page, 'etapa12-veiculo-manobrando.png');
const parkedAfter = await (async () => {
  const start = Date.now();
  while (Date.now() - start < 90000) {
    const ok = await page.evaluate((id) => {
      const v = window.__SHOPPING_EMPIRE__.parkingSceneState().vehicles;
      const car = v.vehicles.find((c) => c.id === id);
      return car?.phase === 'parked'
        && Math.abs(car.x - car.slotX) < 0.02
        && Math.abs(car.z - car.slotZ) < 0.02;
    }, enteringId);
    if (ok) return true;
    await page.waitForTimeout(600);
  }
  return false;
})();
s = await snap(page);
check('veículo estacionou na vaga reservada', parkedAfter,
  `${s.parking.scene.vehicles.parked} estacionados`);

// Veículo saindo pelas vias.
const presentBeforeExit = s.parking.scene.vehicles.present;
await page.evaluate(() => window.__SHOPPING_EMPIRE__.exitParkingVehicle());
const exiting = await waitFor(page, () => (
  window.__SHOPPING_EMPIRE__.parkingSceneState().vehicles.exiting > 0
), 8000);
check('veículo saindo pela via até a saída', exiting);
const left = await waitFor(page, (before) => (
  window.__SHOPPING_EMPIRE__.parkingSceneState().vehicles.present < before
), 30000).catch(() => false);
console.log(`     (presentes antes da saída: ${presentBeforeExit}, saiu: ${left})`);

// Painel de infraestrutura pelo indicador de visitantes.
await page.click('[data-infra-open]');
await page.waitForTimeout(700);
s = await snap(page);
const panelText = await page.evaluate(
  () => document.querySelector('[data-panel-body]')?.textContent ?? '',
);
check('painel de infraestrutura abre pelo indicador de visitantes',
  s.infrastructureOpen && panelText.includes('Estacionamento e infraestrutura'));
check('painel mostra capacidade e preço que batem com o mapa',
  panelText.includes(`${s.parking.capacity} vaga(s)`)
    && panelText.includes(s.parking.priceLabel),
  `capacidade ${s.parking.capacity}, preço ${s.parking.priceLabel}`);
await shot(page, 'etapa12-painel-infraestrutura.png');

// Comprar expansão de vagas pelo painel: fileira nova aparece.
await page.click('[data-infra-buy="vagas"]');
await page.waitForTimeout(900);
s = await snap(page);
check('comprar vagas pelo painel soma fileiras (14 → 18)',
  s.parking.capacity === 18, `capacidade ${s.parking.capacity}`);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.focusParkingArea('principal-oeste'));
await page.waitForTimeout(1500);
await shot(page, 'etapa12-area-expandida.png');

// Trocar preço pelo painel: receita e satisfação respondem.
const revenueBefore = s.parking.revenuePerMin;
const satisfactionBefore = s.parking.satisfactionBonus;
if (!s.infrastructureOpen) {
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.openInfrastructure());
  await page.waitForTimeout(500);
}
await page.evaluate(() => {
  document.querySelector('[data-panel]').scrollTop = 420;
});
await page.waitForTimeout(400);
await page.click('[data-parking-price="15"]');
await page.waitForTimeout(700);
s = await snap(page);
check('preço R$ 15 aumenta a receita e pesa na satisfação',
  s.parking.price === 15
    && s.parking.revenuePerMin > revenueBefore
    && s.parking.satisfactionBonus < satisfactionBefore,
  `receita ${revenueBefore} → ${s.parking.revenuePerMin}/min, satisfação ${satisfactionBefore} → ${s.parking.satisfactionBonus}`);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.setParkingPrice(5));

// Visitante caminhando do estacionamento à praça.
const visitorAtParking = await waitFor(page, () => (
  window.__SHOPPING_EMPIRE__.snapshot().visitorPositions
    .some((pos) => pos.z > 28.5)
), 25000);
check('visitante surge no estacionamento e caminha à praça', visitorAtParking);

// Demais trilhas: benefício e evolução visual registrados.
for (const track of ['pavimentacao', 'iluminacao', 'fluxo', 'cobranca']) {
  const result = await page.evaluate(
    (id) => window.__SHOPPING_EMPIRE__.buyParkingUpgrade(id), track,
  );
  check(`trilha ${track} comprável`, result.ok === true);
}
s = await snap(page);
check('nível de infraestrutura soma as trilhas',
  s.parking.infraLevel === 5, `nível ${s.parking.infraLevel}`);

// Persistência após recarregar.
await page.reload();
await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
await page.waitForTimeout(2500);
s = await snap(page);
check('persistência: vagas/preço/trilhas após recarregar',
  s.parking.capacity === 18 && s.parking.price === 5 && s.parking.infraLevel === 5,
  `capacidade ${s.parking.capacity}, nível ${s.parking.infraLevel}`);
check('ocupação reconstruída após recarregar',
  s.parking.scene.vehicles.present >= 6,
  `${s.parking.scene.vehicles.present} veículos`);

// Expandir setor soma vagas e acesso do setor.
await page.evaluate(() => {
  window.__SHOPPING_EMPIRE__.state.stats.mallLevel = 3;
});
const expansion = await page.evaluate(
  () => window.__SHOPPING_EMPIRE__.buyExpansion('expansao-oeste'),
);
await page.waitForTimeout(1500);
s = await snap(page);
check('setor novo soma as vagas do estacionamento dele (+8 base +1 da expansão nível 1)',
  expansion.ok && s.parking.capacity === 27,
  `capacidade ${s.parking.capacity}`);
await page.evaluate(() => window.__SHOPPING_EMPIRE__.focusParkingArea('setor-oeste'));
await page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  api.spawnParkingVehicle(); api.spawnParkingVehicle(); api.spawnParkingVehicle();
});
await waitFor(page, () => window.__SHOPPING_EMPIRE__.parkingSceneState()
  .vehicles.vehicles.some((v) => v.areaId === 'setor-oeste'), 45000);
s = await snap(page);
const sectorCars = s.parking.scene.vehicles.vehicles
  .filter((v) => v.areaId === 'setor-oeste').length;
check('veículos usam o estacionamento do setor novo', sectorCars > 0,
  `${sectorCars} veículo(s) no Setor Oeste`);
await shot(page, 'etapa12-setor-melhorado.png');

// Fluxos anteriores preservados + linha do estacionamento nas finanças.
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openFinance());
await page.waitForTimeout(600);
const financeText = await page.evaluate(
  () => document.querySelector('[data-panel-body]')?.textContent ?? '',
);
check('painel financeiro mostra a linha do estacionamento pago',
  financeText.includes('Estacionamento pago'));
await page.evaluate(() => window.__SHOPPING_EMPIRE__.openMissions('conquistas'));
await page.waitForTimeout(600);
const missionsText = await page.evaluate(
  () => document.querySelector('[data-panel-body]')?.textContent ?? '',
);
check('conquistas de infraestrutura no painel de missões',
  missionsText.includes('Infraestrutura'));
check('zero erros de console no desktop', errors.length === 0, errors.join(' | '));
await context.close();

// ── Estacionamento cheio: draw calls com o mapa completo expandido ─────────
const fullSeed = createInitialState();
fullSeed.stats.money = 2000000;
fullSeed.stats.mallLevel = 8;
fullSeed.expansionsUnlocked = [
  'expansao-oeste', 'expansao-leste', 'expansao-norte',
  'expansao-noroeste', 'expansao-nordeste',
];
fullSeed.parking.tracks = {
  vagas: 5, pavimentacao: 3, iluminacao: 3, fluxo: 3, cobranca: 3,
};
const full = await openGame({ width: 1280, height: 800 }, { seedSave: fullSeed });
s = await snap(full.page);
check('mapa completo expandido tem 91 vagas', s.parking.capacity === 91,
  `capacidade ${s.parking.capacity}`);
await full.page.evaluate(() => {
  const api = window.__SHOPPING_EMPIRE__;
  for (let i = 0; i < 85; i++) api.spawnParkingVehicle();
});
await full.page.waitForTimeout(22000);
s = await snap(full.page);
const fullVehicles = s.parking.scene.vehicles;
const fullReserved = fullVehicles.reservedSlots;
check('estacionamento cheio sem sobreposição de vagas',
  fullVehicles.present >= 70
    && new Set(fullReserved).size === fullReserved.length,
  `${fullVehicles.present} veículos, ${fullVehicles.parked} estacionados, ${fullVehicles.entering} entrando`);
console.log(`     draw calls com estacionamento cheio: ${s.drawCalls} · triângulos: ${s.triangles}`);
await full.page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
await full.page.waitForTimeout(2000);
await shot(full.page, 'etapa12-mapa-completo-cheio.png');
check('zero erros de console com estacionamento cheio',
  full.errors.length === 0, full.errors.join(' | '));
await full.context.close();

// ── Mobile ──────────────────────────────────────────────────────────────────
const mobileSeed = createInitialState();
mobileSeed.stats.money = 100000;
const mobile = await openGame(
  { width: 390, height: 844 }, { touch: true, seedSave: mobileSeed },
);
await mobile.page.tap('[data-infra-open]');
await mobile.page.waitForTimeout(800);
s = await snap(mobile.page);
check('mobile: painel de infraestrutura abre pelo indicador',
  s.infrastructureOpen === true);
const bottomActions = await mobile.page.evaluate(
  () => document.querySelectorAll('.hud-bottom .action-button').length,
);
check('mobile: barra inferior continua com 6 ações', bottomActions === 6);
await shot(mobile.page, 'etapa12-mobile.png');
check('zero erros de console no mobile', mobile.errors.length === 0,
  mobile.errors.join(' | '));
await mobile.context.close();

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} verificação(ões) falharam: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEtapa 12 verificada: estacionamento funcional no arquivo único.');
