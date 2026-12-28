// What the owner already decided on a waiting pick (28 Dec 2026). Post / Skip is saved in the database at once, but the
// list itself (ebay_value.json) only changes when the eBay job has run, a few minutes later. Until then this device
// remembers the decision, so a pick that was skipped doesn't come back looking untouched on Home or the review page.
// If a job that started well after the decision still lists the pick, the job is right and it shows again.
export const GRACE = 10 * 60000;
export const decided = (q, done, updated) => { const d = q && done && done[q.id]; return !!d && (Number(updated) || 0) * 1000 < d.at + GRACE; };
// keep the last week's decisions only
export const remember = (done, id, how, now = Date.now()) =>
  ({ ...Object.fromEntries(Object.entries(done || {}).filter(([, d]) => now - d.at < 7 * 86400000)), [id]: { how, at: now } });
