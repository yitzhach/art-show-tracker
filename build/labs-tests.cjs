/* ==========================================================================
   Unfinished features are hidden from newcomers (docs/product-plan.md, P-9
   and C6): the mock jury in the menu, the member network, "Share to
   network", the Pro previews and the calendar's switched-off connections.
   A device that asks with ?labs=1 sees them again (and keeps them until
   ?labs=0). The code and its own suites stay.

   Usage:
     python3 -m http.server 8765     # from the repo root
     node build/labs-tests.cjs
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
  await p.goto(ROOT + 'version.json');
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('artShowTracker.welcomed', 'test'); });

  const visible = sel => p.evaluate(s => [...document.querySelectorAll(s)].map(n => !!(n.offsetWidth || n.offsetHeight || n.getClientRects().length)), sel);
  const look = async (q = '') => {
    const out = {};
    await p.goto(ROOT + 'index.html' + q, { waitUntil: 'load' });
    await p.click('#navMenuBtn');
    out.menu = await p.evaluate(() => [...document.querySelectorAll('#navMenuList .nav-item')].filter(a => a.offsetParent).map(a => a.getAttribute('href')));
    await p.goto(ROOT + 'browse.html', { waitUntil: 'load' });
    await p.waitForTimeout(300);
    out.network = (await visible('#btnNetwork'))[0];
    out.shareNet = (await visible('#rkShare'))[0];
    await p.goto(ROOT + 'expenses.html', { waitUntil: 'load' });
    out.pro = (await visible('#expPro'))[0];
    await p.goto(ROOT + 'calendar.html', { waitUntil: 'load' });
    await p.waitForTimeout(300);
    await p.click('#navMenuBtn');
    await p.click('#btnConnect');
    await p.waitForTimeout(200);
    out.connect = await p.evaluate(() => [...document.querySelectorAll('.cal-sheet button')].filter(x => x.offsetParent).map(x => x.textContent.trim()));
    return out;
  };

  const plain = await look();
  check('the menu does not offer the mock jury', !plain.menu.includes('jury.html') && plain.menu.includes('expenses.html'), JSON.stringify(plain.menu));
  check('the catalogue shows no Network button and no "Share to network"', plain.network === false && plain.shareNet === false, JSON.stringify(plain));
  check('Money shows no Pro previews', plain.pro === false);
  check('the calendar\'s Connect sheet offers only what works: Export', !plain.connect.some(t => /^(Connect|Enable|Create)$/.test(t)) && plain.connect.includes('Export'), JSON.stringify(plain.connect));

  const labs = await look('?labs=1');
  check('?labs=1 brings them all back', labs.menu.includes('jury.html') && labs.network && labs.shareNet && labs.pro && labs.connect.includes('Connect'), JSON.stringify(labs));
  check('and the device keeps it', await p.evaluate(() => localStorage.getItem('artShowTracker.labs') === '1' && document.documentElement.classList.contains('labs')));
  const off = await look('?labs=0');
  check('?labs=0 hides them again', !off.menu.includes('jury.html') && off.network === false, JSON.stringify(off));

  await p.goto(ROOT + 'jury.html', { waitUntil: 'load' });
  check('the mock jury page itself still opens by its address', await p.evaluate(() => !!document.querySelector('h1')));
  check('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { fails.forEach(f => console.log('  - ' + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
