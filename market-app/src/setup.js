// "One database step first" (30 Dec 2026). When a feature's database file hasn't been run yet, the app told whoever
// was looking to "run supabase/….sql": right for the owner, baffling for a member, and about twenty messages did it.
// The owner still gets the file's name. Everyone else is told plainly that the feature isn't switched on yet.
// No imports here, so any file can use it (src/earn.js says who the owner is once the account's plan has loaded).
let isOwner = () => false;
export const setOwnerCheck = f => { isOwner = f; };

const fileOf = f => String(f || '').replace(/^supabase\//, '');
export const setupWords = (owner, file, what = 'This') => (owner
  ? { title: 'One database step first', text: `Run supabase/${fileOf(file)} in Supabase › SQL Editor, then come back. Only you can see this note.` }
  : { title: `${what} isn’t switched on yet`, text: 'It’s on the way, and there’s nothing you need to do. Check back soon.' });

// one line, for a toast or an error: needs('2026-12-02-traders.sql', 'Trade lists')
export const needs = (file, what = 'This') => (isOwner() ? `Needs one database step first: run supabase/${fileOf(file)}` : `${what} isn’t switched on yet. Check back soon.`);
// a line only the owner should read, and what a member reads in its place (or nothing)
export const forOwner = (ownerText, memberText = null) => (isOwner() ? ownerText : memberText);
