// Website stand-ins for src/camera.native.jsx: the website's scanner uses <video> and tesseract.js instead.
export const appCamera = false;
export const canRead = false;
export const useCameraPermissions = () => [null, async () => null];
export const AppCamera = () => null;
export async function readRegion() { return ''; }
export async function readSnap() { return ''; }
export async function pickPicture() { return null; }
export const forget = () => {};
