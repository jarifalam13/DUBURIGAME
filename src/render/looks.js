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

// Every level draws the same picture: reflections, light shafts, soft contact shadows,
// bloom, smooth edges, the live hall on the water. They differ only in how many pixels
// and samples that picture gets.
//   over: drawing size against the screen's own, at most mp megapixels; low: the smallest share of the screen's size it may shrink to
//   shadow: points along the pool; mirror: size of the reflection; fx: width of the light-shaft picture and steps along each ray; hall: side of the live picture
export const QUALITY = {
  performance: { label: 'Performance', note: 'fewer pixels, for laptops: up to 1600 × 900', over: 1, mp: 1.45, low: 0.5, msaa: 2, shadow: 3072, mirror: 0.6, mirrorMsaa: 2, fx: 800, steps: 18, hall: 512, sides: 1, bubbles: 3000, motes: 4000 },
  balanced: { label: 'Balanced', note: 'as sharp as the screen: up to 2560 × 1440', over: 1, mp: 3.7, low: 0.6, msaa: 4, shadow: 4096, mirror: 0.75, mirrorMsaa: 2, fx: 1280, steps: 28, hall: 1024, sides: 1, bubbles: 4000, motes: 6000 },
  uhd: { label: 'UHD', note: 'up to 3840 × 2160, finer shadows and reflections', over: 1.5, mp: 8.3, low: 0.7, msaa: 4, shadow: 6144, mirror: 0.8, mirrorMsaa: 2, fx: 1440, steps: 40, hall: 1024, sides: 2, bubbles: 6000, motes: 9000 },
  max: { label: 'MAX', note: 'more pixels than the screen has, everything at its finest', over: 2, mp: 11.1, low: 0.8, msaa: 4, shadow: 8192, mirror: 0.85, mirrorMsaa: 2, fx: 1920, steps: 64, hall: 1536, sides: 2, bubbles: 6000, motes: 9000 },
};
export const QUALITY_ORDER = ['performance', 'balanced', 'uhd', 'max'];
/** Drawing size of a level on a screen of w x h pixels, as a factor; and the smallest share of it that may be used. */
export function drawing(q, w, h) { const Q = QUALITY[q], over = Math.min(Q.over, Math.sqrt((Q.mp * 1e6) / (w * h))); return { over, low: Math.min(0.9, Q.low * Math.min(1 / over, 1)) }; }

const STORE = 'life-as-duburi-3-picture';
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };
/** What the player chose: 'auto' until they choose something else. */
export function loadQuality() { const q = read(STORE); return QUALITY[q] ? q : 'auto'; }
export function saveQuality(q) { write(STORE, q); }
/** Where Auto begins; from there it measures (calibrate() in main.js). */
export const autoLevel = (card) => (card.kind === 'big' ? 'balanced' : 'performance');

/** The graphics card this browser draws with. kind: software (none at all), small (built into the processor) or big. */
export function graphicsCard(gl) {
  let s = ''; try { const e = gl.getExtension('WEBGL_debug_renderer_info'); s = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''); } catch { /* hidden by the browser */ }
  const m = /^ANGLE \([^,]*, (?:ANGLE Metal Renderer: )?(.*?)(?: \(0x[0-9a-f]+\))?(?: Direct3D.*| vs_.*|, .*|\))?$/i.exec(s), name = (m ? m[1] : s).replace(/\((R|TM)\)/gi, '').replace(/\/PCIe.*|\s+/g, (x) => (x[0] === '/' ? '' : ' ')).trim();
  const kind = /swiftshader|llvmpipe|softpipe|basic render|software/i.test(s) ? 'software' : /intel(?!.*\barc\b)|\buhd\b|\biris\b|radeon ?(vega \d+ )?graphics|radeon \d{3}m\b|adreno|mali|powervr/i.test(name) ? 'small' : 'big';
  return { name: name || 'unknown', kind };
}
