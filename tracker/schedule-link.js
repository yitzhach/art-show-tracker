/* ==========================================================================
   Art Show Tracker: a private schedule link.

   The artist picks shows in Share & export, and this file turns them into a
   link to schedule.html that a friend or family member can open: the list, a
   calendar and a map, read-only, with nothing that leads back into the app.

   The schedule travels inside the link itself, after '#'. A browser never
   sends that part to any server, so the tracker's server never sees or keeps
   the schedule, and nobody can reach it without the link. Anyone the link is
   passed on to can read it, the same as any private link.

   Only public facts go in: the show's name, dates, town, where it is on the
   map, its own website, and whether the artist is in. Never a fee, sales,
   notes, contacts or anything else from the ledger.

   Used by share-ui.js (to make a link) and schedule.html (to read one).
   Classic script, no other dependencies. Publishes window.ASTSchedule.
   ========================================================================== */
(function (root) {
  'use strict';

  var MAX_SHOWS = 60;

  /* Which shows can go on the page, and how each is described there. A show
     the artist is in says nothing extra; every other one says where it stands. */
  var STATUS = {
    accepted:   { code: 'a', label: 'Confirmed',        note: '' },
    waitlist:   { code: 'w', label: 'Waitlist',         note: 'On the waitlist' },
    applied:    { code: 'p', label: 'Applied',          note: 'Applied, waiting to hear' },
    interested: { code: 't', label: 'To be determined', note: 'To be determined, not applied yet' }
  };
  var BY_CODE = {};
  Object.keys(STATUS).forEach(function (k) { BY_CODE[STATUS[k].code] = Object.assign({ status: k }, STATUS[k]); });

  function iso(d) {
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  var ISO = /^\d{4}-\d{2}-\d{2}$/;

  /* "Naples National Art Fair 2027 - 48th Annual" reads as the show's name
     without the edition: drop the year (and a month just before it) and
     whatever follows it. */
  function tidyName(name) {
    var s = String(name || '').trim();
    var t = s.replace(/\s*[-–—:,(]?\s*((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+)?(19|20)\d\d\b.*$/i, '')
             .replace(/[\s\-–—:,]+$/, '').trim();
    return t.length >= 4 ? t : s;
  }

  /** Shows that can go on a schedule page: upcoming, real, in date order. */
  function candidates(shows, from) {
    var today = iso(from || new Date());
    return (shows || []).filter(function (s) {
      return s && s.startDate && ISO.test(s.startDate) && s.source !== 'sample' &&
        STATUS[s.status] && (s.endDate || s.startDate) >= today;
    }).sort(function (a, b) {
      return a.startDate.localeCompare(b.startDate) || String(a.name).localeCompare(String(b.name));
    });
  }

  function num(v) { return typeof v === 'number' && isFinite(v) ? Math.round(v * 1e4) / 1e4 : null; }
  function webUrl(u) { u = String(u || '').trim(); return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : ''; }

  /** What goes in the link, and nothing else. */
  function pack(shows, opts) {
    opts = opts || {};
    return {
      v: 1,
      t: String(opts.title || '').trim().slice(0, 80),
      d: iso(opts.made || new Date()),
      s: (shows || []).slice(0, MAX_SHOWS).map(function (s) {
        return [tidyName(s.name).slice(0, 120), s.startDate, ISO.test(s.endDate || '') ? s.endDate : '',
                String(s.city || '').slice(0, 60), String(s.state || '').slice(0, 30),
                num(s.lat), num(s.lng), (STATUS[s.status] || STATUS.accepted).code, webUrl(s.url)];
      })
    };
  }

  /** A link's payload back as a page can use it, or null if it is not one of ours. */
  function unpack(o) {
    if (!o || typeof o !== 'object' || o.v !== 1 || !Array.isArray(o.s)) return null;
    var shows = [];
    o.s.slice(0, MAX_SHOWS).forEach(function (r) {
      if (!Array.isArray(r) || !ISO.test(String(r[1]))) return;
      var st = BY_CODE[r[7]] || BY_CODE.a;
      var end = ISO.test(String(r[2])) && r[2] >= r[1] ? r[2] : r[1];
      var lat = num(r[5]), lng = num(r[6]);
      shows.push({
        name: String(r[0] || 'A show').slice(0, 120),
        startDate: r[1], endDate: end,
        city: String(r[3] || '').slice(0, 60), state: String(r[4] || '').slice(0, 30),
        lat: lat !== null && Math.abs(lat) <= 90 ? lat : null,
        lng: lng !== null && Math.abs(lng) <= 180 ? lng : null,
        status: st.status, label: st.label, note: st.note,
        url: webUrl(r[8])
      });
    });
    if (!shows.length) return null;
    shows.sort(function (a, b) { return a.startDate.localeCompare(b.startDate); });
    return { title: String(o.t || '').slice(0, 80), made: ISO.test(String(o.d)) ? o.d : '', shows: shows };
  }

  /* ---- bytes <-> link text ------------------------------------------------ */
  function b64url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64url(s) {
    var bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function pipe(bytes, stream) {
    var w = stream.writable.getWriter();
    var quiet = function () {};
    w.write(bytes).catch(quiet); w.close().catch(quiet);
    return new Response(stream.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }

  /* Compressed where the browser can ('z'), plain otherwise ('j'): both read back. */
  function encode(payload) {
    var bytes = new TextEncoder().encode(JSON.stringify(payload));
    var plain = function () { return 'j' + b64url(bytes); };
    if (typeof CompressionStream === 'undefined') return Promise.resolve(plain());
    try {
      return pipe(bytes, new CompressionStream('deflate')).then(function (z) {
        return z.length < bytes.length ? 'z' + b64url(z) : plain();
      }, plain);
    } catch (e) { return Promise.resolve(plain()); }
  }

  /** '#s=…' (or the part after it) to { title, made, shows }, or null. */
  function decode(hash) {
    var m = /^#?s=([jz])([A-Za-z0-9_-]+)$/.exec(String(hash || '').trim());
    if (!m) return Promise.resolve(null);
    var bytes;
    try { bytes = unb64url(m[2]); } catch (e) { return Promise.resolve(null); }
    var read = function (b) {
      try { return unpack(JSON.parse(new TextDecoder().decode(b))); } catch (e) { return null; }
    };
    if (m[1] === 'j') return Promise.resolve(read(bytes));
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('old-browser'));
    try {
      return pipe(bytes, new DecompressionStream('deflate')).then(read, function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }

  /** The whole link: schedule.html beside the page that made it. */
  function link(page, encoded) {
    return new URL('schedule.html', String(page)).href + '#s=' + encoded;
  }

  root.ASTSchedule = {
    STATUS: STATUS, MAX_SHOWS: MAX_SHOWS,
    candidates: candidates, tidyName: tidyName, pack: pack, unpack: unpack,
    encode: encode, decode: decode, link: link
  };
})(typeof window !== 'undefined' ? window : this);
