// Website versions of the phone-app helpers in src/device.native.js. The website keeps its own
// browser code (src/csv.js, src/share.jsx, app/poster.jsx, src/haptic.js), so these are only used by the app.
export const isApp = false;

export async function copyText(text) {
  await navigator.clipboard.writeText(String(text));
  return true;
}
export async function shareLink() { return false; }
export async function shareFile() { return false; }
export async function pickTextFile() { return null; }
export async function shareView() { return false; }
export function tap() {}
