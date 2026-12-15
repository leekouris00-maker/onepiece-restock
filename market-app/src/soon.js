// Features that are built but not switched on for everyone yet (Dec 2026). The owner still sees them, to test.
import { ownerNow } from './earn';

// Scan a binder page: off at launch (8 Dec 2026). On Lee's real photos (cards in toploaders, holo glare,
// 9 per photo) the card numbers are too small to read reliably. Set true to bring every way in back.
// 15 Dec 2026 (Lee): it is not a Pro feature and the Pro page no longer mentions it. Before switching it on, decide
// whether it's free or Pro; for Pro, add it back to PRO_PERKS (src/earn.js) and lock it in app/scan.jsx and app/binderscan.jsx.
export const BINDER_SCAN_LIVE = false;
// Store restocks: off at launch (7–8 Dec 2026) while the restock bot isn't working yet. Market › Restocks
// shows "coming soon" (the owner can still open the feed), Home's Today strip has no restock tile, and the
// Pro perk is marked coming soon. Set true to bring it all back.
export const RESTOCKS_LIVE = false;

export const binderScanOn = () => BINDER_SCAN_LIVE || ownerNow();
