// The Show Tracker's Worker: static files from tracker/, the studio API and
// the studio assistant on the same origin (D-039), and one thing of its own:
// POST /page, which opens a single link an artist pasted into "Add a show"
// and hands its words back. Nothing is stored and no model is called.
import { checkUrl, readPage } from './page-reader.js';

// The same headers tracker/_headers gives every static file. "/" is answered
// here rather than by the asset server, so it needs them attached by hand.
const PAGE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN'
};

const answer = (status, body) => Response.json(body, {
  status, headers: { 'cache-control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
});
const refuse = (status, code, message) => answer(status, { error: { code, message } });

/* A second, smaller fence for when the rate limit binding is not there (a
   local run, a preview): per running copy of this Worker, so only approximate. */
const recent = new Map();
const PER_MINUTE = 15;
function tooMany(who, now) {
  if (recent.size > 2000) recent.clear();
  const hits = (recent.get(who) || []).filter(t => now - t < 60_000);
  hits.push(now);
  recent.set(who, hits);
  return hits.length > PER_MINUTE;
}

/**
 * POST /page { url } -> { kind, url, title, words, events, links, thin } for a
 * web page, or { kind: 'pdf' | 'image', data } for a file the browser reads
 * itself. Only for this app's own pages, a few a minute, and never a site
 * whose terms forbid automated access (page-reader.js holds that list).
 */
export async function handlePage(request, env, fetchFn = (u, i) => fetch(u, i)) {
  if (request.method !== 'POST') return refuse(405, 'bad_request', 'POST a link');
  const here = new URL(request.url);
  /* Browsers set Origin themselves on every POST: another site's page cannot
     use this route as its own reader. */
  if (request.headers.get('origin') !== here.origin) return refuse(403, 'forbidden', 'Only Show Ledger can use this.');

  const who = request.headers.get('cf-connecting-ip') || 'local';
  let limited = tooMany(who, Date.now());
  if (!limited && env.PAGE_LIMIT) {
    try { limited = !(await env.PAGE_LIMIT.limit({ key: who })).success; } catch (_) { /* the count above still holds */ }
  }
  if (limited) return refuse(429, 'slow_down', 'That is a lot of links in one minute. Wait a moment, then try again.');

  const text = await request.text().catch(() => '');
  let url = '';
  try { url = text.length <= 4000 ? JSON.parse(text).url : ''; } catch (_) { /* answered just below */ }
  if (typeof url !== 'string' || !url.trim() || url.length > 2000) return refuse(400, 'bad_request', 'Send one link.');

  const ok = checkUrl(url);
  if (ok.refused) return refuse(ok.blocked ? 451 : 400, ok.blocked ? 'blocked_site' : 'bad_link', ok.refused);
  if (ok.url.hostname === here.hostname) return refuse(400, 'bad_link', 'That is a link to this app, not to a show.');

  const page = await readPage(url, fetchFn);
  if (!page.ok) return refuse(page.blocked ? 451 : 422, page.blocked ? 'blocked_site' : 'unreadable', page.reason);
  if (page.kind === 'pdf' || page.kind === 'image') {
    return answer(200, { kind: page.kind, url: page.url, title: page.title, data: page.data,
                         mediaType: page.kind === 'pdf' ? 'application/pdf' : page.mediaType });
  }
  return answer(200, { kind: 'html', url: page.url, title: page.title, words: page.words,
                       events: page.events, thin: page.thin,
                       links: page.links.map(l => { const at = l.lastIndexOf(' → '); return { text: l.slice(0, at), url: l.slice(at + 3) }; }) });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/v1/')) return env.API.fetch(request);
    if (url.pathname.startsWith('/assistant/')) {
      if (!env.ASSISTANT) return Response.json({ error: { code: 'not_found', message: 'The assistant is not switched on here' } }, { status: 404 });
      return env.ASSISTANT.fetch(request);
    }
    if (url.pathname === '/page') return handlePage(request, env);
    if (url.pathname === '/') {
      const page = await env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
      const res = new Response(page.body, page);
      for (const [name, value] of Object.entries(PAGE_HEADERS)) {
        if (!res.headers.has(name)) res.headers.set(name, value);
      }
      return res;
    }
    return env.ASSETS.fetch(request);
  }
};
