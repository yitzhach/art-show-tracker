// Generated from yitzhach/Art-Talk-Back workers/assistant/src/page-reader.ts (bundle:page-reader): do not edit.

// workers/assistant/src/web.ts
var BLOCKED_SITES = [
  { host: "zapplication.org", name: "Zapplication" },
  { host: "callforentry.org", name: "CaF\xC9 (CallForEntry)" },
  { host: "juriedartservices.com", name: "Juried Art Services" },
  { host: "eventeny.com", name: "Eventeny" },
  { host: "festivalnet.com", name: "FestivalNet" }
];
var TIMEOUT_MS = 12e3;
var MAX_REDIRECTS = 5;
var MAX_HTML_BYTES = 25e5;
var MAX_PDF_BYTES = 44e5;
var MAX_IMAGE_BYTES = 36e5;
var MAX_TEXT_CHARS = 3e4;
var MAX_LINKS = 60;
var IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];
var USER_AGENT = "Mozilla/5.0 (compatible; StudioAssistant/1.0; opens one page an artist asked it to read)";
var TRAIL = /[).,;:!?'"\]>}]+$/;
function toUrl(raw) {
  let s = raw.trim().replace(TRAIL, "");
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s.replace(/^\/+/, "")}`;
  try {
    const u = new URL(s);
    u.hash = "";
    return u;
  } catch {
    return null;
  }
}
var blockedSite = (host) => BLOCKED_SITES.find((b) => host === b.host || host.endsWith(`.${b.host}`));
function checkUrl(raw) {
  const u = toUrl(raw);
  if (!u) return { refused: "That isn't a link I can open." };
  if (u.protocol !== "https:" && u.protocol !== "http:") return { refused: "Only http and https links can be opened." };
  if (u.username || u.password) return { refused: "A link with a password in it isn't opened." };
  if (u.port && u.port !== "80" && u.port !== "443") return { refused: "Only links on the usual web ports are opened." };
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (/^\[.*\]$/.test(host) || /^\d+(\.\d+){3}$/.test(host) || /^\d+$/.test(host) || /^0x/i.test(host)) return { refused: "Links to a bare internet address aren't opened; use the site's name." };
  if (!host.includes(".") || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|invalid|test|example)$/.test(host)) {
    return { refused: "That isn't a public website." };
  }
  const b = blockedSite(host);
  if (b) return { refused: `${b.name}'s terms don't allow its pages to be opened by any automated means, so I don't open them.`, blocked: b.name };
  return { url: u };
}
async function readCapped(res, max) {
  const declared = Number(res.headers.get("content-length") ?? "");
  if (declared > max) {
    await res.body?.cancel().catch(() => {
    });
    return null;
  }
  if (!res.body) return new Uint8Array();
  const reader = res.body.getReader();
  const parts = [];
  let n = 0;
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) {
      await reader.cancel().catch(() => {
      });
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}
function base64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}
var hostOf = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};
async function readPage(raw, fetchFn) {
  const first = checkUrl(raw);
  if ("refused" in first) return { ok: false, url: raw, reason: first.refused, ...first.blocked ? { blocked: first.blocked } : {} };
  let url = first.url;
  let res = null;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    for (let hop = 0; ; hop++) {
      res = await fetchFn(url.toString(), {
        method: "GET",
        redirect: "manual",
        signal,
        headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml,application/pdf,image/*;q=0.8,text/plain;q=0.7,*/*;q=0.5", "accept-language": "en-US,en;q=0.8" }
      });
      if (res.status < 300 || res.status >= 400 || res.status === 304) break;
      const loc = res.headers.get("location");
      await res.body?.cancel().catch(() => {
      });
      if (!loc || hop >= MAX_REDIRECTS) return { ok: false, url: url.toString(), reason: "The site kept sending me somewhere else, so I stopped." };
      const next = checkUrl(new URL(loc, url).toString());
      if ("refused" in next) return { ok: false, url: url.toString(), reason: `The site sent me on to a link I don't open: ${next.refused}`, ...next.blocked ? { blocked: next.blocked } : {} };
      url = next.url;
    }
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, url: url.toString(), reason: timedOut ? "The site took too long to answer." : "The site couldn't be reached." };
  }
  const at = url.toString();
  if (!res.ok) {
    await res.body?.cancel().catch(() => {
    });
    const why = res.status === 401 || res.status === 403 ? "The site wouldn't let me in (it may need a sign-in, or it turns away anything that isn't a person's browser)." : res.status === 404 || res.status === 410 ? "That page isn't there any more (the site says not found)." : res.status === 429 ? "The site asked me to slow down." : `The site answered with an error (${res.status}).`;
    return { ok: false, url: at, reason: why };
  }
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const looksPdf = type === "application/pdf" || type === "application/octet-stream" && /\.pdf$/i.test(url.pathname);
  if (looksPdf) {
    const bytes2 = await readCapped(res, MAX_PDF_BYTES);
    if (!bytes2) return { ok: false, url: at, reason: "That PDF is over 4 MB, too large to read here. The artist can attach a smaller copy, or screenshots of its pages." };
    if (!(bytes2[0] === 37 && bytes2[1] === 80 && bytes2[2] === 68 && bytes2[3] === 70)) return { ok: false, url: at, reason: "The link said it was a PDF, but what came back isn't one." };
    return { ok: true, kind: "pdf", url: at, title: decodeURIComponent(url.pathname.split("/").pop() || hostOf(at)), data: base64(bytes2), bytes: bytes2.byteLength, links: [] };
  }
  const image = IMAGE_TYPES.find((t) => t === type);
  if (image) {
    const bytes2 = await readCapped(res, MAX_IMAGE_BYTES);
    if (!bytes2) return { ok: false, url: at, reason: "That picture is too large to read here." };
    return { ok: true, kind: "image", url: at, title: decodeURIComponent(url.pathname.split("/").pop() || hostOf(at)), data: base64(bytes2), mediaType: image, bytes: bytes2.byteLength, links: [] };
  }
  const isHtml = type === "text/html" || type === "application/xhtml+xml" || type === "";
  if (!isHtml && type !== "text/plain") {
    await res.body?.cancel().catch(() => {
    });
    return { ok: false, url: at, reason: `That link is a file I can't read (${type || "unknown type"}). A web page, a PDF or a picture works.` };
  }
  const bytes = await readCapped(res, MAX_HTML_BYTES);
  if (!bytes) return { ok: false, url: at, reason: "That page is too large to read here." };
  const body = new TextDecoder(charsetOf(res.headers.get("content-type")), { fatal: false, ignoreBOM: false }).decode(bytes);
  if (type === "text/plain") {
    const text = clip(body.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim());
    return { ok: true, kind: "text", url: at, title: hostOf(at), content: text, links: [], words: text, events: [], thin: false };
  }
  const page = readHtml(body, url);
  return { ok: true, kind: "html", url: at, title: page.title, content: page.content, links: page.links, words: page.words, events: page.events, thin: page.thin };
}
function charsetOf(contentType) {
  const m = /charset=["']?([\w-]+)/i.exec(contentType ?? "");
  const cs = m?.[1]?.toLowerCase() ?? "utf-8";
  try {
    new TextDecoder(cs);
    return cs;
  } catch {
    return "utf-8";
  }
}
var clip = (s, max = MAX_TEXT_CHARS) => s.length <= max ? s : `${s.slice(0, max)}
[\u2026 the rest of the page was cut: ${s.length - max} more characters]`;
var NAMED = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "\u2013",
  mdash: "\u2014",
  hellip: "\u2026",
  rsquo: "\u2019",
  lsquo: "\u2018",
  rdquo: "\u201D",
  ldquo: "\u201C",
  bull: "\u2022",
  middot: "\xB7",
  copy: "\xA9",
  reg: "\xAE",
  trade: "\u2122",
  times: "\xD7",
  deg: "\xB0",
  frac12: "\xBD",
  eacute: "\xE9",
  egrave: "\xE8",
  aacute: "\xE1",
  agrave: "\xE0",
  oacute: "\xF3",
  uacute: "\xFA",
  iacute: "\xED",
  ntilde: "\xF1",
  ccedil: "\xE7",
  uuml: "\xFC",
  ouml: "\xF6",
  auml: "\xE4",
  Eacute: "\xC9",
  cent: "\xA2",
  pound: "\xA3",
  euro: "\u20AC",
  dollar: "$",
  sect: "\xA7",
  para: "\xB6",
  laquo: "\xAB",
  raquo: "\xBB",
  shy: "",
  zwj: "",
  zwnj: ""
};
function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 1114111 ? String.fromCodePoint(n) : m;
    }
    return NAMED[e] ?? NAMED[e.toLowerCase()] ?? m;
  });
}
var attr = (tag, name) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "").trim() : "";
};
var strip = (html) => decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
var USEFUL = /apply|applica|prospectus|call|artist|exhibitor|vendor|jur(y|ied)|booth|entry|enter|register|info|faq|rules|guideline|schedule|dates|deadline|fee|map|location|direction|about|contact|\.pdf\b/i;
function readHtml(html, base) {
  const head = /<head[\s>][\s\S]*?<\/head>/i.exec(html)?.[0] ?? html.slice(0, 5e4);
  const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const meta = (key) => {
    const tag = metas.find((t) => attr(t, "property").toLowerCase() === key || attr(t, "name").toLowerCase() === key);
    return tag ? attr(tag, "content") : "";
  };
  const title = (meta("og:title") || strip(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "") || hostOf(base.toString())).slice(0, 200);
  const description = (meta("og:description") || meta("description")).slice(0, 600);
  const events = [];
  const facts = [];
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      collectEvents(JSON.parse(m[1].trim()), events, facts);
    } catch {
    }
    if (events.length >= 5) break;
  }
  const seen = /* @__PURE__ */ new Set();
  const found = [];
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attr(`<a ${m[1]}>`, "href");
    if (!href || /^(#|javascript:|mailto:|tel:|data:)/i.test(href)) continue;
    let abs;
    try {
      abs = new URL(href, base);
    } catch {
      continue;
    }
    if (abs.protocol !== "https:" && abs.protocol !== "http:") continue;
    abs.hash = "";
    const key = abs.toString();
    if (seen.has(key) || key === base.toString()) continue;
    seen.add(key);
    const text = (strip(m[2]) || attr(m[2], "alt") || attr(m[2], "aria-label") || attr(`<a ${m[1]}>`, "aria-label") || attr(`<a ${m[1]}>`, "title")).slice(0, 100);
    found.push({ text, url: key, useful: USEFUL.test(`${text} ${abs.pathname}`) });
  }
  const links = [...found.filter((l) => l.useful), ...found.filter((l) => !l.useful)].slice(0, MAX_LINKS);
  const full = (/<body[\s>][\s\S]*$/i.exec(html)?.[0] ?? html).replace(/<!--[\s\S]*?-->/g, " ");
  const mainHtml = /<main\b[\s\S]*<\/main\s*>/i.exec(full)?.[0] ?? "";
  const mainWords = mainHtml ? wordsOf(mainHtml) : "";
  const words = mainWords.length >= 400 ? `${mainWords}

Around it (menus, header, footer):
${clip(wordsOf(full.replace(mainHtml, " ")), 3e3)}` : wordsOf(full);
  const scripts = (html.match(/<script\b/gi) ?? []).length;
  const thin = words.length < 300 && scripts > 2;
  const parts = [
    `Title: ${title}`,
    description ? `Description: ${description}` : "",
    events.length ? `Event details the page publishes:
${events.join("\n")}` : "",
    thin ? "Note: almost no text came with this page; it builds itself in the browser with JavaScript, so its details aren't readable here. Ask the artist for a screenshot, a PDF or the page's copied text." : "",
    `Page text:
${clip(words || "(no text)")}`
  ].filter(Boolean);
  return {
    title,
    content: parts.join("\n\n"),
    links: links.map((l) => `${l.text || "(link)"} \u2192 ${l.url}`),
    words: clip(mainWords.length >= 400 ? mainWords : words),
    events: facts,
    thin
  };
}
function wordsOf(fragment) {
  const flat = fragment.replace(/<(script|style|noscript|svg|template|iframe|canvas|select|head)\b[\s\S]*?<\/\1\s*>/gi, " ").replace(/<(br|hr)\b[^>]*>/gi, "\n").replace(/<\/(td|th)\s*>/gi, " | ").replace(/<li\b[^>]*>/gi, "\n\u2022 ").replace(/<\/?(p|div|section|article|header|footer|main|aside|nav|h[1-6]|ul|ol|li|tr|table|thead|tbody|dl|dt|dd|blockquote|pre|figure|figcaption|address|form|fieldset|details|summary)\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, " ");
  return decodeEntities(flat).split("\n").map((l) => l.replace(/[ \t\u00a0]+/g, " ").replace(/^ \| | \| ?$/g, "").trim()).filter((l) => l && l !== "\u2022" && l !== "|").join("\n").replace(/\n{3,}/g, "\n\n");
}
var EVENT_TYPES = /event|festival|exhibition|fair|show/i;
function collectEvents(node, out, facts, depth = 0) {
  if (!node || typeof node !== "object" || depth > 6 || out.length >= 5) return;
  if (Array.isArray(node)) {
    for (const n of node) collectEvents(n, out, facts, depth + 1);
    return;
  }
  const o = node;
  if (o["@graph"]) collectEvents(o["@graph"], out, facts, depth + 1);
  const types = [].concat(o["@type"] ?? []).map(String);
  if (!types.some((t) => EVENT_TYPES.test(t))) return;
  const str = (v) => typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
  const place = (v) => {
    if (!v || typeof v !== "object") return str(v);
    if (Array.isArray(v)) return v.map(place).filter(Boolean).join("; ");
    const p = v;
    const addr2 = p.address && typeof p.address === "object" ? ["streetAddress", "addressLocality", "addressRegion", "postalCode"].map((k) => str(p.address[k])).filter(Boolean).join(", ") : str(p.address);
    return [str(p.name), addr2].filter(Boolean).join(", ");
  };
  const offers = [].concat(o.offers ?? []).map((x) => {
    const f = x ?? {};
    return [str(f.name), f.price !== void 0 ? `${str(f.price)} ${str(f.priceCurrency)}`.trim() : "", str(f.url)].filter(Boolean).join(" ");
  }).filter(Boolean);
  const line = [
    `- ${types.join("/")}: ${str(o.name) || "(no name)"}`,
    o.startDate ? `starts ${str(o.startDate)}` : "",
    o.endDate ? `ends ${str(o.endDate)}` : "",
    o.location ? `at ${place(o.location)}` : "",
    offers.length ? `offers: ${offers.join("; ")}` : "",
    o.url ? `link ${str(o.url)}` : "",
    o.description ? `\u201C${strip(str(o.description)).slice(0, 300)}\u201D` : ""
  ].filter(Boolean).join(" \xB7 ");
  out.push(line.slice(0, 900));
  const where = [].concat(o.location ?? [])[0] ?? {};
  const addr = where && typeof where === "object" && where.address && typeof where.address === "object" ? where.address : {};
  facts.push({
    name: decodeEntities(str(o.name)).slice(0, 200),
    startDate: str(o.startDate).slice(0, 10),
    endDate: str(o.endDate).slice(0, 10),
    place: place(o.location).slice(0, 300),
    city: str(addr.addressLocality).slice(0, 80),
    state: str(addr.addressRegion).slice(0, 40),
    url: str(o.url).slice(0, 500)
  });
  if (o.subEvent) collectEvents(o.subEvent, out, facts, depth + 1);
}
export {
  BLOCKED_SITES,
  checkUrl,
  readPage
};
