// "Grand Line navy" (chosen 5 Dec 2026), on the Terminal layout (1 Dec): deep navy, thin lines instead of boxes,
// Geist type, tabular figures. Sea-teal is the brand colour and only marks the main action (the ring on primary
// buttons and Scan) and the logo; emphasis is plain light text. Up/down stay green/red.
const dark = {
  bg: '#0a1020', panel: '#111a2e', soft: '#17223a', raise: '#1e2a45', ink: '#e8eef8', mute: '#8d9bb3', line: '#1a2540', edge: '#2a3756',
  accent: '#e8eef8', accentDim: 'rgba(232,238,248,0.08)', onAccent: '#0a1020',
  brand: '#46d6c7', onBrand: '#0a1020',
  ring: ['#46d6c7', '#40aee6', '#3b82f6'],     // the main-action ring (buttons, Scan), sea-teal to blue
  dim: '#5d6b85',                               // the cents in big money figures
  label: '#b4c0d4', tabIcon: '#9aa7bd',         // round-button labels, inactive tab icons
  gold: '#e8b85c', red: '#ff7a6b', band: '#0a1020', link: '#e8eef8',
  paper: '#f2f5f0', paperInk: '#0a1020', paperMute: '#5b655d', paperLine: '#d9ded6',
  up: '#5ee39a', down: '#ff7a6b', upDim: 'rgba(94,227,154,0.12)', downDim: 'rgba(255,122,107,0.12)', hi: '#17223a',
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
