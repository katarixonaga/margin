// App shell: boot, derived context (memoised per data change), hash router, nav.

import * as db from './core/db.js';
import { startAutoSync, onSync, syncState, finishLinkSignIn } from './core/sync.js';
import { computeState } from './core/engine.js';
import { computePlan, pausesFrom } from './core/plan.js';
import { isoDate } from './core/util.js';
import { icon, toast, esc } from './ui.js';

import * as Today from './views/today.js';
import * as Session from './views/session.js';
import * as Courses from './views/courses.js';
import * as Course from './views/course.js';
import * as Stats from './views/stats.js';
import * as More from './views/more.js';
import * as Onboard from './views/onboard.js';
import * as Preview from './views/preview.js';
import * as Mock from './views/mock.js';

const ROUTES = { today: Today, session: Session, courses: Courses, course: Course, stats: Stats, more: More, onboard: Onboard, preview: Preview, mock: Mock };
const NAV = [['today', 'Today', 'today'], ['courses', 'Courses', 'courses'], ['stats', 'Stats', 'chart'], ['more', 'More', 'more']];
const FULL = new Set(['session', 'onboard', 'mock']);

let memo = null;

/** Everything views need, computed once per data change. */
export function ctx() {
  if (memo) return memo;
  const recs = db.all();
  const today = isoDate();
  const state = computeState(recs, today);
  const pauses = pausesFrom(recs);
  const plan = computePlan(state, pauses);
  memo = { recs, s: state.settings, today, state, pauses, plan, go, refresh: render, sync: syncState, fresh: () => { memo = null; return ctx(); } };
  return memo;
}
export function invalidate() { memo = null; }

export function go(path) { location.hash = '#/' + path.replace(/^#?\/?/, ''); }

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return { name: parts[0] || 'today', args: parts.slice(1) };
}

function renderNav(active) {
  const nav = document.getElementById('nav');
  nav.innerHTML = NAV.map(([k, label, ic]) => {
    const on = active === k || (active === 'course' && k === 'courses') || (active === 'preview' && k === 'more');
    return `<a href="#/${k}" class="${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`;
  }).join('');
}

let rendering = false;
export function render() {
  if (rendering) return;
  rendering = true;
  try {
    memo = null;
    const c = ctx();
    let { name, args } = parseRoute();
    const hasPacks = c.state.courses.length > 0;
    if ((!c.s.onboarded || !hasPacks) && !['onboard', 'more', 'session', 'preview', 'mock'].includes(name)) name = 'onboard';
    const view = ROUTES[name] || Today;
    const full = FULL.has(name);
    document.body.classList.toggle('full', full);
    document.querySelector('.app').classList.toggle('full', full);
    renderNav(name);
    const main = document.getElementById('main');
    const scroll = main.dataset.route === location.hash ? window.scrollY : 0;
    main.innerHTML = `<div class="view">${view.render(c, args)}</div>`;
    main.dataset.route = location.hash;
    view.mount?.(main, c, args);
    window.scrollTo(0, scroll);
  } catch (e) {
    console.error(e);
    document.getElementById('main').innerHTML = `<div class="card"><h2>Something broke</h2><p class="muted small">${esc(e.message)}</p><button class="btn" id="err-reload">Reload</button></div>`;
    document.getElementById('err-reload')?.addEventListener('click', () => { location.hash = '#/today'; location.reload(); });
  } finally { rendering = false; }
}

function linkToast(r) {
  if (r?.ok) toast(`${icon('cloud')} Signed in as ${esc(r.email)}. Syncing.`, '', 3500);
  else if (r?.error) toast(esc(r.error), 'err', 6000);
}

/** Tiny numbers-only summary for the service worker's best-effort reminder (no course content). */
async function writeSwSummary() {
  try {
    if (!('caches' in window)) return;
    const c = ctx();
    const body = JSON.stringify({ date: c.today, planned: Math.round(c.plan.today.planned), done: Math.round(c.plan.today.minutes), margin: Math.round(c.plan.margin) });
    const cache = await caches.open('margin-state');
    await cache.put('./__state.json', new Response(body, { headers: { 'Content-Type': 'application/json' } }));
  } catch { /* best effort */ }
}

async function boot() {
  try { await db.initStore(); }
  catch {
    document.getElementById('main').innerHTML = `<div class="card"><h2>Storage unavailable</h2><p class="muted">This browser blocked local storage (private mode?). MARGIN needs it to keep your progress.</p></div>`;
    return;
  }
  const link = await finishLinkSignIn().catch(e => ({ error: e.message }));
  // Never re-render under the user's thumbs in a session; the session view refreshes itself.
  const inSession = () => ['session', 'mock'].includes(parseRoute().name);
  db.subscribe((reason) => { if (inSession() || reason === 'sync') { memo = null; return; } render(); writeSwSummary(); });
  onSync(() => { if (!syncState.busy && !inSession()) render(); else memo = null; });
  addEventListener('hashchange', async () => {
    if (/^#\/?(access_token|error|error_code)=|&(access_token|error_code)=/.test(location.hash)) {
      const r = await finishLinkSignIn().catch(e => ({ error: e.message }));
      memo = null; render(); linkToast(r);
      return;
    }
    document.querySelectorAll('.scrim').forEach(s => { if (s.dataset.route !== location.hash) s._close?.(); });
    render();
  });
  render();
  linkToast(link);
  startAutoSync();
  writeSwSummary();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').then(async (reg) => {
      try {
        if ('periodicSync' in reg && Notification.permission === 'granted') await reg.periodicSync.register('margin-reminder', { minInterval: 12 * 3600_000 });
      } catch { /* not available: the calendar file is the reliable reminder */ }
    }).catch(() => {});
  }
  let day = isoDate();
  setInterval(() => { if (isoDate() !== day) { day = isoDate(); if (!inSession()) render(); } }, 60_000);
}

boot();
