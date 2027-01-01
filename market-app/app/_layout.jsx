import React, { useEffect } from 'react';
import { hasRecovery } from '../src/recovery';   // first: keeps a password-reset link's keys before the router tidies the address
import '../src/oauth';                           // likewise the keys from "Continue with Apple / Google"
import { Platform, Text, View } from 'react-native';
import { Stack, router, usePathname } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold } from '@expo-google-fonts/geist';
import { GeistMono_500Medium } from '@expo-google-fonts/geist-mono';
import { DataProvider } from '../src/data';
import { F, useTheme } from '../src/theme';
import { watchForUpdates } from '../src/update';
import { preloadScreens } from '../src/preload';
import { ToastHost } from '../src/toast';
import { GuestMoved } from '../src/guestui';
import { CelebrateHost } from '../src/fxkit';
import { ZoomHost, installPictureStyle } from '../src/zoom';
import { installFxStyle } from '../src/fx';
import { CardArt } from '../src/ui';
import { FeedbackButton, Tour, useTourStart } from '../src/feedback';
import { KeyHost } from '../src/palette';
import { useToolUseCounter } from '../src/shortcuts';
import { useReferralCapture } from '../src/referral';
import { QuickNav } from '../src/quicknav';
import { pageTitle } from '../src/pagetitle';
import { Guard, watchErrors } from '../src/errors';
import { NO_SIDE, Side } from '../src/side';
import { useWide } from '../src/layout';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Website: the name in a page's top bar, as the bar draws it by itself, except that a page with no name there gets no
// heading at all. It used to get an empty one, which a screen reader announces as "heading" and nothing else (1 Jan 2027).
const BarTitle = ({ children, tintColor, style, allowFontScaling }) => (children
  ? <Text role="heading" aria-level={1} numberOfLines={1} allowFontScaling={allowFontScaling} style={[{ color: tintColor, fontWeight: '500', fontSize: 18 }, style]}>{children}</Text>
  : null);

// A page opened straight from a link (a shared card, a notification, the reload after an update) still has the
// tabs underneath it, so its Back button works instead of leaving you stuck on that page.
export const unstable_settings = { initialRouteName: '(tabs)' };

export default function Root() {
  // fontError: the fonts couldn't be fetched. The app used to stay blank for good then; now it draws with the phone's own font.
  const [fontsIn, fontError] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold, GeistMono_500Medium });
  const loaded = fontsIn || !!fontError;
  useEffect(() => { if (loaded) SplashScreen.hideAsync().catch(() => {}); }, [loaded]);
  // website: the name shown while the code was arriving (build-web.sh) goes as soon as the app draws
  useEffect(() => { if (loaded && Platform.OS === 'web' && typeof document !== 'undefined') { const first = document.getElementById('first'); if (first) first.remove(); } }, [loaded]);
  useEffect(() => watchForUpdates(), []);
  useEffect(() => watchErrors(), []);
  useEffect(() => preloadScreens(), []);
  useEffect(() => registerOffline(), []);
  useEffect(() => installPictureStyle(), []);
  useEffect(() => installFxStyle(), []);
  if (!loaded) return null;
  return <Guard><DataProvider><Nav /></DataProvider></Guard>;
}

// Keeps the app's own files on the phone so it opens without signal (prices and your collection are saved separately)
function registerOffline() {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.serviceWorker) return;
  const src = [...document.scripts].map(s => s.src).find(s => s.includes('/_expo/static/js/web/'));
  if (!src) return;                                   // dev server
  const base = src.slice(0, src.indexOf('_expo/'));
  // update(): ask for the newest sw.js on every open, so a new version's code files are saved right after it goes
  // live (registering again alone doesn't check; the browser's own check can come much later)
  navigator.serviceWorker.register(base + 'sw.js', { scope: base }).then(r => r.update()).catch(() => {});
}

function Nav() {
  const c = useTheme(), wide = useWide();
  useTourStart();
  useToolUseCounter();
  useReferralCapture();
  // a password-reset link that landed on another page (e.g. the home page) opens the reset page
  const path = usePathname();
  useEffect(() => { if (hasRecovery() && !/\/reset$/.test(path)) router.replace('/reset'); }, [path]);
  useEffect(() => { if (Platform.OS === 'web' && typeof document !== 'undefined') document.title = pageTitle(path); }, [path]);
  return (
    <View style={{ flex: 1 }}>
      <StatusBar style="light" />
      {/* computer: the side menu stays beside every page, not just the five tabs (30 Dec 2026) */}
      <View style={{ flex: 1, flexDirection: 'row' }}>
      {wide && !NO_SIDE.test(path) ? <Side /> : null}
      <View role="main" style={{ flex: 1, minWidth: 0 }}>
      <Stack screenLayout={({ children }) => <Guard>{children}</Guard>} screenOptions={{
        headerStyle: { backgroundColor: c.bg }, headerTintColor: c.ink, headerShadowVisible: false,
        headerTitleStyle: { fontFamily: F.semi, fontSize: 17 }, headerBackTitle: 'Back', contentStyle: { backgroundColor: c.bg },
        ...(Platform.OS === 'web' ? { headerTitle: BarTitle } : null),
      }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="set/[id]" options={{ title: '' }} />
        {/* opened from Edit item's "All prices" (soft: 1, src/soldbox.jsx): the card page fades in where the item was, picture in
            the same place, instead of a second sheet sliding up over the first (15 Dec 2026) */}
        <Stack.Screen name="card/[k]" options={({ route }) => ({ title: '', presentation: 'modal', ...(route.params?.soft ? { animation: 'fade' } : null) })} />
        <Stack.Screen name="item/[id]" options={{ title: '', presentation: 'modal' }} />
        <Stack.Screen name="addcard" options={{ title: 'Add a card', presentation: 'modal' }} />
        <Stack.Screen name="scan" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="spin" options={{ title: '' }} />
        <Stack.Screen name="shop" options={{ title: '' }} />
        <Stack.Screen name="rewards" options={{ title: '' }} />
        <Stack.Screen name="history" options={{ title: '' }} />
        <Stack.Screen name="poster" options={{ title: 'Your bounty' }} />
        <Stack.Screen name="stats" options={{ title: '' }} />
        <Stack.Screen name="picks" options={{ title: '' }} />
        <Stack.Screen name="owner" options={{ title: '' }} />
        <Stack.Screen name="meta" options={{ title: '' }} />
        <Stack.Screen name="decks" options={{ title: '' }} />
        <Stack.Screen name="topdeck/[id]" options={{ title: '' }} />
        <Stack.Screen name="binderscan" options={{ title: '' }} />
        <Stack.Screen name="trades" options={{ title: '' }} />
        <Stack.Screen name="mydecks" options={{ title: '' }} />
        <Stack.Screen name="mydeck/[id]" options={{ title: '' }} />
        <Stack.Screen name="traders" options={{ title: '' }} />
        <Stack.Screen name="promos" options={{ title: '' }} />
        <Stack.Screen name="tools" options={{ title: 'Tools' }} />
        <Stack.Screen name="binders" options={{ title: 'Binders' }} />
        <Stack.Screen name="binder/[id]" options={{ title: '' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="about" options={{ title: 'Help and privacy' }} />
        <Stack.Screen name="movers" options={{ title: 'Market movers' }} />
        <Stack.Screen name="ebay/[row]" options={{ title: 'eBay' }} />
        <Stack.Screen name="import" options={{ title: 'Import a collection', presentation: 'modal' }} />
        <Stack.Screen name="watchlist" options={{ title: 'Watchlist' }} />
        <Stack.Screen name="trade" options={{ title: 'Trade calculator' }} />
        <Stack.Screen name="deck" options={{ title: 'Deck price' }} />
        <Stack.Screen name="deals" options={{ title: 'Deal alerts' }} />
        <Stack.Screen name="pick" options={{ title: 'Deals' }} />
        <Stack.Screen name="check" options={{ title: 'Check a deal' }} />
        <Stack.Screen name="sales" options={{ title: 'Sales report' }} />
        <Stack.Screen name="pnl" options={{ title: 'Profit & loss' }} />
        <Stack.Screen name="report" options={{ title: 'Your week' }} />
        <Stack.Screen name="sponsors" options={{ title: 'Featured shops' }} />
        <Stack.Screen name="sets" options={{ title: 'Set progress' }} />
        <Stack.Screen name="share/[id]" options={{ title: '' }} />
        <Stack.Screen name="tradeqr" options={{ title: 'My trade QR' }} />
        <Stack.Screen name="t/[id]" options={{ title: '' }} />
        <Stack.Screen name="ship/[id]" options={{ title: '' }} />
        <Stack.Screen name="fakes" options={{ title: '' }} />
        <Stack.Screen name="help" options={{ title: 'All functions' }} />
        <Stack.Screen name="store" options={{ title: '' }} />
        <Stack.Screen name="listing/[id]" options={{ title: '', presentation: 'modal' }} />
        <Stack.Screen name="sell" options={{ title: 'Sell in your store', presentation: 'modal' }} />
        <Stack.Screen name="selling" options={{ title: '' }} />
        <Stack.Screen name="pro" options={{ title: '' }} />
        <Stack.Screen name="earn" options={{ title: '' }} />
        <Stack.Screen name="reset" options={{ title: '' }} />
        <Stack.Screen name="signup" options={{ title: '' }} />
        <Stack.Screen name="desk" options={{ title: 'Trade desk' }} />
        <Stack.Screen name="consign" options={{ title: 'Sell through our store' }} />
        <Stack.Screen name="verified" options={{ title: 'Verified trades' }} />
        <Stack.Screen name="fx" options={{ title: 'Effects' }} />
        <Stack.Screen name="+not-found" options={{ title: 'Page not found' }} />
      </Stack>
      </View>
      </View>
      <QuickNav />
      <FeedbackButton />
      <Tour />
      <KeyHost />
      <ZoomHost render={(card, w) => <CardArt {...card} width={w} big noZoom tilt="drag" />} />
      {/* where cards on the move between binder pockets are drawn: over the page, under the messages (src/binderfx.js) */}
      <View nativeID="card-motion" pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, zIndex: 900 }} />
      <ToastHost />
      <GuestMoved />
      <CelebrateHost />
    </View>
  );
}
