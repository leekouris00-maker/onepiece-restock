// Features that are built but not switched on for everyone yet (Dec 2026). The owner still sees them, to test.
import { ownerNow } from './earn';

// Scan a binder page: off at launch (8 Dec 2026). On Lee's real photos (cards in toploaders, holo glare,
// 9 per photo) the card numbers are too small to read reliably. Set true to bring every way in back.
export const BINDER_SCAN_LIVE = false;
export const binderScanOn = () => BINDER_SCAN_LIVE || ownerNow();
