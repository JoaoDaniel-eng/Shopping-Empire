// Verificação visual automatizada do Shopping Empire (Prompts 01–03, 05–08).
//
// Abre o arquivo único (shopping-empire.html) num Chromium headless e testa
// o fluxo inteiro do jogador: economia faturando em tempo real (saldo sobe,
// recompensas flutuantes, painel financeiro consistente), menu de
// construção, filtrar categoria, prévia de posicionamento, mover entre
// lotes, lote ocupado inválido, cancelar sem cobrar, construir de verdade
// (saldo deduz e entra nos gastos), selecionar lojas, recarregar sem
// duplicar ganho — desktop e celular. Também verifica migração dos saves
// v1/v2 e desempenho com o mapa cheio.
// Falha se houver erro de console. Uso: npm run build:single && npm run screenshots
//
// Requer o Chromium do cache do Playwright (~/.cache/ms-playwright) ou a
// variável CHROMIUM_PATH apontando para um executável Chromium/Chrome.

import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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

const executablePath = findChromium();
console.log('Chromium:', executablePath ?? '(padrão do playwright-core)');
const browser = await chromium.launch({
  executablePath,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});

const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
};

async function openGame(viewport, { touch = false, seedSave = null } = {}) {
  const context = await browser.newContext({
    viewport, hasTouch: touch, isMobile: touch,
  });
  if (seedSave) {
    await context.addInitScript((save) => {
      // Só semeia na primeira abertura: recarregar deve testar a persistência
      // real do save, não restaurar a semente.
      if (!window.localStorage.getItem('shopping-empire-save')) {
        window.localStorage.setItem('shopping-empire-save', JSON.stringify(save));
      }
    }, seedSave);
  }
  const page = await context.newPage();
  page.setDefaultTimeout(90000); // renderização por software é lenta
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto(`file://${gameFile}`);
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 20000 });
  await page.waitForTimeout(1800); // cena monta, visitantes andam, sombras assentam
  return { context, page, errors };
}

const snap = (page) => page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());

// SECTIONS=desktop,economy,staff,upgrades,migration,full,mobile,landscape,expansion roda só parte
// da suíte (útil porque a renderização por software do headless é lenta).
const sections = (process.env.SECTIONS ?? 'desktop,economy,staff,upgrades,migration,full,mobile,landscape,expansion,missions')
  .split(',').map((x) => x.trim());
const run = (name) => sections.includes(name);
const shot = (page, name) => page.screenshot({
  path: join(root, 'screenshots', name), timeout: 90000,
});

// ── Desktop: fluxo completo de construção ───────────────────────────────────
if (run('desktop')) {
  const { context, page, errors } = await openGame({ width: 1440, height: 900 });
  const initial = await snap(page);
  check('desktop: estado inicial faturando', initial.money >= 25000 && initial.money < 25100
    && initial.stores.length === 1 && initial.freeLots.length === 4 && initial.visitors === 14
    && initial.economy.netPerMin > 40,
  `R$ ${initial.money.toFixed(2)}, líquido R$ ${initial.economy.netPerMin.toFixed(2)}/min, ${initial.drawCalls} draw calls`);
  await shot(page, 'prompt03-desktop-mapa.png');

  // Arrastar e zoom continuam funcionando (Prompt 01).
  await page.mouse.move(720, 450);
  await page.mouse.down();
  await page.mouse.move(560, 390, { steps: 10 });
  await page.mouse.up();
  await page.mouse.wheel(0, -700);
  await page.waitForTimeout(600);
  const moved = await snap(page);
  check('desktop: arrastar + zoom', Math.abs(moved.camera.targetX - initial.camera.targetX) > 1
    && moved.camera.distance < initial.camera.distance - 3);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.recenter());
  await page.waitForTimeout(800);

  // Menu de construção: 15 cards com miniatura real e estados certos.
  await page.click('[data-action="construir"]');
  await page.waitForSelector('[data-store-card="eletronicos"]');
  await page.waitForFunction(() => [...document.querySelectorAll('.build-thumb img')]
    .every((img) => img.complete && img.naturalWidth > 0), null, { timeout: 150000 });
  const menu = await page.evaluate(() => ({
    cards: document.querySelectorAll('[data-store-card]').length,
    cafeStatus: document.querySelector('[data-store-card="cafeteria"] .build-choose')?.textContent.trim(),
    techText: document.querySelector('[data-store-card="eletronicos"]')?.textContent ?? '',
    restaurantEnabled: !document.querySelector('[data-choose-store="restaurante"]')?.disabled,
  }));
  check('desktop: menu com 15 lojas e miniaturas', menu.cards === 15);
  check('desktop: cafeteria já construída', menu.cafeStatus === 'Construída');
  check('desktop: eletrônicos bloqueado com requisito', menu.techText.includes('Shopping nível 2'));
  check('desktop: restaurante disponível', menu.restaurantEnabled);
  await shot(page, 'prompt03-menu-construcao.png');

  // Filtro por categoria.
  await page.click('[data-category="moda"]');
  await page.waitForTimeout(350);
  const fashionCards = await page.evaluate(() => document.querySelectorAll('[data-store-card]').length);
  check('desktop: filtro Moda mostra 3 lojas', fashionCards === 3, `${fashionCards} cards`);
  await page.click('[data-category="alimentacao"]');
  await page.waitForTimeout(350);

  // Escolher hamburgueria → prévia no primeiro lote livre.
  await page.click('[data-choose-store="hamburgueria"]');
  await page.waitForTimeout(900);
  let current = await snap(page);
  check('desktop: prévia de posicionamento aparece', current.placement?.typeId === 'hamburgueria'
    && current.placement.valid && current.preview?.lotId === current.placement.lotId,
  `lote ${current.placement?.lotId}`);
  await shot(page, 'prompt03-previa-posicionamento.png');

  // Mover a prévia tocando em outro lote livre.
  let pos = await page.evaluate(() => window.__SHOPPING_EMPIRE__.lotScreenPosition('lote-3'));
  await page.mouse.click(pos.x, pos.y);
  await page.waitForTimeout(800);
  current = await snap(page);
  check('desktop: prévia move entre lotes', current.placement?.lotId === 'lote-3' && current.placement.valid);

  // Tocar no lote ocupado do Café Aurora → inválido, confirmar desabilitado.
  pos = await page.evaluate(() => window.__SHOPPING_EMPIRE__.storeScreenPosition('cafe-aurora'));
  await page.mouse.click(pos.x, pos.y);
  await page.waitForTimeout(800);
  current = await snap(page);
  const confirmDisabled = await page.evaluate(
    () => document.querySelector('[data-placement-confirm]')?.disabled,
  );
  const placementText = await page.evaluate(
    () => document.querySelector('[data-placement]')?.textContent ?? '',
  );
  check('desktop: lote ocupado é inválido (sem sobreposição)',
    current.placement?.valid === false && confirmDisabled && placementText.includes('já ocupa'));
  await shot(page, 'prompt03-posicao-invalida.png');

  // Voltar para lote livre e cancelar com Esc: nada é cobrado.
  pos = await page.evaluate(() => window.__SHOPPING_EMPIRE__.lotScreenPosition('lote-4'));
  await page.mouse.click(pos.x, pos.y);
  await page.waitForTimeout(700);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  current = await snap(page);
  check('desktop: cancelar não cobra nem constrói',
    current.placement === null && current.money >= 25000 && current.stores.length === 1
    && current.economy.ledger.totalConstruction === 0);

  // Construir de verdade: sorveteria no lote 2.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.recenter());
  await page.waitForTimeout(700);
  await page.click('[data-action="construir"]');
  await page.waitForSelector('[data-choose-store="sorveteria"]:not([disabled])');
  await page.click('[data-category="todas"]');
  await page.waitForTimeout(300);
  await page.click('[data-choose-store="sorveteria"]');
  await page.waitForTimeout(800);
  await page.click('[data-placement-confirm]');
  await page.waitForTimeout(1200); // animação de surgimento
  current = await snap(page);
  const panelText = await page.evaluate(() => document.querySelector('[data-panel]')?.textContent ?? '');
  check('desktop: construir deduz saldo, ocupa o lote e entra nos gastos',
    current.money >= 19500 && current.money < 19950 && current.stores.length === 2
    && current.stores.some((s) => s.typeId === 'sorveteria' && s.lotId === 'lote-2')
    && !current.freeLots.includes('lote-2')
    && current.economy.ledger.totalConstruction === 5500,
  `saldo R$ ${current.money.toFixed(2)}`);
  check('desktop: painel da loja nova com finanças reais',
    panelText.includes('Gelato do Sol') && panelText.includes('Vendas')
    && panelText.includes('Aluguel') && panelText.includes('Lucro líquido')
    && panelText.includes('Funcionários') && !panelText.includes('demonstrativa'));
  await shot(page, 'prompt03-loja-construida.png');

  // Cosméticos desbloqueou ao ter 2 lojas.
  await page.click('[data-action="construir"]');
  await page.waitForSelector('[data-store-card="cosmeticos"]');
  await page.waitForTimeout(400);
  const cosmeticsEnabled = await page.evaluate(
    () => !document.querySelector('[data-choose-store="cosmeticos"]')?.disabled,
  );
  check('desktop: cosméticos desbloqueou com 2 lojas', cosmeticsEnabled);
  await page.click('[data-build-close]');
  await page.waitForTimeout(300);

  // Selecionar o Café Aurora e abrir Melhorias.
  for (let attempt = 0; attempt < 3; attempt++) {
    pos = await page.evaluate(() => window.__SHOPPING_EMPIRE__.storeScreenPosition('cafe-aurora'));
    await page.mouse.click(pos.x, pos.y);
    await page.waitForTimeout(900);
    if ((await snap(page)).selectedStoreId === 'cafe-aurora') break;
  }
  await page.click('[data-store-upgrade]');
  await page.waitForTimeout(400);
  const cafePanel = await page.evaluate(() => document.querySelector('[data-panel]')?.textContent ?? '');
  check('desktop: painel do Café Aurora + Melhorias',
    cafePanel.includes('Café Aurora') && cafePanel.includes('Melhorias · Café Aurora'));
  await shot(page, 'prompt03-painel-loja.png');

  // Recarregar: loja e saldo persistem, sem duplicar ganho nem creditar ausência.
  const moneyBeforeReload = (await snap(page)).money;
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 20000 });
  await page.waitForTimeout(1600);
  current = await snap(page);
  check('desktop: persistência após recarregar, sem duplicar ganho',
    current.money >= moneyBeforeReload - 1 && current.money < moneyBeforeReload + 30
    && current.stores.length === 2
    && current.stores.some((s) => s.typeId === 'sorveteria')
    && current.economy.ledger.totalConstruction === 5500,
  `antes R$ ${moneyBeforeReload.toFixed(2)}, depois R$ ${current.money.toFixed(2)}`);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.recenter());
  await page.waitForTimeout(900);
  await shot(page, 'prompt03-mapa-com-lojas.png');
  check('desktop: sem erros de console', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Economia: saldo sobe, recompensas, painel financeiro consistente ──────
if (run('economy')) {
  const { context, page, errors } = await openGame({ width: 1440, height: 900 });
  const start = await snap(page);
  await page.waitForTimeout(3200);
  const later = await snap(page);
  check('economia: saldo sobe com o tempo real',
    later.money > start.money + 1 && later.economy.ledger.totalRevenue > 0,
  `R$ ${start.money.toFixed(2)} → R$ ${later.money.toFixed(2)}`);

  // Avança o relógio econômico (gancho de teste) e confere crédito exato.
  const advanced = await page.evaluate(() => {
    const api = window.__SHOPPING_EMPIRE__;
    const before = api.snapshot().money;
    const netPerMin = api.economyReport().totals.netPerMin;
    const result = api.advanceEconomy(120000); // 2 minutos
    // Congela a animação para a captura enxergar a recompensa flutuante.
    api.freezeRewards(true);
    document.querySelectorAll('.reward-pop.is-live').forEach((el) => {
      el.style.animationDelay = '-0.45s'; // congela no meio da subida, visível
      el.style.animationPlayState = 'paused';
    });
    return {
      before, after: api.snapshot().money, netPerMin,
      credited: result.net, rewards: api.snapshot().activeRewards,
      rewardText: [...document.querySelectorAll('.reward-pop.is-live b')]
        .map((el) => el.textContent).join(' '),
    };
  });
  check('economia: avanço credita o líquido exato do período',
    Math.abs(advanced.credited - advanced.netPerMin * 2) < 1
    && advanced.after > advanced.before + advanced.netPerMin * 1.8,
  `creditado R$ ${advanced.credited.toFixed(2)} em 2 min`);
  check('economia: recompensa flutuante aparece sobre a loja',
    advanced.rewards >= 1 && advanced.rewardText.startsWith('+R$'),
  advanced.rewardText);
  await shot(page, 'prompt03-recompensas.png');
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.freezeRewards(false));

  // Painel financeiro pelo clique no saldo, com somas consistentes.
  await page.click('[data-finance-open]');
  await page.waitForTimeout(800);
  const finance = await page.evaluate(() => {
    const report = window.__SHOPPING_EMPIRE__.economyReport();
    const text = document.querySelector('[data-panel]')?.textContent ?? '';
    const sumNet = report.stores.reduce((a, s) => a + s.netPerMin, 0);
    return {
      text,
      sumMatches: Math.abs(sumNet - report.totals.netPerMin) < 0.001,
      netMatches: Math.abs(
        report.totals.grossPerMin - report.totals.expensesPerMin - report.totals.netPerMin,
      ) < 0.001,
      ledgerMatches: Math.abs(
        report.ledger.totalRevenue - report.ledger.totalSales - report.ledger.totalRent,
      ) < 0.01,
    };
  });
  check('economia: painel financeiro completo e consistente',
    finance.text.includes('Finanças do shopping')
    && finance.text.includes('Receita bruta') && finance.text.includes('Aluguel das lojas')
    && finance.text.includes('Faturamento por loja') && finance.text.includes('Café Aurora')
    && finance.text.includes('Despesas por tipo') && finance.text.includes('Acumulado')
    && finance.sumMatches && finance.netMatches && finance.ledgerMatches);
  await shot(page, 'prompt03-painel-financeiro.png');

  // Painel da loja com finanças ao vivo.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.selectStore('cafe-aurora'));
  await page.waitForTimeout(900);
  const storePanel = await page.evaluate(
    () => document.querySelector('[data-panel]')?.textContent ?? '',
  );
  check('economia: painel da loja mostra vendas/aluguel/despesas/líquido',
    storePanel.includes('Café Aurora') && storePanel.includes('Vendas')
    && storePanel.includes('Aluguel') && storePanel.includes('Despesas')
    && storePanel.includes('Lucro líquido') && storePanel.includes('Potencial de vendas')
    && storePanel.includes('Clientes atendidos'));
  await shot(page, 'prompt03-painel-loja.png');
  check('economia: sem erros de console', errors.length === 0, errors.join(' | '));
  await context.close();
}



// ── Funcionários, gerentes e automação (Prompt 05) ─────────────────────────
if (run('staff')) {
  // Desktop, partida nova: painel, bloqueios, contratar, evoluir, demitir.
  const { context, page, errors } = await openGame({ width: 1440, height: 900 });
  await page.click('[data-action="funcionarios"]');
  await page.waitForSelector('[data-candidate]');
  await page.waitForTimeout(700);
  const panelInfo = await page.evaluate(() => {
    const text = document.querySelector('[data-panel]')?.textContent ?? '';
    return {
      text,
      candidates: document.querySelectorAll('[data-candidate]').length,
      roster: document.querySelectorAll('[data-employee]').length,
    };
  });
  check('funcionários: painel com quadro, candidatos e gerentes',
    panelInfo.text.includes('Funcionários') && panelInfo.text.includes('quadro 3/6')
    && panelInfo.text.includes('Candidatos para Café Aurora')
    && panelInfo.text.includes('Gerentes especializados')
    && panelInfo.text.includes('Marina Duarte')
    && panelInfo.candidates === 12 && panelInfo.roster === 3,
  `${panelInfo.candidates} candidatos, ${panelInfo.roster} no quadro`);
  check('funcionários: supervisor e gerente bloqueados no início',
    panelInfo.text.includes('Tenha 2 lojas abertas')
    && panelInfo.text.includes('Tenha 3 lojas abertas'));
  await shot(page, 'prompt05-painel-funcionarios.png');

  // Contratar vendedor nível 1: saldo deduz, quadro e figuras 3D crescem.
  const beforeHire = await snap(page);
  await page.evaluate(() => {
    const card = [...document.querySelectorAll('[data-candidate]')]
      .find((el) => el.dataset.candidate.startsWith('cand-vendedor-')
        && el.dataset.candidate.endsWith('-0'));
    card.querySelector('[data-staff-hire]').click();
  });
  await page.waitForTimeout(800);
  let current = await snap(page);
  check('funcionários: contratar vendedor deduz e ocupa a vaga',
    current.staffTotals.employees === 4 && current.staffFigures === 4
    && current.money < beforeHire.money - 300
    && current.stores[0].staff.some((e) => e.role === 'vendedor'),
  `saldo R$ ${beforeHire.money.toFixed(0)} → R$ ${current.money.toFixed(0)}, líquido R$ ${current.economy.netPerMin.toFixed(2)}/min`);

  // Evoluir o primeiro funcionário do quadro.
  await page.evaluate(() => {
    document.querySelector('[data-employee] [data-staff-upgrade]').click();
  });
  await page.waitForTimeout(700);
  current = await snap(page);
  check('funcionários: evoluir sobe o nível e registra o gasto',
    current.stores[0].staff[0].level === 2
    && current.economy.ledger.totalStaffing >= 500,
  `totalStaffing R$ ${current.economy.ledger.totalStaffing}`);

  // Demitir o vendedor contratado (confirmação inline em duas etapas).
  await page.evaluate(() => {
    document.querySelector('[data-employee="func-1"] [data-staff-fire]').click();
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    document.querySelector('[data-staff-fire-confirm="func-1"]').click();
  });
  await page.waitForTimeout(700);
  current = await snap(page);
  check('funcionários: demitir libera a vaga e corta a figura 3D',
    current.staffTotals.employees === 3 && current.staffFigures === 3
    && !current.stores[0].staff.some((e) => e.id === 'func-1'));
  check('funcionários desktop: sem erros de console', errors.length === 0, errors.join(' | '));
  await context.close();

  // Save com 3 lojas: supervisor + gerente + equipe completa/automatizada.
  const threeStoresSave = {
    version: 3,
    stats: { money: 20000, mallLevel: 1, reputation: 4.6 },
    stores: [
      { id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 1, employees: 3, builtAt: null },
      { id: 'sorveteria-lote-2', typeId: 'sorveteria', lotId: 'lote-2', level: 1, employees: 3, builtAt: 1 },
      { id: 'hamburgueria-lote-3', typeId: 'hamburgueria', lotId: 'lote-3', level: 1, employees: 5, builtAt: 2 },
    ],
    economy: {
      totalSales: 0, totalRent: 0, totalSalaries: 0, totalMaintenance: 0,
      totalOperational: 0, totalConstruction: 13500, lastAccrualAt: 1, lastSeenAt: 2,
    },
    camera: { targetX: -8, targetZ: -2, distance: 46 },
    settings: { quality: 'alta' },
    selectedStoreId: null,
    createdAt: 1,
    updatedAt: 2,
  };
  const second = await openGame({ width: 1440, height: 900 }, { seedSave: threeStoresSave });
  const page2 = second.page;
  await page2.click('[data-action="funcionarios"]');
  await page2.waitForSelector('[data-candidate="cand-gerente-marina-duarte"]');
  await page2.waitForTimeout(700);
  // Rola até os gerentes para a captura de candidatos/gerentes.
  await page2.evaluate(() => {
    const panel = document.querySelector('[data-panel]');
    const card = document.querySelector('[data-candidate="cand-gerente-marina-duarte"]');
    panel.scrollTop = card.offsetTop - 220;
  });
  await page2.waitForTimeout(600);
  await shot(page2, 'prompt05-candidatos-gerentes.png');
  const hireByRole = async (role) => {
    await page2.evaluate((r) => {
      const card = [...document.querySelectorAll('[data-candidate]')]
        .find((el) => el.dataset.candidate.startsWith(`cand-${r}-`)
          && el.dataset.candidate.endsWith('-0'));
      card.querySelector('[data-staff-hire]').click();
    }, role);
    await page2.waitForTimeout(700);
  };
  await hireByRole('vendedor');
  await hireByRole('supervisor');
  await page2.evaluate(() => {
    document.querySelector('[data-staff-hire="cand-gerente-marina-duarte"]').click();
  });
  await page2.waitForTimeout(900);
  current = await snap(page2);
  const staffText = await page2.evaluate(
    () => document.querySelector('[data-panel]')?.textContent ?? '',
  );
  check('funcionários: equipe completa automatiza o Café Aurora',
    current.staffTotals.automatedStores === 1
    && current.stores[0].staff.length === 6
    && staffText.includes('Equipe completa — loja automatizada')
    && staffText.includes('Sem vaga livre'),
  `líquido R$ ${current.economy.netPerMin.toFixed(2)}/min, ${current.staffFigures} figuras`);
  await page2.evaluate(() => { document.querySelector('[data-panel]').scrollTop = 0; });
  await page2.waitForTimeout(500);
  await shot(page2, 'prompt05-equipe-loja.png');

  // Fecha o painel e mostra os funcionários de uniforme no 3D.
  await page2.click('[data-close]');
  await page2.evaluate(() => {
    window.__SHOPPING_EMPIRE__.camera.focusOn(-17, -4, 34);
  });
  await page2.waitForTimeout(1400);
  await shot(page2, 'prompt05-funcionarios-3d.png');

  // Persistência: recarregar mantém quadro, gerente e automação.
  await page2.reload();
  await page2.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 20000 });
  await page2.waitForTimeout(1600);
  current = await snap(page2);
  check('funcionários: quadro persiste após recarregar',
    current.stores[0].staff.length === 6
    && current.stores[0].staff.some((e) => e.managerId === 'marina-duarte')
    && current.staffTotals.automatedStores === 1
    && current.staffFigures === current.staffTotals.employees);
  check('funcionários 3 lojas: sem erros de console',
    second.errors.length === 0, second.errors.join(' | '));
  await second.context.close();

  // Sem saldo: contratação bloqueada com aviso claro.
  const poorSave = { ...threeStoresSave, stats: { money: 100, mallLevel: 1, reputation: 4.6 } };
  const third = await openGame({ width: 1100, height: 750 }, { seedSave: poorSave });
  await third.page.click('[data-action="funcionarios"]');
  await third.page.waitForSelector('[data-candidate]');
  await third.page.waitForTimeout(600);
  const poorText = await third.page.evaluate(
    () => document.querySelector('[data-panel]')?.textContent ?? '',
  );
  check('funcionários: sem saldo bloqueia com aviso', poorText.includes('Sem saldo'));
  check('funcionários sem saldo: sem erros de console',
    third.errors.length === 0, third.errors.join(' | '));
  await third.context.close();

  // Celular: painel de funcionários legível e contratação por toque.
  const mobile = await openGame({ width: 390, height: 844 }, { touch: true });
  await mobile.page.tap('[data-action="funcionarios"]');
  await mobile.page.waitForSelector('[data-candidate]');
  await mobile.page.waitForTimeout(700);
  await shot(mobile.page, 'prompt05-mobile-funcionarios.png');
  await mobile.page.evaluate(() => {
    const card = [...document.querySelectorAll('[data-candidate]')]
      .find((el) => el.dataset.candidate.startsWith('cand-atendente-')
        && el.dataset.candidate.endsWith('-0'));
    card.scrollIntoView({ block: 'center' });
  });
  await mobile.page.waitForTimeout(500);
  await mobile.page.evaluate(() => {
    const card = [...document.querySelectorAll('[data-candidate]')]
      .find((el) => el.dataset.candidate.startsWith('cand-atendente-')
        && el.dataset.candidate.endsWith('-0'));
    card.querySelector('[data-staff-hire]').click();
  });
  await mobile.page.waitForTimeout(800);
  current = await snap(mobile.page);
  check('funcionários mobile: contratar atendente funciona',
    current.staffTotals.employees === 4 && current.staffFigures === 4);
  await shot(mobile.page, 'prompt05-mobile-equipe.png');
  check('funcionários mobile: sem erros de console',
    mobile.errors.length === 0, mobile.errors.join(' | '));
  await mobile.context.close();
}


// ── Prompt 06: melhorias das lojas e nível do shopping ─────────────────────
if (run('upgrades')) {
  // Desktop, partida nova: painel, melhorar nível, comprar especial.
  const { context, page, errors } = await openGame({ width: 1440, height: 900 });
  await page.click('[data-action="melhorias"]');
  await page.waitForSelector('[data-open-store-upgrades]');
  await page.waitForTimeout(1400);
  const overviewText = await page.evaluate(
    () => document.querySelector('[data-panel]')?.textContent ?? '',
  );
  check('melhorias: visão geral lista as lojas e o nível do shopping',
    overviewText.includes('Melhorias das lojas')
    && overviewText.includes('Café Aurora')
    && overviewText.includes('Shopping Nv. 1'));
  await shot(page, 'prompt06-visao-geral.png');
  await page.click('[data-open-store-upgrades]');
  await page.waitForSelector('[data-upgrade-level]');
  await page.waitForTimeout(800);
  let text = await page.evaluate(
    () => document.querySelector('[data-panel]')?.textContent ?? '',
  );
  check('melhorias: painel com nível, custo, projeção e especiais',
    text.includes('Melhorias · Café Aurora') && text.includes('Nível 1/10')
    && text.includes('Melhorar para o nível 2 · R$ 780')
    && text.includes('Lucro líquido:') && text.includes('Payback estimado')
    && text.includes('Cozinha aprimorada') && text.includes('desbloqueia no nível 2')
    && text.includes('Marco visual no nível 2:') && text.includes('Luzinhas e floreiras'),
  text.slice(0, 120).replace(/\s+/g, ' '));
  await page.evaluate(() => {
    const panel = document.querySelector('[data-panel]');
    const section = document.querySelector('.upgrade-section');
    panel.scrollTop = section.offsetTop - 70;
  });
  await page.waitForTimeout(600);
  await shot(page, 'prompt06-painel-melhorias.png');
  await page.evaluate(() => { document.querySelector('[data-panel]').scrollTop = 0; });

  const beforeUpgrade = await snap(page);
  await page.click('[data-upgrade-level]');
  await page.waitForTimeout(1000);
  let current = await snap(page);
  check('melhorias: subir nível deduz, registra e aumenta o lucro',
    current.stores[0].level === 2
    && current.money < beforeUpgrade.money - 700
    && current.economy.ledger.totalUpgrades === 780
    && current.economy.netPerMin > beforeUpgrade.economy.netPerMin
    && current.evolution['cafe-aurora'].kitMeshes > 0,
  `líquido R$ ${beforeUpgrade.economy.netPerMin.toFixed(2)} → R$ ${current.economy.netPerMin.toFixed(2)}/min, kit ${current.evolution['cafe-aurora'].kitMeshes} meshes`);

  // Comprar a especial desbloqueada (cozinha aprimorada).
  await page.evaluate(() => {
    document.querySelector('[data-buy-special="cozinha-aprimorada"]')
      .scrollIntoView({ block: 'start' });
  });
  await page.waitForTimeout(500);
  await shot(page, 'prompt06-especiais.png');
  const beforeSpecial = await snap(page);
  await page.click('[data-buy-special="cozinha-aprimorada"]');
  await page.waitForTimeout(1000);
  current = await snap(page);
  text = await page.evaluate(
    () => document.querySelector('[data-panel]')?.textContent ?? '',
  );
  check('melhorias: especial comprada entra na economia e no visual',
    current.stores[0].specialUpgrades.includes('cozinha-aprimorada')
    && current.economy.netPerMin > beforeSpecial.economy.netPerMin
    && current.economy.ledger.totalUpgrades > 780
    && text.includes('Comprada'),
  `líquido R$ ${beforeSpecial.economy.netPerMin.toFixed(2)} → R$ ${current.economy.netPerMin.toFixed(2)}/min`);
  check('melhorias desktop: sem erros de console', errors.length === 0, errors.join(' | '));
  await context.close();

  // Comparação visual: mesma loja/câmera em nível 1 e nível 10 com especiais.
  const compareSave = (level, specialUpgrades) => ({
    version: 5,
    stats: { money: 50000, mallLevel: 3, reputation: 4.6 },
    stores: [{
      id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level,
      employees: 3, specialUpgrades, builtAt: null,
    }],
    economy: {
      totalSales: 0, totalRent: 0, totalSalaries: 0, totalMaintenance: 0,
      totalOperational: 0, totalConstruction: 0, totalStaffing: 0,
      totalUpgrades: 0, lastAccrualAt: 1, lastSeenAt: 2,
    },
    expansionsUnlocked: [],
    camera: { targetX: -17, targetZ: -5, distance: 30 },
    settings: { quality: 'alta' },
    selectedStoreId: null,
    createdAt: 1,
    updatedAt: 2,
  });
  const low = await openGame(
    { width: 1100, height: 750 }, { seedSave: compareSave(1, []) },
  );
  await low.page.waitForTimeout(1800);
  const lowSnap = await snap(low.page);
  await shot(low.page, 'prompt06-comparacao-nivel1.png');
  await low.context.close();
  const high = await openGame(
    { width: 1100, height: 750 },
    { seedSave: compareSave(10, ['cozinha-aprimorada', 'atendimento-express', 'mais-mesas']) },
  );
  await high.page.waitForTimeout(1800);
  const highSnap = await snap(high.page);
  await shot(high.page, 'prompt06-comparacao-nivel10.png');
  check('melhorias: evolução visual perceptível (kit cresce com o nível)',
    lowSnap.evolution['cafe-aurora'].kitMeshes === 0 && highSnap.evolution['cafe-aurora'].kitMeshes > 8
    && highSnap.economy.netPerMin > lowSnap.economy.netPerMin,
  `meshes do kit ${lowSnap.evolution['cafe-aurora'].kitMeshes} → ${highSnap.evolution['cafe-aurora'].kitMeshes}, líquido R$ ${lowSnap.economy.netPerMin.toFixed(0)} → R$ ${highSnap.economy.netPerMin.toFixed(0)}/min, ${highSnap.drawCalls} draw calls`);
  check('melhorias comparação: sem erros de console',
    low.errors.length === 0 && high.errors.length === 0,
    [...low.errors, ...high.errors].join(' | '));
  await high.context.close();

  // Nível do shopping: melhorar a loja cruza o XP, celebra e libera TechPoint.
  const mallSave = {
    version: 5,
    stats: { money: 20000, mallLevel: 1, reputation: 4.6 },
    stores: [
      { id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 2, employees: 3, specialUpgrades: [], builtAt: null },
      { id: 'sorveteria-lote-2', typeId: 'sorveteria', lotId: 'lote-2', level: 1, employees: 3, specialUpgrades: [], builtAt: 1 },
      { id: 'hamburgueria-lote-3', typeId: 'hamburgueria', lotId: 'lote-3', level: 1, employees: 5, specialUpgrades: [], builtAt: 2 },
    ],
    economy: {
      totalSales: 4500, totalRent: 0, totalSalaries: 0, totalMaintenance: 0,
      totalOperational: 0, totalConstruction: 13500, totalStaffing: 0,
      totalUpgrades: 780, lastAccrualAt: 1, lastSeenAt: 2,
    },
    expansionsUnlocked: [],
    camera: { targetX: -8, targetZ: -2, distance: 46 },
    settings: { quality: 'alta' },
    selectedStoreId: 'cafe-aurora',
    createdAt: 1,
    updatedAt: 2,
  };
  const mall = await openGame({ width: 1440, height: 900 }, { seedSave: mallSave });
  const startMall = await snap(mall.page);
  check('shopping: começa no nível 1 perto do limiar',
    startMall.mall.level === 1 && startMall.mall.xp > 120,
  `XP ${startMall.mall.xp}, faltam ${startMall.mall.xpMissing}`);
  await mall.page.click('[data-action="melhorias"]');
  await mall.page.waitForSelector('[data-open-store-upgrades="cafe-aurora"]');
  await mall.page.click('[data-open-store-upgrades="cafe-aurora"]');
  await mall.page.waitForSelector('[data-upgrade-level]');
  await mall.page.click('[data-upgrade-level]');
  await mall.page.waitForTimeout(1200);
  current = await snap(mall.page);
  const toastText = await mall.page.evaluate(
    () => document.querySelector('.toast')?.textContent ?? '',
  );
  check('shopping: melhorar a loja sobe o nível e avisa o desbloqueio',
    current.mall.level === 2 && toastText.includes('Shopping nível 2')
    && toastText.includes('TechPoint'),
  `XP ${current.mall.xp} · toast: ${toastText.slice(0, 90)}`);
  // Painel do shopping ao tocar no nível da HUD.
  await mall.page.evaluate(() => window.__SHOPPING_EMPIRE__.openMall());
  await mall.page.waitForFunction(
    () => document.querySelector('[data-panel]')?.textContent.includes('Shopping nível 2'),
    null, { timeout: 30000 },
  );
  await mall.page.waitForTimeout(700);
  text = await mall.page.evaluate(
    () => document.querySelector('[data-panel]')?.textContent ?? '',
  );
  check('shopping: painel mostra fatores, XP e próximos desbloqueios',
    text.includes('Shopping nível 2') && text.includes('Lojas abertas')
    && text.includes('Receita acumulada') && text.includes('reputação é calculada')
    && text.includes('clientes/min de fluxo'));
  await shot(mall.page, 'prompt06-nivel-shopping.png');
  // TechPoint liberada no menu de construção.
  await mall.page.click('[data-action="construir"]');
  await mall.page.waitForSelector('[data-store-card="eletronicos"]');
  await mall.page.waitForTimeout(600);
  const techCard = await mall.page.evaluate(
    () => document.querySelector('[data-store-card="eletronicos"]')?.textContent ?? '',
  );
  check('shopping: TechPoint desbloqueada no nível 2',
    !techCard.includes('Shopping nível 2') && techCard.includes('TechPoint'),
  techCard.replace(/\s+/g, ' ').slice(0, 110));
  // Persistência do nível/especiais após recarregar.
  await mall.page.reload();
  await mall.page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 20000 });
  await mall.page.waitForTimeout(1600);
  current = await snap(mall.page);
  check('shopping: nível e melhoria persistem após recarregar',
    current.mall.level === 2 && current.stores[0].level === 3
    && current.economy.ledger.totalUpgrades > 780);
  check('shopping: sem erros de console', mall.errors.length === 0, mall.errors.join(' | '));
  await mall.context.close();

  // Sem saldo: melhorar bloqueado com aviso claro.
  const poorSave = {
    ...mallSave,
    stats: { money: 100, mallLevel: 1, reputation: 4.6 },
    selectedStoreId: 'cafe-aurora',
  };
  const poor = await openGame({ width: 1100, height: 750 }, { seedSave: poorSave });
  await poor.page.click('[data-action="melhorias"]');
  await poor.page.waitForSelector('[data-open-store-upgrades="cafe-aurora"]');
  await poor.page.click('[data-open-store-upgrades="cafe-aurora"]');
  await poor.page.waitForSelector('[data-upgrade-level]');
  await poor.page.waitForTimeout(600);
  text = await poor.page.evaluate(
    () => document.querySelector('[data-panel]')?.textContent ?? '',
  );
  const upgradeDisabled = await poor.page.evaluate(
    () => document.querySelector('[data-upgrade-level]')?.disabled,
  );
  check('melhorias: sem saldo bloqueia com aviso',
    upgradeDisabled && text.includes('Faltam') && text.includes('Sem saldo'));
  check('melhorias sem saldo: sem erros de console',
    poor.errors.length === 0, poor.errors.join(' | '));
  await poor.context.close();

  // Celular: painel de melhorias legível e melhorar por toque.
  const mobile = await openGame({ width: 390, height: 844 }, { touch: true });
  await mobile.page.tap('[data-action="melhorias"]');
  await mobile.page.waitForSelector('[data-open-store-upgrades]');
  await mobile.page.tap('[data-open-store-upgrades]');
  await mobile.page.waitForSelector('[data-upgrade-level]');
  await mobile.page.waitForTimeout(800);
  await shot(mobile.page, 'prompt06-mobile-melhorias.png');
  await mobile.page.tap('[data-upgrade-level]');
  await mobile.page.waitForTimeout(1000);
  current = await snap(mobile.page);
  check('melhorias mobile: melhorar por toque funciona',
    current.stores[0].level === 2 && current.evolution['cafe-aurora'].kitMeshes > 0);
  check('melhorias mobile: sem erros de console',
    mobile.errors.length === 0, mobile.errors.join(' | '));
  await mobile.context.close();
}

// ── Migração dos saves v1/v2 ───────────────────────────────────────────────
if (run('migration')) {
  const v1 = {
    version: 1,
    stats: { money: 18750, mallLevel: 1, reputation: 4.8 },
    camera: { targetX: 0, targetZ: 2, distance: 54 },
    settings: { quality: 'media' },
    selectedStoreId: 'cafe-aurora',
    createdAt: 111,
    updatedAt: 222,
  };
  const { context, page, errors } = await openGame({ width: 1100, height: 750 }, { seedSave: v1 });
  const migrated = await page.evaluate(() => ({
    version: window.__SHOPPING_EMPIRE__.state.version,
    money: window.__SHOPPING_EMPIRE__.state.stats.money,
    quality: window.__SHOPPING_EMPIRE__.state.settings.quality,
    stores: window.__SHOPPING_EMPIRE__.state.stores.length,
  }));
  check('migração v1 → v7 sem perder progresso',
    migrated.version === 9 && migrated.money >= 18750 && migrated.money < 18850
    && migrated.quality === 'media' && migrated.stores === 1,
  JSON.stringify(migrated));
  check('migração: sem erros de console', errors.length === 0, errors.join(' | '));
  await context.close();

  const v2 = {
    version: 2,
    stats: { money: 11500, mallLevel: 1, reputation: 4.6 },
    stores: [
      { id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 1, builtAt: null },
      { id: 'hamburgueria-lote-3', typeId: 'hamburgueria', lotId: 'lote-3', level: 1, builtAt: 10 },
      { id: 'sorveteria-lote-2', typeId: 'sorveteria', lotId: 'lote-2', level: 1, builtAt: 20 },
    ],
    camera: { targetX: 0, targetZ: 2, distance: 54 },
    settings: { quality: 'alta' },
    selectedStoreId: null,
    createdAt: 1,
    updatedAt: 2,
  };
  const second = await openGame({ width: 1100, height: 750 }, { seedSave: v2 });
  const migrated2 = await second.page.evaluate(() => ({
    version: window.__SHOPPING_EMPIRE__.state.version,
    money: window.__SHOPPING_EMPIRE__.state.stats.money,
    stores: window.__SHOPPING_EMPIRE__.state.stores.length,
    employees: window.__SHOPPING_EMPIRE__.state.stores.map((s) => s.employees),
    construction: window.__SHOPPING_EMPIRE__.state.economy.totalConstruction,
  }));
  check('migração v2 → v7 reconstrói gastos e equipe',
    migrated2.version === 9 && migrated2.money >= 11500 && migrated2.money < 11700
    && migrated2.stores === 3 && migrated2.construction === 13500
    && migrated2.employees.every((n) => n > 0),
  JSON.stringify(migrated2));
  check('migração v2: sem erros de console', second.errors.length === 0, second.errors.join(' | '));
  await second.context.close();
}

// ── Mapa cheio: desempenho e visual com 5 lojas ─────────────────────────────
if (run('full')) {
  const fullSave = {
    version: 2,
    stats: { money: 3000, mallLevel: 1, reputation: 4.6 },
    stores: [
      { id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 1, builtAt: null },
      { id: 'restaurante-lote-2', typeId: 'restaurante', lotId: 'lote-2', level: 1, builtAt: 1 },
      { id: 'roupas-lote-3', typeId: 'roupas', lotId: 'lote-3', level: 1, builtAt: 2 },
      { id: 'sorveteria-lote-4', typeId: 'sorveteria', lotId: 'lote-4', level: 1, builtAt: 3 },
      { id: 'hamburgueria-lote-5', typeId: 'hamburgueria', lotId: 'lote-5', level: 1, builtAt: 4 },
    ],
    camera: { targetX: 0, targetZ: 0, distance: 62 },
    settings: { quality: 'alta' },
    selectedStoreId: null,
    createdAt: 1,
    updatedAt: 2,
  };
  const { context, page, errors } = await openGame({ width: 1440, height: 900 }, { seedSave: fullSave });
  const current = await snap(page);
  check('mapa cheio: 5 lojas faturando, nenhum lote livre',
    current.stores.length === 5 && current.freeLots.length === 0
    && current.economy.netPerMin > 300,
  `líquido R$ ${current.economy.netPerMin.toFixed(2)}/min, ${current.drawCalls} draw calls, ${current.triangles} triângulos`);
  await shot(page, 'prompt03-mapa-cheio.png');
  check('mapa cheio: sem erros de console', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Celular (retrato): menu, prévia, construir, persistência ────────────────
if (run('mobile')) {
  const { context, page, errors } = await openGame({ width: 390, height: 844 }, { touch: true });
  await page.tap('[data-action="construir"]');
  await page.waitForSelector('[data-store-card="roupas"]');
  await page.waitForFunction(() => [...document.querySelectorAll('.build-thumb img')]
    .every((img) => img.complete && img.naturalWidth > 0), null, { timeout: 150000 });
  await page.waitForTimeout(500);
  await shot(page, 'prompt03-mobile-menu.png');
  await page.tap('[data-category="moda"]');
  await page.waitForTimeout(400);
  await page.tap('[data-choose-store="roupas"]');
  await page.waitForTimeout(1000);
  let current = await snap(page);
  check('mobile: prévia de posicionamento', current.placement?.typeId === 'roupas' && current.placement.valid);
  await shot(page, 'prompt03-mobile-previa.png');
  await page.tap('[data-placement-confirm]');
  await page.waitForTimeout(1200);
  current = await snap(page);
  const panelText = await page.evaluate(() => document.querySelector('[data-panel]')?.textContent ?? '');
  check('mobile: construir loja de roupas',
    current.money >= 16000 && current.money < 16300
    && current.stores.some((s) => s.typeId === 'roupas')
    && panelText.includes('Vitrine Viva') && panelText.includes('Lucro líquido'),
  `saldo R$ ${current.money.toFixed(2)}`);
  await shot(page, 'prompt03-mobile-loja.png');
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  current = await snap(page);
  check('mobile: persistência após recarregar',
    current.money >= 16000 && current.money < 16400 && current.stores.length === 2);
  // Painel financeiro pelo toque no saldo.
  await page.tap('[data-finance-open]');
  await page.waitForTimeout(700);
  const financeText = await page.evaluate(
    () => document.querySelector('[data-panel]')?.textContent ?? '',
  );
  check('mobile: painel financeiro abre pelo saldo',
    financeText.includes('Finanças do shopping') && financeText.includes('Faturamento por loja')
    && financeText.includes('Café Aurora') && financeText.includes('Vitrine Viva'));
  await shot(page, 'prompt03-mobile-financas.png');
  check('mobile: sem erros de console', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Celular (paisagem): menu de construção ───────────────────────────────────
if (run('landscape')) {
  const { context, page, errors } = await openGame({ width: 844, height: 390 }, { touch: true });
  await page.tap('[data-action="construir"]');
  await page.waitForSelector('[data-store-card="restaurante"]');
  await page.waitForTimeout(700);
  await shot(page, 'prompt03-mobile-paisagem-menu.png');
  check('mobile paisagem: sem erros de console', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── Expansão do mapa (Prompt 07) ────────────────────────────────────────────
if (run('expansion')) {
  const seed = {
    version: 6,
    stats: { money: 40000, mallLevel: 2, reputation: 4.5 },
    stores: [
      { id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 2, employees: 3, specialUpgrades: [], floor: 0, builtAt: null },
      { id: 'sorveteria-lote-2', typeId: 'sorveteria', lotId: 'lote-2', level: 1, employees: 3, specialUpgrades: [], floor: 0, builtAt: 1 },
    ],
    expansionsUnlocked: [],
    camera: { targetX: 0, targetZ: 2, distance: 54 },
    settings: { quality: 'alta' },
    selectedStoreId: null,
    createdAt: 1,
    updatedAt: 2,
  };
  const { context, page, errors } = await openGame({ width: 1440, height: 900 }, { seedSave: seed });
  let current = await snap(page);
  check('expansão: início com 5 setores bloqueados e estágio inicial',
    current.expansionsUnlocked.length === 0
    && current.stage.name === 'Pequena Praça Comercial'
    && Object.values(current.sectors).every((s) => !s.unlocked && s.lockedVisible),
  `${current.drawCalls} draw calls, ${current.triangles} triângulos`);
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
  await page.waitForTimeout(1600);
  await shot(page, 'prompt07-visao-geral-bloqueados.png');

  // Painel Expansão lista os setores com custo/requisito/estado.
  await page.click('[data-action="expansao"]');
  await page.waitForSelector('[data-expansion-card="expansao-oeste"]');
  await page.waitForTimeout(600);
  const panelInfo = await page.evaluate(() => ({
    cards: document.querySelectorAll('[data-expansion-card]').length,
    text: document.querySelector('[data-panel]')?.textContent ?? '',
    lesteDisabled: document.querySelector('[data-expansion-buy="expansao-leste"]')?.disabled,
  }));
  check('expansão: painel lista 5 setores com custo e requisito',
    panelInfo.cards === 5 && panelInfo.text.includes('Setor Oeste')
    && panelInfo.text.includes('R$ 15.000') && panelInfo.text.includes('nível 2')
    && panelInfo.text.includes('+12% vendas') && panelInfo.lesteDisabled === true);
  await shot(page, 'prompt07-painel-expansao.png');

  // Prévia da área bloqueada: destaque pulsante + câmera voa até lá.
  await page.click('[data-expansion-preview="expansao-leste"]');
  await page.waitForTimeout(1600);
  current = await snap(page);
  check('expansão: prévia destaca a área e a câmera voa até o setor',
    current.expansionPreviewId === 'expansao-leste' && current.camera.targetX > 20,
  `câmera x=${current.camera.targetX.toFixed(1)}`);
  await shot(page, 'prompt07-previa-setor.png');

  // Tentar comprar sem nível: aviso claro, nada cobrado.
  const moneyBefore = current.money;
  const denied = await page.evaluate(() => window.__SHOPPING_EMPIRE__.buyExpansion('expansao-leste'));
  await page.waitForTimeout(400);
  current = await snap(page);
  const toastText = await page.evaluate(() => document.querySelector('[data-toast]')?.textContent ?? '');
  check('expansão: sem nível não compra nem cobra',
    denied.ok === false && denied.reason === 'sem-nivel'
    && current.money >= moneyBefore && current.money < moneyBefore + 80 && toastText.includes('nível 3'),
  toastText.slice(0, 90));

  // Comprar o Setor Oeste: saldo deduz, animação libera, XP sobe, estágio avança.
  await page.click('[data-expansion-buy="expansao-oeste"]');
  await page.waitForTimeout(5200); // animação de liberação (headless é lento)
  current = await snap(page);
  check('expansão: comprar deduz, libera 3 lotes, rende XP e avança estágio',
    current.expansionsUnlocked.includes('expansao-oeste')
    && current.money < moneyBefore - 14000 && current.money > moneyBefore - 16000
    && current.sectors['expansao-oeste'].unlockedVisible
    && current.sectors['expansao-oeste'].lotsVisible === 3
    && current.mall.breakdown.parts.expansions === 150
    && current.stage.name === 'Praça Comercial Ampliada'
    && current.economy.ledger.totalExpansion === 15000,
  `saldo R$ ${current.money.toFixed(2)}, estágio ${current.stage.name}`);
  await shot(page, 'prompt07-setor-liberado.png');

  // Construir restaurante no setor de Alimentação com bônus visível.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.camera.focusOn(-36, 0, 52));
  await page.waitForTimeout(900);
  await page.click('[data-action="construir"]');
  await page.waitForSelector('[data-category="alimentacao"]');
  await page.click('[data-category="alimentacao"]');
  await page.waitForTimeout(400);
  await page.click('[data-choose-store="restaurante"]');
  await page.waitForTimeout(900);
  current = await snap(page);
  const barText = await page.evaluate(() => document.querySelector('[data-placement]')?.textContent ?? '');
  check('expansão: prévia no lote do setor mostra o bônus',
    current.placement?.lotId?.startsWith('lote-oeste') && current.placement.valid
    && barText.includes('Bônus do Setor Oeste') && barText.includes('+12%'),
  `${current.placement?.lotId} · ${barText.slice(0, 110)}`);
  await shot(page, 'prompt07-previa-bonus-setor.png');
  await page.click('[data-placement-confirm]');
  await page.waitForTimeout(1400);
  current = await snap(page);
  const storePanelText = await page.evaluate(() => document.querySelector('[data-panel]')?.textContent ?? '');
  const restaurant = await page.evaluate(() => window.__SHOPPING_EMPIRE__.economyReport()
    .stores.find((s) => s.typeId === 'restaurante'));
  check('expansão: loja construída no setor novo com bônus ativo no painel',
    current.stores.some((s) => s.typeId === 'restaurante' && s.lotId.startsWith('lote-oeste'))
    && restaurant.sectorBonusActive === true
    && storePanelText.includes('Bônus do Setor Oeste ativo'),
  `líquido restaurante R$ ${restaurant.netPerMin.toFixed(2)}/min`);

  // Persistência após recarregar.
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 20000 });
  await page.waitForTimeout(1800);
  current = await snap(page);
  check('expansão: setor e loja persistem após recarregar',
    current.expansionsUnlocked.includes('expansao-oeste')
    && current.stores.some((s) => s.typeId === 'restaurante')
    && current.sectors['expansao-oeste'].lotsVisible === 3);
  check('expansão: sem erros de console', errors.length === 0, errors.join(' | '));
  await context.close();

  // Mapa completo: 5 setores, 15 lojas, visão geral e desempenho medido.
  const fullSeed = {
    version: 6,
    stats: { money: 250000, mallLevel: 10, reputation: 4.7 },
    stores: [
      ['cafeteria', 'lote-cafe'], ['petshop', 'lote-2'], ['restaurante', 'lote-oeste-1'],
      ['hamburgueria', 'lote-oeste-2'], ['sorveteria', 'lote-oeste-3'],
      ['roupas', 'lote-leste-1'], ['calcados', 'lote-leste-2'], ['acessorios', 'lote-leste-3'],
      ['cosmeticos', 'lote-norte-1'], ['perfumaria', 'lote-norte-2'],
      ['celulares', 'lote-noroeste-1'], ['eletronicos', 'lote-noroeste-2'],
      ['fliperama', 'lote-nordeste-1'], ['banco', 'lote-nordeste-2'], ['cinema', 'lote-nordeste-3'],
    ].map(([typeId, lotId], i) => ({
      id: `${typeId}-${lotId}`, typeId, lotId, level: 1, employees: 4,
      specialUpgrades: [], floor: 0, builtAt: i,
    })),
    expansionsUnlocked: ['expansao-oeste', 'expansao-leste', 'expansao-norte', 'expansao-noroeste', 'expansao-nordeste'],
    camera: { targetX: 0, targetZ: -20, distance: 150 },
    settings: { quality: 'alta' },
    selectedStoreId: null,
    createdAt: 1,
    updatedAt: 2,
  };
  const full = await openGame({ width: 1440, height: 900 }, { seedSave: fullSeed });
  await full.page.evaluate(() => window.__SHOPPING_EMPIRE__.overview());
  await full.page.waitForTimeout(2200);
  current = await snap(full.page);
  check('expansão: mapa completo com 15 lojas faturando no estágio máximo',
    current.stores.length === 15 && current.stage.name === 'Complexo Comercial Sofisticado'
    && current.economy.netPerMin > 1000 && current.visitors === 29,
  `líquido R$ ${current.economy.netPerMin.toFixed(2)}/min, ${current.drawCalls} draw calls, ${current.triangles} triângulos, câmera dist ${current.camera.distance.toFixed(0)}`);
  await shot(full.page, 'prompt07-mapa-completo.png');
  // Novas lojas de lazer/serviços de perto (setor nordeste).
  await full.page.evaluate(() => window.__SHOPPING_EMPIRE__.focusSector('expansao-nordeste'));
  await full.page.waitForTimeout(1800);
  await shot(full.page, 'prompt07-lazer-servicos.png');
  const near = await snap(full.page);
  check('expansão: câmera alcança o setor distante e desempenho medido de perto',
    near.camera.targetZ < -45,
  `${near.drawCalls} draw calls, ${near.triangles} triângulos`);
  check('expansão mapa completo: sem erros de console', full.errors.length === 0, full.errors.join(' | '));
  await full.context.close();

  // Celular: painel de expansão e prévia.
  const mobile = await openGame({ width: 390, height: 844 }, { touch: true, seedSave: seed });
  await mobile.page.tap('[data-action="expansao"]');
  await mobile.page.waitForSelector('[data-expansion-card="expansao-oeste"]');
  await mobile.page.waitForFunction(() => {
    const panel = document.querySelector('[data-panel]');
    return panel && !panel.hidden && Number(getComputedStyle(panel).opacity) > 0.95;
  }, null, { timeout: 30000 }).catch(() => {});
  await mobile.page.waitForTimeout(600);
  await shot(mobile.page, 'prompt07-mobile-expansao.png');
  await mobile.page.tap('[data-expansion-preview="expansao-oeste"]');
  await mobile.page.waitForTimeout(1600);
  current = await snap(mobile.page);
  check('expansão mobile: painel abre e prévia voa até o setor',
    current.expansionOpen && current.expansionPreviewId === 'expansao-oeste'
    && current.camera.targetX < -20,
  `câmera x=${current.camera.targetX.toFixed(1)}`);
  await shot(mobile.page, 'prompt07-mobile-previa.png');
  check('expansão mobile: sem erros de console', mobile.errors.length === 0, mobile.errors.join(' | '));
  await mobile.context.close();
}



// ── Missões, conquistas e recompensas (Prompt 08) ──────────────────────────
if (run('missions')) {
  const { context, page, errors } = await openGame({ width: 1440, height: 900 });
  await page.click('[data-action="missoes"]');
  await page.waitForSelector('[data-mission-card="main:primeira-loja-nova"]');
  await page.waitForTimeout(700);
  await shot(page, 'prompt08-missoes-principais.png');
  let current = await snap(page);
  check('missões: painel abre com missão atual e diárias do dia',
    current.missionsOpen && current.missions.mainClaimed === 0
    && current.missions.dailyDateKey.length === 10,
  `diárias de ${current.missions.dailyDateKey}, prontas=${current.missions.readyCount}`);

  // Construir de verdade completa a primeira missão e acende o selo.
  await page.evaluate(() => {
    window.__SHOPPING_EMPIRE__.startPlacement('hamburgueria');
    window.__SHOPPING_EMPIRE__.confirmPlacement();
  });
  await page.waitForTimeout(900);
  const badge = await page.evaluate(() => {
    const el = document.querySelector('[data-mission-badge]');
    return { hidden: el.hidden, text: el.textContent };
  });
  current = await snap(page);
  check('missões: construir completa a missão e o selo avisa recompensa pronta',
    !badge.hidden && Number(badge.text) >= 1 && current.missions.readyCount >= 1,
  `selo=${badge.text}, prontas=${current.missions.readyCount}`);

  await page.click('[data-action="missoes"]');
  await page.waitForSelector('[data-claim-mission="main:primeira-loja-nova"]');
  await page.waitForTimeout(600);
  await shot(page, 'prompt08-missao-pronta.png');
  const beforeClaim = await page.evaluate(() => ({
    money: window.__SHOPPING_EMPIRE__.state.stats.money,
    rewards: window.__SHOPPING_EMPIRE__.state.economy.totalRewards,
    bonusXp: window.__SHOPPING_EMPIRE__.state.missions.bonusXp,
  }));
  await page.click('[data-claim-mission="main:primeira-loja-nova"]');
  await page.waitForTimeout(700);
  const afterClaim = await page.evaluate(() => ({
    money: window.__SHOPPING_EMPIRE__.state.stats.money,
    rewards: window.__SHOPPING_EMPIRE__.state.economy.totalRewards,
    bonusXp: window.__SHOPPING_EMPIRE__.state.missions.bonusXp,
    toast: document.querySelector('[data-toast]').textContent,
  }));
  check('missões: resgatar credita dinheiro e XP bônus uma única vez',
    afterClaim.rewards === beforeClaim.rewards + 800
    && afterClaim.bonusXp === beforeClaim.bonusXp + 15
    && afterClaim.money > beforeClaim.money + 700,
  `recompensas R$ ${afterClaim.rewards}, XP bônus ${afterClaim.bonusXp}, aviso="${afterClaim.toast}"`);
  await shot(page, 'prompt08-resgate.png');
  const secondClaim = await page.evaluate(() => {
    const api = window.__SHOPPING_EMPIRE__;
    const result = api.claimMission('main', 'primeira-loja-nova');
    return { ok: result.ok, reason: result.reason, rewards: api.state.economy.totalRewards };
  });
  check('missões: segundo resgate da mesma missão não paga de novo',
    !secondClaim.ok && secondClaim.reason === 'ja-resgatada'
    && secondClaim.rewards === afterClaim.rewards);

  // Clientes reais do tick liberam conquista; aba Conquistas resgata.
  await page.evaluate(() => window.__SHOPPING_EMPIRE__.advanceEconomy(30 * 60000));
  await page.waitForTimeout(800);
  await page.click('[data-mission-tab="conquistas"]');
  await page.waitForSelector('[data-claim-mission="achievement:primeiro-cliente"]');
  await page.waitForTimeout(600);
  await shot(page, 'prompt08-conquistas.png');
  await page.click('[data-claim-mission="achievement:primeiro-cliente"]');
  await page.waitForTimeout(600);
  current = await snap(page);
  check('conquistas: clientes do tick liberam e o resgate registra',
    current.missions.achievementsClaimed >= 1
    && current.missions.stats.customersServed > 100,
  `${Math.floor(current.missions.stats.customersServed)} clientes atendidos`);

  // Diárias do dia com progresso; virada de dia simulada renova o conjunto.
  await page.click('[data-mission-tab="diarias"]');
  await page.waitForTimeout(600);
  await shot(page, 'prompt08-diarias.png');
  const dailyBefore = await page.evaluate(() => {
    const report = window.__SHOPPING_EMPIRE__.missionsReport();
    return {
      dateKey: report.dailyDateKey,
      cards: document.querySelectorAll('[data-mission-card^="daily:"]').length,
      difficulties: report.daily.map((d) => d.difficulty),
    };
  });
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowKey = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  const dailyAfter = await page.evaluate(
    (key) => window.__SHOPPING_EMPIRE__.setMissionDate(key).dailyDateKey,
    tomorrowKey,
  );
  check('diárias: 3 missões do dia e renovação na virada (data simulada)',
    dailyBefore.cards === 3
    && dailyBefore.difficulties.join(',') === 'facil,media,dificil'
    && dailyAfter === tomorrowKey && dailyAfter !== dailyBefore.dateKey,
  `${dailyBefore.dateKey} → ${dailyAfter}`);

  // Persistência: resgates e XP bônus sobrevivem ao recarregar.
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  current = await snap(page);
  check('missões: resgates, XP bônus e contadores persistem após recarregar',
    current.missions.mainClaimed === 1 && current.missions.bonusXp >= 20
    && current.missions.stats.storesBuilt === 1
    && current.economy.ledger.totalRewards >= 900,
  `principais=${current.missions.mainClaimed}, XP bônus=${current.missions.bonusXp}, recompensas=R$ ${current.economy.ledger.totalRewards}`);
  check('missões desktop: sem erros de console', errors.length === 0, errors.join(' | '));
  await context.close();

  // Veterano (save v6, mapa completo): recompensas retroativas, recompensa
  // de nível no painel do shopping e troféu decorativo na praça.
  const veteranSave = {
    version: 6,
    stats: { money: 200000, mallLevel: 6, reputation: 4.8 },
    stores: [
      { id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 4, employees: 6 },
      { id: 'restaurante-lote-oeste-1', typeId: 'restaurante', lotId: 'lote-oeste-1', level: 2, employees: 5 },
    ],
    economy: {
      totalSales: 400000, totalRent: 30000, totalSalaries: 40000,
      totalMaintenance: 8000, totalOperational: 10000, totalConstruction: 18000,
      totalStaffing: 9000, totalUpgrades: 6000, totalExpansion: 245000,
      lastAccrualAt: Date.now(), lastSeenAt: Date.now(),
    },
    expansionsUnlocked: [
      'expansao-oeste', 'expansao-leste', 'expansao-norte',
      'expansao-noroeste', 'expansao-nordeste',
    ],
    camera: { targetX: 0, targetZ: 2, distance: 54 },
    settings: { quality: 'alta' },
    selectedStoreId: null,
    createdAt: 1,
    updatedAt: 2,
  };
  const veteran = await openGame(
    { width: 1440, height: 900 }, { seedSave: veteranSave },
  );
  current = await snap(veteran.page);
  check('missões: save antigo migra com recompensas retroativas prontas',
    current.missions.readyCount >= 5 && current.missions.stats.expansions === 5,
  `prontas=${current.missions.readyCount}`);
  await veteran.page.evaluate(() => window.__SHOPPING_EMPIRE__.openMissions('conquistas'));
  await veteran.page.waitForSelector('[data-claim-mission="achievement:complexo-completo"]');
  await veteran.page.click('[data-claim-mission="achievement:complexo-completo"]');
  await veteran.page.waitForTimeout(800);
  current = await snap(veteran.page);
  check('conquistas: complexo completo coloca o troféu decorativo na praça',
    current.missionDecorations['trofeu-complexo'] === true
    && current.missions.decorations.includes('trofeu-complexo'));
  await veteran.page.evaluate(() => {
    window.__SHOPPING_EMPIRE__.camera.recenter();
  });
  await veteran.page.click('[data-close]');
  await veteran.page.waitForTimeout(1400);
  await shot(veteran.page, 'prompt08-trofeu.png');
  await veteran.page.evaluate(() => window.__SHOPPING_EMPIRE__.openMall());
  await veteran.page.waitForSelector('[data-claim-level="2"]');
  await veteran.page.evaluate(() => {
    document.querySelector('.level-rewards')?.scrollIntoView({ block: 'center' });
  });
  await veteran.page.waitForTimeout(700);
  await shot(veteran.page, 'prompt08-recompensa-nivel.png');
  const levelClaim = await veteran.page.evaluate(() => {
    const api = window.__SHOPPING_EMPIRE__;
    const before = api.state.economy.totalRewards;
    document.querySelector('[data-claim-level="2"]').click();
    return { before, after: api.state.economy.totalRewards };
  });
  check('nível: recompensa do nível 2 resgatável no painel do shopping',
    levelClaim.after === levelClaim.before + 1500,
  `recompensas R$ ${levelClaim.before} → R$ ${levelClaim.after}`);
  check('missões veterano: sem erros de console',
    veteran.errors.length === 0, veteran.errors.join(' | '));
  await veteran.context.close();

  // Celular: barra com 5 ações cabe, painel legível em retrato.
  const mobile = await openGame({ width: 390, height: 844 }, { touch: true });
  const bar = await mobile.page.evaluate(() => {
    const buttons = [...document.querySelectorAll('.hud-bottom .action-button')];
    return {
      count: buttons.length,
      fits: buttons.every((btn) => {
        const rect = btn.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= window.innerWidth && rect.width > 52;
      }),
      labels: buttons.map((btn) => btn.querySelector('.action-label').textContent),
    };
  });
  check('missões mobile: barra inferior com 5 ações cabe na tela',
    bar.count === 5 && bar.fits && bar.labels.includes('Missões'),
  bar.labels.join(' · '));
  await mobile.page.tap('[data-action="missoes"]');
  await mobile.page.waitForSelector('[data-mission-card="main:primeira-loja-nova"]');
  await mobile.page.waitForTimeout(700);
  await shot(mobile.page, 'prompt08-mobile-missoes.png');
  await mobile.page.tap('[data-mission-tab="diarias"]');
  await mobile.page.waitForTimeout(600);
  await shot(mobile.page, 'prompt08-mobile-diarias.png');
  current = await snap(mobile.page);
  check('missões mobile: painel abre e troca de aba por toque',
    current.missionsOpen);
  check('missões mobile: sem erros de console',
    mobile.errors.length === 0, mobile.errors.join(' | '));
  await mobile.context.close();
}


await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} verificação(ões) falharam: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nTodas as verificações passaram. Capturas em screenshots/.');
