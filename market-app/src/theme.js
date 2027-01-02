// "Plain" (5 Dec 2026, after trying Captain's cabin brown): a simple neutral near-black so the wooden wheel logo is
// the colour, on the Terminal layout (1 Dec): thin lines instead of boxes, Geist type, tabular figures. Brass is the
// brand colour and marks the main action (the ring on primary buttons and Scan); up/down stay green/red.
// Captain's cabin values: bg #16100b panel #1f1710 soft #2a1f15 raise #35281b ink #f3e6d3 mute #b09a80.
// The previous "Grand Line navy" values: bg #0a1020 panel #111a2e soft #17223a raise #1e2a45 ink #e8eef8 brand #46d6c7.
// Premium tokens (15 Dec 2026, claude/premium-visual-audit-2026-12-15.md): the same near-black + brass, with the greys
// warmed a touch so they sit with the brass, wider steps between surfaces (page -> panel -> raised -> overlay), and
// one job per colour: brass = the one main action on a screen and Pro; green/red = gains/losses; white is not an action.
// The old names (bg, panel, soft, raise, ink, mute, line, edge...) stay, so no screen needed renaming.
// Previous "Plain" values: bg #0c0c0d panel #141416 soft #1c1c1f raise #26262a ink #f2f2f0 mute #9c9ca2 line #1f1f22 edge #303035.
// Depth (2 Jan 2027, "premium finish"): light falls from above. A panel has a faint sheen at its top edge, a main button is
// brass that catches the light, a text box is a well cut into the page. One helper, because the website and the iPhone app
// name the same style differently.
const WEB = typeof document !== 'undefined';
export const sheen = css => (WEB ? { backgroundImage: css } : { experimental_backgroundImage: css });
export const METAL = {
  rest: sheen('linear-gradient(180deg, #f0c861 0%, #e0b040 48%, #d3a034 100%)'), hover: sheen('linear-gradient(180deg, #f8d880 0%, #eabb4c 48%, #dcaa3c 100%)'), down: sheen('linear-gradient(180deg, #cf9d33 0%, #c8962e 100%)'),
  edge: 'inset 0 1px 0 rgba(255,246,214,0.55), inset 0 -1px 0 rgba(96,62,0,0.35), 0 1px 2px rgba(0,0,0,0.5), 0 6px 18px rgba(226,178,63,0.10)',
};
export const RAISED = 'inset 0 1px 0 rgba(255,250,240,0.09), 0 1px 2px rgba(0,0,0,0.4)';
export const WELL = 'inset 0 1px 2px rgba(0,0,0,0.55)';
const dark = {
  inset: '#060605', bg: '#0a0a09', panel: '#151513', soft: '#1f1f1c', raise: '#2a2a26',
  ink: '#f4f2ed', mute: '#aba89f', faint: '#85827a', off: '#5a5852',
  line: '#23231f', edge: '#33332e', strong: '#4a4a43',
  accent: '#f4f2ed', accentDim: 'rgba(244,242,237,0.08)', onAccent: '#0a0a09',
  brand: '#e2b23f', brandHi: '#f3cc6a', brandLo: '#b58a2c', brandTint: 'rgba(226,178,63,0.12)', onBrand: '#1a1203',
  ring: ['#e2b23f', '#e2b23f', '#e2b23f'],      // the main-action ring (Scan, featured round buttons): now one flat brass
  dim: '#85827a',                               // the cents in big money figures (was #66666c, too faint to read: 3.4:1)
  label: '#c9c6be', tabIcon: '#a5a299',         // round-button labels, inactive tab icons
  gold: '#e8b85c', red: '#ff6a5c', band: '#0a0a09', link: '#f4f2ed',
  paper: '#f4f4f2', paperInk: '#0c0c0d', paperMute: '#5e5e63', paperLine: '#dcdcd8',
  up: '#4ccb86', down: '#ff6a5c', upDim: 'rgba(76,203,134,0.12)', downDim: 'rgba(255,106,92,0.12)', hi: '#1f1f1c',
  fill: 'rgba(255,250,240,0.055)', fillHi: 'rgba(255,250,240,0.10)',      // quiet controls (chips, menus): a wash of light, no outline
  hair: 'rgba(255,250,240,0.07)', lit: 'rgba(255,250,240,0.16)', brandHair: 'rgba(226,178,63,0.45)',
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

// Corners: tag/thumbnail, control (buttons, inputs, tiles), panel, sheet top, pill (filter chips and avatars only)
export const R = { xs: 4, sm: 6, md: 10, lg: 16, xl: 24, pill: 999 };
// The one panel look, spread into a style: {...CARD}. Lists, boxes and menus all use it, so nothing is outlined in one
// place and filled in another.
export const CARD = { borderRadius: R.lg, backgroundColor: dark.panel, borderWidth: 1, borderColor: 'rgba(255,250,240,0.055)',
  ...sheen('linear-gradient(180deg, rgba(255,250,240,0.038) 0px, rgba(255,250,240,0) 140px)'), boxShadow: 'inset 0 1px 0 rgba(255,250,240,0.045), 0 1px 2px rgba(0,0,0,0.35)' };

// Spacing: everything new sits on a 4pt grid. gutter = the page's side padding, row = a list row's height.
export const S = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 14: 56, gutter: 20, row: 64, touch: 44 };

// Type roles: [size, line height, font]. Weight rule: Regular to read, Medium for names, numbers and labels,
// SemiBold only for titles and the one hero figure on a screen.
export const TYPE = {
  display: [40, 44, 'Geist_500Medium'], priceHero: [34, 38, 'Geist_600SemiBold'], title: [24, 28, 'Geist_600SemiBold'],
  heading: [17, 22, 'Geist_600SemiBold'], body: [15, 22, 'Geist_400Regular'], bodyStrong: [15, 22, 'Geist_500Medium'],
  label: [13, 18, 'Geist_500Medium'], caption: [12, 16, 'Geist_400Regular'], overline: [11, 14, 'Geist_500Medium'], code: [12, 16, 'GeistMono_500Medium'],
};

// Motion: four durations and one pair of curves. Loops (live dot, loading shimmer) are the only things that repeat.
export const M = { fast: 120, base: 200, slow: 320, draw: 600, enter: [0.2, 0, 0, 1], exit: [0.4, 0, 1, 1] };

export function useTheme() {
  return dark;
}
