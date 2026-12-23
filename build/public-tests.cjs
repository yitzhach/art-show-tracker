/* ==========================================================================
   The public basics (docs/product-plan.md, C7): a privacy page and a terms
   page, both marked draft until Isaac has read them, reachable from the menu
   on every page; and every page carries a description and link-preview tags.

   Usage:
     python3 -m http.server 8765     # from the repo root
     node build/public-tests.cjs
   ========================================================================== */
const { chromium } = require('playwright');
const fs = require('fs');

const EXECUTABLE = process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const ROOT = 'http://127.0.0.1:8765/tracker/';
const PAGES = ['index.html', 'browse.html', 'calendar.html', 'expenses.html', 'contacts.html', 'jury.html', 'map.html', 'privacy.html', 'terms.html'];
let pass = 0; const fails = [];
const check = (n, ok, d) => { if (ok) { pass++; console.log('  PASS  ' + n); }
  else { fails.push(n + (d ? ' — ' + d : '')); console.log('  FAIL  ' + n + (d ? '  — ' + d : '')); } };

(async () => {
  const b = await chromium.launch(fs.existsSync(EXECUTABLE) ? { executablePath: EXECUTABLE } : {});
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(ROOT + 'version.json');
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('artShowTracker.welcomed', 'test'); });

  for (const f of ['privacy.html', 'terms.html']) {
    await p.goto(ROOT + f, { waitUntil: 'load' });
    const r = await p.evaluate(() => ({
      draft: /^Draft\./.test((document.querySelector('.doc-draft') || {}).textContent || ''),
      menu: !!document.getElementById('navMenuBtn'),
      wide: document.documentElement.scrollWidth <= window.innerWidth + 1,
      text: document.body.innerText
    }));
    check(f + ' opens, says it is a draft, has the menu and fits a phone', r.draft && r.menu && r.wide, JSON.stringify({ draft: r.draft, menu: r.menu, wide: r.wide }));
    if (f === 'privacy.html') {
      check('privacy says contacts never leave the device', /Collectors and contacts never leave your device/.test(r.text));
      check('privacy names Anthropic for the assistant and lists the services the browser talks to',
        /Anthropic/.test(r.text) && ['Google Fonts', 'OpenStreetMap', 'OSRM', 'Open-Meteo', 'Supabase'].every(s => r.text.includes(s)));
    }
    /* On a phone the theme switch is in the menu, so the header keeps to one line. */
    await p.click('#navMenuBtn');
    await p.click('#navTheme');
    check(f + ': the theme button works', await p.evaluate(() => document.documentElement.getAttribute('data-theme') === 'dark' && !document.getElementById('iconMoon').hidden));
    if (!(await p.isVisible('#navTheme'))) await p.click('#navMenuBtn');
    await p.click('#navTheme');
  }

  await p.goto(ROOT + 'index.html', { waitUntil: 'load' });
  await p.click('#navMenuBtn');
  check('the menu links Privacy and Terms', await p.evaluate(() => {
    const a = [...document.querySelectorAll('#navMenuList .nav-legal a')].filter(x => x.offsetParent).map(x => x.getAttribute('href'));
    return a.join() === 'privacy.html,terms.html';
  }));

  const missing = [];
  for (const f of PAGES) {
    const html = fs.readFileSync(__dirname + '/../tracker/' + f, 'utf8');
    for (const tag of ['name="description"', 'property="og:title"', 'property="og:description"', 'property="og:image" content="https://'])
      if (!html.includes(tag)) missing.push(f + ' ' + tag);
  }
  check('every page has a description and link-preview tags', !missing.length, missing.join('; '));
  check('no page errors', !errs.length, errs.join(' | '));
  await b.close();
  console.log('\n' + pass + '/' + (pass + fails.length) + ' passed');
  if (fails.length) { console.log('FAILED:\n  ' + fails.join('\n  ')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
