/* ==========================================================================
   "Add a show": a link, a screenshot, a PDF, the clipboard, or by hand.

   What is worth proving: pictures and PDFs really are read, on the device,
   with nothing sent anywhere; a link's page fills the form; a Zapplication
   link already in All shows needs no page at all; what one page left out can
   come from another; an update never wipes what the page did not mention; and
   nothing is ever saved before the artist says so.

   The pictures and PDFs in fixtures/files/ are of an invented show.

   Usage:
     python3 -m http.server 8765     # from the repo root
     node build/add-tests.cjs
   ========================================================================== */
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const EXECUTABLE = process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const ORIGIN = 'http://127.0.0.1:8765';
const ROOT = ORIGIN + '/tracker/';
const FILE = f => path.join(__dirname, 'fixtures', 'files', f);

let pass = 0; const fails = [];
const check = (n, ok, d) => { if (ok) { pass++; console.log('  PASS  ' + n); }
  else { fails.push(n + (d ? ' — ' + d : '')); console.log('  FAIL  ' + n + (d ? '  — ' + d : '')); } };

(async () => {
  const b = await chromium.launch(fs.existsSync(EXECUTABLE) ? { executablePath: EXECUTABLE } : {});
  const { defaultBrowserType, ...iphone } = devices['iPhone 13'];
  const ctx = await b.newContext({ ...iphone, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('artShowTracker.welcomed', 'test'); } catch (_) {} });
  const p = await ctx.newPage();
  const errs = [], sent = [], opened = [];
  let geo = 0, pages = {};
  p.on('pageerror', e => errs.push(e.message));
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => {
    if (/nominatim/.test(r.request().url())) { geo++; return r.fulfill({ json: [{ lat: '39.1', lon: '-84.5' }] }); }
    return r.abort();
  });
  p.on('request', r => { if (r.method() !== 'GET') sent.push(r.method() + ' ' + r.url()); });
  await p.route('**/page', r => {
    const url = JSON.parse(r.request().postData()).url; opened.push(url);
    const a = pages[new URL(url).href];
    r.fulfill(a ? { json: Object.assign({ kind: 'html', url, title: '', words: '', events: [], links: [], thin: false }, a) }
                : { status: 422, json: { error: { code: 'unreadable', message: 'That page isn\'t there any more.' } } });
  });

  const val = f => p.inputValue('#impReviewHost [data-field="' + f + '"]');
  const shows = () => p.evaluate(async () => (await window.AST.Store.list()).map(s => Object.assign({}, s)));
  const fresh = async () => { await p.goto('about:blank'); await p.goto(ROOT + 'index.html#add', { waitUntil: 'load' }); await p.waitForSelector('#impStep1', { state: 'visible' }); };
  const reviewed = () => p.waitForSelector('#impReviewHost .rev-one, #impReviewHost table', { state: 'visible', timeout: 15000 });
  const paste = async t => { await p.fill('#impPasteText', t); await p.click('#impNext'); };

  // ---- getting there ------------------------------------------------------------
  console.log('\n-- one way in, from anywhere');
  await p.goto(ROOT + 'calendar.html', { waitUntil: 'load' });
  await p.click('.tabbar a[href="index.html#add"]');
  await p.waitForSelector('#impStep1', { state: 'visible' });
  check('the Add tab on any page opens the window', await p.isVisible('#impPasteBtn') && await p.isVisible('#impPhotoBtn'));
  check('and leaves the address clean, so a reload does not reopen it', !/#add/.test(p.url()), p.url());
  check('on a phone the keyboard does not cover the buttons', await p.evaluate(() => !/TEXTAREA|INPUT/.test(document.activeElement.tagName)));
  await p.click('#impClose');
  await p.click('.tabbar a[href="index.html#add"]');
  check('tapping Add while on the ledger opens it again', await p.isVisible('#impStep1'));
  await p.click('#impByHand');
  await p.waitForTimeout(300);
  check('"Type it in yourself" opens the empty form', await p.isVisible('#drawer') && !(await p.isVisible('#importModal')) && (await p.inputValue('#f_name')) === '');

  // ---- pictures and PDFs ----------------------------------------------------------
  console.log('\n-- pictures and PDFs, read on the device');
  for (const [f, what] of [['show-screenshot.png', 'a screenshot'], ['show-screenshot-dark.png', 'a dark-mode screenshot'],
                           ['show-prospectus.pdf', 'a PDF'], ['show-scan.pdf', 'a scanned PDF with no text in it']]) {
    await fresh();
    await p.setInputFiles('#impPhoto', FILE(f));
    await reviewed();
    const got = {};
    for (const k of ['name', 'city', 'state', 'startDate', 'endDate', 'applyBy', 'juryFee', 'boothFee']) got[k] = await val(k);
    check('reads the show from ' + what, got.name === 'Riverbend Art Fair' && got.city === 'Riverbend' && got.state === 'OH' && got.startDate === '2027-06-05' &&
          got.endDate === '2027-06-06' && got.applyBy === '2027-02-01' && got.juryFee === '35' && got.boothFee === '400', JSON.stringify(got));
  }
  check('nothing was sent anywhere to read them', sent.length === 0, sent.join(' | '));
  check('and nothing is saved before the artist adds it', (await shows()).length === 0);
  await p.waitForFunction(() => document.querySelector('#impReviewHost [data-field="lat"]').value !== '');
  check('the city becomes a map pin by itself', (await val('lat')) === '39.1' && geo > 0, String(geo));
  await p.click('#impCommit');
  await p.waitForTimeout(400);
  const one = await shows();
  check('"Add to my ledger" saves it, pin and all', one.length === 1 && one[0].name === 'Riverbend Art Fair' && one[0].juryFee === 35 && one[0].lat === 39.1, JSON.stringify(one));
  check('and says so, with an Undo', /Riverbend Art Fair.*ledger/.test(await p.textContent('#toast, .toast')) );

  await fresh();
  await p.setInputFiles('#impPhoto', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
  await p.waitForSelector('#impParseNote.is-bad-note');
  check('a file that is neither is refused in words', /not a picture or a PDF/.test(await p.textContent('#impParseNote')), await p.textContent('#impParseNote'));
  await p.setInputFiles('#impPhoto', { name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') });
  await p.waitForFunction(() => /could not be opened/.test(document.querySelector('#impParseNote').textContent));
  check('a broken PDF is too, and the buttons still work', !(await p.isDisabled('#impPhotoBtn')) && !(await p.isDisabled('#impNext')));

  // ---- updating what is there --------------------------------------------------------
  console.log('\n-- the same show again');
  await p.evaluate(async () => { const s = (await window.AST.Store.list())[0]; await window.AST.Store.upsert(Object.assign({}, s, { status: 'accepted', rating: 8, grossSales: 4200, notes: 'corner booth', url: 'https://riverbend.example.org/' })); });
  await fresh();
  await paste('Riverbend Art Fair\nJune 5-6, 2027\nBooth fee: $450');
  await reviewed();
  check('a show already in the ledger offers to update it', /Update my ledger/.test(await p.textContent('#impCommit')) && !(await p.isDisabled('#impCommit')), await p.textContent('#impCommit'));
  await p.click('#impCommit');
  await p.waitForTimeout(400);
  const upd = await shows();
  check('the update changes only what the text said', upd.length === 1 && upd[0].boothFee === 450 && upd[0].juryFee === 35 && upd[0].applyBy === '2027-02-01' &&
        upd[0].city === 'Riverbend' && upd[0].lat === 39.1, JSON.stringify(upd[0]));
  check('and never touches status, rating, sales, notes or link', upd[0].status === 'accepted' && upd[0].rating === 8 && upd[0].grossSales === 4200 &&
        upd[0].notes === 'corner booth' && upd[0].url === 'https://riverbend.example.org/', JSON.stringify(upd[0]));

  // ---- links ---------------------------------------------------------------------------
  console.log('\n-- links');
  const HOME = 'https://harbordays.example.org/', APPLY = HOME + 'artists/apply';
  pages = {
    [HOME]: { title: 'Harbor Days Art Fair', words: 'Harbor Days Art Fair\nA weekend by the water.', events: [{ name: 'Harbor Days Art Fair', startDate: '2027-07-10', endDate: '2027-07-11', city: 'Port Calder', state: 'FL', place: '', url: '' }],
      links: [{ text: 'Artist application', url: APPLY }, { text: 'Apply on ZAPP', url: 'https://www.zapplication.org/event-info.php?ID=5' }, { text: 'Parking', url: HOME + 'parking' }] },
    [APPLY]: { title: 'Apply', words: 'Application deadline: March 1, 2027\nJury fee: $30\nBooth fee: $375' }
  };
  await fresh();
  await paste('harbordays.example.org');
  await reviewed();
  check('a link is opened and its page read', (await val('name')) === 'Harbor Days Art Fair' && (await val('startDate')) === '2027-07-10' &&
        (await val('endDate')) === '2027-07-11' && (await val('city')) === 'Port Calder' && (await val('url')).startsWith('https://harbordays.example.org'), opened.join(' '));
  const more = await p.$$eval('#impMore [data-more-link]', els => els.map(e => e.dataset.moreLink));
  check('missing fees: it offers that site\'s own application page, and only that', more.join() === APPLY, more.join(' '));
  await p.fill('#impReviewHost [data-field="juryFee"]', '20');
  await p.dispatchEvent('#impReviewHost [data-field="juryFee"]', 'change');
  await p.click('#impMore [data-more-link]');
  await p.waitForFunction(() => /filled in/.test((document.querySelector('#impMoreNote') || {}).textContent || ''));
  check('reading it fills the blanks and leaves what was there', (await val('applyBy')) === '2027-03-01' && (await val('boothFee')) === '375' && (await val('juryFee')) === '20',
        [await val('applyBy'), await val('boothFee'), await val('juryFee')].join());

  const cat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tracker', 'catalogue.json'), 'utf8')).shows.find(s => /zapplication\.org\/event-info\.php\?ID=\d+$/.test(s.url) && s.lat);
  opened.length = 0;
  await fresh();
  await paste(cat.url.replace('https://www.', 'http://') + '&utm_source=share');
  await reviewed();
  check('a Zapplication link that is in All shows is filled in from there', (await val('name')) === cat.name && (await val('startDate')) === cat.startDate, await val('name'));
  check('with no page opened', opened.length === 0, opened.join(' '));
  await p.click('#impCommit');
  await p.waitForTimeout(400);
  const linked = (await shows()).find(s => s.name === cat.name);
  check('and it stays linked to its record there', linked && linked.catalogueId === cat.id && linked.source === 'catalogue' && linked.checkedAt === '', JSON.stringify(linked));

  await fresh();
  await paste('https://gone.example.org/x');
  await p.waitForSelector('#impHelp:not([hidden])');
  check('a link that will not open says why, and offers a screenshot', /isn't there/.test(await p.textContent('#impParseNote')) && await p.isVisible('#impHelp [data-help-photo]'));
  await p.click('#impClose');

  // ---- the Paste button -----------------------------------------------------------------
  console.log('\n-- the Paste button');
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  await fresh();
  await p.evaluate(u => navigator.clipboard.writeText(u), HOME);
  await p.click('#impPasteBtn');
  await reviewed();
  check('a copied link goes straight to the review', (await val('name')) === 'Harbor Days Art Fair');
  await fresh();
  await p.evaluate(async src => {
    const blob = await (await fetch(src)).blob();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  }, ORIGIN + '/build/fixtures/files/show-screenshot.png');
  await p.click('#impPasteBtn');
  await reviewed();
  check('so does a copied screenshot', (await val('name')) === 'Riverbend Art Fair');

  // ---- a list ------------------------------------------------------------------------------
  await p.click('#impClose');
  await fresh();
  await p.click('#impTabCsv');
  check('a spreadsheet has its own screen, one tap in', await p.isVisible('#impPaneCsv') && (await p.textContent('#impTitle')) === 'Import a list');

  check('no page errors along the way', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { fails.forEach(f => console.log('  - ' + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
