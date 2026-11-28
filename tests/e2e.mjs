// End-to-end check against the mock API. Needs: mock-api.mjs on :4010 and `next start` on :3100 (see README).
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
let pw; try{ pw = require('playwright'); }catch{ pw = require('/home/claude/.npm-global/lib/node_modules/playwright'); }
const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(OUT, {recursive: true});
// PW_CHANNEL=msedge (or chrome) uses an installed browser instead of Playwright's own download
const b = await pw.chromium.launch(process.env.PW_CHANNEL ? {channel: process.env.PW_CHANNEL} : {});
const ctx = await b.newContext({viewport: {width: 1280, height: 900}});
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/fonts|Failed to load resource/.test(m.text())) errs.push(m.text()); });
const wav = fs.readFileSync(new URL('./silence.wav', import.meta.url));
await ctx.route(/cdn\.jsdelivr\.net/, r => r.fulfill({body: "", contentType: "text/css"}));
const audioHits = [];
await ctx.route(/cdn\.islamic\.network|audio\.qurancdn\.com|verses\.quran\.com|mirrors\.quranicaudio\.com/, r => { audioHits.push(r.request().url()); return r.fulfill({contentType: 'audio/wav', body: wav}); });
let fails = 0;
const ok = (cond, msg, extra = '') => { console.log((cond ? '  ok  ' : '  FAIL') + ' ' + msg + (extra !== '' ? ' → ' + extra : '')); if (!cond) fails++; };
const go = async u => { await p.goto(BASE + u); await p.waitForLoadState('networkidle', {timeout: 8000}).catch(() => {}); await p.waitForTimeout(300); };
const shot = n => p.screenshot({path: `${OUT}/${n}.png`});

console.log('# home');
await go('/'); await p.waitForSelector('a[href="/surah/1"]');
ok(await p.locator('a[href^="/surah/"]').count() >= 114, 'surah cards');
await p.fill('#q', '114'); ok(await p.locator('main a[href^="/surah/"]').count() === 1, 'filter by number');
await p.fill('#q', ''); await shot('home');

console.log('# surah reader');
// long surahs render in batches of 20: opens at the chosen ayah, earlier ones fill in above, the rest on scrolling down
await go('/surah/2/3'); await p.waitForSelector('#a-2-3.hl');
ok(true, 'focus highlight');
await p.waitForSelector('#a-2-1');
const firstBatch = await p.locator('article.ayah').count();
ok(firstBatch >= 20 && firstBatch <= 40, 'long surah opens with one batch', firstBatch);
for (let i = 0; i < 60 && !(await p.locator('#a-2-286').count()); i++){ await p.mouse.wheel(0, 8000); await p.waitForTimeout(150); }
ok(await p.locator('article.ayah').count() === 286, 'scrolling down renders all 286 ayahs');
ok(!(await p.locator('#a-2-1 .atext').innerText()).includes('بِسْمِ'), 'bismillah stripped from 2:1');
await shot('surah');

console.log('# tafseer drawer');
await p.click('#a-2-3 [data-act=tafsir]'); await p.waitForSelector('#tafDrawer .tafsir');
const th = await p.locator('#tafDrawer .tafsir').first().innerHTML();
ok(!/script|onclick/.test(th), 'tafseer html sanitised', th.slice(0, 80));
const names = await p.locator('#tafDrawer .tchip').allInnerTexts();
ok(names.length === 3 && ['تفسیر ابن کثیر', 'بیان القرآن', 'احسن البیان'].every(n => names.includes(n)) && !names.some(n => ['Broken dup', 'Ibn Kathir', 'Maarif', 'التفسير الميسر'].includes(n)), 'your tafseers as chips (Urdu by default, in Urdu script)', names.join(' | '));
ok(await p.locator('#tafDrawer .tchip .nat-ur').count() === 3 && await p.locator('#tafDrawer .tchip[aria-selected=true]').count() === 1, 'Urdu names drawn in the Urdu font, one chosen');
await p.locator('#tafDrawer .tchip').nth(1).click(); await p.waitForTimeout(400);
ok(await p.locator('#tafDrawer .tchip').nth(1).getAttribute('aria-selected') === 'true' && (await p.locator('#tafDrawer .tread h3').innerText()) === names[1], 'a chip opens that tafseer', await p.locator('#tafDrawer .tread h3').innerText());
await p.click('#tafDrawer [data-t=next]'); await p.waitForTimeout(400);
ok((await p.locator('#tafDrawer .tread h3').innerText()) === names[2], 'next tafseer at the foot of the page');
await p.click('#tafDrawer [data-t=all]'); await p.waitForSelector('#tafDrawer [data-t=sheet]');
ok(await p.locator('#tafDrawer [data-t=sheet] button[data-slug]').count() === 1, '"+ more" lists the tafseers outside your list');
await p.click('#tafDrawer [data-t=all]');
await p.locator('#tafDrawer .tchip').nth(0).click(); await p.waitForSelector('#tafDrawer .tafsir');
ok(await p.locator('#tafDrawer .tafsir .qar').count() > 0, 'Quran quote marked inside Urdu tafseer');
await p.click('#tafDrawer [data-lang=en]'); await p.waitForTimeout(500);
const enNames = await p.locator('#tafDrawer .tchip').allInnerTexts();
ok(enNames.join() === 'Ibn Kathir,Maarif', 'language bar → English tafseers', enNames.join(' | '));
await p.click('#tafDrawer [data-lang=ur]'); await p.waitForTimeout(300);
await shot('tafsir-drawer');
await p.click('#tafNext'); await p.waitForTimeout(500);
ok((await p.locator('#tafTitle').innerText()).includes('2:4'), 'next ayah', await p.locator('#tafTitle').innerText());
await p.waitForTimeout(500);
ok((await p.locator('#tafDrawer').innerText()).includes('No note for ayah 2:4') && await p.locator('#tafDrawer .tchip.opacity-55').count() > 0, '404 shows "no note" and dims the chips');
await p.click('#tafDrawer [data-tab=videos]'); await p.waitForSelector('#tafDrawer .vcard');
ok(await p.locator('#tafDrawer .vcard').count() === 2, 'video cards');
await p.click('#tafDrawer [data-tab=text]');
await p.click('#tafDrawer [data-t=compare]'); await p.waitForSelector('#tafDrawer [data-cmp="1"]');
const cmpVals = await p.locator('#tafDrawer [data-cmp] select').evaluateAll(s => s.map(x => x.value));
ok(cmpVals.length === 2 && cmpVals[0] !== cmpVals[1], 'compare shows two different tafseers', cmpVals.join(' | '));
await p.click('#tafDrawer [data-t=swap]'); await p.waitForTimeout(300);
const swapped = await p.locator('#tafDrawer [data-cmp] select').evaluateAll(s => s.map(x => x.value));
ok(swapped[0] === cmpVals[1] && swapped[1] === cmpVals[0], 'swap');
await shot('tafsir-compare');
await p.click('#tafDrawer [data-t=compare]'); await p.waitForSelector('#tafDrawer .tread');
await p.click('#tafDrawer [data-t=edit]'); await p.waitForSelector('#tafSet input[data-taf]');
const urCount = await p.locator('#tafSet input[data-taf]').count();
await p.click('#tafLangSeg [data-lang=en]'); await p.waitForTimeout(200);
const enCount = await p.locator('#tafSet input[data-taf]').count();
await p.click('#tafLangSeg [data-lang=ur]');
ok(urCount >= 3 && enCount >= 2, 'edit list opens settings, one language at a time', `ur ${urCount}, en ${enCount}`);
await p.keyboard.press('Escape'); await p.waitForTimeout(300);

console.log('# word card');
await p.locator('#a-2-1 .w').nth(1).click(); await p.waitForSelector('#wcard [data-wc=say]');
const wc = await p.locator('#wcard').innerText();
ok(wc.includes('Perfect verb') && wc.includes('en-m2') && /parts of the word \(3\)/i.test(wc), 'grammar card', wc.replace(/\s+/g, ' '));
await shot('word');
await p.click('#wcard [data-wc=say]');
await p.mouse.click(5, 300); ok(await p.locator('#wcard').count() === 0, 'click outside closes card');

console.log('# player');
const badr = await (await p.request.get(BASE + '/timings/badr.json')).json();
ok(badr.u.length === 114 && badr.t[1].length === 286 && badr.t[0].every((x, i, l) => !i || x >= l[i - 1]), 'surah-file reciter: a file and ayah starts for every surah');
await p.click('#a-2-1 [data-act=play]'); await p.waitForSelector('#player');
ok((await p.locator('#plTitle').innerText()).includes('2:1'), 'player shows ayah');
await p.waitForTimeout(500); // files are named by ayah number, so 2:2 and 2:3 are the two after 2:1's
{ const n = +audioHits.find(u => u.includes('/ar.'))?.match(/(\d+)\.mp3$/)[1]; ok([n + 1, n + 2].every(f => audioHits.some(u => u.endsWith(`/${f}.mp3`))), 'next ayahs load early', audioHits.join(' ')); }
await p.click('#plRep'); await p.click('[data-rm=ayah]'); await p.click('[data-rt="2"]');
ok((await p.locator('#plRec').innerText()).includes('repeat'), 'repeat mode', await p.locator('#plRec').innerText());
await p.click('[data-sp="1.5"]'); ok((await p.locator('#plSpeed').innerText()).includes('1.5'), 'speed');
await shot('player'); await p.click('#plClose');

console.log('# bookmarks + settings');
await p.click('#a-2-5 [data-act=bm]');
await p.click('#setBtn'); await p.waitForSelector('input[value="en.pickthall"]');
await p.check('input[value="en.pickthall"]'); await p.keyboard.press('Escape'); await p.waitForTimeout(1500);
ok(await p.locator('#a-2-1 .tr-text').count() === 3, 'third translation after closing settings');
await p.click('#setBtn'); await p.click('#scriptSeg [data-v=indopak]'); await p.check('#wbwOn'); await p.keyboard.press('Escape'); await p.waitForTimeout(1500);
ok(await p.locator('#a-2-1 .w').first().innerText().then(t => t.includes('وَ هُوَ')), 'Indo-Pak split word grouped as one tappable word');
ok(await p.locator('#a-2-1 .wm').count() > 0, 'word-by-word meanings', await p.locator('#a-2-1 .wm').first().innerText().catch(() => ''));
await shot('indopak-wbw');
await p.click('#setBtn'); await p.click('#scriptSeg [data-v=uthmani]'); await p.uncheck('#wbwOn'); await p.check('#tjOn'); await p.click('#palSeg [data-v=ocean]'); await p.click('#themeSeg [data-v=dark]'); await p.keyboard.press('Escape'); await p.waitForTimeout(1500);
ok(await p.locator('#a-2-1 [class^=tj-]').count() > 0, 'tajweed colours');
ok(await p.evaluate(() => document.documentElement.dataset.palette + '/' + document.documentElement.dataset.theme) === 'ocean/dark', 'palette + dark theme');
await shot('tajweed-ocean-dark');
await p.reload(); await p.waitForSelector('#a-2-1');
ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'theme kept after reload (cookie)');
await p.click('#setBtn'); await p.click('#tjOn'); await p.click('#palSeg [data-v=midnight]'); await p.click('#themeSeg [data-v=light]'); await p.keyboard.press('Escape'); await p.waitForTimeout(1000);

console.log('# juz, mushaf');
await go('/surah/1'); await p.click('#rSurah'); await p.keyboard.type('ikhlas'); await p.keyboard.press('Enter'); await p.waitForURL('**/surah/112');
ok(await p.inputValue('#rSurah') === '112. Al-Ikhlas', 'surah box on the reader');
await go('/mushaf/2'); await p.waitForSelector('.mayah'); await p.click('#mSurah'); await p.keyboard.type('114'); await p.keyboard.press('Enter');
await p.waitForURL(u => /^\/mushaf\/\d+$/.test(u.pathname) && u.pathname !== '/mushaf/2');
ok(new URL(p.url()).pathname === '/mushaf/604', "surah box on the Mushaf opens the surah's page", p.url());
await go('/juz/1');
ok(await p.locator('article.ayah').count() === 4 && (await p.locator('main').innerText()).includes('2. Al-Baqarah'), 'juz with surah headings');
await go('/mushaf/2'); await p.waitForSelector('.mayah');
ok(await p.locator('#mp-2 .mayah').count() === 3 && await p.locator('#mp-2 .mtitle').count() === 1, 'mushaf page');
await p.locator('#mp-2 .mayah .endmark').first().click(); await p.waitForSelector('#mMenu');
ok((await p.locator('#mMenu').innerText()).includes('1:7'), 'ayah menu');
await shot('mushaf');
await p.click('#mMenu [data-m=tafsir]'); await p.waitForSelector('#tafDrawer .tread'); await p.keyboard.press('Escape');
await p.waitForSelector('#mp-3 .mayah');   // the next page loads below by itself
ok(await p.locator('#mp-3 .mayah').count() === 2, 'endless scroll loads the next page');
// the mock's pages are short, so which page is "in view" depends on the window; the keys move one page from there
const inView = +new URL(p.url()).pathname.split('/')[2];
await p.keyboard.press('ArrowLeft'); await p.waitForURL(`**/mushaf/${inView + 1}`); ok(true, 'arrow key moves a page on, and the address follows');
await p.keyboard.press('ArrowRight'); await p.waitForURL(`**/mushaf/${inView}`); ok(true, 'arrow key moves a page back');
await go('/surah/2/5'); await p.waitForSelector('#a-2-5');
await p.locator('header a', {hasText: 'Mushaf'}).first().click(); await p.waitForURL('**/mushaf/2'); await p.waitForSelector('.mayah');
ok(await p.locator('.mayah.sel[data-key="2:1"]').count() === 1, 'Mushaf link opens at the surah start with its first ayah highlighted');
await go('/surah/1/5'); await p.waitForSelector('#a-1-5');
await p.locator('header a', {hasText: 'Mushaf'}).first().click(); await p.waitForURL('**/mushaf/1'); await p.waitForSelector('.mayah');
ok(await p.locator('.mayah').first().getAttribute('data-key') === '1:1' && await p.locator('.mayah.sel').count() === 0, 'no highlight when the surah starts at the top of the page');

console.log('# tafseer page');
await go('/tafseer/2/10'); await p.waitForSelector('.tread');
ok(await p.locator('#tpQuote .tr-text').count() === 2, 'quote with translations');
await p.click('#tpSurah'); await p.keyboard.type('baqara');
ok(await p.locator('[role=option]').count() === 1 && await p.locator('[role=option]').getAttribute('data-n') === '2', 'surah box finds a surah by loose spelling');
await p.keyboard.press('Escape'); ok(await p.inputValue('#tpSurah') === '2. Al-Baqarah' && p.url().endsWith('/tafseer/2/10'), 'Escape puts the current surah back');
await p.click('#tpSurah'); await p.keyboard.type('112'); await p.keyboard.press('Enter'); await p.waitForURL('**/tafseer/112/1');
ok(await p.inputValue('#tpSurah') === '112. Al-Ikhlas', "typing a number and Enter opens that surah's tafseer", await p.inputValue('#tpSurah'));
await go('/tafseer/2/10'); await p.waitForSelector('.tread');
await p.click('[data-tab=videos]'); await p.waitForURL('**/videos/2/10'); await p.waitForSelector('.vcard');
ok(true, 'videos tab changes URL');
await shot('videos-page');
await go('/tafseer'); await p.waitForURL('**/tafseer/1/1'); ok(true, '/tafseer redirects');

console.log('# other-site tafseers in the main list (QuranoHadith)');
await go('/tafseer/112/2?tab=more'); await p.click('[data-lang=ur]'); await p.waitForSelector('.tchip');
ok(await p.locator('[data-tab=more]').count() === 0 && !(await p.locator('main').innerText()).includes('on other sites'), 'no "More tafseers" tab or card; old ?tab=more opens the tafseers');
await p.click('[data-t=all]'); await p.click('[data-t=sheet] button[data-slug=qoh]'); await p.waitForSelector('.tread .tafsir.urdu');
ok(await p.locator('.tchip[data-slug=qoh][aria-selected=true]').count() === 1, 'a tafseer from "+ more" joins the chips while open');
const qohNames = (await p.locator('.tread section.acc button b').allInnerTexts()).join(' | ');
ok(qohNames === 'احسن البیان | معارف القرآن', 'works with notes, Urdu names, no empty or Ibn Abbas', qohNames);
ok(await p.locator('.tread .tafsir.urdu p').count() === 2 && p.url().includes('/tafseer/112/2'), 'first work open, reader stays on the page');
ok(await p.locator('.tread a[href="https://quranohadith.com/alquran-tafseer/112/2"]').count() === 1, 'credits the source page');
await p.locator('.tchip').nth(0).click();

console.log('# translate bar');
await go('/tafseer/2/5'); await p.waitForSelector('.tread');
await p.click('[data-lang=ar]'); await p.waitForSelector('.tread .tafsir.arabic');  // the first Arabic tafseer opens by itself
await p.evaluate(() => { const el = document.querySelector('.tafsir.arabic p'); const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); });
await p.waitForSelector('#selBtn', {timeout: 3000}).catch(() => {});
ok(await p.locator('#selBtn').count() === 1, 'Google Translate bar on Arabic selection');
await p.click('[data-lang=ur]');

console.log('# search');
await go('/search?q=mercy'); await p.waitForSelector('.sres');
ok(await p.locator('.sres').count() === 50 && await p.locator('.sres mark').count() >= 50, '50 results with highlight');
ok((await p.locator('.sres').first().innerText()).includes('qf translation with mercy'), 'search answered by Quran Foundation (footnote marks stripped)', await p.locator('.sres').first().innerText());
await p.click('#sMore'); ok(await p.locator('.sres').count() === 100, 'show more');
await go('/search?q=nothing'); ok((await p.locator('main').innerText()).includes('No results'), 'no results message');
await go('/search?q=cloudonly'); await p.waitForSelector('.sres');
ok((await p.locator('.sres').first().innerText()).includes('text with cloudonly') && !(await p.locator('.sres').first().innerText()).includes('qf '), 'nothing on Quran Foundation → AlQuran Cloud answers');
await go('/search?q=' + encodeURIComponent('رحمة')); await p.waitForSelector('.sres');
ok(await p.locator('.sres mark').count() > 0, 'Arabic highlight');
await p.fill('#jumpIn', '2:255'); await p.press('#jumpIn', 'Enter'); await p.waitForURL('**/surah/2/255'); ok(true, 'jump box');

console.log('# quiz');
await go('/quiz'); await p.waitForSelector('#qlist a');
ok(await p.locator('a[href^="/quiz/2/"]').count() === 10, 'surah 2 has 10 parts');
await go('/quiz/2/1'); await p.waitForSelector('.qopt');
let n = 0;
while (await p.locator('.qopt').count() && n < 12){ await p.locator('.qopt').first().click(); await p.click('#qnext'); n++; }
await p.waitForSelector('#qagain');
ok((await p.locator('main').innerText()).includes('/ 10'), 'quiz finished with score', n + ' questions');
await shot('quiz-result');

console.log('# bookmarks + continue reading');
await go('/bookmarks'); await p.waitForSelector('[data-del]');
ok(await p.locator('[data-del]').count() === 1, 'bookmark saved');
await go('/'); await p.waitForSelector('text=Continue reading'); ok(true, 'continue reading');
await go('/#/surah/2/7'); await p.waitForURL('**/surah/2/7'); ok(true, 'old #/ links redirect');

console.log('# app API (/api/v1), privacy, app links');
const getJ = async u => { const r = await p.request.get(BASE + u); return {status: r.status(), body: r.ok() ? await r.json() : null}; };
const meta = (await getJ('/api/v1/meta')).body;
ok(meta?.minAppVersion && meta.translations.length >= 4, 'meta: version and translations', meta?.translations.length);
ok(meta?.tafsirs.length > 0 && meta.tafsirs.every(t => ['tafsir', 'qoh'].includes(t.route)), 'meta: tafseers with a route', meta?.tafsirs.length);
ok(meta?.reciters.length >= 20 && meta.reciters.every(r => r.audio || r.timings), 'meta: every reciter playable', meta?.reciters.length);
const sahih = (await getJ('/api/v1/translation/en.sahih/1')).body;
ok(sahih?.ayahs.length === 7 && !sahih.ayahs.some(t => t.includes('<')), 'translation: Al-Fatihah, footnote tags removed');
ok((await getJ('/api/v1/translation/ur.maududi/112')).body?.ayahs.length === 4, 'translation: AlQuran Cloud edition');
ok((await getJ('/api/v1/translation/xx.fake/1')).status === 404 && (await getJ('/api/v1/translation/en.sahih/115')).status === 404, 'translation: unknown id or surah is 404');
const taf = (await getJ('/api/v1/tafsir/en-tafsir-maarif-ul-quran/112')).body;
ok(taf?.ayahs.length === 4 && taf.ayahs[0] === 'Surah note 112:1' && taf.ayahs[1] === '', 'tafseer download: a whole surah, one note per ayah');
ok((await getJ('/api/v1/tafsir/qe-urdu-junagarhi/112')).body?.ayahs[0].startsWith('ترجمہ'), 'tafseer download: Ahsan-ul-Bayan from QuranEnc');
ok((await getJ('/api/v1/tafsir/eql-maarifulquran/1')).status === 404 && (await getJ('/api/v1/tafsir/en-tafsir-maarif-ul-quran/115')).status === 404, 'tafseer download: link sources and bad surahs are 404');
ok((await getJ('/.well-known/assetlinks.json')).body?.[0]?.target.package_name === 'com.connectingquran.app', 'android app-links file');
await go('/privacy'); ok(await p.locator('h1', {hasText: 'Privacy'}).count() === 1, 'privacy page');

console.log('# mobile');
await p.setViewportSize({width: 390, height: 820});
for (const u of ['/', '/surah/2', '/mushaf/2', '/tafseer/2/3', '/quiz/2/1']){
  await go(u);
  ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'no sideways scroll ' + u);
}
await go('/surah/2'); await p.waitForSelector('article.ayah'); await shot('mobile-surah');
await p.click('#a-2-1 [data-act=play]'); await p.waitForSelector('#plTitle');
ok((await p.locator('#plTitle').boundingBox()).width > 200, 'phone player title has room'); await p.click('#plClose');
await p.locator('#a-2-1 .w').first().click(); await p.waitForSelector('#wcard [data-wc=say]'); await shot('mobile-word');

console.log(errs.length ? '\nConsole errors:\n' + [...new Set(errs)].join('\n') : '\nNo console errors');
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
await b.close();
process.exit(fails || errs.length ? 1 : 0);
