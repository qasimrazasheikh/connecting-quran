/** Downloads (from Settings): the surah downloading now, those waiting, and every downloaded surah with its size. */
import {Pressable, ScrollView, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Progress, useHolds} from '@/components/DownloadSheet';
import {Icon, T, TopBar} from '@/components/ui';
import {surahInfo} from '@/lib/data';
import {mb, remove, useDownloads} from '@/lib/downloads';
import {openAyah} from '@/lib/nav';
import {useApp} from '@/lib/store';

export default function Downloads(){
  const {t} = useApp();
  const insets = useSafeAreaInsets();
  const dl = useDownloads(), holds = useHolds();
  const list = Object.values(dl.list).sort((a, b) => a.s - b.s), total = list.reduce((n, d) => n + d.bytes, 0);
  return (
    <View style={{flex: 1, backgroundColor: t.bg}}>
      <TopBar title="Downloads" sub={list.length ? `${list.length} surah${list.length > 1 ? 's' : ''} · ${mb(total)}` : undefined} />
      <ScrollView contentContainerStyle={{padding: 12, gap: 10, paddingBottom: insets.bottom + 90}}>
        {dl.job && <View style={{padding: 14, borderRadius: 14, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line}}><Progress job={dl.job} /></View>}
        {dl.queue.length > 0 && <T size={13} c={t.muted}>Waiting: {dl.queue.map(q => surahInfo(q.s).en).join(', ')}</T>}
        {!!dl.error && <T size={13} c={t.mark}>{dl.error}</T>}
        {!list.length && !dl.job && (
          <View style={{padding: 24, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: t.line, alignItems: 'center', gap: 6}}>
            <Icon name="download" size={26} color={t.muted} />
            <T c={t.muted} style={{textAlign: 'center'}}>No surahs downloaded yet. Open a surah and tap the download button at the top to keep its translations, tafseer and recitation on this phone.</T>
          </View>
        )}
        {list.map(d => (
          <View key={d.s} style={{flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line}}>
            <Pressable onPress={() => openAyah(d.s)} style={{flex: 1, gap: 2}}>
              <T size={15} w="sb">{d.s}. {surahInfo(d.s).en} <T size={12.5} c={t.muted}>· {mb(d.bytes)}</T></T>
              <T size={12.5} c={t.muted}>{holds(d)}</T>
            </Pressable>
            <Pressable accessibilityLabel={`Remove ${surahInfo(d.s).en}`} onPress={() => remove(d.s)} style={{width: 40, height: 40, alignItems: 'center', justifyContent: 'center'}}>
              <Icon name="trash" size={19} color={t.muted} />
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
