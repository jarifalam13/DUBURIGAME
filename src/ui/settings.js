// The settings screen: graphics level, FPS counter, sound. Opened from the title, the lobby
// and the pause menu; the picture behind it changes at once.
import { QUALITY, QUALITY_ORDER } from '../render/looks.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function settingsHTML({ choice, now, fps, guide, sound, card }) {
  const level = (id, label, note) => `<button class="mi level ${choice === id ? 'on' : ''}" data-nav data-q="${id}" data-a="q-${id}" aria-pressed="${choice === id}"><b>${label}</b><small>${note}</small></button>`;
  const item = (a, label) => `<button class="mi" data-nav data-a="${a}"><b>${label}</b></button>`;
  return `<header><h2>Settings</h2></header><div class="scroll">
    <h3>Graphics</h3>
    <div class="pause-menu levels">${level('auto', 'Auto', 'measures your graphics card and takes the best level that stays smooth')}${QUALITY_ORDER.map((q) => level(q, QUALITY[q].label, QUALITY[q].note)).join('')}</div>
    <p class="note gfx-now">${esc(now)}</p>
    <p class="note">All levels have the same reflections, light and glow. At every level the game draws a little smaller for a moment when the graphics card falls behind, and larger again when there is room.</p>
    ${card.kind === 'small' ? `<p class="gpu-note">This browser draws with ${esc(card.name)}, the graphics built into the processor. If this computer also has a separate graphics card: Windows Settings, System, Display, Graphics, choose this browser, High performance, then restart the browser.</p>` : ''}
    <h3>Screen and sound</h3>
    <div class="pause-menu">${item('guide', `Controller guide: ${guide ? 'always in the corner' : 'only at the start'}`)}${item('fps', `FPS counter: ${fps ? 'on' : 'off'}`)}${item('mute', `Sound: ${sound ? 'on' : 'off'}`)}${item('back', 'Back')}</div>
    <p class="note nav-hint">↑ ↓ / D-pad to choose · Enter / ✕ / A to select · Esc / ○ / B to go back</p></div>`;
}
