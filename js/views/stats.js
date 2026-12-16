// Stats v2: a reward screen first, numbers second (see 00_brief/UX_RESEARCH.md).
// Top: level, next milestone, study calendar with chain, mastery map, records. Deeper: charts.

import { esc, icon, bar } from '../ui.js';
import { addDays, fmtDate, mondayOf, plural } from '../core/util.js';
import { plannedMinutes } from '../core/plan.js';
import { computeGame, masteryStep, STEP_WORDS } from '../core/game.js';
import { isActive } from '../core/engine.js';

const HEAT = ['var(--panel2)', 'color-mix(in srgb,var(--a1) 28%,var(--panel2))', 'color-mix(in srgb,var(--a1) 50%,var(--panel2))', 'color-mix(in srgb,var(--a1) 75%,var(--panel2))', 'var(--a1)'];
const STEP_BG = ['var(--panel2)', 'color-mix(in srgb,var(--sage) 22%,var(--panel2))', 'color-mix(in srgb,var(--sage) 45%,var(--panel2))', 'color-mix(in srgb,var(--a1) 55%,var(--panel2))', 'var(--a1)'];

function bars(values, { h = 120, color = 'var(--a1)', ref = null } = {}) {
  const max = Math.max(1, ...values.map(v => v.v), ...(ref || []));
  const w = 100 / values.length;
  return `<svg class="svgchart" viewBox="0 0 100 ${h}" preserveAspectRatio="none" role="img" style="height:${h}px">
    ${values.map((v, i) => `${ref ? `<rect x="${i * w + w * 0.12}" y="${h - (ref[i] / max) * (h - 4)}" width="${w * 0.76}" height="${(ref[i] / max) * (h - 4)}" rx="1" fill="var(--panel2)"/>` : ''}
      <rect x="${i * w + w * 0.22}" y="${h - (v.v / max) * (h - 4)}" width="${w * 0.56}" height="${(v.v / max) * (h - 4)}" rx="1" fill="${color}"><title>${esc(v.label)}</title></rect>`).join('')}
  </svg>`;
}

function heatmap(c, g) {
  const weeks = 26;
  const start = addDays(mondayOf(c.today), -7 * (weeks - 1));
  const cells = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(start, i);
    const min = c.state.days.get(d)?.minutes || 0;
    const lv = d > c.today ? 'fut' : min <= 0 ? '' : min < 10 ? 'l1' : min < 30 ? 'l2' : min < 60 ? 'l3' : 'l4';
    cells.push(`<i class="${lv}${d === c.today ? ' now' : ''}" title="${esc(fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' }))}: ${Math.round(min)} min"></i>`);
  }
  return `<div class="card">
    <div class="row between"><h3>Study calendar</h3><span class="small meta">${plural(g.studyDays, 'study day')}</span></div>
    <div class="tiles two" style="margin:12px 0"><div class="tile hl"><b>${g.chain}</b><span>days in a row now</span></div><div class="tile"><b>${g.bestChain}</b><span>best chain</span></div></div>
    <div class="heat" aria-label="Minutes studied per day, last 6 months">${cells.join('')}</div>
    <div class="row between" style="margin-top:8px"><span class="tiny dim">${fmtDate(start, { month: 'short' })}</span>
      <span class="legend">less ${HEAT.map(b => `<i style="background:${b}"></i>`).join('')} more</span></div>
    <p class="tiny dim" style="margin-bottom:0">Rest days and pause weeks never break the chain. A planned day counts once you do at least 5 minutes or 10 answers.</p>
  </div>`;
}

function masteryMap(c) {
  const courses = c.state.courses.filter(x => isActive(x) || x.status === 'sat');
  if (!courses.length) return '';
  return `<div class="card"><h3>Mastery map</h3><p class="small meta" style="margin-top:4px">One tile per unit. Tap a tile to open the unit.</p>
    ${courses.map(x => `<div style="margin-top:14px"><div class="row between small"><b>${esc(x.title)}</b><span class="meta">${Math.round(x.mastery * 100)}%</span></div>
      <div class="mmap">${x.unitStats.map(u => { const st = masteryStep(u); return `<a class="s${st}" href="#/course/${encodeURIComponent(x.code)}/${encodeURIComponent(u.id)}" title="Unit ${u.n}: ${esc(u.title)}, ${STEP_WORDS[st]}">${u.n}</a>`; }).join('')}</div></div>`).join('')}
    <div class="row wrap" style="margin-top:12px;gap:10px">${STEP_WORDS.map((w, i) => `<span class="legend"><i style="background:${STEP_BG[i]}"></i>${w}</span>`).join('')}</div>
  </div>`;
}

export function render(c) {
  const g = computeGame(c.state, c.pauses);
  const lv = g.level, r = g.records, nx = g.next;
  // deeper numbers
  const days = [...Array(28)].map((_, i) => addDays(c.today, i - 27));
  const done = days.map(d => ({ v: c.state.days.get(d)?.minutes || 0, label: `${d}: ${Math.round(c.state.days.get(d)?.minutes || 0)} min` }));
  const planned = days.map(d => plannedMinutes(c.s, d, c.pauses));
  const totDone = done.reduce((a, x) => a + x.v, 0), totPlan = planned.reduce((a, x) => a + x, 0);
  const ahead = [...Array(14)].map((_, i) => addDays(c.today, i));
  const seen = [...c.state.items.values()].filter(x => x.seen && x.inSchedule && !x.leech);
  const load = ahead.map((d, i) => ({ v: seen.filter(x => (i === 0 ? x.due <= d : x.due === d)).length, label: `${d}: due` }));
  const answers = c.state.sessions.flatMap(s => s.answers || []).filter(a => a.k !== 'note' && a.mode !== 'relearn' && a.g);
  const KIND = { card: 'Flashcards', mcq: 'Multiple choice', open: 'Open questions', gen: 'Exercises' };
  const kinds = ['card', 'mcq', 'open', 'gen'].map(k => { const l = answers.filter(a => a.k === k); return [k, l.length, l.length ? l.filter(a => a.g >= 2).length / l.length : null]; }).filter(x => x[1]);

  return `<h1 style="margin-bottom:14px">Stats</h1>
    <div class="card hero">
      <div class="row" style="gap:16px"><div class="big-num hl">${lv.level}</div><div class="grow"><b>Level ${lv.level}, ${esc(lv.title)}</b><div class="small meta">${g.marks} marks${g.today ? `, +${g.today} today` : ''}</div></div></div>
      <div style="margin-top:14px">${bar(lv.progress)}</div>
      <div class="row between tiny dim" style="margin-top:6px"><span>${g.marks - lv.floor} of ${lv.next - lv.floor} to level ${lv.level + 1}</span><span>answer marks never go away</span></div>
    </div>
    ${nx ? `<div class="card"><div class="row between"><h3>Next milestone</h3><span class="chip hl">${nx.target} ${esc(nx.label)}</span></div>
      <div style="margin-top:12px">${bar(nx.progress)}</div><p class="small meta" style="margin-bottom:0">${nx.value} of ${nx.target}. ${nx.target - nx.value <= 3 ? 'Almost there.' : `${nx.target - nx.value} to go.`}</p></div>` : ''}
    ${heatmap(c, g)}
    ${masteryMap(c)}
    <div class="card"><h3>Personal records</h3>
      <div class="records" style="margin-top:12px">
        <div class="tile"><b>${r.bestChain}</b><span>longest chain</span></div>
        <div class="tile"><b>${r.mostAnswers}</b><span>answers in one day</span></div>
        <div class="tile"><b>${r.mostMinutes}</b><span>minutes in one day</span></div>
        <div class="tile"><b>${r.bestBlock != null ? `${r.bestBlock}%` : '-'}</b><span>best block, 10+ answers</span></div>
      </div>
      <p class="tiny dim" style="margin-bottom:0">${r.recalled} of ${r.graded} answers recalled so far. ${plural(g.cleanWeeks, 'clean week')}.</p>
    </div>
    <div class="card"><h3>Milestones</h3><ul class="list" style="margin-top:6px">${g.milestones.map(m => `<li><div class="row between small"><span>${m.reached ? `<span class="hl">${icon('check')}</span> ${m.reached} ${esc(m.label)}` : `<span class="dim">${esc(m.label)}</span>`}</span><span class="meta">${m.target ? `next ${m.target}` : 'all done'}</span></div><div style="margin-top:6px">${bar(m.progress)}</div></li>`).join('')}</ul></div>
    <details class="card more-stats"><summary>More numbers ${icon('chev')}</summary>
      <h3 style="margin-top:12px">Last 4 weeks</h3><p class="small meta">${Math.round(totDone)} of ${Math.round(totPlan)} planned minutes. Grey is the plan, amber is done.</p>${bars(done, { ref: planned })}
      <div class="row between tiny dim"><span>${fmtDate(days[0])}</span><span>today</span></div>
      <h3 style="margin-top:18px">Reviews due, next 14 days</h3><p class="small meta">${load[0].v} due today. Spacing keeps this flat as long as days are not skipped.</p>${bars(load, { color: 'var(--sage)', h: 90 })}
      <h3 style="margin-top:18px">Recall by question type</h3>${kinds.length ? `<table class="t"><tr><th>Type</th><th>Answers</th><th>Recalled</th></tr>${kinds.map(([k, n, x]) => `<tr><td>${KIND[k]}</td><td class="num">${n}</td><td class="num">${Math.round(x * 100)}%</td></tr>`).join('')}</table>` : '<p class="meta">No answers yet.</p>'}
    </details>`;
}
