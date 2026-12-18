// Gera src/ui/thumbnailData.js (lojas) e src/ui/decorationThumbnailData.js
// (decorações, Etapa 11): miniaturas dos cards dos catálogos, renderizadas
// a partir dos modelos 3D reais usando o próprio jogo no Chromium headless.
//
// Uso (após mudar algum modelo):
//   npm run build:single && npm run thumbnails && npm run build:single
//
// As imagens ficam embutidas no jogo para o menu abrir instantâneo em
// qualquer aparelho, sem renderizar 44 modelos em runtime.

import { chromium } from 'playwright-core';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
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

const browser = await chromium.launch({
  executablePath: findChromium(),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 620 } });
page.setDefaultTimeout(300000);
await page.goto(`file://${gameFile}`);
await page.waitForFunction(() => window.__SHOPPING_EMPIRE__?.renderThumbnails, null, { timeout: 60000 });
console.log('Renderizando miniaturas dos modelos… (renderização por software demora)');
const thumbnails = await page.evaluate(() => window.__SHOPPING_EMPIRE__.renderThumbnails());
console.log('Renderizando miniaturas das decorações…');
const decorThumbnails = await page.evaluate(
  () => window.__SHOPPING_EMPIRE__.renderDecorationThumbnails(),
);
await browser.close();

const entries = Object.entries(thumbnails);
if (entries.length !== 44) {
  console.error(`Esperava 44 miniaturas, vieram ${entries.length}.`);
  process.exit(1);
}
const body = entries
  .map(([id, url]) => `  ${JSON.stringify(id)}: ${JSON.stringify(url)},`)
  .join('\n');
const file = `// Miniaturas dos cards do menu de construção: renders dos modelos 3D reais
// de cada loja, gerados por scripts/generate-thumbnails.mjs a partir de
// src/scene/stores.js. Não edite à mão — regenere quando os modelos mudarem:
//   npm run build:single && npm run thumbnails && npm run build:single
export const THUMBNAIL_DATA = {
${body}
};
`;
writeFileSync(join(root, 'src/ui/thumbnailData.js'), file);
const totalKb = Math.round(entries.reduce((sum, [, url]) => sum + url.length, 0) / 1024);
console.log(`OK: ${entries.length} miniaturas gravadas em src/ui/thumbnailData.js (~${totalKb} KB em data URLs).`);

const decorEntries = Object.entries(decorThumbnails);
if (decorEntries.length !== 23) {
  console.error(`Esperava 23 miniaturas de decoração, vieram ${decorEntries.length}.`);
  process.exit(1);
}
const decorBody = decorEntries
  .map(([id, url]) => `  ${JSON.stringify(id)}: ${JSON.stringify(url)},`)
  .join('\n');
const decorFile = `// Miniaturas do catálogo Decorar (Etapa 11): renders dos modelos 3D reais
// de cada objeto, gerados por scripts/generate-thumbnails.mjs a partir de
// src/scene/decorationModels.js. Não edite à mão — regenere quando os
// modelos mudarem:
//   npm run build:single && npm run thumbnails && npm run build:single
export const DECORATION_THUMBNAIL_DATA = {
${decorBody}
};
`;
writeFileSync(join(root, 'src/ui/decorationThumbnailData.js'), decorFile);
const decorKb = Math.round(decorEntries.reduce((sum, [, url]) => sum + url.length, 0) / 1024);
console.log(`OK: ${decorEntries.length} miniaturas gravadas em src/ui/decorationThumbnailData.js (~${decorKb} KB em data URLs).`);
