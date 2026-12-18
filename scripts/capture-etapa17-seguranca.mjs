// Captura complementar da Etapa 17 (segurança visível na entrada).
import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInitialState } from '../src/state/gameState.js';
import { baseRoster } from '../src/systems/staff.js';
import { storeDefById } from '../src/data/catalog.js';
import { sanitizeAdministrationState } from '../src/systems/administration.js';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
function findChromium(){const cache=join(homedir(),'.cache','ms-playwright');for(const dir of readdirSync(cache).sort().reverse()){for(const rel of ['chrome-linux/chrome','chrome-linux/headless_shell']){const c=join(cache,dir,rel);if(existsSync(c))return c;}}}
const state=createInitialState();state.version=15;delete state.operations;
state.stats.money=2000000;state.stats.mallLevel=7;state.reputation={...state.reputation,score:75};state.stats.reputation=75;
state.expansionsUnlocked=['expansao-oeste','expansao-leste','expansao-norte','expansao-noroeste','expansao-nordeste'];
state.architecture.floorsUnlocked=2;
const plan=[['cafeteria','lote-cafe'],['roupas','lote-2'],['celulares','lote-3'],['cosmeticos','lote-4'],['cinema','lote-5'],['restaurante','lote-oeste-1'],['calcados','lote-oeste-2'],['eletronicos','lote-oeste-3'],['perfumaria','lote-leste-1'],['fliperama','lote-leste-2'],['hamburgueria','lote-leste-3'],['acessorios','lote-norte-1']];
state.stores=plan.map(([typeId,lotId])=>{const def=storeDefById(typeId);return{id:`${typeId}-veterano`,typeId,lotId,level:2,employees:def.staffBase,staff:baseRoster(def,`${typeId}-veterano`),specialUpgrades:[],floor:0,builtAt:null};});
sanitizeAdministrationState(state,null,Date.now());
const browser=await chromium.launch({executablePath:findChromium(),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const context=await browser.newContext({viewport:{width:1280,height:800}});
await context.addInitScript((save)=>{localStorage.setItem('shopping-empire-save',JSON.stringify(save));},JSON.parse(JSON.stringify(state)));
const page=await context.newPage();page.setDefaultTimeout(90000);
await page.goto(`file://${join(root,'shopping-empire.html')}`);
await page.waitForFunction(()=>window.__SHOPPING_EMPIRE__);
await page.waitForTimeout(1800);
await page.evaluate(()=>{
  const game=window.__SHOPPING_EMPIRE__;
  game.buySecurityInfra('cameras');game.buySecurityInfra('postos');game.buySecurityInfra('central-monitoramento');
  game.camera.focusOn(0,16,52);
});
await page.waitForTimeout(2200);
await page.screenshot({path:join(root,'screenshots','etapa17-seguranca-cameras-posto.png')});
console.log(await page.evaluate(()=>window.__SHOPPING_EMPIRE__.operationsSceneState()));
await browser.close();
