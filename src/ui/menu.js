// Title, lobby (players join with their own controller, pick a vehicle and a
// colour, PS5-couch style), water, options, how-to-play and results screens.
// Plain DOM; the chosen setup is remembered per browser.

import { BOTS, BOT_ORDER, PLAYER_COLORS } from '../sim/bots.js';
import { SCENARIOS, SCENARIO_ORDER, DEPTH_CHOICES } from '../sim/scenarios.js';
import { botStats } from '../sim/stats.js';
import { DEVICES, HELP, padName } from './input.js';
import { POINTS, TASK_KEYS, TASK_LABEL } from '../sim/game.js';
import { boardScreen } from './board.js';
import { lastRun, ranking } from '../scores.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const STORE = 'life-as-duburi-3-setup';
export const GAME_NAME = 'Life as Duburi';

export function defaultSetup() {
  return {
    scenario: 'day', minutes: 15, coinFlip: true, opening: true, depth: DEPTH_CHOICES[0],
    slots: [
      { type: 'kbA', name: 'Player 1', bot: 'duburi', color: PLAYER_COLORS[0] },
      { type: 'off', name: 'Player 2', bot: 'dubomini', color: PLAYER_COLORS[1] },
      { type: 'off', name: 'Player 3', bot: 'duburi', color: PLAYER_COLORS[2] },
      { type: 'off', name: 'Player 4', bot: 'dubomini', color: PLAYER_COLORS[3] },
    ],
  };
}

function loadSetup() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && Array.isArray(s.slots) && s.slots.length === 4 && s.slots.every((x) => BOTS[x.bot])) {
      return { ...defaultSetup(), ...s, scenario: SCENARIOS[s.scenario] ? s.scenario : 'day', depth: DEPTH_CHOICES.includes(s.depth) ? s.depth : DEPTH_CHOICES[0] };
    }
  } catch { /* storage unavailable */ }
  return defaultSetup();
}
function saveSetup(s) { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* ignore */ } }

export function rulesHTML() {
  const P = POINTS;
  return `
  <div class="rules">
    <p>You are an autonomous underwater vehicle on a real competition course: monitor ocean life, tag animals and clean up trash. Every vehicle must pass the <b>gate</b> before any other task scores. A run is one attempt: <b>end</b> it and keep the points, <b>forfeit</b> it to start again from the dock (the points are lost), or <b>skip</b> a task you can't do (no points for it, you are moved to the next one).</p>
    <ol>
      <li><b>Heading out (coin flip)</b> — you start on the surface at the dock, parallel to the gate (heads) or facing away (tails). <em>Dive before you leave the start zone</em> — surfacing anywhere except inside the octagon is a breach and ends the run. +${P.coinFlip}</li>
      <li><b>Collecting data (gate)</b> — 3 m × 1.5 m gate floating just below the surface, red divider in the middle, a reef shark on one side and a sawfish on the other. The side you pass under is the animal you <em>choose</em> for the rest of the run. +${P.gatePass} pass, +${P.gateClean} clean (no leg touch), +${P.gateAnimal} side. <b>Style:</b> every 90° of roll or pitch inside the gate zone +${P.styleRollPitch}, yaw +${P.styleYaw} (rolling back doesn't count).</li>
      <li><b>Navigate the channel (slalom)</b> — 3 sets of white / red / white pipes near the floor. +${P.slalomSet} per set, +${P.slalomSide} for keeping the red pipe on the same side as the gate divider, +${P.slalomInside} for staying between the pipe tops and bottoms. Orange path markers point the way.</li>
      <li><b>Drop a BRUVS (bin)</b> — drop your 2 markers into the 12 × 24 in bin on the floor. +${P.binAny} each, +${P.binCorrect} in the half with your chosen animal. Use the down camera.</li>
      <li><b>Tagging (torpedoes)</b> — 2 torpedoes at the 0.6 m board with two 4 in openings. +${P.torpedoThrough} through, +${P.torpedoTouch} touching the board, +${P.torpedoAnimal} for the opening by your animal, +${P.torpedoOrder} for chosen-animal first then the other, +${P.torpedoFar} each from behind the “far” bars (2 m).</li>
      <li><b>Ocean cleanup (octagon)</b> — follow the 30 kHz pinger down to the table. Grab the cup or the spoon and drop it in its basket (+${P.basketAny}, +${P.basketCorrect} right basket), spin once per item in the baskets (+${P.octRotation} each), surface inside the octagon (+${P.octSurface}), surface holding an item (+${P.octWithItem}), face an animal image (+${P.octFaceAny}, your animal +${P.octFaceChosen}).</li>
      <li><b>Return home</b> — back through the gate under water: +${P.home}, run complete.</li>
      <li><b>Time bonus</b> — gate + (a marker in the bin or a torpedo through) + surfaced in the octagon: ${P.timePerMinute} points per minute left when the run ends.</li>
    </ol>
    <p class="note">Hydrophone ring at the bottom of your screen: the arrows point at the 30 kHz (octagon) and 25 kHz (torpedo) pingers. Physics: the DUBURI simulator's 6-DOF model with T200 thrusters, at the real weights of both vehicles.</p>
  </div>`;
}

export function controlsHTML() {
  const tbl = (rows) => `<table>${rows.map(([k, v]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(v)}</td></tr>`).join('')}</table>`;
  return `<div class="controls"><div><h4>Keyboard — left</h4>${tbl(HELP.kbA)}</div><div><h4>Keyboard — right</h4>${tbl(HELP.kbB)}</div><div><h4>Gamepad 1 (PS / Xbox)</h4>${tbl(HELP.pad)}</div></div><p class="note">Every button and key can be changed under <b>Controls</b> (title screen, lobby or pause menu).</p><p class="note">Roll / pitch keys spin the vehicle; let go and the stabiliser levels it again, keeping your heading. Depth hold keeps you at the depth where you let go of up / down.</p>`;
}


// one line in the lobby: the last run and the best one
function lastLine() {
  const l = lastRun(), b = ranking()[0]; if (!l) return '';
  const n = (x) => `<b>${Math.round(x.points).toLocaleString('en-US')}</b>`;
  return `<p class="last-line">Last run ${n(l)} by ${esc(l.name)}${b.id === l.id ? ', the best so far' : `. Best ${n(b)} by ${esc(b.name)}`}</p>`;
}

// a browser that draws without the real graphics card is the usual reason for a slow game: say so, and how to change it
function cardNote(c) {
  if (c?.kind === 'software') return '<p class="gpu-note"><b>The game will be very slow: this browser is not using a graphics card.</b> In the browser, open Settings, System, switch on graphics acceleration (hardware acceleration), and restart it.</p>';
  if (c?.kind === 'small') return `<p class="gpu-note">This browser draws with ${esc(c.name)}, the graphics built into the processor. If this computer also has a separate graphics card: Windows Settings, System, Display, Graphics, choose this browser, High performance, then restart the browser.</p>`;
  return '';
}

export class Menu {
  constructor(root, { thumb, onStart, sound, input, card, onControls, onSettings, onQuit }) {
    this.card = card;
    this.onSettings = onSettings;
    this.onQuit = onQuit;
    this.onControls = onControls;
    this.root = root;
    this.thumb = thumb;
    this.onStart = onStart;
    this.sound = sound;
    this.input = input;
    this.setup = loadSetup();
    this.el = h('div', 'menu');
    root.appendChild(this.el);
    this.screen = null;
    // keyboard: join / pick in the lobby, Enter on the title
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  show(screen = 'title') {
    this.el.hidden = false;
    this.el.innerHTML = '';
    this.screen = screen;
    if (screen === 'title') this.title();
    else if (screen === 'setup') this.setupScreen();
    else if (screen === 'help') this.help();
    else if (screen === 'board') this.board();
    this.input?.padPresses(); // drop presses that opened this screen
  }
  hide() { this.el.hidden = true; this.el.innerHTML = ''; this.screen = null; }
  get visible() { return !this.el.hidden && this.screen; }

  title() {
    const s = h('div', 'title-screen');
    s.innerHTML = `<span class="logo" role="img" aria-label="BRACU Duburi"></span>
      <h1>${GAME_NAME}</h1>
      <p class="lead">Take Duburi 4.5 and Dubomini 2.0 through a full RoboSub course in the pool. One to four players on one screen.</p>
      <div class="title-btns"><button class="btn primary" data-a="play">Play</button><button class="btn" data-a="board">Leaderboard</button><button class="btn" data-a="settings">Settings</button><button class="btn" data-a="controls">Controls</button><button class="btn" data-a="help">How to play</button><button class="btn" data-a="quit">Quit</button></div><p class="pads"></p>${cardNote(this.card)}`;
    s.querySelector('[data-a=quit]').onclick = () => { this.sfx('uiBack'); this.onQuit?.(); };
    s.querySelector('[data-a=board]').onclick = () => this.go('board');
    s.querySelector('[data-a=play]').onclick = () => this.go('setup');
    s.querySelector('[data-a=help]').onclick = () => { this.sound.ensure(); this.show('help'); };
    s.querySelector('[data-a=controls]').onclick = () => this.controls();
    s.querySelector('[data-a=settings]').onclick = () => { this.sfx('uiSelect'); this.onSettings?.(); };
    this.el.appendChild(s);
  }

  // controls screen for a device (default: the first connected controller)
  controls(dev) {
    this.sfx('uiSelect');
    if (!dev) { const p = this.input?.pads()[0]; dev = p ? `pad${p.index}` : 'kbA'; }
    this.onControls?.(dev);
  }

  sfx(name) { this.sound.ensure(); if (typeof this.sound[name] === 'function') this.sound[name](); else this.sound.click(); }
  go(screen) { this.sfx('uiSelect'); this.from = this.screen; this.show(screen); }

  board() {
    const s = h('div', 'sheet board-screen'), from = this.from || 'title';
    this.boardUI = boardScreen(s, { onBack: () => { this.sfx('uiBack'); this.show(from); }, sfx: (n) => this.sfx(n) });
    this.el.appendChild(s);
  }

  help() {
    const s = h('div', 'sheet help-screen');
    s.innerHTML = `<header><h2>How to play</h2><button class="btn" data-a="back">Back</button></header>${rulesHTML()}<h3>Controls</h3>${controlsHTML()}`;
    s.querySelector('[data-a=back]').onclick = () => this.show('title');
    this.el.appendChild(s);
  }

  setupScreen() {
    const s = h('div', 'sheet setup');
    s.innerHTML = `<header><h2>Lobby</h2><button class="btn" data-a="board">Leaderboard</button><button class="btn" data-a="settings">Settings</button><button class="btn" data-a="controls">Controls</button><button class="btn" data-a="back">Back</button></header>
      ${lastLine()}<div class="slots"></div>
      <h3>Light</h3><div class="scen"></div>
      <h3>Match</h3><div class="opts"></div>
      <div class="foot"><p class="pads"></p><p class="note">Join with any button on a controller, <span class="pad-btn">Space</span> for the left keyboard or <span class="pad-btn">Enter</span> for the right. Left and right change the vehicle, up and down the colour. <span class="pad-btn">Options / Menu</span> starts, <span class="pad-btn">○ / B</span> leaves, <span class="pad-btn">△ / Y</span> adds a CPU.</p><button class="btn primary" data-a="start">Start match</button></div>`;
    s.querySelector('[data-a=back]').onclick = () => this.show('title');
    s.querySelector('[data-a=start]').onclick = () => this.start();
    s.querySelector('[data-a=board]').onclick = () => this.go('board');
    s.querySelector('[data-a=controls]').onclick = () => this.controls();
    s.querySelector('[data-a=settings]').onclick = () => { this.sfx('uiSelect'); this.onSettings?.(); };
    this.el.appendChild(s);
    this.slotBox = s.querySelector('.slots');
    this.drawSlots();
    this.drawScen(s.querySelector('.scen'));
    this.drawOpts(s.querySelector('.opts'));
  }

  drawSlots() {
    const box = this.slotBox;
    if (!box) return;
    box.innerHTML = '';
    this.setup.slots.forEach((sl, i) => {
      const off = sl.type === 'off', c = h('div', `slot ${off ? 'off' : 'on'}`), B = BOTS[sl.bot], st = botStats(B);
      c.style.setProperty('--pc', sl.color);
      const dev = `<select class="dev" aria-label="Player ${i + 1} plays with">${['off', ...DEVICES.map((d) => d.id)].map((id) => `<option value="${id}" ${sl.type === id ? 'selected' : ''}>${id === 'off' ? 'Not playing' : esc(DEVICES.find((d) => d.id === id).label)}</option>`).join('')}</select>`;
      c.innerHTML = off ? `<div class="slot-top"><b>Player ${i + 1}</b>${dev}</div><div class="join-hint">Press a join button, or choose a device above</div>` : `
        <div class="slot-top"><b>Player ${i + 1}</b>${dev}</div>
        <label class="name-row">Name <input class="name" maxlength="16" value="${esc(sl.name)}" spellcheck="false" autocomplete="off"></label>
        <div class="bot-pick"><button class="arrow l" data-d="-1" aria-label="Previous vehicle">‹</button><img class="thumb" alt="${esc(B.name)}"><button class="arrow r" data-d="1" aria-label="Next vehicle">›</button></div>
        <div class="bot-name">${esc(B.name)}</div>
        <p class="bot-blurb">${esc(B.blurb)}</p>
        <dl class="spec"><dt>Weight in air</dt><dd>${st.mass} kg</dd><dt>Top speed</dt><dd>${st.surge.toFixed(2)} m/s</dd><dt>Sideways</dt><dd>${st.sway.toFixed(2)} m/s</dd><dt>Forward thrust</dt><dd>${(+st.thrust).toFixed(0)} N</dd></dl>
        <div class="colors">${PLAYER_COLORS.map((col) => `<button class="sw ${col === sl.color ? 'on' : ''}" style="background:${col}" data-c="${col}" aria-label="Colour ${col}"></button>`).join('')}</div>
        ${sl.type === 'cpu' ? '' : '<div><button class="linkbtn" data-ctl>See or change these controls</button></div>'}`;
      c.querySelector('.dev').onchange = (e) => { this.assign(i, e.target.value); };
      if (!off) {
        this.thumb(sl.bot, sl.color).then((url) => { const im = c.querySelector('.thumb'); if (im) im.src = url; });
        c.querySelector('[data-ctl]')?.addEventListener('click', () => this.controls(sl.type));
        { const n = c.querySelector('.name'); n.oninput = () => { sl.name = n.value.trim() || `Player ${i + 1}`; }; n.onfocus = () => n.select(); n.onkeydown = (e) => { if (e.key === 'Enter') n.blur(); }; }
        c.querySelectorAll('.arrow').forEach((b) => (b.onclick = () => this.cycleBot(i, +b.dataset.d)));
        c.querySelectorAll('.sw').forEach((b) => (b.onclick = () => { sl.color = b.dataset.c; this.drawSlots(); }));
      }
      box.appendChild(c);
    });
  }

  // put a device in slot i (a device is only ever in one slot)
  assign(i, type) {
    const S = this.setup.slots;
    if (type !== 'off' && type !== 'cpu') S.forEach((s, k) => { if (k !== i && s.type === type) s.type = 'off'; });
    S[i].type = type;
    this.sfx(type === 'off' ? 'uiBack' : 'uiSelect');
    this.drawSlots();
  }
  join(type) {
    const S = this.setup.slots;
    const have = S.findIndex((s) => s.type === type);
    if (have >= 0) return have;
    // a controller takes the first place from a keyboard that is only there because somebody has to be
    if (type.startsWith('pad') && !this.keysUsed && S.filter((s) => s.type !== 'off').length === 1 && S[0].type.startsWith('kb')) { this.assign(0, type); return 0; }
    const free = S.findIndex((s) => s.type === 'off');
    if (free < 0) return -1;
    this.assign(free, type);
    return free;
  }
  cycleBot(i, d) {
    const sl = this.setup.slots[i];
    sl.bot = BOT_ORDER[(BOT_ORDER.indexOf(sl.bot) + d + BOT_ORDER.length) % BOT_ORDER.length];
    this.sfx('uiMove');
    this.drawSlots();
  }
  cycleColor(i, d) {
    const sl = this.setup.slots[i];
    sl.color = PLAYER_COLORS[(PLAYER_COLORS.indexOf(sl.color) + d + PLAYER_COLORS.length) % PLAYER_COLORS.length];
    this.sfx('uiMove');
    this.drawSlots();
  }

  onKey(e) {
    if (!this.visible) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT') return;
    if (this.screen === 'title' && tag !== 'BUTTON' && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); this.go('setup'); return; }
    if (this.screen === 'board') { if (e.code === 'Escape' || e.code === 'Backspace') { e.preventDefault(); this.show(this.from || 'title'); } return; }
    if (this.screen !== 'setup') return;
    const S = this.setup.slots; this.keysUsed = true;
    const slotOf = (t) => S.findIndex((s) => s.type === t);
    if (e.code === 'Space') { e.preventDefault(); this.join('kbA'); return; }
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && tag !== 'BUTTON') {
      e.preventDefault();
      if (slotOf('kbB') >= 0 && e.shiftKey) { this.start(); return; }
      this.join('kbB');
      return;
    }
    const a = slotOf('kbA'), b = slotOf('kbB');
    const map = { KeyA: [a, 'bot', -1], KeyD: [a, 'bot', 1], KeyW: [a, 'col', -1], KeyS: [a, 'col', 1], ArrowLeft: [b, 'bot', -1], ArrowRight: [b, 'bot', 1], ArrowUp: [b, 'col', -1], ArrowDown: [b, 'col', 1] };
    const m = map[e.code];
    if (m && m[0] >= 0) { e.preventDefault(); if (m[1] === 'bot') this.cycleBot(m[0], m[2]); else this.cycleColor(m[0], m[2]); }
  }

  // called every frame by the app while a menu screen is up
  poll() {
    if (!this.visible || !this.input) return;
    this.padLine();
    for (const { pad, button } of this.input.padPresses()) {
      const dev = `pad${pad}`;
      if (this.screen === 'title') { if (![2, 3, 8, 12, 13, 14, 15].includes(button)) { this.go('setup'); this.join(dev); } else if (button === 3) { this.go('board'); return; } else if (button === 8) { this.controls(dev); return; } else if (button === 2) { this.sfx('uiSelect'); this.onSettings?.(); return; } continue; }
      if (this.screen === 'board') { if (button === 0 || button === 1) this.show(this.from || 'title'); else if (button === 14 || button === 15) this.boardUI?.toggle(); continue; }
      if (this.screen === 'help') { if (button === 1 || button === 0) this.show('title'); continue; }
      if (this.screen !== 'setup') continue;
      const i = this.setup.slots.findIndex((s) => s.type === dev);
      if (button === 8) { this.controls(dev); return; }
      if (i < 0) { if (button < 12 || button > 15) this.join(dev); continue; } // any button joins
      if (button === 0) { if (this.setup.slots.filter((s) => s.type !== 'off').length === 1) { this.start(); return; } continue; } // alone: go
      if (button === 9) { this.start(); continue; }
      if (button === 1) this.assign(i, 'off');
      else if (button === 14) this.cycleBot(i, -1);
      else if (button === 15) this.cycleBot(i, 1);
      else if (button === 12) this.cycleColor(i, -1);
      else if (button === 13) this.cycleColor(i, 1);
      else if (button === 3) { const free = this.setup.slots.findIndex((s) => s.type === 'off'); if (free >= 0) this.assign(free, 'cpu'); } // △ / Y adds a CPU
    }
  }

  // which controllers this browser sees
  padLine() {
    const el = this.el.querySelector('.pads'); if (!el || (this.padAt && performance.now() - this.padAt < 250 && el.textContent)) return; this.padAt = performance.now();
    const P = this.input.pads(), mine = (p) => this.setup.slots.findIndex((s) => s.type === `pad${p.index}`), t = this.input.blocked ? null : P.length ? P.map((p) => `${padName(p)}: ${mine(p) >= 0 && this.screen === 'setup' ? `Player ${mine(p) + 1}` : 'press any button to play with it'}`).join('. ') : 'No controller seen yet. Connect it, click on this page once and press a button on it.';
    if (t !== null) { if (el.textContent !== t) el.textContent = t; } else if (!el.firstElementChild) el.innerHTML = 'Controllers do not reach this page here. Open the game in its own tab: <a href="https://jarifalam13.github.io/DUBURIGAME/" target="_blank" rel="noopener">jarifalam13.github.io/DUBURIGAME</a>';
    el.classList.toggle('ok', P.length > 0);
  }

  drawScen(box) {
    box.innerHTML = '';
    for (const id of SCENARIO_ORDER) {
      const sc = SCENARIOS[id], c = h('button', `scen-card ${id} ${this.setup.scenario === id ? 'on' : ''}`, `<b>${sc.name}</b><span>${sc.blurb}</span>`);
      c.setAttribute('aria-pressed', this.setup.scenario === id);
      c.onclick = () => { this.setup.scenario = id; this.sfx('uiMove'); this.drawScen(box); };
      box.appendChild(c);
    }
  }

  drawOpts(box) {
    const S = this.setup;
    box.innerHTML = `<label>Clock <select class="min">${[5, 10, 15, 20].map((m) => `<option value="${m}" ${S.minutes === m ? 'selected' : ''}>${m} minutes</option>`).join('')}</select></label>
      <label>Pool depth <select class="dep">${DEPTH_CHOICES.map((d) => `<option value="${d}" ${S.depth === d ? 'selected' : ''}>${d} m${d === DEPTH_CHOICES[0] ? ' (RoboSub, 7 ft)' : ''}</option>`).join('')}</select></label>
      <label><input type="checkbox" class="coin" ${S.coinFlip ? 'checked' : ''}> Coin flip for the start heading (+${POINTS.coinFlip})</label>
      <label><input type="checkbox" class="open" ${S.opening !== false ? 'checked' : ''}> Show the opening</label>`;
    box.querySelector('.min').onchange = (e) => { S.minutes = +e.target.value; };
    box.querySelector('.dep').onchange = (e) => { S.depth = +e.target.value; };
    box.querySelector('.open').onchange = (e) => { S.opening = e.target.checked; };
    box.querySelector('.coin').onchange = (e) => { S.coinFlip = e.target.checked; };
  }

  start() {
    const S = this.setup;
    const used = S.slots.filter((s) => s.type !== 'off');
    if (!used.length) { this.flash('Press ✕ / A, Space or Enter to join first'); return; }
    saveSetup(S);
    this.sfx('uiSelect');
    this.onStart({
      scenario: S.scenario, runMinutes: S.minutes, coinFlip: S.coinFlip, depth: S.depth, opening: S.opening !== false,
      players: used.map((s) => ({ name: s.name, bot: s.bot, color: s.color, device: s.type })),
    });
  }

  flash(text) {
    const t = h('div', 'menu-flash', esc(text));
    this.el.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }
}

export function resultsHTML(game) {
  const ranked = [...game.players].sort((a, b) => b.best - a.best);
  const head = `<tr><th></th><th>Player</th><th>Vehicle</th>${TASK_KEYS.map((k) => `<th>${esc(TASK_LABEL[k])}</th>`).join('')}<th>Best run</th><th>Runs</th></tr>`;
  const rows = ranked.map((p, i) => {
    const best = p.runs.reduce((a, r) => (!a || r.total > a.total ? r : a), null) || { scores: {}, total: 0 };
    return `<tr class="${i === 0 ? 'win' : ''}" style="--pc:${p.color}"><td>${i + 1}</td><td><i class="dot"></i>${esc(p.name)}${p.left ? ' <small>(left)</small>' : ''}</td><td>${esc(p.design.name)}</td>${TASK_KEYS.map((k) => `<td>${best.scores[k] || 0}</td>`).join('')}<td><b>${best.total.toLocaleString()}</b></td><td>${p.runs.length}</td></tr>`;
  }).join('');
  return `<table class="results">${head}${rows}</table><p class="note">Each vehicle's best run counts.</p>`;
}
