/* ==========================================================================
   Tests for the Send to tracker bookmark button (tracker/send-button.js,
   tracker/send.html, the #send= handler in index.html).

   Part 1 is pure node: the bookmark's code and the reader of what it sends.
   Part 2 runs the bookmark on a stand-in Zapplication page (served by the
   test, never the real site) and checks that the ledger opens Add shows on
   that page's shows, saves nothing, and that the setup page hands out the
   same code.

   Usage:
     python3 -m http.server 8765     # from the repo root (part 2 only)
     node build/send-tests.cjs
   ========================================================================== */
const fs = require('fs');
const path = require('path');

global.window = {};
require('../tracker/send-button.js');
const S = window.ASTSendButton;

let pass = 0; const fails = [];
const check = (n, ok, d) => { if (ok) { pass++; console.log('  PASS  ' + n); }
  else { fails.push(n + (d ? ' — ' + d : '')); console.log('  FAIL  ' + n + (d ? '  — ' + d : '')); } };

const ROOT = 'http://127.0.0.1:8765/tracker/';
const ZAPP = fs.readFileSync(path.join(__dirname, 'fixtures', 'paste', 'zapp-list.txt'), 'utf8');

// ---- part 1 ----------------------------------------------------------------
console.log('\n-- the bookmark and what it sends');
const code = S.source(ROOT + 'send.html');
check('the bookmark is a javascript: address for this site\'s ledger',
      code.startsWith('javascript:') && code.indexOf('http://127.0.0.1:8765/tracker/index.html') !== -1);
const live = S.source('https://art-show-tracker.example.dev/send.html?v=1');
check('on the live site (ledger served at the root) it opens /index.html, not /tracker/index.html',
      live.indexOf('"https://art-show-tracker.example.dev/index.html"') !== -1 && live.indexOf('/tracker/') === -1, live.slice(0, 120));
check('it has no % or # in it (browsers decode or cut those in a bookmark)', !/[%#]/.test(code));
check('it is short enough to paste into a bookmark', code.length < 800, String(code.length));
check('it is valid JavaScript', (() => { try { new Function(code.slice('javascript:'.length)); return true; } catch (e) { return false; } })());
/* The Shortcut's step, run as the iPhone runs it: page in, completion() out. */
const step = S.shortcut('https://art-show-tracker.example.dev/send.html');
const run = (document) => { let out; new Function('getSelection', 'document', 'location', 'completion', step)(
  () => '', document, { href: 'https://www.zapplication.org/event-info.php?ID=1' }, v => { out = v; }); return out; };
const handed = run({ title: 'Lantern Bay', body: { innerText: 'Lantern Bay Fine Art Fair\n\n\n\nMay 1-2, 2027' } }) || '';
const got = S.decode(handed.slice(handed.indexOf('#')));
check('the iPhone Shortcut\'s code hands back this ledger\'s address with the page in it',
      handed.startsWith('https://art-show-tracker.example.dev/index.html#send=') && got && got.title === 'Lantern Bay' &&
      got.text === 'Lantern Bay Fine Art Fair\n\nMay 1-2, 2027' && /ID=1$/.test(got.url), JSON.stringify(got));
check('it always answers, even on a page it cannot read, or the Shortcut would hang', /^https:.*#send=/.test(run(null) || ''));
const pack = o => '#send=' + encodeURIComponent(JSON.stringify(o));
const back = S.decode(pack({ v: 1, t: 'Lantern Bay', u: 'https://www.zapplication.org/event-info.php?ID=1', x: 'Lantern Bay Fine Art Fair' }));
check('what it sends reads back as title, link and text', back && back.title === 'Lantern Bay' &&
      back.url === 'https://www.zapplication.org/event-info.php?ID=1' && back.text === 'Lantern Bay Fine Art Fair', JSON.stringify(back));
check('a link that is not a web address is dropped', S.decode(pack({ u: 'javascript:alert(1)', x: 'hi' })).url === '');
check('broken or foreign fragments are ignored', S.decode('#send=%E0%A4%A') === null && S.decode('#account') === null &&
      S.decode('#send=' + encodeURIComponent('"just a string"')) === null);
check('the text is capped', S.decode(pack({ x: 'a'.repeat(S.MAX_TEXT + 50) })).text.length === S.MAX_TEXT);

// ---- part 2 ----------------------------------------------------------------
(async () => {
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
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const errs = [];
  const zappHits = [];
  // A stand-in for a Zapplication page. The real site is never contacted.
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  await ctx.route('https://www.zapplication.org/**', r => {
    zappHits.push(r.request().url());
    const short = /short/.test(r.request().url());
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>My Applications | ZAPP</title><body>' +
      (short ? '<p>Log in</p>' : '<nav>Home  Events  My Applications  Log out</nav><h1>My Applications</h1><pre id="list">' + esc(ZAPP) + '</pre>') +
      '</body>' });
  });
  ctx.on('page', pg => pg.on('pageerror', e => errs.push(e.message)));
  const bookmark = S.source(ROOT + 'send.html').slice('javascript:'.length);

  async function tap(page) {
    const popupP = ctx.waitForEvent('page', { timeout: 4000 }).catch(() => null);
    await page.evaluate(bookmark);
    const popup = await popupP;
    const t = popup || page;
    await t.waitForLoadState('load');
    await t.waitForTimeout(600);
    return t;
  }

  console.log('\n-- tapping the button on a Zapplication applications page');
  const zap = await ctx.newPage();
  await zap.goto('https://www.zapplication.org/my-applications.php', { waitUntil: 'load' });
  const led = await tap(zap);
  check('it opens the ledger', led.url().startsWith(ROOT + 'index.html'), led.url());
  check('the text left the address at once (a reload sends nothing again)', !/#send=/.test(led.url()), led.url());
  check('Add shows opens instead of the welcome', await led.isVisible('#importModal') && !(await led.isVisible('#welForm')));
  const rows = await led.$$eval('#impReviewHost tbody tr', r => r.length);
  check('it reads the page at once: one row for each of the three shows', rows === 3, String(rows));
  check('the page\'s address is kept as the link', (await led.inputValue('#impPasteLink')) === 'https://www.zapplication.org/my-applications.php');
  check('the Zapplication page stays open in its own tab', zap.url().startsWith('https://www.zapplication.org/'));
  check('nothing is saved before Import', await led.evaluate(() => {
    let n = 0; for (let i = 0; i < localStorage.length; i++) { const v = localStorage.getItem(localStorage.key(i)) || ''; if (/Lantern Bay/.test(v)) n++; }
    return n === 0;
  }));
  check('the tracker asked the Zapplication page for nothing (only the artist\'s own load)', zappHits.length === 1, zappHits.join(' | '));
  await led.close();

  console.log('\n-- only the part the artist selected');
  await zap.evaluate(() => {
    const pre = document.getElementById('list'), t = pre.firstChild, s = pre.textContent;
    const a = s.indexOf('Oakmere'), z = s.indexOf('Tidewater');
    const r = document.createRange(); r.setStart(t, a); r.setEnd(t, z);
    getSelection().removeAllRanges(); getSelection().addRange(r);
  });
  const led2 = await tap(zap);
  const name = await led2.evaluate(() => { const el = document.querySelector('#impReviewHost [data-field="name"]'); return el && el.value; });
  check('a selection sends only that show', name === 'Oakmere Spring Arts Festival', String(name));
  await led2.close();

  console.log('\n-- a page with almost no text');
  await zap.goto('https://www.zapplication.org/short.php', { waitUntil: 'load' });
  const led3 = await tap(zap);
  const note = await led3.textContent('#impParseNote');
  check('it says the page gave almost no text and what to do', /almost no text/.test(note) && /select/.test(note), note);
  await led3.close();

  console.log('\n-- the setup page');
  const setup = await ctx.newPage();
  await setup.goto(ROOT + 'send.html', { waitUntil: 'load' });
  const href = await setup.getAttribute('#sendLink', 'href');
  check('the button on the page is the bookmark for this site', href === S.source(ROOT + 'send.html'), href && href.slice(0, 80));
  check('the code box holds the same code', (await setup.inputValue('#sendCode')) === href);
  await setup.click('#sendLink');
  await setup.waitForTimeout(200);
  check('tapping the button on its own page goes nowhere and says how to add it',
        setup.url() === ROOT + 'send.html' && /bookmarks bar/.test(await setup.textContent('#sendCopied')));
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:8765' });
  await setup.click('#sendCopy');
  await setup.waitForTimeout(200);
  check('Copy says it copied', /Copied/.test(await setup.textContent('#sendCopied')), await setup.textContent('#sendCopied'));
  check('it gives iPhone steps and computer steps', /On iPhone/.test(await setup.textContent('main')) && /On a computer/.test(await setup.textContent('main')));
  await setup.click('#shortCopy');
  await setup.waitForTimeout(200);
  check('the Shortcut\'s code copies, and is this site\'s', await setup.evaluate(() => navigator.clipboard.readText()) === S.shortcut(ROOT + 'send.html'));
  check('the setup page has the menu and the version stamp', await setup.evaluate(() => !!document.querySelector('#buildStamp')));

  const idx = await ctx.newPage();
  await idx.goto(ROOT + 'index.html', { waitUntil: 'load' });
  await idx.evaluate(() => window.ASTImportUI.open());
  check('Add shows points iPhone users to the button', await idx.evaluate(() =>
    !!document.querySelector('#impPanePaste a[href="send.html"]')));

  check('no page errors along the way', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
  finish();
})().catch(e => { console.error(e); process.exit(1); });

function finish() {
  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { fails.forEach(f => console.log('  - ' + f)); process.exit(1); }
}
