// Set pages opened from an address (25 Dec 2026): the set a link means, and when it came (or comes) out.
const tidy = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// The app's own links carry the set's id; people type or share the code (/set/OP09, /set/op-09)
export function setIdOf(cat, asked) {
  const q = String(asked ?? '');
  if (!cat || !q || q.startsWith('mine:') || cat.byId?.[q]) return q;
  const hit = (cat.sets || []).find(s => s.code && tidy(s.code) === tidy(q));
  return hit ? hit.id : q;
}

// "released 5 Dec 2025", or "out 5 Mar 2027" while it's still to come
export function setDate(date, now = Date.now()) {
  if (!date) return null;
  const t = new Date(String(date).slice(0, 10) + 'T00:00:00');
  if (isNaN(t)) return null;
  return `${t.getTime() > now ? 'out' : 'released'} ${t.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
