// "Captain's cabin" (trying 5 Dec 2026, to suit the wooden wheel logo), on the Terminal layout (1 Dec): dark
// stained-wood brown, cream text, thin lines instead of boxes, Geist type, tabular figures. Brass is the brand colour
// and marks the main action (the ring on primary buttons and Scan); up/down stay green/red.
// The previous "Grand Line navy" values: bg #0a1020 panel #111a2e soft #17223a raise #1e2a45 ink #e8eef8 brand #46d6c7.
const dark = {
  bg: '#16100b', panel: '#1f1710', soft: '#2a1f15', raise: '#35281b', ink: '#f3e6d3', mute: '#b09a80', line: '#2a1f15', edge: '#3e2f20',
  accent: '#f3e6d3', accentDim: 'rgba(243,230,211,0.08)', onAccent: '#16100b',
  brand: '#e2b23f', onBrand: '#2a1a04',
  ring: ['#f2c75c', '#e2a23f', '#c9783a'],     // the main-action ring (buttons, Scan), brass to copper
  dim: '#7d6a55',                               // the cents in big money figures
  label: '#d8c6ad', tabIcon: '#a8927a',         // round-button labels, inactive tab icons
  gold: '#e8b85c', red: '#ff7a6b', band: '#16100b', link: '#f3e6d3',
  paper: '#f6efe4', paperInk: '#16100b', paperMute: '#6b5a48', paperLine: '#e2d6c4',
  up: '#5ee39a', down: '#ff7a6b', upDim: 'rgba(94,227,154,0.12)', downDim: 'rgba(255,122,107,0.12)', hi: '#2a1f15',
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
