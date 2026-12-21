/* ==========================================================================
   Browser tests for the first five minutes (docs/product-plan.md, C1).

   A browser never used here opens on a welcome: two sentences, what you
   make, what it sells for. The answers become the fit profile and the artist
   lands in the catalogue ranked for that work. A returning browser (a show,
   a profile, an account, or having answered once) goes straight to the
   ledger, and so does a share to the app or a link to Account & sync.

   Usage:
     python3 -m http.server 8765     # from the repo root
     node build/welcome-tests.cjs
   ========================================================================== */
const { chromium } = require('playwright');
const fs = require('fs');

const EXECUTABLE = process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const ROOT = 'http://127.0.0.1:8765/tracker/';
let pass = 0; const fails = [];
const check = (n, ok, d) => { if (ok) { pass++; console.log('  PASS  ' + n); }
  else { fails.push(n + (d ? ' — ' + d : '')); console.log('  FAIL  ' + n + (d ? '  — ' + d : '')); } };

(async () => {
  const b = await chromium.launch(fs.existsSync(EXECUTABLE) ? { executablePath: EXECUTABLE } : {});
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());

  const fresh = async (path = 'index.html') => {
    await p.goto(ROOT + 'version.json');
    await p.evaluate(() => localStorage.clear());
    await p.goto(ROOT + path, { waitUntil: 'load' });
    await p.waitForTimeout(500);
  };
  const shown = () => p.evaluate(() => !!document.querySelector('#welcomeModal'));

  // ---- a new browser lands on the welcome ----------------------------------
  await fresh();
  const w = await p.evaluate(() => {
    const m = document.querySelector('#welcomeModal');
    if (!m) return null;
    const card = m.querySelector('.modal-card');
    return {
      title: m.querySelector('#welTitle').textContent,
      lede: m.querySelector('.wel-lede').textContent,
      makes: m.querySelectorAll('#welMake option').length,
      prices: [...m.querySelectorAll('input[name=welPrice]')].map(i => i.value),
      checked: (m.querySelector('input[name=welPrice]:checked') || {}).value,
      cardEvents: getComputedStyle(card).pointerEvents,
      outerEvents: getComputedStyle(m).pointerEvents,
      focused: document.activeElement && document.activeElement.id
    };
  });
  check('a new browser opens on the welcome', !!w && w.title === 'Welcome to Show Ledger', JSON.stringify(w));
  check('it says what this is in two sentences', !!w && w.lede.split('. ').length === 2 && /ranks juried art fairs/.test(w.lede) && /private to you/.test(w.lede), w && w.lede);
  check('it asks what you make (every discipline) and what it sells for (every band, and not sure)',
    !!w && w.makes === 11 && w.prices.join(',') === 'under_500,500_2000,2000_10000,over_10000,' && w.checked === '', JSON.stringify(w));
  check('the dialog takes clicks and blocks the page under it (not transparent scaffolding)', !!w && w.cardEvents === 'auto' && w.outerEvents === 'auto', JSON.stringify(w));
  check('the first question has focus', !!w && w.focused === 'welMake', w && w.focused);

  await p.click('#welGo');
  await p.waitForTimeout(200);
  check('without an answer it stays, and says why', await shown() && /Choose what you make first/.test(await p.textContent('#welNote')) && /index\.html$/.test(p.url()));

  await p.selectOption('#welMake', 'sculpture');
  await p.check('input[name=welPrice][value=over_10000]');
  await Promise.all([p.waitForURL(/browse\.html$/), p.click('#welGo')]);
  await p.waitForTimeout(800);
  const after = await p.evaluate(() => ({
    profile: JSON.parse(localStorage.getItem('artShowTracker.artistProfile') || 'null'),
    welcomed: !!localStorage.getItem('artShowTracker.welcomed'),
    disc: (document.querySelector('#pfDiscipline') || {}).value,
    band: (document.querySelector('#pfBand') || {}).value,
    cards: document.querySelectorAll('#cards .card').length
  }));
  check('the answers become the fit profile', !!after.profile && after.profile.discipline === 'sculpture' && after.profile.priceBand === 'over_10000', JSON.stringify(after.profile));
  check('and the artist lands on the catalogue ranked for that work', after.disc === 'sculpture' && after.band === 'over_10000' && after.cards > 0, JSON.stringify(after));
  await p.goto(ROOT + 'index.html', { waitUntil: 'load' });
  await p.waitForTimeout(500);
  check('back on the ledger, the welcome does not come again', after.welcomed && !(await shown()));

  // ---- "Not now" ----------------------------------------------------------
  await fresh();
  await p.click('#welSkip');
  await p.waitForTimeout(200);
  const skipped = await p.evaluate(() => ({
    gone: !document.querySelector('#welcomeModal'),
    empty: !!document.querySelector('#emptyStart'),
    profile: localStorage.getItem('artShowTracker.artistProfile'),
    focus: document.activeElement && document.activeElement.getAttribute('href')
  }));
  check('"Not now" leaves the empty ledger with its three ways in, and saves no profile', skipped.gone && skipped.empty && skipped.profile === null, JSON.stringify(skipped));
  check('focus goes to "Browse the shows"', skipped.focus === 'browse.html', skipped.focus);
  await p.reload({ waitUntil: 'load' });
  await p.waitForTimeout(400);
  check('and the welcome does not come back', !(await shown()));
  await fresh();
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  check('Escape is "Not now"', !(await shown()) && !!(await p.evaluate(() => localStorage.getItem('artShowTracker.welcomed'))));

  // ---- a returning browser goes straight to the ledger ----------------------
  await fresh();
  await p.evaluate(async () => { await window.AST.Store.upsert(window.AST.makeShow({ name: 'My own show' })); });
  await p.evaluate(() => localStorage.removeItem('artShowTracker.welcomed'));
  await p.reload({ waitUntil: 'load' });
  await p.waitForTimeout(400);
  check('a browser holding a show never sees it', !(await shown()));

  await p.goto(ROOT + 'version.json');
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('artShowTracker.artistProfile', JSON.stringify({ discipline: 'glass' })); });
  await p.goto(ROOT + 'index.html', { waitUntil: 'load' });
  await p.waitForTimeout(400);
  check('nor one with a saved profile', !(await shown()));

  await fresh('index.html?share_text=Riverbend%20Fine%20Art%20Festival');
  check('a share to the app opens the paste box, not the welcome', !(await shown()) && await p.evaluate(() => !document.querySelector('#importModal').hidden));
  await fresh('index.html#account');
  check('a link to Account & sync opens that, not the welcome', !(await shown()));

  // ---- the pure decision ----------------------------------------------------
  const pure = await p.evaluate(() => {
    const st = (o) => ({ getItem: k => (k in o ? o[k] : null) });
    const W = window.ASTWelcome;
    return [
      W.shouldShow({ shows: 0, synced: false, storage: st({}) }),
      W.shouldShow({ shows: 0, synced: true, storage: st({}) }),
      W.shouldShow({ shows: 0, synced: false, search: '?demo=1', storage: st({}) }),
      W.shouldShow({ shows: 0, synced: false, storage: { getItem() { throw new Error('blocked'); } } })
    ];
  });
  check('signed in to an account, in a demo, or with storage blocked: no welcome', pure.join() === 'true,false,false,false', pure.join());

  // ---- at phone size -------------------------------------------------------
  await p.setViewportSize({ width: 390, height: 844 });
  await fresh();
  const phone = await p.evaluate(() => {
    const r = document.querySelector('#welGo').getBoundingClientRect();
    const card = document.querySelector('#welcomeModal .modal-card').getBoundingClientRect();
    const sel = getComputedStyle(document.querySelector('#welMake')).fontSize;
    return { goBottom: r.bottom, cardW: card.width, sel, scrollW: document.documentElement.scrollWidth };
  });
  check('on a phone it is the whole screen, and the button is on it', phone.cardW >= 389 && phone.goBottom <= 844, JSON.stringify(phone));
  check('its select is 16px, so iOS does not zoom', phone.sel === '16px', phone.sel);
  check('nothing scrolls sideways', phone.scrollW <= 390, String(phone.scrollW));

  check('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { fails.forEach(f => console.log('  - ' + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
