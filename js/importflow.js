// File import: content packs (*.pack.json) and backups, from a picker or drag and drop.

import * as db from './core/db.js';
import { importPack } from './actions.js';
import { esc } from './ui.js';

/** Read files, import packs and backups. Returns [{ name, ok, message, refused, pack }]. */
export async function importFiles(files, { force = false } = {}) {
  const out = [];
  for (const f of files) {
    let obj;
    try { obj = JSON.parse(await f.text()); }
    catch { out.push({ name: f.name, ok: false, message: 'Not a JSON file.' }); continue; }
    if (obj?.format === 'margin-pack') {
      const r = await importPack(obj, { force });
      out.push({ name: f.name, ...r, pack: obj });
    } else if (obj?.app === 'margin' && Array.isArray(obj.records)) {
      try { const n = await db.importJson(JSON.stringify(obj)); out.push({ name: f.name, ok: true, message: `Backup restored: ${n} record(s) were newer.` }); }
      catch (e) { out.push({ name: f.name, ok: false, message: e.message }); }
    } else out.push({ name: f.name, ok: false, message: 'Neither a content pack nor a MARGIN backup.' });
  }
  return out;
}

export function resultsHtml(results) {
  return results.map(r => `<div class="small ${r.ok ? 'ok' : 'bad'}" style="margin-top:6px">${esc(r.name)}: ${esc(r.message)}</div>`).join('');
}

/** Wire a file input and a drop zone inside root. */
export function wireImport(root, onFiles) {
  const input = root.querySelector('[data-file]');
  input?.addEventListener('change', () => { if (input.files.length) onFiles([...input.files]); input.value = ''; });
  const zone = root.querySelector('.drop');
  if (!zone) return;
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]); });
}
