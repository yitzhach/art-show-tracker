/* ==========================================================================
   The app in the hand: an iPhone-sized, touch-only browser.

   What is worth proving: the map opens full screen without the Fullscreen API
   (iPhone Safari has none, which is why the old button did nothing), can be
   left again, and shows its pins; every page has the tab bar and a one-line
   header; the occasional tools are in the menu and still work; the ledger
   starts with the shows; the edit form shows the essentials and opens a fold
   that holds a mistake; nothing scrolls sideways.

   Usage:
     python3 -m http.server 8765     # from the repo root
     node build/phone-tests.cjs
   ========================================================================== */
const { chromium, devices } = require('playwright');
const fs = require('fs');

const EXECUTABLE = process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const ROOT = 'http://127.0.0.1:8765/tracker/';
const PAGES = ['index.html', 'browse.html', 'calendar.html', 'expenses.html', 'contacts.html', 'map.html', 'send.html', 'privacy.html', 'terms.html'];

let pass = 0; const fails = [];
const check = (n, ok, d) => { if (ok) { pass++; console.log('  PASS  ' + n); }
  else { fails.push(n + (d ? ' — ' + d : '')); console.log('  FAIL  ' + n + (d ? '  — ' + d : '')); } };

(async () => {
  const b = await chromium.launch(fs.existsSync(EXECUTABLE) ? { executablePath: EXECUTABLE } : {});
  const { defaultBrowserType, ...iphone } = devices['iPhone 13'];
  const ctx = await b.newContext({ ...iphone, serviceWorkers: 'block' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  /* As on an iPhone: no element can go full screen. */
  await ctx.addInitScript(() => {
    try { localStorage.setItem('artShowTracker.welcomed', 'test'); } catch (_) {}
    delete Element.prototype.requestFullscreen; delete Element.prototype.webkitRequestFullscreen;
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));

  console.log('\n-- every page');
  for (const f of PAGES) {
    await p.goto(ROOT + f + '?demo=1', { waitUntil: 'load' });
    await p.waitForTimeout(250);
    const r = await p.evaluate(() => {
      const bar = document.querySelector('.tabbar'), box = bar && bar.getBoundingClientRect();
      return { tabs: bar ? [...bar.querySelectorAll('a')].length : 0, low: !!box && Math.abs(box.bottom - innerHeight) < 2,
        tall: bar ? Math.min(...[...bar.querySelectorAll('a')].map(a => a.getBoundingClientRect().height)) : 0,
        head: Math.round(document.querySelector('.app-header').getBoundingClientRect().height),
        side: document.documentElement.scrollWidth - innerWidth };
    });
    check(f + ': tab bar at the bottom, one-line header, nothing sideways', r.tabs === 5 && r.low && r.tall >= 44 && r.head <= 72 && r.side <= 0, JSON.stringify(r));
  }

  console.log('\n-- the ledger');
  await p.goto(ROOT + 'index.html?demo=1', { waitUntil: 'load' });
  await p.waitForSelector('.show-row');
  const first = await p.evaluate(() => { const y = document.querySelector('.show-row').getBoundingClientRect().top; return { y, vh: innerHeight,
    small: [...document.querySelectorAll('.show-row .row-info')].map(x => x.getBoundingClientRect().width).filter(w => w && w < 34).length }; });
  check('the first show is on the first screen, near the top', first.y < first.vh * 0.45, JSON.stringify(first));
  check('the info button is big enough to tap', first.small === 0);

  console.log('\n-- the Map button, at the very top');
  const atTop = () => p.evaluate(() => {
    const b = document.querySelector('#btnPhoneMap').getBoundingClientRect(), h = document.querySelector('.app-header').getBoundingClientRect(), t = document.querySelector('.brand h1');
    return { inHeader: b.top >= h.top && b.bottom <= h.bottom && b.left >= 0 && b.right <= innerWidth, tall: b.height,
      hit: document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.id === 'btnPhoneMap',
      name: t.scrollWidth <= t.clientWidth, head: Math.round(h.height), side: document.documentElement.scrollWidth - innerWidth };
  });
  const okTop = r => r.inHeader && r.hit && r.tall >= 44 && r.name && r.head <= 72 && r.side <= 0;
  let top = await atTop();
  check('it is in the header, big enough to tap, and the name still fits', okTop(top), JSON.stringify(top));
  await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await p.waitForTimeout(150);
  top = await atTop();
  check('and is still there at the bottom of the page', await p.evaluate(() => scrollY > 100) && okTop(top), JSON.stringify(top));
  await p.evaluate(() => scrollTo(0, 0));
  /* The fullest header: signed in (the assistant's button) and in Summer. */
  await p.evaluate(() => { AST.Ledger.set('summer'); });
  await p.reload({ waitUntil: 'load' });
  await p.evaluate(() => {
    const a = document.createElement('button'); a.className = 'assistant-top'; a.style.cssText = 'width:34px;height:34px;padding:0;border:1px solid';
    document.querySelector('.header-actions').appendChild(a);
  });
  top = await atTop();
  check('it all fits signed in, in the Summer ledger', okTop(top) && await p.isVisible('.nav-ledger-tag'), JSON.stringify(top));
  await p.evaluate(() => { AST.Ledger.set(''); });
  await p.reload({ waitUntil: 'load' });
  await p.waitForSelector('.show-row');

  console.log('\n-- the map, full screen, with no Fullscreen API');
  await p.click('#btnPhoneMap');
  await p.waitForTimeout(600);
  const map = await p.evaluate(() => {
    const m = document.querySelector('.map-shell').getBoundingClientRect(), l = document.querySelector('.map-shell .leaflet-container').getBoundingClientRect();
    const pins = [...document.querySelectorAll('.map-shell .leaflet-marker-icon')].map(x => x.getBoundingClientRect())
      .filter(r => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight).length;
    const done = document.querySelector('#btnMapClose').getBoundingClientRect();
    return { w: Math.round(m.width), h: Math.round(m.height), mapH: Math.round(l.height), vw: innerWidth, vh: innerHeight, pins, done: done.height,
      top: document.elementFromPoint(done.left + done.width / 2, done.top + done.height / 2).closest('#btnMapClose') !== null };
  });
  check('it fills the screen', map.w === map.vw && Math.abs(map.h - map.vh) < 2 && map.mapH > map.vh * 0.7, JSON.stringify(map));
  check('the shows\' pins are on it', map.pins >= 3, String(map.pins));
  check('and "Done" is on top, big enough to tap', map.top && map.done >= 40, JSON.stringify(map));
  check('the page behind does not scroll', await p.evaluate(() => getComputedStyle(document.documentElement).overflow === 'hidden' || getComputedStyle(document.body).overflow === 'hidden'));
  await p.click('#btnMapClose');
  await p.waitForTimeout(200);
  check('Done goes back to the list', await p.evaluate(() => !document.querySelector('.map-shell').classList.contains('is-sheet')) && await p.isVisible('.show-row'));
  await p.click('#btnPhoneMap');
  await p.waitForTimeout(400);
  check('and it opens again', await p.isVisible('#btnMapClose'));
  await p.click('#btnMapClose');

  console.log('\n-- the menu');
  await p.click('#navMenuBtn');
  const tools = await p.$$eval('.nav-tools .nav-action', els => els.filter(e => e.offsetParent).map(e => e.querySelector('.nav-item-label').textContent));
  check('the occasional tools are in it', ['Share my shows', 'Import a list', 'Back up', 'Restore', 'Light or dark'].every(t => tools.includes(t)), tools.join(', '));
  check('and so is the map', await p.isVisible('#navMenuList .nav-item[href="map.html"]'));
  await p.click('#btnShare');
  await p.waitForTimeout(200);
  check('and work from there', await p.isVisible('#shareModal .modal-card'));
  await p.click('#shrClose');

  console.log('\n-- the edit form');
  await p.click('.show-row .row-main');
  await p.waitForTimeout(300);
  const form = await p.evaluate(() => ({ closed: ['#moreApp', '#moreAfter', '#moreRoute'].filter(s => !document.querySelector(s).open).length,
    name: document.querySelector('#f_name').offsetParent !== null, fee: document.querySelector('#f_boothFee').offsetParent !== null }));
  check('it opens on the essentials, the rest folded', form.closed === 3 && form.name && form.fee, JSON.stringify(form));
  await p.evaluate(() => { document.querySelector('#f_lat').value = '999'; });
  await p.click('#btnSave');
  await p.waitForTimeout(200);
  check('a mistake inside a fold opens it', await p.evaluate(() => document.querySelector('#moreRoute').open));

  console.log('\n-- all shows');
  await p.goto(ROOT + 'browse.html', { waitUntil: 'load' });
  await p.waitForSelector('.card');
  const list = await p.evaluate(() => ({ y: document.querySelector('.card').getBoundingClientRect().top, vh: innerHeight, sum: document.querySelector('#findSum').textContent,
    prof: document.querySelector('#profileBar').offsetParent !== null }));
  check('the first show is on the first screen; the settings wait', list.y < list.vh * 0.6 && !list.prof, JSON.stringify(list));
  check('one line says what decides the order', /Best first for .+, still open/.test(list.sum), list.sum);
  await p.click('#btnFind');
  check('Filters brings them all', await p.isVisible('#pfDiscipline') && await p.isVisible('#fSort') && await p.isVisible('#fStates') && await p.isVisible('#rankerBar'));
  await p.uncheck('#fOpen');
  await p.click('#btnFind');
  check('and the line says what was changed', /closed ones too/.test(await p.textContent('#findSum')), await p.textContent('#findSum'));

  check('no page errors along the way', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { fails.forEach(f => console.log('  - ' + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
