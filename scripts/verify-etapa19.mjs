// Verificação headless da Etapa 19 (finanças avançadas) sobre o arquivo
// único e o servidor local: abrir a central financeira, navegar pelas
// abas, contratar empréstimo pela interface (com confirmação), antecipar
// parcela, criar reserva pelo formulário, filtrar o histórico, relatório
// com gráfico, investimentos, persistência após recarregar, mobile,
// servidor local (health + página) e zero erros de console.
// Uso: npm run build:single && npm run build && node scripts/verify-etapa19.mjs

import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInitialState } from '../src/state/gameState.js';
import { accrueEconomy } from '../src/systems/economy.js';
import { buildStore } from '../src/systems/construction.js';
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

const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.split('=')[1] : null;
const runSection = (name) => !only || only === name;
const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
};

/** Save com histórico financeiro real (30 min de operação registrados). */
function financeSave() {
  const now = Date.now();
  const start = now - 35 * 60000;
  const state = createInitialState(start);
  state.settings.quality = 'baixa';
  state.stats.money = 120000;
  buildStore(state, 'sorveteria', 'lote-2', start + 60000);
  buildStore(state, 'roupas', 'lote-3', start + 120000);
  state.economy.lastAccrualAt = start + 120000;
  accrueEconomy(state, now - 60000);
  if (state.guidance?.tutorial) state.guidance.tutorial.status = 'concluido';
  // Presente agora: sem diálogo de retorno offline bloqueando a tela.
  state.offline.lastAccessAt = now;
  state.economy.lastSeenAt = now;
  state.updatedAt = now;
  sanitizeAdministrationState(state, null, now);
  return JSON.parse(JSON.stringify(state));
}

const browser = await chromium.launch({
  executablePath: findChromium(),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});

async function openGame(viewport, { touch = false, seedSave = null, url = null } = {}) {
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
  await page.goto(url ?? `file://${gameFile}`);
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(1800);
  return { context, page, errors };
}
const snap = (page) => page.evaluate(() => window.__SHOPPING_EMPIRE__.snapshot());
const shot = async (page, name) => {
  try {
    await page.screenshot({ path: join(root, 'screenshots', name), animations: 'disabled', timeout: 90000 });
  } catch {
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(root, 'screenshots', name), animations: 'disabled', timeout: 90000 });
  }
};

// ── 1) Central financeira desktop: abas, empréstimo, reserva, histórico ───
if (runSection('central')) {
  const { context, page, errors } = await openGame(
    { width: 1280, height: 860 }, { seedSave: financeSave() },
  );
  let snapshot = await snap(page);
  check('save com histórico financeiro abre (baldes registrados)',
    snapshot.finance.buckets >= 10 && snapshot.finance.events >= 2,
    `${snapshot.finance.buckets} baldes, ${snapshot.finance.events} eventos`);

  await page.click('[data-finance-open]');
  await page.waitForSelector('[data-fin-tab="emprestimos"]');
  const tabLabels = await page.evaluate(
    () => [...document.querySelectorAll('[data-fin-tab]')].map((el) => el.textContent.trim()),
  );
  check('central com as 8 abas',
    JSON.stringify(tabLabels) === JSON.stringify([
      'Visão geral', 'Receitas', 'Despesas', 'Relatórios', 'Histórico',
      'Empréstimos', 'Investimentos', 'Reservas',
    ]), tabLabels.join(', '));
  await page.waitForSelector('[data-fin-body="visao"]');
  const overviewText = await page.textContent('[data-fin-body="visao"]');
  check('visão geral com saldo livre, saúde e fatores',
    /Saldo livre para gastar/.test(overviewText)
    && /Saúde financeira:/.test(overviewText)
    && /Margem líquida/.test(overviewText)
    && /Histórico financeiro registrado desde/.test(overviewText));
  await shot(page, 'etapa19-visao-geral.png');

  await page.click('[data-fin-tab="receitas"]');
  await page.waitForSelector('[data-fin-body="receitas"]');
  const revenueText = await page.textContent('[data-fin-body="receitas"]');
  check('aba Receitas por estabelecimento + estacionamento',
    /Faturamento por estabelecimento/.test(revenueText)
    && /Estacionamento pago/.test(revenueText)
    && /Ingressos das atrações/.test(revenueText));

  await page.click('[data-fin-tab="despesas"]');
  await page.waitForSelector('[data-fin-body="despesas"]');
  const expensesText = await page.textContent('[data-fin-body="despesas"]');
  check('aba Despesas por tipo (salários/manutenção/marketing)',
    /Salários das equipes/.test(expensesText)
    && /Manutenção das lojas/.test(expensesText)
    && /Marketing:/.test(expensesText));

  await page.click('[data-fin-tab="relatorios"]');
  await page.waitForSelector('.fin-chart');
  const reportText = await page.textContent('[data-fin-body="relatorios"]');
  check('relatório com gráfico, rentabilidade por loja e setor',
    /Receita × despesas/.test(reportText)
    && /Rentabilidade por estabelecimento/.test(reportText)
    && /Rentabilidade por setor/.test(reportText));
  await shot(page, 'etapa19-relatorios.png');

  await page.click('[data-fin-tab="historico"]');
  await page.waitForSelector('[data-fin-history-category]');
  await page.selectOption('[data-fin-history-category]', 'construcao');
  await page.waitForTimeout(600);
  const historyText = await page.textContent('[data-fin-body="historico"]');
  check('histórico filtrado por categoria mostra as construções',
    /Construção de Sorveteria|Construção de/.test(historyText)
    && !/Salários \(operação/.test(historyText),
    historyText.replace(/\s+/g, ' ').slice(0, 140));
  await page.selectOption('[data-fin-history-category]', 'todas');
  await page.waitForTimeout(600);
  await shot(page, 'etapa19-historico.png');

  // Empréstimo pela interface, com ticks rodando (botão não desanexa).
  await page.click('[data-fin-tab="emprestimos"]');
  await page.waitForSelector('[data-fin-loan="medio"]');
  const loansText = await page.textContent('[data-fin-body="emprestimos"]');
  check('ofertas com juros, custo total e parcelas',
    /Limite de crédito total/.test(loansText)
    && /Juros totais:/.test(loansText)
    && /custo total/.test(loansText)
    && /parcelas de/.test(loansText));
  await page.waitForTimeout(3200); // ticks econômicos rodando
  const moneyBefore = (await snap(page)).money;
  await page.click('[data-fin-loan="medio"]');
  await page.waitForSelector('[data-fin-loan-confirm="medio"]');
  await page.click('[data-fin-loan-confirm="medio"]');
  await page.waitForTimeout(900);
  snapshot = await snap(page);
  check('empréstimo médio contratado pela interface',
    snapshot.finance.loans.length === 1
    && snapshot.finance.loans[0].tierId === 'medio'
    && snapshot.money > moneyBefore,
    `saldo ${Math.round(moneyBefore)} → ${Math.round(snapshot.money)}`);
  await shot(page, 'etapa19-emprestimos.png');

  // Antecipar parcela pela interface.
  await page.click('[data-fin-pay-next]');
  await page.waitForTimeout(900);
  snapshot = await snap(page);
  check('parcela antecipada pela interface (1 paga)',
    snapshot.finance.loans[0]?.paidInstallments === 1,
    `pagas ${snapshot.finance.loans[0]?.paidInstallments}`);

  // Investimentos: oportunidades reais com rota.
  await page.click('[data-fin-tab="investimentos"]');
  await page.waitForSelector('[data-fin-route]');
  const investmentsText = await page.textContent('[data-fin-body="investimentos"]');
  check('investimentos com payback e investimentos já feitos',
    /Prazo de retorno:/.test(investmentsText)
    && /Investimentos já feitos/.test(investmentsText)
    && /Total investido registrado/.test(investmentsText));
  await shot(page, 'etapa19-investimentos.png');

  // Reserva pelo formulário.
  await page.click('[data-fin-tab="reservas"]');
  await page.waitForSelector('[data-fin-create-reserve]');
  await page.fill('[data-fin-new-name]', 'Próxima expansão');
  await page.fill('[data-fin-new-goal]', '30000');
  await page.fill('[data-fin-new-deposit]', '10000');
  await page.waitForTimeout(1600); // tick não apaga o formulário
  const nameKept = await page.evaluate(
    () => document.querySelector('[data-fin-new-name]')?.value,
  );
  check('formulário da reserva sobrevive aos ticks', nameKept === 'Próxima expansão');
  await page.click('[data-fin-create-reserve]');
  await page.waitForTimeout(900);
  snapshot = await snap(page);
  check('reserva criada e guardado fora do saldo livre',
    snapshot.finance.reserves.length === 1
    && snapshot.finance.reserves[0].amount === 10000
    && Math.abs(snapshot.finance.spendable - (snapshot.money - 10000)) < 2,
    `livre ${Math.round(snapshot.finance.spendable)} de ${Math.round(snapshot.money)}`);
  await shot(page, 'etapa19-reservas.png');

  // Persistência após recarregar.
  await page.reload();
  await page.waitForFunction(() => window.__SHOPPING_EMPIRE__, null, { timeout: 30000 });
  await page.waitForTimeout(1800);
  snapshot = await snap(page);
  check('empréstimo e reserva persistem após recarregar',
    snapshot.finance.loans.length === 1
    && snapshot.finance.loans[0].paidInstallments === 1
    && snapshot.finance.reserves.length === 1
    && snapshot.finance.reserves[0].amount === 10000);
  await page.click('[data-finance-open]');
  await page.click('[data-fin-tab="emprestimos"]');
  await page.waitForSelector('[data-fin-pay-next]');
  check('central reabre com a dívida visível', true);

  check('zero erros de console (desktop)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── 2) Mobile: central legível e clicável ──────────────────────────────────
if (runSection('mobile')) {
  const { context, page, errors } = await openGame(
    { width: 390, height: 844 }, { touch: true, seedSave: financeSave() },
  );
  await page.tap('[data-finance-open]');
  await page.waitForSelector('[data-fin-tab="emprestimos"]');
  await page.tap('[data-fin-tab="emprestimos"]');
  await page.waitForSelector('[data-fin-loan="pequeno"]');
  await page.waitForTimeout(2200);
  await page.tap('[data-fin-loan="pequeno"]');
  await page.waitForSelector('[data-fin-loan-confirm="pequeno"]');
  await page.tap('[data-fin-loan-confirm="pequeno"]');
  await page.waitForTimeout(900);
  const snapshot = await snap(page);
  check('mobile: empréstimo pequeno contratado pelo toque',
    snapshot.finance.loans.length === 1
    && snapshot.finance.loans[0].tierId === 'pequeno');
  await shot(page, 'etapa19-mobile-emprestimos.png');
  await page.tap('[data-fin-tab="relatorios"]');
  await page.waitForSelector('.fin-chart');
  await shot(page, 'etapa19-mobile-relatorios.png');
  check('zero erros de console (mobile)', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ── 3) Servidor local: health + página do build ────────────────────────────
if (runSection('servidor')) {
  const port = 3219;
  const server = spawn('node', ['server/index.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), DATABASE_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    let health = null;
    for (let i = 0; i < 40 && !health; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/health`);
        if (res.ok) health = await res.json();
      } catch { /* subindo */ }
      if (!health) await new Promise((r) => setTimeout(r, 500));
    }
    check('servidor local responde /health', Boolean(health),
      health ? `versão ${health.version} db ${health.db}` : 'sem resposta');
    if (health) {
      const { context, page, errors } = await openGame(
        { width: 1024, height: 768 },
        { seedSave: financeSave(), url: `http://127.0.0.1:${port}/` },
      );
      await page.click('[data-finance-open]');
      await page.waitForSelector('[data-fin-tab="reservas"]');
      check('central financeira abre no servidor local', true);
      await shot(page, 'etapa19-servidor.png');
      check('zero erros de console (servidor)', errors.length === 0, errors.join(' | '));
      await context.close();
    }
  } finally {
    server.kill('SIGTERM');
  }
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} falha(s): ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nVerificação da Etapa 19 concluída sem falhas.');
