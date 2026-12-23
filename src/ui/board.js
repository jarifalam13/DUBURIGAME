// Leaderboard screen: the last run on top, the ten best below, the last run
// marked where it stands (and shown under the ten if it is further down).

import { ranking, lastRun, clearRuns } from '../scores.js';
import { BOTS } from '../sim/bots.js';
import { SCENARIOS } from '../sim/scenarios.js';
import { TASK_KEYS, TASK_LABEL } from '../sim/game.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (n) => Math.round(n).toLocaleString('en-US');
export const clock = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');
const day = (t) => { const d = new Date(t), now = new Date(), hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === now.toDateString() ? `Today ${hm}` : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${hm}`; };
const where = (r) => [SCENARIOS[r.scenario]?.name, r.depth && `${r.depth} m`, r.minutes && `${r.minutes} min clock`].filter(Boolean).join(', ');
const vehicle = (r) => BOTS[r.bot]?.name || r.bot || '';

function row(r, marked) {
  return `<tr class="${marked ? 'mine' : ''}${r.rank === 1 ? ' win' : ''}"><td>${r.rank}</td><td>${esc(r.name)}${marked ? ' <span class="tag">Last run</span>' : ''}</td><td>${esc(vehicle(r))}</td><td><b>${num(r.points)}</b></td><td>${clock(r.time)}</td><td class="wide">${esc(where(r))}</td><td class="wide">${esc(day(r.when))}</td></tr>`;
}
/** marks: ids of the runs to mark; without it the last run is marked. */
export function boardHTML({ cpu = false, marks = null, top = 10, card = true } = {}) {
  const all = ranking(cpu), last = lastRun(cpu), mark = new Set(marks?.length ? marks : last ? [last.id] : []);
  if (!all.length) return `<p class="empty">${cpu ? 'No CPU runs yet. Add a CPU in the lobby and its runs show up here.' : 'No runs yet. Finish a run and your points are saved here.'}</p>`;
  const more = all.slice(top).filter((r) => mark.has(r.id));
  const parts = last ? TASK_KEYS.filter((k) => last.scores?.[k] > 0).map((k) => `<li><span>${esc(TASK_LABEL[k])}</span>${num(last.scores[k])}</li>`).join('') : '';
  return `${card && last ? `<div class="last-run"><div><span>Last run</span><b>${num(last.points)}</b></div><div><p>${esc(last.name)}, ${esc(vehicle(last))}. Number ${last.rank} of ${all.length}${last.time ? `, in ${clock(last.time)}` : ''}.</p>${parts ? `<ul>${parts}</ul>` : ''}</div></div>` : ''}
    <table class="board"><tr><th></th><th>Player</th><th>Vehicle</th><th>Points</th><th>Time</th><th class="wide">Match</th><th class="wide">When</th></tr>${all.slice(0, top).map((r) => row(r, mark.has(r.id))).join('')}${more.length ? `<tr class="gap"><td colspan="7">…</td></tr>${more.map((r) => row(r, true)).join('')}` : ''}</table>`;
}

/** Fill a screen with the leaderboard and its buttons. */
export function boardScreen(el, { onBack, sfx = () => {} }) {
  let cpu = false, sure = false;
  const draw = () => {
    el.innerHTML = `<header><h2>Leaderboard</h2><div class="tabs" role="group" aria-label="Whose runs"><button data-t="0" aria-pressed="${!cpu}">Players</button><button data-t="1" aria-pressed="${cpu}">CPU</button></div><button class="btn" data-a="back">Back</button></header>
      ${boardHTML({ cpu })}
      <div class="foot"><p class="note">Every finished run is saved in this browser, on this computer. A forfeited run is not.</p>${ranking(false).length + ranking(true).length ? `<button class="btn" data-a="clear">${sure ? 'Yes, delete every run' : 'Clear the leaderboard'}</button>` : ''}</div>`;
    el.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { cpu = b.dataset.t === '1'; sure = false; sfx('uiMove'); draw(); }));
    el.querySelector('[data-a=back]').onclick = onBack;
    const c = el.querySelector('[data-a=clear]'); if (c) c.onclick = () => { if (sure) { clearRuns(); sure = false; } else sure = true; sfx('uiMove'); draw(); if (sure) el.querySelector('[data-a=clear]')?.focus(); };
  };
  draw();
  return { toggle() { cpu = !cpu; draw(); } };
}
