// One course: dates, readiness checklist, units, exam actions. Also the unit screen (course/CODE/UNIT).

import { esc, bar, sheet, toast, rich, icon } from '../ui.js';
import { fmtDate, isoDate } from '../core/util.js';
import { masteryWord } from '../core/defaults.js';
import { READY } from '../core/engine.js';
import * as A from '../actions.js';
import { STATE_WORD } from './courses.js';
import { mockSlots, dueIn } from '../core/mock.js';
import { startSheet } from './mock.js';

const pct = (x) => `${Math.round((x || 0) * 100)} %`;

function mocksCard(c, x) {
  const slots = mockSlots(c.state, x);
  const running = c.state.openMocks.find(m => m.course === x.code);
  const next = slots.find(s => !s.sitting);
  const rows = slots.map(s => {
    const r = s.result;
    const d = dueIn(s, c.today);
    const when = r ? `${fmtDate(r.date)}, ${r.total} of ${r.max} points` : s.due ? `due ${fmtDate(s.due, { weekday: 'short', day: 'numeric', month: 'short' })}${d < 0 ? ', overdue' : d <= 7 ? `, in ${d} ${d === 1 ? 'day' : 'days'}` : ''}` : 'set an exam date to schedule it';
    return `<li class="mockrow"><span class="n ${r ? (r.pct >= READY.mockPct ? 'ok' : 'part') : ''}">${r ? Math.round(r.pct * 100) : s.n}</span><span class="grow"><b>${esc(s.title)}</b><br><span class="small meta">${s.source === 'official' ? 'Official practice paper. ' : ''}${when}</span></span>
      ${!r && !running && s === next ? `<button class="btn sm primary" data-mock="${esc(s.mockId)}">Start</button>` : r ? `<button class="btn sm ghost" data-again="${esc(s.mockId)}">Retake</button>` : ''}</li>`;
  }).join('');
  return `<div class="card"><div class="row between"><h3>Mock exams</h3><span class="small meta">timed, marked by you</span></div>
    ${running ? `<a class="btn primary block" style="margin-top:10px" href="#/mock/${encodeURIComponent(running.id)}">${icon('timer')} ${esc(running.title || 'Mock')} in progress, continue</a>` : ''}
    <ul class="list" style="margin-top:6px">${rows}</ul>
    <p class="tiny dim" style="margin-bottom:0">Due 21, 14 and 10 days before the exam. Two at 70 % or more, the latest within 10 days, tick the readiness gate.</p></div>`;
}

function unitView(c, x, uid) {
  const u = x.unitStats.find(v => v.id === uid);
  if (!u) return `<div class="card">Unknown unit.</div>`;
  const items = [...c.state.items.values()].filter(i => i.course === x.code && i.unit === uid && i.pool === 'drill');
  const kinds = ['card', 'mcq', 'open', 'gen'].map(k => [k, items.filter(i => i.kind === k).length]).filter(([, n]) => n);
  const concepts = new Map();
  for (const i of items) { const v = concepts.get(i.concept) || []; v.push(i.seen ? i.rExam : 0); concepts.set(i.concept, v); }
  const weakest = [...concepts].map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]).sort((a, b) => a[1] - b[1]).slice(0, 8);
  return `<a class="link" href="#/course/${encodeURIComponent(x.code)}">${icon('back')} ${esc(x.title)}</a>
    <h1 style="margin:8px 0 4px">Unit ${u.n}: ${esc(u.title)}</h1><p class="meta">${masteryWord(u.mastery, u.seen > 0)}, ${u.seen} of ${u.total} items seen, ${u.due} due.</p>
    <div class="card"><div class="row between"><span class="small meta">${kinds.map(([k, n]) => `${n} ${k}`).join(', ')}</span><button class="btn sm primary" id="drill">Drill this unit</button></div></div>
    <div class="card"><h3>Weakest concepts</h3><ul class="list small">${weakest.map(([k, v]) => `<li class="row between"><span>${esc(k.replace(/-/g, ' '))}</span><span class="meta">${Math.round(v * 100)} %</span></li>`).join('')}</ul></div>
    <div class="card"><h3>Notes</h3>${u.notes.map(n => `<details style="margin-top:10px"><summary>${esc(n.title || n.id)}</summary><div class="content serif" style="margin-top:8px">${rich(n.md)}</div></details>`).join('') || '<p class="meta">No notes in this unit.</p>'}</div>`;
}

export function render(c, args) {
  const x = c.state.courseByCode.get(args[0]);
  if (!x) return `<div class="card"><h2>Course not found</h2><a class="btn" href="#/courses">Courses</a></div>`;
  if (args[1]) return unitView(c, x, args[1]);
  const p = c.plan.byCode.get(x.code);
  const g = x.gates;
  const goodMocks = x.mocks.filter(m => m.pct >= READY.mockPct).length;
  const gateRow = (ok, label, value) => `<li class="row between"><span class="${ok ? 'ok' : 'meta'}">${icon(ok ? 'check' : 'x')}</span><span class="grow">${label}</span><span class="small meta">${value}</span></li>`;
  return `<a class="link" href="#/courses">${icon('back')} Courses</a>
    <div class="ruled" style="margin-top:8px">
      <h1>${esc(x.title)}</h1>
      <p class="meta">${x.examDate ? `${x.booked ? 'Booked' : 'Target'} ${fmtDate(x.examDate, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}, ${x.daysToExam} days` : 'No exam date yet'}${p ? `, ${STATE_WORD[p.status]}` : ''}. ${x.status !== 'active' ? `Status: ${esc(x.status)}.` : ''}</p>
      <ul class="ticks">
        ${p ? `<li><b>Content complete</b> by ${fmtDate(p.contentBy)}</li>` : ''}
        ${p ? `<li><b>Online tests</b> ${x.testsPassed ? 'passed' : `by ${fmtDate(p.testsDue)}`}</li>` : ''}
        ${x.examDate ? `<li class="${x.booked ? '' : 'target'}"><b>Exam</b> ${fmtDate(x.examDate)}</li>` : ''}
      </ul>
      <div class="card"><div class="row between"><h3>Ready for the exam</h3><span class="small meta">estimate ${pct(x.predicted)}</span></div>
        <ul class="list small" style="margin-top:6px">
          ${gateRow(g.coverage, 'Introduced', `${pct(x.coverage)} of 95 %`)}
          ${gateRow(g.recall, 'Recall on exam day', `${x.mastery.toFixed(2)} of 0.85`)}
          ${gateRow(g.mocks, 'Mocks at 70 % or more', `${goodMocks} of 2`)}
          ${gateRow(g.leeches, 'Leeches', `${x.leeches} of at most 5`)}
        </ul></div>
      ${mocksCard(c, x)}
      <div class="card"><h3>Units</h3><ul class="list">${x.unitStats.map(u => `<li><a class="rowlink" href="#/course/${encodeURIComponent(x.code)}/${encodeURIComponent(u.id)}"><div class="unitrow"><span class="meta num">${u.n}</span><span>${esc(u.title)}</span><span class="small meta">${masteryWord(u.mastery, u.seen > 0)}${u.due ? `, ${u.due} due` : ''}</span>${bar(u.mastery, u.mastery >= 0.9 ? 'ok' : '')}</div></a></li>`).join('')}</ul></div>
      <div class="card"><h3>Exam</h3>
        <div class="row wrap" style="margin-top:10px">
          <button class="btn sm" id="date">${icon('calendar')} ${x.booked ? 'Change booking' : 'Set date'}</button>
          ${!x.testsPassed ? `<button class="btn sm" id="tests">Online tests passed</button>` : ''}
          ${x.status === 'active' || x.status === 'failed' ? `<button class="btn sm" id="sat">I sat it</button>` : ''}
          ${x.status === 'sat' ? `<button class="btn sm primary" id="result">Record result</button>` : ''}
        </div>
        ${x.attempts.length ? `<ul class="list small" style="margin-top:10px">${x.attempts.map(a => `<li class="row between"><span>${fmtDate(a.date)}</span><span class="${a.result === 'pass' ? 'ok' : a.result === 'fail' ? 'bad' : 'meta'}">${esc(a.result)}${a.grade ? `, ${esc(a.grade)}` : ''}</span></li>`).join('')}</ul>` : ''}
      </div>
    </div>`;
}

export function mount(root, c, args) {
  const x = c.state.courseByCode.get(args[0]);
  if (!x) return;
  if (args[1]) {
    root.querySelector('#drill')?.addEventListener('click', async () => {
      const id = await A.startSession(c, 'extra', { course: x.code, unit: args[1], minutes: 15 });
      if (id) c.go(`session/${encodeURIComponent(id)}`); else toast('Nothing to drill in this unit yet.');
    });
    return;
  }
  root.querySelector('#tests')?.addEventListener('click', () => A.setCourse(x.code, { testsPassed: true }));
  const slots = mockSlots(c.state, x);
  root.querySelectorAll('[data-mock],[data-again]').forEach(b => b.addEventListener('click', () => {
    const slot = slots.find(s => s.mockId === (b.dataset.mock || b.dataset.again));
    if (slot) startSheet(c, x.code, b.dataset.again ? { ...slot, title: `${slot.title}, retake` } : slot);
  }));
  root.querySelector('#date')?.addEventListener('click', () => sheet(`<h2>Exam date</h2>
    <div class="stack"><label class="field">Date<input type="date" name="d" value="${esc(x.examDate || '')}"></label>
    <label class="check"><input type="checkbox" name="b" ${x.booked ? 'checked' : ''} ${x.testsPassed ? '' : 'disabled'}><span>Booked in the exam portal${x.testsPassed ? '' : '<br><span class="small dim">Tick the online tests first: they are the admission requirement.</span>'}</span></label>
    <button class="btn primary block" data-save>Save</button></div>`, (el, close) => {
    el.querySelector('[data-save]').addEventListener('click', async () => {
      const d = el.querySelector('[name=d]').value, b = el.querySelector('[name=b]').checked;
      if (!d) { toast('Pick a date.', 'err'); return; }
      await A.setCourse(x.code, b ? { booked: true, bookedDate: d, targetDate: d } : { booked: false, bookedDate: null, targetDate: d });
      close(); toast(b ? 'Booked. The tick on the margin rule is solid now.' : 'Target saved.');
    });
  }));
  root.querySelector('#sat')?.addEventListener('click', () => sheet(`<h2>You sat ${esc(x.title)}?</h2><p class="meta">Reviews for this course pause until the result is in.</p>
    <div class="row"><button class="btn primary grow" data-yes>Yes, I sat it</button><button class="btn grow" data-close>Not yet</button></div>`, (el, close) => {
    el.querySelector('[data-yes]').addEventListener('click', async () => {
      await A.setCourse(x.code, { status: 'sat', attempts: [...x.attempts, { date: isoDate(), result: 'pending' }] }); close();
    });
  }));
  root.querySelector('#result')?.addEventListener('click', () => sheet(`<h2>Result</h2>
    <div class="stack"><label class="field">Grade (optional)<input name="g" maxlength="12"></label>
    <div class="row"><button class="btn primary grow" data-r="pass">Passed</button><button class="btn grow" data-r="fail">Failed</button></div></div>`, (el, close) => {
    el.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', async () => {
      const r = b.dataset.r, grade = el.querySelector('[name=g]').value.trim();
      const attempts = x.attempts.slice();
      const last = attempts.length && attempts[attempts.length - 1].result === 'pending' ? attempts.pop() : { date: isoDate() };
      attempts.push({ ...last, result: r, grade: grade || null });
      await A.setCourse(x.code, { status: r === 'pass' ? 'passed' : 'failed', attempts, ...(r === 'fail' ? { booked: false, bookedDate: null, targetDate: null } : {}) });
      close();
      toast(r === 'pass' ? `${esc(x.title)} passed. Its reviews stop for good.` : 'Recorded. Set a retake target and the plan rebuilds around your weakest units.');
    }));
  }));
}
