/* ==========================================================================
   Demo mode (docs/product-plan.md, C5): ?demo=1 opens an invented sample
   season in this tab's own storage, so a demo on Isaac's phone or laptop
   never touches his real season, and nothing reaches the studio.

   Usage:
     python3 -m http.server 8765     # from the repo root
     node build/demo-tests.cjs
   ========================================================================== */
const { chromium } = require('playwright');
const fs = require('fs');

const EXECUTABLE = process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const ROOT = 'http://127.0.0.1:8765/tracker/';
let pass = 0; const fails = [];
const check = (n, ok, d) => { if (ok) { pass++; console.log('  PASS  ' + n); }
  else { fails.push(n + (d ? ' — ' + d : '')); console.log('  FAIL  ' + n + (d ? '  — ' + d : '')); } };

const REAL = {
  schemaVersion: 1,
  shows: [{ id: 'real-1', name: 'My Real Spring Show', city: 'Athens', state: 'GA', startDate: '2027-04-10', status: 'applied' }]
};

(async () => {
  const b = await chromium.launch(fs.existsSync(EXECUTABLE) ? { executablePath: EXECUTABLE } : {});
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const errs = [], v1 = [];
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  await ctx.route(/^http:\/\/127\.0\.0\.1:8765\/v1\//, r => { v1.push(r.request().url()); r.abort(); });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));

  // A device that already has a real season, and a studio sign-in on record.
  await p.goto(ROOT + 'version.json');
  await p.evaluate(real => {
    localStorage.clear();
    localStorage.setItem('artShowTracker.db', JSON.stringify(real));
    localStorage.setItem('artShowTracker.theme', 'light');
  }, REAL);
  await p.goto(ROOT + 'index.html', { waitUntil: 'load' });
  await p.waitForTimeout(400);
  const before = await p.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
  check('setup: the real season shows on the ledger', await p.evaluate(() => document.body.innerText.includes('My Real Spring Show')));

  await p.goto(ROOT + 'index.html?demo=1', { waitUntil: 'load' });
  await p.waitForTimeout(500);
  const body = await p.evaluate(() => document.body.innerText);
  check('the demo shows the invented sample season', body.includes('Sample: Harbor Lights Art Fair') && !body.includes('My Real Spring Show'));
  check('a banner says it is a demo, with the way out',
    await p.evaluate(() => { const b = document.getElementById('demoBanner'); return !!b && /invented/.test(b.textContent) && /\?demo=0$/.test(b.querySelector('a').getAttribute('href')); }));
  check('no welcome over the demo', await p.evaluate(() => { const w = document.querySelector('.modal.welcome'); return !w || w.hidden; }));

  // Use it: change a status and add a show through the store, as the page does.
  await p.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('artShowTracker.db'));
    db.shows[0].status = 'declined';
    db.shows.push({ id: 'demo-added', name: 'Added During Demo', status: 'interested' });
    localStorage.setItem('artShowTracker.db', JSON.stringify(db));
    localStorage.setItem('artShowTracker.theme', 'dark');
  });

  await p.goto(ROOT + 'calendar.html', { waitUntil: 'load' });
  await p.waitForTimeout(400);
  check('the demo carries on across pages in the tab', await p.evaluate(() => window.AST_DEMO === true && !!document.getElementById('demoBanner')));
  await p.goto(ROOT + 'browse.html', { waitUntil: 'load' });
  await p.waitForTimeout(400);
  check('the catalogue opens in the demo too', await p.evaluate(() => window.AST_DEMO === true && !!document.getElementById('demoBanner')));

  // The real storage, read from a fresh tab (no demo there), is exactly as it was.
  const peek = await ctx.newPage();
  await peek.goto(ROOT + 'version.json');
  const realNow = await peek.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
  await peek.close();
  check('the real season is untouched byte for byte', JSON.stringify(realNow) === JSON.stringify(before), Object.keys(realNow).join(','));

  // Sign-in is refused inside the demo.
  await p.goto(ROOT + 'index.html#account', { waitUntil: 'load' });
  await p.waitForTimeout(300);
  const refused = await p.evaluate(() => window.ASTStudio && window.ASTStudio.requestCode
    ? window.ASTStudio.requestCode('someone@example.com').then(() => 'sent', e => e.message) : 'no-api');
  check('signing in is refused in the demo', /off in the demo/.test(refused), refused);
  check('nothing was sent to the studio', v1.length === 0, v1.join(' '));

  // Another tab is the real app.
  const p2 = await ctx.newPage();
  await p2.goto(ROOT + 'index.html', { waitUntil: 'load' });
  await p2.waitForTimeout(400);
  check('another tab shows the real season, not the demo', await p2.evaluate(() => document.body.innerText.includes('My Real Spring Show') && !window.AST_DEMO && !document.getElementById('demoBanner')));
  await p2.close();

  // Leaving clears the demo and returns to the real season.
  await p.goto(ROOT + 'index.html?demo=0', { waitUntil: 'load' });
  await p.waitForTimeout(400);
  check('?demo=0 leaves: the real season is back', await p.evaluate(() => document.body.innerText.includes('My Real Spring Show') && !window.AST_DEMO && !document.getElementById('demoBanner')));
  check('and the demo\'s own copy is gone', await p.evaluate(() => { for (let i = 0; i < sessionStorage.length; i++) if (/^astDemo/.test(sessionStorage.key(i))) return false; return true; }));
  await p.goto(ROOT + 'calendar.html', { waitUntil: 'load' });
  check('and it stays left on the next page', await p.evaluate(() => !window.AST_DEMO));

  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log('\n' + pass + '/' + (pass + fails.length) + ' passed');
  if (fails.length) { console.log('FAILED:\n  ' + fails.join('\n  ')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
