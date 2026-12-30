// Real links on the website (30 Dec 2026). Every card, set and menu row used to be a button that changed the page
// from code, and the five main tabs held no link at all. So Google had nothing to follow from one page to the next,
// and nobody could open a card in a new tab, or hold one to copy or share its address.
//
//   <Pressable {...cardLink(k)} …>      a card page
//   <Pressable {...setLink(set)} …>     a set page
//   <Pressable {...link('/tools')} …>   any page with a fixed address
//
// On the website the row becomes a link with that address: a plain tap or click moves inside the app exactly as
// before (no page load); Ctrl/⌘/Shift-click, a middle click and "open in new tab" are left to the browser.
// In the iPhone and Android apps nothing changes: it is the same button.
//
// Put it AFTER accessibilityRole="button" on the same element, so the website says "link".
// Not for rows with something else to tap inside them, or with their own hold-down menu.
import { Platform } from 'react-native';
import { router } from 'expo-router';

const web = Platform.OS === 'web';
const seg = s => encodeURIComponent(String(s)).replace(/%3A/gi, ':').replace(/%2C/gi, ',');

// the addresses the sitemap lists (data_publish.py): /card/t:12345, and /set/OP09 for a set with a plain code
export const cardHref = k => '/card/' + seg(k);
export function setHref(set) {
  const id = String((set && set.id) ?? set ?? '');
  const code = set && set.code;
  const plain = code && /^[A-Za-z0-9-]+$/.test(code) && !id.startsWith('jp') && !id.startsWith('mine:') && !set.jp;
  return '/set/' + seg(plain ? code : id);
}

// which presses are the browser's own (new tab, new window). Alt-click ("download this link") stays switched off.
export const browsers = e => !!e && (e.metaKey || e.ctrlKey || e.shiftKey || (e.button != null && e.button !== 0));

export function link(href, go) {
  const open = go || (() => router.push(href));
  if (!web || !href) return { onPress: open };
  return {
    href,
    accessibilityRole: 'link',
    dataSet: { nav: '' },
    onPress: e => {
      if (browsers(e)) return;
      if (e && e.preventDefault) e.preventDefault();
      open(e);
    },
  };
}
export const cardLink = (k, go) => link(k ? cardHref(k) : null, go || (() => router.push({ pathname: '/card/[k]', params: { k } })));
// a set opens at the address its link shows (/set/OP09, which the set page reads as well as the set's own id)
export const setLink = (set, go) => link(set ? setHref(set) : null, go || (() => router.push(setHref(set))));

// Once, for the whole website. A link in the app must never load the page afresh on a plain click, even when the
// click landed on a button inside it (that button's own press stops there, and the browser would then follow the
// link). And a link must not be picked up and dragged: rows of cards scroll by dragging with the mouse.
if (web && typeof window !== 'undefined' && window.addEventListener) {
  const inNav = t => (t && t.closest ? t.closest('a[data-nav]') : null);
  window.addEventListener('click', e => { if (!e.defaultPrevented && !browsers(e) && inNav(e.target)) e.preventDefault(); });
  window.addEventListener('dragstart', e => { if (inNav(e.target)) e.preventDefault(); });
}
