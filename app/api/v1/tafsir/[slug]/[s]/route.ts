import {catalogTafsirs} from '@/lib/catalog';
import {getTafsirSurah} from '@/lib/quran';
import {SURAHS} from '@/lib/surahs';
import {NextResponse} from 'next/server';

/**
 * One tafseer for a whole surah, for the app's surah downloads: `{slug, s, ayahs}` with one note per ayah ('' where the
 * work has none). Only works the curator approved; eQuranLibrary and QuranoHadith works are read one ayah page at a
 * time from those sites, so they are not offered here.
 */
export async function GET(_req: Request, ctx: RouteContext<'/api/v1/tafsir/[slug]/[s]'>) {
  const {slug, s: ss} = await ctx.params;
  const s = /^\d{1,3}$/.test(ss) ? +ss : 0;
  if (s < 1 || s > 114 || !/^[a-z0-9-]+$/.test(slug) || slug.startsWith('eql-') || slug.startsWith('link-') || slug === 'qoh')
    return NextResponse.json({error: 'Not available for download'}, {status: 404});
  const ok = await catalogTafsirs();
  if (ok && !ok.some(e => e.slug === slug)) return NextResponse.json({error: 'This tafseer is not available'}, {status: 404});
  try{
    const ayahs = await getTafsirSurah(slug, s, SURAHS[s - 1].ayahs);
    return NextResponse.json({slug, s, ayahs}, {headers: {'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800'}});
  }catch(e){ return NextResponse.json({error: (e as Error).message}, {status: 502}); }
}
