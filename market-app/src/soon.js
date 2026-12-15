// Features that are built but not switched on for everyone yet (Dec 2026). The owner still sees them, to test.
import { Platform } from 'react-native';
import { ownerNow } from './earn';

// Scan a binder page: off at launch (8 Dec 2026). On Lee's real photos (cards in toploaders, holo glare,
// 9 per photo) the card numbers are too small to read reliably. Set true to bring every way in back.
export const BINDER_SCAN_LIVE = false;
// Store restocks: off at launch (7–8 Dec 2026) while the restock bot isn't working yet. Market › Restocks
// shows "coming soon" (the owner can still open the feed), Home's Today strip has no restock tile, and the
// Pro perk is marked coming soon. Set true to bring it all back.
export const RESTOCKS_LIVE = false;

// "Coming soon" labels are for the website only: the App Store refuses apps that show unfinished parts (guideline 2.1 / 2.2),
// so the phone app leaves these features out until they're switched on (15 Dec 2026).
export const SHOW_SOON = Platform.OS === 'web';

// Not in the phone app yet: its reader is the website's (tesseract in the browser)
export const binderScanOn = () => Platform.OS === 'web' && (BINDER_SCAN_LIVE || ownerNow());
