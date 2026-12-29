import { chromium } from 'playwright-core'; import fs from 'fs';
const EXE=process.env.HOME+'/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell';
fs.mkdirSync('/tmp/vibframes',{recursive:true});
const b=await chromium.launch({executablePath:EXE,args:['--disable-gpu','--no-sandbox']});
const p=await (await b.newContext({viewport:{width:1280,height:720}})).newPage();
await p.addInitScript(()=>{ window.__cls=0; window.__shifts=[];
  new PerformanceObserver(l=>{ for(const e of l.getEntries()){ if(!e.hadRecentInput){ window.__cls+=e.value; window.__shifts.push({v:+e.value.toFixed(4),t:Math.round(e.startTime)}); } } }).observe({type:'layout-shift',buffered:true});
});
await p.goto('http://127.0.0.1:18083/',{waitUntil:'load'}); await p.waitForTimeout(1500); await p.evaluate(()=>{document.querySelectorAll('canvas').forEach(c=>c.remove())});
// element stability during hover/click on buttons
const boxOf=async sel=>p.evaluate(s=>{const r=document.querySelector(s).getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,transform:getComputedStyle(document.querySelector(s)).transform}},sel);
const results={};
for(const sel of ['#btnCheckpoint','#btnRestore','#btnFork']){
  const before=await boxOf(sel); const c=await p.evaluate(s=>{const r=document.querySelector(s).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}},sel);
  await p.mouse.move(c.x,c.y); await p.waitForTimeout(600); const hover=await boxOf(sel);
  await p.mouse.down(); await p.waitForTimeout(250); const down=await boxOf(sel); await p.mouse.up(); await p.waitForTimeout(400);
  results[sel]={before,hover,down,stable:JSON.stringify(before)===JSON.stringify(hover)&&JSON.stringify(before)===JSON.stringify(down)};
  // close any modal opened
  await p.keyboard.press('Escape'); await p.evaluate(()=>document.querySelectorAll('.modal-back.open').forEach(m=>m.classList.remove('open'))); await p.waitForTimeout(300);
}
console.log(JSON.stringify(results));
// scroll frames
await p.evaluate(()=>scrollTo(0,0)); await p.waitForTimeout(400);
const cdp=await p.context().newCDPSession(p);
for(let i=0;i<24;i++){ await p.mouse.wheel(0,160); await p.waitForTimeout(80); const {data}=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false}); fs.writeFileSync(`/tmp/vibframes/f${String(i).padStart(3,'0')}.png`,Buffer.from(data,'base64')); }
const cls=await p.evaluate(()=>({cls:+window.__cls.toFixed(4),shifts:window.__shifts.slice(0,10),scrollY}));
console.log(JSON.stringify({results,cls},null,1));
await b.close();
