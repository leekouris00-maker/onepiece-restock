// The bounty ranks' pictures (27 Dec 2026): a struck-metal naval medal and an engraved name plate for each rank. Our own
// designs, drawn by scripts/rankart. medal 264 px (lists and the poster), large 600 px (the rank's own sheet and the
// rank-up screen), locked 168 px (unpolished, for ranks not reached yet), plate 1266 × 198 (the poster).
import { Asset } from 'expo-asset';

export const RANK_ART = {
  rookie: { medal: require('../assets/ranks/rookie.webp'), large: require('../assets/ranks/rookie_large.webp'), locked: require('../assets/ranks/rookie_locked.webp'), plate: require('../assets/ranks/rookie_plate.webp') },
  supernova: { medal: require('../assets/ranks/supernova.webp'), large: require('../assets/ranks/supernova_large.webp'), locked: require('../assets/ranks/supernova_locked.webp'), plate: require('../assets/ranks/supernova_plate.webp') },
  worstgen: { medal: require('../assets/ranks/worstgen.webp'), large: require('../assets/ranks/worstgen_large.webp'), locked: require('../assets/ranks/worstgen_locked.webp'), plate: require('../assets/ranks/worstgen_plate.webp') },
  warlord: { medal: require('../assets/ranks/warlord.webp'), large: require('../assets/ranks/warlord_large.webp'), locked: require('../assets/ranks/warlord_locked.webp'), plate: require('../assets/ranks/warlord_plate.webp') },
  emperor: { medal: require('../assets/ranks/emperor.webp'), large: require('../assets/ranks/emperor_large.webp'), locked: require('../assets/ranks/emperor_locked.webp'), plate: require('../assets/ranks/emperor_plate.webp') },
  king: { medal: require('../assets/ranks/king.webp'), large: require('../assets/ranks/king_large.webp'), locked: require('../assets/ranks/king_locked.webp'), plate: require('../assets/ranks/king_plate.webp') },
};
const uri = m => Asset.fromModule(m).uri;
// addresses for the poster's canvas
export const rankArtUrls = id => { try { const a = RANK_ART[id]; return a ? { medal: uri(a.medal), plate: uri(a.plate) } : null; } catch { return null; } };
