/* ==========================================================================
   Tests for the private schedule link (tracker/schedule-link.js, the Private
   link tab in Share & export, tracker/schedule.html).

   Part 1 is pure node: what goes in the link and reading it back.
   Part 2 makes a link from a seeded ledger in the share panel, opens it, and
   checks the list, a show's card, the calendar and the map, and that the
   page has no way back into the app. Map tiles and fonts are stubbed: the
   test contacts no outside site.

   Usage:
     python3 -m http.server 8765     # from the repo root (part 2 only)
     node build/schedule-tests.cjs
   ========================================================================== */
const fs = require('fs');

global.window = {};
require('../tracker/schedule-link.js');
const SC = window.ASTSchedule;

let pass = 0; const fails = [];
const check = (n, ok, d) => { if (ok) { pass++; console.log('  PASS  ' + n); }
  else { fails.push(n + (d ? ' — ' + d : '')); console.log('  FAIL  ' + n + (d ? '  — ' + d : '')); } };

const ROOT = 'http://127.0.0.1:8765/tracker/';
// Invented shows. Never real client data.
const FROM = new Date(2026, 11, 28);
const SHOWS = [
  { id: 's1', name: 'Lantern Bay Art Fair 2027 - 12th Annual', city: 'Lantern Bay', state: 'FL', lat: 26.1, lng: -81.8,
    startDate: '2027-01-02', endDate: '2027-01-03', status: 'accepted', url: 'https://lanternbay.example/fair',
    boothFee: 650, juryFee: 40, grossSales: 9100, notes: 'Booth 41, bring the tent weights', source: 'manual' },
  { id: 's2', name: 'Harbor Light Festival', city: 'Port Sable', state: 'FL', lat: 27.6, lng: -80.4,
    startDate: '2027-01-30', endDate: '2027-01-31', status: 'interested', url: '', source: 'manual' },
  { id: 's3', name: 'Oakmere Fine Art Show', city: 'Oakmere', state: 'FL', lat: 28.0, lng: -82.5,
    startDate: '2027-03-06', endDate: '2027-03-07', status: 'accepted', url: 'javascript:alert(1)', source: 'manual' },
  { id: 's4', name: 'Tidewater Arts', city: 'Tidewater', state: 'FL', startDate: '2027-02-13', endDate: '2027-02-14',
    status: 'declined', source: 'manual' },
  { id: 's5', name: 'Sample Show', city: 'Nowhere', state: 'FL', startDate: '2027-02-01', status: 'accepted', source: 'sample' },
  { id: 's6', name: 'Last Year Show', city: 'Then', state: 'FL', startDate: '2026-01-10', endDate: '2026-01-11', status: 'accepted', source: 'manual' }
];

// ---- part 1 ----------------------------------------------------------------
(async () => {
  console.log('\n-- what goes in the link');
  const cand = SC.candidates(SHOWS, FROM);
  check('only upcoming, real shows the artist could be at, in date order',
        cand.map(s => s.id).join() === 's1,s2,s3', cand.map(s => s.id).join());
  const packed = SC.pack(cand, { title: 'My winter shows', made: FROM });
  const raw = JSON.stringify(packed);
  check('no fee, sales or notes go in', !/650|9100|Booth 41|tent|juryFee|boothFee|grossSales/.test(raw), raw);
  check('the edition is dropped from a name', packed.s[0][0] === 'Lantern Bay Art Fair', packed.s[0][0]);
  check('a link that is not a web address is dropped', packed.s[2][8] === '', packed.s[2][8]);

  const enc = await SC.encode(packed);
  check('the link text uses only address-safe characters', /^[jz][A-Za-z0-9_-]+$/.test(enc), enc.slice(0, 40));
  const back = await SC.decode('#s=' + enc);
  check('it reads back', back && back.title === 'My winter shows' && back.shows.length === 3, JSON.stringify(back).slice(0, 200));
  check('a show not applied to reads as to be determined',
        back && back.shows[1].status === 'interested' && back.shows[1].note === 'To be determined, not applied yet');
  check('places and the show\'s website come back', back && back.shows[0].lat === 26.1 && back.shows[0].url === 'https://lanternbay.example/fair');
  const plain = 'j' + Buffer.from(JSON.stringify(packed)).toString('base64url');
  check('an uncompressed link reads back too', (await SC.decode('#s=' + plain)).shows.length === 3);
  check('broken or foreign fragments are ignored',
        (await SC.decode('#send=abc')) === null && (await SC.decode('#s=zAAAA')) === null && (await SC.decode('')) === null &&
        (await SC.decode('#s=j' + Buffer.from('{"v":2,"s":[]}').toString('base64url'))) === null);
  const hostile = 'j' + Buffer.from(JSON.stringify({ v: 1, t: '<b>x</b>', s: [['<img src=x onerror=alert(1)>', '2027-01-02', '', '', '', 999, 5, 'a', 'javascript:alert(1)']] })).toString('base64url');
  const h = await SC.decode('#s=' + hostile);
  check('a hand-made link cannot carry a script address or an impossible place',
        h && h.shows[0].url === '' && h.shows[0].lat === null);
  check('the link is a page beside the one that made it',
        SC.link('https://tracker.example.dev/index.html?x=1', enc).startsWith('https://tracker.example.dev/schedule.html#s='));
  const many = SC.pack(Array.from({ length: 12 }, (_, i) => Object.assign({}, SHOWS[0], { name: 'Show number ' + i })), {});
  const encMany = await SC.encode(many);
  check('twelve shows still make a link a text can carry', encMany.length < 2000, String(encMany.length));

  // ---- part 2 --------------------------------------------------------------
  let chromium;
  try { ({ chromium } = require('playwright')); } catch (e) { chromium = null; }
  const http = require('http');
  const up = await new Promise(res => http.get(ROOT + 'version.json', r => { r.resume(); res(r.statusCode === 200); })
    .on('error', () => res(false)));
  if (!chromium || !up) {
    check('browser part ran (needs the server on 8765)', false, !chromium ? 'no playwright' : 'server not up');
    return finish();
  }
  const EXECUTABLE = process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
  const b = await chromium.launch(fs.existsSync(EXECUTABLE) ? { executablePath: EXECUTABLE } : {});
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block',
                                   permissions: ['clipboard-read', 'clipboard-write'] });
  const outside = [];
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => {
    const u = r.request().url();
    outside.push(u);
    if (/tile\.openstreetmap\.org/.test(u)) return r.fulfill({ contentType: 'image/png', body: PNG });
    return r.abort();
  });
  await ctx.route(/^http:\/\/127\.0\.0\.1:8765\/v1\//, r => r.abort());
  const errs = [];
  ctx.on('page', pg => pg.on('pageerror', e => errs.push(e.message)));

  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(ROOT + 'version.json');
  // Dates a year ahead of whenever the test runs, so it never goes stale.
  const y = new Date().getFullYear() + 1;
  const seeded = SHOWS.map(s => Object.assign({}, s, {
    startDate: s.startDate.replace(/^2027/, String(y)), endDate: (s.endDate || '').replace(/^2027/, String(y))
  }));
  await p.evaluate(db => {
    localStorage.clear();
    localStorage.setItem('artShowTracker.db', JSON.stringify(db));
    localStorage.setItem('artShowTracker.welcomed', 'test');
    localStorage.setItem('artShowTracker.theme', 'light');
  }, { schemaVersion: 1, shows: seeded });
  await p.goto(ROOT + 'index.html', { waitUntil: 'load' });
  await p.waitForTimeout(500);

  console.log('\n-- making the link in Share & export');
  await p.evaluate(() => ASTShareUI.open());
  await p.click('#shrTabSched');
  check('the Private link tab opens, and the public-list choices step aside',
        await p.isVisible('#shrPaneSched') && !(await p.isVisible('#shrCommon')) && !(await p.isVisible('.shr-share')));
  const listed = await p.$$eval('#shrSchedList input', els => els.map(e => [e.getAttribute('data-id'), e.checked]));
  check('accepted shows are ticked, and a show not applied to waits behind the extra box',
        JSON.stringify(listed) === JSON.stringify([['s1', true], ['s3', true]]), JSON.stringify(listed));
  await p.check('#shrSchedMore');
  await p.check('#shrSchedList input[data-id="s2"]');
  await p.fill('#shrSchedTitle', 'My winter shows');
  await p.waitForTimeout(300);
  await p.click('#shrSchedCopy');
  await p.waitForTimeout(300);
  const copied = await p.evaluate(() => navigator.clipboard.readText());
  check('Copy the link copies a schedule.html link', /\/tracker\/schedule\.html#s=[jz][A-Za-z0-9_-]+$/.test(copied), copied.slice(0, 80));
  check('the ledger itself is not in the link', !/index\.html/.test(copied));
  check('See the page points at the same link', (await p.getAttribute('#shrSchedOpen', 'href')) === copied);

  console.log('\n-- the friend opens it');
  const f = await ctx.newPage();
  // What the schedule page itself asks outside sites for (the ledger's own map is not this page's).
  const fromPage = [];
  const watch = pg => pg.on('request', r => { if (!/^http:\/\/127\.0\.0\.1/.test(r.url())) fromPage.push(r.url()); });
  watch(f);
  await f.goto(copied, { waitUntil: 'load' });
  await f.waitForTimeout(500);
  check('it shows the title and the count', (await f.textContent('#title')) === 'My winter shows' &&
        /^3 shows, /.test(await f.textContent('#sub')), await f.textContent('#sub'));
  const names = await f.$$eval('#viewList .show .name', els => els.map(e => e.textContent));
  check('the list has the three shows in date order', names.join('|') === 'Lantern Bay Art Fair|Harbor Light Festival|Oakmere Fine Art Show', names.join('|'));
  check('the show not applied to says so', (await f.textContent('#viewList')).includes('To be determined, not applied yet'));
  const body = await f.textContent('body');
  check('nothing private is on the page', !/650|9100|Booth 41|tent weights|Tidewater|Sample Show/.test(body));
  const hrefs = await f.$$eval('a', as => as.map(a => a.getAttribute('href')));
  check('nothing on the page links back into the app', !hrefs.some(h => h && !/^https:\/\//.test(h)), hrefs.join(' '));
  check('the page asks search engines to stay away', (await f.getAttribute('meta[name="robots"]', 'content')).includes('noindex'));

  await f.click('#viewList .show >> nth=0');
  await f.waitForTimeout(200);
  check('a show opens its card with dates and place', await f.isVisible('#showCard') &&
        /Sat|Sun|Mon|Tue|Wed|Thu|Fri/.test(await f.textContent('#cardFacts')) && (await f.textContent('#cardFacts')).includes('Lantern Bay, FL'));
  const acts = await f.$$eval('#cardActs a, #cardActs button', els => els.map(e => e.textContent));
  check('the card offers the show\'s website, directions and Add to calendar',
        acts.join('|') === 'The show\u2019s website|Directions|Add to calendar', acts.join('|'));
  const dl = f.waitForEvent('download', { timeout: 3000 }).catch(() => null);
  await f.click('#cardActs button');
  const file = await dl;
  check('Add to calendar gives a calendar file', !!file && /\.ics$/.test(file.suggestedFilename()), file && file.suggestedFilename());
  await f.click('#cardClose');

  console.log('\n-- calendar and map');
  await f.click('#tabCal');
  const months = await f.$$eval('#viewCal .cal h2', els => els.map(e => e.textContent));
  check('the calendar has a month for each month from the first show to the last',
        months.length === 3 && /^January/.test(months[0]) && /^March/.test(months[2]), months.join('|'));
  const marked = await f.$$eval('#viewCal .day.on', els => els.length);
  check('every show day is marked (two days each)', marked === 6, String(marked));
  await f.click('#viewCal .day.on >> nth=2');
  check('a marked day opens that show', (await f.textContent('#cardName')) === 'Harbor Light Festival');
  await f.click('#cardClose');

  await f.click('#tabMap');
  await f.waitForTimeout(800);
  const pins = await f.$$eval('#map .pin', els => els.map(e => e.textContent));
  check('the map has a numbered pin for each show with a place', pins.join() === '1,2,3', pins.join());
  await f.click('#map .pin >> nth=1');
  await f.waitForTimeout(300);
  await f.click('.leaflet-popup-content button');
  check('a pin opens the show\'s card', (await f.textContent('#cardName')) === 'Harbor Light Festival');

  console.log('\n-- shows in the same town');
  const twin = SHOWS.slice(0, 3).map(s => Object.assign({}, s, {
    startDate: s.startDate.replace(/^2027/, String(y)), endDate: (s.endDate || '').replace(/^2027/, String(y)),
    lat: s.id === 's3' ? 28.0 : 26.1, lng: s.id === 's3' ? -82.5 : -81.8 }));
  const encTwin = await SC.encode(SC.pack(twin, { title: 'Two in one town' }));
  const t = await ctx.newPage();
  watch(t);
  await t.goto(ROOT + 'schedule.html#s=' + encTwin, { waitUntil: 'load' });
  await t.waitForTimeout(300);
  await t.click('#tabMap');
  await t.waitForTimeout(800);
  const twinPins = await t.$$eval('#map .pin', els => els.map(e => e.textContent));
  check('two shows in one town share a pin that names both', twinPins.join('|') === '1, 2|3', twinPins.join('|'));
  await t.click('#map .pin >> nth=0');
  await t.waitForTimeout(300);
  const btns = await t.$$('.leaflet-popup-content button');
  check('that pin lists both shows', btns.length === 2, String(btns.length));
  await btns[1].click();
  check('the second show opens its own card', (await t.textContent('#cardName')) === 'Harbor Light Festival');

  console.log('\n-- a broken link');
  const g = await ctx.newPage();
  watch(g);
  await g.goto(ROOT + 'schedule.html#s=jnope', { waitUntil: 'load' });
  await g.waitForTimeout(200);
  check('a broken link says so plainly', (await g.textContent('#msg')).includes('incomplete') && !(await g.isVisible('#body')));
  const away = fromPage.filter(u => !/tile\.openstreetmap\.org|fonts\.(googleapis|gstatic)\.com/.test(u));
  check('the page asked no other outside site for anything', !away.length, away.join(' | '));
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close();
  finish();
})().catch(e => { console.error(e); fails.push('crashed: ' + e.message); finish(); });

function finish() {
  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { console.log(fails.map(f => '  - ' + f).join('\n')); process.exit(1); }
}
