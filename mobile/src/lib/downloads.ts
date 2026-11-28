/**
 * Surah downloads for offline use. The Arabic, word meanings and grammar are already in the app; a download saves the
 * reader's chosen translations and the open tafseer for the whole surah ("text"), and optionally the chosen reciter's
 * recitation ("text and audio"). One surah downloads at a time; others wait in a queue. What has been downloaded is
 * listed in AsyncStorage; the files themselves live under the app's documents folder (see api.ts).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {File} from 'expo-file-system';
import {useEffect, useSyncExternalStore} from 'react';
import {
  audioFile, ayahAudio, BUNDLED, downloadable, downloadTafsir, fetchTrans, forgetTafsir, forgetTrans, loadTimings, metaNow,
  tafsirFile, transFile, type ReciterMeta,
} from './api';
import {ayahNumber, surahInfo} from './data';

/** A downloaded surah: what it holds, and roughly how much room it takes (bytes). */
export type Download = {s: number; at: number; trans: string[]; tafsir?: string; reciter?: string; bytes: number};
/** The surah downloading now: `done` of `total` files. */
export type Job = {s: number; audio: boolean; done: number; total: number};
type State = {list: Record<number, Download>; job: Job | null; queue: {s: number; audio: boolean}[]; error: string};

const KEY = 'noor.downloads';
let state: State = {list: {}, job: null, queue: [], error: ''};
const listeners = new Set<() => void>();
const set = (p: Partial<State>) => { state = {...state, ...p}; listeners.forEach(f => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
let loaded = false;
function load(){
  if (loaded) return;
  loaded = true;
  AsyncStorage.getItem(KEY).then(raw => { if (raw) try{ set({list: JSON.parse(raw)}); }catch{} }).catch(() => {});
}
const persist = () => AsyncStorage.setItem(KEY, JSON.stringify(state.list)).catch(() => {});

export function useDownloads(){
  useEffect(load, []);
  return useSyncExternalStore(subscribe, () => state);
}

const size = (f: File | null) => { try{ return f?.exists ? f.size ?? 0 : 0; }catch{ return 0; } };

/** Runs `fn` over `items`, `n` at a time. */
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>){
  let i = 0;
  await Promise.all(Array.from({length: Math.min(n, items.length)}, async () => { while (i < items.length) await fn(items[i++]); }));
}

async function audioFor(r: ReciterMeta, s: number, tick: () => void){
  if (r.timings){
    const tm = await loadTimings(r.timings), f = audioFile(r.id, s);
    if (f && !f.exists){ f.parentDirectory.create({intermediates: true, idempotent: true}); await File.downloadFileAsync(tm.u[s - 1], f, {idempotent: true}); }
    tick();
    return size(f);
  }
  let bytes = 0;
  const ayahs = Array.from({length: surahInfo(s).ayahs}, (_, i) => i + 1);
  await pool(ayahs, 4, async a => {
    const f = audioFile(r.id, s, a);
    if (f && !f.exists){ f.parentDirectory.create({intermediates: true, idempotent: true}); await File.downloadFileAsync(ayahAudio(r, s, a, ayahNumber(s, a)), f, {idempotent: true}); }
    bytes += size(f); tick();
  });
  return bytes;
}

async function run(){
  if (state.job || !state.queue.length) return;
  const [next, ...rest] = state.queue;
  const {s, audio} = next;
  const st = settingsNow(), meta = metaNow();
  const trans = st.trans.filter(id => !BUNDLED[id]);
  const taf = meta.tafsirs.find(x => x.slug === st.tafsir);
  let tafsir = taf && downloadable(taf) ? taf.slug : undefined, note = '';
  const reciter = audio ? meta.reciters.find(r => r.id === st.reciter) ?? meta.reciters[0] : undefined;
  const total = trans.length + (tafsir ? 1 : 0) + (reciter ? (reciter.timings ? 1 : surahInfo(s).ayahs) : 0);
  set({queue: rest, job: {s, audio, done: 0, total}, error: ''});
  const tick = () => set({job: state.job && {...state.job, done: state.job.done + 1}});
  try{
    let bytes = 0;
    for (const id of trans){
      if (!(await fetchTrans(id, s))) throw new Error('A translation could not be downloaded.');
      bytes += size(transFile(id, s)); tick();
    }
    // a tafseer that can't be saved doesn't stop the rest: the surah is kept without it, with a note
    if (tafsir){
      try{ await downloadTafsir(tafsir, s); bytes += size(tafsirFile(tafsir, s)); }
      catch{ note = `${surahInfo(s).en}: the tafseer could not be saved, so it still needs a connection.`; tafsir = undefined; }
      tick();
    }
    if (reciter) bytes += await audioFor(reciter, s, tick);
    const prev = state.list[s];
    // a text-only download keeps audio downloaded earlier
    const keepAudio = !reciter && prev?.reciter ? {reciter: prev.reciter, bytes: bytes + audioSize(prev.reciter, s)} : null;
    set({list: {...state.list, [s]: {s, at: Date.now(), trans: st.trans, tafsir, reciter: reciter?.id ?? keepAudio?.reciter, bytes: keepAudio?.bytes ?? bytes}}});
    persist();
    if (note) set({error: note});
  }catch(e){
    set({error: `${surahInfo(s).en}: ${(e as Error).message || 'download failed'}. Check the connection and try again.`});
  }
  set({job: null});
  run();
}
/** Room taken by a surah's downloaded recitation. */
function audioSize(reciter: string, s: number){
  let n = size(audioFile(reciter, s));
  for (let a = 1; a <= surahInfo(s).ayahs; a++) n += size(audioFile(reciter, s, a));
  return n;
}

/** The reader's settings, handed over by the store (downloads use the translations, tafseer and reciter chosen now). */
let settingsNow: () => {trans: string[]; tafsir: string; reciter: string} = () => ({trans: [], tafsir: '', reciter: ''});
export const linkSettings = (get: typeof settingsNow) => { settingsNow = get; };

/** Queues surah `s` for download, with or without the chosen reciter's audio. */
export function download(s: number, audio: boolean){
  load();
  if (state.job?.s === s || state.queue.some(q => q.s === s)) return;
  set({queue: [...state.queue, {s, audio}]});
  run();
}

/** Removes surah `s`'s download: its saved translations, tafseer and audio. */
export function remove(s: number){
  const d = state.list[s];
  if (!d) return;
  const del = (f: File | null) => { try{ if (f?.exists) f.delete(); }catch{} };
  d.trans.filter(id => !BUNDLED[id]).forEach(id => { del(transFile(id, s)); forgetTrans(id, s); });
  if (d.tafsir){ del(tafsirFile(d.tafsir, s)); forgetTafsir(d.tafsir, s); }
  if (d.reciter){ del(audioFile(d.reciter, s)); for (let a = 1; a <= surahInfo(s).ayahs; a++) del(audioFile(d.reciter, s, a)); }
  const list = {...state.list}; delete list[s];
  set({list}); persist();
}

/** A downloaded recitation file for s:a, if there is one (the player plays it instead of streaming). */
export function localAudio(reciter: string, s: number, a?: number): string | null {
  const f = audioFile(reciter, s, a);
  try{ return f?.exists ? f.uri : null; }catch{ return null; }
}

export const mb = (bytes: number) => bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
