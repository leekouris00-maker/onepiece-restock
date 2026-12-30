// Every deal found for your deal alerts, newest first. Tap to open the listing on eBay.
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useData } from '../src/data';
import { EmptyState, Info, Note, Panel, SignInFirst, T } from '../src/ui';
import { Screen } from '../src/screen';
import { DealRow, useDeals } from '../src/deals';
import { toast } from '../src/toast';
import { usePlan } from '../src/earn';
import { ProNote } from '../src/buy';
import { SetupNote } from '../src/setupnote';

export default function Deals() {
  const d = useData();
  const { list, err, reload, setList } = useDeals();
  // Deals can't be put back once deleted (only the server adds them), so hide it now and delete it after the Undo has passed
  const dismiss = x => {
    let undone = false;
    setList(l => l.filter(y => y.item_id !== x.item_id));
    toast('Deal dismissed', { action: { label: 'Undo', onPress: () => { undone = true; setList(l => (l.some(y => y.item_id === x.item_id) ? l : [x, ...l])); } } });
    setTimeout(() => { if (!undone) d.dismissDeal(x.item_id).catch(e => toast(e.message)); }, 30500);
  };
  const n = d.favs.filter(f => f.deal_below != null).length;
  const plan = usePlan(d.session);
  return (
    <Screen max={820} onRefresh={reload}>
      <T mute size={13.5}>Saved eBay AU matches. Prices and availability can change.</T>
      <Info label="How deal alerts work" title="How deal alerts work" style={{ marginTop: 4 }}>On a numbered single, choose Price alert and set your maximum including postage. New alerts check the printing against the listing photo, the stated language and your condition preference. Checks run about every two hours. Enable notifications on supported devices. Older matches may have been selected by number alone. Check condition and final cost on eBay.</Info>
      {d.configured && d.authReady && !d.session ? <SignInFirst icon="pricetag-outline" title="Sign in to use deal alerts">Choose the most you’d pay for a card, postage included. When an Australian eBay seller lists it at or under that, the listing is saved here.</SignInFirst> : null}
      {d.session && plan.live && !plan.pro ? <ProNote style={{ marginTop: 12 }}>eBay deal alerts are part of Pro. Your deal prices are kept and start working when you join.</ProNote> : null}
      {err === 'NOT_SET_UP' ? <SetupNote file="2026-11-24b.sql" what="Deal alerts" style={{ marginTop: 12 }} /> : err ? <Note tone="warn" style={{ marginTop: 12 }}>{err}</Note> : null}
      {n ? <T size={13} w="semi" style={{ marginTop: 12 }}>{`${n} card${n === 1 ? '' : 's'} with a deal price`}</T> : null}
      {list && !list.length && !err ? (n
        ? <EmptyState icon="pricetag-outline" title="No deals right now">They appear here when someone lists one of your cards at or under your price.</EmptyState>
        : <EmptyState icon="pricetag-outline" title="No deal prices set yet" action="Set a deal price" actionIcon="star-outline" onAction={() => router.push('/watchlist')}>Pick a card from your watchlist, set the price you’d pay, and matching eBay AU listings show up here.</EmptyState>) : null}
      {list && list.length ? <Panel style={{ marginTop: 12, gap: 2 }}>{list.map(x => <DealRow key={x.item_id} x={x} onDismiss={dismiss} />)}</Panel> : null}
    </Screen>
  );
}
