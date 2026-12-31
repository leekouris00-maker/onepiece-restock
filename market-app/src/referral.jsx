// Refer a friend (5 Dec 2026). Your invite link is onemate.au/?ref=CODE. Opening it saves the code on that
// phone; when a new account (made within 7 days) signs in, the code is sent once (claim_referral). Points
// come from the database when the friend has checked in on 3 different days: you 200, them 100 (both at
// your plan's earn rate). Needs supabase/2026-12-05-referrals.sql; until then the panel says so.
import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { supabase, useData } from './data';
import { useTheme } from './theme';
import { Button, Panel, T } from './ui';
import { getPref, setPref } from './prefs';
import { siteBase } from './ocr';
import { sendLink, ShareSheet } from './share';
import { toast } from './toast';
import { withPro } from './points';
import { usePoints } from './points';
import { forOwner } from './setup';

export const REF_INVITER = 200, REF_FRIEND = 100, REF_DAYS = 3;
export const refUrl = code => siteBase() + '?ref=' + code;
const notSetUp = e => /my_referral|claim_referral|does not exist|schema cache/i.test(String(e && (e.message || e)));

// Root layout: keep ?ref=CODE from the link, then hand it in once someone is signed in
export function useReferralCapture() {
  const d = useData();
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof location === 'undefined') return;
    const code = new URLSearchParams(location.search).get('ref');
    if (code && /^[A-Za-z0-9]{4,12}$/.test(code)) setPref('refCode', code.toUpperCase());
  }, []);
  useEffect(() => {
    if (!d.session || !supabase) return;
    getPref('refCode', null).then(async code => {
      if (!code) return;
      const r = await supabase.rpc('claim_referral', { ref_code: code });
      if (r.error && notSetUp(r.error)) return;            // try again once the database step is done
      setPref('refCode', null);
      if (r.data && r.data.ok) toast(`Joined with a friend’s invite: check in on ${REF_DAYS} days and you both get points`);
    });
  }, [d.session]);
}

export function useMyReferral(on) {
  const [r, setR] = useState(null), [err, setErr] = useState('');
  useEffect(() => {
    if (!on || !supabase) return;
    supabase.rpc('my_referral').then(x => { if (x.error) setErr(notSetUp(x.error) ? 'NOT_SET_UP' : x.error.message); else setR(x.data); });
  }, [on]);
  return { r, err };
}

// Daily log: Share your collection + Refer a friend
export function ShareAndRefer({ e = n => n }) {
  const d = useData(), c = useTheme(), pts = usePoints();
  const { r, err } = useMyReferral(!!d.session);
  const [sharing, setSharing] = useState(false);
  return (
    <>
      <Panel title="Share your collection">
        <T mute size={13.5}>Send a read-only link to one group of your cards: names, versions and today’s prices. Never what you paid or your notes.</T>
        <Button ghost icon="share-outline" onPress={() => (d.session ? setSharing(true) : toast('Sign in to share your collection'))}>Share a group</Button>
      </Panel>
      <Panel title="Invite a crewmate" right={<T w="semi" size={13.5} style={{ color: c.accent }}>+{e(REF_INVITER)}</T>}>
        {/* 12 Dec 2026: clearer amounts. Each person is paid at their own plan's rate; the database caps you at 10 rewarded friends a month */}
        <T mute size={13.5}>{`Send your invite link (it’s also on posters and groups you share). When your friend makes an account and checks in on ${REF_DAYS} different days, you get +${e(REF_INVITER)} points${withPro(pts, REF_INVITER)} and they get ${REF_FRIEND} points at their plan’s rate. Free and Pro members can both invite, up to 10 friends a month.`}</T>
        {!d.session ? <T mute size={13}>Sign in to get your invite link.</T>
          : err === 'NOT_SET_UP' ? <T mute size={13}>{forOwner('Invites switch on once supabase/2026-12-05-referrals.sql has been run.', 'Invites aren’t switched on yet. Check back soon.')}</T>
          : err ? <T size={13} style={{ color: c.down }}>{err}</T>
          : r ? <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T mono size={13} style={{ flex: 1 }} numberOfLines={1}>{refUrl(r.code).replace(/^https?:\/\//, '')}</T>
                <Button icon="paper-plane-outline" onPress={() => sendLink(refUrl(r.code), 'Join me on OneMate')}>Invite</Button>
              </View>
              <T mute size={12.5}>{r.joined ? `${r.joined} joined · ${r.rewarded} checked in ${REF_DAYS} days` : 'Nobody has joined with your link yet.'}</T>
            </> : <T mute size={13}>Getting your link…</T>}
      </Panel>
      <ShareSheet open={sharing} onClose={() => setSharing(false)} />
    </>
  );
}
