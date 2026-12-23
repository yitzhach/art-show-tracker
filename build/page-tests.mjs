/* ==========================================================================
   POST /page (app-worker.js): opening one link an artist pasted.

   What is worth proving: only this app's own pages can use it; a site whose
   terms forbid automated access is refused before any request is made, also
   when another site redirects there; private addresses are refused; a page's
   published dates come back as facts; and one visitor cannot hammer it.
   No network: every site here is made up and answered below.

   Usage: node build/page-tests.mjs
   ========================================================================== */
import { handlePage } from '../app-worker.js';

let passed = 0; const fails = [];
const check = (name, ok, detail) => {
  if (ok) passed++; else fails.push(name);
  console.log((ok ? '  PASS  ' : '  FAIL  ') + name + (detail ? '  — ' + detail : ''));
};

const HTML = `<!doctype html><html><head><title>Riverbend Art Fair</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Festival","name":"Riverbend Art Fair 2027",
"startDate":"2027-06-05T10:00","endDate":"2027-06-06","location":{"@type":"Place","name":"River Park",
"address":{"addressLocality":"Riverbend","addressRegion":"OH"}}}</script></head>
<body><nav><a href="/artists/apply">Artist application</a></nav><main><h1>Riverbend Art Fair</h1><p>June 5&ndash;6, 2027</p></main></body></html>`;

const asked = [];
const web = async url => {
  asked.push(url);
  const u = new URL(url);
  if (u.pathname === '/away') return new Response(null, { status: 302, headers: { location: 'https://www.zapplication.org/event-info.php?ID=1' } });
  if (u.pathname === '/inside') return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } });
  if (u.pathname === '/gone') return new Response('no', { status: 404 });
  if (u.pathname === '/p.pdf') return new Response('%PDF-1.4 hello', { headers: { 'content-type': 'application/pdf' } });
  return new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
};
let n = 0;
const ask = async (url, over = {}) => {
  const res = await handlePage(new Request('https://ledger.example/page', {
    method: over.method || 'POST',
    headers: { origin: 'origin' in over ? over.origin : 'https://ledger.example', 'cf-connecting-ip': over.ip || 'ip' + n++ },
    ...(over.method === 'GET' ? {} : { body: over.body || JSON.stringify({ url }) })
  }), over.env || {}, web);
  return { status: res.status, cache: res.headers.get('cache-control'), body: await res.json() };
};

const page = await ask('https://riverbendartfair.org/');
check('a show\'s page comes back as words', page.status === 200 && /June 5–6, 2027/.test(page.body.words), String(page.status));
check('with the dates and place it publishes, as facts', page.body.events[0]?.startDate === '2027-06-05' &&
      page.body.events[0]?.endDate === '2027-06-06' && page.body.events[0]?.city === 'Riverbend' && page.body.events[0]?.state === 'OH',
      JSON.stringify(page.body.events));
check('and its links, name and address apart', page.body.links[0]?.text === 'Artist application' &&
      page.body.links[0]?.url === 'https://riverbendartfair.org/artists/apply', JSON.stringify(page.body.links));
check('nothing is cached', page.cache === 'no-store');

const pdf = await ask('https://riverbendartfair.org/p.pdf');
check('a PDF is handed back for the browser to read', pdf.body.kind === 'pdf' && atob(pdf.body.data).startsWith('%PDF'));

asked.length = 0;
for (const [url, name] of [['https://www.zapplication.org/event-info.php?ID=9', 'Zapplication'], ['https://artist.callforentry.org/x', 'CaFÉ'],
  ['https://www.juriedartservices.com/x', 'Juried Art Services'], ['https://www.eventeny.com/x', 'Eventeny'], ['https://festivalnet.com/x', 'FestivalNet']]) {
  const r = await ask(url);
  check(name + ' is refused, by name', r.status === 451 && r.body.error.code === 'blocked_site' && r.body.error.message.includes(name.slice(0, 3)));
}
check('and never asked', asked.length === 0, String(asked.length));
const away = await ask('https://riverbendartfair.org/away');
check('a page that redirects to one of them is not followed', away.status === 451 && asked.length === 1, asked.join(' '));

const inside = await ask('https://riverbendartfair.org/inside');
check('a redirect to a private address is not followed', inside.status === 422 && !asked.some(u => u.includes('169.254')));
for (const url of ['http://127.0.0.1/', 'http://localhost:8080/', 'http://10.0.0.1/x', 'file:///etc/passwd', 'http://printer.local/', 'https://a:b@riverbendartfair.org/']) {
  const before = asked.length, r = await ask(url);
  check('refused without a request: ' + url, r.status === 400 && asked.length === before, String(r.status));
}
check('a link back to this app is refused', (await ask('https://ledger.example/index.html')).status === 400);

const gone = await ask('https://riverbendartfair.org/gone');
check('a missing page says so in words', gone.status === 422 && /isn't there/.test(gone.body.error.message), gone.body.error?.message);

check('another site cannot use it', (await ask('https://riverbendartfair.org/', { origin: 'https://evil.example' })).status === 403);
check('nor a caller that names no site', (await ask('https://riverbendartfair.org/', { origin: '' })).status === 403);
check('GET is refused', (await ask('', { method: 'GET' })).status === 405);
check('nonsense is refused', (await ask('', { body: '{{{' })).status === 400 && (await ask('', { body: '{"url":5}' })).status === 400);

let last; for (let i = 0; i < 17; i++) last = await ask('https://riverbendartfair.org/', { ip: 'same' });
check('one visitor is slowed down', last.status === 429, String(last.status));
const bound = await ask('https://riverbendartfair.org/', { env: { PAGE_LIMIT: { limit: async () => ({ success: false }) } } });
check('and Cloudflare\'s own limit is obeyed', bound.status === 429);

console.log('\n' + passed + ' passed, ' + fails.length + ' failed');
if (fails.length) { fails.forEach(f => console.log('  - ' + f)); process.exit(1); }
