import { uniquePicture } from '../src/printingSafety';
// Card scanner: point the camera at a card, read the number in its bottom-right corner (OP13-120, P-105…),
// then show every version of that card with prices and a one-tap add to the collection.
// With Pro switched on (30 Nov 2026, like Collectr): free accounts get a number of scans a month (src/scans.js)
// and Stack (bulk scanning) is Pro. Typing a number is always free.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Viewfinder } from '../src/fxkit';
import { Image, Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clean, logScanned, newId, today, track, useData } from '../src/data';
import { F, useTheme } from '../src/theme';
import { CardArt, Choice, Field, T, RoundAction } from '../src/ui';
import { decide, findCodes, mixups, nameIndex } from '../src/ocr';
import { getOld, getScanReader } from '../src/scanreader';
import { PictureMatcher, canMatch, lookAt } from '../src/cardlook';
import { versionTag } from '../src/find';
import { haptic } from '../src/haptic';
import { usePref, getPref, setPref } from '../src/prefs';
import { toast } from '../src/toast';
import { usePlan } from '../src/earn';
import { BINDER_SCAN_LIVE } from '../src/soon';
import { ProTag, goPro } from '../src/buy';
import { resetsText, spendScan, useScans } from '../src/scans';
import { AddedBar, DestPicker, Finish, baseVersion, useAutoScan } from '../src/autoscan';
import { AppCamera, appCamera, canRead, cropCard, forget, pickPicture, readRegion, readSnap, saveToPhotos, useCameraPermissions } from '../src/camera';
import { HScroll } from '../src/hscroll';
import { LANGS, inLang, langName, langOf, numbersIn, otherLang, readsNames } from '../src/scanlang';

const CARD = 63 / 88;

export default function Scan() {
  const d = useData(), c = useTheme(), ins = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const video = useRef(null), fileIn = useRef(null), stream = useRef(null), appCam = useRef(null);
  const [perm, askPerm] = useCameraPermissions();      // the phone app's camera permission (website: unused)
  const [cam, setCam] = useState('starting');          // starting | on | blocked | none
  const [reader, setReader] = useState(null);
  const [load, setLoad] = useState(0);
  const [readErr, setReadErr] = useState('');
  const [seen, setSeen] = useState('');                 // a number read once, waiting for a second read
  const [found, setFound] = useState(null);             // { code (number or card name), codes, list, also }
  const [history, setHistory] = useState([]);           // numbers found this visit
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [busyPhoto, setBusyPhoto] = useState(false);
  const [stuck, setStuck] = useState(false);            // nothing read for a while: show tips
  const [stackPref, setStack] = usePref('scanStack', false);   // stack mode: keep scanning, collect cards in a tray
  const plan = usePlan(d.session), limited = plan.live && !plan.member;   // free account while Pro is on
  const stack = stackPref && !limited;                             // bulk scanning is Pro
  const scans = useScans(d.session, plan);
  const out = !!(scans && !scans.unlimited && scans.left === 0);    // no free scans left this month
  const [limit, setLimit] = useState(null);                        // the "no scans left" sheet
  const auto = useAutoScan();                                       // Stack straight into a binder or group
  const direct = stack && !!d.session && !!auto.dest;
  const directRef = useRef(direct); directRef.current = direct;
  const [pickDest, setPickDest] = useState(false), [finish, setFinish] = useState(false);
  const [tray, setTray] = usePref('scanTray', []);         // [{ k, qty }]
  const [review, setReview] = useState(false);
  const [flash, setFlash] = useState(null);                // "Added …" banner in stack mode
  const [torch, setTorch] = useState(null);                // null = no torch on this camera, else on/off
  const stackRef = useRef(stack); stackRef.current = stack;
  const catRef = useRef(d.cat); catRef.current = d.cat;
  const cool = useRef(0);                                  // a short pause after each card goes in, to swap cards
  const lastAdd = useRef({ code: '', t: 0 });
  const paused = useRef(false);
  // Photo mode (14 Dec 2026): the camera takes pictures that go into the camera roll; live card reading stops
  // meanwhile, and each picture taken is read once (15 Dec)
  const [photoMode, setPhotoMode] = useState(false);
  const [shots, setShots] = useState(0);                   // photos saved this visit
  const [thumb, setThumb] = useState(null);                // a small copy of the last one
  const [snapping, setSnapping] = useState(false);
  const [blink, setBlink] = useState(false);               // white flash when the picture is taken
  const [pending, setPending] = useState(null);            // website: a photo waiting for a fresh tap on Save
  const camBusy = useRef(false), sharing = useRef(false), thumbRef = useRef(null);
  // Each photo is also read (15 Dec 2026): the card found in it shows bottom-left; tap it for versions and prices
  const [shotCard, setShotCard] = useState(null);          // null | { reading } | { none } | { label, codes, also, x, n }
  const shotSeq = useRef(0);
  paused.current = !!found || typing || busyPhoto || review || !!limit || out || pickDest || finish || photoMode;
  const spending = useRef(false), lastSpent = useRef({ code: '', t: 0 });
  const uid = d.session?.user?.id || null;
  const limitedRef = useRef(limited); limitedRef.current = limited;
  // a card was read by the camera or from a photo: use one scan (the same card again within a minute is free)
  const gate = useCallback(async label => {
    if (lastSpent.current.code === label && Date.now() - lastSpent.current.t < 60000) return true;
    spending.current = true;
    try {
      const r = await spendScan(uid, limitedRef.current);
      if (!r.ok) { setLimit(r); haptic('warn'); return false; }
      lastSpent.current = { code: label, t: Date.now() };
      return true;
    } finally { spending.current = false; }
  }, [uid]);

  const addToTray = useCallback((x, n = 1) => {
    setTray(t => { const cur = t || [], i = cur.findIndex(y => y.k === x.k); return i >= 0 ? cur.map((y, j) => (j === i ? { ...y, qty: y.qty + n } : y)) : [...cur, { k: x.k, qty: n }]; });
    haptic('success');
    setFlash({ text: `${x.num} · ${versionTag(d.cat, x)}`, price: x.mine ? null : x.m, id: Date.now() });
  }, [d.cat]);
  useEffect(() => { if (!flash) return undefined; const t = setTimeout(() => setFlash(f => (f && f.id === flash.id ? null : f)), 1800); return () => clearTimeout(t); }, [flash]);
  // straight into the collection
  const autoRef = useRef(auto); autoRef.current = auto;
  const autoAdd = useCallback(async x => {
    try {
      const e = await autoRef.current.add(x);
      if (!e) return;
      haptic('success');
      cool.current = Date.now() + 1200;
      setFlash({ text: `${x.num} · ${versionTag(d.cat, x)}`, price: x.mine ? null : x.m, to: autoRef.current.label, id: Date.now() });
    } catch (err) { toast(err.message || String(err)); }
  }, [d.cat]);

  // Where the card outline sits on screen (also used to know which part of the picture to read)
  // The language switch sits above it: on a tall screen the outline stays where it always was, on a short one it gives way
  const top = ins.top + 64, bottom = ins.bottom + 150, under = ins.top + 106 + (limited && scans && !scans.unlimited ? 36 : 0);
  const fw = Math.min(W * 0.8, (H - under - bottom) * CARD, 440), fh = fw / CARD;
  const fx = (W - fw) / 2, fy = Math.max(under, top + Math.max(0, (H - top - bottom - fh) / 2));
  const frame = useRef({});
  frame.current = { W, H, fx, fy, fw, fh };

  // card number -> catalog versions (plus your own cards)
  // 28 Dec 2026: in the language the scanner is set to (src/scanlang.js). The first time, a Stack that was already
  // set to Japanese copies counts as the choice.
  const [langPref, setLangPref] = usePref('scanLang', null);
  const lang = langPref || (auto.dest?.lang === 'JP' ? 'JP' : 'EN');
  const indexes = useMemo(() => ({ EN: numbersIn('EN', d.byNum), JP: numbersIn('JP', d.byNum, d.jpByNum, d.custom) }), [d.cat, d.custom]);
  const byNum = indexes[lang];
  const indexesRef = useRef(indexes); indexesRef.current = indexes;
  const langRef = useRef(lang); langRef.current = lang;
  const byNumRef = useRef(byNum);
  byNumRef.current = byNum;
  const names = useMemo(() => (readsNames(lang) ? nameIndex(byNum) : []), [byNum, lang]);
  const namesRef = useRef(names);
  namesRef.current = names;
  // The refs move at once, so a card shown straight after the switch is already looked up in the new language
  const setLang = useCallback(l => {
    if (l === langRef.current) return;
    langRef.current = l; byNumRef.current = indexesRef.current[l];
    lastAdd.current = { code: '', t: 0 }; unsure.current = { code: '', n: 0 };
    shotSeq.current++; setShotCard(null); setSeen('');
    setLangPref(l);
  }, [setLangPref]);

  // The camera's view of the card (the outline plus a margin), for the picture check. src: the video or a picture
  // with the outline at [vx, vy, vw, vh]; whole = true for a picture that IS the photo of the card (Library).
  const snapOf = (src, box, whole) => {
    if (!canMatch() || !src) return null;
    try {
      const fw0 = src.videoWidth || src.naturalWidth || src.width, fh0 = src.videoHeight || src.naturalHeight || src.height;
      if (!fw0 || !fh0) return null;
      const [vx, vy, vw, vh] = whole ? [0, 0, fw0, fh0] : box, pad = whole ? 0 : 0.06;
      const sx = Math.max(0, vx - vw * pad), sy = Math.max(0, vy - vh * pad), sw = Math.min(fw0 - sx, vw * (1 + 2 * pad)), sh = Math.min(fh0 - sy, vh * (1 + 2 * pad));
      // 17 Dec 2026: kept at up to 1100 px (was 640): a "WINNER" or "Pre-Release" stamp is only a few pixels high
      const k = Math.min(1, 1100 / Math.max(sw, sh)), snap = document.createElement('canvas');
      snap.width = Math.round(sw * k); snap.height = Math.round(sh * k);
      snap.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, snap.width, snap.height);
      return snap;
    } catch { return null; }
  };
  const liveSnap = () => { const v = video.current; return v && v.videoWidth ? snapOf(v, outlineIn(v.videoWidth, v.videoHeight)) : null; };
  // the other numbers a read number could really be: the ones also read, then the usual one-digit mix-ups
  const othersOf = (code, also) => [...new Set([...(also || []), ...mixups(code, byNumRef.current)])].filter(k => k !== code && byNumRef.current.has(k)).slice(0, 12).map(k => [k, byNumRef.current.get(k)]);
  // In picture mode uncertainty opens the existing version chooser.
  const checking = useRef(false), unsure = useRef({ code: '', n: 0 });
  const addByPicture = async (label, list, also, snap) => {
    checking.current = true;
    try {
      const m = snap ? await lookAt(snap, label, list, othersOf(label, also)) : { status: 'off', group: [] };
      if (m.miss && !m.other && !(unsure.current.code === label && unsure.current.n >= 1)) {
        unsure.current = { code: label, n: 1 }; lastAdd.current = { code: '', t: 0 };      // look again
        return;
      }
      unsure.current = { code: '', n: 0 };
      const from = m.other ? (byNumRef.current.get(m.other) || []) : list;
      const key = uniquePicture(m, from);
      const one = key && from.find(x => x.k === key);
      if (!one) {
        show([m.other || label], also, null, false, {
          snap, look: { ...m, status: 'unsure', group: [] }, was: m.other ? label : null,
        });
        return;
      }
      if (m.other) { lastAdd.current = { code: m.other, t: Date.now() }; picks.current[m.other] = [m.other]; remember(m.other); }
      if (one) await autoAdd(one);
    } catch {
      toast('Could not confirm the scan. Check your collection before trying again.');
    } finally { checking.current = false; }
  };

  // show the results for one number, or for several (a card name printed on more than one card).
  // more: { snap: the picture the card was read from (never the live camera for a typed number or a Library pick),
  //         look: a picture check already done, was: the number first read when the picture corrected it }
  const show = useCallback((codes, also = [], title = null, auto = false, more = {}) => {
    codes = [].concat(codes);
    const list = codes.flatMap(k => byNumRef.current.get(k) || []).sort((a, b) => (b.m ?? -1) - (a.m ?? -1));
    const label = title || codes[0];
    const snap = more.snap !== undefined ? more.snap : auto ? liveSnap() : null;
    if (auto && stackRef.current) {
      // the same card still in view isn't added again: it has to be out of sight for a moment first
      if (lastAdd.current.code === label && Date.now() - lastAdd.current.t < 2500) { lastAdd.current.t = Date.now(); return; }
      lastAdd.current = { code: label, t: Date.now() };
      const how = autoRef.current.dest?.versions;
      if (directRef.current && how === 'match' && codes.length === 1 && list.length) { addByPicture(label, list, also, snap); setSeen(''); return; }
      const one = directRef.current && how === 'match' ? null : list.length === 1 ? list[0] : directRef.current && how === 'regular' ? baseVersion(list, catRef.current) : null;
      if (one) { if (directRef.current) autoAdd(one); else addToTray(one); setSeen(''); return; }
    }
    haptic(auto ? 'success' : 'light');
    // 16 Dec 2026: the camera's view of the card, kept so the results can say which version's artwork it is.
    // 17 Dec: also checked against the number itself (one number read, not a name shared by several)
    setFound({ code: label, codes, list, also, snap, look: more.look || null, was: more.was || null, others: snap && codes.length === 1 && !more.look && !more.fixed ? othersOf(label, also) : [] });
    setSeen('');
    picks.current[label] = codes;
    remember(label);
  }, [addToTray, autoAdd]);
  const picks = useRef({});
  const remember = (label, l = langRef.current) => setHistory(h => [{ label, lang: l }, ...h.filter(x => x.label !== label || x.lang !== l)].slice(0, 12));
  const scanned = useCallback(async (codes, also = [], title = null, auto = false, more = {}) => {
    if (await gate(title || [].concat(codes)[0])) show(codes, also, title, auto, more);
  }, [gate, show]);

  // camera on, camera off when leaving. Phones stop a website's camera when you leave the page (another app, the
  // share sheet, a locked screen) and don't always start it again: on coming back the picture is played again, or
  // the camera is asked for again if the phone ended it (15 Dec 2026).
  useEffect(() => {
    if (appCamera) return undefined;                     // the phone app: see the permission effect below
    if (Platform.OS !== 'web' || !navigator.mediaDevices?.getUserMedia) { setCam('none'); return undefined; }
    let alive = true, starting = false;
    const start = () => {
      if (starting) return;
      starting = true;
      navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } })
        .then(async s => {
          if (!alive) { s.getTracks().forEach(t => t.stop()); return; }
          stream.current?.getTracks().forEach(t => t.stop());
          stream.current = s;
          const v = video.current;
          v.srcObject = s;
          v.setAttribute('playsinline', ''); v.muted = true;
          await v.play().catch(() => {});
          try { await s.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch {}
          try { const cap = s.getVideoTracks()[0].getCapabilities?.(); setTorch(cap && cap.torch ? false : null); } catch {}
          if (alive) setCam('on');
        })
        .catch(e => { if (alive) setCam(e && e.name === 'NotAllowedError' ? 'blocked' : 'none'); })
        .finally(() => { starting = false; });
    };
    const back = () => {
      if (!alive || document.visibilityState !== 'visible') return;
      const t = stream.current?.getVideoTracks()[0], v = video.current;
      if (!t) return;                                    // still starting, blocked, or no camera
      if (t.readyState === 'ended') start();
      else if (v && v.paused) v.play().catch(() => {});
    };
    start();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pageshow', back);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('pageshow', back);
      stream.current?.getTracks().forEach(t => t.stop());
    };
  }, []);

  // the phone app: ask for the camera once; 'on' once the camera view says it's ready (onReady)
  useEffect(() => {
    if (!appCamera || !perm) return;
    if (perm.granted) return;
    if (perm.canAskAgain) askPerm().then(p => { if (p && !p.granted) setCam('blocked'); }).catch(() => setCam('none'));
    else setCam('blocked');
  }, [perm]);

  // load the reader (first time ~7 MB, then kept by the browser). The phone app's reader is built in.
  useEffect(() => {
    if (appCamera) { if (canRead) setReader({ app: true }); else setReadErr('This phone can’t read text from the camera. Type the number below.'); return; }
    if (Platform.OS !== 'web') return;
    getScanReader(setLoad).then(setReader).catch(e => setReadErr(e.message || String(e)));
  }, []);

  // read loop: alternate the card's number corner and the whole outline (for close-ups)
  useEffect(() => {
    if (!reader || cam !== 'on') return undefined;
    let alive = true, n = 0, lastRead = Date.now();
    const recent = [], texts = [];
    const tick = async () => {
      if (!alive) return;
      const v = video.current;
      if (paused.current || spending.current || checking.current || Date.now() < cool.current || !v || !v.videoWidth) { lastRead = Date.now(); setTimeout(tick, 250); return; }
      try {
        const { W: cw, H: ch, fx: x, fy: y, fw: w, fh: h } = frame.current;
        const s = Math.max(cw / v.videoWidth, ch / v.videoHeight);    // video is shown "cover"
        const ox = (cw - v.videoWidth * s) / 2, oy = (ch - v.videoHeight * s) / 2;
        const vx = (x - ox) / s, vy = (y - oy) / s, vw = w / s, vh = h / s;
        let text, plain;
        if (reader.kind === 'new') {
          // a cycle of 4: the number corner alone (quickest, and best on a tilted card), the name and number together,
          // a taller corner for a card that sits small or high in the outline, and the whole lower half
          const names = readsNames(lang), look = ['corner', names ? 'both' : 'tall', names ? 'tall' : 'corner', 'low'][n++ % 4];
          plain = names && (look === 'both' || look === 'low');
          const [part, most] = look === 'corner' ? [[vx + vw * 0.55, vy + vh * 0.84, vw * 0.49, vh * 0.18], 4]
            : look === 'tall' ? [[vx + vw * 0.5, vy + vh * 0.72, vw * 0.54, vh * 0.31], 5]
            : look === 'both' ? [[vx - vw * 0.02, vy + vh * 0.8, vw * 1.06, vh * 0.23], 5] : [[vx - vw * 0.04, vy + vh * 0.5, vw * 1.08, vh * 0.55], 9];
          text = await reader.read(v, part, { card: vh, most });
          if (reader.slow) getOld().then(r => { if (alive) setReader(r); }).catch(() => {});
        } else {
          // a cycle of 4: the tight number strip, the name line (plain text), the whole outline (close-ups /
          // a card held off-centre), and the lower half (name + number when the card sits small or high)
          // a Japanese card's name can't be read here, so all four looks go for the number (capitals and digits only)
          const mode = n++ % 4;
          plain = readsNames(lang) && (mode === 1 || mode === 3);
          const [part, outH] = mode === 0 ? [[vx + vw * 0.45, vy + vh * 0.87, vw * 0.57, vh * 0.13], 300]
            : mode === 1 ? [[vx + vw * 0.05, vy + vh * 0.82, vw * 0.9, vh * 0.18], 240]
            : mode === 2 ? [[vx - vw * 0.05, vy - vh * 0.03, vw * 1.1, vh * 1.06], 1500]
            : [[vx - vw * 0.04, vy + vh * 0.5, vw * 1.08, vh * 0.53], 700];
          text = await reader.read(v, part, { numbers: !plain, outH, card: vh });
        }
        const codes = findCodes(text, byNumRef.current);
        if (plain) { texts.push(text); while (texts.length > 2) texts.shift(); }
        if (codes.length) lastRead = Date.now();
        setStuck(Date.now() - lastRead > 6000);
        const dbg = typeof window !== 'undefined' && window.__scanDebug;   // test hook (see the scanner tests)
        if (dbg) { dbg.reads.push(codes); if (plain) dbg.texts = [...texts]; if (dbg.noStop) { setTimeout(tick, 80); return; } }
        recent.push(...(codes.length ? codes : ['']));
        while (recent.length > 6) recent.shift();
        const got = decide(recent, texts, byNumRef.current, namesRef.current);
        if (got && !paused.current && !spending.current) {
          recent.length = 0; texts.length = 0;
          await scanned(got.hits, got.also, got.title, true);
        } else if (codes[0]) setSeen(codes[0]);
      } catch {}
      setTimeout(tick, 80);
    };
    tick();
    return () => { alive = false; };
  }, [reader, cam, scanned, lang]);

  // the phone app's read loop: a quiet picture, the card outline read by the phone's text reader, the same
  // decide() as the website. Each read sees the name and the number together, so there are no modes.
  useEffect(() => {
    if (!appCamera || !reader || cam !== 'on') return undefined;
    let alive = true, lastRead = Date.now();
    const recent = [], texts = [];
    const tick = async () => {
      if (!alive) return;
      if (paused.current || spending.current || checking.current || Date.now() < cool.current || !appCam.current) { lastRead = Date.now(); setTimeout(tick, 250); return; }
      let p = null;
      try {
        camBusy.current = true;
        p = await appCam.current.snap().finally(() => { camBusy.current = false; });
        if (!p) { setTimeout(tick, 250); return; }
        if (!alive) return;
        const { W: cw, H: ch, fx: x, fy: y, fw: w, fh: h } = frame.current;
        const s = Math.max(cw / p.width, ch / p.height);                 // the camera is shown "cover"
        const ox = (cw - p.width * s) / 2, oy = (ch - p.height * s) / 2;
        const vx = (x - ox) / s, vy = (y - oy) / s, vw = w / s, vh = h / s;
        const text = await readSnap(p, [vx - vw * 0.05, vy - vh * 0.03, vw * 1.1, vh * 1.06], true);
        if (!alive) return;
        const codes = findCodes(text, byNumRef.current);
        if (readsNames(lang)) { texts.push(text); while (texts.length > 2) texts.shift(); }
        if (codes.length) lastRead = Date.now();
        setStuck(Date.now() - lastRead > 6000);
        recent.push(...(codes.length ? codes : ['']));
        while (recent.length > 6) recent.shift();
        const got = decide(recent, texts, byNumRef.current, namesRef.current);
        if (got && !paused.current && !spending.current) {
          recent.length = 0; texts.length = 0;
          // 30 Dec 2026: the picture the number was just read from also says which version it is, as on the website
          const snap = await cropCard(p, [vx, vy, vw, vh]);
          if (!alive) return;
          await scanned(got.hits, got.also, got.title, true, { snap });
        } else if (codes[0]) setSeen(codes[0]);
      } catch {} finally { if (p) forget(p); }
      if (alive) setTimeout(tick, 60);
    };
    tick();
    return () => { alive = false; };
  }, [reader, cam, scanned, lang]);

  // the phone app's Library button: pick a picture, read the corner, then the lower part, then all of it
  const onAppPhoto = async () => {
    const pic = await pickPicture().catch(e => { toast(e.message || String(e)); return null; });
    if (!pic) return;
    setBusyPhoto(true);
    try {
      const iw = pic.width, ih = pic.height;
      const tries = [[iw * 0.45, ih * 0.86, iw * 0.57, ih * 0.14, 900], [iw * 0.3, ih * 0.75, iw * 0.7, ih * 0.25, 1200], [0, 0, iw, ih, 1800]];
      let codes = [];
      for (const [x, y, w, h, out] of tries) {
        codes = findCodes(await readRegion(pic, x, y, w, h, out), byNumRef.current);
        if (codes.length) break;
      }
      if (codes.length) await scanned(codes[0], [], null, false, { snap: await cropCard(pic) });
      else setFound({ code: null, list: [] });
    } catch (err) {
      haptic('warn'); toast(err.message || String(err));
    } finally { setBusyPhoto(false); }
  };

  // Library (website): pick a picture you already have. It's read like a photo-mode picture (readShot, further down):
  // the number corner and the name line, then bigger parts, then all of it, so a soft number can be settled by the name.
  // 15 Dec 2026: `Image` in this file is React Native's picture view (photo mode's thumbnails), so the browser's own
  // has to be asked for as window.Image. Plain `new Image()` here failed with "Object is not a constructor".
  const onPhoto = async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!byNumRef.current.size) { toast('Prices are still loading. Try again in a moment.'); return; }
    setBusyPhoto(true);
    const url = URL.createObjectURL(file), jp = !readsNames(langRef.current);
    try {
      const r = reader || await getScanReader(setLoad);
      const img = await new Promise((res, rej) => { const i = new window.Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That picture couldn’t be opened. Try another one.')); i.src = url; });
      const iw = img.naturalWidth, ih = img.naturalHeight;
      const part = { corner: [iw * 0.5, ih * 0.8, iw * 0.5, ih * 0.2, 0], both: [0, ih * 0.78, iw, ih * 0.22, 0], num: [iw * 0.45, ih * 0.86, iw * 0.57, ih * 0.14, 300], name: [iw * 0.03, ih * 0.8, iw * 0.94, ih * 0.2, 300],
        card: [iw * 0.3, ih * 0.75, iw * 0.7, ih * 0.25, 500], low: [0, ih * 0.5, iw, ih * 0.5, 800], all: [0, 0, iw, ih, 2000] };
      const got = await readPart(r, img, part, ih, jp);
      // 17 Dec 2026: the picture itself goes to the picture check (a photo of one card, so all of it)
      if (got) await scanned(got.hits, got.also, got.title, false, { snap: snapOf(img, null, true) });
      else setFound({ code: null, list: [] });
    } catch (err) {
      haptic('warn'); toast(err.message || String(err));
    } finally { URL.revokeObjectURL(url); setBusyPhoto(false); }
  };

  // ── Photo mode ──
  const touch = Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const savedShot = t => {
    setShots(n => n + 1);
    if (appCamera && thumbRef.current && thumbRef.current !== t) forget({ uri: thumbRef.current });
    thumbRef.current = t; setThumb(t);
    haptic('success'); track('scan_photo');
  };
  useEffect(() => () => { if (appCamera && thumbRef.current) forget({ uri: thumbRef.current }); }, []);
  useEffect(() => { if (!blink) return undefined; const t = setTimeout(() => setBlink(false), 140); return () => clearTimeout(t); }, [blink]);

  // Website: a phone opens the share sheet (Save Image puts it in Photos); a computer downloads the file.
  // The share sheet needs the tap that asked for it, so the picture is made without waiting on anything.
  const offerShot = shot => {
    const files = [shot.file];
    if (touch && navigator.canShare && navigator.canShare({ files })) {
      if (sharing.current) return;
      sharing.current = true;
      navigator.share({ files })
        .then(() => { setPending(null); savedShot(shot.thumb); })
        .catch(e => { if (e && e.name === 'AbortError') setPending(null); else setPending(shot); })
        .finally(() => { sharing.current = false; });
    } else {
      const a = document.createElement('a'), url = URL.createObjectURL(shot.file);
      a.href = url; a.download = shot.file.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setPending(null); savedShot(shot.thumb);
    }
  };

  // The card in a photo that was just taken. One still picture, so it is read a few ways (the outline first, then
  // the whole picture) and settled by the same decide() as live scanning; failing that, the number read most often.
  // src: { width, height } of the picture; read(mode) → text, mode = 'num' | 'name' | 'card' | 'low' | 'all'
  const readShot = async (src, read, kind = 'old') => {
    const known = byNumRef.current, recent = [], texts = [];
    const settle = () => {
      const got = decide(recent, texts, known, namesRef.current);
      if (got) return got;
      const read1 = recent.filter(Boolean), uniq = [...new Set(read1)];
      if (!uniq.length) return null;
      const top = uniq.map(k => [k, read1.filter(r => r === k).length]).sort((a, b) => b[1] - a[1])[0][0];
      return { hits: [top], also: uniq.filter(k => k !== top) };
    };
    const steps = appCamera ? [['card'], ['all']] : kind === 'new' ? [['corner', 'both'], ['low'], ['all']] : [['num', 'name'], ['card', 'low'], ['all']];
    for (const step of steps) {
      for (const mode of step) {
        const text = await read(mode);
        const codes = findCodes(text, known);
        recent.push(...(codes.length ? codes : ['']));
        if (mode !== 'num' && mode !== 'corner' && readsNames(langRef.current)) texts.push(text);
      }
      if (recent.some(Boolean) && decide(recent, texts, known, namesRef.current)) break;
    }
    return settle();
  };
  // the website: the new reader first; when it finds no number at all, the older one has a go before giving up
  const readPart = async (r, src, part, card, numbersOnly) => {
    const by = rd => readShot(src, mode => { const [x, y, w, h, outH] = part[mode];
      return rd.read(src, [x, y, w, h], { numbers: numbersOnly || mode === 'num' || mode === 'card' || mode === 'all', outH, card, most: mode === 'corner' ? 4 : mode === 'both' ? 5 : 14 }); }, rd.kind);
    const got = await by(r);
    if (got || r.kind === 'old') return got;
    try { return await by(await getOld()); } catch { return null; }
  };
  // the outline's place in a picture of this size (the camera is shown "cover")
  const outlineIn = (pw, ph) => {
    const { W: cw, H: ch, fx: x, fy: y, fw: w, fh: h } = frame.current;
    const s = Math.max(cw / pw, ch / ph), ox = (cw - pw * s) / 2, oy = (ch - ph * s) / 2;
    return [(x - ox) / s, (y - oy) / s, w / s, h / s];
  };
  // read a photo-mode picture and show its card bottom-left. done() tidies up the picture afterwards.
  const scanShot = async (src, read, done, snap = null, how = null) => {
    const seq = ++shotSeq.current, mine = () => seq === shotSeq.current;
    try {
      if (out || !byNumRef.current.size) { if (mine()) setShotCard(null); return; }   // no free scans left: photos still save
      setShotCard({ reading: true });
      const got = how ? await how() : await readShot(src, read);
      if (!mine()) return;
      if (!got) { setShotCard({ none: true }); return; }
      let list = got.hits.flatMap(k => byNumRef.current.get(k) || []).sort((a, b) => (b.m ?? -1) - (a.m ?? -1));
      let label = got.title || got.hits[0], hits = got.hits, also = got.also || [], look = null, was = null;
      if (!list.length || !(await gate(label))) { if (mine()) setShotCard(list.length ? null : { none: true }); return; }
      if (!mine()) return;
      // 17 Dec 2026: the picture just taken says which version it is, and corrects a misread number
      if (snap && hits.length === 1) {
        look = await lookAt(snap, label, list, othersOf(label, also));
        if (!mine()) return;
        if (look.other) { was = label; also = [label, ...also].filter(k => k !== look.other); label = look.other; hits = [label]; list = (byNumRef.current.get(label) || []).sort((a, b) => (b.m ?? -1) - (a.m ?? -1)); }
      }
      const fits = look && look.status === 'match' ? list.filter(x => look.group.includes(x.k)) : [];
      picks.current[label] = hits;
      remember(label);
      setShotCard({ label, codes: hits, also, n: list.length, x: baseVersion(fits.length ? fits : list, catRef.current) || list[0], snap, look, was, seen: fits.length === 1 });
      haptic('success'); track('scan_photo_read');
    } catch { if (mine()) setShotCard({ none: true }); } finally { if (done) done(); }
  };
  const openShotCard = () => {
    const s = shotCard; if (!s || !s.x) return;
    haptic('light');
    setFound({ code: s.label, codes: s.codes, also: s.also, snap: s.snap || null, look: s.look || null, was: s.was || null, list: s.codes.flatMap(k => byNumRef.current.get(k) || []).sort((a, b) => (b.m ?? -1) - (a.m ?? -1)) });
  };

  const takeShot = async () => {
    if (snapping || cam !== 'on') return;
    if (!appCamera) {
      const v = video.current;
      if (!v || !v.videoWidth) { toast('The camera isn’t ready yet'); return; }
      setBlink(true);
      try {
        const shot = grabShot(v);
        offerShot(shot);
        // read the same picture (after the save was offered, so the share sheet still comes from the tap)
        const cv = shot.canvas, [vx, vy, vw, vh] = outlineIn(cv.width, cv.height);
        const part = { corner: [vx + vw * 0.55, vy + vh * 0.84, vw * 0.49, vh * 0.18, 0], both: [vx - vw * 0.02, vy + vh * 0.8, vw * 1.06, vh * 0.23, 0], num: [vx + vw * 0.45, vy + vh * 0.87, vw * 0.57, vh * 0.13, 300], name: [vx + vw * 0.05, vy + vh * 0.82, vw * 0.9, vh * 0.18, 240],
          card: [vx - vw * 0.05, vy - vh * 0.03, vw * 1.1, vh * 1.06, 1500], low: [vx - vw * 0.04, vy + vh * 0.5, vw * 1.08, vh * 0.53, 700], all: [0, 0, cv.width, cv.height, 2000] };
        scanShot(cv, null, null, snapOf(cv, [vx, vy, vw, vh]), async () => readPart(reader || await getScanReader(setLoad), cv, part, vh, !readsNames(langRef.current)));
      } catch (e) { toast(e.message || String(e)); }
      return;
    }
    setBlink(true);
    setSnapping(true);
    let p = null, reading = false;
    try {
      for (let i = 0; camBusy.current && i < 40; i++) await new Promise(r => setTimeout(r, 50));   // let a reader picture finish
      p = await appCam.current?.photo();
      if (!p) return;
      const r = await saveToPhotos(p, true);               // true: keep the picture for the reader below
      if (r.ok) savedShot(r.thumb);
      else { haptic('warn'); toast('Saving photos is off for OneMate. Turn it on in Settings › OneMate › Photos.'); }
      if (canRead) {
        const pic = p, [vx, vy, vw, vh] = outlineIn(pic.width, pic.height);
        reading = true;
        scanShot(pic, mode => (mode === 'card' ? readRegion(pic, vx - vw * 0.05, vy - vh * 0.03, vw * 1.1, vh * 1.06) : readRegion(pic, 0, 0, pic.width, pic.height, 1800)), () => forget(pic), await cropCard(pic, [vx, vy, vw, vh]));
      }
    } catch (e) { toast(e.message || String(e)); } finally { setSnapping(false); if (p && !reading) forget(p); }
  };
  const toggleTorch = async () => {
    if (appCamera) { setTorch(!torch); return; }
    try { await stream.current.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: !torch }] }); setTorch(!torch); } catch {}
  };
  // the button row: up to six buttons share the width on a small phone
  const binderBtn = Platform.OS === 'web' && (BINDER_SCAN_LIVE || plan.owner);
  const bw = Math.min(68, Math.floor((Math.min(W, 420) - 32 - 4 * (3 + (binderBtn ? 1 : 0) + (torch != null ? 1 : 0))) / (4 + (binderBtn ? 1 : 0) + (torch != null ? 1 : 0))));
  const photoOn = on => { haptic(); setSeen(''); setPhotoMode(on); if (!on) { setPending(null); cool.current = Date.now() + 800; } };

  const lookUp = () => {
    const raw = typed.trim().toUpperCase().replace(/\s+/g, '');
    const code = findCodes(raw, byNum)[0] || findCodes(raw, indexes[otherLang(lang)])[0] || findCodes(raw)[0] || raw;
    setTyping(false); setTyped('');
    if (byNum.has(code)) { show(code); return; }
    // a number that only exists in the other language: show it, and switch the scanner to that language
    const to = otherLang(lang);
    if (indexes[to].has(code)) { setLang(to); show(code); toast(`${code} is only in the ${langName(to)} list, so the scanner is set to ${langName(to)}`); return; }
    setFound({ code, list: [] });
  };

  const status = photoMode ? (cam === 'starting' ? 'Starting the camera…'
      : cam === 'blocked' ? (appCamera ? 'Camera access is off. Turn it on in Settings › OneMate › Camera.' : 'Camera access is off. Allow it for this site to take photos.')
      : cam === 'none' ? 'No camera here.'
      : shotCard?.reading ? 'Photo saved. Reading the card…'
      : shotCard?.x ? `${shotCard.label} read. Tap the card on the left for prices or to add it.`
      : shotCard?.none ? 'Photo saved. No card number read in it: fill the outline with the card and try again.'
      : out ? 'Photo mode: pictures still save. No free scans left this month, so cards in them aren’t read.'
      : appCamera ? 'Photo mode: tap the round button. Each picture is saved to your camera roll and the card in it is read.'
      : touch ? 'Photo mode: tap the round button, then Save Image to put the picture in your Photos. The card in it is read too.'
      : 'Photo mode: tap the round button to save a picture of what the camera sees. The card in it is read too.')
    : !d.cat ? 'Loading prices…'
    : out ? `No free scans left this month (back on ${resetsText(scans.resets)}). Type the number below, or go Pro for unlimited scanning.`
    : readErr ? readErr
    : !reader ? `Getting the card reader ready${load ? ` · ${Math.round(load * 100)}%` : ''}${load < 0.99 ? ' (first time only)' : ''}`
    : cam === 'starting' ? 'Starting the camera…'
    : cam === 'blocked' ? (appCamera ? 'Camera access is off. Turn it on in Settings › OneMate › Camera, or use Library below.' : 'Camera access is off. Allow it for this site, or use Library below.')
    : cam === 'none' ? 'No camera here. Use Library or type the number below.'
    : busyPhoto ? 'Reading your photo…'
    : seen ? `Reading… ${seen}?`
    : stuck ? 'Still looking. Move closer so the number in the dashed box is bigger, and tilt away from glare.'
    : direct ? `Hold each card in the outline. It goes into ${auto.label} when read, then show the next.`
    : stack ? 'Stack mode: hold each card in the outline. It’s added when read, then show the next.'
    : 'Fill the outline with the card, number in the dashed box. Hold still.';


  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <PictureMatcher />
      {appCamera && perm?.granted ? <AppCamera ref={appCam} torch={!!torch} onReady={() => { setCam('on'); setTorch(t => (t == null ? false : t)); }} /> : null}
      {Platform.OS === 'web' ? <video ref={video} playsInline muted autoPlay
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', background: '#000' }} /> : null}

      {/* dim everything except the card outline (lighter in photo mode: the whole picture is saved) */}
      {[{ left: 0, top: 0, right: 0, height: fy }, { left: 0, top: fy + fh, right: 0, bottom: 0 }, { left: 0, top: fy, width: fx, height: fh }, { left: fx + fw, top: fy, right: 0, height: fh }]
        .map((s, i) => <View key={i} pointerEvents="none" style={{ position: 'absolute', ...s, backgroundColor: photoMode ? 'rgba(0,0,0,0.2)' : 'rgba(0,0,0,0.55)' }} />)}
      {/* 15 Dec 2026: the outline is a viewfinder (src/fxkit.jsx): corner brackets that breathe and a gold scan line while
          it's looking; they snap in and turn green the moment a card is read. Photo mode keeps a plain thin outline. */}
      {photoMode ? null : <Viewfinder width={fw} height={fh} style={{ position: 'absolute', left: fx, top: fy }}
        state={flash || found ? 'success' : 'idle'} scan={cam === 'on' && !!reader && !out && !typing && !review && !busyPhoto} />}
      <View pointerEvents="none" style={{ position: 'absolute', left: fx, top: fy, width: fw, height: fh, borderRadius: fw * 0.05, borderWidth: photoMode ? 1.5 : 0, borderColor: 'rgba(242,245,240,0.6)' }}>
        {direct && auto.count && !photoMode ? <View style={{ position: 'absolute', left: -12, top: -12, minWidth: 30, height: 30, paddingHorizontal: 8, borderRadius: 15, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T w="bold" size={14} style={{ color: c.onAccent }}>{auto.count}</T></View> : null}
        {/* where the number is */}
        {photoMode ? null : <View style={{ position: 'absolute', right: '3%', bottom: '2%', width: '52%', height: '10%', borderRadius: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.accent, opacity: 0.9 }} />}
      </View>
      {blink ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: '#fff', opacity: 0.55 }} /> : null}

      {/* top bar */}
      <View style={{ position: 'absolute', top: ins.top + 10, left: 14, right: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} accessibilityLabel="Close scanner" hitSlop={8}
          style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(26,32,28,0.92)' }}>
          <Ionicons name="close" size={24} color={c.ink} />
        </Pressable>
        {photoMode ? <T w="bold" size={16}>Photo mode</T>
          : direct ? <Pressable onPress={() => setPickDest(true)} accessibilityRole="button" accessibilityLabel={`Adding to ${auto.label}. Change where cards go`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, paddingHorizontal: 6 }}>
            <T w="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>Adding to {auto.label}</T><Ionicons name="chevron-down" size={16} color={c.ink} />
          </Pressable>
          : <T w="bold" size={16}>{stack ? 'Scan a stack' : 'Scan a card'}</T>}
        {photoMode && torch != null ? <Pressable onPress={() => toggleTorch()} accessibilityRole="button" accessibilityLabel={torch ? 'Turn the light off' : 'Turn the light on'} hitSlop={8}
            style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: torch ? c.ink : 'rgba(26,32,28,0.92)' }}>
            <Ionicons name={torch ? 'flashlight' : 'flashlight-outline'} size={20} color={torch ? c.bg : c.ink} />
          </Pressable>
          : <View style={{ width: 44 }} />}
      </View>
      {limited && scans && !scans.unlimited && !photoMode ? <View style={{ position: 'absolute', top: ins.top + 62, left: 0, right: 0, alignItems: 'center' }}>
        <Pressable onPress={() => goPro('scans')} accessibilityRole="button" accessibilityLabel={`${scans.left} of ${scans.limit} free scans left this month. Pro has unlimited scanning`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 30, borderRadius: 12, backgroundColor: 'rgba(26,32,28,0.92)' }}>
          <T w="semi" size={12.5} style={{ color: scans.left <= 5 ? c.accent : c.ink }}>{scans.left} of {scans.limit} free scans left</T>
          <ProTag /><T w="semi" size={12} style={{ color: c.accent }}>unlimited</T>
        </Pressable>
      </View> : null}
      {/* which language the cards are in: a line of its own under the title, in every mode */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: ins.top + 62 + (limited && scans && !scans.unlimited && !photoMode ? 36 : 0), left: 0, right: 0, alignItems: 'center' }}>
        <LangSwitch lang={lang} onLang={setLang} over />
      </View>
      {flash ? <View pointerEvents="none" style={{ position: 'absolute', top: fy + fh / 2 - 34, left: 0, right: 0, alignItems: 'center' }}>
        <View style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', maxWidth: '86%' }}>
          <T w="bold" size={15} style={{ color: c.onAccent }} numberOfLines={1}>✓ {flash.text}</T>
          {flash.price != null || flash.to ? <T w="semi" size={13} style={{ color: c.onAccent }} numberOfLines={1}>{[flash.price != null ? d.money(flash.price) : null, `added to ${flash.to || 'stack'}`].filter(Boolean).join(' · ')}</T> : null}
        </View>
      </View> : null}

      {/* status + recent scans + buttons */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: ins.bottom + 18, alignItems: 'center', gap: 12, paddingHorizontal: 16 }}>
        <View style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, backgroundColor: 'rgba(10,13,11,0.82)', maxWidth: 420 }}>
          <T size={13.5} w="semi" style={{ textAlign: 'center', color: readErr || cam === 'blocked' ? c.down : c.ink }}>{status}</T>
        </View>
        {photoMode ? <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', maxWidth: 360, paddingHorizontal: 6 }}>
          {/* last picture + how many this visit */}
          <View style={{ width: 80, alignItems: 'center' }}>
            {shotCard?.x ? <Pressable onPress={openShotCard} accessibilityRole="button" hitSlop={6}
              accessibilityLabel={`Card read: ${shotCard.label}, ${clean(shotCard.x.n)}${shotCard.n > 1 ? `, ${shotCard.n} versions` : ''}. ${shots} ${shots === 1 ? 'photo' : 'photos'} ${appCamera ? 'saved to your camera roll' : touch ? 'taken' : 'saved to Downloads'}. Show prices`}
              style={({ pressed }) => ({ alignItems: 'center', gap: 3, opacity: pressed ? 0.75 : 1 })}>
              <View style={{ borderRadius: 5, borderWidth: 2, borderColor: '#fff', backgroundColor: c.panel }}>
                <CardArt k={shotCard.x.k} photo={d.photoOf(shotCard.x.k)} num={shotCard.x.num} width={44} noZoom />
                {shots ? <View style={{ position: 'absolute', right: -9, top: -9, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                  <T w="bold" size={12} style={{ color: c.onAccent }}>{shots}</T></View> : null}
              </View>
              <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 7, backgroundColor: 'rgba(10,13,11,0.82)', alignItems: 'center' }}>
                <T w="bold" size={11} numberOfLines={1}>{shotCard.codes.length > 1 ? `${shotCard.codes.length} cards` : shotCard.codes[0]}</T>
                <T w="semi" size={11} numberOfLines={1} style={{ color: c.accent }}>{shotCard.n > 1 && !shotCard.seen ? `${shotCard.n} versions` : shotCard.x.mine ? 'Your card' : shotCard.seen ? versionTag(d.cat, shotCard.x) : d.money(shotCard.x.m)}</T>
              </View>
            </Pressable>
            : thumb ? <View accessible accessibilityLabel={`${shots} ${shots === 1 ? 'photo' : 'photos'} ${appCamera ? 'saved to your camera roll' : touch ? 'taken' : 'saved to Downloads'}`}>
              <Image source={{ uri: thumb }} style={{ width: 52, height: 52, borderRadius: 10, borderWidth: 2, borderColor: '#fff', backgroundColor: c.panel }} />
              <View style={{ position: 'absolute', right: -8, top: -8, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                <T w="bold" size={12} style={{ color: c.onAccent }}>{shots}</T></View>
            </View> : null}
          </View>
          <Shutter onPress={takeShot} busy={snapping || cam !== 'on'} />
          <RoundAction overCamera size={56} width={80} icon="scan-outline" label="Scan cards" a11y="Leave photo mode and scan cards again" onPress={() => photoOn(false)} />
        </View> : null}
        {photoMode ? null : <>
        {history.length ? <HScroll contentContainerStyle={{ gap: 8 }} style={{ maxWidth: '100%', flexGrow: 0 }}>
          {history.map(({ label: h, lang: l }) => <Pressable key={h + l} onPress={() => { setLang(l); show(picks.current[h] || h, [], picks.current[h] && picks.current[h].length > 1 ? h : null); }} style={{ paddingHorizontal: 12, height: 32, borderRadius: 12, justifyContent: 'center', backgroundColor: 'rgba(26,32,28,0.92)' }}>
            <T size={12.5} w="semi">{l === 'JP' ? `${h} JP` : h}</T></Pressable>)}
        </HScroll> : null}
        {direct ? (auto.count ? <AddedBar auto={auto} onOpen={() => setFinish(true)} /> : null)
          : tray && tray.length ? <TrayBar tray={tray} onOpen={() => setReview(true)} /> : null}
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 4, width: '100%', maxWidth: 420 }}>
          <RoundAction overCamera size={56} width={bw} icon="image-outline" label="Library" a11y="Read a card from a photo you already have" onPress={() => (appCamera ? onAppPhoto() : fileIn.current && fileIn.current.click())} />
          <RoundAction overCamera size={56} width={bw} icon="keypad-outline" label="Type it" a11y="Type the card number" onPress={() => setTyping(true)} />
          <RoundAction overCamera size={56} width={bw} icon="layers-outline" label={stack ? 'Stack on' : 'Stack'} on={stack} locked={limited}
            a11y={limited ? 'Stack mode, a Pro feature: scan many cards in a row' : stack ? 'Stack mode is on. Tap to turn it off' : 'Stack mode: scan many cards in a row'}
            onPress={() => { if (limited) { goPro('stack'); return; } haptic(); if (stack) setStack(false); else { setStack(true); if (d.session) setPickDest(true); } }} />
          {binderBtn ? <RoundAction overCamera size={56} width={bw} icon="grid-outline" label="Binder" a11y="Scan a whole binder page from one photo"
            onPress={() => { haptic(); router.push('/binderscan'); }} /> : null}
          <RoundAction overCamera size={56} width={bw} icon="camera-outline" label="Photo" a11y="Photo mode: take pictures that save to your camera roll" onPress={() => photoOn(true)} />
          {torch != null ? <RoundAction overCamera size={56} width={bw} icon={torch ? 'flashlight' : 'flashlight-outline'} label={torch ? 'Light on' : 'Light'} on={torch}
            a11y={torch ? 'Turn the light off' : 'Turn the light on'} onPress={() => toggleTorch()} /> : null}
        </View>
        </>}
      </View>
      {Platform.OS === 'web' ? <input ref={fileIn} type="file" accept="image/*" onChange={onPhoto} style={{ display: 'none' }} /> : null}

      {typing ? <Sheet onClose={() => setTyping(false)} ins={ins}>
        <T w="bold" size={17}>Type the card number</T>
        <T mute size={13}>It's in the bottom-right corner, e.g. OP13-120, EB01-023, ST10-002, P-105.</T>
        <TextInput value={typed} onChangeText={setTyped} autoFocus autoCapitalize="characters" autoCorrect={false} onSubmitEditing={lookUp} returnKeyType="search"
          placeholder="OP13-120" placeholderTextColor={c.mute} keyboardAppearance="dark"
          style={{ height: 50, borderRadius: 10, backgroundColor: c.soft, paddingHorizontal: 16, color: c.ink, fontFamily: F.bold, fontSize: 18, letterSpacing: 1, outlineStyle: 'none' }} />
        <Pressable onPress={lookUp} style={{ height: 48, borderRadius: 16, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T w="bold" size={15} style={{ color: c.onAccent }}>Look up</T>
        </Pressable>
      </Sheet> : null}

      {found ? <Sheet onClose={() => setFound(null)} ins={ins} tall>
        <Results found={found} stack={stack} lang={lang} other={(found.codes || []).some(k => indexes[otherLang(lang)].has(k))}
          onLang={l => { setLang(l); show(found.codes, [], found.codes.length > 1 ? found.code : null, false, { snap: found.snap || null }); }} onAgain={() => setFound(null)} onType={() => { setFound(null); setTyping(true); }}
          onPick={k => show(k, [...(found.codes || [found.code]), ...(found.also || [])].filter(x => x && x !== k), null, false, { snap: found.snap || null, fixed: true })}
          onOther={m => show(m.other, [...(found.codes || [found.code]), ...(found.also || [])].filter(x => x && x !== m.other), null, false, { snap: found.snap, look: m, was: m.read })}
          onStack={x => { if (direct) autoAdd(x); else addToTray(x); setFound(null); }} />
      </Sheet> : null}

      {limit ? <Sheet onClose={() => setLimit(null)} ins={ins}>
        <T w="bold" size={19}>{`You've used your ${limit.limit} free scans this month`}</T>
        <T mute size={13.5}>{`They come back on ${resetsText(limit.resets)}. Pro scans as many cards as you like, and adds Stack: scan a pile of cards straight into your collection.`}</T>
        <Pressable onPress={() => { setLimit(null); goPro('scans'); }} accessibilityRole="button"
          style={{ flexDirection: 'row', gap: 8, height: 48, borderRadius: 16, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T w="bold" size={15} style={{ color: c.onAccent }}>Get unlimited scans</T>
        </Pressable>
        <Pressable onPress={() => { setLimit(null); setTyping(true); }} accessibilityRole="button"
          style={{ height: 48, borderRadius: 16, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
          <T w="semi" size={14}>Type the number instead (free)</T>
        </Pressable>
      </Sheet> : null}

      {pickDest ? <Sheet onClose={() => setPickDest(false)} ins={ins} tall>
        <DestPicker auto={auto} lang={lang} onLang={setLang} onDone={() => setPickDest(false)} onTray={() => setPickDest(false)} />
      </Sheet> : null}

      {finish ? <Sheet onClose={() => setFinish(false)} ins={ins} tall>
        <Finish auto={auto} byNum={byNum} onDone={() => setFinish(false)} onMore={() => setFinish(false)} />
      </Sheet> : null}

      {pending ? <Sheet onClose={() => setPending(null)} ins={ins}>
        <T w="bold" size={17}>Save this photo?</T>
        <Image source={{ uri: pending.thumb }} style={{ width: 160, height: 160, borderRadius: 12, alignSelf: 'center', backgroundColor: c.soft }} resizeMode="contain" />
        <T mute size={13}>Tap Save to Photos, then Save Image.</T>
        <Pressable onPress={() => offerShot(pending)} accessibilityRole="button"
          style={{ flexDirection: 'row', gap: 8, height: 48, borderRadius: 16, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="download-outline" size={18} color={c.onAccent} /><T w="bold" size={15} style={{ color: c.onAccent }}>Save to Photos</T>
        </Pressable>
        <Pressable onPress={() => setPending(null)} accessibilityRole="button" style={{ height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <T w="semi" size={14} mute>Don’t save</T>
        </Pressable>
      </Sheet> : null}

      {review ? <Sheet onClose={() => setReview(false)} ins={ins} tall>
        <Review tray={tray || []} setTray={setTray} onDone={() => { setReview(false); }} />
      </Sheet> : null}
    </View>
  );
}

// Photo mode's round white button
function Shutter({ onPress, busy }) {
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel="Take a photo" aria-disabled={!!busy}
      style={{ width: 78, height: 78, borderRadius: 39, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.5 : 1 }}>
      {({ pressed }) => <View style={{ width: pressed ? 56 : 62, height: pressed ? 56 : 62, borderRadius: 31, backgroundColor: pressed ? 'rgba(255,255,255,0.8)' : '#fff' }} />}
    </Pressable>
  );
}

// Website photo mode: the camera's whole picture right now as a JPEG file, plus a small copy for the thumbnail.
// Done without waiting (toDataURL, not toBlob) so the phone still counts the share sheet as coming from the tap.
function grabShot(v) {
  const cv = document.createElement('canvas');
  cv.width = v.videoWidth; cv.height = v.videoHeight;
  cv.getContext('2d').drawImage(v, 0, 0);
  const url = cv.toDataURL('image/jpeg', 0.92), bin = atob(url.slice(url.indexOf(',') + 1)), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const t = document.createElement('canvas');
  t.width = 160; t.height = Math.max(1, Math.round(160 * cv.height / cv.width));
  t.getContext('2d').drawImage(cv, 0, 0, t.width, t.height);
  const p = n => String(n).padStart(2, '0'), now = new Date();
  const name = `OneMate ${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}.${p(now.getMinutes())}.${p(now.getSeconds())}.jpg`;
  return { file: new File([bytes], name, { type: 'image/jpeg' }), thumb: t.toDataURL('image/jpeg', 0.8), canvas: cv };
}

function Sheet({ children, onClose, ins, tall }) {
  const c = useTheme();
  return (
    <View style={{ position: 'absolute', inset: 0, justifyContent: 'flex-end' }}>
      <Pressable onPress={onClose} style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.35)' }} accessibilityLabel="Close" />
      <View style={{ maxHeight: tall ? '72%' : '60%', backgroundColor: c.panel, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 10, paddingBottom: ins.bottom + 16, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.raise, marginBottom: 12 }} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, gap: 12 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      </View>
    </View>
  );
}

function Results({ found, onAgain, onType, onPick, onStack, onOther, stack, lang, other, onLang }) {
  const d = useData(), c = useTheme();
  const { width } = useWindowDimensions();
  const { code, list } = found;
  // Picture matching (16 Dec 2026, src/artmatch.js): the camera's view against every version's picture. The
  // version(s) whose artwork it is go first and are marked; the choice is still the person's.
  const [look, setLook] = useState(null), one = !!(found.codes && found.codes.length === 1);
  useEffect(() => {
    let on = true;
    setLook(null);
    // 17 Dec 2026: the picture is also asked whether this is the right NUMBER (a tiny digit misread the same way
    // twice passes for a sure read). When it shows another number's card, the sheet changes to that card.
    if (found.look) setLook(found.look);
    // (A name printed on several numbers: the picture is set against all of them, with no number to check.)
    else if (found.snap && list.length && (list.length > 1 || one) && canMatch()) {
      setLook({ status: 'busy' });
      lookAt(found.snap, code, list, one ? found.others || [] : []).then(m => { if (!on) return; if (m.other && onOther) onOther(m); else setLook(m); });
    }
    return () => { on = false; };
  }, [found]);
  const seenAs = look && look.status === 'match' ? look.group : [];
  // the picture fits none of this number's versions (and none of the numbers it's usually misread for)
  const doubt = !!(look && look.miss && !look.other);
  const shown = seenAs.length ? [...list].sort((a, b) => seenAs.includes(b.k) - seenAs.includes(a.k)) : list;
  const nameOf = k => { const x = (d.byNum.get(k) || [])[0]; return x ? clean(x.n).replace(/\s*\([^)]*\)/g, '') : ''; };
  const ownCount = k => d.owned.filter(o => o.card === k && o.status !== 'sold').reduce((n, o) => n + (Number(o.qty) || 1), 0);
  // versions side by side, big enough to compare the art
  const sheetW = Math.min(width, 640) - 36, cols = list.length >= 5 && sheetW > 420 ? 3 : list.length === 1 ? 1 : 2;
  const tileW = cols === 1 ? Math.min(180, sheetW * 0.45) : Math.floor((sheetW - 12 * (cols - 1)) / cols);
  return (
    <>
      {code && list.length ? <>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <T w="bold" size={22}>{code}</T>
          <T mute size={13}>{list.length === 1 ? '1 version' : `${list.length} versions · highest first`}</T>
        </View>
        {/* 28 Dec 2026: the same number in the other language, one tap away (the picture is checked again) */}
        {other ? <View style={{ flexDirection: 'row' }}><LangSwitch lang={lang} onLang={onLang} /></View> : null}
        {found.was ? <T size={12.5} testID="scan-switched" style={{ color: c.up }}>{`Read as ${found.was}, but the picture is this card.`}</T> : null}
        {list.length > 1 || doubt ? <T mute size={12.5} testID="scan-look">{look && look.status === 'busy' ? 'Looking at the artwork…'
          : doubt ? (one ? 'We couldn’t match the picture to this card. Check the number on yours before you add it.' : 'We couldn’t match the picture to any of these. Check the number on your card before you add one.')
          : seenAs.length === 1 && list.length > 1 ? (look.by === 'part' ? 'The picture matches the first one (told apart by its stamp, text or colours). Check the label under it, then add it.' : 'The artwork matches the first one. Check the label under it, then add it.')
          : seenAs.length > 1 ? `The picture matches the first ${seenAs.length}: nothing in a picture tells them apart. Pick by the label under each.`
          : 'Which one is in your hand? Compare the art and the label under each.'}</T> : null}
        {found.also && found.also.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <T mute size={12.5}>Not this one? Also read:</T>
          {found.also.map(a => <Pressable key={a} onPress={() => onPick(a)} style={{ paddingHorizontal: 12, height: 32, borderRadius: 12, justifyContent: 'center', backgroundColor: c.soft }}>
            <T w="semi" size={12.5}>{[a, nameOf(a)].filter(Boolean).join(' · ')}</T></Pressable>)}
        </View> : null}
        <View style={{ flexDirection: cols === 1 ? 'row' : 'row', flexWrap: 'wrap', gap: 12, rowGap: 18 }}>
          {shown.map(x => {
            const own = ownCount(x.k), set = x.mine ? x.setName : d.cat?.byId[x.g]?.code, sold = d.comps[x.k]?.sales?.[0];
            const add = () => { setPref('didScan', true); track('scan_add'); if (!stack) logScanned(1); return stack ? onStack(x) : router.push({ pathname: '/item/[id]', params: { id: 'new', card: x.k, lang: langOf(x) } }); };
            return (
              <View key={x.k} style={cols === 1 ? { flexDirection: 'row', gap: 14, flex: 1 } : { width: tileW, gap: 6 }}>
                <Pressable onPress={add} accessibilityRole="button" accessibilityLabel={`${stack ? 'Add to stack' : 'Add'}: ${clean(x.n)}, ${versionTag(d.cat, x)}`}
                  style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                  <CardArt k={x.k} photo={d.photoOf(x.k)} num={x.num} width={tileW} big />
                </Pressable>
                <View style={{ gap: 3, flex: cols === 1 ? 1 : undefined }}>
                  {seenAs.includes(x.k) ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Ionicons name="checkmark-circle" size={14} color={c.up} /><T w="semi" size={11.5} style={{ color: c.up }}>Artwork matches</T></View> : null}
                  <T w="bold" size={13.5} numberOfLines={2} style={{ color: c.accent }}>{versionTag(d.cat, x)}</T>
                  <T mute size={12} numberOfLines={1}>{[set, x.r, own ? `you own ${own}` : null].filter(Boolean).join(' · ')}</T>
                  <T w="bold" size={16}>{x.mine ? 'Your card' : d.money(x.m) + (x.jp && x.ms === 'en' ? ' guide' : '')}</T>
                  {sold ? <T mute size={11.5} numberOfLines={1}>eBay sold {d.money(sold.price)} · {sold.sold}</T> : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 }}>
                    <Pressable onPress={add} accessibilityRole="button"
                      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, height: 38, paddingHorizontal: 12, borderRadius: 19, backgroundColor: pressed ? c.raise : c.accent })}>
                      <Ionicons name="add" size={18} color={c.onAccent} /><T w="bold" size={13} style={{ color: c.onAccent }}>{stack ? 'Stack' : 'Add'}</T>
                    </Pressable>
                    <Pressable onPress={() => router.push({ pathname: '/card/[k]', params: { k: x.k } })} hitSlop={8} accessibilityRole="link">
                      <T w="semi" size={13} style={{ color: c.link }}>Prices</T>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      </> : <>
        <T w="bold" size={18}>{code ? `${code} isn't in the price list` : "Couldn't find a card number"}</T>
        <T mute size={13.5}>{code
          ? 'Check the number, or add it as your own card from Profile → Your own cards.'
          : 'Try again closer, with less glare (or the light on), so the number in the bottom-right corner is sharp. Or type it.'}</T>
      </>}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
        <Pressable onPress={onAgain} style={{ flex: 1, height: 48, borderRadius: 16, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T w="bold" size={15} style={{ color: c.onAccent }}>Scan another</T>
        </Pressable>
        <Pressable onPress={onType} style={{ height: 48, paddingHorizontal: 18, borderRadius: 16, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
          <T w="semi" size={14}>Type it</T>
        </Pressable>
      </View>
    </>
  );
}

// English | Japanese
function LangSwitch({ lang, onLang, over }) {
  const c = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Language of the cards" style={{ flexDirection: 'row', padding: 3, borderRadius: 14, backgroundColor: over ? 'rgba(26,32,28,0.92)' : c.soft }}>
      {LANGS.map(([k, name]) => <Pressable key={k} onPress={() => { if (k !== lang) { haptic(); onLang(k); } }} accessibilityRole="radio" aria-checked={k === lang} accessibilityLabel={`${name} cards`} hitSlop={{ top: 8, bottom: 8 }}
        style={{ height: 30, paddingHorizontal: 14, borderRadius: 11, justifyContent: 'center', backgroundColor: k === lang ? c.accent : 'transparent' }}>
        <T w="semi" size={12.5} style={{ color: k === lang ? c.onAccent : c.ink }}>{name}</T></Pressable>)}
    </View>
  );
}

// "5 cards · A$123 · Review" above the scanner buttons
function TrayBar({ tray, onOpen }) {
  const d = useData(), c = useTheme();
  const n = tray.reduce((a, t) => a + t.qty, 0);
  const tot = tray.reduce((a, t) => a + (d.card(t.k)?.m || 0) * t.qty, 0);
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Stack: ${n} cards. Review and add`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, paddingLeft: 16, paddingRight: 6, borderRadius: 25, backgroundColor: c.accent, opacity: pressed ? 0.85 : 1 })}>
      <Ionicons name="layers" size={18} color={c.onAccent} />
      <T w="bold" size={14.5} style={{ color: c.onAccent }}>{n} {n === 1 ? 'card' : 'cards'} · {d.money(tot)}</T>
      <View style={{ height: 38, paddingHorizontal: 14, borderRadius: 19, backgroundColor: c.onAccent, justifyContent: 'center' }}>
        <T w="bold" size={13.5} style={{ color: c.accent }}>Review & add</T>
      </View>
    </Pressable>
  );
}

// Check the stack, set condition / group once (each card keeps the language it was scanned in, unless changed for all), add everything in one go
function Review({ tray, setTray, onDone }) {
  const d = useData(), c = useTheme();
  const [cond, setCond] = useState('Raw'), [lang, setLang] = useState('scan'), [group, setGroup] = useState(''), [paid, setPaid] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { getPref('lastAdd', null).then(l => { if (l) { if (l.group) setGroup(l.group); if (l.cond && !['Sealed', 'Opened'].includes(l.cond)) setCond(l.cond); } }); }, []);
  const groups = [...new Set(d.owned.map(o => o.group || 'Other'))].sort();
  const n = tray.reduce((a, t) => a + t.qty, 0);
  const bump = (k, by) => setTray(t => t.map(x => (x.k === k ? { ...x, qty: x.qty + by } : x)).filter(x => x.qty > 0));
  const add = async () => {
    setBusy(true);
    try {
      const g = group.trim() || 'Other', p = parseFloat(String(paid).replace(',', '.'));
      const out = [];
      for (const t of tray) {
        const x = inLang(d.card(t.k), lang === 'scan' ? langOf(d.card(t.k)) : lang, d.jpOf, d.card); if (!x) continue;
        // a Japanese card with no known English twin stays what it is; an English card can still be kept as a JP copy
        const ln = lang === 'scan' || x.jp ? langOf(x) : lang;
        const same = out.find(o => o.card === x.k && o.lang === ln);      // two entries that became the same card
        if (same) { same.qty += t.qty; continue; }
        const old = d.owned.find(o => o.card === x.k && o.status !== 'sold' && (o.lang || 'EN') === ln && o.cond === cond && (o.group || 'Other') === g);
        if (old) out.push({ ...old, qty: (Number(old.qty) || 1) + t.qty });
        else out.push({ id: newId(), card: x.k, name: clean(x.n), qty: t.qty, kind: x.t === 'sealed' ? 'Sealed' : x.t === 'don' ? 'DON!!' : 'Card', cond, lang: ln, group: g,
          paid: isNaN(p) ? null : p, value: null, notes: '', status: 'owned', soldFor: null, added: today() });
      }
      const was = out.filter(o => d.owned.some(x => x.id === o.id)).map(o => ({ ...d.owned.find(x => x.id === o.id) }));
      const made = out.filter(o => !d.owned.some(x => x.id === o.id)).map(o => o.id);
      await d.saveMany(out);
      setPref('lastAdd', { group: g, cond, lang: lang === 'scan' ? langOf(d.card(tray[tray.length - 1].k)) : lang });
      setPref('didScan', true);
      track('scan_add'); logScanned(n);
      haptic('success');
      toast(`Added ${n} ${n === 1 ? 'card' : 'cards'} to ${g}`, { action: { label: 'Undo', onPress: async () => { try { await d.removeMany(made); await d.saveMany(was); toast('Taken back out'); } catch (e) { toast(e.message || String(e)); } } } });
      setTray([]); onDone();
    } catch (e) { toast(e.message || String(e)); } finally { setBusy(false); }
  };
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <T w="bold" size={20}>Your stack</T>
        <Pressable onPress={() => setTray([])} hitSlop={8}><T mute size={13}>Clear</T></Pressable>
      </View>
      {tray.map(t => {
        const x = d.card(t.k); if (!x) return null;
        return (
          <View key={t.k} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <CardArt k={x.k} photo={d.photoOf(x.k)} num={x.num} width={36} />
            <View style={{ flex: 1 }}>
              <T w="semi" size={14} numberOfLines={1}>{clean(x.n)}</T>
              <T mute size={12} numberOfLines={1}>{x.num} · {versionTag(d.cat, x)} · {x.mine ? 'your card' : d.money(x.m)}</T>
            </View>
            <Step icon="remove" onPress={() => bump(t.k, -1)} label="One fewer" />
            <T w="bold" size={15} style={{ width: 22, textAlign: 'center' }}>{t.qty}</T>
            <Step icon="add" onPress={() => bump(t.k, 1)} label="One more" />
          </View>
        );
      })}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 }}>
        <Choice label="Condition" value={cond} onChange={setCond} options={['Raw', 'PSA 10', 'PSA 9', 'Other graded']} />
        <Choice label="Language" value={lang} onChange={setLang} options={[['scan', 'As scanned'], ['EN', 'All English'], ['JP', 'All Japanese']]} />
        {groups.length ? <Choice label="Group" value={group} onChange={setGroup} options={groups} /> : null}
        <Field label={groups.length ? 'Or a new group' : 'Group'} value={group} onChangeText={setGroup} placeholder="Binder" />
        <Field label="Paid each, A$ (optional)" value={paid} onChangeText={setPaid} keyboardType="decimal-pad" />
      </View>
      {/* 1 Jan 2027: signed out, up to 10 cards are kept on this device (src/guest.js); a bigger stack asks for an account */}
      {!d.session && !(d.guest && n <= d.guestLeft) ? <Pressable onPress={() => router.push({ pathname: d.guest ? '/signup' : '/account', params: { back: '1' } })} style={{ height: 48, borderRadius: 16, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T w="bold" size={15} style={{ color: c.onAccent }}>{d.guest ? 'Create a free account to save your stack' : 'Sign in to save your stack'}</T></Pressable>
        : <Pressable onPress={add} disabled={busy || !n} style={{ height: 48, borderRadius: 16, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', opacity: busy || !n ? 0.5 : 1 }}>
          <T w="bold" size={15} style={{ color: c.onAccent }}>{busy ? 'Adding…' : `Add ${n} to my collection`}</T>
        </Pressable>}
      {d.guest ? <T mute size={12}>{n <= d.guestLeft ? `Without an account, ${d.guestMax} cards at most are kept on this device.` : `Without an account, ${d.guestMax} cards at most are kept on this device${d.guestLeft ? ` (room for ${d.guestLeft} more)` : ''}. Your stack stays here while you sign up.`}</T> : null}
      <T mute size={12}>Your stack is kept on this phone until you add it, even if you close the scanner.</T>
    </>
  );
}

function Step({ icon, onPress, label }) {
  const c = useTheme();
  return (
    <Pressable onPress={() => { haptic(); onPress(); }} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.raise : c.soft })}>
      <Ionicons name={icon} size={18} color={c.ink} />
    </Pressable>
  );
}
