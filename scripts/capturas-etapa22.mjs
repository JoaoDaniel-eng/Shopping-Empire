// Etapa 22 Fase 1 — capturas dos modelos de referência low-poly isolados.
// Uso: node scripts/capturas-etapa22.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pageFile = join(root, 'referencia/modelos-etapa22.html');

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

// Módulos ES não carregam via file:// (CORS): serve o projeto em HTTP local.
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const server = createServer((req, res) => {
  const path = join(root, decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
  if (!path.startsWith(root) || !existsSync(path)) { res.writeHead(404).end(); return; }
  const ext = path.slice(path.lastIndexOf('.'));
  res.writeHead(200, { 'content-type': MIME[ext] ?? 'application/octet-stream' });
  res.end(readFileSync(path));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({
  executablePath: findChromium(),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
page.setDefaultTimeout(60000);
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(String(err)));

const shots = [
  ['close-visitante', 'etapa22-visitante.png'],
  ['close-visitante-homem', 'etapa22-visitante-homem.png'],
  ['close-funcionaria', 'etapa22-funcionaria.png'],
  ['close-seguranca', 'etapa22-seguranca.png'],
  ['close-seda', 'etapa22-seda.png'],
  ['grupo', 'etapa22-grupo.png'],
  ['variantes', 'etapa22-variantes.png'],
  ['antes-depois', 'etapa22-antes-depois.png'],
  ['mapa-perto', 'etapa22-mapa-perto.png'],
  ['mapa-longe', 'etapa22-mapa-longe.png'],
];

for (const [view, file] of shots) {
  await page.goto(`${base}/referencia/modelos-etapa22.html?view=${view}&t=1.35`);
  try {
    await page.waitForFunction(() => window.__REF__, null, { timeout: 30000 });
  } catch (err) {
    console.error(`Timeout em ${view}. Erros até aqui:`, errors);
    throw err;
  }
  await page.waitForTimeout(450);
  const info = await page.evaluate(() => window.__REF__);
  await page.screenshot({ path: join(root, 'screenshots', file) });
  console.log(`${file} drawCalls=${info.drawCalls} tris=${info.triangles} stats=${JSON.stringify(info.stats)}`);
}

await browser.close();
server.close();
if (errors.length) {
  console.error('Erros de console:', errors);
  process.exit(1);
}
console.log('OK — capturas da Etapa 22 geradas sem erros de console.');
