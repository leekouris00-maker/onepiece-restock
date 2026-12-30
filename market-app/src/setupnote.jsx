// The boxed version of src/setup.js, for a page: <SetupNote file="2026-11-24b.sql" what="Deal alerts" />
import React from 'react';
import { useData } from './data';
import { usePlan } from './earn';
import { Note } from './ui';
import { setupWords } from './setup';

export function SetupNote({ file, what, style }) {
  const d = useData(), plan = usePlan(d.session);
  const w = setupWords(plan.owner, file, what);
  return <Note tone={plan.owner ? 'warn' : undefined} title={w.title} style={style}>{w.text}</Note>;
}
