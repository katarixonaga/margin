// More: plan, pauses, packs, leeches, reminders, sync, backup, about, reset.

import { icon, esc, sheet, toast, formData, download } from '../ui.js';
import { importFiles, resultsHtml, wireImport } from '../importflow.js';
import * as A from '../actions.js';
import * as db from '../core/db.js';
import * as sync from '../core/sync.js';
import { buildIcs } from '../core/ics.js';
import { fmtDate, mondayOf, addDays, isoDate } from '../core/util.js';

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
let lastImport = '';

/** FORGE runs on the same site, so its saved connection is readable here (the login is not shared). */
function forgeConfig() { try { const f = JSON.parse(localStorage.getItem('forge.sb')); return f?.url && f?.anonKey ? f : null; } catch { return null; } }

export function syncCard() {
  const cfg = sync.config(), ses = sync.session(), st = sync.syncState;
  const pendingEmail = sync.pendingLogin();
  return `<div class="card" id="sync">
    <div class="row between"><h3>Cloud sync</h3><span class="chip ${st.status === 'idle' ? 'ok' : st.status === 'error' ? 'bad' : ''}">${esc(cfg ? (ses ? st.status : 'signed out') : 'not set up')}</span></div>
    ${!cfg ? `<p class="small meta">Keeps phone and PC in step, packs included. Uses the same Supabase project as FORGE.</p>
      ${forgeConfig() ? `<button class="btn primary block" id="use-forge" style="margin-bottom:10px">${icon('cloud')} Use the connection from FORGE</button><p class="small dim">Or paste it yourself:</p>` : ''}
      <form class="stack" id="cfg-form"><label class="field">Project URL<input name="url" placeholder="https://xxxx.supabase.co" autocomplete="off" required></label>
      <label class="field">Publishable (anon) key<input name="key" placeholder="sb_publishable_... or eyJ..." autocomplete="off" required></label>
      <button class="btn primary">${icon('cloud')} Save connection</button></form>`
    : !ses ? `<form class="stack" id="otp-form"><label class="field">Email<input name="email" type="email" autocomplete="email" value="${esc(pendingEmail)}" required></label>
      ${pendingEmail ? `<p class="small meta">Email sent. Open the sign-in link on this device, in this browser. On the phone: long-press the link, copy it, paste it into the browser that runs MARGIN.</p>
      <label class="field">Or the 6-digit code, if your email shows one<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="10"></label>` : `<p class="small meta">You get a sign-in link by email. Open it on this device.</p>`}
      <div class="row wrap"><button class="btn primary" name="go">${pendingEmail ? 'Sign in with code' : 'Email me a sign-in link'}</button>${pendingEmail ? '<button class="btn ghost" type="button" id="resend">Send a new email</button>' : ''}</div></form>
      <button class="btn sm ghost danger" id="forget" style="margin-top:8px">Remove connection</button>`
    : `<p class="small meta">Signed in as <b>${esc(ses.user?.email || '')}</b>. ${st.lastSync ? `Last sync ${new Date(st.lastSync).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.` : ''} ${db.dirtyIds().length ? `${db.dirtyIds().length} change(s) waiting.` : 'Everything synced.'}</p>
      ${st.error ? `<p class="small bad">${esc(st.error)}</p>` : ''}
      <div class="row wrap"><button class="btn primary" id="sync-now">${icon('refresh')} Sync now</button><button class="btn ghost" id="signout">Sign out</button></div>`}
  </div>`;
}

export function render(c, args) {
  const s = c.s;
  const pauses = c.recs.filter(r => r.type === 'pause' && !r.deleted).sort((a, b) => a.id.localeCompare(b.id));
  const weeksUsed = pauses.filter(r => r.id.startsWith('pause:')).length, daysUsed = pauses.filter(r => r.id.startsWith('dayoff:')).length;
  const leeches = c.state.leeches;
  const errorsCard = `<div class="card" id="errors"><h3>Leeches</h3><p class="small meta">Items you missed again and again leave rotation until you fix how you encoded them.</p>
    ${leeches.length ? `<ul class="list">${leeches.map(l => { const it = c.state.idx.items.get(l.id); return `<li class="row between"><span class="grow small serif">${esc((it?.stem || it?.front || l.id).slice(0, 120))}</span><button class="btn sm" data-fix="${esc(l.id)}">Fix</button></li>`; }).join('')}</ul>` : '<p class="small dim">None. Good.</p>'}</div>`;
  return `<h1 style="margin-bottom:12px">More</h1>
    ${args[0] === 'errors' ? errorsCard : ''}
    <div class="card"><h3>Plan</h3>
      <form class="stack" id="plan-form">
        <div class="seg">${WD.map((d, i) => `<div class="daychip"><label for="pm${i}">${d}</label><input id="pm${i}" name="wm${i}" inputmode="numeric" value="${esc(s.weekMinutes[i])}"></div>`).join('')}</div>
        <div class="row wrap"><label class="field grow">Deadline<input type="date" name="deadline" value="${esc(s.deadline || '')}"></label><label class="field grow">Block starts<input type="time" name="blockStart" value="${esc(s.blockStart)}"></label></div>
        <label class="check"><input type="checkbox" name="hardMode" ${s.hardMode ? 'checked' : ''}><span>Hard mode <span class="small dim">(takes effect next Monday)</span></span></label>
        <button class="btn primary">${icon('check')} Save plan</button>
      </form>
      <a class="link" href="#/onboard" id="reorder">Change course order and dates</a></div>
    <div class="card"><h3>Pauses</h3><p class="small meta">${weeksUsed} of ${s.pauseWeeksAllowed} pause weeks and ${daysUsed} of ${s.dayOffsAllowed} days off used.</p>
      <div class="row wrap"><button class="btn sm" id="pw-this" ${weeksUsed >= s.pauseWeeksAllowed ? 'disabled' : ''}>Pause this week</button><button class="btn sm" id="pw-next" ${weeksUsed >= s.pauseWeeksAllowed ? 'disabled' : ''}>Pause next week</button><button class="btn sm" id="dayoff" ${daysUsed >= s.dayOffsAllowed || new Date().getHours() >= 18 ? 'disabled' : ''}>Day off today</button></div>
      ${pauses.length ? `<ul class="list small" style="margin-top:10px">${pauses.map(p => `<li class="row between"><span>${p.id.startsWith('pause:') ? `Week of ${fmtDate(p.id.slice(6))}` : `Day off ${fmtDate(p.id.slice(7))}`}</span>${p.date >= mondayOf(c.today) ? `<button class="btn sm ghost" data-undo="${esc(p.id)}">Undo</button>` : ''}</li>`).join('')}</ul>` : ''}</div>
    <div class="card" id="packs"><h3>Packs</h3>
      <ul class="list">${c.state.courses.map(x => `<li class="row between"><span class="grow"><b>${esc(x.title)}</b><br><span class="small meta">v${x.pack.packVersion}, ${x.pack.items.length} items, ${x.units.length} units</span></span><a class="btn sm ghost" href="#/preview/${encodeURIComponent(x.code)}">Preview</a><button class="btn sm ghost danger" data-del="${esc(x.code)}" aria-label="Delete pack">${icon('trash')}</button></li>`).join('') || '<li class="dim">No packs yet.</li>'}</ul>
      <div class="drop" style="margin-top:10px"><label class="btn">${icon('upload')} Import packs or a backup<input type="file" accept=".json,application/json" multiple data-file hidden></label></div>
      <div id="imp">${lastImport}</div>
      ${c.state.flags.length ? `<button class="btn sm" id="flags" style="margin-top:10px">${icon('download')} Export ${c.state.flags.length} report(s)</button>` : ''}</div>
    ${args[0] === 'errors' ? '' : errorsCard}
    <div class="card"><h3>Feel</h3><label class="check"><input type="checkbox" id="haptics" ${localStorage.getItem('margin.haptics') === 'off' ? '' : 'checked'}><span>Short vibration on answers<br><span class="small dim">Android only. iPhones and desktop browsers ignore it.</span></span></label></div>
    <div class="card"><h3>Reminders</h3><p class="small meta">The calendar file is the reliable reminder. In-app notifications are best effort: the phone decides if and when they run.</p>
      <div class="row wrap"><button class="btn sm" id="ics">${icon('calendar')} Calendar file</button>${'Notification' in window ? `<button class="btn sm ghost" id="notif">Notifications: ${esc(Notification.permission)}</button>` : ''}</div></div>
    ${syncCard()}
    <div class="card"><h3>Backup</h3>
      <label class="check small"><input type="checkbox" id="incl"><span>Include packs (bigger file)</span></label>
      <div class="row wrap"><button class="btn sm" id="export">${icon('download')} Backup (.json)</button><button class="btn sm ghost danger" id="wipe">${icon('trash')} Wipe this device</button></div></div>
    <div class="card"><h3>About</h3><p class="small meta">MARGIN cannot lock your phone, block a game or know when you are away. It can make starting cost one tap, show what each skipped day costs, and keep the plan honest. Open answers are self-marked against the rubric, so mark yourself the way an examiner would. Course content lives only on your devices and in your own sync.</p></div>`;
}

export function mount(root, c) {
  root.querySelector('#plan-form')?.addEventListener('submit', async (e) => {
    e.preventDefault(); const f = formData(e.target);
    const wm = [0, 1, 2, 3, 4, 5, 6].map(i => Math.max(0, Math.min(600, Number(f['wm' + i]) || 0)));
    const patch = { weekMinutes: wm, blockStart: f.blockStart || '18:30', deadline: f.deadline || c.s.deadline };
    if (f.hardMode !== c.s.hardMode) Object.assign(patch, { hardMode: f.hardMode, hardModeFrom: addDays(mondayOf(c.today), 7) });
    await db.saveSettings(patch); toast('Plan saved.');
  });
  root.querySelector('#reorder')?.addEventListener('click', () => {});
  const pause = async (date) => { await A.pauseWeek(date); toast('Pause week set.'); };
  root.querySelector('#pw-this')?.addEventListener('click', () => pause(c.today));
  root.querySelector('#pw-next')?.addEventListener('click', () => pause(addDays(mondayOf(c.today), 7)));
  root.querySelector('#dayoff')?.addEventListener('click', async () => { await A.dayOff(c.today); toast('Day off. Nothing planned today.'); });
  root.querySelectorAll('[data-undo]').forEach(b => b.addEventListener('click', () => A.undoPause(b.dataset.undo)));
  wireImport(root.querySelector('#packs'), async (files) => {
    let r = await importFiles(files);
    const refused = r.filter(x => x.refused);
    lastImport = resultsHtml(r);
    c.refresh();
    if (refused.length) sheet(`<h2>Replace anyway?</h2><p class="meta">${refused.map(x => esc(x.message)).join('<br>')}</p><div class="row"><button class="btn primary grow" data-yes>Replace</button><button class="btn grow" data-close>Keep the installed version</button></div>`, (el, close) => {
      el.querySelector('[data-yes]').addEventListener('click', async () => { r = await Promise.all(refused.map(x => A.importPack(x.pack, { force: true }).then(y => ({ name: x.name, ...y })))); lastImport = resultsHtml(r); close(); c.refresh(); });
    });
  });
  root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => sheet(`<h2>Delete this pack?</h2><p class="meta">Removes the course content from this device and your sync. Your answers stay; importing the pack again brings everything back.</p><div class="row"><button class="btn danger grow" data-yes>Delete</button><button class="btn grow" data-close>Keep</button></div>`, (el, close) => {
    el.querySelector('[data-yes]').addEventListener('click', async () => { await A.deletePack(b.dataset.del); close(); });
  })));
  root.querySelector('#flags')?.addEventListener('click', () => download(`margin-reports-${isoDate()}.json`, JSON.stringify(c.state.flags, null, 1)));
  root.querySelectorAll('[data-fix]').forEach(b => b.addEventListener('click', () => {
    const it = c.state.idx.items.get(b.dataset.fix);
    const answer = it?.kind === 'mcq' ? it.options.find(o => o.correct)?.text : it?.back || it?.model || '';
    sheet(`<h2>Fix a leech</h2><div class="serif">${esc(it?.stem || it?.front || '')}</div><p class="small"><b>Answer:</b> ${esc(answer)}</p>${it?.explain ? `<p class="small meta">${esc(it.explain)}</p>` : ''}
      <div class="stack"><label class="field">What went wrong<select name="t"><option value="unknown">Did not know it</option><option value="confused">Confused it with another concept</option><option value="misread">Misread the question</option><option value="slip">Calculation slip</option></select></label>
      <label class="field">One line in your own words<input name="n" maxlength="200" required></label>
      <button class="btn primary block" data-save>Back into rotation</button></div>`, (el, close) => {
      el.querySelector('[data-save]').addEventListener('click', async () => {
        const n = el.querySelector('[name=n]').value.trim();
        if (!n) { toast('Write the one line first: that is the fix.', 'err'); return; }
        await A.remediate(it.id, el.querySelector('[name=t]').value, n); close();
      });
    });
  }));
  root.querySelector('#haptics')?.addEventListener('change', (ev) => { localStorage.setItem('margin.haptics', ev.target.checked ? 'on' : 'off'); if (ev.target.checked && navigator.vibrate) navigator.vibrate(12); });
  root.querySelector('#ics')?.addEventListener('click', () => download('study-blocks.ics', buildIcs(c.s, { from: c.today, url: location.origin + location.pathname }), 'text/calendar'));
  root.querySelector('#notif')?.addEventListener('click', async () => { await Notification.requestPermission(); c.refresh(); });

  wireSync(root, c);

  root.querySelector('#export')?.addEventListener('click', () => download(`margin-backup-${isoDate()}.json`, db.exportJson({ includePacks: root.querySelector('#incl').checked })));
  root.querySelector('#wipe')?.addEventListener('click', async () => {
    if (sync.session()) { try { await sync.syncNow(); } catch { /* the count below tells the story */ } }
    const unsynced = db.dirtyIds().length;
    sheet(`<h2>Wipe this device?</h2><p class="meta small">Removes all MARGIN data from this browser only. Synced data stays and comes back when you sign in again.</p>${unsynced ? `<p class="small bad">${unsynced} change(s) on this device are not synced yet and would be lost. Make a backup first, or sync when you are online.</p>` : ''}
    <div class="row"><button class="btn danger grow" data-yes>Wipe</button><button class="btn grow" data-close>Cancel</button></div>`, (el, close) => {
    el.querySelector('[data-yes]').addEventListener('click', async () => { close(); sync.signOut(); await db.wipeLocal(); location.hash = '#/onboard'; });
  });
  });
}

/** Wires the sync card wherever it is shown (More, welcome step 1). */
export function wireSync(root, c) {
  root.querySelector('#use-forge')?.addEventListener('click', () => {
    const f = forgeConfig();
    try { sync.setConfig(f.url, f.anonKey); toast('Connection taken from FORGE. Now sign in with your email.'); c.refresh(); } catch (err) { toast(esc(err.message), 'err'); }
  });
  root.querySelector('#cfg-form')?.addEventListener('submit', e => {
    e.preventDefault(); const f = formData(e.target);
    try { sync.setConfig(f.url, f.key); toast('Connection saved. Now sign in.'); c.refresh(); } catch (err) { toast(esc(err.message), 'err'); }
  });
  const otp = root.querySelector('#otp-form');
  otp?.addEventListener('submit', async e => {
    e.preventDefault(); const f = formData(otp);
    const btn = otp.querySelector('[name=go]'); btn.disabled = true;
    try {
      const pendingEmail = sync.pendingLogin();
      if (!pendingEmail || f.email !== pendingEmail || !f.code) {
        if (pendingEmail && f.email === pendingEmail && !f.code) { toast('Open the link from the email, or type the code.', 'err'); return; }
        await sync.sendCode(f.email); toast('Sign-in email sent. Check your inbox.'); c.refresh();
      } else { await sync.verifyCode(f.email, f.code); toast(`${icon('cloud')} Signed in. Syncing.`); c.refresh(); await sync.syncNow(); }
    } catch (err) { toast(esc(err.message), 'err'); } finally { btn.disabled = false; }
  });
  root.querySelector('#resend')?.addEventListener('click', async () => { try { await sync.sendCode(sync.pendingLogin() || formData(otp).email); toast('New sign-in email sent.'); } catch (err) { toast(esc(err.message), 'err'); } });
  root.querySelector('#forget')?.addEventListener('click', () => { sync.forgetConfig(); c.refresh(); });
  root.querySelector('#sync-now')?.addEventListener('click', () => sync.syncNow());
  root.querySelector('#signout')?.addEventListener('click', () => { sync.signOut(); c.refresh(); });
}
