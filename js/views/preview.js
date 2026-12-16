// Pack preview for spot checks (spec 9.1 step 10): 20 random items with answers, each reportable.

import { esc, rich, icon, sheet, toast } from '../ui.js';
import { shuffle, hashStr } from '../core/util.js';
import { flagItem } from '../actions.js';

let showAll = false;

function itemHtml(it, flagged) {
  let body = '';
  if (it.kind === 'card') body = `<div class="serif">${rich(it.front)}</div><div class="small meta" style="margin-top:6px">${rich(it.back)}</div>`;
  else if (it.kind === 'mcq') body = `<div class="serif">${rich(it.stem)}</div><ul class="small" style="margin:6px 0 0;padding-left:18px">${it.options.map(o => `<li class="${o.correct ? 'ok' : ''}">${esc(o.text)}${o.correct ? ' (keyed)' : o.why ? `<span class="dim">: ${esc(o.why)}</span>` : ''}</li>`).join('')}</ul>`;
  else if (it.kind === 'open') body = `<div class="serif">${rich(it.stem)}</div><div class="small meta" style="margin-top:6px">${rich(it.model)}</div><div class="tiny dim">${it.rubric.map(r => `${esc(r.text)} (${r.pts})`).join(', ')}</div>`;
  else body = `<div class="small meta">Exercise generator ${esc(it.generator)}</div>`;
  return `<li><div class="row between tiny dim"><span>${esc(it.kind)}, ${esc(it.unit)}, ${esc(it.pool)}</span>${flagged ? '<span class="chip bad">reported</span>' : `<button class="btn sm ghost" data-flag="${esc(it.id)}">${icon('flag')} Report</button>`}</div>${body}</li>`;
}

export function render(c, args) {
  const x = c.state.courseByCode.get(args[0]);
  if (!x) return `<div class="card"><h2>Pack not found</h2><a class="btn" href="#/more">More</a></div>`;
  const flagged = new Set(c.state.flags.map(f => f.itemId));
  const items = showAll ? x.pack.items : shuffle(x.pack.items, hashStr(c.today + x.code)).slice(0, 20);
  return `<a class="link" href="#/more">${icon('back')} More</a>
    <h1 style="margin:8px 0 4px">${esc(x.title)}</h1><p class="meta">Pack v${x.pack.packVersion}. ${showAll ? `All ${items.length} items.` : '20 random items for a spot check. Report anything wrong or unclear.'} Practice-paper items are spoilers.</p>
    <button class="btn sm" id="all">${showAll ? 'Show 20 random' : 'Show all'}</button>
    <div class="card" style="margin-top:12px"><ul class="list">${items.map(it => itemHtml(it, flagged.has(it.id))).join('')}</ul></div>`;
}

export function mount(root, c) {
  root.querySelector('#all')?.addEventListener('click', () => { showAll = !showAll; c.refresh(); });
  root.querySelectorAll('[data-flag]').forEach(b => b.addEventListener('click', () => sheet(`<h2>Report</h2><div class="stack"><select class="field" name="k"><option value="wrong">The keyed answer is wrong</option><option value="unclear">Unclear</option><option value="duplicate">Duplicate</option></select><input class="field" name="n" placeholder="Note (optional)" maxlength="300"><button class="btn primary" data-save>Save</button></div>`, (el, close) => {
    el.querySelector('[data-save]').addEventListener('click', async () => { await flagItem(b.dataset.flag, el.querySelector('[name=k]').value, el.querySelector('[name=n]').value); close(); toast('Reported.'); c.refresh(); });
  })));
}
