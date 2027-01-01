// Page names, real links and the owner-only setup note (30 Dec 2026). The pieces with no screen to them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../../src/' + f, import.meta.url), 'utf8');
const cut = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to) < 0 ? src.length : src.indexOf(to)).replaceAll('export ', '');

const PAGES = JSON.parse(read('pagetitles.json'));
const t = new Function('PAGES', cut(read('pagetitle.js'), 'const named', '// For a page:') + ';return { pathKey, pageTitle, fixedTitle, nameCard, nameSet, claim };')(PAGES);
const l = new Function(cut(read('link.js'), 'const seg', 'export function link(') + ';return { cardHref, setHref, browsers };')();
const s = new Function(cut(read('setup.js'), 'let isOwner', '\x00END') + ';return { setupWords, needs, forOwner, setOwnerCheck };')();

test('one page has one key, however its address is written', () => {
  assert.equal(t.pathKey('/card/t%3A123/'), '/card/t:123');
  assert.equal(t.pathKey('card/t:123?soft=1'), '/card/t:123');
  assert.equal(t.pathKey(''), '/'); assert.equal(t.pathKey('/market#x'), '/market');
  assert.equal(t.pathKey('/set/%E0%A4%A'), '/set/%E0%A4%A');          // a broken address is left as it came, not an error
});
test('fixed pages keep their names; a page nobody named is OneMate', () => {
  assert.equal(t.pageTitle('/market'), 'Market · OneMate');
  assert.equal(t.pageTitle('/pro'), 'OneMate Pro');
  assert.equal(t.pageTitle('/card/t:999'), 'OneMate');
  assert.equal(t.fixedTitle('/meta'), 'Meta'); assert.equal(t.fixedTitle('/nope'), null);
});
test('a card names its own page, and gives the name back when it closes', () => {
  t.claim('/card/t%3A415183', t.nameCard('Eustass"Captain"Kid', 'ST02-001', 'A$106.09'));
  assert.equal(t.pageTitle('/card/t:415183'), 'Eustass"Captain"Kid ST02-001 · A$106.09 · OneMate');
  assert.equal(t.pageTitle('/card/t:1'), 'OneMate');                  // only that card
  t.claim('/card/t:415183', null);
  assert.equal(t.pageTitle('/card/t:415183'), 'OneMate');
});
test('Market says which tab it is on', () => {
  t.claim('/market', t.fixedTitle('/meta')); assert.equal(t.pageTitle('/market'), 'Meta · OneMate');
  t.claim('/market', null); assert.equal(t.pageTitle('/market'), 'Market · OneMate');
});
test('card and set names read well', () => {
  assert.equal(t.nameCard('Sabo', 'OP13-120', null), 'Sabo OP13-120');
  assert.equal(t.nameCard('Sabo (OP13-120)', 'OP13-120', 'A$4.20'), 'Sabo (OP13-120) · A$4.20');   // the number isn't said twice
  assert.equal(t.nameCard('Booster Box', '', '–'), 'Booster Box');                               // no price yet: no dash
  assert.equal(t.nameCard('', 'OP01-001', 'A$1'), null);
  assert.equal(t.nameSet('OP09: Emperors in the New World'), 'OP09: Emperors in the New World · One Piece card prices');
  assert.equal(t.nameSet(''), null);
});

test('links use the addresses the sitemap lists', () => {
  assert.equal(l.cardHref('t:415183'), '/card/t:415183');
  assert.equal(l.cardHref('j:OP09-119_p2'), '/card/j:OP09-119_p2');
  assert.equal(l.cardHref('m:my card/1'), '/card/m:my%20card%2F1');                              // never a second "/" or a space
  assert.equal(l.setHref({ id: '23589', code: 'OP09' }), '/set/OP09');
  assert.equal(l.setHref({ id: '24967', code: 'OP19 RE' }), '/set/24967');                       // a code with a space isn't an address
  assert.equal(l.setHref({ id: 'jp-OP09', code: 'OP09' }), '/set/jp-OP09');                      // a Japanese set never borrows the English one's
  assert.equal(l.setHref({ id: 'mine:Binder', code: '' }), '/set/mine:Binder');
  assert.equal(l.setHref('23589'), '/set/23589');
});
test('every set link opens its own set (today’s catalogue)', () => {
  const cat = JSON.parse(fs.readFileSync(new URL('../../../market_catalog.json', import.meta.url), 'utf8'));
  const { setIdOf } = new Function(cut(read('setlink.js'), 'const tidy', '// "released') + ';return { setIdOf };')();
  cat.byId = Object.fromEntries(cat.sets.map(x => [x.id, x]));
  let byCode = 0;
  for (const set of cat.sets) {
    const asked = decodeURIComponent(l.setHref(set).slice(5));
    assert.equal(setIdOf(cat, asked), set.id, `${set.code} (${set.id}) → ${asked}`);
    if (asked !== String(set.id)) byCode++;
  }
  assert.ok(byCode > 50, 'most sets have a plain code: ' + byCode);
});
test('new-tab clicks are left to the browser; a plain click and Alt-click are not', () => {
  assert.equal(l.browsers({ metaKey: true }), true); assert.equal(l.browsers({ ctrlKey: true }), true);
  assert.equal(l.browsers({ shiftKey: true }), true); assert.equal(l.browsers({ button: 1 }), true);
  assert.equal(l.browsers({ button: 0 }), false); assert.equal(l.browsers({ altKey: true, button: 0 }), false);
  assert.equal(l.browsers(undefined), false);                                                    // a key press or a screen reader
});

test('only the owner is told to run a database file', () => {
  const o = s.setupWords(true, '2026-11-24b.sql', 'Deal alerts'), m = s.setupWords(false, '2026-11-24b.sql', 'Deal alerts');
  assert.match(o.text, /supabase\/2026-11-24b\.sql/); assert.match(o.text, /Only you can see/);
  assert.doesNotMatch(m.title + m.text, /supabase|sql|database/i);
  assert.equal(m.title, 'Deal alerts isn’t switched on yet');
});
test('toasts and errors: the file name for the owner, plain words for a member', () => {
  assert.equal(s.needs('supabase/2026-12-02-traders.sql', 'Trade lists'), 'Trade lists isn’t switched on yet. Check back soon.');   // nobody signed in yet = not the owner
  assert.equal(s.forOwner('run x.sql', 'for now'), 'for now'); assert.equal(s.forOwner('run x.sql'), null);
  s.setOwnerCheck(() => true);
  assert.equal(s.needs('supabase/2026-12-02-traders.sql', 'Trade lists'), 'Needs one database step first: run supabase/2026-12-02-traders.sql');
  assert.equal(s.needs('2026-12-02-traders.sql'), 'Needs one database step first: run supabase/2026-12-02-traders.sql');
  assert.equal(s.forOwner('run x.sql', 'for now'), 'run x.sql');
  s.setOwnerCheck(() => false);
});
test('no page tells a member to run a database file', () => {
  // Owner-only pages may name the file outright. Everywhere else a line that names one must go through src/setup.js
  // (needs / forOwner / SetupNote) or sit behind an owner check on the same line.
  const OWNER = new Set(['app/stats.jsx', 'app/picks.jsx', 'app/sponsors.jsx', 'app/earn.jsx', 'app/owner.jsx', 'app/selling.jsx', 'src/setup.js',
    'src/glanceview.jsx']);      // the Owner dashboard's first section: only app/owner.jsx draws it, after the owner check
  const root = new URL('../../', import.meta.url), bad = [];
  for (const dir of ['app', 'app/(tabs)', 'app/card', 'app/set', 'src']) for (const f of fs.readdirSync(new URL(dir + '/', root))) {
    if (!/\.jsx?$/.test(f) || OWNER.has(dir + '/' + f)) continue;
    fs.readFileSync(new URL(dir + '/' + f, root), 'utf8').split('\n').forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '').replace(/\{\/\*.*?\*\/\}/g, '');
      if (!/supabase\/[\w.-]+\.sql|_SQL\}/.test(code) || /^\s*(export )?const \w+_SQL = /.test(code)) return;
      if (!/\b(needs|forOwner|setupWords)\(|<SetupNote |\bowner\b/.test(code)) bad.push(`${dir}/${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, []);
});
