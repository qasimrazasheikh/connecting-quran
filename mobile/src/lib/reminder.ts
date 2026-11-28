/**
 * Daily ayah reminder: a local notification at the reader's chosen time with a different, randomly chosen ayah each
 * day (its translation in the notification; a tap opens it in the reader). Android repeats a daily notification with
 * the same text, so instead the next two weeks are scheduled one by one and topped up every time the app opens.
 * Nothing leaves the phone: no push service, no account.
 */
import * as Notifications from 'expo-notifications';
import {AndroidImportance} from 'expo-notifications';
import {Platform} from 'react-native';
import {BUNDLED} from './api';
import {loadSurah, SURAHS} from './data';

const DAYS = 14, CHANNEL = 'daily-ayah';

// A reminder that arrives while the app is open still shows as a banner
Notifications.setNotificationHandler({
  handleNotification: async () => ({shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false}),
});

/**
 * The app's own "Daily ayah" notification channel (Android lists it under the app's notification settings). Expo Go's
 * built-in notifications module rejects creating channels (a NullPointerException inside it), so when that fails the
 * reminders go out on the default channel instead of breaking the switch. Created once per launch.
 */
let channel: Promise<string | undefined> | undefined;
const ensureChannel = () => channel ??= Platform.OS !== 'android' ? Promise.resolve(undefined)
  : Notifications.setNotificationChannelAsync(CHANNEL, {name: 'Daily ayah', importance: AndroidImportance.DEFAULT})
    .then(() => CHANNEL, () => undefined);

/** Asks for permission to notify (Android 13+ shows the system prompt once); false when the reader declines. */
export async function allowReminders(): Promise<boolean> {
  await ensureChannel();
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** A random ayah anywhere in the Quran. */
function randomAyah(){
  let n = Math.floor(Math.random() * 6236);
  for (const x of SURAHS){ if (n < x.ayahs) return {s: x.n, a: n + 1}; n -= x.ayahs; }
  return {s: 1, a: 1};
}

/**
 * Replaces the scheduled reminders: none when off, else one a day for the next two weeks at `minutes` past midnight.
 * The notification shows the reader's first chosen translation that is inside the app (Urdu Jalandhry or English
 * Saheeh), so it can be written without a connection.
 */
export async function scheduleReminders(on: boolean, minutes: number, trans: string[]){
  if (Platform.OS === 'web') return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!on || !(await Notifications.getPermissionsAsync()).granted) return;
  const tr = BUNDLED[trans.find(id => BUNDLED[id]) ?? 'en.sahih'], channelId = await ensureChannel();
  const first = new Date();
  first.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  if (first.getTime() <= Date.now() + 60000) first.setDate(first.getDate() + 1);
  for (let i = 0; i < DAYS; i++){
    const {s, a} = randomAyah(), ayah = (await loadSurah(s))[a - 1];
    const when = new Date(first); when.setDate(first.getDate() + i);
    await Notifications.scheduleNotificationAsync({
      content: {title: `Ayah of the day · ${SURAHS[s - 1].en} ${s}:${a}`, body: tr(ayah).slice(0, 400), data: {s, a}},
      trigger: {type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, ...(channelId ? {channelId} : {})},
    });
  }
}

/** The ayah a tapped reminder points to. */
export const ayahOf = (r: Notifications.NotificationResponse | null) => {
  const d = r?.notification.request.content.data as {s?: number; a?: number} | undefined;
  return d?.s && d.a ? {s: d.s, a: d.a} : null;
};
