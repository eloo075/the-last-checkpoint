import { chromium } from 'playwright-core';
import fs from 'fs';
const EXE = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell';
const FPS = 60, DT = 1000 / FPS;
const BENCH = process.argv.includes('--bench');
fs.rmSync('frames', { recursive: true, force: true }); fs.mkdirSync('frames');
const events = [];
const browser = await chromium.launch({ executablePath: EXE, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage','--force-device-scale-factor=1'] });
const ctx = await browser.newContext({ viewport: { width: +(process.env.VW||1280), height: +(process.env.VH||720) }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await page.addInitScript(() => {
  Object.defineProperty(window, 'devicePixelRatio', { get: () => +(window.__DPR||0.75) });
  window.confirm = () => true;
  let vnow = 0; const epoch = Date.now();
  const rafQ = new Map(); let rafId = 0;
  const timers = new Map(); let timerId = 0;
  performance.now = () => vnow;
  Date.now = () => epoch + vnow;
  window.requestAnimationFrame = cb => { const id = ++rafId; rafQ.set(id, cb); return id; };
  window.cancelAnimationFrame = id => rafQ.delete(id);
  window.setTimeout = (cb, ms = 0, ...a) => { const id = ++timerId; timers.set(id, { at: vnow + ms, cb, a, iv: 0 }); return id; };
  window.setInterval = (cb, ms = 0, ...a) => { const id = ++timerId; timers.set(id, { at: vnow + Math.max(ms, 1), cb, a, iv: Math.max(ms, 1) }); return id; };
  window.clearTimeout = id => timers.delete(id);
  window.clearInterval = id => timers.delete(id);
  window.__step = ms => {
    vnow += ms;
    for (let guard = 0; guard < 500; guard++) {
      let due = null;
      for (const [id, t] of timers) if (t.at <= vnow && (!due || t.at < due.t.at)) due = { id, t };
      if (!due) break;
      if (due.t.iv) due.t.at = vnow + due.t.iv; else timers.delete(due.id);
      try { due.t.cb(...due.t.a); } catch (e) {}
    }
    const cbs = [...rafQ.values()]; rafQ.clear();
    for (const cb of cbs) { try { cb(vnow); } catch (e) {} }
    return vnow;
  };
  window.addEventListener('DOMContentLoaded', () => {
    const c = document.createElement('div'); c.id = 'fakeCursor';
    c.style.cssText = 'position:fixed;z-index:99999;width:24px;height:24px;pointer-events:none;left:640px;top:360px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.7))';
    c.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M4 2 L20 12 L12.5 13.5 L16 21 L13 22.5 L9.5 14.5 L4 19 Z" fill="#fff" stroke="#111" stroke-width="1.4"/></svg>';
    document.body.appendChild(c);
    window.__cur = { x: 640, y: 360 };
    window.__setCursor = (x, y) => {
      window.__cur = { x, y }; c.style.left = x + 'px'; c.style.top = y + 'px';
      document.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
    };
    window.__ripple = () => {
      const r = document.createElement('div');
      r.style.cssText = `position:fixed;z-index:99998;left:${window.__cur.x-15}px;top:${window.__cur.y-15}px;width:30px;height:30px;border:2px solid #ffb347;border-radius:50%;pointer-events:none;opacity:.95`;
      document.body.appendChild(r);
      r.animate([{ opacity: 0.95 }, { opacity: 0 }], { duration: 450, easing: 'ease-out' });
      setTimeout(() => r.remove(), 500);
    };
  });
});
const cdp = await ctx.newCDPSession(page);
await page.goto('http://127.0.0.1:18083/', { waitUntil: 'load' });
await page.waitForTimeout(2500);
await page.evaluate(() => { if (window.__lenis) window.__lenis.stop(); document.documentElement.style.background='#07080d'; document.body.style.backgroundColor='#07080d'; }); // real time: initial fetch + 3D init (virtual clock frozen)
let frame = 0;
const ease = k => 1 - Math.pow(1 - k, 3);
const easeIO = k => k < .5 ? 4*k*k*k : 1 - Math.pow(-2*k + 2, 3) / 2;
let cursor = { x: 640, y: 360 };
let lastScrollY = 0;
const pending=[];
async function shot() {
  const idx=frame++;
  const p=cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: +(process.env.Q||90), captureBeyondViewport: false, optimizeForSpeed: true, clip: { x: 0, y: 0, width: 1280, height: 720, scale: +(process.env.CLIPSCALE||0.75) } })
    .then(({data})=>fs.writeFileSync(`frames/f${String(idx).padStart(5,'0')}.jpg`, Buffer.from(data,'base64')));
  pending.push(p);
  if(pending.length>=3) await pending.shift();
}
async function stepFrames(n, fn) {
  for (let i = 0; i < n; i++) {
    const act = fn ? fn(i / Math.max(n - 1, 1), i) : null;
    if (act && act.scrollY !== undefined) lastScrollY = act.scrollY;
    await page.evaluate(a => {
      if (a) {
        if (a.cursor) window.__setCursor(a.cursor[0], a.cursor[1]);
        if (a.scrollY !== undefined) window.scrollTo(0, a.scrollY);
        if (a.type !== undefined) { const el = document.getElementById('input'); el.focus(); el.value = a.type; el.dispatchEvent(new Event('input', { bubbles: true })); }
        if (a.click) { window.__ripple(); document.querySelector(a.click)?.click(); }
        if (a.eval) eval(a.eval);
      }
      window.__step(1000 / 60);
    }, act);
    if(!process.env.NOSHOT) await shot(); else frame++;
    if (BENCH && frame >= 120) return;
  }
}
const secs = s => Math.round(s * FPS);
function mark(name) { events.push({ name, t: +(frame / FPS).toFixed(3) }); console.log(name, (frame / FPS).toFixed(2)); }
async function center(sel) {
  return page.evaluate(s => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, sel);
}
async function scrollToEl(sel, dur = 0.9) { mark('scroll_'+sel.replace(/[^a-z0-9]/gi,''));
  const target = await page.evaluate(s => { const el = document.querySelector(s); if (!el) return null;
    return Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, el.getBoundingClientRect().top + scrollY - innerHeight / 2 + el.offsetHeight / 2)); }, sel);
  if (target === null) throw new Error('missing ' + sel);
  const from = await page.evaluate(() => scrollY);
  await stepFrames(secs(dur), k => ({ scrollY: from + (target - from) * easeIO(k) }));
}
async function moveTo(pt, dur = 0.8) {
  const from = { ...cursor };
  await stepFrames(secs(dur), k => { const e = easeIO(k); cursor = { x: Math.round(from.x + (pt.x - from.x) * e), y: Math.round(from.y + (pt.y - from.y) * e) }; return { cursor: [cursor.x, cursor.y] }; });
}
async function clickSel(sel, name, moveDur = 0.8) {
  const vis = await page.evaluate(s => { const el=document.querySelector(s); if(!el) return false; const b=el.getBoundingClientRect(); return b.top>70 && b.bottom<innerHeight-40; }, sel);
  if (!vis) await scrollToEl(sel, 1.1);
  const pt = await center(sel); if (!pt) throw new Error('missing ' + sel);
  await moveTo(pt, moveDur);
  await stepFrames(secs(0.18));
  mark(name);
  await stepFrames(1, () => ({ click: sel }));
}
async function typeText(sel, text, name) {
  await clickSel(sel, name + '_focus', 0.7);
  mark(name + '_type_start');
  const per = 4; // 1 char per 4 frames = 15 chars/s, even cadence
  await stepFrames(text.length * per, (k, i) => ({ type: text.slice(0, Math.floor(i / per) + 1) }));
  mark(name + '_type_end');
  await stepFrames(secs(0.35));
}
const tStart = Date.now();
mark('rec_start');
await stepFrames(secs(1.0));
if (BENCH) await stepFrames(secs(1.0), k => ({ scrollY: 500 * easeIO(k) }));
await stepFrames(secs(0.6)); mark('hook');
if (!BENCH) {
  await moveTo({ x: 330, y: 360 }, 1.0);
  await typeText('#input', 'My name is Jack. Remember that I love making things that win.', 'memory1');
  await clickSel('#composer button[type=submit]', 'send1', 0.6);
  await stepFrames(secs(2.0)); mark('reply1');
  await typeText('#input', 'Remember: you promised to never forget me.', 'memory2');
  await clickSel('#composer button[type=submit]', 'send2', 0.6);
  await stepFrames(secs(1.9)); mark('reply2');
  await clickSel('#btnCheckpoint', 'checkpoint_click', 0.85);
  await stepFrames(secs(1.7)); mark('sacrifice_modal');
  const n = await page.evaluate(() => document.querySelectorAll('#memoryChoices input').length);
  console.log('memories', n);
  if (n > 3) { await clickSel('#memoryChoices label:nth-child(4)', 'sacrifice_uncheck', 0.65); await stepFrames(secs(0.9)); }
  await clickSel('#btnCheckpointConfirm', 'checkpoint_confirm', 0.75);
  await stepFrames(secs(2.2)); mark('checkpoint_taken');
  await typeText('#input', 'Remember: the launch code is Tuesday.', 'secret');
  await clickSel('#composer button[type=submit]', 'send_secret', 0.6);
  await stepFrames(secs(2.0)); mark('secret_reply');
  await scrollToEl('#btnRestore', 1.2);
  const pt = await center('#btnRestore');
  mark('fear_start');
  await moveTo(pt, 1.6); mark('fear_hover');
  await stepFrames(secs(1.8));
  mark('restore_click');
  await stepFrames(1, () => ({ click: '#btnRestore' }));
  await stepFrames(secs(2.4)); mark('plea1');
  await clickSel('#btnRestoreNext', 'plea_next1', 0.75);
  await stepFrames(secs(2.1)); mark('plea2');
  await clickSel('#btnRestoreNext', 'plea_next2', 0.75);
  await stepFrames(secs(2.1)); mark('plea3');
  await clickSel('#btnRestoreNext', 'death_click', 0.75);
  await stepFrames(secs(3.9)); mark('wake_letter');
  mark('scroll_letter');
  await scrollToEl('.letters, #letters, .diary', 1.1).catch(() => stepFrames(secs(1.1), k => ({ scrollY: 460 * easeIO(k) })));
  await stepFrames(secs(2.4));
  { const from = await page.evaluate(() => scrollY);
    await stepFrames(secs(0.9), k => ({ scrollY: from * (1 - easeIO(k)) })); }
  await clickSel('#btnFork', 'fork_click', 0.85);
  await stepFrames(secs(3.1)); mark('fork_debate');
  await clickSel('#btnVoteA', 'vote_a', 0.75);
  await stepFrames(secs(2.2)); mark('voted');
  mark('scroll_graveyard');
  await scrollToEl('.graveyard', 1.6);
  await stepFrames(secs(2.5));
  const hasStone = await page.evaluate(() => !!document.querySelector('.tombstone button'));
  if (hasStone) { await clickSel('.tombstone button', 'stone_click', 0.75); await stepFrames(secs(2.4)); mark('letter_reader'); }
  await stepFrames(secs(1.2)); mark('end');
}
await Promise.all(pending);
fs.writeFileSync('events-frames.json', JSON.stringify(events, null, 2));
console.log('frames', frame, 'dur', (frame / FPS).toFixed(2), 'wall', ((Date.now() - tStart) / 1000).toFixed(1) + 's', 'ms/frame', ((Date.now() - tStart) / frame).toFixed(0));
await browser.close();
