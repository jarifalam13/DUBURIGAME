// Browser test of the built game with a software renderer: menus, every light,
// flying, all quality levels, split screen, a full CPU match, pause, results.
//   node tests/e2e.mjs <screenshot folder> [docs]   (CHROME=/path/to/chrome)
// With "docs" it serves docs/ from a small web server and tests that build instead.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), out = resolve(process.argv[2] || join(here, '../shots'));
mkdirSync(out, { recursive: true });
let address = pathToFileURL(join(here, '../dist/life-as-duburi-3.html')).href;
if (process.argv[3] === 'docs') {
  const types = { html: 'text/html', js: 'text/javascript', webp: 'image/webp', jpg: 'image/jpeg', mp3: 'audio/mpeg', gz: 'application/gzip' };
  const srv = createServer((q, r) => { const f = decodeURIComponent(new URL(q.url, 'http://x').pathname).slice(1) || 'index.html'; try { const d = readFileSync(join(here, '../docs', f)); r.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'application/octet-stream' }); r.end(d); } catch { r.writeHead(404); r.end(); } });
  await new Promise((ok) => srv.listen(0, ok)); address = `http://localhost:${srv.address().port}/`; srv.unref();
}
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
p.setDefaultTimeout(240000);
const errors = [], ok = [];
p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /THREE|WebGL: INV|shader/i.test(m.text()) && !/KHR_parallel_shader_compile/.test(m.text()))) errors.push(`${m.type()}: ${m.text().slice(0, 400)}`); });
const check = (name, v) => { (v ? ok : errors).push(v ? name : `failed: ${name}`); console.log(v ? 'ok  ' : 'FAIL', name); };
await p.addInitScript(() => { if (!localStorage.getItem('life-as-duburi-3-picture')) localStorage.setItem('life-as-duburi-3-picture', 'performance'); });
await p.goto(`${address}?fixed`);
await p.waitForSelector('.title-screen');
const g = (f, a) => p.evaluate(f, a);
const simWait = async (s) => { const t = await g(() => window.__duburi.game.time); await p.waitForFunction((x) => window.__duburi.game.time > x, t + s, { polling: 100 }); };

// quit closes the game for good, and a click brings it back
const quits = async (where) => {
  await p.waitForSelector('.bye'); check(`${where}: Quit closes the game`, await g(() => window.__duburi.state === 'off' && !window.__duburi.scene && !window.__duburi.game));
  await p.click('.bye [data-a=back]'); await p.waitForSelector('.title-screen'); check(`${where}: Play again returns to the title`, await g(() => window.__duburi.state === 'menu' && !!window.__duburi.scene));
};
await p.waitForFunction(() => window.__duburi.ready);
await p.click('.title-screen [data-a=settings]'); await p.waitForSelector('.settings-ov'); await p.click('[data-a=back]'); await p.waitForSelector('.title-screen'); check('Settings opens from the title and goes back', true);
await p.click('.title-screen [data-a=quit]'); await quits('title');
await p.keyboard.press('Enter');
await p.waitForSelector('.setup');
await p.waitForFunction(() => document.querySelector('.thumb')?.src.startsWith('data:image/png'));
check('lobby shows the vehicle picture', true);
await p.keyboard.press('Enter'); // right keyboard joins
check('right keyboard joins', await g(() => window.__duburi.menu.setup.slots[1].type === 'kbB'));
await g(() => { const m = window.__duburi.menu; m.setup.slots[1].type = 'off'; m.setup.coinFlip = false; m.show('setup'); });
await p.click('[data-a=start]');
await p.waitForFunction(() => window.__duburi.state === 'game' && !window.__duburi.busy);
check('opening plays with people at the pool', await g(() => !!window.__duburi.opening && window.__duburi.people.all.length > 20 && !!window.__duburi.people.judge && window.__duburi.game.time === 0));
await p.waitForFunction(() => window.__duburi.opening?.t > 0.8 || !window.__duburi.opening);
await p.screenshot({ path: join(out, 'e2e-opening.png') });
await p.click('.cine .quit'); await p.waitForSelector('.setup'); check('Quit in the opening goes back to the lobby', await g(() => window.__duburi.state === 'menu' && !window.__duburi.opening));
await p.click('[data-a=start]'); await p.waitForFunction(() => window.__duburi.opening?.t > 0.3);
await p.click('.cine button'); await p.waitForFunction(() => !window.__duburi.opening);
check('Skip goes straight into the run', await g(() => !document.querySelector('.hud').classList.contains('off')));
await p.keyboard.down('KeyF'); await simWait(2.5); await p.keyboard.up('KeyF');
await p.keyboard.down('KeyW'); await simWait(3); await p.keyboard.up('KeyW');
const s1 = await g(() => { const v = window.__duburi.game.players[0].veh; return [v.p[0], v.p[2]]; });
check(`keys fly the vehicle (north ${s1[0].toFixed(1)}, depth ${s1[1].toFixed(1)})`, s1[0] > -20 && s1[1] > 0.8);
for (const c of ['front', 'down', 'chase']) { await p.keyboard.press('Digit1'); await simWait(0.2); check(`${c} camera`, await g((x) => window.__duburi.cams[0] === x, c)); }
await p.keyboard.press('KeyB'); await p.keyboard.press('KeyV'); await simWait(0.5);
check('torpedo and marker leave the vehicle', await g(() => { const r = window.__duburi.game.players[0].run; return r.torpedoes === 1 && r.markers === 1; }));
await p.screenshot({ path: join(out, 'e2e-game.png') });
await p.keyboard.press('Tab'); await p.waitForSelector('.pause-menu');
check('pause menu opens', true);
await p.click('[data-a=settings]'); await p.waitForSelector('.settings-ov');
for (const q of ['auto', 'balanced', 'uhd', 'max', 'performance']) {
  await p.click(`[data-q=${q}]`); await p.waitForFunction(() => !window.__duburi.busy); const before = await g(() => window.__duburi.renderer.info.render.frame); await p.waitForFunction((n) => window.__duburi.renderer.info.render.frame > n + 12, before);
  check(`level ${q}: chosen, marked and drawn`, await g((x) => (x === 'auto') === window.__duburi.auto && (x === 'auto' || window.__duburi.quality === x) && document.querySelector('.level.on').dataset.q === x && /\d+ × \d+ points/.test(document.querySelector('.gfx-now').textContent), q));
}
check('FPS counter shows a number and can be switched off', await g(() => /^\d+ FPS$/.test(document.querySelector('.fps').textContent))); await p.click('[data-a=fps]'); check('FPS counter off', await g(() => document.querySelector('.fps').hidden)); await p.click('[data-a=fps]');
await p.click('[data-a=guide]'); check('controller guide in the corner: off', await g(() => !document.querySelector('.guide') && localStorage.getItem('life-as-duburi-3-guide') === '0')); await p.click('[data-a=guide]'); check('and on', await g(() => document.querySelectorAll('.guide > div').length > 10));
await p.keyboard.press('Escape'); await p.waitForSelector('.pause-menu [data-a=resume]'); check('Settings goes back to the pause menu', true);
await p.keyboard.press('Escape');
await simWait(0.3);
await p.click('[data-hb=quit]'); await p.click('[data-a=yes]'); await p.waitForSelector('.setup');
check('quit goes back to the lobby', true);
for (const l of ['evening', 'night']) {
  await g((x) => { const m = window.__duburi.menu; m.setup.scenario = x; m.setup.opening = x === 'night'; m.show('setup'); }, l);
  await p.click('[data-a=start]'); await p.waitForFunction(() => window.__duburi.state === 'game' && !window.__duburi.busy);
  if (l === 'night') { // let the opening run to its own end, in big steps
    await g(async () => { const a = window.__duburi; while (a.opening) { a.openedAt = performance.now(); a.openingFrame(0.15); await new Promise((r) => setTimeout(r)); } });
    check('opening ends by itself in the match', await g(() => !window.__duburi.opening));
  }
  await simWait(0.5);
  check(`${l} runs`, true);
  if (l === 'night') { await p.keyboard.press('Escape'); await p.click('[data-a=exit]'); await quits('pause menu'); await p.keyboard.press('Enter'); await p.waitForSelector('.setup'); } else await g(() => window.__duburi.toMenu());
}
// four CPUs: a whole match, simulated fast between drawn frames
await g(() => { const m = window.__duburi.menu; m.setup.scenario = 'day'; m.setup.opening = false; m.setup.slots.forEach((s) => (s.type = 'cpu')); m.show('setup'); });
await p.click('[data-a=start]'); await p.waitForFunction(() => window.__duburi.state === 'game' && !window.__duburi.busy);
await g(async () => { const a = window.__duburi, G = a.game; while (!G.over && G.time < 890) { for (let i = 0; i < 600 && !G.over; i++) { a.pilots.forEach((q) => q.update(1 / 120)); G.step(1 / 120); } await new Promise((r) => requestAnimationFrame(r)); } });
await p.waitForSelector('table.results');
const best = await g(() => window.__duburi.game.players.map((q) => q.best));
check(`CPU match ends with results (${best.join(', ')})`, best.every((x) => x > 3000));
await p.screenshot({ path: join(out, 'e2e-results.png') });
await p.click('[data-a=exit]'); await quits('results');
await b.close();
console.log(errors.length ? `\nERRORS\n${[...new Set(errors)].join('\n')}` : '\nno errors');
process.exit(errors.length ? 1 : 0);
