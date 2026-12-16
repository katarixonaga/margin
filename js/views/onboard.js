// Onboarding: packs, deadline and order, rhythm, commitments, plan. Ends inside a running session.

import { icon, esc, toast, download } from '../ui.js';
import { importFiles, resultsHtml, wireImport } from '../importflow.js';
import { importPack, setCourse, startSession } from '../actions.js';
import { proposeOrder, proposeDates, courseRemaining, capacityBetween, weekPlanned, avgStudyDay } from '../core/plan.js';
import { buildIcs } from '../core/ics.js';
import { addDays, fmtDate, nextMonday } from '../core/util.js';
import * as db from '../core/db.js';
import { syncCard, wireSync } from './more.js';

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
let ob = null;
let lastImport = '';

function init(c) {
  const s = c.s;
  ob = {
    step: c.state.courses.length ? 2 : 1,
    deadline: s.deadline || (c.today < '2027-06-30' ? '2027-06-30' : addDays(c.today, 180)),
    weekMinutes: s.weekMinutes.slice(), blockStart: s.blockStart, hardMode: s.hardMode !== false, ifThen: s.ifThen || '',
    order: null, dates: {},
  };
}

function courseList(c) {
  const list = c.state.courses.map(x => ({ code: x.code, title: x.title, risk: x.risk, parallel: x.parallel, estHours: x.pack.course.estHours || 0, minutes: courseRemaining(c.state, x, ob.deadline) }));
  if (!ob.order || ob.order.length !== list.length || list.some(x => !ob.order.includes(x.code))) ob.order = proposeOrder(list);
  return ob.order.map(code => list.find(x => x.code === code));
}

function proposed(c, list) {
  const s = { ...c.s, weekMinutes: ob.weekMinutes, deadline: ob.deadline, startDate: c.s.startDate || c.today };
  return proposeDates(list, s, c.today, c.pauses);
}

function numbers(c) {
  const s = { ...c.s, weekMinutes: ob.weekMinutes, deadline: ob.deadline, startDate: c.today };
  const cap = capacityBetween(s, c.today, ob.deadline, c.pauses);
  const need = courseList(c).reduce((a, x) => a + x.minutes, 0);
  const pause = (c.s.pauseWeeksAllowed || 0) * weekPlanned(s);
  const avg = avgStudyDay(s) || 1;
  return { wk: weekPlanned(s) / 60, cap: cap / 60, need: need / 60, margin: (cap - need - pause) / avg };
}

const dots = () => `<div class="steps-dots">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= ob.step ? 'on' : ''}"></i>`).join('')}</div>`;

export function render(c) {
  if (!ob) init(c);
  const nav = (back = true, next = 'Next', dis = false) => `<div class="row" style="margin-top:16px">${back ? `<button class="btn" data-back>${icon('back')} Back</button>` : ''}<button class="btn primary grow" data-next ${dis ? 'disabled' : ''}>${next}</button></div>`;
  if (ob.step === 1) {
    const n = c.state.courses.length;
    if (c.s.onboarded && n) return `<h1>Your plan came over from sync</h1><p class="meta">${n} course(s) and your rhythm are on this device now.</p>
      ${syncCard()}<button class="btn primary block" id="to-today">Go to Today</button>`;
    return `${dots()}<h1>Import your course packs</h1><p class="meta">A pack is one private file per course. It stays on your devices and in your own sync, never on the public site.</p>
      <div class="card"><div class="drop"><p>Drop *.pack.json files here</p><label class="btn">${icon('upload')} Choose files<input type="file" accept=".json,application/json" multiple data-file hidden></label></div>
      <div id="imp">${lastImport}</div>
      ${n ? `<ul class="list small" style="margin-top:12px">${c.state.courses.map(x => `<li class="row between"><span>${esc(x.title)}</span><span class="meta">${x.units.length} units, ${x.pack.items.length} items</span></li>`).join('')}</ul>` : ''}</div>
      <button class="link" id="demo">Try the demo course instead</button>
      <h2 style="margin-top:20px">Sync phone and PC</h2><p class="meta small">Already set up on another device? Connect and sign in here, and your packs and plan come over by themselves. You can also do this later under More.</p>
      ${syncCard()}
      ${nav(false, 'Next', !n)}`;
  }
  if (ob.step === 2) {
    const list = courseList(c);
    const prop = proposed(c, list);
    return `${dots()}<h1>Deadline and order</h1>
      <div class="card"><label class="field">Everything sat by<input type="date" id="deadline" value="${esc(ob.deadline)}"></label></div>
      <div class="card"><h3>Order</h3><p class="meta small">Proposed: lowest effort first for an early win, the highest-risk course second and in parallel from day 1, the easiest last.</p>
        <ul class="list">${list.map((x, i) => {
          const pd = prop.get(x.code);
          const date = ob.dates[x.code] || c.state.courseByCode.get(x.code)?.targetDate || pd?.date || '';
          return `<li><div class="row"><span class="grow"><b>${esc(x.title)}</b><br><span class="small meta">${Math.round(x.minutes / 60)} h estimated${x.parallel ? ', parallel track' : ''}${pd && !pd.fits ? ', <span class="bad">does not fit</span>' : ''}</span></span>
            <button class="iconbtn" data-up="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>${icon('up')}</button><button class="iconbtn" data-down="${i}" aria-label="Move down" ${i < list.length - 1 ? '' : 'disabled'}>${icon('down')}</button></div>
            <label class="field" style="margin-top:8px">Target exam date<input type="date" data-date="${esc(x.code)}" value="${esc(date)}"></label></li>`;
        }).join('')}</ul></div>
      ${nav()}`;
  }
  if (ob.step === 3) {
    const n = numbers(c);
    const fits = n.margin >= 0;
    return `${dots()}<h1>Your rhythm</h1><p class="meta">Minutes per weekday. Plans always slip, so MARGIN plans with 80 % of this.</p>
      <div class="card"><div class="seg">${WD.map((d, i) => `<div class="daychip"><label for="wm${i}">${d}</label><input id="wm${i}" data-wm="${i}" inputmode="numeric" value="${esc(ob.weekMinutes[i])}"></div>`).join('')}</div>
        <label class="field" style="margin-top:12px">Block starts at<input type="time" id="blockStart" value="${esc(ob.blockStart)}"></label>
        <p class="small ${fits ? 'meta' : 'bad'}" style="margin-top:12px" id="live">${n.wk.toFixed(1)} planned hours per week. Capacity ${Math.round(n.cap)} h. Needed ${Math.round(n.need)} h. ${fits ? `Margin ${Math.round(n.margin)} days.` : `Short by ${Math.round(-n.margin)} study days: add minutes or a day.`}</p></div>
      ${nav()}`;
  }
  if (ob.step === 4) {
    return `${dots()}<h1>Commitments</h1>
      <div class="card"><label class="check"><input type="checkbox" id="hard" ${ob.hardMode ? 'checked' : ''}><span><b>Hard mode</b><br><span class="small meta">A planned day without at least 5 minutes costs 30 term marks and leaves a card on Today until a clean week clears it. A zero week costs 150. Your level never drops, a comeback quest refunds half, and a failed real exam never costs anything. Changes take effect on Mondays.</span></span></label></div>
      <div class="card"><h3>Pauses</h3><p class="small meta">2 pause weeks and 4 single days off for the whole run. The margin already holds the pause weeks back, so using one costs nothing extra.</p></div>
      <div class="card"><label class="field">When and where do you start? Finish the sentence.<input id="ifthen" value="${esc(ob.ifThen)}" placeholder="After I get home and change, I open MARGIN at my desk at 18:30"></label></div>
      <div class="card"><h3>Reminders</h3><p class="small meta">A website cannot wake your phone on its own. The reliable way is a calendar event for each block.</p>
        <div class="row wrap"><button class="btn" id="ics">${icon('calendar')} Add the blocks to my calendar</button>${'Notification' in window ? `<button class="btn ghost" id="notif">Allow notifications (best effort)</button>` : ''}</div></div>
      ${nav()}`;
  }
  const list = courseList(c);
  return `${dots()}<h1>Your plan</h1>
    <div class="ruled"><ul class="ticks">${list.map(x => { const d = ob.dates[x.code]; return `<li class="target"><b>${esc(x.title)}</b>, target ${d ? fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' }) : 'not set'}</li>`; }).join('')}
      <li><b>Deadline</b> ${fmtDate(ob.deadline, { day: 'numeric', month: 'short', year: 'numeric' })}</li></ul></div>
    <p class="meta">Margin ${Math.round(numbers(c).margin)} days. You can change all of this later in More.</p>
    <button class="btn primary block" id="go">${icon('play')} Start the first 10 minutes now</button>
    <button class="link" id="later">Go to Today instead</button>`;
}

async function savePlan(c) {
  const list = courseList(c);
  const prop = proposed(c, list);
  for (const [i, x] of list.entries()) {
    const date = ob.dates[x.code] || c.state.courseByCode.get(x.code)?.targetDate || prop.get(x.code)?.date || null;
    ob.dates[x.code] = date;
    await setCourse(x.code, { order: i, targetDate: date });
  }
}

export function mount(root, c) {
  const step = (d) => { ob.step = Math.min(5, Math.max(1, ob.step + d)); c.refresh(); window.scrollTo(0, 0); };
  root.querySelector('[data-back]')?.addEventListener('click', () => step(-1));
  root.querySelector('[data-next]')?.addEventListener('click', async () => {
    if (ob.step === 2) await savePlan(c);
    if (ob.step === 3 || ob.step === 4) await db.saveSettings({ weekMinutes: ob.weekMinutes, blockStart: ob.blockStart, deadline: ob.deadline, hardMode: ob.hardMode, ifThen: ob.ifThen });
    step(1);
  });
  if (ob.step === 1) {
    wireSync(root, c);
    root.querySelector('#to-today')?.addEventListener('click', () => { ob = null; c.go('today'); });
    wireImport(root, async (files) => { const r = await importFiles(files); lastImport = resultsHtml(r); c.refresh(); });
    root.querySelector('#demo')?.addEventListener('click', async () => {
      try { const pack = await (await fetch('demo/demo.pack.json')).json(); const r = await importPack(pack); lastImport = resultsHtml([{ name: 'Demo', ...r }]); c.refresh(); }
      catch (e) { toast(esc(e.message), 'err'); }
    });
  }
  if (ob.step === 2) {
    root.querySelector('#deadline')?.addEventListener('change', (e) => { if (e.target.value) { ob.deadline = e.target.value; c.refresh(); } });
    const move = (i, d) => { const o = ob.order; [o[i], o[i + d]] = [o[i + d], o[i]]; ob.dates = {}; c.refresh(); };
    root.querySelectorAll('[data-up]').forEach(b => b.addEventListener('click', () => move(Number(b.dataset.up), -1)));
    root.querySelectorAll('[data-down]').forEach(b => b.addEventListener('click', () => move(Number(b.dataset.down), 1)));
    root.querySelectorAll('[data-date]').forEach(inp => inp.addEventListener('change', () => { ob.dates[inp.dataset.date] = inp.value || null; }));
  }
  if (ob.step === 3) {
    const live = () => {
      const n = numbers(c); const el = root.querySelector('#live'); const fits = n.margin >= 0;
      el.className = `small ${fits ? 'meta' : 'bad'}`;
      el.textContent = `${n.wk.toFixed(1)} planned hours per week. Capacity ${Math.round(n.cap)} h. Needed ${Math.round(n.need)} h. ${fits ? `Margin ${Math.round(n.margin)} days.` : `Short by ${Math.round(-n.margin)} study days: add minutes or a day.`}`;
    };
    root.querySelectorAll('[data-wm]').forEach(inp => inp.addEventListener('input', () => { ob.weekMinutes[Number(inp.dataset.wm)] = Math.max(0, Math.min(600, Number(inp.value) || 0)); live(); }));
    root.querySelector('#blockStart')?.addEventListener('change', (e) => { ob.blockStart = e.target.value || '18:30'; });
  }
  if (ob.step === 4) {
    root.querySelector('#hard')?.addEventListener('change', (e) => { ob.hardMode = e.target.checked; });
    root.querySelector('#ifthen')?.addEventListener('input', (e) => { ob.ifThen = e.target.value.slice(0, 200); });
    root.querySelector('#ics')?.addEventListener('click', () => {
      const s = { ...c.s, weekMinutes: ob.weekMinutes, blockStart: ob.blockStart, deadline: ob.deadline };
      download('study-blocks.ics', buildIcs(s, { from: c.today, url: location.origin + location.pathname }), 'text/calendar');
    });
    root.querySelector('#notif')?.addEventListener('click', async () => { const r = await Notification.requestPermission(); toast(r === 'granted' ? 'Allowed. Best effort only: the calendar is the reliable reminder.' : 'Not allowed. The calendar file still works.'); });
  }
  if (ob.step === 5) {
    const finish = async () => {
      await db.saveSettings({ onboarded: true, startDate: c.s.startDate || c.today, trackingFrom: c.s.trackingFrom || nextMonday(c.today), deadline: ob.deadline, weekMinutes: ob.weekMinutes, blockStart: ob.blockStart, hardMode: ob.hardMode, hardModeFrom: nextMonday(c.today), ifThen: ob.ifThen });
    };
    root.querySelector('#go')?.addEventListener('click', async () => {
      await finish(); ob = null;
      const fresh = c.fresh();
      const id = await startSession(fresh, 'block', { minutes: 10 });
      c.go(id ? `session/${encodeURIComponent(id)}` : 'today');
    });
    root.querySelector('#later')?.addEventListener('click', async () => { await finish(); ob = null; c.go('today'); });
  }
}
