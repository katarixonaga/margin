// Courses in plan order, with mastery, predicted score and the readiness gates.

import { esc, bar } from '../ui.js';
import { fmtDate } from '../core/util.js';
import { isActive } from '../core/engine.js';

export const STATE_WORD = { ahead: 'ahead', ontrack: 'on track', behind: 'behind', critical: 'critical' };
export const gateHtml = (g) => `<span class="gates" title="Coverage, recall, mocks, leeches">${['coverage', 'recall', 'mocks', 'leeches'].map(k => `<i class="${g[k] ? 'on' : ''}" aria-label="${k} ${g[k] ? 'met' : 'open'}"></i>`).join('')}</span>`;

export function render(c) {
  const active = c.state.courses.filter(isActive);
  const passed = c.state.courses.filter(x => x.status === 'passed' || x.status === 'archived');
  const sat = c.state.courses.filter(x => x.status === 'sat');
  const row = (x) => {
    const p = c.plan.byCode.get(x.code);
    const date = x.examDate ? `${x.booked ? 'booked' : 'target'} ${fmtDate(x.examDate, { day: 'numeric', month: 'short' })}` : 'no date yet';
    const st = p ? STATE_WORD[p.status] : '';
    return `<li><a class="rowlink" href="#/course/${encodeURIComponent(x.code)}">
      <div class="row between"><b>${esc(x.title)}</b><span class="small ${p?.status === 'critical' || p?.status === 'behind' ? 'bad' : p?.status === 'ahead' ? 'ok' : 'meta'}">${st}</span></div>
      <div class="row between small meta" style="margin:4px 0 8px"><span>${date}${x.parallel ? ', parallel track' : ''}</span><span>estimate ${Math.round(x.predicted * 100)} %</span></div>
      ${bar(x.mastery, x.mastery >= 0.9 ? 'ok' : '')}
      <div class="row between tiny dim" style="margin-top:6px"><span>${x.unitStats.filter(u => u.seen).length} of ${x.unitStats.length} units started, ${Math.round(x.coverage * 100)} % introduced</span>${gateHtml(x.gates)}</div>
    </a></li>`;
  };
  return `<h1 style="margin-bottom:12px">Courses</h1>
    <div class="card"><ul class="list">${active.map(row).join('') || '<li class="empty">No active course. Import a pack in More.</li>'}</ul></div>
    ${sat.length ? `<div class="card"><h3>Waiting for results</h3><ul class="list">${sat.map(x => `<li><a class="rowlink" href="#/course/${encodeURIComponent(x.code)}">${esc(x.title)}</a></li>`).join('')}</ul></div>` : ''}
    ${passed.length ? `<div class="card"><h3>Transcript</h3><ul class="list">${passed.map(x => { const a = x.attempts.filter(t => t.result === 'pass').pop(); return `<li class="row between"><span>${esc(x.title)}</span><span class="chip ok">passed ${a?.date ? fmtDate(a.date) : ''}${a?.grade ? `, ${esc(a.grade)}` : ''}</span></li>`; }).join('')}</ul></div>` : ''}
    <p class="tiny dim">Gates, left to right: 95 % introduced, recall 0.85 with no unit below 0.75, two mocks at 70 % in the last 10 days, at most 5 leeches. Estimates are estimates.</p>`;
}
