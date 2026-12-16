// Stats (compact first version): minutes planned against done, review load ahead, accuracy by kind.

import { esc } from '../ui.js';
import { addDays, fmtDate } from '../core/util.js';
import { plannedMinutes } from '../core/plan.js';

function bars(values, { h = 120, color = 'var(--a1)', ref = null } = {}) {
  const max = Math.max(1, ...values.map(v => v.v), ...(ref || []));
  const w = 100 / values.length;
  return `<svg class="svgchart" viewBox="0 0 100 ${h}" preserveAspectRatio="none" role="img">
    ${values.map((v, i) => `${ref ? `<rect x="${i * w + w * 0.15}" y="${h - (ref[i] / max) * (h - 4)}" width="${w * 0.7}" height="${(ref[i] / max) * (h - 4)}" fill="var(--panel2)"/>` : ''}
      <rect x="${i * w + w * 0.25}" y="${h - (v.v / max) * (h - 4)}" width="${w * 0.5}" height="${(v.v / max) * (h - 4)}" fill="${color}"><title>${esc(v.label)}</title></rect>`).join('')}
  </svg>`;
}

export function render(c) {
  const days = [...Array(28)].map((_, i) => addDays(c.today, i - 27));
  const done = days.map(d => ({ v: c.state.days.get(d)?.minutes || 0, label: `${d}: ${Math.round(c.state.days.get(d)?.minutes || 0)} min` }));
  const planned = days.map(d => plannedMinutes(c.s, d, c.pauses));
  const totDone = done.reduce((a, x) => a + x.v, 0), totPlan = planned.reduce((a, x) => a + x, 0);
  const ahead = [...Array(14)].map((_, i) => addDays(c.today, i));
  const load = ahead.map(d => ({ v: [...c.state.items.values()].filter(x => x.seen && x.inSchedule && !x.leech && (i => i === 0 ? x.due <= d : x.due === d)(ahead.indexOf(d))).length, label: d }));
  const answers = c.state.sessions.flatMap(s => s.answers || []).filter(a => a.k !== 'note' && a.mode !== 'relearn' && a.g);
  const kinds = ['card', 'mcq', 'open', 'gen'].map(k => { const l = answers.filter(a => a.k === k); return [k, l.length, l.length ? l.filter(a => a.g >= 3).length / l.length : null]; }).filter(x => x[1]);
  return `<h1 style="margin-bottom:12px">Stats</h1>
    <div class="card"><h3>Last 4 weeks</h3><p class="meta small">${Math.round(totDone)} of ${Math.round(totPlan)} planned minutes done. Grey is the plan, yellow is done.</p>${bars(done, { ref: planned })}
      <div class="row between tiny dim"><span>${fmtDate(days[0])}</span><span>today</span></div></div>
    <div class="card"><h3>Reviews due, next 14 days</h3><p class="meta small">${load[0].v} due today or overdue. Spacing keeps this flat as long as days are not skipped.</p>${bars(load, { color: 'var(--info)', h: 90 })}</div>
    <div class="card"><h3>Accuracy</h3>${kinds.length ? `<table class="t"><tr><th>Kind</th><th>Answers</th><th>Right first time</th></tr>${kinds.map(([k, n, r]) => `<tr><td>${k}</td><td class="num">${n}</td><td class="num">${Math.round(r * 100)} %</td></tr>`).join('')}</table>` : '<p class="meta">No answers yet.</p>'}</div>`;
}
