/**
 * Download sheet for one surah (opened from the reader's download button): text only, or text and the chosen
 * reciter's audio; while it downloads, its progress; once downloaded, what it holds and a way to remove it.
 */
import {router} from 'expo-router';
import {ActivityIndicator, Modal, Pressable, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {BUNDLED, downloadable, useMeta, useReciter} from '@/lib/api';
import {surahInfo} from '@/lib/data';
import {download, mb, remove, useDownloads, type Download, type Job} from '@/lib/downloads';
import {useApp} from '@/lib/store';
import {Icon, T, type IconName} from './ui';

/** "2 translations, Ibn Kathir, audio by Alafasy": what a download holds, in words. */
export function useHolds(){
  const meta = useMeta();
  return (d: Download) => {
    const extra = d.trans.filter(id => !BUNDLED[id]).length, taf = meta.tafsirs.find(x => x.slug === d.tafsir);
    const rec = meta.reciters.find(r => r.id === d.reciter);
    return [extra ? `${extra} translation${extra > 1 ? 's' : ''}` : 'translations', taf && (taf.en || taf.name), rec && `audio by ${rec.name}`].filter(Boolean).join(' · ');
  };
}

/** A download's progress bar ("12 of 290"). */
export function Progress({job}: {job: Job}){
  const {t} = useApp();
  const pc = job.total ? Math.round(job.done / job.total * 100) : 0;
  return (
    <View style={{gap: 6}}>
      <View style={{height: 6, borderRadius: 3, backgroundColor: t.line, overflow: 'hidden'}}>
        <View style={{width: `${Math.max(2, pc)}%`, height: '100%', backgroundColor: t.brand}} />
      </View>
      <T size={12.5} c={t.muted}>Downloading {surahInfo(job.s).en}{job.audio ? ' with audio' : ''} · {job.done} of {job.total}</T>
    </View>
  );
}

export default function DownloadSheet({s, visible, onClose}: {s: number; visible: boolean; onClose: () => void}){
  const {t, settings: st} = useApp();
  const insets = useSafeAreaInsets();
  const dl = useDownloads(), meta = useMeta(), rec = useReciter(st.reciter), holds = useHolds();
  const done = dl.list[s], job = dl.job?.s === s ? dl.job : null, queued = dl.queue.some(q => q.s === s);
  const taf = meta.tafsirs.find(x => x.slug === st.tafsir), tafOk = taf && downloadable(taf);
  const extra = st.trans.filter(id => !BUNDLED[id]).length;
  const textNote = [extra ? `your ${extra} extra translation${extra > 1 ? 's' : ''}` : 'your translations',
    tafOk ? `and ${taf.en || taf.name}` : '(the open tafseer can only be read online)'].join(' ');
  const go = (audio: boolean) => { download(s, audio); };

  const option = (icon: IconName, title: string, sub: string, onPress: () => void) => (
    <Pressable onPress={onPress} style={{flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line}}>
      <View style={{width: 40, height: 40, borderRadius: 12, backgroundColor: t.soft, alignItems: 'center', justifyContent: 'center'}}><Icon name={icon} size={20} color={t.brand} /></View>
      <View style={{flex: 1}}><T size={15} w="sb">{title}</T><T size={12.5} c={t.muted}>{sub}</T></View>
    </Pressable>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable onPress={onClose} style={{flex: 1, backgroundColor: 'rgba(0,0,0,0.45)'}} />
      <View style={{backgroundColor: t.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: insets.bottom + 16, gap: 12}}>
        <View style={{flexDirection: 'row', alignItems: 'center'}}>
          <View style={{flex: 1}}>
            <T size={17} w="b">Download {surahInfo(s).en}</T>
            <T size={12.5} c={t.muted}>For reading and listening without a connection</T>
          </View>
          <Pressable accessibilityLabel="Close" onPress={onClose} style={{width: 40, height: 40, alignItems: 'center', justifyContent: 'center'}}><Icon name="x" size={20} color={t.muted} /></Pressable>
        </View>

        {job ? <Progress job={job} />
          : queued ? <View style={{flexDirection: 'row', gap: 8, alignItems: 'center'}}><ActivityIndicator color={t.brand} /><T c={t.muted}>Waiting for the download before it to finish…</T></View>
          : <>
            {done && <View style={{padding: 12, borderRadius: 14, backgroundColor: t.soft, flexDirection: 'row', gap: 10, alignItems: 'center'}}>
              <Icon name="check" size={20} color={t.brand} stroke={2.4} />
              <View style={{flex: 1}}><T size={14} w="sb" c={t.brand}>Downloaded · {mb(done.bytes)}</T><T size={12.5} c={t.muted}>{holds(done)}</T></View>
            </View>}
            {option('lines', done ? 'Update text' : 'Text only', `Saves ${textNote}.`, () => go(false))}
            {option('headphones', done?.reciter ? 'Update text and audio' : 'Text and audio', `The same, plus ${rec.name}'s recitation (roughly ${Math.max(1, Math.round(surahInfo(s).ayahs * 0.15))} MB).`, () => go(true))}
            {done && <Pressable onPress={() => remove(s)} style={{alignSelf: 'center', padding: 10}}><T size={14} w="sb" c={t.mark}>Remove download</T></Pressable>}
          </>}
        {!!dl.error && <T size={13} c={t.mark}>{dl.error}</T>}
        <Pressable onPress={() => { onClose(); router.push('/downloads'); }} style={{alignSelf: 'center', padding: 6}}><T size={13} w="sb" c={t.brand}>All downloads ›</T></Pressable>
      </View>
    </Modal>
  );
}
