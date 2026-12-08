// The website sells Pro with Stripe (src/earn.js); in-app purchase is only in the phone app (src/iap.native.js).
export const iapApp = false;
export const iapReady = false;
export const storeName = '';
export const manageUrl = '';
export async function loadPlans() { return { monthly: null, yearly: null }; }
export async function buy() { return null; }
export async function restore() { return null; }
