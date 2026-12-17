// Today: the margin rule, one block, one button.

import { icon, esc, sheet, toast, fmtMin } from '../ui.js';
import { buildBlock } from '../core/queue.js';
import { replanOptions } from '../core/plan.js';
import { fmtDate, plural, round } from '../core/util.js';
import * as A from '../actions.js';
import * as db from '../core/db.js';
import { computeGame } from '../core/game.js';
import { nextMock, dueIn } from '../core/mock.js';
import { startSheet } from './mock.js';
import { bar } from '../ui.js';

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STATUS_WORD = { done: 'done', part: 'part', missed: 'missed', rest: 'rest', paused: 'paused', today: 'today', future: '', grace: 'before start', extra: 'extra' };

export function marginWord(m) {
  const d = Math.round(m);
  return d >= 0 ? `${d} ${d === 1 ? 'day' : 'days'}` : `${-d} ${d === -1 ? 'day' : 'days'} short`;
}

function examTicks(c, max = 6) {
  const list = c.plan.courses.slice(0, max);
  return `<ul class="ticks">${list.map(x => `<li class="${x.examIsTarget ? 'target' : ''}"><b>${esc(x.title)}</b>, ${x.examIsTarget ? 'target' : 'booked'} ${fmtDate(x.exam, { day: 'numeric', month: 'short' })}, ${plural(Math.max(0, x.daysToExam), 'day')}</li>`).join('')}</ul>`;
}

function blockLines(c, b) {
  const lines = [];
  const n = (seg) => b.entries.filter(e => e.seg === seg && e.mode !== 'note').length;
  const notes = b.entries.filter(e => e.mode === 'note').length;
  const title = (code) => c.state.courseByCode.get(code)?.title || '';
  if (b.segs.parallel) lines.push(`${esc(title(b.parallel))}: ${fmtMin(b.segs.parallel)}, ${plural(n('parallel'), 'item')}`);
  if (n('reviews')) lines.push(`Reviews: ${plural(n('reviews'), 'item')}`);
  if (b.segs.new) {
    const units = [...new Set(b.entries.filter(e => e.seg === 'new').map(e => (c.state.items.get(e.ref)?.unit) || c.state.idx.notes.get(e.ref)?.unit).filter(Boolean))];
    const pc = c.state.courseByCode.get(b.primary);
    const unitTitles = units.map(u => pc?.unitIndex.get(u)?.n).filter(Boolean);
    lines.push(`${esc(title(b.primary))}${unitTitles.length ? `, unit ${unitTitles.join(' and ')}` : ''}: ${plural(n('new'), 'new item')}${notes ? `, ${plural(notes, 'note')}` : ''}`);
  }
  if (n('drill')) lines.push('Exam drill: one open question, timed');
  return lines;
}

export function render(c) {
  const p = c.plan, t = p.today;
  const open = A.openSessionToday(c);
  const preview = t.planned > 0 && !open ? buildBlock(c.state, p, { minutes: Math.max(10, t.planned - t.minutes), studyDayIndex: 0 }) : null;
  const doneMin = Math.round(t.minutes), planMin = Math.round(t.planned);
  const critical = p.courses.filter(x => x.status === 'critical');
  const behind = p.courses.filter(x => x.status === 'behind');
  const testsDue = p.courses.filter(x => !x.testsPassed && x.daysToExam <= 30);
  const leeches = c.state.leeches.length;

  let block;
  if (t.status === 'paused') block = `<h2>Paused</h2><p class="meta">Nothing planned today. The margin already counts this.</p>`;
  else if (t.status === 'done') block = `<div class="stamp">${icon('stamp')}<span>Block done, evening is yours.<br><span class="small dim">${fmtDate(c.today, { weekday: 'long', day: 'numeric', month: 'long' })}, ${doneMin} min</span></span></div>
      <button class="link" id="extra">Extra practice</button>`;
  else if (t.planned <= 0) block = `<h2>Rest day</h2><p class="meta">Nothing planned.</p><button class="link" id="mini">Only 5 minutes</button>`;
  else if (open) {
    const q = open.planned?.queue?.length || 0;
    const a = (open.answers || []).filter(x => x.mode !== 'relearn').length;
    block = `<h2>Today, ${planMin} min</h2><p class="meta">${doneMin} of ${planMin} min done. ${a} of ${q} steps in this block.</p>
      <button class="btn primary block big" id="continue">${icon('play')} Continue</button>`;
  } else {
    const lines = preview ? blockLines(c, preview) : [];
    block = `<h2>Today, ${planMin} min</h2>
      ${doneMin ? `<p class="meta">${doneMin} of ${planMin} min done.</p>` : ''}
      ${lines.length ? `<ul class="list small" style="margin:8px 0 14px">${lines.map(l => `<li style="padding:6px 0">${l}</li>`).join('')}</ul>` : '<p class="meta">Nothing due and no new material left. Extra practice or a mock is the next step.</p>'}
      ${lines.length ? `<button class="btn primary block big" id="start">${icon('play')} Start ${Math.max(10, planMin - doneMin)} minutes</button>` : `<button class="btn block" id="extra">Extra practice</button>`}
      <button class="link" id="mini">Only 5 minutes</button>`;
  }

  const rows = [];
  for (const x of critical) rows.push(`<li class="row between"><span class="bad">${icon('alert')}</span><span class="grow">${esc(x.title)} is ${Math.round(-x.buffer)} days behind.</span><button class="btn sm" data-replan="${esc(x.code)}">Replan</button></li>`);
  for (const x of behind) rows.push(`<li class="row between"><span class="grow">${esc(x.title)}: ${Math.round(-x.buffer)} days behind. ${Math.ceil(-x.buffer * p.avgDay / Math.max(1, x.daysToExam / 7 * 5))} more min on study days recovers it.</span><button class="btn sm ghost" data-replan="${esc(x.code)}">Options</button></li>`);
  for (const x of testsDue) rows.push(`<li class="row between"><span class="grow">${esc(x.title)}: pass the online tests before ${fmtDate(x.testsDue)} (admission requirement).</span><button class="btn sm ghost" data-tests="${esc(x.code)}">Passed</button></li>`);
  if (leeches) rows.push(`<li class="row between"><span class="grow">${plural(leeches, 'item')} left rotation after repeated misses.</span><a class="btn sm ghost" href="#/more/errors">Fix</a></li>`);
  for (const m of c.state.openMocks) rows.unshift(`<li class="row between"><span class="grow"><b>Mock in progress:</b> ${esc(c.state.courseByCode.get(m.course)?.title || '')}. The clock is running.</span><a class="btn sm primary" href="#/mock/${encodeURIComponent(m.id)}">Continue</a></li>`);
  for (const x of c.state.courses) {
    if (x.status !== 'active' && x.status !== 'failed') continue;
    if (c.state.openMocks.some(m => m.course === x.code)) continue;
    const s = nextMock(c.state, x); const d = s && dueIn(s, c.today);
    if (s && d != null && d <= 7) rows.push(`<li class="row between"><span class="grow">${esc(s.title)} for ${esc(x.title)} ${d < 0 ? 'is overdue' : d === 0 ? 'is due today' : `is due ${fmtDate(s.due, { weekday: 'long' })}`}. About ${x.pack.course.examProfile?.minutes || 90} minutes plus marking.</span><button class="btn sm" data-mock="${esc(x.code)}">Start</button></li>`);
  }
  if (c.sync.status === 'error') rows.push(`<li class="row between"><span class="grow bad">Sync problem: ${esc(c.sync.error || '')}</span><a class="btn sm ghost" href="#/more">Open</a></li>`);

  const week = p.week.map((d, i) => `<div class="d ${d.status}${d.date === c.today ? ' today' : ''}" title="${esc(d.date)}: ${STATUS_WORD[d.status] || 'planned'}"><b>${WD[i]}</b><span class="dot"></span><span class="tiny">${d.minutes > 0 ? `${Math.round(d.minutes)}m` : d.planned > 0 ? `${Math.round(d.planned)}m` : ''}</span></div>`).join('');
  const g = computeGame(c.state, c.pauses);
  const monday = new Date(c.today + 'T12:00:00').getDay() === 1 && !doneMin;
  const top = `<div class="row between" style="margin-bottom:14px"><a class="lvl" href="#/stats"><b>${g.level.level}</b><span>${esc(g.level.title)}</span>${bar(g.level.progress)}</a>${g.chain ? `<span class="chip hl">${icon('check')} ${plural(g.chain, 'day')} in a row</span>` : ''}</div>`;

  const m = Math.round(p.margin);
  return `${top}<div class="ruled">
    <div class="margin-head">
      ${monday ? '<div class="small hl" style="margin-bottom:6px">New week, fresh page.</div>' : ''}
      <div class="big ${p.margin < 0 ? 'bad' : ''}">${Math.abs(m)}<small> ${Math.abs(m) === 1 ? 'day' : 'days'} ${m < 0 ? 'short' : 'of margin'}</small></div>
      <div class="meta small">Study days you can still lose before ${fmtDate(p.deadline, { day: 'numeric', month: 'short', year: 'numeric' })}${p.unusedPauseWeeks ? `, with ${plural(p.unusedPauseWeeks, 'pause week')} held back` : ''}.</div>
    </div>
    ${examTicks(c)}
    <div class="card hero">${block}</div>
    <div class="card">
      <div class="row between"><h3>This week</h3><span class="small meta">${Math.round(p.weekMinutes)} of ${Math.round(p.weekPlanned)} min</span></div>
      <div class="week">${week}</div>
    </div>
    ${rows.length ? `<div class="card"><ul class="list">${rows.join('')}</ul></div>` : ''}
  </div>`;
}

export function mount(root, c) {
  const start = async (kind, opts = {}) => {
    const id = await A.startSession(c, kind, opts);
    if (!id) { toast('Nothing to study right now.'); return; }
    c.go(`session/${encodeURIComponent(id)}`);
  };
  root.querySelector('#start')?.addEventListener('click', () => start('block'));
  root.querySelector('#mini')?.addEventListener('click', () => start('minimum'));
  root.querySelector('#extra')?.addEventListener('click', () => start('extra', { minutes: 15 }));
  root.querySelector('#continue')?.addEventListener('click', () => { const s = A.openSessionToday(c); if (s) c.go(`session/${encodeURIComponent(s.id)}`); });
  root.querySelectorAll('[data-mock]').forEach(b => b.addEventListener('click', () => { const x = c.state.courseByCode.get(b.dataset.mock); const s = x && nextMock(c.state, x); if (s) startSheet(c, x.code, s); }));
  root.querySelectorAll('[data-tests]').forEach(b => b.addEventListener('click', () => A.setCourse(b.dataset.tests, { testsPassed: true })));
  root.querySelectorAll('[data-replan]').forEach(b => b.addEventListener('click', () => replanSheet(c, b.dataset.replan)));
}

export function replanSheet(c, code) {
  const opts = replanOptions(c.state, c.plan, c.pauses, code);
  const x = c.plan.byCode.get(code);
  sheet(`<h2>${esc(x.title)}</h2><p class="meta">${round(-x.buffer, 1)} study days short before the exam on ${fmtDate(x.exam)}. Pick one:</p>
    <div class="stack">${opts.map((o, i) => `<button class="btn block" data-opt="${i}" style="justify-content:flex-start;text-align:left;height:auto;padding:12px 14px">${esc(o.label)}</button>`).join('')}</div>
    <button class="link" data-close>Not now</button>`, (el, close) => {
    el.querySelectorAll('[data-opt]').forEach(b => b.addEventListener('click', async () => {
      const o = opts[Number(b.dataset.opt)];
      const s = c.s;
      if (o.id === 'minutes') {
        const wm = s.weekMinutes.map(m => (m > 0 ? Math.round(m + o.perDay / (s.planFactor || 0.8)) : m));
        await db.saveSettings({ weekMinutes: wm });
      } else if (o.id === 'weekday') {
        const wm = s.weekMinutes.slice(); wm[o.weekday] = o.minutes; await db.saveSettings({ weekMinutes: wm });
      } else if (o.id === 'move') {
        await A.setCourse(code, { targetDate: o.date });
      }
      close(); toast('Plan updated.');
    }));
  });
}
