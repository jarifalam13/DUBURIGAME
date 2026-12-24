// Life as Duburi 3.0 — entry. No game engine: plain JavaScript drawing with
// WebGL2 through three.js. One canvas split into one view per player (a TV
// camera with the leaderboard fills the 4th quarter for three players).
// Physics runs at a fixed 120 Hz; rendering interpolates poses.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { WATER, loadCaustics, studioEnvironment } from './render/water.js'; // first: it replaces shader chunks
import { Game } from './sim/game.js';
import { DT } from './sim/vehicle.js';
import { Autopilot } from './sim/autopilot.js';
import { BOTS } from './sim/bots.js';
import { SCENARIOS } from './sim/scenarios.js';
import { ARENA } from './sim/course.js';
import { createPool, setupSunShadow } from './render/pool.js';
import { createHall, HALL } from './render/hall.js';
import { loadPeople, upload, progress } from './render/people.js';
import { loadFigures } from './render/figures.js';
import { imageTexture, loadPrints } from './render/art.js';
import { createPoolside } from './render/poolside.js';
import { createSplash } from './render/splash.js';
import { Opening } from './cutscene.js';
import { addRun, ranking, lastRun } from './scores.js';
import { boardHTML } from './ui/board.js';
import { createSurface } from './render/surface.js';
import { createPipeline } from './render/pipeline.js';
import { createRov, createItem } from './render/rov.js';
import { createCourse, ned } from './render/course3d.js';
import { createBubbles } from './render/bubbles.js';
import { createMotes } from './render/motes.js';
import { LOOKS, QUALITY, QUALITY_ORDER, drawing, loadQuality, saveQuality, autoLevel, graphicsCard } from './render/looks.js';
import { Governor, CardClock } from './render/governor.js';
import { HUD } from './ui/hud.js';
import { Input, DEVICES, ACTIONS, KEY_AXES, getBindings, saveBindings, resetBindings, padName } from './ui/input.js';
import { controlsScreenHTML, highlightPad, quickCardHTML, guideHTML, highlightGuide } from './ui/controls.js';
import { Sound } from './ui/audio.js';
import { Menu, resultsHTML, rulesHTML, controlsHTML, GAME_NAME } from './ui/menu.js';
import { settingsHTML } from './ui/settings.js';

const CAMS = ['chase', 'front', 'down'];
const TASK_NAME = { gate: 'Gate', slalom: 'Slalom', bin: 'Bin', torpedo: 'Torpedoes', octagon: 'Octagon', home: 'Return home' };
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// NED body->world quaternion [w,x,y,z] -> three.js quaternion (basis change P q P^T)
function nedQuat(q, out) { return out.set(q[2], -q[3], -q[1], q[0]); }
const MAX_RPM = 3500; // T200 at 16 V
const AUTO = !/[?&]fixed/.test(location.search); // ?fixed: always the full drawing size, nothing is measured (tests, screenshots)
const turn = () => new Promise((ok) => requestAnimationFrame(ok)), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

class App {
  constructor(root) {
    this.root = root;
    root.innerHTML = '';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'gl';
    root.appendChild(this.canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.card = graphicsCard(this.renderer.getContext());
    this.gov = new Governor(); this.watch = new CardClock(this.renderer.getContext());
    this.fitWindow();
    { const q = loadQuality(); this.auto = q === 'auto'; this.quality = this.auto ? autoLevel(this.card) : q; }
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.setClearColor(0x040b0f, 1);
    this.ui = document.createElement('div');
    this.ui.className = 'ui';
    root.appendChild(this.ui);
    this.fpsEl = document.createElement('div'); this.fpsEl.className = 'fps'; root.appendChild(this.fpsEl);
    { let on = '1'; try { on = localStorage.getItem('life-as-duburi-3-fps') ?? '1'; } catch { /* ignore */ } this.fpsOn = on !== '0'; this.fpsEl.hidden = !this.fpsOn; }
    { let on = '1'; try { on = localStorage.getItem('life-as-duburi-3-guide') ?? '1'; } catch { /* ignore */ } this.guideOn = on !== '0'; }
    this.logoTexture = imageTexture('logo');
    this.input = new Input(window);
    this.sound = new Sound();
    this.menu = new Menu(this.ui, { thumb: (bot, color) => this.thumb(bot, color), onStart: (cfg) => this.start(cfg), sound: this.sound, input: this.input, card: this.card, onControls: (dev) => this.openControlsFromMenu(dev), onSettings: () => this.openSettingsFromMenu(), onQuit: () => this.quitGame() });
    // a controller plugged in: tell the player how to join / see its layout
    window.addEventListener('gamepadconnected', (e) => { if (this.state === 'menu') this.menu.flash(`${padName(e.gamepad)} connected. Press any button on it to play`); else if (this.state === 'game' && !this.opening) this.hud?.toast(this.viewPlayers[0], `${padName(e.gamepad)} connected: press any button to fly with it`, 0, 'info'); });
    window.addEventListener('gamepaddisconnected', (e) => { const i = this.devices?.indexOf(`pad${e.gamepad.index}`) ?? -1; if (this.state !== 'game' || i < 0 || this.game.players[i].left) return; this.hud?.toast(i, 'Controller lost. Connect it again and press any button', 0, 'warn'); if (!this.opening && !this.paused) this.openPause(i); });
    this.thumbs = new Map();
    this.state = 'menu';
    this.applyQuality();
    this.menuScene();
    this.menu.show('title');
    // stretch the picture while the window is pulled about, and make it anew when that is over
    window.addEventListener('resize', () => { this.canvas.style.width = `${window.innerWidth}px`; this.canvas.style.height = `${window.innerHeight}px`; clearTimeout(this.sizing); this.sizing = setTimeout(() => this.resize(), 140); });
    window.addEventListener('keydown', (e) => this.onKey(e));
    this.fps = 60;
    this.compile(this.menuCam).then(async () => { if (this.state === 'menu') { this.warmUp(); await this.calibrate(); if (this.state === 'menu') this.titleSize = this.gov.k; } this.ready = true; });
    this.renderer.setAnimationLoop((t) => this.frame(t));
    window.__duburi = this; this.loadPeople = () => loadPeople(this.pictureSize()).then(loadFigures); // handle for tests / debugging
  }

  // ------------------------------------------------------------------ graphics level, drawing size and pace
  applyQuality() {
    const q = QUALITY[this.quality]; if (this.pipe) this.pipe.setQuality(this.quality); else this.pipe = createPipeline(this.renderer, this.quality);
    this.gov.min = AUTO ? drawing(this.quality, this.canvas.width, this.canvas.height).low : 1; this.gov.cut(1);
    if (!this.world) return;
    setupSunShadow(this.renderer, this.pool.sun, q.shadow, this.arena);
    this.fillWater(); if (this.opening) this.opening.bubbles = this.bubbles;
    if (this.cube.width !== q.hall) { this.cube.setSize(q.hall, q.hall); this.captureHall([0, 1, 2, 3, 4, 5]); }
  }

  // full-size pictures of the people, except on a computer that draws with its processor's own graphics at the lightest level
  pictureSize() { return this.quality === 'performance' && this.card.kind !== 'big' ? 1024 : 0; }

  // All shaders of the scene at once: the browser works on them side by side, and the note on the screen keeps moving.
  async compile(cam) {
    const r = this.renderer, spare = this.spares(); this.scene.add(spare); r.setRenderTarget(this.pipe.targets().scene.rt);
    let done; try { done = r.compileAsync(this.scene, cam); } finally { r.setRenderTarget(null); }
    await Promise.race([done, wait(25000)]); spare.removeFromParent();
  }
  // one of everything that only appears later in a match
  spares() { const g = new THREE.Group(); for (const [i, k] of ['marker', 'torpedo', 'cup', 'spoon'].entries()) { const m = createItem(k, '#35a7d8'); m.position.set(i * 0.3, -1, 0); g.add(m); } return g; }

  // Behind the loading note: draw everything once, very small, so that during play nothing has to be
  // prepared any more: no shader, no picture, no buffer.
  warmUp() {
    const r = this.renderer, full = { x: 0, y: 0, w: this.W, h: this.H }, cam = new THREE.PerspectiveCamera(70, this.W / this.H, 0.05, 120), spare = this.spares(), all = [], bx = this.game ? this.bots[0].m.group.position.x : 0;
    upload(r, true); this.scene.add(spare); this.scene.traverse((o) => { if (o.frustumCulled) { all.push(o); o.frustumCulled = false; } });
    const seen = this.splash.points.visible; this.splash.points.visible = true;
    for (const [p, l] of [[[bx + 3, 3.2, 21], [bx, 0.4, 27]], [[bx - 1.3, -0.9, 22.4], [bx, 0.4, 25]]]) { cam.position.set(...p); cam.lookAt(...l); r.shadowMap.needsUpdate = true; this.pipe.render(this.world, cam, full, 0, 0.04); }
    this.hud?.update(1); this.captureHall([2]); this.surface.disturb(0, 0, 1e-6, 0.1); this.surface.simulate(r, 0.04);
    for (const o of all) o.frustumCulled = true; this.splash.points.visible = seen; spare.removeFromParent();
    // keep the shaders for the next match: they are the same ones
    for (const p of r.info.programs) if (!p.kept) { p.kept = true; p.usedTimes++; }
  }

  // Milliseconds of the graphics card for each job (a function that draws one picture), the best of n.
  async time(jobs, n = 1) {
    const best = jobs.map(() => Infinity), C = this.watch, gl = this.renderer.getContext(), px = new Uint8Array(4);
    for (let r = 0; r < n; r++) for (let i = 0; i < jobs.length; i++) {
      if (C.works) { C.start(i); jobs[i](); C.stop(); if (i % 3 === 2) await turn(); }
      else { const t = performance.now(); jobs[i](); jobs[i](); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); best[i] = Math.min(best[i], (performance.now() - t) / 2); await turn(); }
    }
    for (let k = 0; C.works && C.open.length && k < 90; k++) { await turn(); C.read((ms, i) => { best[i] = Math.min(best[i], ms); }); }
    if (C.works && best.every((x) => x === Infinity)) { C.broken = true; return this.time(jobs, n); } // no answer: measure with the clock on the wall
    return best.map((x) => (x < Infinity ? x : null));
  }
  // The pictures to measure: every shot of the opening and some places in the pool, or the title.
  jobs() {
    const r = this.renderer, full = { x: 0, y: 0, w: this.W, h: this.H }, cam = (fov) => new THREE.PerspectiveCamera(fov, this.W / this.H, 0.04, 120), sides = new Float32Array(6);
    const draw = (c, rects) => { r.shadowMap.needsUpdate = true; for (const q of rects) { c.aspect = q.w / q.h; c.updateProjectionMatrix(); this.pipe.render(this.world, c, q, 0); } if (c.position.y < 0 && this.surface.through(c, sides)) this.captureHall([2]); };
    if (this.state === 'menu') return [() => draw(this.aimMenu(0), [full])];
    const out = [], o = this.opening;
    if (o) for (let i = 0; i < o.shots.length; i++) { const c = cam(40); out.push(() => draw(o.rehearse(i, c), [full])); }
    const rects = this.views.map((v) => v.rect), g = this.game.course, at = (p, d, h, to) => [ned(p[0] + d, p[1] + d * 0.4, h), ned(p[0], p[1], to)]; // depths: of the camera, and of the point it looks at
    const places = [at(g.gate.pos, -3, 0.9, 1.2), at(g.octagon.pos, -3.4, 1.1, 0.5), at(g.board.pos, -2.6, 0.9, 1.3), [new THREE.Vector3(2, -1.6, 12), new THREE.Vector3(0, 0.6, 5)]];
    for (const [p, l] of places) { const c = cam(54); c.position.copy(p); c.lookAt(l); out.push(() => draw(c, rects)); }
    return out;
  }
  /**
   * How long does the graphics card need for the pictures to come? Auto first settles the pace: every
   * refresh of the screen if the card can do that as sharp as the screen; then it goes up to the finer
   * levels as long as that does not cost sharpness. Every shot of the opening gets the size it runs smoothly at.
   */
  async calibrate(job = (this.job = {})) { this.pipe.aside++; try { await this.measure(job); } finally { this.pipe.aside--; } }
  async measure(job) {
    const G = this.gov, view = () => drawing(this.quality, this.canvas.width, this.canvas.height), shots = this.opening?.shots.length || 0, gone = () => this.job !== job; this.sizes = null;
    if (!AUTO) return;
    const jobs = this.jobs(), at = (k) => (this.pipe.scale = k), level = (q) => { if (q !== this.quality) { this.quality = q; this.applyQuality(); } };
    if (this.auto) level(autoLevel(this.card));
    // far too slow (no graphics card at all): the smallest picture, and no measuring that takes a minute
    at(1); if (this.firstPicture(jobs[0]) > 260 && this.firstPicture(jobs[0]) > 260 && this.firstPicture(jobs[0]) > 260) { // three times: one can be bad luck
      if (this.auto) level('performance'); G.fit([400], 0.8, view().low); G.cut(G.min); return; }
    const all = async () => { at(1); const a = await this.time(jobs), b = gone() ? a : await this.time(jobs); return a.map((x, i) => Math.min(x ?? Infinity, b[i] ?? Infinity)).map((x) => (x < Infinity ? x : 5)); };
    let ms = await all(); if (gone()) return;
    const top = ms.map((x, i) => [x, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map((x) => x[1]), first = this.quality; let h = ms[top[0]];
    const heavy = async () => { at(1); return Math.max(...(await this.time(top.map((i) => jobs[i]), 2)).map((x) => x ?? 0)) || h; };
    at(0.6); const small = (await this.time([jobs[top[0]]], 2))[0] ?? h * 0.5, share = Math.min(0.95, Math.max(0.3, (h - small) / (h * 0.64))); if (gone()) return;
    let every = 0;
    if (this.auto) {
      every = G.pace(ms, share); let i = QUALITY_ORDER.indexOf(this.quality);
      const points = () => view().over * Math.min(1, G.size(h, share, every)); // sharpness of the heaviest picture: points drawn for each point of the screen
      while (i > 0 && G.size(h, share, every) < 0.62) { level(QUALITY_ORDER[--i]); h = await heavy(); if (gone()) return; }
      while (i < 3 && G.size(h, share, every) > 1.02) {
        const was = view().over, before = h, next = drawing(QUALITY_ORDER[i + 1], this.canvas.width, this.canvas.height).over, guess = h * (1 - share + share * (next / was) ** 2) * 1.12;
        if (next * Math.min(1, G.size(guess, share, every)) < was * 0.85) break; // clearly too much: do not even try
        level(QUALITY_ORDER[++i]); h = await heavy(); if (gone()) return;
        if (points() < was) { level(QUALITY_ORDER[--i]); h = before; break; }
      }
      if (this.quality !== first) { ms = await all(); if (gone()) return; }
    }
    const k = G.fit(ms, share, view().low, every); this.sizes = { shots: k.slice(0, shots), rest: Math.min(...k.slice(shots)), ms, share };
    G.cut(shots ? k[0] : this.sizes.rest);
  }
  firstPicture(draw) { const gl = this.renderer.getContext(), t = performance.now(); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return performance.now() - t; }

  // "58 FPS" in the corner, twice a second
  countFrame(ms) {
    const F = (this.F ??= { n: 0, t: 0 }); if (!(ms < 1500)) { F.n = F.t = 0; return; }
    F.n++; F.t += ms; if (F.t < 500) return;
    this.fps = (F.n * 1000) / F.t; F.n = F.t = 0; this.fpsEl.textContent = `${Math.round(this.fps)} FPS`;
    const now = this.ov?.querySelector('.gfx-now'); if (now) now.textContent = this.graphicsNote();
  }
  showFps(on) { this.fpsOn = on; this.fpsEl.hidden = !on; try { localStorage.setItem('life-as-duburi-3-fps', on ? '1' : '0'); } catch { /* ignore */ } }
  // the small controls guide in the corner of each player's view
  showGuide(on = this.guideOn) {
    if (on !== this.guideOn) { this.guideOn = on; try { localStorage.setItem('life-as-duburi-3-guide', on ? '1' : '0'); } catch { /* ignore */ } }
    if (this.hud && this.devices) this.devices.forEach((d, i) => this.hud.setGuide(i, on && d !== 'cpu' ? guideHTML(d, d.startsWith('pad') ? this.input.pad(d) : null) : null));
  }
  // what the picture is drawn with at this moment
  graphicsNote() { const [w, h] = this.pipe.used; return `${this.auto ? `Auto: ${QUALITY[this.quality].label}` : QUALITY[this.quality].label}, ${w} × ${h} points, ${Math.round(this.fps)} FPS, ${this.card.name}`; }
  async chooseQuality(q) {
    saveQuality(q); this.auto = q === 'auto'; const l = this.auto ? autoLevel(this.card) : q; this.quality = l; this.applyQuality();
    const job = (this.job = {}); this.busy = true; try { await this.calibrate(job); } finally { if (this.job === job) this.busy = false; }
    if (this.state === 'menu') this.titleSize = this.gov.k;
  }

  fitWindow() {
    const w = window.innerWidth, h = window.innerHeight, r = this.renderer; r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); r.setSize(w, h, false);
    this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`; this.W = w; this.H = h;
  }
  resize() { this.fitWindow(); this.gov.min = AUTO ? drawing(this.quality, this.canvas.width, this.canvas.height).low : 1; if (this.views) this.layoutViews(); }

  // ------------------------------------------------------------------ the pool
  buildWorld(lookId, depth) {
    const look = LOOKS[lookId] || LOOKS.day, scene = new THREE.Scene(), arena = { ...ARENA, depth };
    this.scene = scene; this.look = look; this.arena = arena;
    const [r, g, b] = look.fog;
    scene.fog = new THREE.FogExp2(0, look.haze); scene.fog.color.setRGB(r, g, b);
    scene.background = scene.fog.color;
    this.envRT = studioEnvironment(this.renderer, { floor: 0.55 * look.sunI / 2, tint: look.tint });
    scene.environment = this.envRT.texture; scene.environmentIntensity = look.env;
    WATER.uK.value = look.caustics;
    this.pool = createPool(scene, look, { arena, logoTexture: this.logoTexture });
    this.hall = createHall(look, this.logoTexture, { minutes: this.cfg?.runMinutes, last: lastRun(), best: ranking()[0] });
    scene.add(this.hall.root);
    this.cube = new THREE.WebGLCubeRenderTarget(QUALITY[this.quality].hall, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.cubeCam = new THREE.CubeCamera(0.1, 120, this.cube); this.cubeCam.position.set(0, HALL.cy, 0);
    this.surface = createSurface(scene, { arena, hallTexture: this.cube.texture });
    this.surface.groups.dry.push(this.hall.root);
    this.splash = createSplash(scene, this.surface);
    this.dryEnv = null;
    this.surface.uniforms.glow.value.copy(scene.fog.color); this.surface.uniforms.haze.value = look.haze; this.surface.uniforms.sunC.value.copy(this.pool.sun.color).multiplyScalar(look.sunI * 0.5);
    this.heads = [];
    this.world = { scene, surface: this.surface, sun: this.pool.sun, look, lamps: this.pool.lamps, heads: this.heads,
      beforeView: (cam, h) => { const up = cam.position.y > 0; this.hall.root.visible = up; this.motes.points.visible = !up; this.people?.below(!up); this.splash.uniforms.px.value = h * cam.projectionMatrix.elements[5] * 0.5; this.motes.aim(cam, h); this.bubbles.setViewportHeight(h); } };
    setupSunShadow(this.renderer, this.pool.sun, QUALITY[this.quality].shadow, arena);
    this.fillWater();
    this.captureHall(true);
    return scene;
  }
  // The hall as the water sees it. all = true: every side, and from that the light on the deck and
  // the people. Otherwise a list of sides to draw anew, so you see people walk above you.
  captureHall(all) {
    const r = this.renderer, out = [this.pool.root, this.surface.mesh, this.bubbles.points, this.motes.points, this.splash.points, this.course3d?.group, ...(this.bots || []).map((b) => b.m.group)].filter(Boolean);
    const vis = out.map((o) => o.visible), d = this.scene.fog.density, sc = r.getScissorTest(), hv = this.hall.root.visible, old = r.getRenderTarget(), under = this.people?.state.below;
    this.people?.below(false); out.forEach((o) => (o.visible = false)); this.hall.root.visible = true; this.scene.fog.density = 0; r.setScissorTest(false);
    if (all === true) {
      r.shadowMap.needsUpdate = true;
      this.cubeCam.update(r, this.scene);
      const pm = new THREE.PMREMGenerator(r), rt = pm.fromCubemap(this.cube.texture); pm.dispose();
      this.dryEnv?.dispose(); this.dryEnv = rt;
      this.hall.setEnv(rt.texture, this.look.hall.env); this.dressPeople();
      this.cubeCam.update(r, this.scene);
    } else all.forEach((i, k) => { this.cube.texture.generateMipmaps = k === all.length - 1; r.setRenderTarget(this.cube, i); r.render(this.scene, this.cubeCam.children[i]); });
    this.people?.below(!!under); r.setRenderTarget(old); r.setScissorTest(sc); this.scene.fog.density = d; out.forEach((o, i) => (o.visible = vis[i])); this.hall.root.visible = hv;
  }
  // Sides of the live picture to draw anew in this frame: only what these cameras can see through
  // the surface, the one that has waited longest first. The same amount of work in every frame.
  sides(cams) {
    const n = (this.rays ??= new Float32Array(6)), sum = (this.raysAll ??= new Float32Array(6)), age = (this.sideAge ??= new Float32Array(6)), list = (this.sideList ??= []); sum.fill(0); list.length = 0; let all = 0;
    for (const c of cams) if (this.surface.through(c, n)) for (let i = 0; i < 6; i++) { sum[i] += n[i]; all += n[i]; }
    if (!all) return list;
    for (let i = 0; i < 6; i++) if (sum[i]) age[i] += 1 + (2 * sum[i]) / all;
    for (let k = 0; k < QUALITY[this.quality].sides; k++) { let b = -1; for (let i = 0; i < 6; i++) if (sum[i] && !list.includes(i) && (b < 0 || age[i] > age[b])) b = i; if (b >= 0) { list.push(b); age[b] = 0; } }
    return list;
  }
  dressPeople() { if (this.people && this.dryEnv) this.people.group.traverse((o) => { if (o.material?.isMeshStandardMaterial && o.material.envMap !== this.dryEnv.texture) { o.material.envMap = this.dryEnv.texture; o.material.envMapIntensity = this.look.hall.env * 1.15; o.material.needsUpdate = true; } }); }
  // bubbles and specks follow the graphics level
  fillWater() {
    const q = QUALITY[this.quality];
    this.bubbles?.dispose(); this.motes?.dispose();
    this.bubbles = createBubbles(this.scene, { max: q.bubbles });
    this.motes = createMotes(this.scene, q.motes, 0.5 + this.look.sunI * 0.35);
    this.surface.hidden.length = 0; this.surface.hidden.push(this.motes.points);
  }
  addHeadlight() {
    if (!this.look.headlight) return null;
    const s = new THREE.SpotLight(0xdff6ff, 26 * this.look.headlight, 16, 0.42, 0.7, 1.6);
    this.scene.add(s, s.target);
    const h = { s, p: new THREE.Vector3(), d: new THREE.Vector3(), aim(g, dims) { h.d.set(0, -0.16, -1).normalize().applyQuaternion(g.quaternion); h.p.set(0, -0.06, -dims[0] / 2 - 0.02).applyQuaternion(g.quaternion).add(g.position); s.position.copy(h.p); s.target.position.copy(h.p).addScaledVector(h.d, 3); } };
    this.heads.push(h);
    return h;
  }

  // ------------------------------------------------------------------ menu background: the website's opening shot, in the pool
  menuScene() {
    this.disposeScene();
    const scene = this.buildWorld('day', 6);
    this.menuBots = [['duburi', [0, -2.5, 0], Math.PI - 0.05], ['dubomini', [2.9, -3.0, -4.6], Math.PI + 0.5]].map(([id, p, yaw], i) => {
      const m = createRov(BOTS[id], BOTS.duburi.color);
      m.group.position.set(...p); scene.add(m.group);
      return { m, i, id, p, yaw, th: BOTS[id].thrusters.map((_, k) => ({ n: 0.16 + 0.05 * (k % 3) })) };
    });
    this.menuCam = new THREE.PerspectiveCamera(33, 1, 0.05, 120);
    this.menuT = 0; this.gov.cut(this.titleSize ?? 1);
  }

  // lobby pictures, drawn by the same renderer: dark studio, website materials
  thumb(bot, color) {
    const key = `${bot}|${color}`;
    if (!this.thumbs.has(key)) this.thumbs.set(key, new Promise((res) => { (this.thumbJobs ??= []).push(() => res(this.renderThumb(bot, color))); }));
    return this.thumbs.get(key);
  }
  renderThumb(bot, color) {
    const r = this.renderer, w = 480, h = 300;
    if (!this.studio) {
      this.studio = new THREE.Scene();
      this.studioEnv = studioEnvironment(r, { floor: 0.6 });
      this.studio.environment = this.studioEnv.texture; this.studio.environmentIntensity = 1.15;
      const d = new THREE.DirectionalLight(0xe8f6ff, 2.4); d.position.set(2, 4, 3); this.studio.add(d, new THREE.HemisphereLight(0x3f9db8, 0x0d3440, 0.9));
      this.studioCam = new THREE.PerspectiveCamera(24, w / h, 0.05, 20);
    }
    const m = createRov(BOTS[bot], color), k = WATER.uK.value;
    m.group.rotation.y = Math.PI; m.group.position.y = -10; // under water, away from the caustics
    this.studio.add(m.group);
    const c = this.studioCam, D = bot === 'duburi' ? 1 : 0.86;
    c.position.set(-1.05 * D, -10 + 0.62 * D, 1.55 * D); c.lookAt(0, -10.03, 0);
    WATER.uK.value = 0; const loss = WATER.uDepthLoss.value.clone(); WATER.uDepthLoss.value.set(0, 0, 0);
    WATER.uRimDir.value.set(0.7, 0.5, -0.8).normalize(); WATER.uRimCol.value.setRGB(1.6, 2.4, 2.8); WATER.uFillDir.value.set(-0.9, 0.2, 0.3).normalize(); WATER.uFillCol.value.setRGB(1.2, 1.15, 1.0);
    const rt = new THREE.WebGLRenderTarget(w * 2, h * 2, { type: THREE.HalfFloatType, samples: 4 }), o8 = new THREE.WebGLRenderTarget(w * 2, h * 2, { depthBuffer: false }), px = new Uint8Array(w * h * 16);
    this.tone ??= new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, blending: THREE.NoBlending, depthTest: false, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: 'varying vec2 u; uniform sampler2D t; void main(){ vec4 s = texture2D(t, u); vec3 c = max(s.rgb, 0.) * 1.05; c = clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.); gl_FragColor = vec4(pow(c, vec3(1. / 2.2)), s.a); }' }));
    const sh = r.shadowMap.enabled, sc = r.getScissorTest(), out = document.createElement('canvas');
    r.shadowMap.enabled = false; r.setScissorTest(false); r.toneMappingExposure = 1.1;
    const cc = r.getClearColor(new THREE.Color()).clone(), ca = r.getClearAlpha();
    r.setClearColor(0, 0); r.setRenderTarget(rt); r.clear(); r.render(this.studio, c);
    this.tone.material.uniforms.t.value = rt.texture; r.setRenderTarget(o8); r.clear(); this.tone.render(r);
    r.readRenderTargetPixels(o8, 0, 0, w * 2, h * 2, px); r.setRenderTarget(null);
    r.setClearColor(cc, ca); r.shadowMap.enabled = sh; r.setScissorTest(sc); rt.dispose(); o8.dispose();
    WATER.uK.value = k; WATER.uDepthLoss.value.copy(loss);
    this.studio.remove(m.group); m.dispose();
    out.width = w * 2; out.height = h * 2;
    const g = out.getContext('2d'), im = g.createImageData(w * 2, h * 2);
    for (let y = 0; y < h * 2; y++) im.data.set(px.subarray((h * 2 - 1 - y) * w * 8, (h * 2 - y) * w * 8), y * w * 8);
    g.putImageData(im, 0, 0);
    const small = document.createElement('canvas'); small.width = w; small.height = h;
    const q = small.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(out, 0, 0, w, h);
    return small.toDataURL('image/png');
  }

  // ------------------------------------------------------------------ game
  start(cfg) {
    this.bankOpenRuns();
    this.menu.hide();
    this.closeOverlay();
    this.cfg = cfg;
    this.state = 'loading';
    const n = document.createElement('div');
    n.className = 'loading'; n.innerHTML = '<p>Filling the pool</p>';
    this.ui.appendChild(n);
    const note = n.firstChild, load = (this.loadId = {}); this.busy = true;
    // let the note paint before the work begins
    requestAnimationFrame(() => setTimeout(async () => {
      const tick = setInterval(() => { const p = progress(); if (p < 1) note.textContent = `Filling the pool ${Math.round(p * 100)}%`; }, 150);
      const L = await loadPeople(this.pictureSize()).then(loadFigures).catch((e) => { console.warn('people not loaded', e); return null; });
      clearInterval(tick); note.textContent = 'Switching on the lights'; await turn();
      this.begin(cfg, L); await turn(); await this.compile(this.views[0].cam); await turn(); this.warmUp(); await turn();
      note.textContent = 'Measuring the graphics card'; await this.calibrate();
      if (this.loadId !== load) return;
      this.busy = false; this.gov.last = 0; this.openedAt = performance.now(); n.classList.add('out'); setTimeout(() => n.remove(), 700);
    }, 30));
  }

  begin(cfg, L = null) {
    this.disposeScene();
    const game = new Game(cfg), c = game.course;
    this.game = game; this.banked = [];
    const scene = this.buildWorld(cfg.scenario, game.depth);
    this.course3d = createCourse(c);
    this.course3d.group.traverse((o) => { if (o.isMesh) { o.castShadow = !o.material.transparent; o.receiveShadow = true; } });
    scene.add(this.course3d.group);
    this.devices = cfg.players.map((p) => p.device); this.keys = []; // keys[i]: the keyboard a player keeps beside a controller taken up during the match
    // a button still held from the lobby (Options to start) must not fire in the game
    this.devices.forEach((d) => { if (d.startsWith('pad')) this.input.read(d); });
    this.pilots = cfg.players.map((p, i) => (p.device === 'cpu' ? new Autopilot(game, i) : null));
    this.bots = game.players.map((p) => {
      const m = createRov(p.design, p.color, { night: !!this.look.headlight });
      if (this.look.headlight) m.lamp.color.setRGB(5, 7.2, 8).multiplyScalar(this.look.headlight * 0.4);
      scene.add(m.group);
      const T = p.design.thrusters.length;
      return { m, head: this.addHeadlight(), prevP: p.veh.p.slice(), prevQ: p.veh.q.slice(), state: { gripClosed: false, holding: false, markers: 2, torpedoes: 2 }, bub: new Float32Array(T), wasSurf: true, n: new Float32Array(T) };
    });
    this.world.rimOffset = 2.92;
    const bx = game.players[0].veh.p[1];
    if (L) { this.people = createPoolside(scene, L, bx, this.hall.kit, this.quality === 'performance' && this.card.kind !== 'big'); this.surface.groups.dry.push(...this.people.group.children.filter((o) => o !== this.people.swim.g && o !== this.people.swim.mask)); this.people.update(0.01); }
    this.captureHall(true);
    this.itemMeshes = new Map();
    this.cams = game.players.map(() => 'chase');
    this.hud = new HUD(this.ui, game, { cams: this.cams, onPause: () => this.openPause(this.viewPlayers[0]), onQuit: () => this.confirmQuit() });
    // each player sees their own controller / key layout for the first seconds
    this.devices.forEach((d, i) => { if (d !== 'cpu') this.hud.showCard(i, quickCardHTML(d, d.startsWith('pad') ? this.input.pad(d) : null), 9); });
    this.showGuide();
    this.buildViews();
    this.acc = 0;
    this.pingNext = c.pingers.map(() => 0);
    this.paused = false;
    this.overShown = false;
    this.state = 'game';
    this.syncMeshes(1, 0);
    if (this.people && cfg.opening) this.playOpening(bx); else this.people?.stroll();
  }

  playOpening(bx) {
    const b = this.bots[0].m.group;
    this.opening = new Opening({ people: this.people, bot: b, dims: this.game.players[0].design.dims, end: { position: b.position.clone(), quaternion: b.quaternion.clone() }, splash: this.splash, bubbles: this.bubbles, sound: this.sound, bx });
    // where the match camera will stand
    const v = this.views[0]; this.opening.chase = v.cam; this.placeCamera(v, 1);
    this.hud.root.classList.add('off');
    this.cine = document.createElement('div'); this.cine.className = 'cine'; this.cine.innerHTML = '<div><button class="hb">Skip</button><button class="hb quit">Quit</button></div>';
    const [skip, quit] = this.cine.querySelectorAll('button'); skip.onclick = () => this.endOpening(); quit.onclick = () => { this.endOpening(); this.toMenu(); }; this.ui.appendChild(this.cine);
    this.input.pressed.clear(); this.input.padPresses(); this.openedAt = performance.now(); this.ui.classList.add('opening');
  }
  endOpening() {
    if (!this.opening) return;
    this.opening.finish(); this.opening = null; this.ui.classList.remove('opening'); this.shot = -1; this.gov.cut(this.sizes?.rest);
    this.cine?.classList.add('out'); const c = this.cine; setTimeout(() => c?.remove(), 700); this.cine = null;
    this.hud?.root.classList.remove('off');
    this.input.pressed.clear(); this.devices.forEach((d) => { if (d.startsWith('pad')) this.input.read(d); });
    this.views.forEach((v) => { if (v !== this.views[0]) v.smooth = null; });
  }
  courseCasters() { const l = []; this.course3d.group.traverse((o) => { if (o.isMesh && o.castShadow) l.push(o); }); return l; }
  openingFrame(dt) {
    const o = this.opening;
    const keys = [...this.input.pressed].some((k) => !/^(F\d|Alt|Meta|Control|Shift|CapsLock|PrintScreen|Audio|Media|Volume|ContextMenu)/.test(k)), pads = this.input.padPresses().length;
    if (performance.now() - this.openedAt > 600 && (keys || pads)) { this.endOpening(); return; }
    const step = o.beat(dt), c = o.update(step); dt = Math.min(step, 0.1);
    this.clock = (this.clock || 0) + dt; WATER.uT.value = this.clock;
    this.bots.forEach((b, i) => b.m.update(dt, i ? null : { th: b.n0 ??= this.game.players[0].design.thrusters.map(() => ({ n: 0 })) }, b.state));
    this.bots[0].n0.forEach((q, k) => (q.n = o.spin[k % 8]));
    if (this.look.headlight) this.bots.forEach((b, i) => b.head?.aim(b.m.group, this.game.players[i].design.dims));
    this.people.update(dt); this.splash.update(dt); this.bubbles.update(dt, this.clock); this.surface.simulate(this.renderer, dt);
    c.aspect = this.W / this.H; c.updateProjectionMatrix();
    if (o.shot !== this.shot) { this.shot = o.shot; this.gov.cut(this.sizes?.shots[o.shot]); } // a cut: the size measured for this shot
    this.pipe.scale = this.gov.k; if (c.position.y < 0) { c.updateMatrixWorld(); this.captureHall(this.sides([c])); }
    const under = c.position.y < 0; if (this.deepShade !== under) { this.deepShade = under; for (const m of this.casters ??= this.courseCasters()) m.castShadow = under; } // the course on the floor needs its shadows only when somebody is down there
    this.renderer.shadowMap.needsUpdate = true;
    this.pipe.render(this.world, c, { x: 0, y: 0, w: this.W, h: this.H }, this.clock);
    this.sound.update?.(dt, { underwater: c.position.y < 0, depth: 0.4, paused: false, music: true, vehicles: [{ n: this.bots[0].n0.map((q) => q.n), maxRpm: MAX_RPM, blades: 3, size: 't200', dist: 0.6, pan: 0 }] });
    if (o.done) this.endOpening();
  }

  // one view per human player still in the match (a CPU match shows player 1)
  buildViews() {
    const g = this.game;
    const humans = g.players.filter((p, i) => this.devices[i] !== 'cpu' && !p.left);
    this.viewPlayers = (humans.length ? humans : [g.players.find((p) => !p.left) || g.players[0]]).map((p) => p.index);
    const old = this.views || [];
    this.views = this.viewPlayers.map((pi) => old.find((v) => v.pi === pi) || { pi, cam: new THREE.PerspectiveCamera(54, 1, 0.04, 120), smooth: null });
    if (this.views.length === 3) this.views.push(old.find((v) => v.spectator) || { pi: -1, cam: new THREE.PerspectiveCamera(46, 1, 0.05, 120), spectator: true });
    this.hud.panels.forEach((P, i) => { P.el.hidden = !this.viewPlayers.includes(i); });
    this.layoutViews();
  }

  layoutViews() {
    const W = this.W, H = this.H, n = this.views.length;
    let rects;
    if (n === 1) rects = [{ x: 0, y: 0, w: W, h: H }];
    else if (n === 2) rects = W >= H ? [{ x: 0, y: 0, w: W / 2, h: H }, { x: W / 2, y: 0, w: W / 2, h: H }] : [{ x: 0, y: 0, w: W, h: H / 2 }, { x: 0, y: H / 2, w: W, h: H / 2 }];
    else rects = [{ x: 0, y: 0, w: W / 2, h: H / 2 }, { x: W / 2, y: 0, w: W / 2, h: H / 2 }, { x: 0, y: H / 2, w: W / 2, h: H / 2 }, { x: W / 2, y: H / 2, w: W / 2, h: H / 2 }];
    rects = rects.map((r) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) }));
    this.views.forEach((v, i) => { v.rect = rects[i]; v.cam.aspect = rects[i].w / rects[i].h; v.cam.updateProjectionMatrix(); });
    const hudRects = [];
    this.views.forEach((v) => { if (v.pi >= 0) hudRects[v.pi] = v.rect; });
    if (this.hud) {
      this.hud.layout(this.game.players.map((_, i) => hudRects[i] || { x: 0, y: 0, w: 0, h: 0 }));
      const spec = this.views.find((v) => v.spectator);
      this.hud.setBoard(spec ? spec.rect : null);
    }
    this.splitLines?.remove();
    if (n > 1) {
      this.splitLines = document.createElement('div');
      this.splitLines.className = `split split-${n === 2 ? (W >= H ? 'v' : 'h') : 'q'}`;
      this.ui.appendChild(this.splitLines);
    }
  }

  disposeScene() {
    if (this.hud) { this.hud.dispose(); this.hud = null; }
    this.splitLines?.remove();
    this.splitLines = null;
    this.cine?.remove(); this.cine = null;
    this.ui.classList.remove('opening');
    if (this.scene) {
      this.menuBots?.forEach((b) => b.m.dispose()); this.bots?.forEach((b) => b.m.dispose());
      this.surface?.dispose(); this.bubbles?.dispose(); this.motes?.dispose();
      this.course3d?.group.traverse((o) => { o.geometry?.dispose(); if (o.material?.map?.isCanvasTexture) o.material.map.dispose(); });
      this.people?.dispose(); this.hall?.dispose(); this.splash?.dispose(); this.dryEnv?.dispose(); this.cube?.dispose();
      this.pool?.sun.shadow.map?.dispose(); this.pool?.dispose();
      this.envRT?.dispose();
      this.scene = this.world = this.pool = this.course3d = this.menuBots = this.bots = this.motes = this.people = this.splash = this.opening = null;
    }
    this.bubbles = null;
    this.views = null;
    this.game = null;
  }

  // ------------------------------------------------------------------ menus (keyboard + gamepad navigation)
  onKey(e) {
    if (this.capture && !this.capture.device.startsWith('pad')) {
      e.preventDefault();
      this.input.pressed.delete(e.code);
      if (e.code === 'Escape') this.endCapture(null); else this.endCapture(e.code);
      return;
    }
    if (this.nav) {
      const k = e.code;
      this.input.pressed.delete(k); // a key used in a menu does nothing in the game
      if (k === 'ArrowUp' || k === 'KeyW') { this.navMove(-1); e.preventDefault(); }
      else if (k === 'ArrowDown' || k === 'KeyS') { this.navMove(1); e.preventDefault(); }
      else if (k === 'Enter' || k === 'Space' || k === 'NumpadEnter') { if (e.target?.tagName !== 'BUTTON') { this.navActivate(); e.preventDefault(); } }
      else if (k === 'Escape' || k === 'Tab' || k === 'Backspace') { this.navBack(); e.preventDefault(); }
      return;
    }
    if (this.opening) return;
    if (e.code === 'Escape' && this.state === 'game') this.openPause(this.viewPlayers?.[0] ?? 0);
  }

  // overlay with a list of [data-nav] buttons the owner can move through
  overlay(html, { owner = -1, onBack = null } = {}) {
    this.closeOverlay();
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="panel">${html}</div>`;
    this.ui.appendChild(o);
    this.ov = o;
    const items = [...o.querySelectorAll('[data-nav]')];
    this.nav = { items, i: 0, owner, onBack };
    // only a real mouse movement moves the focus (Chrome sends synthetic events when
    // the overlay appears under a resting cursor)
    items.forEach((b, i) => b.addEventListener('mousemove', (e) => { if ((e.movementX || e.movementY) && this.nav?.i !== i) this.navFocus(i, false); }));
    this.navFocus(0);
    this.input.padPresses(); // swallow the press that opened it
    return o;
  }
  closeOverlay() { if (this.ov) { this.ov.remove(); this.ov = null; } this.nav = null; this.ctrl = null; this.capture = null; }
  navFocus(i, show = true) {
    const n = this.nav;
    if (!n || !n.items.length) return;
    n.i = (i + n.items.length) % n.items.length;
    n.items.forEach((b, k) => b.classList.toggle('focus', k === n.i));
    n.items[n.i].focus({ preventScroll: true });
    if (show) { if (n.i === 0 && this.ov) this.ov.scrollTop = 0; else n.items[n.i].scrollIntoView({ block: 'nearest' }); } // a long menu follows the choice
  }
  navTo(a) { const i = this.nav?.items.findIndex((x) => x.dataset.a === a); if (i >= 0) this.navFocus(i); }
  navMove(d) { if (this.nav) { this.navFocus(this.nav.i + d); this.sfx('uiMove'); } }
  navActivate() { const n = this.nav; if (n && n.items[n.i]) { this.sfx('uiSelect'); n.items[n.i].click(); } }
  navBack() { const n = this.nav; if (n && n.onBack) { this.sfx('uiBack'); n.onBack(); } }
  navPoll() {
    if (!this.nav) return;
    const presses = this.input.padPresses();
    if (this.capture && this.capture.device.startsWith('pad')) {
      const want = +this.capture.device.slice(3);
      const hit = presses.find((p) => p.pad === want && p.button !== 16);
      if (hit) this.endCapture(hit.button);
      else if (performance.now() - this.capture.t0 > 8000) this.endCapture(null);
      return;
    }
    for (const { pad, button } of presses) {
      const owner = this.nav.owner;
      const ownerPad = owner >= 0 && this.devices?.[owner]?.startsWith('pad') ? +this.devices[owner].slice(3) : -1;
      if (ownerPad >= 0 && pad !== ownerPad && button !== 9 && this.input.pad(`pad${ownerPad}`)) continue; // the owner drives their menu
      if (button === 12) this.navMove(-1);
      else if (button === 13) this.navMove(1);
      else if (button === 0) this.navActivate();
      else if (button === 1 || button === 9) this.navBack();
    }
  }
  sfx(name) { if (typeof this.sound[name] === 'function') this.sound[name](); else this.sound.click(); }

  // the pause menu belongs to the player who opened it
  openPause(pi) {
    if (this.state !== 'game' || !this.game || this.game.over) return;
    const g = this.game;
    const p = g.players[pi] || g.players[0];
    p.device = this.devices[p.index];
    this.paused = true;
    this.hud?.hideCard(p.index);
    this.sound.ensure();
    const running = p.run.state === 'running';
    const task = running ? TASK_NAME[g.currentTask(p)] : null;
    const humans = g.players.filter((x, i) => this.devices[i] !== 'cpu' && !x.left).length;
    const b = (a, label, sub = '', cls = '') => `<button class="mi ${cls}" data-nav data-a="${a}"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
    const o = this.overlay(`<header style="--pc:${p.color}"><i class="pdot"></i><h2>Paused</h2><span class="sub">${esc(p.name)}, ${esc(p.design.name)}, ${g.total(p).toLocaleString()} points${task ? `. Now: ${task}` : ''}</span></header>
      <div class="scroll"><div class="pause-menu">
        ${b('resume', 'Resume', '', 'primary')}
        ${b('quit', 'Quit match', 'leave the match and go back to the lobby', 'bad')}
        ${b('exit', 'Quit game', 'your points are saved, the game closes', 'bad')}
        ${running ? b('skip', `Skip task${task ? `: ${task}` : ''}`, 'no points for it — you are moved to the next task') : ''}
        ${running ? b('end', 'End run', 'keep the points of this run') : ''}
        ${b('forfeit', 'Forfeit run', 'lose this run\'s points and start again from the dock', 'warn')}
        ${humans > 1 ? b('leave', 'Leave match', 'the others keep playing', 'warn') : ''}
        ${b('restart', 'Restart match', 'same players, same water')}
        ${b('settings', 'Settings', `graphics: ${this.auto ? `Auto, now ${QUALITY[this.quality].label}` : QUALITY[this.quality].label}`)}
        ${b('controls', 'Controls & customise', `${p.device === 'cpu' ? '' : 'see your layout, re-bind buttons and keys'}`)}
        ${b('mute', this.sound.muted ? 'Sound: off' : 'Sound: on')}
      </div>
      <p class="note nav-hint">↑ ↓ / D-pad to choose · Enter / ✕ / A to select · Esc / ○ / B to resume</p>
      <details><summary>Rules</summary>${rulesHTML()}</details><details><summary>Controls</summary>${controlsHTML()}</details></div>`, { owner: pi, onBack: () => this.resume() });
    const on = (a, fn) => { const el = o.querySelector(`[data-a=${a}]`); if (el) el.onclick = fn; };
    on('resume', () => this.resume());
    on('skip', () => { g.action(pi, 'skip'); this.resume(); });
    on('end', () => { g.action(pi, 'endRun'); this.resume(); });
    on('forfeit', () => { g.action(pi, 'forfeit'); this.resume(); });
    on('leave', () => this.leave(pi));
    on('restart', () => this.start({ ...this.cfg, opening: false }));
    on('quit', () => this.toMenu());
    on('exit', () => this.quitGame());
    on('settings', () => this.openSettings(pi, () => { this.openPause(pi); this.navTo('settings'); }));
    on('mute', () => { this.sound.setMuted(!this.sound.muted); this.openPause(pi); });
    on('controls', () => { const d = this.devices[pi]; this.openControls(d === 'cpu' ? 'kbA' : d, pi, () => this.openPause(pi)); });
  }

  // ------------------------------------------------------------------ settings screen: graphics, FPS counter, sound
  openSettingsFromMenu() {
    const back = this.menu.screen || 'title'; this.menu.hide();
    this.openSettings(-1, () => { this.closeOverlay(); this.menu.show(back); });
  }
  openSettings(owner, back, focus = null) {
    const was = this.ov?.classList.contains('settings-ov') ? this.ov.scrollTop : 0, o = this.overlay(settingsHTML({ choice: this.auto ? 'auto' : this.quality, now: this.graphicsNote(), fps: this.fpsOn, guide: this.guideOn, sound: !this.sound.muted, card: this.card }), { owner, onBack: back }), again = (a) => this.openSettings(owner, back, a);
    o.classList.add('settings-ov'); o.scrollTop = was;
    o.querySelectorAll('[data-q]').forEach((el) => (el.onclick = () => { this.chooseQuality(el.dataset.q).then(() => { if (this.ov?.classList.contains('settings-ov')) this.openSettings(owner, back, `q-${el.dataset.q}`); }); again(`q-${el.dataset.q}`); }));
    o.querySelector('[data-a=fps]').onclick = () => { this.showFps(!this.fpsOn); again('fps'); };
    o.querySelector('[data-a=guide]').onclick = () => { this.showGuide(!this.guideOn); again('guide'); };
    o.querySelector('[data-a=mute]').onclick = () => { this.sound.ensure(); this.sound.setMuted(!this.sound.muted); again('mute'); };
    o.querySelector('[data-a=back]').onclick = () => back();
    this.navTo(focus ?? `q-${this.auto ? 'auto' : this.quality}`);
  }

  // ------------------------------------------------------------------ controls screen
  openControlsFromMenu(dev) {
    const back = this.menu.screen || 'title';
    this.menu.hide();
    this.openControls(dev, -1, () => { this.closeOverlay(); this.menu.show(back); });
  }

  openControls(device, owner, back, focus = 0) {
    const pads = this.input.pads();
    const devices = DEVICES.filter((d) => d.id !== 'cpu').map((d) => ({ ...d, connected: d.id.startsWith('pad') ? pads.some((p) => p.index === +d.id.slice(3)) : true }));
    const pad = device.startsWith('pad') ? this.input.pad(device) : null;
    const o = this.overlay(controlsScreenHTML(device, { devices, pad }), { owner, onBack: back });
    o.classList.add('controls-ov');
    this.ctrl = { device, owner, back };
    const reopen = (i) => { this.input.reloadBindings(); this.openControls(device, owner, back, i); };
    const idx = (el) => this.nav.items.indexOf(el);
    o.querySelectorAll('[data-dev]').forEach((el) => (el.onclick = () => this.openControls(el.dataset.dev, owner, back, idx(el))));
    o.querySelectorAll('[data-preset]').forEach((el) => (el.onclick = () => { const b = getBindings(device); b.sticks = el.dataset.preset; saveBindings(device, b); reopen(idx(el)); }));
    o.querySelectorAll('[data-toggle]').forEach((el) => (el.onclick = () => { const b = getBindings(device); b[el.dataset.toggle] = !b[el.dataset.toggle]; saveBindings(device, b); reopen(idx(el)); }));
    o.querySelectorAll('[data-bind]').forEach((el) => (el.onclick = () => {
      el.classList.add('capturing');
      el.querySelector('kbd').textContent = device.startsWith('pad') ? 'press a button…' : 'press a key…';
      this.capture = { device, id: el.dataset.bind, i: idx(el), t0: performance.now() };
      this.input.padPresses(); // the ✕ that started this is not the new binding
    }));
    o.querySelector('[data-reset]').onclick = () => { resetBindings(device); reopen(idx(o.querySelector('[data-reset]'))); };
    o.querySelector('[data-close]').onclick = () => back();
    this.navFocus(focus);
  }

  // store a captured button / key (null = cancelled); a binding already in use is swapped
  endCapture(code) {
    const c = this.capture;
    this.capture = null;
    if (!c) return;
    const dev = c.device;
    if (code != null) {
      const b = getBindings(dev);
      if (dev.startsWith('pad')) {
        const old = b.buttons[c.id];
        for (const k of Object.keys(b.buttons)) if (k !== c.id && b.buttons[k] === code) b.buttons[k] = old;
        b.buttons[c.id] = code;
      } else {
        const slots = [...KEY_AXES.map((a) => ['axes', a.id]), ...ACTIONS.map((a) => ['actions', a.id]), ['fine', null]];
        const get = ([g, k]) => (g === 'fine' ? b.fine : b[g][k]);
        const set = ([g, k], v) => { if (g === 'fine') b.fine = v; else b[g][k] = v; };
        const mine = c.id === 'fine' ? ['fine', null] : [c.id.startsWith('ax:') ? 'axes' : 'actions', c.id.slice(3)];
        const old = get(mine);
        for (const sl of slots) if (!(sl[0] === mine[0] && sl[1] === mine[1]) && get(sl) === code) set(sl, old);
        set(mine, code);
      }
      saveBindings(dev, b);
      this.sfx('uiSelect');
    } else this.sfx('uiBack');
    this.input.reloadBindings();
    this.input.pressed.clear();
    const { owner, back } = this.ctrl || { owner: -1, back: () => this.closeOverlay() };
    this.openControls(dev, owner, back, c.i);
  }

  // the always-visible Quit button: ask first
  confirmQuit() {
    if (this.state !== 'game' || !this.game || this.game.over) return;
    this.paused = true;
    const o = this.overlay(`<header><h2>Quit the match?</h2></header><div class="scroll"><p>The match ends for everyone and you go back to the lobby.</p>
      <div class="pause-menu"><button class="mi" data-nav data-a="no"><b>No, keep playing</b></button><button class="mi bad" data-nav data-a="yes"><b>Yes, quit</b></button></div></div>`, { owner: -1, onBack: () => this.resume() });
    o.querySelector('[data-a=no]').onclick = () => this.resume();
    o.querySelector('[data-a=yes]').onclick = () => this.toMenu();
  }

  resume() {
    this.paused = false; this.showGuide(); // the buttons may have been changed
    this.closeOverlay();
    // forget buttons pressed in the menu so they don't fire a game action
    this.input.pressed.clear();
    this.devices?.forEach((d) => { if (d.startsWith('pad')) this.input.read(d); });
  }

  leave(pi) {
    const g = this.game;
    g.action(pi, 'leave');
    this.resume();
    const humansLeft = g.players.filter((p, i) => this.devices[i] !== 'cpu' && !p.left).length;
    if (!humansLeft) {
      for (const p of g.players) if (p.run.state === 'running') g.endRun(p, 'Match ended');
      g.over = true;
      return;
    }
    this.buildViews();
  }

  // Every run that has ended goes on the leaderboard, once.
  bankRuns() {
    const g = this.game; if (!g) return;
    g.players.forEach((p, i) => {
      for (p.banked ??= 0; p.banked < p.runs.length; p.banked++) {
        const r = p.runs[p.banked], cpu = this.devices[i] === 'cpu';
        const e = addRun({ name: p.name, bot: p.bot, points: r.total, time: Math.round(r.time), scores: r.scores, reason: r.reason, scenario: this.cfg.scenario, depth: this.cfg.depth, minutes: this.cfg.runMinutes, cpu });
        (this.banked ??= []).push(e.id);
        if (!cpu && r.total > 0) this.hud?.toast(i, e.rank === 1 ? 'New best run on the leaderboard' : `Number ${e.rank} on the leaderboard`, 0, 'info');
      }
    });
  }
  // Leaving in the middle of a run: the points so far still count as the last run.
  bankOpenRuns() {
    const g = this.game; if (!g || this.state !== 'game' || g.over) return;
    g.players.forEach((p, i) => { if (this.devices[i] !== 'cpu' && !p.left && p.run?.state === 'running' && g.total(p) > 0) g.endRun(p, 'Left the match'); });
    this.bankRuns();
  }

  toMenu() {
    this.bankOpenRuns();
    this.closeOverlay();
    this.paused = false;
    this.state = 'menu';
    this.sound.motor(0);
    this.menuScene();
    this.menu.show('setup');
  }

  // Quit for good: keep the points, stop the pool and the sound, close the window.
  // Browsers only close windows a script has opened; otherwise a last page says so.
  quitGame() {
    if (this.state === 'off') return;
    this.bankOpenRuns(); this.closeOverlay(); this.paused = false; this.sound.motor(0);
    this.wasMuted = this.sound.muted; this.menu.hide(); this.disposeScene(); this.state = 'off';
    setTimeout(() => { if (this.state === 'off') this.sound.setMuted(true); }, 250);
    this.renderer.setRenderTarget(null); this.renderer.setScissorTest(false); this.renderer.setClearColor(0x040b0f, 1); this.renderer.clear();
    const o = this.overlay('<header><h2>See you at the pool</h2></header><div class="scroll"><p>The game is closed and your points are saved. You can close this tab now.</p><div class="pause-btns"><button class="btn primary" data-nav data-a="back">Play again</button></div></div>');
    o.classList.add('bye'); o.querySelector('[data-a=back]').onclick = () => this.comeBack();
    try { window.close(); } catch { /* not allowed here */ }
  }
  comeBack() {
    this.closeOverlay(); this.sound.setMuted(this.wasMuted); this.state = 'menu'; this.menuScene(); this.menu.show('title');
  }

  // people's runs of this match marked in the list; a match of CPUs only shows the CPU list
  boardAfterMatch() {
    this.bankRuns();
    const cpu = this.devices.every((d) => d === 'cpu'), mine = new Set(this.banked || []);
    return boardHTML({ cpu, card: false, marks: ranking(cpu).filter((r) => mine.has(r.id)).map((r) => r.id) });
  }
  showResults() {
    this.overShown = true;
    const o = this.overlay(`<header><h2>Results</h2></header><div class="scroll">${resultsHTML(this.game)}<h3>Leaderboard</h3>${this.boardAfterMatch()}<div class="pause-btns"><button class="btn primary" data-nav data-a="again">Play again</button><button class="btn" data-nav data-a="lobby">Lobby</button><button class="btn" data-nav data-a="menu">Main menu</button><button class="btn" data-nav data-a="exit">Quit game</button></div></div>`, { onBack: () => this.toMenu() });
    o.querySelector('[data-a=exit]').onclick = () => this.quitGame();
    o.querySelector('[data-a=again]').onclick = () => this.start({ ...this.cfg, opening: false });
    o.querySelector('[data-a=lobby]').onclick = () => this.toMenu();
    o.querySelector('[data-a=menu]').onclick = () => { this.toMenu(); this.menu.show('title'); };
  }

  // ------------------------------------------------------------------ per frame
  frame(t) {
    const G = this.gov, now = t ?? performance.now(); // the screen's own time stamp: steadier than the clock
    if (this.state === 'loading' || this.busy) { G.quiet = true; G.tick(now); G.last = 0; if (this.busy && this.nav) { this.navPoll(); this.input.endFrame(); } return; }
    if (this.state === 'menu' && !this.ready) { G.quiet = true; G.tick(now); G.last = 0; this.navPoll(); this.menu.poll(); this.input.endFrame(); return; }
    G.quiet = false; const dt = G.tick(now); if (!dt) return; // this refresh is left out: the pictures come evenly
    const t0 = performance.now();
    this.navPoll();
    if (this.state === 'off') { this.input.endFrame(); return; }
    if (this.ctrl && this.ctrl.device.startsWith('pad') && this.ov) highlightPad(this.ov, this.input.pad(this.ctrl.device));
    if (this.hud && this.devices) this.devices.forEach((d, i) => { if (d.startsWith('pad')) { const p = this.input.pad(d); this.hud.highlightCard(i, (el) => highlightPad(el, p)); const el = this.hud.panels[i].guide; if (el) highlightGuide(el, p); } });
    this.watch.read((ms) => G.measured(ms));
    this.watch.start();
    if (this.state === 'game' && this.game) this.gameFrame(dt);
    else { this.menu.poll(); if (this.menuBots) this.menuFrame(dt); }
    this.watch.stop();
    this.input.endFrame();
    if (this.state === 'menu') { const j = this.thumbJobs?.shift(); if (j) j(); else upload(this.renderer); }
    if (AUTO && !document.hidden) G.hold(performance.now() - t0);
    this.countFrame(G.gap);
  }

  menuFrame(dt) {
    const t = (this.menuT += dt);
    WATER.uT.value = t;
    for (const b of this.menuBots) {
      const g = b.m.group, k = b.i * 2;
      g.position.set(b.p[0] + Math.sin(t * 0.31 + k) * 0.008, b.p[1] + Math.sin(t * 0.62 + k) * 0.014, b.p[2]);
      g.rotation.set(Math.sin(t * 0.5 + k) * 0.012, b.yaw + Math.sin(t * 0.23 + k) * 0.03, Math.sin(t * 0.43 + k) * 0.018);
      b.m.update(dt, { th: b.th }, { gripClosed: Math.sin(t * 0.7 + k) > 0.3, holding: false, markers: 2, torpedoes: 2 });
      if (Math.random() < dt * 9) {
        const d = BOTS[b.id].thrusters[(Math.random() * 8) | 0];
        tmpV.set(d.pos[1], -d.pos[2], -d.pos[0]).applyQuaternion(g.quaternion).add(g.position);
        this.bubbles.emit(tmpV.x, tmpV.y, tmpV.z, 0, -0.1, 0, 1, 0.005);
      }
    }
    this.bubbles.update(dt, t);
    this.surface.simulate(this.renderer, dt);
    this.splash.update(dt);
    const c = this.aimMenu(t);
    this.renderer.shadowMap.needsUpdate = true;
    this.pipe.scale = this.menu.screen === 'title' || this.ov ? this.gov.k : Math.min(this.gov.k, 0.5); // behind the lobby's frosted glass nobody sees the points
    this.pipe.render(this.world, c, { x: 0, y: 0, w: this.W, h: this.H }, t);
    this.sound.update?.(dt, { underwater: true, depth: 1.5, paused: false, vehicles: [] });
  }
  aimMenu(t) {
    const c = this.menuCam, tall = this.W < this.H * 1.15, far = tall ? 1.75 : 1;
    const v = this.menuBots[0].p;
    c.position.set(v[0] - 0.79 * far + Math.sin(t * 0.17) * 0.014, v[1] - 0.19 + Math.sin(t * 0.23 + 1) * 0.01, v[2] + 1.16 * far);
    c.lookAt(v[0], v[1] + 0.03, v[2]);
    c.aspect = this.W / this.H;
    c.setViewOffset(this.W, this.H, tall ? 0 : -0.2 * this.W, tall ? 0.16 * this.H : -0.02 * this.H, this.W, this.H);
    return c;
  }

  // A controller that belongs to nobody and is being used: it goes to the player whose own one is gone, else to the
  // first player on a keyboard, who can go on using the keys as well.
  adoptPads() {
    const live = this.input.pads(), on = (d) => live.some((p) => `pad${p.index}` === d), here = (k) => !this.game.players[k].left;
    for (const p of live) {
      const d = `pad${p.index}`; if (this.devices.includes(d) || !this.input.touched(p.index)) continue;
      let i = this.devices.findIndex((x, k) => x.startsWith('pad') && !on(x) && here(k)); if (i < 0) i = this.devices.findIndex((x, k) => x.startsWith('kb') && here(k)); if (i < 0) continue;
      if (this.devices[i].startsWith('kb')) this.keys[i] = this.devices[i];
      this.devices[i] = d; this.input.read(d); this.hud?.toast(i, `${padName(p)} flies ${this.game.players[i].name} now`, 0, 'info'); if (!this.paused) this.hud?.showCard(i, quickCardHTML(d, p), 7); this.showGuide();
    }
  }
  handleInput() {
    const g = this.game;
    g.players.forEach((p, i) => {
      const dev = this.devices[i];
      if (dev === 'cpu' || p.left) return;
      const r = this.input.read(dev); if (this.keys[i]) { const q = this.input.read(this.keys[i]); for (const a in q.axes) if (Math.abs(q.axes[a]) > Math.abs(r.axes[a])) r.axes[a] = q.axes[a]; r.actions.push(...q.actions); }
      Object.assign(p.veh.input, r.axes);
      for (const a of r.actions) {
        if (a === 'camera') this.cams[i] = CAMS[(CAMS.indexOf(this.cams[i]) + 1) % CAMS.length];
        else if (a === 'pause') this.openPause(i);
        else {
          const run = p.run.state === 'running';
          if (a === 'marker' && p.run.markers > 0 && run) this.sound.drop();
          if (a === 'torpedo' && p.run.torpedoes > 0 && run) this.sound.launch();
          if (a === 'grip' && run) { if (p.run.held) this.sound.release?.(); else this.sound.grab?.(); }
          g.action(i, a);
        }
      }
    });
  }

  gameFrame(dt) {
    if (this.opening) { this.openingFrame(dt); return; }
    const g = this.game; this.adoptPads();
    if (!this.paused && !g.over) {
      this.handleInput();
      this.acc += dt;
      let n = 0;
      while (this.acc >= DT && n < 10) {
        g.players.forEach((p, i) => { this.bots[i].prevP = p.veh.p.slice(); this.bots[i].prevQ = p.veh.q.slice(); });
        this.pilots.forEach((ap) => ap && ap.update(DT));
        g.step(DT);
        this.acc -= DT;
        n++;
      }
      if (n === 10) this.acc = 0;
    }
    const alpha = Math.min(1, this.acc / DT);
    this.events();
    this.bankRuns();
    this.syncMeshes(alpha, this.paused ? 0 : dt);
    this.effects(this.paused ? 0 : dt);
    this.audio(dt);
    this.course3d.update(g.time); this.course3d.swing(g.flaps, alpha);
    this.clock = (this.clock || 0) + (this.paused ? 0 : dt); WATER.uT.value = this.clock;
    if (this.people && !this.paused) {
      const near = this.bots[this.viewPlayers[0]].m.group.position; this.people.state.focus.copy(near);
      const cams = (this.viewCams ??= []); cams.length = 0; for (const v of this.views) cams.push(v.cam);
      const list = this.sides(cams); this.people.update(dt, !list.length && cams.every((c) => c.position.y < -0.05)); // nobody can see the deck: it can wait
      if (list.length) this.captureHall(list);
    }
    this.splash.update(this.paused ? 0 : dt);
    this.surface.simulate(this.renderer, this.paused ? 0 : dt);
    this.hud.update(dt);
    this.renderer.shadowMap.needsUpdate = true; this.pipe.scale = this.gov.k;
    for (const v of this.views) this.renderView(v, dt);
    if (g.over && !this.overShown) { this.overShown = true; setTimeout(() => { if (this.game === g && this.state === 'game') this.showResults(); }, 2500); }
  }

  events() {
    const g = this.game;
    for (const e of g.events.splice(0)) {
      if (e.player >= 0) this.hud.toast(e.player, e.text, e.pts, e.kind);
      const viewed = e.player < 0 || this.viewPlayers.includes(e.player);
      if (!viewed) continue;
      if (e.kind === 'score' && e.pts > 0) {
        this.sound.score();
        // a big one: the team on the deck claps, dull through the water
        if (e.pts >= 100 && this.people && this.clock - (this.cheered ?? -99) > 9) { this.cheered = this.clock; this.sound.samples?.play('applause', { gain: 1.1 }); this.people.cheer(); }
      }
      else if (e.kind === 'bad') this.sound.bad();
    }
  }

  syncMeshes(alpha, dt) {
    const g = this.game;
    g.players.forEach((p, i) => {
      const b = this.bots[i], v = p.veh;
      b.m.group.visible = !p.left;
      if (p.left) return;
      const P0 = b.prevP, P1 = v.p;
      const x = P0[0] + (P1[0] - P0[0]) * alpha, y = P0[1] + (P1[1] - P0[1]) * alpha, z = P0[2] + (P1[2] - P0[2]) * alpha;
      b.m.group.position.set(y, -z, -x);
      nedQuat(b.prevQ, tmpQ);
      nedQuat(v.q, b.m.group.quaternion);
      b.m.group.quaternion.copy(tmpQ.slerp(b.m.group.quaternion, alpha));
      b.state.holding = !!p.run.held;
      b.state.gripClosed = !!p.run.held;
      b.state.markers = p.run.markers;
      b.state.torpedoes = p.run.torpedoes;
      b.m.update(dt, v, b.state);
      b.head?.aim(b.m.group, p.design.dims);
      if (v.lastImpact > 0.25 && this.viewPlayers.includes(i)) this.sound.bump(v.lastImpact);
      v.lastImpact = 0;
    });
    // payload items
    const seen = new Set();
    for (const it of g.items) {
      seen.add(it.id);
      let m = this.itemMeshes.get(it.id);
      if (!m) {
        m = createItem(it.kind, it.owner ? it.owner.color : '#ffffff');
        this.scene.add(m);
        this.itemMeshes.set(it.id, m);
      }
      m.position.copy(ned(it.pos[0], it.pos[1], it.pos[2]));
      if (it.kind === 'torpedo' && it.state === 'fall') {
        const sp = Math.hypot(it.vel[0], it.vel[1], it.vel[2]);
        if (sp > 0.05) { tmpV.copy(m.position).sub(tmpV2.set(it.vel[1], -it.vel[2], -it.vel[0])); m.lookAt(tmpV); }
      } else if (it.state === 'held' && it.holder) {
        nedQuat(it.holder.veh.q, m.quaternion);
      }
    }
    for (const [id, m] of this.itemMeshes) if (!seen.has(id)) { this.scene.remove(m); this.itemMeshes.delete(id); }
  }

  // bubbles from the thrusters (rate ~ thrust), torpedo wakes, sinking markers, splashes
  effects(dt) {
    const g = this.game, B = this.bubbles;
    if (!B) return;
    if (dt > 0) g.players.forEach((p, i) => {
      if (p.left) return;
      const b = this.bots[i], v = p.veh, grp = b.m.group;
      v.th.forEach((th, k) => {
        const n = Math.abs(th.n);
        if (n < 0.12) return;
        const d = p.design.thrusters[k];
        tmpV.set(d.pos[1], -d.pos[2], -d.pos[0]).applyQuaternion(grp.quaternion).add(grp.position);
        if (tmpV.y > -0.05) return; // out of the water
        b.bub[k] += dt * n * n * 45;
        if (b.bub[k] < 1) return;
        const cnt = b.bub[k] | 0;
        b.bub[k] -= cnt;
        // the jet leaves opposite to the push direction
        const s = -Math.sign(th.n) * (0.6 + 1.6 * n);
        tmpV2.set(d.axis[1], -d.axis[2], -d.axis[0]).applyQuaternion(grp.quaternion).multiplyScalar(s);
        B.emit(tmpV.x, tmpV.y, tmpV.z, tmpV2.x, tmpV2.y, tmpV2.z, cnt, 0.0055);
      });
      // surfacing / diving: splash + bubbles
      const surf = v.depth < p.design.dims[2] * 0.45;
      if (surf !== b.wasSurf && this.viewPlayers.includes(i)) {
        this.sound.splash?.(Math.min(1, Math.abs(v.worldVel()[2]) * 2 + 0.3));
        B.emit(grp.position.x, grp.position.y - 0.1, grp.position.z, 0, 0.2, 0, 40, 0.01);
        if (Math.abs(v.worldVel()[2]) > 0.12) this.splash.burst(grp.position.x, grp.position.z, Math.min(0.6, Math.abs(v.worldVel()[2]) * 0.9), p.design.dims[1] * 0.45); else this.surface.disturb(grp.position.x, grp.position.z, surf ? 0.04 : -0.04, 0.35, 0.3);
      }
      b.wasSurf = surf;
      // the surface feels a vehicle moving close under it, and its lift jets
      if (v.depth < 0.9) {
        const wv = v.worldVel(), push = Math.exp(-Math.max(0, v.depth - 0.1) * 3.2);
        this.surface.disturb(grp.position.x, grp.position.z, (wv[2] * 0.02 + Math.hypot(wv[0], wv[1]) * 0.004 + (Math.random() - 0.5) * 0.004) * push, 0.3);
      }
    });
    if (dt > 0) for (const it of g.items) {
      if (it.state !== 'fall' || Math.random() > dt * (it.kind === 'torpedo' ? 50 : 8)) continue;
      const q = ned(it.pos[0], it.pos[1], it.pos[2]);
      B.emit(q.x, q.y, q.z, 0, 0.05, 0, it.kind === 'torpedo' ? 2 : 1, 0.005);
    }
    if (dt > 0 && Math.random() < dt * 3) this.surface.disturb((Math.random() - 0.5) * 24, (Math.random() - 0.5) * 48, 0.006, 0.12);
    const env = g.env;
    B.update(dt, env.time, (x, z) => env.surfaceElevation(-z, x));
  }

  audio(dt) {
    const g = this.game;
    const me = g.players[this.viewPlayers[0]];
    const myPos = me.veh.p, myYaw = me.veh.euler()[2];
    const vehicles = [];
    g.players.forEach((p, i) => {
      if (p.left) return;
      const b = this.bots[i], v = p.veh;
      for (let k = 0; k < v.th.length; k++) b.n[k] = v.th[k].n;
      const own = this.viewPlayers.includes(i);
      const dx = v.p[0] - myPos[0], dy = v.p[1] - myPos[1], dz = v.p[2] - myPos[2];
      const dist = own ? 0 : Math.hypot(dx, dy, dz);
      const pan = own ? 0 : Math.sin(Math.atan2(dy, dx) - myYaw);
      vehicles.push({ n: b.n, maxRpm: MAX_RPM, blades: 3, size: 't200', dist, pan });
    });
    const cam = this.views[0].cam;
    if (this.sound.update) this.sound.update(dt, { underwater: cam.position.y < g.env.surfaceElevation(-cam.position.z, cam.position.x), depth: Math.max(0, me.veh.depth), paused: this.paused || g.over, vehicles });
    else {
      let lvl = 0;
      for (const pi of this.viewPlayers) { const v = g.players[pi].veh; lvl += v.th.reduce((s, t) => s + Math.abs(t.n), 0) / v.th.length; }
      this.sound.motor(this.paused || g.over ? 0 : (lvl / this.viewPlayers.length) * 1.4);
    }
    // pingers heard on the first viewed vehicle's hydrophone
    g.course.pingers.forEach((pg, k) => {
      if (g.time < this.pingNext[k]) return;
      this.pingNext[k] = g.time + pg.period;
      if (this.paused) return;
      const b = g.pingerBearing(me, pg.id);
      this.sound.ping(pg.freq, Math.min(1, 6 / (b.dist + 2)), Math.sin(b.rel));
    });
  }

  drawView(cam, rect, time) { this.pipe.render(this.world, cam, rect, time); }

  placeCamera(view, dt) {
    const g = this.game, cam = view.cam;
    const k = 1 - Math.exp(-dt * 6);
    if (view.spectator) {
      // TV camera: follows the leader from the side
      const lead = [...g.players].filter((p) => !p.left).sort((a, b) => g.total(b) - g.total(a))[0];
      const grp = this.bots[lead.index].m.group;
      const t = g.time * 0.08;
      const want = tmpV.set(grp.position.x + Math.sin(t) * 4, Math.min(grp.position.y + 1.6, -0.3), grp.position.z + Math.cos(t) * 4);
      if (!view.smooth) view.smooth = want.clone();
      view.smooth.lerp(want, k * 0.5);
      cam.position.copy(view.smooth);
      cam.lookAt(grp.position);
    } else {
      const p = g.players[view.pi], v = p.veh, mode = this.cams[view.pi];
      const grp = this.bots[view.pi].m.group;
      const d = p.design;
      if (mode === 'chase') {
        const yaw = v.projectedHeading(v.q);
        const back = 1.15 + d.dims[0] * 1.25, up = 0.34 + d.dims[2] * 0.75;
        const want = tmpV.set(grp.position.x - Math.sin(yaw) * back, grp.position.y + up, grp.position.z + Math.cos(yaw) * back);
        // keep the camera inside the arena and above the floor
        want.y = Math.max(want.y, -g.course.floor + 0.3);
        // stay under the water: from above, the surface hides the vehicle (a floating start
        // or a surfacing vehicle is filmed from just below the surface)
        want.y = Math.min(want.y, g.env.surfaceElevation(-want.z, want.x) - 0.22);
        want.x = Math.max(-12.25, Math.min(12.25, want.x));
        want.z = Math.max(-24.8, Math.min(24.8, want.z));
        if (!view.smooth) view.smooth = want.clone();
        view.smooth.lerp(want, k);
        cam.position.copy(view.smooth);
        cam.fov = 54;
        tmpV3.set(grp.position.x + Math.sin(yaw) * 1.2, grp.position.y - 0.04, grp.position.z - Math.cos(yaw) * 1.2);
        cam.up.set(0, 1, 0);
        cam.lookAt(tmpV3);
      } else {
        // onboard cameras ride with the vehicle (body -> three local: (y, -z, -x))
        const front = mode === 'front';
        const b = front ? [d.dims[0] / 2 + 0.03, 0, 0] : [0, 0, d.dims[2] / 2 + 0.03];
        tmpV.set(b[1], -b[2], -b[0]).applyQuaternion(grp.quaternion).add(grp.position);
        cam.position.copy(tmpV);
        cam.quaternion.copy(grp.quaternion);
        if (!front) cam.quaternion.multiply(tmpQ.setFromAxisAngle(tmpV2.set(1, 0, 0), -Math.PI / 2));
        cam.fov = front ? 74 : 70;
        view.smooth = null;
      }
      cam.updateProjectionMatrix();
    }
  }

  renderView(view, dt) {
    const g = this.game, cam = view.cam;
    this.placeCamera(view, dt);
    // hide your own vehicle in the onboard views
    const own = view.pi >= 0 && this.cams[view.pi] !== 'chase' ? this.bots[view.pi].m.group : null;
    if (own) own.visible = false;
    this.drawView(cam, view.rect, g.env.time);
    if (own) own.visible = !g.players[view.pi].left;
  }
}

async function boot() {
  const root = document.getElementById('app');
  try {
    await Promise.all([loadCaustics(), loadPrints()]);
    new App(root);
    window.__duburi.loadPeople().catch(() => {}); // unpack while the title screen is up
  } catch (e) {
    root.innerHTML = `<div class="boot">${GAME_NAME} could not start: ${String(e.message || e)}. It needs a browser with WebGL2 (Chrome, Edge or Firefox) and hardware acceleration switched on.</div>`;
    throw e;
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
