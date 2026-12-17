// Mock exam (spec 5.6 and 12.4): timed paper with a navigator, then marking, then the result.
// Route: #/mock/<record id>. Full screen. No feedback until the paper is handed in.

import { icon, esc, rich, bar, sheet, toast, download } from '../ui.js';
import { keywordHits, highlightSegments, rubricTotal, sqlDiff } from '../core/grade.js';
import { remainingMs, scoreMock, unmarked, mockMarkdown, PAUSE_MS } from '../core/mock.js';
import { mockMarks } from '../core/game.js';
import { shuffle, hashStr } from '../core/util.js';
import * as db from '../core/db.js';
import * as A from '../actions.js';

let cur = 0;            // question index in the exam view
let shownId = null;     // record id the index belongs to
let tick = null;
let keyHandler = null;
let typing = null;      // debounce for typed answers

const rec = (id) => { const r = db.get(id); return r && !r.deleted ? { id, ...r.data } : null; };
const ans = (m, i) => (m.answers || []).find(a => a.i === i) || {};
const clock = (ms) => { const s = Math.ceil(ms / 1000); const h = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60; return h ? `${h}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`; };
const answered = (m, it) => { const a = ans(m, it.id); return it.kind === 'mcq' ? !!a.c : !!(a.txt && a.txt.trim()); };

function optsFor(it, mockId) { return shuffle(it.options, hashStr(`${it.id}|${mockId}`)); }

function mcqPoints(c, m) { return c.state.courseByCode.get(m.course)?.pack.course.examProfile?.parts?.find(p => p.kind === 'mcq')?.points || 3; }

export function render(c, args) {
  const m = rec(args[0]);
  if (!m) return `<div class="card"><h2>Mock not found</h2><a class="btn" href="#/courses">Courses</a></div>`;
  if (shownId !== m.id) { shownId = m.id; cur = 0; }
  const course = c.state.courseByCode.get(m.course);
  if (m.voided) return `<div class="card"><h2>Mock voided</h2><p class="meta">You left this mock before handing it in, so it does not count. Its questions stay unseen and can come back in a later mock.</p><a class="btn primary" href="#/course/${encodeURIComponent(m.course)}">Back to the course</a></div>`;
  if (m.phase === 'exam') return examView(c, m, course);
  if (m.phase === 'marking') {
    const left = unmarked(c.state.idx.items, m.itemIds, m.answers);
    return left.length ? markView(c, m, left) : `<div class="card"><h2>Marking done</h2><button class="btn primary block" id="finish">Show my result</button></div>`;
  }
  return resultView(c, m, course);
}

function examView(c, m, course) {
  const its = m.itemIds.map(i => c.state.idx.items.get(i)).filter(Boolean);
  cur = Math.min(cur, its.length - 1);
  const it = its[cur];
  const a = ans(m, it.id);
  const flagged = new Set(m.flagged || []);
  const pts = it.kind === 'mcq' ? mcqPoints(c, m) : it.points;
  const left = remainingMs(m, m.minutes);
  const nav = its.map((x, i) => `<button class="${i === cur ? 'cur' : ''} ${answered(m, x) ? 'done' : ''} ${flagged.has(x.id) ? 'flag' : ''}" data-go="${i}" aria-label="Question ${i + 1}">${i + 1}</button>`).join('');
  const body = it.kind === 'mcq'
    ? `<div class="opts">${optsFor(it, m.mockId).map((o, i) => `<button class="opt ${a.c === o.id ? 'sel' : ''}" data-opt="${esc(o.id)}"><span class="k">${'ABCD'[i]}</span><span class="grow">${rich(o.text).replace(/^<p>|<\/p>$/g, '')}</span></button>`).join('')}</div>`
    : `<textarea class="answer ${it.answerFormat === 'sql' || it.answerFormat === 'math' ? 'code' : ''}" id="ans" placeholder="Your answer, in point chunks" spellcheck="${it.answerFormat ? 'false' : 'true'}">${esc(a.txt || '')}</textarea>`;
  return `<div class="sess-top mock-top">
      <button class="iconbtn" id="leave" aria-label="Leave the mock">${icon('x')}</button>
      <div class="grow"><div class="row between"><b class="mock-clock ${left < 5 * 60_000 ? 'low' : ''}" id="clock">${m.pausedAt ? 'Paused' : clock(left)}</b><span class="small meta">${esc(m.title || 'Mock')}, ${esc(course?.title || '')}</span></div>
        <div style="margin-top:6px">${bar(its.filter(x => answered(m, x)).length / its.length)}</div></div>
      ${m.pauseUsed ? '' : `<button class="iconbtn" id="pause" aria-label="Pause once for 5 minutes">${icon('pause')}</button>`}
    </div>
    <div class="item">
      <div class="row between small meta"><span>Question ${cur + 1} of ${its.length}</span><span>${pts} points</span></div>
      <div class="content" style="margin-top:8px">${rich(it.stem)}</div>
      ${body}
      <div class="navgrid" aria-label="Questions">${nav}</div>
      <div class="foot"><div class="row">
        <button class="btn ghost" id="prev" ${cur === 0 ? 'disabled' : ''} aria-label="Previous">${icon('back')}</button>
        <button class="btn ${flagged.has(it.id) ? 'on' : 'ghost'}" id="flag">${icon('flag')} ${flagged.has(it.id) ? 'Flagged' : 'Flag'}</button>
        ${cur < its.length - 1 ? `<button class="btn primary grow" id="next">Next</button>` : `<button class="btn primary grow" id="submit">Hand in</button>`}
      </div>${cur < its.length - 1 ? `<button class="link" id="submit" style="margin-top:6px">Hand in now</button>` : ''}</div>
    </div>
    ${m.pausedAt ? `<div class="pause-cover"><div><h2>Paused</h2><p class="meta">The clock is stopped. It starts again by itself after 5 minutes.</p><p class="mock-clock" id="pclock">${clock(Math.max(0, PAUSE_MS - (Date.now() - m.pausedAt)))}</p><button class="btn primary big" id="resume">Continue the mock</button></div></div>` : ''}`;
}

function markView(c, m, left) {
  const it = c.state.idx.items.get(left[0]);
  const a = ans(m, it.id);
  const ticks = new Set(a.pts || []);
  const hits = keywordHits(it.rubric, a.txt || '');
  const kws = it.rubric.flatMap(r => r.keywords || []);
  const typed = (a.txt || '').trim() ? highlightSegments(a.txt, kws).map(s => s.hit ? `<span class="kw">${esc(s.text)}</span>` : esc(s.text)).join('') : '<span class="dim">No answer written.</span>';
  const tot = rubricTotal(it.rubric, [...ticks]);
  const diff = it.answerFormat === 'sql' && (a.txt || '').trim() ? sqlDiff(a.txt, it.model) : null;
  const opens = m.itemIds.filter(i => c.state.idx.items.get(i)?.kind === 'open');
  const n = opens.length - left.length + 1;
  return `<div class="sess-top"><div class="grow"><b>Marking</b><div class="small meta">Open question ${n} of ${opens.length}. Multiple choice is scored for you.</div><div style="margin-top:6px">${bar((n - 1) / opens.length)}</div></div></div>
    <div class="item enter"><div class="row between small meta"><span>Question ${m.itemIds.indexOf(it.id) + 1}</span><span>${it.points} points</span></div>
      <div class="content" style="margin-top:8px">${rich(it.stem)}</div>
      <div class="small meta" style="margin-top:12px">Your answer, keywords underlined:</div><div class="typed">${typed}</div>
      ${diff ? `<div class="small" style="margin-top:8px">${diff.same ? '<span class="ok">Same tokens as the model query.</span>' : `Missing: <code>${esc(diff.missing.join(' ')) || 'none'}</code>. Extra: <code>${esc(diff.extra.join(' ')) || 'none'}</code>.`}</div>` : ''}
      <div class="answer-box"><div class="small meta">Model answer</div><div class="model ${it.answerFormat === 'sql' ? 'mono' : ''}">${rich(it.model)}</div></div>
      <div class="rubric" style="margin-top:12px"><div class="row between small meta"><span>Mark it the way an examiner would</span><b class="hl">${tot.got} of ${tot.max}</b></div>
        ${it.rubric.map(r => `<label class="check"><input type="checkbox" data-tick="${esc(r.id)}" ${ticks.has(r.id) ? 'checked' : ''}><span class="grow">${esc(r.text)}${hits.has(r.id) ? ' <span class="chip">keyword found</span>' : ''}</span><span class="pts">${r.pts}</span></label>`).join('')}</div>
      <div class="foot"><button class="btn primary block" id="mark">Save, ${tot.got} of ${tot.max}</button></div></div>`;
}

function resultView(c, m, course) {
  const sc = scoreMock(c.state.idx.items, m.itemIds, m.answers, mcqPoints(c, m));
  const pct = sc.max ? sc.total / sc.max : 0;
  const pass = pct >= 0.5, target = pct >= 0.7;
  const unitTitle = (u) => { const x = course?.unitIndex.get(u); return x ? `Unit ${x.n}: ${esc(x.title)}` : esc(u); };
  const wrong = sc.rows.filter(r => r.got < r.max).length;
  return `<a class="link" href="#/course/${encodeURIComponent(m.course)}">${icon('back')} ${esc(course?.title || 'Course')}</a>
    <div class="item endscreen enter" style="margin-top:8px">
      <div class="badge">${icon(target ? 'check' : 'stamp')}</div>
      <h1>${sc.total} of ${sc.max} points</h1>
      <p class="sub">${Math.round(pct * 100)} %. ${target ? 'At the 70 % target.' : pass ? 'Above the pass line, below the 70 % target.' : 'Below the 50 % pass line. Better here than on exam day.'}</p>
      <div class="card" style="text-align:left"><div class="scorebar"><i style="width:${Math.min(100, pct * 100)}%"></i><b style="left:50%" title="Pass line"></b><b class="t" style="left:70%" title="Target"></b></div>
        <div class="row between tiny dim" style="margin-top:6px"><span>0</span><span>pass 50 %</span><span>target 70 %</span><span>${sc.max}</span></div></div>
      <div class="tiles"><div class="tile"><b>${Math.round(m.usedMin || 0)}</b><span>of ${m.minutes} min</span></div><div class="tile"><b>${sc.rows.filter(r => r.kind === 'mcq' && r.got).length}/${sc.rows.filter(r => r.kind === 'mcq').length}</b><span>multiple choice</span></div><div class="tile hl"><b>+${mockMarks({ total: sc.total, max: sc.max })}</b><span>marks</span></div></div>
      <div class="card" style="text-align:left"><h3>By unit</h3><table class="t" style="margin-top:8px"><tr><th>Unit</th><th>Points</th><th></th></tr>
        ${sc.byUnit.map(u => `<tr><td>${unitTitle(u.unit)}</td><td class="num">${u.got} of ${u.max}</td><td style="width:30%">${bar(u.max ? u.got / u.max : 0, u.max && u.got / u.max >= 0.7 ? 'ok' : '')}</td></tr>`).join('')}</table></div>
      <p class="small meta">Every question from this mock is now in your schedule with the grade it earned${wrong ? `, so the ${wrong} you dropped points on come back soon` : ''}.${m.source === 'official' ? ' The practice paper notes are unlocked in the units.' : ''}</p>
      <div class="foot"><a class="btn primary block big" href="#/course/${encodeURIComponent(m.course)}">Done</a><button class="btn ghost block" id="md" style="margin-top:8px">${icon('download')} Export answers as Markdown</button></div>
    </div>`;
}

// Typed text inside the 600 ms debounce survives closing the tab or switching apps.
addEventListener('pagehide', () => { if (typing) flushTyping(typing.id); });
document.addEventListener('visibilitychange', () => { if (document.hidden && typing) flushTyping(typing.id); });

function stop() {
  clearInterval(tick); tick = null;
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = null;
}

export function mount(root, c, args) {
  stop();
  const id = args[0];
  const m = rec(id);
  if (!m) return;
  const rerender = () => { const v = root.querySelector('.view'); const x = c.fresh ? c.fresh() : c; v.innerHTML = render(x, args); mount(root, x, args); };

  if (m.phase === 'exam') {
    const its = m.itemIds.map(i => c.state.idx.items.get(i)).filter(Boolean);
    const it = its[cur];
    const go = async (i) => { await flushTyping(id); cur = Math.max(0, Math.min(its.length - 1, i)); rerender(); window.scrollTo(0, 0); };
    const here = () => location.hash.startsWith('#/mock/');
    tick = setInterval(async () => {
      if (!here()) return stop();
      const now = rec(id); if (!now || now.phase !== 'exam') return stop();
      if (now.pausedAt) {
        const p = PAUSE_MS - (Date.now() - now.pausedAt);
        const el = document.getElementById('pclock'); if (el) el.textContent = clock(Math.max(0, p));
        if (p <= 0) { await A.resumeMock(id); rerender(); }
        return;
      }
      const left = remainingMs(now, now.minutes);
      const el = document.getElementById('clock');
      if (el) { el.textContent = clock(left); el.classList.toggle('low', left < 5 * 60_000); }
      if (left <= 0) { stop(); document.querySelectorAll('.scrim').forEach(s => s._close?.()); await flushTyping(id); await A.submitMock(id); toast('Time is up. The paper is handed in.'); rerender(); }
    }, 1000);
    root.querySelectorAll('[data-opt]').forEach(b => b.addEventListener('click', async () => { await A.setMockAnswer(id, it.id, { c: b.dataset.opt }); rerender(); }));
    const ta = root.querySelector('#ans');
    ta?.addEventListener('input', () => { clearTimeout(typing?.t); typing = { id, i: it.id, txt: ta.value, t: setTimeout(() => flushTyping(id), 600) }; });
    root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(Number(b.dataset.go))));
    root.querySelector('#prev')?.addEventListener('click', () => go(cur - 1));
    root.querySelector('#next')?.addEventListener('click', () => go(cur + 1));
    root.querySelector('#flag')?.addEventListener('click', async () => { await flushTyping(id); await A.toggleMockFlag(id, it.id); rerender(); });
    root.querySelector('#pause')?.addEventListener('click', () => sheet(`<h2>Pause the mock?</h2><p class="meta">You get one pause of at most 5 minutes. The clock stops while it lasts.</p><div class="row"><button class="btn primary grow" data-yes>Pause now</button><button class="btn grow" data-close>Keep going</button></div>`, (el, close) => {
      el.querySelector('[data-yes]').addEventListener('click', async () => { close(); await flushTyping(id); await A.pauseMock(id); rerender(); });
    }));
    root.querySelector('#resume')?.addEventListener('click', async () => { await A.resumeMock(id); rerender(); });
    root.querySelectorAll('#submit').forEach(b => b.addEventListener('click', async () => {
      await flushTyping(id);
      const now = rec(id);
      const open = its.map((x, i) => answered(now, x) ? null : i + 1).filter(Boolean);
      const fl = its.map((x, i) => (now.flagged || []).includes(x.id) ? i + 1 : null).filter(Boolean);
      sheet(`<h2>Hand in the paper?</h2><p class="meta">${open.length ? `Unanswered: question ${open.join(', ')}.` : 'Every question has an answer.'}${fl.length ? ` Flagged: ${fl.join(', ')}.` : ''} After handing in you mark your open answers against the rubric.</p>
        <div class="row"><button class="btn primary grow" data-yes>Hand in</button><button class="btn grow" data-close>Back to the paper</button></div>`, (el, close) => {
        el.querySelector('[data-yes]').addEventListener('click', async () => { close(); stop(); await A.submitMock(id); rerender(); window.scrollTo(0, 0); });
      });
    }));
    root.querySelector('#leave')?.addEventListener('click', () => sheet(`<h2>Leave the mock?</h2><p class="meta">Leaving voids it: nothing is scored and the questions go back unused. The clock keeps running if you only switch screens.</p>
      <div class="row"><button class="btn grow" data-void>Leave and void it</button><button class="btn primary grow" data-close>Stay</button></div>`, (el, close) => {
      el.querySelector('[data-void]').addEventListener('click', async () => { close(); stop(); await A.voidMock(id); c.go(`course/${encodeURIComponent(m.course)}`); });
    }));
    keyHandler = (ev) => {
      if (!here()) return stop();
      if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || document.querySelector('.scrim')) return;
      if (ev.target.closest?.('input,textarea,select')) return;
      const k = ev.key.toLowerCase();
      if (it.kind === 'mcq' && 'abcd'.includes(k) && k.length === 1) { const b = root.querySelectorAll('[data-opt]')['abcd'.indexOf(k)]; if (b) { ev.preventDefault(); b.click(); } }
      else if (ev.key === 'ArrowRight') go(cur + 1);
      else if (ev.key === 'ArrowLeft') go(cur - 1);
    };
    document.addEventListener('keydown', keyHandler);
    return;
  }

  if (m.phase === 'marking') {
    const left = unmarked(c.state.idx.items, m.itemIds, m.answers);
    root.querySelector('#finish')?.addEventListener('click', async () => { await A.finishMock(c, id); rerender(); });
    if (!left.length) { A.finishMock(c, id).then(rerender); return; }
    const itemId = left[0];
    root.querySelectorAll('[data-tick]').forEach(b => b.addEventListener('change', async () => {
      const t = new Set(ans(rec(id), itemId).pts || []);
      b.checked ? t.add(b.dataset.tick) : t.delete(b.dataset.tick);
      await A.setMockAnswer(id, itemId, { pts: [...t] });
      const it = c.state.idx.items.get(itemId);
      const tot = rubricTotal(it.rubric, [...t]);
      root.querySelector('.rubric b.hl').textContent = `${tot.got} of ${tot.max}`;
      root.querySelector('#mark').textContent = `Save, ${tot.got} of ${tot.max}`;
    }));
    root.querySelector('#mark')?.addEventListener('click', async (ev) => {
      ev.currentTarget.disabled = true;
      await A.setMockAnswer(id, itemId, { marked: true });
      if (unmarked(c.state.idx.items, m.itemIds, rec(id).answers).length === 0) await A.finishMock(c, id);
      rerender(); window.scrollTo(0, 0);
    });
    return;
  }

  root.querySelector('#md')?.addEventListener('click', () => {
    const course = c.state.courseByCode.get(m.course);
    download(`mock-${m.start.slice(0, 10)}.md`, mockMarkdown(c.state.idx.items, course || { title: m.course }, m), 'text/markdown');
  });
}

async function flushTyping(id) {
  if (!typing || typing.id !== id) return;
  const t = typing; typing = null; clearTimeout(t.t);
  await A.setMockAnswer(id, t.i, { txt: t.txt });
}

/** Start sheet for a slot, from the course screen or Today. */
export function startSheet(c, code, slot) {
  const x = c.state.courseByCode.get(code);
  const prof = x.pack.course.examProfile || { minutes: 90, parts: [] };
  const n = prof.parts.reduce((a, p) => a + p.count, 0);
  const pts = prof.parts.reduce((a, p) => a + p.count * p.points, 0);
  sheet(`<h2>${esc(slot.title)}: ${esc(x.title)}</h2>
    <p class="meta">${slot.source === 'official' ? 'The official practice paper, held back until now. A dress rehearsal in the real wording.' : 'Assembled from questions you have never seen in a block, weighted by unit.'}</p>
    <ul class="list small"><li>${n} questions, ${pts} points, ${prof.minutes} minutes</li><li>No feedback until you hand in. Then you mark your open answers against the rubric.</li><li>One pause of up to 5 minutes. Leaving voids the mock.</li><li>Best on the PC, typed, like the online exam.</li></ul>
    <div class="row" style="margin-top:12px"><button class="btn primary grow" data-go>Start, the clock runs</button><button class="btn grow" data-close>Not now</button></div>`, (el, close) => {
    el.querySelector('[data-go]').addEventListener('click', async () => {
      const id = await A.startMock(c, code, slot);
      close();
      if (id) c.go(`mock/${encodeURIComponent(id)}`); else toast('Not enough questions in this pack for a mock yet.', 'err');
    });
  });
}
