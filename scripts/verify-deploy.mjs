import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
let exe;
const cache=join(homedir(),'.cache','ms-playwright');
for (const dir of readdirSync(cache).sort().reverse()) {
  for (const rel of ['chrome-linux/chrome','chrome-linux/headless_shell']) {
    const c=join(cache,dir,rel); if (existsSync(c)) { exe=c; break; }
  } if (exe) break;
}
const browser=await chromium.launch({executablePath:exe,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1280,height:800}});
const errors=[];
page.on('console',m=>{ if(m.type()==='error') errors.push(m.text()); });
page.on('pageerror',e=>errors.push(String(e)));
await page.goto(process.env.GAME_URL || 'https://shopping-empire.onrender.com/',{waitUntil:'load',timeout:60000});
await page.waitForTimeout(6000);
const state=await page.evaluate(()=>({
  hasCanvas: !!document.querySelector('canvas'),
  hudText: document.getElementById('hud')?.innerText?.slice(0,200) ?? '',
  debug: typeof window.__shoppingEmpire,
}));
console.log(JSON.stringify(state,null,1));
await page.screenshot({path:'/home/hatch/workspace/shopping-empire/screenshots/deploy-producao.png'});
console.log('console errors:',errors.length, errors.slice(0,3));
await browser.close();
