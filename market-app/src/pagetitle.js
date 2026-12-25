// The browser tab's name for each page (25 Dec 2026). Every page said just "OneMate", so tabs, history and bookmarks
// couldn't be told apart. build-web.sh reads the same list to give each of these pages a file of its own.
import PAGES from './pagetitles.json';

export function pageTitle(path) {
  const p = '/' + String(path || '').split('/').filter(Boolean).join('/');
  const t = PAGES[p] && PAGES[p][0];
  return !t ? 'OneMate' : t.startsWith('OneMate') ? t : `${t} · OneMate`;
}
