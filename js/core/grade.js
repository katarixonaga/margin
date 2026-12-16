// Grade mapping (spec 5.2), rubric totals, keyword hits and the SQL token diff. Pure.

/** MCQ: wrong 1, right but guessed 2, right 3. */
export function gradeMcq(item, chosenId, guessed = false) {
  const right = item.options.find(o => o.correct)?.id === chosenId;
  return right ? (guessed ? 2 : 3) : 1;
}

/** Share-based grade for open questions and list cards: below 50 % = 1, 50 to 79 % = 2, 80 % or more = 3. */
export function gradeShare(share) {
  if (!(share >= 0.5)) return 1;
  return share >= 0.8 ? 3 : 2;
}

/** Points ticked on a rubric: { got, max, share }. */
export function rubricTotal(rubric, tickedIds) {
  const t = new Set(tickedIds || []);
  const max = rubric.reduce((a, r) => a + (Number(r.pts) || 0), 0);
  const got = rubric.filter(r => t.has(r.id)).reduce((a, r) => a + (Number(r.pts) || 0), 0);
  return { got, max, share: max ? got / max : 0 };
}

/** gen: wrong final answer 1, right after opening a hint 2, right 3. */
export function gradeGen(correct, usedHint) {
  return !correct ? 1 : usedHint ? 2 : 3;
}

const norm = (s) => String(s || '').toLowerCase();

/** Which rubric rows have keywords present in the typed answer. Returns Set of rubric ids. */
export function keywordHits(rubric, text) {
  const t = norm(text);
  const hits = new Set();
  if (!t.trim()) return hits;
  for (const r of rubric) if ((r.keywords || []).some(k => k && t.includes(norm(k)))) hits.add(r.id);
  return hits;
}

/**
 * Split text into segments, marking keyword occurrences, for safe highlighting in the view.
 * Returns [{ text, hit: bool }].
 */
export function highlightSegments(text, keywords) {
  const src = String(text || '');
  const ks = [...new Set((keywords || []).map(norm).filter(k => k.length >= 2))].sort((a, b) => b.length - a.length);
  if (!ks.length || !src) return [{ text: src, hit: false }];
  const lower = src.toLowerCase();
  const out = [];
  let i = 0, start = 0;
  while (i < src.length) {
    const k = ks.find(k => lower.startsWith(k, i));
    if (k) {
      if (i > start) out.push({ text: src.slice(start, i), hit: false });
      out.push({ text: src.slice(i, i + k.length), hit: true });
      i += k.length; start = i;
    } else i++;
  }
  if (start < src.length) out.push({ text: src.slice(start), hit: false });
  return out;
}

/** SQL tokens, case and whitespace insensitive. */
export function sqlTokens(sql) {
  return String(sql || '').toLowerCase().replace(/--.*$/gm, '').match(/'[^']*'|[a-z_][a-z0-9_.]*|\d+(?:\.\d+)?|<=|>=|<>|!=|[(),;*=<>+\-/]/g) || [];
}

/** Token diff hint: tokens of the model missing from the answer and extra tokens in the answer. */
export function sqlDiff(answer, model) {
  const a = sqlTokens(answer), m = sqlTokens(model);
  const count = (list) => list.reduce((acc, t) => acc.set(t, (acc.get(t) || 0) + 1), new Map());
  const ca = count(a), cm = count(m);
  const missing = [], extra = [];
  for (const [t, n] of cm) for (let i = 0; i < n - (ca.get(t) || 0); i++) missing.push(t);
  for (const [t, n] of ca) for (let i = 0; i < n - (cm.get(t) || 0); i++) extra.push(t);
  return { missing, extra, same: !missing.length && !extra.length };
}
