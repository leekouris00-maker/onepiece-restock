// A button that stays "on" (a filter chip, a chosen poster look): what a screen reader is told.
// Websites call it "pressed", phones call it "selected". Tabs use aria-selected and radios aria-checked, the same on both.
// (30 Dec 2026: accessibilityState did all of this, but React Native for Web leaves it out, so the website never said
// which chip, tab or section was on. The aria- names work in both.)
import { Platform } from 'react-native';
export const pressed = on => (on == null ? null : Platform.OS === 'web' ? { 'aria-pressed': !!on } : { 'aria-selected': !!on });
