// Binder quick actions (26 Nov 2026): one menu for a binder, the same everywhere —
// long-press a binder cover or tap its ⋯, or the ⋯ inside a binder. Delete is instant with Undo, no "are you sure".
import React from 'react';
import { router } from 'expo-router';
import { Sheet, MenuItem } from './ui';
import { toast } from './toast';
import { haptic } from './haptic';
import { FREE_BINDERS, useBinders } from './binders';
import { ProTag, goPro } from './buy';
import { lockedNow } from './earn';
import { binderScanOn } from './soon';
import { useTradeList } from './tradelist';

export function useBinderActions() {
  const bs = useBinders();
  const fail = e => toast(e?.message || String(e));
  return {
    async del(b, after) {
      try {
        const gone = await bs.remove(b.id); haptic('warn'); after?.();
        toast(`Deleted “${b.name}”. Your cards are untouched.`, { action: { label: 'Undo', onPress: () => bs.save(gone).catch(fail) } });
      } catch (e) { fail(e); }
    },
    async dup(b) {
      if (lockedNow() && bs.binders.length >= FREE_BINDERS) { goPro('binders'); return; }   // free accounts: FREE_BINDERS binders
      try {
        const { id, position, ...rest } = b;
        const x = await bs.create({ ...rest, name: `${b.name} copy` }); haptic();
        toast(`Made “${x.name}”`, { action: { label: 'Open', onPress: () => router.push({ pathname: '/binder/[id]', params: { id: x.id } }) } });
      } catch (e) { fail(e); }
    },
    async top(b) {
      try { await bs.moveTop(b.id); haptic(); toast(`“${b.name}” is now first`); } catch (e) { fail(e); }
    },
  };
}

// inside: shown from within the binder (hides "Open", adds Arrange)
// extra: more items from the binder screen ({ icon, label, sub, pro, run })
export function BinderMenu({ b, onClose, inside, onCustomise, onArrange, onAdd, extra }) {
  const a = useBinderActions();
  const tl = useTradeList();
  if (!b) return null;
  const go = f => () => { onClose(); f(); };
  const kind = b.source?.kind || 'pick';
  // 18 Dec 2026: a binder goes on (or off) your trade list from its own menu. Whole-set binders can't: they hold
  // cards you don't own. Being findable in search stays your own switch in My trade QR.
  const canTrade = kind !== 'set' && tl.status === 'ok';
  const onTrade = !!tl.row?.binders.includes(b.id);
  const flipTrade = async () => {
    const row = tl.row;
    try {
      if (onTrade) { await tl.save({ binders: row.binders.filter(x => x !== b.id) }); toast(`“${b.name}” is off your trade list`); return; }
      await tl.save({ binders: [...new Set([...(row?.binders || []), b.id])], live: true }); haptic();
      toast(row?.listed ? `“${b.name}” is up for trade` : `“${b.name}” is on your trade list. To let people find it in search, switch that on.`,
        { action: { label: row?.listed ? 'Trade list' : 'Switch on', onPress: () => router.push('/tradeqr') } });
    } catch (e) { toast(e?.message || String(e)); }
  };
  return (
    <Sheet open onClose={onClose} title={b.name}>
      {!inside ? <MenuItem icon="book-outline" label="Open" onPress={go(() => router.push({ pathname: '/binder/[id]', params: { id: b.id } }))} /> : null}
      {inside && onAdd && kind !== 'set' ? <MenuItem icon="add-circle-outline" label="Add cards" onPress={go(onAdd)} /> : null}
      {inside && binderScanOn() ? <MenuItem icon="camera-outline" label="Scan a page" sub="One photo of a binder page adds every card" onPress={go(() => router.push({ pathname: '/binderscan', params: { binder: b.id } }))} /> : null}
      {inside && onArrange && kind !== 'set' ? <MenuItem icon="swap-horizontal" label="Arrange or remove cards" sub="Tap the − on a card to take it out" onPress={go(onArrange)} /> : null}
      {(extra || []).map(x => <MenuItem key={x.label} icon={x.icon} label={x.label} sub={x.sub} right={x.pro ? <ProTag /> : null} onPress={go(x.run)} />)}
      {canTrade ? <MenuItem icon="repeat-outline" label={onTrade ? 'Take off your trade list' : 'Put up for trade'}
        sub={onTrade ? 'People can see these cards on your trade list' : 'Its cards go on your trade list, for trade requests'} onPress={go(flipTrade)} /> : null}
      <MenuItem icon="options-outline" label="Customise" sub="Name, colour, page size, where cards come from" onPress={go(() => (onCustomise ? onCustomise() : router.push({ pathname: '/binder/[id]', params: { id: b.id, edit: '1' } })))} />
      <MenuItem icon="copy-outline" label="Duplicate" onPress={go(() => a.dup(b))} />
      {!inside ? <MenuItem icon="arrow-up-circle-outline" label="Move to top" onPress={go(() => a.top(b))} /> : null}
      <MenuItem icon="trash-outline" label="Delete binder" sub="Your collection isn’t changed" danger onPress={go(() => a.del(b, inside ? () => router.back() : null))} />
    </Sheet>
  );
}
