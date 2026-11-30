// "Terminal" look (1 Dec 2026): neutral near-black, thin lines instead of boxes, Geist type, tabular figures.
// Lime is the brand colour and only marks the main action (primary buttons) and the logo; everything that
// used to be lime for emphasis (links, selected chips, "You own", progress) is now plain white.
const dark = {
  bg: '#0b0c0c', panel: '#121313', soft: '#181a19', raise: '#202221', ink: '#ededeb', mute: '#8b918d', line: '#1d201e', edge: '#2c2f2d',
  accent: '#ededeb', accentDim: 'rgba(237,237,235,0.08)', onAccent: '#0b0c0c',
  brand: '#c6f432', onBrand: '#0b0c0c',
  gold: '#e2c46b', red: '#ff7a6b', band: '#0b0c0c', link: '#ededeb',
  paper: '#f2f5f0', paperInk: '#0b0c0c', paperMute: '#5b655d', paperLine: '#d9ded6',
  up: '#4fd18b', down: '#ff7a6b', upDim: 'rgba(79,209,139,0.12)', downDim: 'rgba(255,122,107,0.12)', hi: '#181a19',
};

// One family (Geist) in three weights, plus Geist Mono for card numbers and price changes.
// The old names stay so screens didn't need renaming; nothing is heavier than SemiBold.
export const F = {
  head: 'Geist_600SemiBold',
  headMed: 'Geist_500Medium',
  serif: 'Geist_600SemiBold',
  serifIt: 'Geist_500Medium',
  text: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semi: 'Geist_600SemiBold',
  bold: 'Geist_600SemiBold',
  mono: 'GeistMono_500Medium',
};

// Type scale: every size in the app snaps to one of these, so text settles into a few clear steps
// instead of twenty near-identical ones (11.5, 12, 12.5, 13, 13.5…).
const SCALE = [11, 12, 13, 15, 17, 20, 24, 28, 34, 42, 50];
export function snap(size) {
  if (!size) return 15;
  let best = SCALE[0];
  for (const s of SCALE) if (Math.abs(s - size) < Math.abs(best - size) || (Math.abs(s - size) === Math.abs(best - size) && s > best)) best = s;
  return size > 50 ? size : best;
}

export const R = { sm: 6, md: 8, lg: 12 };

export function useTheme() {
  return dark;
}
