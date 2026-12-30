// The browser tab's name for each page (25 Dec 2026). Every page said just "OneMate", so tabs, history and bookmarks
// couldn't be told apart. build-web.sh reads the same list to give each of these pages a file of its own.
//
// 30 Dec 2026: pages that can't be in a list name themselves once they know what they show: a card ("Sabo OP13-120 ·
// A$42.10"), a set, and Market's tabs (Meta, Winning decks, Promos; /meta and /decks open inside Market, so both used
// to say "Market"). Until then all 13,000 card pages said just "OneMate", and would have swapped the name the
// Cloudflare worker gives a shared card link back to "OneMate" as soon as the app started.
import { useEffect } from 'react';
import PAGES from './pagetitles.json';

const named = {};          // path -> the name its page gave itself
const part = s => { try { return decodeURIComponent(s); } catch { return s; } };
// '/card/t%3A123/' and 'card/t:123' are the same page
export const pathKey = path => '/' + String(path || '').split(/[?#]/)[0].split('/').filter(Boolean).map(part).join('/');

export function pageTitle(path) {
  const p = pathKey(path);
  const t = named[p] || (PAGES[p] && PAGES[p][0]);
  return !t ? 'OneMate' : t.includes('OneMate') ? t : `${t} · OneMate`;
}

// What one of the fixed pages is called (Market's tabs borrow the names of /meta, /decks and /promos)
export const fixedTitle = path => (PAGES[path] && PAGES[path][0]) || null;

// (own functions so the tests can run them without a browser)
export function nameCard(name, num, price) {
  const n = String(name || '').trim();
  if (!n) return null;
  return n + (num && !n.includes(num) ? ' ' + num : '') + (price && price !== '–' ? ' · ' + price : '');
}
export const nameSet = name => (name ? `${name} · One Piece card prices` : null);
export function claim(path, title) {
  const p = pathKey(path);
  if (title) named[p] = title; else delete named[p];
  return p;
}

// For a page: usePageTitle('/card/' + k, 'Sabo OP13-120 · A$42.10'). The name stays for as long as the page is open,
// and the tab changes straight away when this is the page in front (a card opened over Market must not rename Market).
export function usePageTitle(path, title) {
  useEffect(() => {
    if (!path || !title) return undefined;
    const p = claim(path, title);
    if (typeof document !== 'undefined' && typeof location !== 'undefined' && pathKey(location.pathname) === p) document.title = pageTitle(p);
    return () => {
      if (named[p] !== title) return;
      delete named[p];
      if (typeof document !== 'undefined' && typeof location !== 'undefined' && pathKey(location.pathname) === p) document.title = pageTitle(p);
    };
  }, [path, title]);
}
