/* ==========================================================================
   Art Show Tracker — reading a link, a picture or a PDF

   "Add a show" takes whatever the artist has: a link, a screenshot, a photo of
   a flyer, a prospectus. This file turns each into plain text; import.js then
   reads the show out of that text and the artist checks it before anything is
   saved. No account and no AI: a picture or a PDF is read on this device, by
   the two libraries in vendor/, loaded the first time they are needed.

   A link is different: a web page cannot open another site's page, so this
   app's own Worker opens that one page and hands back its words (app-worker.js,
   POST /page). Sites whose terms forbid it — Zapplication, CaFÉ, Juried Art
   Services, Eventeny, FestivalNet — are refused before anything is sent.

   Every function resolves to { text, url?, title?, links? } or rejects with an
   Error whose message can be shown as it is (and .code: 'blocked_site',
   'offline', 'no_text', …).

   Classic script (see core.js). Publishes window.ASTReader.
   ========================================================================== */
window.ASTReader = (function () {
  'use strict';

  var MAX_FILES = 6;
  var MAX_BYTES = 25 * 1024 * 1024;
  var PDF_PAGES = 12;                 // a prospectus, not a catalogue
  var SCAN_PAGES = 3;                 // a scanned PDF is read as pictures, slowly
  var LONG_SIDE = 2600;

  /* The same list page-reader.js refuses, so a refusal needs no round trip. */
  var BLOCKED = [
    { re: /(^|\.)zapplication\.org$/, name: 'Zapplication' },
    { re: /(^|\.)callforentry\.org$/, name: 'CaFÉ' },
    { re: /(^|\.)juriedartservices\.com$/, name: 'Juried Art Services' },
    { re: /(^|\.)eventeny\.com$/, name: 'Eventeny' },
    { re: /(^|\.)festivalnet\.com$/, name: 'FestivalNet' }
  ];

  function problem(message, code) { var e = new Error(message); e.code = code || 'unreadable'; return e; }

  /* This file's own address, so vendor/ is found from any page or folder. */
  var HERE = (document.currentScript && document.currentScript.src) || location.href;
  function vendor(path) { return new URL('vendor/' + path, HERE).href; }

  var loading = {};
  function script(path) {
    if (!loading[path]) {
      loading[path] = new Promise(function (res, rej) {
        var s = document.createElement('script');
        s.src = vendor(path);
        s.onload = function () { res(); };
        s.onerror = function () {
          delete loading[path];
          s.remove();
          rej(problem('The part that reads files could not be loaded. Check your connection and try again.', 'offline'));
        };
        document.head.appendChild(s);
      });
    }
    return loading[path];
  }

  /* ---- links ------------------------------------------------------------ */

  /** The one link in a piece of text that is nothing but links, or ''. */
  function onlyLink(text) {
    var words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length || words.length > 3) return '';
    var re = /^(?:https?:\/\/\S+|(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}(?:\/\S*)?)$/i;
    if (!words.every(function (w) { return re.test(w); })) return '';
    return /^https?:\/\//i.test(words[0]) ? words[0] : 'https://' + words[0];
  }

  function hostOf(url) { try { return new URL(url).hostname.toLowerCase(); } catch (_) { return ''; } }

  /** The name of the application site a link belongs to, when its terms keep apps out. */
  function blockedSite(url) {
    var h = hostOf(url);
    var hit = BLOCKED.filter(function (b) { return b.re.test(h); })[0];
    return hit ? hit.name : '';
  }

  /* The page's published event facts go first, as labelled lines the text
     reader already trusts, then the page's own words. */
  function pageText(page) {
    var ev = (page.events || []).filter(function (e) { return e.name || e.startDate; });
    var lines = [];
    if (ev.length === 1) {
      var e = ev[0];
      if (e.name) lines.push('Event name: ' + e.name);
      if (/^\d{4}-\d{2}-\d{2}/.test(e.startDate)) {
        lines.push('Event dates: ' + e.startDate + (/^\d{4}-\d{2}-\d{2}/.test(e.endDate) ? ' - ' + e.endDate : ''));
      }
      if (e.city) lines.push('City: ' + e.city);
      if (e.state) lines.push('State: ' + e.state);
    }
    var words = String(page.words || '');
    if (page.title && words.slice(0, 400).toLowerCase().indexOf(page.title.toLowerCase()) === -1) lines.push(page.title);
    return lines.concat([words]).join('\n').trim();
  }

  function b64ToBlob(b64, type) {
    var bin = atob(b64), n = bin.length, out = new Uint8Array(n);
    for (var i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
    return new Blob([out], { type: type });
  }

  /** Opens one web page and reads it. */
  function fromLink(url, onProgress) {
    var say = onProgress || function () {};
    var site = blockedSite(url);
    if (site) return Promise.reject(problem(site + ' does not let apps open its pages.', 'blocked_site'));
    if (location.protocol === 'file:') {
      return Promise.reject(problem('Links can only be opened on the live site, not from a file on this computer.', 'offline'));
    }
    if (navigator.onLine === false) return Promise.reject(problem('You are offline, so the link cannot be opened.', 'offline'));
    say('Opening the page…');
    return fetch('/page', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: url })
    }).catch(function () {
      throw problem('The page could not be opened: no connection.', 'offline');
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (body) {
        if (!res.ok || !body || !body.kind) {
          var err = body && body.error;
          throw problem((err && err.message) || 'Links cannot be opened from here.', (err && err.code) || 'unreadable');
        }
        return body;
      });
    }).then(function (page) {
      if (page.kind === 'pdf' || page.kind === 'image') {
        return fromFiles([b64ToBlob(page.data, page.mediaType)], say).then(function (r) {
          return { text: r.text, url: page.url, title: page.title, links: [] };
        });
      }
      var text = pageText(page);
      if (page.thin && !(page.events || []).length) {
        throw problem('That page builds itself in the browser, so its words did not come through.', 'no_text');
      }
      return { text: text, url: page.url, title: page.title, links: page.links || [] };
    });
  }

  var MORE = /prospectus|for artists?\b|artist(?:s|'s|’s)?\s+(?:info|application|page|faq)|appl(?:y|ication)|call for|exhibitor|vendor|booth|important dates|deadline/i;
  /** Pages on the same site likely to hold what this one left out (fees, deadline). */
  function moreLinks(page) {
    var base = hostOf(page.url).replace(/^www\./, '');
    var seen = {};
    return (page.links || []).filter(function (l) {
      var h = hostOf(l.url).replace(/^www\./, '');
      if (!h || h !== base || blockedSite(l.url) || seen[l.url] || l.url === page.url) return false;
      if (!MORE.test(l.text) && !/prospectus|apply|artist|exhibitor|vendor/i.test(l.url.slice(l.url.indexOf(h) + h.length))) return false;
      seen[l.url] = true;
      return true;
    }).slice(0, 3).map(function (l) { return { text: l.text && l.text !== '(link)' ? l.text : 'another page', url: l.url }; });
  }

  /* ---- pictures --------------------------------------------------------- */

  function decode(blob) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(blob), img = new Image();
      img.onload = function () { res({ img: img, w: img.naturalWidth, h: img.naturalHeight, done: function () { URL.revokeObjectURL(url); } }); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(problem('That picture could not be opened. A JPEG or PNG works.', 'bad_file')); };
      img.src = url;
    });
  }

  /* Grey, and light on dark turned over: a phone in dark mode takes dark
     screenshots, and the reader is far better at black on white. */
  function prepare(source, w, h) {
    var scale = Math.min(1, LONG_SIDE / Math.max(w, h));
    if (Math.max(w, h) < 1400) scale = Math.min(2, 1800 / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
    var x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(source, 0, 0, c.width, c.height);
    try {
      var px = x.getImageData(0, 0, c.width, c.height), d = px.data, sum = 0, i;
      for (i = 0; i < d.length; i += 4) {
        var g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
        d[i] = d[i + 1] = d[i + 2] = g; sum += g;
      }
      if (sum / (d.length / 4) < 110) for (i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255 - d[i];
      x.putImageData(px, 0, 0);
    } catch (_) { /* reading the pixels back failed: the plain picture still works */ }
    return c;
  }

  var worker = null, idle = 0, onOcr = null;
  function ocrWorker() {
    clearTimeout(idle);
    if (!worker) {
      worker = script('tesseract/tesseract.min.js').then(function () {
        return window.Tesseract.createWorker('eng', 1, {
          workerPath: vendor('tesseract/worker.min.js'),
          corePath: vendor('tesseract/tesseract-core-simd-lstm.wasm.js'),
          langPath: vendor('tesseract').replace(/\/$/, ''),
          workerBlobURL: false,
          cacheMethod: 'none',        // the browser and sw.js already keep the file
          logger: function (m) { if (onOcr && m.status === 'recognizing text') onOcr(m.progress); },
          errorHandler: function () {}
        });
      });
      worker.catch(function () { worker = null; });
    }
    return worker;
  }
  /* The reader holds tens of megabytes: let it go once the artist has moved on. */
  function rest() {
    clearTimeout(idle);
    idle = setTimeout(function () {
      var w = worker; worker = null;
      if (w) w.then(function (x) { return x.terminate(); }).catch(function () {});
    }, 60000);
  }

  function readCanvas(canvas, onPart) {
    return ocrWorker().then(function (w) {
      onOcr = onPart;
      return w.recognize(canvas);
    }).then(function (out) {
      onOcr = null; rest();
      canvas.width = canvas.height = 1;           // iOS counts canvas memory: give it back at once
      return tidy(out.data);
    }, function (err) {
      onOcr = null; worker = null;
      throw err && err.code ? err : problem('The picture reader did not start on this device. Copy the page\'s text and paste it instead.', 'unreadable');
    });
  }

  /* Drops the clock, battery and stray marks a screenshot carries: lines the
     reader itself was unsure of, and lines with hardly a letter in them. */
  function tidy(data) {
    var lines = data.lines && data.lines.length
      ? data.lines.filter(function (l) { return l.confidence >= 45; }).map(function (l) { return l.text; })
      : String(data.text || '').split('\n');
    return lines.map(function (l) { return l.replace(/[|\\~_©®«»]+/g, ' ').replace(/\s+/g, ' ').trim(); })
      .filter(function (l) { return (l.match(/[A-Za-z0-9]/g) || []).length >= 3 && !/^\d{1,2}[:.]\d{2}\b.{0,12}$/.test(l); })
      .join('\n');
  }

  function fromImage(blob, say) {
    return decode(blob).then(function (pic) {
      var canvas = prepare(pic.img, pic.w, pic.h);
      pic.done();
      return readCanvas(canvas, say);
    });
  }

  /* ---- PDFs ------------------------------------------------------------- */

  function openPdf(blob) {
    return script('pdfjs/pdf.min.js').then(function () {
      var lib = window.pdfjsLib;
      lib.GlobalWorkerOptions.workerSrc = vendor('pdfjs/pdf.worker.min.js');
      return blob.arrayBuffer().then(function (buf) {
        return lib.getDocument({ data: buf, isEvalSupported: false, disableFontFace: true }).promise;
      });
    }).catch(function (err) {
      if (err && err.code === 'offline') throw err;
      throw problem(err && err.name === 'PasswordException'
        ? 'That PDF is locked with a password. A screenshot of it works.'
        : 'That PDF could not be opened. A screenshot of it works.', 'bad_file');
    });
  }

  /* pdf.js hands back pieces with positions; pieces at one height are a line. */
  function pageLines(content) {
    var rows = [];
    content.items.forEach(function (it) {
      if (!it.str || !it.str.trim()) return;
      var x = it.transform[4], y = it.transform[5];
      var row = rows.filter(function (r) { return Math.abs(r.y - y) < 3; })[0];
      if (!row) { row = { y: y, bits: [] }; rows.push(row); }
      /* Some fonts store a hyphen as a private symbol: "6/5/27 \uE088 6/6/27". */
      var str = it.str.replace(/\u00AD/g, '-').replace(/([0-9a-z]\s*)[\uE000-\uF8FF](?=\s*[0-9a-z])/gi, '$1-').replace(/[\uE000-\uF8FF]/g, ' ');
      row.bits.push({ x: x, end: x + (it.width || 0), s: str });
    });
    rows.sort(function (a, b) { return b.y - a.y; });
    return rows.map(function (r) {
      r.bits.sort(function (a, b) { return a.x - b.x; });
      return r.bits.reduce(function (s, b, i) {
        var gap = i ? b.x - r.bits[i - 1].end : 0;
        return s + (i && gap > 1 && !/\s$/.test(s) ? ' ' : '') + b.s;
      }, '').replace(/\s+/g, ' ').trim();
    }).filter(Boolean).join('\n');
  }

  function fromPdf(blob, say) {
    return openPdf(blob).then(function (doc) {
      var n = Math.min(doc.numPages, PDF_PAGES), out = [], chain = Promise.resolve();
      function each(i, fn) { chain = chain.then(function () { return doc.getPage(i).then(fn); }); }
      for (var i = 1; i <= n; i++) {
        each(i, function (page) {
          return page.getTextContent().then(function (c) { out.push(pageLines(c)); say(out.length / n); });
        });
      }
      return chain.then(function () {
        var text = out.join('\n').trim();
        if (text.replace(/\s/g, '').length >= 60) return text;
        /* No words inside it: a scan. Read its first pages as pictures. */
        var scans = [], m = Math.min(doc.numPages, SCAN_PAGES);
        chain = Promise.resolve();
        for (var j = 1; j <= m; j++) {
          each(j, function (page) {
            var view = page.getViewport({ scale: 1 });
            var v2 = page.getViewport({ scale: Math.min(3, 2200 / Math.max(view.width, view.height)) });
            var c = document.createElement('canvas');
            c.width = Math.round(v2.width); c.height = Math.round(v2.height);
            return page.render({ canvasContext: c.getContext('2d'), viewport: v2 }).promise
              .then(function () { return readCanvas(prepare(c, c.width, c.height), function (p) { say((scans.length + p) / m); }); })
              .then(function (t) { scans.push(t); });
          });
        }
        return chain.then(function () { return scans.join('\n'); });
      }).then(function (text) { doc.destroy(); return text; }, function (e) { doc.destroy(); throw e; });
    });
  }

  /* ---- files ------------------------------------------------------------ */

  function isPdf(f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''); }
  function isImage(f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name || ''); }

  /**
   * Reads pictures and PDFs, in the order given, into one text: three
   * screenshots of one long page are one show.
   */
  function fromFiles(files, onProgress) {
    var say = onProgress || function () {};
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return Promise.reject(problem('No file was chosen.', 'bad_file'));
    if (list.length > MAX_FILES) return Promise.reject(problem('Add up to ' + MAX_FILES + ' files at a time.', 'bad_file'));
    var bad = list.filter(function (f) { return !isPdf(f) && !isImage(f); })[0];
    if (bad) return Promise.reject(problem('“' + (bad.name || 'That file') + '” is not a picture or a PDF.', 'bad_file'));
    if (list.some(function (f) { return f.size > MAX_BYTES; })) return Promise.reject(problem('That file is over 25 MB, too large to read on a phone.', 'bad_file'));
    var texts = [], chain = Promise.resolve();
    list.forEach(function (f, i) {
      chain = chain.then(function () {
        var what = (isPdf(f) ? 'the PDF' : 'the picture') + (list.length > 1 ? ' (' + (i + 1) + ' of ' + list.length + ')' : '');
        say('Reading ' + what + '…');
        return (isPdf(f) ? fromPdf : fromImage)(f, function (p) {
          say('Reading ' + what + '… ' + Math.round(p * 100) + '%');
        }).then(function (t) { if (t.trim()) texts.push(t.trim()); });
      });
    });
    return chain.then(function () {
      var text = texts.join('\n');
      if (text.replace(/\s/g, '').length < 12) {
        throw problem('No words could be read in ' + (list.length > 1 ? 'those files' : 'that file') + '. A closer, sharper picture may work.', 'no_text');
      }
      return { text: text };
    });
  }

  return {
    fromLink: fromLink, fromFiles: fromFiles, moreLinks: moreLinks, onlyLink: onlyLink, blockedSite: blockedSite,
    BLOCKED: BLOCKED.map(function (b) { return b.name; }), MAX_FILES: MAX_FILES,
    _pageText: pageText, _tidy: tidy       // for the test harness only
  };
})();
