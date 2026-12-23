/* ==========================================================================
   Art Show Tracker — "Add a show"

   One window for every way a show arrives: a link, pasted words, a screenshot,
   a photo, a PDF, or a CSV of many. Whatever it was becomes text (reader.js),
   the text becomes a show (import.js), and the artist checks it before it is
   saved. A list gets a table to review; a CSV also gets a column step. All
   parsing, deduping and geocoding is in tracker/import.js; the markup is in
   tracker/index.html. This file is the wiring between them, exactly as
   tracker/map.js is wired by the ledger page.

   Every write goes through AST.Store, so an import lands in whichever backend
   is live — LocalStore or the Supabase SyncStore — and syncs like any edit.

   Classic script (see the note in core.js). Publishes window.ASTImportUI.
   ========================================================================== */
window.ASTImportUI = (function () {
  'use strict';

  var A = window.AST;
  var I = window.ASTImport;
  var R = window.ASTReader;
  var $ = function (sel) { return document.querySelector(sel); };
  var esc = function (s) { return A.esc(s); };

  var host = {                        // filled by init()
    getShows: function () { return []; },
    onDone: function () {},
    toast: function (m) { console.log(m); },
    typeIn: function () {}
  };

  var ui = {
    step: 1,
    mode: 'paste',
    table: null,                      // { headers, rows, delimiter, skipped }
    mapping: null,
    rows: [],                         // candidates under review
    fileName: '',
    geoRunning: false,
    geoStop: false,
    job: 0,                           // the reading in progress; a newer one, or closing, drops it
    page: null,                       // the last page read from a link, for its other links
    files: [],                        // the last files given, for the assistant
    lastFocus: null
  };

  /* ======================================================================
     1. STEP CHROME
     ====================================================================== */
  function stepsFor() {
    return ui.table ? [1, 2, 3] : [1, 3];
  }
  function stepTitle(n) {
    return n === 1 ? 'Source' : n === 2 ? 'Columns' : 'Review';
  }

  function paintChrome() {
    var steps = stepsFor();
    /* One show is two screens; only a list with columns needs a map of where you are. */
    $('#impSteps').hidden = !ui.table;
    $('#impTitle').textContent = ui.step === 3
      ? (ui.rows.length === 1 ? 'Check the details' : 'Check the shows')
      : (ui.mode === 'csv' || ui.table ? 'Import a list' : 'Add a show');
    $('#impSteps').innerHTML = steps.map(function (n, i) {
      return '<span class="imp-step' + (n === ui.step ? ' is-now' : (steps.indexOf(ui.step) > i ? ' is-done' : '')) +
             '">' + (i + 1) + '. ' + stepTitle(n) + '</span>';
    }).join('');

    $('#impStep1').hidden = ui.step !== 1;
    $('#impStep2').hidden = ui.step !== 2;
    $('#impStep3').hidden = ui.step !== 3;

    var atFirst = steps.indexOf(ui.step) === 0;
    $('#impBack').hidden = atFirst;
    $('#impNext').hidden = ui.step === 3;
    $('#impCommit').hidden = ui.step !== 3;
    $('#impNext').textContent = ui.step === 2 ? 'Preview rows' : ui.mode === 'csv' ? 'Read the columns' : 'Read it';
    paintCommitLabel();
  }

  function paintCommitLabel() {
    var n = ui.rows.filter(function (r) { return r.include; }).length;
    var btn = $('#impCommit');
    var one = ui.rows.length === 1 ? ui.rows[0] : null;
    btn.textContent = one && one.dupe && one.dupe.id && one.dupe.action === 'update' ? 'Update my ledger'
      : one ? 'Add to my ledger'
      : 'Add ' + n + ' show' + (n === 1 ? '' : 's');
    btn.disabled = n === 0 || ui.geoRunning;
  }

  /* ======================================================================
     2. STEP 1 — SOURCE
     ====================================================================== */
  function setMode(mode) {
    ui.mode = mode;
    $('#impPanePaste').hidden = mode !== 'paste';
    $('#impPaneCsv').hidden = mode !== 'csv';
    paintChrome();
  }

  function readSource() {
    if (ui.mode === 'paste') return readPaste();
    return readCSV();
  }

  /* ---- one reading at a time ------------------------------------------ */
  function busy(on) {
    ['#impNext', '#impPasteBtn', '#impPhotoBtn'].forEach(function (id) { $(id).disabled = on; });
    $('#impStep1').setAttribute('aria-busy', String(on));
  }
  /** Runs work(say, still); its messages and its end are dropped once the window moves on. */
  function read(work) {
    var job = ++ui.job;
    var still = function () { return job === ui.job; };
    help('');
    busy(true);
    return work(function (msg) { if (still()) note('#impParseNote', msg); }, still)
      .then(function () { if (still()) busy(false); }, function (err) {
        if (!still()) return;
        busy(false);
        if (!err || !err.code) console.error(err);
        note('#impParseNote', (err && err.code && err.message) || 'That could not be read.', true);
        help(err && err.code === 'blocked_site' ? 'blocked' : 'other', ui.page && ui.page.asked);
      });
  }

  function readPaste() {
    var text = $('#impPasteText').value;
    var link = $('#impPasteLink').value.trim();
    help('');
    if (!text.trim() && link) text = link;
    if (!text.trim()) { note('#impParseNote', 'Paste a link or some text first, or add a screenshot.', true); return; }
    if (link && !/^https?:\/\/\S+$/i.test(link)) {
      note('#impParseNote', 'The link must be a web address starting with http:// or https:// — or leave it empty.', true);
      return;
    }
    var only = R.onlyLink(text);
    if (only) { readLink(only); return; }
    ui.page = null;
    readText(text, link);
  }

  /* The link box only matters beside pasted words: a link on its own is already one. */
  function paintLinkFold() {
    var t = $('#impPasteText').value.trim();
    $('#impLinkFold').hidden = !$('#impPasteLink').value.trim() && (!t || !!R.onlyLink(t));
  }

  /** Text, wherever it came from, to the review. False when no show is in it. */
  function readText(text, link, from) {
    var out = I.readAny(text, { url: link });
    if (out.mode === 'none') {
      note('#impParseNote', from === 'file'
        ? 'The words were read, but no show was found in them. They are in the box above: fix them there, or add a picture that shows the name and dates.'
        : 'Nothing in that text looked like a show. Copy the part that gives the show\'s ' +
          'name and dates — the deadline and fees too, if they are there — and try again.', true);
      return false;
    }
    if (out.mode === 'table') {
      // The paste was a real table: give it the same column mapping a CSV gets.
      ui.table = out.table;
      ui.mapping = out.mapping;
      ui.fileName = 'pasted table';
      renderMapping('zapp_paste');
      go(2);
      return true;
    }
    ui.table = null; ui.mapping = null;
    if (out.mode === 'single') {
      startReview(out.rows, 'Check these against the page. Marked ones are guesses; empty ones were not in the text.');
      return true;
    }
    startReview(out.rows, out.rows.length + ' show' + (out.rows.length === 1 ? '' : 's') +
      ' read. Anything flagged amber is a guess — fix it here.' + (out.note ? ' ' + out.note : ''));
    return true;
  }

  /* ---- a link ---------------------------------------------------------- */

  /* Two addresses for one page compare equal; a Zapplication event is its ID. */
  function pageKey(url) {
    try {
      var u = new URL(url), id = u.searchParams.get('ID') || u.searchParams.get('id');
      var h = u.hostname.toLowerCase().replace(/^www\./, '');
      if (/zapplication\.org$/.test(h)) return id ? 'zapp ' + id : '';
      return (h + u.pathname.replace(/\/+$/, '')).toLowerCase() + u.search;
    } catch (_) { return ''; }
  }
  function catalogue() {
    var C = window.ASTCatalogue;
    if (!C) return Promise.resolve([]);
    return Promise.resolve(C.isLoaded() ? null : C.load()).then(function () { return C.all(); }, function () { return []; });
  }

  function readLink(url) {
    $('#impPasteLink').value = url;
    ui.page = { asked: url };
    return read(function (say, still) {
      say('Looking…');
      return catalogue().then(function (all) {
        if (!still()) return;
        var k = pageKey(url);
        var hit = k && all.filter(function (r) { return !r.custom && r.url && pageKey(r.url) === k; })[0];
        if (hit) {
          startReview([I.fromCatalogue(hit)], 'This one is in All shows, so its details are filled in from there. Check the dates and fees on its page before you apply.');
          return;
        }
        return R.fromLink(url, say).then(function (page) {
          if (!still()) return;
          ui.page = { asked: url, url: page.url, links: page.links };
          $('#impPasteLink').value = page.url || url;
          if (!readText(page.text, page.url || url)) {
            note('#impParseNote', 'The page opened, but no show was found on it. Its other pages may have it:', true);
            help('other', url);
          }
        });
      });
    });
  }

  /* What to do when a link cannot be read, with the buttons to do it. */
  function help(kind, url) {
    var box = $('#impHelp');
    box.hidden = !kind;
    if (!kind) { box.innerHTML = ''; return; }
    var safe = /^https?:\/\/\S+$/i.test(url || '') ? url : '';
    var more = kind === 'other' && ui.page && ui.page.links ? R.moreLinks(ui.page) : [];
    box.innerHTML =
      (more.length ? '<div class="btn-row">' + more.map(function (l) {
        return '<button class="btn-mini" type="button" data-read-link="' + esc(l.url) + '">Read “' + esc(l.text.slice(0, 40)) + '”</button>';
      }).join('') + '</div>' : '') +
      (safe ? '<p>Two ways that work:</p><ol>' +
        '<li><a href="' + esc(safe) + '" target="_blank" rel="noopener">Open the page</a>, take a screenshot of its dates and fees, and add it here.</li>' +
        '<li>Or on the page choose Select All, then Copy, and paste it here.</li></ol>' : '') +
      '<div class="btn-row"><button class="btn btn-primary" type="button" data-help-photo>Add a screenshot</button></div>';
  }

  /* ---- pictures and PDFs ------------------------------------------------ */
  function readFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return Promise.resolve();
    ui.files = list;
    if (ui.page && !ui.page.asked) ui.page = null;
    return read(function (say, still) {
      return R.fromFiles(list, say).then(function (out) {
        if (!still()) return;
        note('#impParseNote', '');
        /* Kept in the box, so Back shows what was read and it can be mended. */
        $('#impPasteText').value = out.text;
        readText(out.text, $('#impPasteLink').value.trim(), 'file');
      });
    });
  }

  /* ---- the clipboard ----------------------------------------------------
     Safari shows its own small "Paste" bubble the first time; nothing is read
     until the artist taps it. */
  function takeText(text) {
    text = String(text || '').trim();
    if (!text) { note('#impParseNote', 'There is nothing to paste. Copy a link or some text first.', true); return; }
    $('#impPasteText').value = text;
    readPaste();
  }
  function pasteNow() {
    var clip = navigator.clipboard;
    var byHand = function () {
      note('#impParseNote', 'This browser does not let the button paste. Press and hold in the box, then choose Paste.', true);
      $('#impPasteText').focus();
    };
    if (!clip || (!clip.read && !clip.readText)) { byHand(); return Promise.resolve(); }
    if (!clip.read) return clip.readText().then(takeText, byHand);
    return clip.read().then(function (items) {
      var pic = null, words = null;
      items.forEach(function (it) {
        it.types.forEach(function (t) {
          if (/^image\//.test(t) && !pic) pic = [it, t];
          if (t === 'text/plain' || (t === 'text/uri-list' && !words)) words = [it, t];
        });
      });
      if (words) return words[0].getType(words[1]).then(function (b) { return b.text(); }).then(takeText);
      if (pic) return pic[0].getType(pic[1]).then(function (b) { return readFiles([b]); });
      takeText('');
    }).catch(byHand);
  }

  /* ---- the assistant, for someone signed in to it ----------------------- */
  function canAsk() { return !!(window.ASTAsk && window.ASTAsk.ready()); }
  function askAssistant() {
    var text = $('#impPasteText').value.trim(), files = ui.files.slice();
    close();
    window.ASTAsk.open({ text: files.length ? 'Add the shows in this to my ledger.' : text ? 'Add this show to my ledger: ' + text.slice(0, 3500) : '', files: files });
  }

  var csvText = '';
  function readCSV() {
    var text = csvText || $('#impCsvText').value;
    if (!text.trim()) { note('#impCsvNote', 'Choose a CSV file, or paste its contents.', true); return; }
    var table = I.parseDelimited(text);
    if (!table.headers.length || !table.rows.length) {
      note('#impCsvNote', 'No rows found. Save the spreadsheet as CSV and try again.', true);
      return;
    }
    ui.table = table;
    ui.mapping = I.guessMapping(table.headers);
    renderMapping('csv');
    go(2);
  }

  /* ======================================================================
     3. STEP 2 — COLUMN MAPPING

     Nothing about the spreadsheet's layout is baked in: every tracker field
     gets a dropdown of the file's actual columns, pre-selected by a header
     guess the user can override, with the first row's value shown so it is
     obvious which column is which.
     ====================================================================== */
  var pendingSource = 'csv';

  function sampleFor(idx) {
    if (idx === -1) return '';
    for (var i = 0; i < Math.min(ui.table.rows.length, 5); i++) {
      var v = ui.table.rows[i][idx];
      if (v !== undefined && String(v).trim()) return String(v).trim();
    }
    return '';
  }

  function renderMapping(source) {
    pendingSource = source;
    var opts = function (sel) {
      return '<option value="-1"' + (sel === -1 ? ' selected' : '') + '>— not in this file —</option>' +
        ui.table.headers.map(function (h, i) {
          return '<option value="' + i + '"' + (sel === i ? ' selected' : '') + '>' +
                 esc(h || 'Column ' + (i + 1)) + '</option>';
        }).join('');
    };
    $('#impMapTable').innerHTML =
      '<table class="map-table"><thead><tr><th>Tracker field</th><th>Column in your file</th><th>First value</th></tr></thead><tbody>' +
      I.FIELDS.map(function (f) {
        return '<tr><th scope="row">' + esc(f.label) + '</th>' +
          '<td><select class="control" data-field="' + f.key + '">' + opts(ui.mapping[f.key]) + '</select></td>' +
          '<td class="map-sample" data-sample="' + f.key + '">' + esc(sampleFor(ui.mapping[f.key])) + '</td></tr>';
      }).join('') +
      '</tbody></table>';

    var bits = [ui.table.rows.length + ' data row' + (ui.table.rows.length === 1 ? '' : 's'),
                ui.table.headers.length + ' columns',
                'delimiter ' + (ui.table.delimiter === '\t' ? 'tab' : '"' + ui.table.delimiter + '"')];
    if (ui.table.skipped) bits.push(ui.table.skipped + ' row' + (ui.table.skipped === 1 ? '' : 's') + ' above the header ignored');
    note('#impMapNote', bits.join(' · ') + '. A show needs at least a name and a start date.');
  }

  function buildFromMapping() {
    var rows = I.rowsFromTable(ui.table, ui.mapping, pendingSource);
    if (!rows.length) {
      note('#impMapNote', 'Those columns produced no usable rows — every row was missing both a name and a start date. ' +
           'Check the Show name and Start date mappings.', true);
      return;
    }
    startReview(rows, rows.length + ' row' + (rows.length === 1 ? '' : 's') + ' read from ' +
      (ui.fileName ? esc(ui.fileName) : 'the file') + '.');
  }

  /* ======================================================================
     4. STEP 3 — REVIEW

     Every field is editable, every field carries its confidence, duplicates
     are flagged against the existing season by name + year, and nothing is
     written until the Import button.
     ====================================================================== */
  function startReview(rows, msg) {
    ui.rows = I.markDuplicates(rows, host.getShows());
    // Anything the parser could not make sense of is unticked, not silently
    // imported broken.
    ui.rows.forEach(function (c) {
      if (Object.keys(I.validate(c)).length) c.include = false;
    });
    note('#impReviewNote', msg);
    renderReview();
    paintMore();
    go(3);
    $('#importModal .modal-body').scrollTop = 0;
    ui.rows.forEach(placeFromCatalogue);
    if (ui.rows.length === 1) findPlace(ui.rows[0]);
  }

  /* ---- a map pin without being asked ------------------------------------
     A city All shows already knows needs no lookup. Otherwise one show's city
     is looked up once, quietly: failing leaves the pin empty and says nothing. */
  function needsPlace(c) { return !!c.fields.city.value && !c.fields.lat.value && !c.fields.lng.value; }
  function placeFromCatalogue(c) {
    var C = window.ASTCatalogue;
    if (!needsPlace(c) || !C || !C.isLoaded()) return;
    var city = c.fields.city.value.toLowerCase(), st = c.fields.state.value.toUpperCase();
    var r = st && C.all().filter(function (x) {
      return !x.custom && x.lat != null && x.lng != null && x.city.toLowerCase() === city && x.state === st;
    })[0];
    if (!r) return;
    c.fields.lat = I.cell(r.lat, 'high', 'The middle of ' + r.city + ', ' + st + '.');
    c.fields.lng = I.cell(r.lng, 'high', '');
    repaintRow(c);
  }
  function findPlace(c) {
    var job = ui.job;
    catalogue().then(function () {
      placeFromCatalogue(c);
      if (!needsPlace(c) || job !== ui.job || navigator.onLine === false) return;
      return I.Geocoder.fillCoords([c], null, function () { return job !== ui.job; }).then(function () {
        if (c.geo && c.geo.state !== 'ok' && c.geo.state !== 'cached') c.geo = null;
        if (job === ui.job && ui.rows[0] === c) repaintRow(c, true);
      });
    }).catch(function () {});
  }

  /* ---- what one page left out ------------------------------------------- */
  function paintMore() {
    var c = ui.rows.length === 1 ? ui.rows[0] : null, box = $('#impMore');
    var missing = c && c.source !== 'catalogue' && (!c.fields.applyBy.value || !c.fields.boothFee.value || !c.fields.juryFee.value);
    var links = missing && ui.page && ui.page.links ? R.moreLinks(ui.page) : [];
    box.hidden = !links.length;
    box.innerHTML = links.length ? '<p>The deadline or fees may be on another page of this site:</p><div class="btn-row">' +
      links.map(function (l) {
        return '<button class="btn-mini" type="button" data-more-link="' + esc(l.url) + '">Read “' + esc(l.text.slice(0, 40)) + '”</button>';
      }).join('') + '</div><p class="hint" id="impMoreNote" role="status"></p>' : '';
  }
  function readMore(url, btn) {
    var c = ui.rows[0], job = ui.job;
    btn.disabled = true;
    note('#impMoreNote', 'Opening the page…');
    R.fromLink(url, function (m) { if (job === ui.job) note('#impMoreNote', m); }).then(function (page) {
      if (job !== ui.job || ui.rows[0] !== c) return;
      var other = { fields: I.readOne(page.text, { url: page.url }) };
      var n = I.fillBlanks(c, other, 'From “' + btn.textContent.replace(/^Read “|”$/g, '') + '”.');
      renderReview();
      note('#impMoreNote', n ? n + ' more detail' + (n === 1 ? '' : 's') + ' filled in below. Nothing you had was changed.' : 'That page did not add anything.');
    }, function (err) {
      if (job === ui.job) note('#impMoreNote', (err && err.code && err.message) || 'That page could not be read.', true);
    });
  }

  function confClass(c) { return c.confidence === 'low' ? 'c-low' : c.confidence === 'med' ? 'c-med' : ''; }

  function cellHTML(cand, f, id) {
    var c = cand.fields[f.key];
    var errs = I.validate(cand);
    var err = errs[f.key];
    var title = (I.CONFIDENCE_LABEL[c.confidence] || '') + (c.note ? ' — ' + c.note : '') + (err ? ' — ' + err : '');
    var common = 'data-key="' + cand.key + '" data-field="' + f.key + '" ' +
      'class="rev-input ' + confClass(c) + (err ? ' is-bad' : '') + '" ' +
      (id ? 'id="' + id + '" aria-describedby="' + id + '-why"' : 'style="width:' + f.width + '"') +
      ' title="' + esc(title) + '"' + (err ? ' aria-invalid="true"' : '');
    if (f.type === 'status') {
      return '<select ' + common + '><option value="">—</option>' +
        A.STATUSES.map(function (s) {
          return '<option value="' + s.value + '"' + (s.value === c.value ? ' selected' : '') + '>' + esc(s.label) + '</option>';
        }).join('') + '</select>';
    }
    /* In the one-show form a date is the phone's own date wheel. */
    if (id && f.type === 'date' && (!c.value || A.parseISO(c.value))) {
      return '<input type="date" ' + common + ' value="' + esc(c.value) + '">';
    }
    return '<input ' + common + ' value="' + esc(c.value) + '"' +
      (f.type === 'date' ? ' placeholder="yyyy-mm-dd" inputmode="numeric"' : '') +
      (f.type === 'num' ? ' inputmode="decimal"' : '') + '>';
  }

  function dupeHTML(cand) {
    if (!cand.dupe) return ui.rows.length === 1 ? '' : '<span class="dupe-new">New</span>';
    if (cand.dupe.kind === 'batch') {
      return '<span class="dupe-flag" title="Another row in this same paste has the same name and year.">Repeat in paste</span>';
    }
    var word = cand.dupe.kind === 'exact' ? 'Already have' : 'Similar to';
    return '<span class="dupe-flag" title="' + esc(word + ' “' + cand.dupe.name + '” in this season.') + '">' +
      word + '</span>' +
      '<select class="rev-action" data-key="' + cand.key + '" aria-label="What to do with this duplicate">' +
        '<option value="update"' + (cand.dupe.action === 'update' ? ' selected' : '') + '>Update it</option>' +
        '<option value="add"' + (cand.dupe.action === 'add' ? ' selected' : '') + '>Add as new</option>' +
      '</select>';
  }

  function geoHTML(cand) {
    if (!cand.geo) return '';
    var map = { ok:'Geocoded', cached:'Cached', miss:'No match', error:'Lookup failed' };
    return '<span class="geo-flag geo-' + cand.geo.state + '" title="' + esc(cand.geo.note || '') + '">' +
      (map[cand.geo.state] || '') + '</span>';
  }

  /* One show: a form, one field per line, with the reason for each flag
     written under it. A tooltip is not enough: a phone never shows one, and
     a number picked from several must be seen before it is saved (Gate B). */
  var LONG_LABEL = { state:'State', startDate:'Starts', endDate:'Ends', applyBy:'Apply by',
    juryFee:'Jury fee ($)', boothFee:'Booth fee ($)', lat:'Latitude', lng:'Longitude', routeNumber:'Stop number' };

  function whyText(cand, key, errs) {
    var c = cand.fields[key];
    if (errs[key]) return errs[key];
    if (c.confidence === 'none') return c.note || 'Not in the text.';
    if (c.confidence === 'high') return c.note === 'You typed this.' ? '' : (c.note || '');
    return (I.CONFIDENCE_LABEL[c.confidence] || '') + (c.note ? ': ' + c.note : '.');
  }
  function whyClass(cand, key, errs) {
    var c = cand.fields[key];
    return 'hint rev-why' + (errs[key] ? ' is-bad-note' : c.confidence === 'low' || c.confidence === 'med' ? ' is-flagged' : '');
  }

  /* What decides whether to apply comes first; the rest waits in a fold,
     which opens by itself when something in it needs a look. */
  var REST = { status:1, lat:1, lng:1, routeNumber:1 };

  function rowOne(c, f, errs) {
    var id = 'rev-' + c.key + '-' + f.key;
    return '<div class="rev-one-row" data-f="' + f.key + '"><label class="label" for="' + id + '">' + esc(LONG_LABEL[f.key] || f.label) + '</label>' +
      cellHTML(c, f, id) +
      '<p class="' + whyClass(c, f.key, errs) + '" id="' + id + '-why" data-why="' + f.key + '">' + esc(whyText(c, f.key, errs)) + '</p></div>';
  }

  function renderOne(c) {
    var errs = I.validate(c);
    var main = I.FIELDS.filter(function (f) { return !REST[f.key]; });
    var rest = I.FIELDS.filter(function (f) { return REST[f.key]; });
    var have = c.dupe && c.dupe.id;
    return '<div class="rev-one" data-row="' + c.key + '">' +
      (have || Object.keys(errs).length
        ? '<div class="rev-one-head"><span class="col-flag">' + flagsHTML(c, errs) + '</span>' +
          (have && c.dupe.kind === 'exact' ? '<p class="hint" style="margin:0;">Updating keeps whatever you already have where a box here is empty.</p>' : '') + '</div>'
        : '<div class="rev-one-head"><span class="col-flag"></span></div>') +
      main.map(function (f) { return rowOne(c, f, errs); }).join('') +
      '<details class="more"' + (rest.some(function (f) { return errs[f.key]; }) ? ' open' : '') + '>' +
        '<summary>More: status, map pin, stop number</summary>' +
        rest.map(function (f) { return rowOne(c, f, errs); }).join('') +
      '</details></div>';
  }

  function flagsHTML(c, errs) {
    return dupeHTML(c) + geoHTML(c) +
      (Object.keys(errs).length ? '<span class="dupe-flag is-bad-flag" title="' +
        esc(Object.keys(errs).map(function (k) { return errs[k]; }).join(' ')) + '">Needs a fix</span>' : '');
  }

  function renderReview() {
    if (ui.rows.length === 1) {
      $('#impReviewHost').innerHTML = renderOne(ui.rows[0]);
      $('#impToolbar').hidden = $('#impLegend').hidden = true;
      paintSummary();
      return;
    }
    $('#impToolbar').hidden = $('#impLegend').hidden = false;
    var head = '<tr><th class="col-tick"><span class="sr">Import</span></th><th class="col-flag">Row</th>' +
      I.FIELDS.map(function (f) { return '<th>' + esc(f.label) + '</th>'; }).join('') + '</tr>';

    var body = ui.rows.map(function (c, i) {
      var errs = I.validate(c);
      var bad = Object.keys(errs).length;
      return '<tr data-row="' + c.key + '"' + (c.include ? '' : ' class="is-off"') + '>' +
        '<td class="col-tick"><input type="checkbox" class="rev-tick" data-key="' + c.key + '"' +
          (c.include ? ' checked' : '') + ' aria-label="Import row ' + (i + 1) + '"></td>' +
        '<td class="col-flag">' + dupeHTML(c) + geoHTML(c) +
          (bad ? '<span class="dupe-flag is-bad-flag" title="' + esc(Object.keys(errs).map(function (k) { return errs[k]; }).join(' ')) +
                 '">Needs a fix</span>' : '') + '</td>' +
        I.FIELDS.map(function (f) { return '<td>' + cellHTML(c, f) + '</td>'; }).join('') +
        '</tr>';
    }).join('');

    $('#impReviewHost').innerHTML = '<table class="rev-table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
    paintSummary();
  }

  function paintSummary() {
    var inc = ui.rows.filter(function (r) { return r.include; });
    var dupes = ui.rows.filter(function (r) { return r.dupe; }).length;
    var bad = ui.rows.filter(function (r) { return Object.keys(I.validate(r)).length; }).length;
    var needGeo = ui.rows.filter(function (r) {
      return r.include && r.fields.city.value && !r.fields.lat.value && !r.fields.lng.value;
    }).length;
    if (ui.rows.length === 1) { $('#impSummary').textContent = ''; paintCommitLabel(); return; }
    var bits = [inc.length + ' of ' + ui.rows.length + ' ticked'];
    if (dupes) bits.push(dupes + ' already in the season');
    if (bad) bits.push(bad + ' need a fix before they can be imported');
    if (needGeo) bits.push(needGeo + ' without coordinates');
    $('#impSummary').textContent = bits.join(' · ');
    $('#impGeocode').disabled = ui.geoRunning || !needGeo;
    $('#impGeocode').textContent = needGeo ? 'Find coordinates (' + needGeo + ')' : 'Find coordinates';
    paintCommitLabel();
  }

  /** Re-paints one row in place, so typing does not rebuild the whole table. */
  function repaintRow(cand, keepFocused) {
    var tr = $('#impReviewHost [data-row="' + cand.key + '"]');
    if (!tr) return;
    var errs = I.validate(cand);
    I.FIELDS.forEach(function (f) {
      var el = tr.querySelector('[data-field="' + f.key + '"]');
      if (!el) return;
      var c = cand.fields[f.key];
      el.className = 'rev-input ' + confClass(c) + (errs[f.key] ? ' is-bad' : '');
      el.title = (I.CONFIDENCE_LABEL[c.confidence] || '') + (c.note ? ' — ' + c.note : '') +
                 (errs[f.key] ? ' — ' + errs[f.key] : '');
      if (errs[f.key]) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
      if (el.value !== c.value && !(keepFocused && el === document.activeElement)) el.value = c.value;
      var why = tr.querySelector('[data-why="' + f.key + '"]');
      if (why) { why.className = whyClass(cand, f.key, errs); why.textContent = whyText(cand, f.key, errs); }
    });
    tr.classList.toggle('is-off', !cand.include);
    var flags = tr.querySelector('.col-flag');
    if (flags) flags.innerHTML = flagsHTML(cand, errs);
    paintSummary();
  }

  function candFor(key) {
    return ui.rows.filter(function (r) { return r.key === key; })[0] || null;
  }

  /* Typed edits are trusted: a value the user set is high confidence, and the
     amber flag on that cell goes away. */
  function editField(cand, key, raw) {
    var f = I.FIELDS.filter(function (x) { return x.key === key; })[0];
    var value = raw;
    if (f && f.type === 'date' && raw.trim()) {
      value = I.coerceDate(raw, Number(cand.fields.startDate.value.slice(0, 4)) || 0) || raw.trim();
    }
    if (f && f.type === 'num' && raw.trim()) {
      var m = I.coerceMoney(raw);
      if (key === 'lat' || key === 'lng') { m = Number.isFinite(Number(raw)) ? String(Number(raw)) : raw.trim(); }
      value = m === '' ? raw.trim() : m;
    }
    cand.fields[key] = I.cell(value, 'high', 'You typed this.');
    if (key === 'name' || key === 'startDate') {
      cand.dupe = I.findDuplicate(cand, host.getShows());
    }
  }

  /* ======================================================================
     5. GEOCODING

     Nominatim, one request a second, cached, with the manual lat/lng columns
     right there for anything it cannot place.
     ====================================================================== */
  function runGeocode() {
    if (ui.geoRunning) return;
    ui.geoRunning = true;
    ui.geoStop = false;
    $('#impGeoCancel').hidden = false;
    $('#impGeocode').disabled = true;
    paintCommitLabel();

    var startedCache = I.Geocoder.cacheSize();
    note('#impGeoProgress', 'Looking up places — one a second, as Nominatim asks.');

    I.Geocoder.fillCoords(ui.rows, function (p) {
      note('#impGeoProgress', 'Looked up ' + p.done + ' of ' + p.total + '…');
      repaintRow(p.cand);
    }, function () { return ui.geoStop; })
      .then(function (res) {
        var fromCache = I.Geocoder.cacheSize() === startedCache && res.done > 0;
        note('#impGeoProgress', res.stopped
          ? 'Stopped after ' + res.done + ' of ' + res.total + '. The rest keep their blank coordinates.'
          : res.total === 0
            ? 'Nothing to look up.'
            : 'Looked up ' + res.done + ' place' + (res.done === 1 ? '' : 's') +
              (fromCache ? ', all from the cache.' : '.') +
              ' Anything still blank can be typed into the Lat and Lng columns.');
      })
      .catch(function (err) {
        note('#impGeoProgress', 'Geocoding stopped: ' + ((err && err.message) || 'lookup failed') +
             '. Type coordinates into the Lat and Lng columns instead.', true);
      })
      .then(function () {
        ui.geoRunning = false;
        $('#impGeoCancel').hidden = true;
        renderReview();
      });
  }

  /* ======================================================================
     6. COMMIT

     Sequential upserts through AST.Store — which may be LocalStore or the
     Supabase SyncStore — so imports sync exactly like a hand edit. Undo puts
     the season back: added rows are deleted, updated rows are restored.
     ====================================================================== */
  function commit() {
    var picked = ui.rows.filter(function (r) { return r.include; });
    if (!picked.length) return;

    var blocked = picked.filter(function (r) { return Object.keys(I.validate(r)).length; });
    if (blocked.length) {
      if (ui.rows.length === 1) {
        var errs = I.validate(blocked[0]), first = Object.keys(errs)[0];
        host.toast(errs[first]);
        renderReview();
        var bad = $('#impReviewHost [data-field="' + first + '"]');
        if (bad) { var fold = bad.closest('details'); if (fold) fold.open = true; bad.focus(); }
        return;
      }
      host.toast(blocked.length + ' ticked row' + (blocked.length === 1 ? ' still needs' : 's still need') +
                 ' a fix — see the amber cells.');
      renderReview();
      return;
    }

    var shows = host.getShows();
    var added = [], restored = [];
    var chain = Promise.resolve();

    picked.forEach(function (c) {
      chain = chain.then(function () {
        var existing = (c.dupe && c.dupe.id && c.dupe.action === 'update')
          ? shows.filter(function (s) { return s.id === c.dupe.id; })[0] : null;
        if (existing) restored.push(existing);
        var rec = I.toShow(c, existing);
        if (!existing) added.push(rec.id);
        if (!existing && c.catalogueId && window.ASTCatalogue) window.ASTCatalogue.markAdded(c.catalogueId, rec.id);
        return A.Store.upsert(rec);
      });
    });

    $('#impCommit').disabled = true;
    return chain
      .then(function () {
        close();
        return host.onDone();
      })
      .then(function () {
        var parts = [];
        if (added.length) parts.push(added.length + ' added');
        if (restored.length) parts.push(restored.length + ' updated');
        host.toast(picked.length === 1
          ? '“' + picked[0].fields.name.value + '” ' + (added.length ? 'is in your ledger.' : 'is updated.')
          : 'Imported: ' + parts.join(', ') + '.', 'Undo', function () {
          var back = Promise.resolve();
          picked.forEach(function (c) { if (c.catalogueId && added.length && window.ASTCatalogue) window.ASTCatalogue.markAdded(c.catalogueId, ''); });
          added.forEach(function (id) { back = back.then(function () { return A.Store.remove(id); }); });
          restored.forEach(function (s) { back = back.then(function () { return A.Store.upsert(s); }); });
          back.then(function () { return host.onDone(); })
              .then(function () { host.toast('Undone.', null, null, 2400); });
        }, 12000);
      })
      .catch(function (err) {
        console.error(err);
        $('#impCommit').disabled = false;
        host.toast('Not saved: ' + ((err && err.message) || 'could not save') + '.');
      });
  }

  /* ======================================================================
     7. OPEN / CLOSE / EVENTS
     ====================================================================== */
  function note(sel, msg, bad) {
    var el = $(sel);
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('is-bad-note', !!bad);
  }

  function go(step) { ui.step = step; paintChrome(); }

  function reset() {
    ui.job++; ui.page = null; ui.files = [];
    busy(false); help('');
    $('#impPhoto').value = '';
    $('#impLinkFold').open = false;
    $('#impMore').hidden = true;
    ui.step = 1; ui.mode = 'paste'; ui.table = null; ui.mapping = null;
    ui.rows = []; ui.fileName = ''; ui.geoRunning = false; ui.geoStop = false;
    csvText = '';
    $('#impPasteText').value = '';
    $('#impPasteLink').value = '';
    $('#impCsvText').value = '';
    $('#impFile').value = '';
    $('#impFileName').textContent = '';
    $('#impReviewHost').innerHTML = '';
    ['#impParseNote','#impCsvNote','#impMapNote','#impReviewNote','#impGeoProgress'].forEach(function (s) { note(s, ''); });
    $('#impSummary').textContent = '';
    $('#impGeoCancel').hidden = true;
    setMode('paste');
    paintChrome();
  }

  /** open() for one show; open('csv') for a list. */
  function open(mode) {
    ui.lastFocus = document.activeElement;
    reset();
    if (mode === 'csv') setMode('csv');
    paintLinkFold();
    $('#impAskRow').hidden = !canAsk();
    $('#overlay').hidden = false;
    $('#importModal').hidden = false;
    /* On a phone, focusing the box would raise the keyboard over the buttons. */
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) $('#importModal .modal-card').focus();
    else if (mode === 'csv') $('#impCsvText').focus();
    else $('#impPasteText').focus();
  }

  /**
   * A page shared to the installed app from another app (plan B3). Android
   * browsers send the page's title and link, and the text only when the
   * artist selected some first. It lands in the paste box to be checked:
   * nothing is read or saved until the artist asks.
   */
  function openShared(shared) {
    shared = shared || {};
    var safe = function (u) { u = String(u || '').trim(); return /^https?:\/\/\S+$/i.test(u) ? u : ''; };
    var text = String(shared.text || '');
    var link = safe(shared.url);
    if (!link) {
      var inText = /https?:\/\/\S+/i.exec(text);
      if (inText) { link = safe(inText[0]); text = text.replace(inText[0], ''); }
    } else {
      text = text.split(link).join('');
    }
    var title = String(shared.title || '').trim();
    var body = text.trim();
    open();
    $('#impPasteText').value = [title && body.indexOf(title) === -1 ? title : '', body].filter(Boolean).join('\n');
    $('#impPasteLink').value = link;
    $('#impLinkFold').open = !!link;
    paintLinkFold();
    if (shared.via === 'button' && body.length >= 80) {
      // Sent by the Send to tracker button: read it at once. Nothing is saved before the artist adds it.
      readPaste();
      return;
    }
    if (link && body.length < 80 && shared.via !== 'button') {
      // Only a link came: open it, as if it had been pasted.
      $('#impPasteText').value = link;
      readLink(link);
      return;
    }
    note('#impParseNote', body.length < 80
      ? (shared.via === 'button'
        ? 'The button found almost no text on that page. If the page shows the show\'s dates and fees, select ' +
          'that part, then tap the button again, or copy it and paste it into the box above.'
        : 'Your browser sent the page\'s title and link, not its text. To read the dates and fees, open the page, ' +
          'select the part that gives them, copy it, and paste it into the box above.')
      : 'Shared from another app. Check the text above, then choose "Read it".');
    $('#impNext').focus();
  }

  function close() {
    ui.geoStop = true;
    ui.job++;
    $('#importModal').hidden = true;
    $('#overlay').hidden = true;
    if (ui.lastFocus && ui.lastFocus.focus) ui.lastFocus.focus();
  }
  function isOpen() { return !$('#importModal').hidden; }

  function init(opts) {
    opts = opts || {};
    host.getShows = opts.getShows || host.getShows;
    host.onDone = opts.onDone || host.onDone;
    host.toast = opts.toast || host.toast;
    host.typeIn = opts.typeIn || host.typeIn;

    $('#impPasteBtn').addEventListener('click', pasteNow);
    $('#impPhotoBtn').addEventListener('click', function () { $('#impPhoto').click(); });
    $('#impPhoto').addEventListener('change', function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      e.target.value = '';                // the same file can be chosen again
      readFiles(files);
    });
    $('#impPasteText').addEventListener('input', paintLinkFold);
    $('#impByHand').addEventListener('click', function () { close(); host.typeIn(); });
    $('#impAsk').addEventListener('click', askAssistant);
    $('#impHelp').addEventListener('click', function (e) {
      var l = e.target.closest('[data-read-link]');
      if (l) { $('#impPasteText').value = l.dataset.readLink; readLink(l.dataset.readLink); }
      else if (e.target.closest('[data-help-photo]')) $('#impPhoto').click();
    });
    $('#impMore').addEventListener('click', function (e) {
      var b = e.target.closest('[data-more-link]');
      if (b) readMore(b.dataset.moreLink, b);
    });
    /* A picture pasted into the box, or files dropped on the window. */
    $('#impPasteText').addEventListener('paste', function (e) {
      var files = e.clipboardData && e.clipboardData.files;
      if (files && files.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); readFiles(files); }
    });
    var card = $('#importModal .modal-card');
    card.addEventListener('dragover', function (e) { if (ui.step === 1 && ui.mode === 'paste') e.preventDefault(); });
    card.addEventListener('drop', function (e) {
      if (ui.step !== 1 || ui.mode !== 'paste' || !e.dataTransfer || !e.dataTransfer.files.length) return;
      e.preventDefault();
      readFiles(e.dataTransfer.files);
    });

    $('#impTabPaste').addEventListener('click', function () { setMode('paste'); });
    $('#impTabCsv').addEventListener('click', function () { setMode('csv'); });
    $('#impClose').addEventListener('click', close);
    $('#impCancel').addEventListener('click', close);
    $('#impBack').addEventListener('click', function () {
      ui.job++;
      if (ui.step === 2) ui.table = null;
      paintLinkFold();
      go(ui.step === 3 && ui.table ? 2 : 1);
    });
    $('#impNext').addEventListener('click', function () {
      if (ui.step === 1) readSource();
      else if (ui.step === 2) buildFromMapping();
    });
    $('#impCommit').addEventListener('click', commit);

    $('#impFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      ui.fileName = f.name;
      $('#impFileName').textContent = f.name;
      f.text().then(function (t) {
        csvText = t;
        note('#impCsvNote', 'Read ' + f.name + '. Choose "Read the columns" to map them.');
      }).catch(function () { note('#impCsvNote', 'Could not read that file.', true); });
    });
    $('#impCsvText').addEventListener('input', function () { csvText = ''; });

    /* Mapping dropdowns: a column can only feed one field, so picking a column
       that is already taken frees it from the other field rather than
       silently duplicating it. */
    $('#impMapTable').addEventListener('change', function (e) {
      var sel = e.target.closest('select[data-field]');
      if (!sel) return;
      var idx = Number(sel.value);
      var field = sel.dataset.field;
      if (idx !== -1) {
        Object.keys(ui.mapping).forEach(function (k) {
          if (k !== field && ui.mapping[k] === idx) ui.mapping[k] = -1;
        });
      }
      ui.mapping[field] = idx;
      renderMapping(pendingSource);
    });

    /* Review table. */
    var review = $('#impReviewHost');
    review.addEventListener('input', function (e) {
      var el = e.target.closest('.rev-input');
      if (!el || el.tagName === 'SELECT') return;
      var cand = candFor(el.dataset.key);
      if (!cand) return;
      cand.fields[el.dataset.field] = I.cell(el.value, 'high', 'You typed this.');
      paintSummary();
    });
    review.addEventListener('change', function (e) {
      var tick = e.target.closest('.rev-tick');
      if (tick) {
        var c1 = candFor(tick.dataset.key);
        if (c1) { c1.include = tick.checked; repaintRow(c1); }
        return;
      }
      var act = e.target.closest('.rev-action');
      if (act) {
        var c2 = candFor(act.dataset.key);
        if (c2 && c2.dupe) c2.dupe.action = act.value;
        paintCommitLabel();
        return;
      }
      var el2 = e.target.closest('.rev-input');
      if (!el2) return;
      var c3 = candFor(el2.dataset.key);
      if (!c3) return;
      editField(c3, el2.dataset.field, el2.value);
      repaintRow(c3);
    });

    $('#impSelectAll').addEventListener('click', function () {
      ui.rows.forEach(function (c) { if (!Object.keys(I.validate(c)).length) c.include = true; });
      renderReview();
    });
    $('#impSelectNone').addEventListener('click', function () {
      ui.rows.forEach(function (c) { c.include = false; });
      renderReview();
    });
    $('#impSelectNew').addEventListener('click', function () {
      ui.rows.forEach(function (c) { c.include = !c.dupe && !Object.keys(I.validate(c)).length; });
      renderReview();
    });
    $('#impGeocode').addEventListener('click', runGeocode);
    $('#impGeoCancel').addEventListener('click', function () { ui.geoStop = true; });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) close();
    });

    setMode('paste');
    paintChrome();
  }

  return {
    init: init, open: open, openShared: openShared, close: close, isOpen: isOpen,
    _ui: ui                 // for the test harness only
  };
})();
