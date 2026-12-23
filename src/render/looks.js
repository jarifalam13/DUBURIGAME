// Light set-ups of the pool and the graphics quality levels.

export const LOOKS = {
  day: {
    sun: 0xd6eef4, sunI: 1.3, hemi: [0x3f9db8, 0x0d3440, 0.46], fog: [0.008, 0.098, 0.142], haze: 0.047, caustics: 1.0,
    env: 1.4, rim: 4.6, fill: 2.0, beams: 0.62, lamps: 0.12, lampCol: [0.75, 0.95, 1.0], headlight: 0, exposure: 1.12,
    airExposure: 1.12, hall: { amb: [0.15, 0.17, 0.19], sun: [6.2, 5.0, 4.55], env: 0.30, win: [1.55, 1.72, 1.86], lamp: [0.20, 0.20, 0.20], pool: [1.05, 1.45, 1.55], strip: [3.4, 3.7, 3.9], sky: [1.9, 2.5, 3.1], window: 1.55, view: ['#8fc4ea', '#c9e4f2', '#e9f1ee', '#8ea184'], trees: ['#4d6b3c', '#5f7d48', '#3c5733', '#748c58'] }, tint: [1, 1, 1],
  },
  evening: {
    sun: 0xffc48a, sunI: 1.25, hemi: [0x3d7f96, 0x10303a, 0.38], fog: [0.016, 0.070, 0.106], haze: 0.050, caustics: 1.15,
    env: 1.2, rim: 4.4, fill: 2.6, beams: 0.95, lamps: 0.35, lampCol: [0.8, 0.95, 1.0], headlight: 1.2, exposure: 1.12,
    airExposure: 1.18, hall: { amb: [0.14, 0.14, 0.16], sun: [5.0, 4.2, 3.8], env: 0.36, win: [1.75, 0.98, 0.56], lamp: [0.52, 0.46, 0.38], pool: [0.85, 0.98, 0.98], strip: [3.0, 2.7, 2.3], sky: [1.5, 0.92, 0.62], window: 1.25, view: ['#5b6a96', '#d98d6a', '#ffbf7a', '#4a4038'], trees: ['#2c2a26', '#37322a', '#23231f'] }, tint: [1.12, 0.98, 0.9],
  },
  night: {
    sun: 0x9cc4f0, sunI: 0.42, hemi: [0x15405a, 0x061820, 0.42], fog: [0.003, 0.026, 0.044], haze: 0.056, caustics: 0.34,
    env: 0.6, rim: 3.0, fill: 0.9, beams: 0.35, lamps: 1.0, lampCol: [0.62, 0.92, 1.0], headlight: 5.0, exposure: 1.2,
    airExposure: 1.15, hall: { amb: [0.24, 0.27, 0.31], sun: [0.1, 0.1, 0.1], env: 0.6, win: [0.05, 0.07, 0.12], lamp: [1.35, 1.38, 1.42], pool: [0.40, 0.85, 1.05], strip: [2.2, 2.4, 2.6], sky: [0.006, 0.010, 0.022], window: 0.35, view: ['#070b16', '#0d1424', '#1a2130', '#07090c'], trees: ['#05070a', '#080b0e'] }, tint: [0.8, 0.95, 1.1],
  },
};

export const QUALITY = {
  ultra: { label: 'Ultra', note: 'sharper than the screen, up to 4K; for the fastest graphics cards', ss: 1.5, maxW: 3840, msaa: 4, shadow: 4096, mirror: 0.6, mirrorMsaa: 2, live: 2, steps: 44, ao: true, bubbles: 6000, motes: 9000 },
  high: { label: 'High', note: 'native resolution, every effect', ss: 1, maxW: 2560, msaa: 4, shadow: 3072, mirror: 0.5, mirrorMsaa: 0, live: 4, steps: 28, ao: true, bubbles: 4000, motes: 5000 },
  medium: { label: 'Medium', note: 'lighter reflections and light shafts', ss: 0.85, maxW: 1920, msaa: 2, shadow: 2048, mirror: 0.35, mirrorMsaa: 0, steps: 20, ao: false, bubbles: 2000, motes: 2500 },
  low: { label: 'Low', note: 'for laptops', ss: 0.7, maxW: 1280, msaa: 0, shadow: 1024, mirror: 0, mirrorMsaa: 0, steps: 0, ao: false, bubbles: 900, motes: 900 },
};
export const QUALITY_ORDER = ['ultra', 'high', 'medium', 'low'];
const STORE = 'life-as-duburi-3-graphics', LEVEL = 'life-as-duburi-3-graphics-auto';
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };
/** What the player chose: 'auto' until they choose something else. */
export function loadQuality() { const q = read(STORE); return QUALITY[q] ? q : 'auto'; }
export function saveQuality(q) { write(STORE, q); }
/** Where Auto begins: at the level it ended on last time with this card, else by the kind of card. */
export function autoLevel(card) { const [name, q] = (read(LEVEL) || '').split('|'); return name === card.name && QUALITY[q] ? q : { software: 'low', small: 'medium' }[card.kind] || 'high'; }
export function saveAutoLevel(card, q) { write(LEVEL, `${card.name}|${q}`); }

/** The graphics card this browser draws with. kind: software (none at all), small (built into the processor) or big. */
export function graphicsCard(gl) {
  let s = ''; try { const e = gl.getExtension('WEBGL_debug_renderer_info'); s = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''); } catch { /* hidden by the browser */ }
  const m = /^ANGLE \([^,]*, (?:ANGLE Metal Renderer: )?(.*?)(?: \(0x[0-9a-f]+\))?(?: Direct3D.*| vs_.*|, .*|\))?$/i.exec(s), name = (m ? m[1] : s).replace(/\((R|TM)\)/gi, '').replace(/\/PCIe.*|\s+/g, (x) => (x[0] === '/' ? '' : ' ')).trim();
  const kind = /swiftshader|llvmpipe|softpipe|basic render|software/i.test(s) ? 'software' : /intel(?!.*\barc\b)|\buhd\b|\biris\b|radeon ?(vega \d+ )?graphics|radeon \d{3}m\b|adreno|mali|powervr/i.test(name) ? 'small' : 'big';
  return { name: name || 'unknown', kind };
}
