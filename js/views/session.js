// Session runner: one item at a time, full screen. The queue lives in the session record, the
// position is derived from the answers, so a block continues on another device after sync.

import { icon, esc, rich, bar, sheet, toast, fmtMin } from '../ui.js';
import { gradeMcq, gradeShare, gradeGen, rubricTotal, keywordHits, highlightSegments, sqlDiff } from '../core/grade.js';
import { generator, genSeed } from '../core/gen/index.js';
import { hashStr, shuffle, fmtDate, addDays } from '../core/util.js';
import { answerMarks, sessionMarks, computeGame, levelOf } from '../core/game.js';
import { plannedMinutes } from '../core/plan.js';
import { ACTIVE_CAP_MS } from '../core/defaults.js';
import * as A from '../actions.js';
import { marginWord } from './today.js';

let ui = null;        // per-item view state: { key, shownAt, revealed, choice, guessed, checked, ticks, text, hint, inputs }
let keyHandler = null;
let timer = null;
let saving = false;    // blocks double taps and key repeat from saving one item twice

/** Shortcuts never fire while typing, inside a sheet, with a modifier, or on key repeat. */
/** Short haptic ticks on Android (no-op elsewhere). Off with More > Feel. */
export function buzz(pattern) {
  try { if (navigator.vibrate && localStorage.getItem('margin.haptics') !== 'off') navigator.vibrate(pattern); } catch { /* not supported */ }
}

/** Correct answers in a row in this block; a miss quietly resets it. */
function inARow(sess) {
  let n = 0;
  for (const a of sess.answers || []) { if (a.k === 'note' || !a.g) continue; n = a.g >= 2 ? n + 1 : 0; }
  return n;
}

function listen(h) {
  keyHandler = (ev) => {
    if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.target?.closest?.('input,textarea,select,.scrim')) return;
    h(ev);
  };
  document.addEventListener('keydown', keyHandler);
}

/** Next entry to show: due relearn first, then the queue, then leftover relearns. */
export function nextEntry(sess) {
  const queue = sess.planned?.queue || [];
  let pos = 0;
  const pending = [], relearned = {};
  for (const a of sess.answers || []) {
    if (a.mode === 'relearn') {
      relearned[a.i] = (relearned[a.i] || 0) + 1;
      const k = pending.findIndex(p => p.ref === a.i); if (k >= 0) pending.splice(k, 1);
      if (a.g === 1 && relearned[a.i] < 2) pending.push({ ref: a.i, at: pos + 8 + (hashStr(a.i) % 5) });
    } else {
      pos++;
      if (a.g === 1 && a.k !== 'note') pending.push({ ref: a.i, at: pos + 8 + (hashStr(a.i) % 5) });
    }
  }
  const dueNow = pending.filter(p => p.at <= pos).sort((a, b) => a.at - b.at)[0];
  if (dueNow) return { ref: dueNow.ref, mode: 'relearn', seg: 'relearn', pos, total: queue.length };
  if (pos < queue.length) return { ...queue[pos], pos, total: queue.length };
  if (pending.length) return { ref: pending[0].ref, mode: 'relearn', seg: 'relearn', pos, total: queue.length };
  return null;
}

function sessionMinutes(sess) {
  return (sess.answers || []).reduce((a, x) => a + Math.min(x.ms || 0, ACTIVE_CAP_MS[x.k] || 120000), 0) / 60000;
}

const SEG = { parallel: 'Parallel track', reviews: 'Reviews', new: 'New material', drill: 'Exam drill', relearn: 'Again', minimum: 'Minimum day', extra: 'Extra practice' };

function header(c, sess, e) {
  const mins = sessionMinutes(sess);
  const total = sess.planned?.minutes || 0;
  const p = e ? Math.max(0.04, e.pos / Math.max(1, e.total)) : 1;
  const run = inARow(sess);
  return `<div class="sess-top">
    <button class="iconbtn" id="close" aria-label="Stop here">${icon('x')}</button>
    <div class="grow">${bar(p)}<div class="row between tiny dim" style="margin-top:6px"><span>${e ? esc(SEG[e.seg] || '') : 'Finished'}${e ? `, ${Math.max(0, e.total - e.pos)} left` : ''}</span><span>${run >= 3 ? `<span class="combo">${icon('check')} ${run} in a row</span> . ` : ''}${Math.round(mins)} of ${Math.round(total)} min</span></div></div>
    ${e && c.state.idx.items.get(e.ref) ? `<button class="iconbtn" id="report" aria-label="Report this item">${icon('flag')}</button>` : ''}
  </div>`;
}

function ctxLine(c, it, extra = '') {
  const course = c.state.courseByCode.get(it.course);
  const u = course?.unitIndex.get(it.unit);
  return `<div class="ctx">${esc(course?.title || '')}${u ? `, unit ${u.n}: ${esc(u.title)}` : ''}${extra ? `. ${extra}` : ''}</div>`;
}

const gradeButtons = () => `<div class="grades">
  <button class="btn" data-g="1">Missed<small>1</small></button>
  <button class="btn" data-g="2">Partly<small>2</small></button>
  <button class="btn primary" data-g="3">Got it<small>3</small></button></div>`;

function renderNote(c, e) {
  const n = c.state.idx.notes.get(e.ref);
  const course = c.state.courseByCode.get(n.course);
  const u = course?.unitIndex.get(n.unit);
  return `<div class="item"><h2>${esc(n.title || 'Notes')}</h2><div class="ctx" style="margin:4px 0 12px">${esc(course?.title || '')}${u ? `, unit ${u.n}: ${esc(u.title)}` : ''}</div>
    <div class="content">${rich(n.md)}</div>
    <div class="foot"><button class="btn primary block" id="note-ok">Got it, test me</button></div></div>`;
}

function renderCard(c, e, it) {
  const pts = Array.isArray(it.points) ? it.points : null;
  return `<div class="item"><div class="content">${rich(it.front)}</div>${ctxLine(c, it, e.mode === 'relearn' ? 'Again, from a few minutes ago' : '')}
    ${ui.revealed ? `<div class="answer-box content">${rich(it.back)}${it.mnemonic ? `<p class="small dim">Memory hook: ${esc(it.mnemonic)}</p>` : ''}</div>
      ${pts ? `<div class="rubric" style="margin-top:8px"><div class="small meta">Tick what you recalled:</div>${pts.map((p, i) => `<label class="check"><input type="checkbox" data-tick="${i}" ${ui.ticks.has(String(i)) ? 'checked' : ''}><span class="serif">${esc(p)}</span></label>`).join('')}</div>` : ''}` : ''}
    <div class="foot">${!ui.revealed ? `<button class="btn primary block" id="reveal">Show answer</button>`
      : pts ? `<button class="btn primary block" id="save-list">Save, ${ui.ticks.size} of ${pts.length}</button>` : gradeButtons()}</div></div>`;
}

function verdict(good, marks, text) {
  return `<div class="verdict ${good ? 'good' : 'miss'}">${icon(good ? 'check' : 'info')}<span class="grow">${esc(text)}</span>${marks ? `<span class="chip hl">+${marks}</span>` : ''}</div>`;
}

function mcqOrder(it, sessId) { return shuffle(it.options, hashStr(it.id + '|' + sessId)); }

function renderMcq(c, e, it, sessId, extra = false) {
  const opts = mcqOrder(it, sessId);
  const correct = it.options.find(o => o.correct)?.id;
  return `<div class="item"><div class="content">${rich(it.stem)}</div>${ctxLine(c, it, e.pretest ? 'Pretest: a guess is fine, it primes the unit' : e.mode === 'relearn' ? 'Again, from a few minutes ago' : '')}
    <div class="opts">${opts.map((o, i) => {
      const cls = ui.checked ? (o.id === correct ? 'right' : o.id === ui.choice ? 'wrong' : '') : (o.id === ui.choice ? 'sel' : '');
      const mark = ui.checked && o.id === correct ? `<span class="mark ok">${icon('check')} right</span>` : ui.checked && o.id === ui.choice ? `<span class="mark bad">${icon('x')} your pick</span>` : '';
      return `<button class="opt ${cls}" data-opt="${esc(o.id)}" ${ui.checked ? 'disabled' : ''}><span class="k">${'ABCD'[i]}</span><span class="grow">${rich(o.text).replace(/^<p>|<\/p>$/g, '')}${ui.checked && o.id === ui.choice && o.id !== correct && o.why ? `<span class="why">${esc(o.why)}</span>` : ''}${mark ? `<span class="why">${mark}</span>` : ''}</span></button>`;
    }).join('')}</div>
    ${ui.checked ? verdict(ui.choice === correct, answerMarks({ k: 'mcq', g: gradeMcq(it, ui.choice, ui.guessed), mode: e.mode }, it, extra), ui.choice === correct ? (ui.conf === 'unsure' ? 'Right, and now you know why.' : 'Right.') : (ui.conf === 'sure' ? 'A confident miss. These stick best once corrected.' : 'Not this time. Here is the key point.')) + `<div class="answer-box small">${rich(it.explain)}</div>`
      : `<div class="conf" role="group" aria-label="How sure are you"><button data-conf="sure" class="${ui.conf === 'sure' ? 'on' : ''}">Sure</button><button data-conf="unsure" class="${ui.conf === 'unsure' ? 'on' : ''}">Unsure</button></div>`}
    <div class="foot">${ui.checked ? `<button class="btn primary block" id="next">Next</button>` : `<button class="btn primary block" id="check" ${ui.choice ? '' : 'disabled'}>Check</button>`}</div></div>`;
}

function renderOpen(c, e, it) {
  const wide = matchMedia('(min-width: 900px)').matches;
  const code = it.answerFormat === 'sql' || it.answerFormat === 'math';
  if (!ui.revealed) {
    return `<div class="item"><div class="content">${rich(it.stem)}</div>${ctxLine(c, it, `${it.points} points, about ${it.points} min`)}
      <div class="row between" style="margin-top:12px"><span class="small meta">${wide ? 'Type your answer in point chunks.' : 'Type, or answer in your head or aloud, then reveal.'}</span><span class="timer" id="timer">0:00</span></div>
      <textarea class="answer ${code ? 'code' : ''}" id="ans" placeholder="Your answer" spellcheck="${code ? 'false' : 'true'}">${esc(ui.text)}</textarea>
      <div class="foot"><button class="btn primary block" id="reveal" ${wide && !ui.text.trim() ? 'disabled' : ''}>Reveal model answer</button></div></div>`;
  }
  const hits = keywordHits(it.rubric, ui.text);
  const kws = it.rubric.flatMap(r => r.keywords || []);
  const typed = ui.text.trim() ? highlightSegments(ui.text, kws).map(s => s.hit ? `<span class="kw">${esc(s.text)}</span>` : esc(s.text)).join('') : '';
  const tot = rubricTotal(it.rubric, [...ui.ticks]);
  const diff = it.answerFormat === 'sql' && ui.text.trim() ? sqlDiff(ui.text, it.model) : null;
  return `<div class="item"><div class="content">${rich(it.stem)}</div>${ctxLine(c, it, `${it.points} points`)}
    ${typed ? `<div class="small meta" style="margin-top:12px">Your answer, keywords underlined:</div><div class="typed">${typed}</div>` : ''}
    ${diff ? `<div class="small" style="margin-top:8px">${diff.same ? '<span class="ok">Same tokens as the model query.</span>' : `Missing: <code>${esc(diff.missing.join(' ')) || 'none'}</code>. Extra: <code>${esc(diff.extra.join(' ')) || 'none'}</code>.`}</div>` : ''}
    <div class="answer-box"><div class="small meta">Model answer</div><div class="model ${it.answerFormat === 'sql' ? 'mono' : ''}">${rich(it.model)}</div></div>
    <div class="rubric" style="margin-top:12px"><div class="row between small meta"><span>Mark yourself honestly</span><b class="hl">${tot.got} of ${tot.max}</b></div>
      ${it.rubric.map(r => `<label class="check"><input type="checkbox" data-tick="${esc(r.id)}" ${ui.ticks.has(r.id) ? 'checked' : ''}><span class="grow">${esc(r.text)}${hits.has(r.id) ? ' <span class="chip">keyword found</span>' : ''}</span><span class="pts">${r.pts}</span></label>`).join('')}</div>
    <div class="foot"><button class="btn primary block" id="save-open">Save, ${tot.got} of ${tot.max}</button></div></div>`;
}

function genInstance(c, it, sess) {
  const prior = (sess.answers || []).filter(a => a.i === it.id).length;
  const seed = genSeed(it.id, c.today, prior);
  return { inst: generator(it.generator).make(it.params, seed), seed };
}

function renderGen(c, e, it, sess) {
  const g = generator(it.generator);
  if (!g) return `<div class="item"><p class="bad">Unknown exercise type.</p><div class="foot"><button class="btn block" id="skip">Skip</button></div></div>`;
  const { inst } = genInstance(c, it, sess);
  const st = c.state.items.get(it.id);
  return `<div class="item"><div class="content">${rich(inst.prompt)}</div>${ctxLine(c, it, 'Work on paper, then enter the result')}
    <div class="stack" style="margin-top:12px">${inst.inputs.map(f => `<label class="field">${esc(f.label)}<input data-in="${esc(f.id)}" ${f.kind === 'int' ? 'inputmode="numeric"' : ''} autocomplete="off" value="${esc(ui.inputs[f.id] || '')}" ${ui.checked ? 'disabled' : ''}></label>`).join('')}</div>
    ${ui.hint && !ui.checked ? `<div class="answer-box small">${inst.hint ? `Hint: ${esc(inst.hint)}` : `First step: <code>${esc(inst.steps[0])}</code>`}</div>` : ''}
    ${ui.checked ? `<div class="answer-box"><div class="mark ${ui.correct ? 'ok' : 'bad'}">${icon(ui.correct ? 'check' : 'x')} ${ui.correct ? 'Correct' : `Not quite. Answer: ${esc(Object.values(inst.answer).join(', '))}`}</div>
      <div class="small meta" style="margin-top:8px">Tick the steps you wrote down:</div>
      <ul class="steps">${inst.steps.map((s, i) => `<li><label class="check" style="padding:0"><input type="checkbox" data-step="${i}" ${ui.ticks.has(String(i)) ? 'checked' : ''}><span>${esc(s)}</span><span class="pts">${inst.stepPoints?.[i] ?? ''}</span></label></li>`).join('')}</ul></div>` : ''}
    <div class="foot">${ui.checked ? `<button class="btn primary block" id="next">Next</button>` : `<div class="row"><button class="btn ghost" id="hint" ${ui.hint ? 'disabled' : ''}>Hint</button><button class="btn primary grow" id="check">Check</button></div>`}
      ${st?.stage != null ? `<div class="tiny dim" style="margin-top:6px">Stage ${st.stage} of 2</div>` : ''}</div></div>`;
}

function nextBlockLine(c) {
  for (let i = 1; i <= 7; i++) {
    const d = addDays(c.today, i);
    if (plannedMinutes(c.s, d, c.pauses) > 0) return `Next block: ${fmtDate(d, { weekday: 'long', day: 'numeric', month: 'short' })}, ${esc(c.s.blockStart || '')}.`;
  }
  return '';
}

function renderEnd(c, sess) {
  const graded = (sess.answers || []).filter(a => a.k !== 'note' && a.mode !== 'relearn' && a.g);
  const right = graded.filter(a => a.g >= 2).length;
  const mins = Math.round(sessionMinutes(sess));
  const marks = sessionMarks(c.state, sess);
  const before = sess.planned?.marginAtStart;
  const delta = before != null ? Math.round(c.plan.margin) - Math.round(before) : 0;
  const game = computeGame(c.state, c.pauses);
  const lv = game.level;
  const item = (id) => c.state.idx.items.get(id);
  const stem = (it) => esc(String(it?.stem || it?.front || '').replace(/[*_`#]/g, '').slice(0, 110));
  const sureMiss = graded.filter(a => a.conf === 'sure' && a.g === 1).map(a => item(a.i)).filter(Boolean);
  const lucky = graded.filter(a => a.guessed && a.g >= 2).map(a => item(a.i)).filter(Boolean);
  const units = [...new Set(graded.map(a => { const it = item(a.i); return it ? `${it.course}|${it.unit}` : null; }).filter(Boolean))].slice(0, 3)
    .map(k => { const [code, uid] = k.split('|'); const co = c.state.courseByCode.get(code); return { co, u: co?.unitStats.find(x => x.id === uid) }; }).filter(x => x.u);
  const left = Math.round((c.plan.today.planned || 0) - (c.plan.today.minutes || 0));
  const headline = graded.length ? `${graded.length} answers, ${right} recalled.` : 'Reading done.';
  return `<div class="item endscreen${ui && ui.endShown ? '' : ' enter'}">
    <div class="badge">${icon('check')}</div>
    <h1>Block done</h1>
    <p class="sub">${headline}${before != null ? ` Margin ${marginWord(c.plan.margin)}${delta > 0 ? `, up ${delta}` : ''}.` : ''}</p>
    <div class="tiles"><div class="tile"><b>${mins}</b><span>minutes</span></div><div class="tile"><b>${graded.length ? Math.round(100 * right / graded.length) : 0}%</b><span>recalled</span></div><div class="tile hl"><b>+${marks}</b><span>marks</span></div></div>
    <div class="card" style="text-align:left"><div class="row between"><span class="lvl" style="border:0;padding:0;background:none"><b>${lv.level}</b>${esc(lv.title)}</span><span class="small meta">${game.marks - lv.floor} of ${lv.next - lv.floor} to level ${lv.level + 1}</span></div><div style="margin-top:10px">${bar(lv.progress)}</div></div>
    ${units.length ? `<div class="card" style="text-align:left"><h3>Units you moved</h3>${units.map(({ co, u }) => `<div style="margin-top:12px"><div class="row between small"><span>Unit ${u.n}: ${esc(u.title)}</span><span class="meta">${Math.round(u.mastery * 100)}%</span></div><div style="margin-top:6px">${bar(u.mastery, u.mastery >= 0.9 ? 'ok' : '')}</div></div>`).join('')}</div>` : ''}
    ${sureMiss.length || lucky.length ? `<div class="card surprise"><h3>Worth a second look</h3><ul class="list" style="margin-top:6px">
      ${sureMiss.map(it => `<li><span class="chip bad">sure, but missed</span><div class="serif" style="margin-top:6px">${stem(it)}</div></li>`).join('')}
      ${lucky.map(it => `<li><span class="chip">unsure, but right</span><div class="serif" style="margin-top:6px">${stem(it)}</div></li>`).join('')}
    </ul><p class="tiny dim">These come back sooner. Confident misses are the ones that stick best once corrected.</p></div>` : ''}
    <p class="small meta">${nextBlockLine(c)}</p>
    <div class="foot">${left > 3 ? `<button class="btn primary block big" id="more-block">${icon('play')} Keep going, ${left} min left today</button><button class="btn ghost block" id="done" style="margin-top:8px">Done for now</button>`
      : `<button class="btn primary block big" id="done">Done for today</button><button class="btn ghost block" id="more-block" style="margin-top:8px">Another 10 minutes</button>`}</div></div>`;
}

function itemKey(sess, e) { return `${sess.id || ''}|${e?.ref || 'end'}|${(sess.answers || []).length}`; }

export function render(c, args) {
  const id = args[0];
  const rec = A.sessionRec(id);
  if (!rec) return `<div class="card"><h2>Session not found</h2><a class="btn" href="#/today">Back to Today</a></div>`;
  const sess = { id, ...rec.data };
  const e = nextEntry(sess);
  const key = itemKey(sess, e);
  const fresh = !ui || ui.key !== key;
  if (fresh) ui = { key, shownAt: Date.now(), revealed: false, choice: null, guessed: false, checked: false, ticks: new Set(), text: '', hint: false, inputs: {}, correct: null };
  let body;
  if (!e) body = renderEnd(c, sess);
  else if (e.mode === 'note') body = c.state.idx.notes.get(e.ref) ? renderNote(c, e) : `<div class="item"><p class="meta">This note is no longer in the pack.</p><div class="foot"><button class="btn block" id="skip">Skip</button></div></div>`;
  else {
    const it = c.state.idx.items.get(e.ref);
    if (!it) body = `<div class="item"><p class="meta">This item is no longer in the pack.</p><div class="foot"><button class="btn block" id="skip">Skip</button></div></div>`;
    else body = it.kind === 'card' ? renderCard(c, e, it) : it.kind === 'mcq' ? renderMcq(c, e, it, id, sess.kind === 'extra') : it.kind === 'open' ? renderOpen(c, e, it) : renderGen(c, e, it, sess);
  }
  if (e && !ui.entered) {
    const k = e.seg === 'drill' ? ['', 'Exam drill, timed'] : e.pretest ? ['', 'Warm-up guess'] : e.mode === 'relearn' ? ['again', 'Again'] : e.mode === 'note' ? ['', 'Read'] : e.mode === 'review' || e.mode === 'extra' ? ['review', 'Review'] : ['', 'New'];
    body = body.replace('<div class="item">', `<div class="item enter"><div class="kind ${k[0]}"><i></i>${k[1]}</div>`);
  } else if (e) {
    const k = e.seg === 'drill' ? ['', 'Exam drill, timed'] : e.pretest ? ['', 'Warm-up guess'] : e.mode === 'relearn' ? ['again', 'Again'] : e.mode === 'note' ? ['', 'Read'] : e.mode === 'review' || e.mode === 'extra' ? ['review', 'Review'] : ['', 'New'];
    body = body.replace('<div class="item">', `<div class="item"><div class="kind ${k[0]}"><i></i>${k[1]}</div>`);
  }
  return `${header(c, sess, e)}${body}<p class="kbd-hint tiny dim" style="margin-top:12px">Keys: Space reveals, 1 2 3 grade, A to D pick, Enter confirms.</p>`;
}

export function mount(root, c, args) {
  const id = args[0];
  const rec = A.sessionRec(id);
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = null;
  clearInterval(timer);
  if (!rec) return;
  const sess = { id, ...rec.data };
  const e = nextEntry(sess);
  const it = e ? c.state.idx.items.get(e.ref) : null;
  if (ui) ui.entered = true;
  const rerender = () => c.refresh();
  const elapsed = () => Date.now() - ui.shownAt;
  const save = async (answer) => {
    if (saving) return;
    saving = true;
    try { await A.saveAnswer(id, { t: Date.now(), ms: elapsed(), mode: e.mode === 'note' ? 'note' : e.mode, ...answer }); }
    finally { saving = false; }
    rerender();
  };

  root.querySelector('#close')?.addEventListener('click', () => {
    if (!e) { A.finishSession(id, true).then(() => c.go('today')); return; }
    const mins = Math.round(sessionMinutes(sess));
    sheet(`<h2>Stop here?</h2><p class="meta">${mins} of ${Math.round(sess.planned?.minutes || 0)} minutes done. You can continue later today.</p>
      <div class="row"><button class="btn primary grow" data-stop>Stop</button><button class="btn grow" data-close>Keep going</button></div>`, (el, close) => {
      el.querySelector('[data-stop]').addEventListener('click', () => { close(); c.go('today'); });
    });
  });
  root.querySelector('#report')?.addEventListener('click', () => {
    sheet(`<h2>Report this item</h2><p class="meta small">Goes into the list for the next pack update.</p>
      <div class="stack"><label class="field">What is wrong<select name="kind"><option value="wrong">The keyed answer is wrong</option><option value="unclear">Unclear question</option><option value="duplicate">Duplicate of another item</option></select></label>
      <label class="field">Note (optional)<input name="note" maxlength="300"></label>
      <button class="btn primary block" data-send>Save report</button></div>`, (el, close) => {
      el.querySelector('[data-send]').addEventListener('click', async () => {
        const course = c.state.courseByCode.get(it.course);
        await A.flagItem(it.id, el.querySelector('[name=kind]').value, el.querySelector('[name=note]').value, course?.pack.packVersion);
        close(); toast('Reported. Thanks, it goes into the next pack update.');
      });
    });
  });
  root.querySelector('#skip')?.addEventListener('click', () => save({ i: e.ref, k: 'skip', mode: e.mode === 'relearn' ? 'relearn' : 'skip', g: null, ms: 0 }));
  root.querySelector('#done')?.addEventListener('click', async () => { await A.finishSession(id, true); c.go('today'); });
  root.querySelector('#more-block')?.addEventListener('click', async (ev) => {
    if (saving) return;
    saving = true; ev.currentTarget.disabled = true;
    try {
    await A.finishSession(id, true);
    const fresh = c.fresh ? c.fresh() : c;
    const left = Math.round((fresh.plan.today.planned || 0) - (fresh.plan.today.minutes || 0));
    const nid = await A.startSession(fresh, left > 3 ? 'block' : 'extra', { minutes: left > 3 ? left : 10 });
    c.go(nid ? `session/${encodeURIComponent(nid)}` : 'today');
    } finally { saving = false; }
  });
  if (!e && ui && !ui.endBuzz) { ui.endBuzz = true; buzz([10, 80, 10, 80, 18]); }
  if (!e && ui) ui.endShown = true;

  if (!e) return;
  if (e.mode === 'note') {
    const ok = () => save({ i: e.ref, k: 'note', g: null });
    root.querySelector('#note-ok')?.addEventListener('click', ok);
    listen((ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ok(); } });
    return;
  }
  if (!it) return;
  const base = { i: it.id, rev: it.rev, k: it.kind };

  if (it.kind === 'card') {
    const reveal = () => { ui.revealed = true; rerender(); };
    root.querySelector('#reveal')?.addEventListener('click', reveal);
    root.querySelectorAll('[data-tick]').forEach(cb => cb.addEventListener('change', () => { cb.checked ? ui.ticks.add(cb.dataset.tick) : ui.ticks.delete(cb.dataset.tick); rerender(); }));
    root.querySelector('#save-list')?.addEventListener('click', () => save({ ...base, g: gradeShare(ui.ticks.size / it.points.length), pts: [...ui.ticks] }));
    root.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => { buzz(Number(b.dataset.g) >= 2 ? [10] : [8, 50, 8]); save({ ...base, g: Number(b.dataset.g) }); }));
    listen((ev) => {
      if (!ui.revealed && (ev.key === ' ' || ev.key === 'Enter')) { ev.preventDefault(); reveal(); }
      else if (ui.revealed && !it.points && ['1', '2', '3'].includes(ev.key)) save({ ...base, g: Number(ev.key) });
      else if (ui.revealed && it.points && ev.key === 'Enter') root.querySelector('#save-list')?.click();
    });
  } else if (it.kind === 'mcq') {
    const opts = mcqOrder(it, id);
    const pick = (oid) => { if (ui.checked) return; ui.choice = oid; rerender(); };
    const check = () => { if (!ui.choice || ui.checked) return; ui.checked = true; ui.ms = elapsed(); buzz(ui.choice === it.options.find(o => o.correct)?.id ? [12] : [8, 60, 8]); rerender(); };
    const next = () => save({ ...base, g: gradeMcq(it, ui.choice, ui.guessed), c: ui.choice, guessed: ui.guessed, conf: ui.conf || null, ms: ui.ms });
    root.querySelectorAll('[data-opt]').forEach(b => b.addEventListener('click', () => pick(b.dataset.opt)));
    root.querySelectorAll('[data-conf]').forEach(b => b.addEventListener('click', () => { ui.conf = ui.conf === b.dataset.conf ? null : b.dataset.conf; ui.guessed = ui.conf === 'unsure'; rerender(); }));
    root.querySelector('#check')?.addEventListener('click', check);
    root.querySelector('#next')?.addEventListener('click', next);
    listen((ev) => {
      const k = ev.key.toLowerCase();
      if ('abcd'.includes(k) && k.length === 1 && !ui.checked) pick(opts['abcd'.indexOf(k)]?.id);
      else if (ev.key === 'Enter') { ev.preventDefault(); ui.checked ? next() : check(); }
    });
  } else if (it.kind === 'open') {
    const ta = root.querySelector('#ans');
    if (ta) {
      ta.addEventListener('input', () => { ui.text = ta.value; const r = root.querySelector('#reveal'); if (r && matchMedia('(min-width: 900px)').matches) r.disabled = !ta.value.trim(); });
      const t0 = ui.shownAt;
      const tick = () => { const s = Math.floor((Date.now() - t0) / 1000); const el = root.querySelector('#timer'); if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
      tick(); timer = setInterval(tick, 1000);
    }
    root.querySelector('#reveal')?.addEventListener('click', () => { ui.revealed = true; ui.ms = elapsed(); rerender(); });
    root.querySelectorAll('[data-tick]').forEach(cb => cb.addEventListener('change', () => { cb.checked ? ui.ticks.add(cb.dataset.tick) : ui.ticks.delete(cb.dataset.tick); rerender(); }));
    root.querySelector('#save-open')?.addEventListener('click', () => {
      const tot = rubricTotal(it.rubric, [...ui.ticks]);
      save({ ...base, g: gradeShare(tot.share), pts: [...ui.ticks], score: tot.share, txt: ui.text.slice(0, 5000), ms: ui.ms });
    });
  } else if (it.kind === 'gen') {
    if (!generator(it.generator)) return;
    const { inst, seed } = genInstance(c, it, sess);
    root.querySelectorAll('[data-in]').forEach(inp => inp.addEventListener('input', () => { ui.inputs[inp.dataset.in] = inp.value; }));
    root.querySelector('#hint')?.addEventListener('click', () => { ui.hint = true; rerender(); });
    const check = () => { if (ui.checked) return; ui.correct = inst.check(ui.inputs); ui.checked = true; ui.ms = elapsed(); rerender(); };
    root.querySelector('#check')?.addEventListener('click', check);
    root.querySelectorAll('[data-step]').forEach(cb => cb.addEventListener('change', () => { cb.checked ? ui.ticks.add(cb.dataset.step) : ui.ticks.delete(cb.dataset.step); }));
    root.querySelector('#next')?.addEventListener('click', () => save({ ...base, g: gradeGen(ui.correct, ui.hint), seed, pts: [...ui.ticks], ms: ui.ms }));
    listen((ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ui.checked ? root.querySelector('#next')?.click() : check(); } });
  }
  root.querySelector('#ans')?.focus({ preventScroll: true });
}

// Leaving the session route drops the shortcuts.
addEventListener('hashchange', () => { if (!location.hash.startsWith('#/session')) { if (keyHandler) document.removeEventListener('keydown', keyHandler); keyHandler = null; clearInterval(timer); } });

export { fmtDate, fmtMin };
