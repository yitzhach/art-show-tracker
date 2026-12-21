/* ==========================================================================
   welcome.js — the first five minutes (product plan C1). Publishes ASTWelcome.

   A browser that has never been used here opens on a welcome instead of an
   empty ledger: two sentences on what this is, and two questions — what you
   make, and what a typical piece sells for. The answers become the artist's
   fit profile (the same one the catalogue's profile bar sets), and "Show me
   my shows" drops them into the catalogue ranked for that work. "Not now"
   leaves them on the ledger. A returning browser never sees it: any saved
   show, a saved profile, a sync account or having answered once is enough.

   Honesty: the answers stay in this browser and can be changed at the top of
   All shows; nothing is sent anywhere. The price question has a "Not sure"
   that keeps the model's baseline, and says so.

   Classic script, no build step, like the rest of tracker/. The decision
   (shouldShow) is DOM-free so it can be tested on its own.
   ========================================================================== */
var ASTWelcome = (function () {
  'use strict';

  var WELCOMED_KEY = 'artShowTracker.welcomed';
  var PROFILE_KEY = 'artShowTracker.artistProfile';

  /**
   * Whether this visit should open on the welcome.
   * ctx: { shows: number, synced: boolean, search: string, hash: string, storage: Storage-like }
   */
  function shouldShow(ctx) {
    ctx = ctx || {};
    if (ctx.shows > 0 || ctx.synced) return false;
    var q = String(ctx.search || '');
    // A share to the app, a demo or a link to Account & sync each came here for something else.
    if (/[?&](share_title|share_text|share_url|demo)=/.test(q)) return false;
    if (/^#(account|send=)/.test(String(ctx.hash || ''))) return false;
    var st = ctx.storage;
    try {
      if (!st) return false;
      if (st.getItem(WELCOMED_KEY)) return false;
      if (st.getItem(PROFILE_KEY)) return false;
    } catch (_) { return false; }
    return true;
  }

  function markDone(storage) {
    try { (storage || window.localStorage).setItem(WELCOMED_KEY, new Date().toISOString()); } catch (_) {}
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /** Saves the two answers as the fit profile, through the intel layer when it is on the page. */
  function saveProfile(discipline, priceBand) {
    var I = window.ASTIntel, F = window.ASTFit;
    var p = { discipline: discipline, priceBand: priceBand || undefined };
    if (I && I.setProfile) {
      var cur = I.getProfile ? I.getProfile() : {};
      cur.discipline = discipline;
      if (priceBand) cur.priceBand = priceBand;
      return I.setProfile(cur);
    }
    var clean = F && F.makeProfile ? F.makeProfile(p) : p;
    clean.lens = 'model';
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(clean)); } catch (_) {}
    return clean;
  }

  var modal = null;

  /**
   * Builds and opens the welcome. opts.go(url) navigates (tests replace it);
   * opts.onClose() runs after "Not now".
   */
  function open(opts) {
    opts = opts || {};
    var F = window.ASTFit;
    if (!F || !F.DISCIPLINES || modal) return null;
    var go = opts.go || function (url) { window.location.href = url; };

    modal = document.createElement('section');
    modal.className = 'modal welcome';
    modal.id = 'welcomeModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'welTitle');
    modal.innerHTML =
      '<div class="modal-card">' +
        '<div class="modal-head"><h2 id="welTitle">Welcome to Show Ledger</h2></div>' +
        '<form class="modal-body wel-body" id="welForm" novalidate>' +
          '<p class="wel-lede">Show Ledger ranks juried art fairs by how well each one fits the work you make and what it sells for. ' +
          'Then it keeps your season \u2014 deadlines, fees, sales and whether each show paid for itself \u2014 in this browser, private to you.</p>' +
          '<div class="wel-q">' +
            '<label class="label" for="welMake">What do you make?</label>' +
            '<select class="control" id="welMake" required>' +
              '<option value="">Choose one</option>' +
              F.DISCIPLINES.map(function (d) { return '<option value="' + esc(d.key) + '">' + esc(d.label) + '</option>'; }).join('') +
            '</select>' +
          '</div>' +
          '<fieldset class="wel-q wel-price">' +
            '<legend class="label">What does a typical piece sell for?</legend>' +
            F.PRICE_BANDS.map(function (b) {
              return '<label class="wel-opt"><input type="radio" name="welPrice" value="' + esc(b.key) + '"> <span>' + esc(b.label) + '</span></label>';
            }).join('') +
            '<label class="wel-opt"><input type="radio" name="welPrice" value="" checked> <span>Not sure yet</span></label>' +
          '</fieldset>' +
          '<p class="hint wel-note" id="welNote">Your answers stay in this browser. Change them any time at the top of All shows.</p>' +
        '</form>' +
        '<div class="modal-foot">' +
          '<button type="submit" form="welForm" class="btn btn-primary" id="welGo">Show me my shows</button>' +
          '<button type="button" class="btn btn-quiet" id="welSkip">Not now</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modal);

    var form = modal.querySelector('#welForm');
    var make = modal.querySelector('#welMake');
    var note = modal.querySelector('#welNote');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!make.value) {
        note.textContent = 'Choose what you make first: the ranking depends on it.';
        make.focus();
        return;
      }
      var picked = modal.querySelector('input[name="welPrice"]:checked');
      saveProfile(make.value, picked ? picked.value : '');
      markDone();
      go('browse.html');
    });
    modal.querySelector('#welSkip').addEventListener('click', function () {
      markDone();
      close();
      if (opts.onClose) opts.onClose();
    });
    modal.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); modal.querySelector('#welSkip').click(); }
    });
    setTimeout(function () { make.focus(); }, 0);
    return modal;
  }

  function close() {
    if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
    modal = null;
  }

  return { shouldShow: shouldShow, open: open, close: close, markDone: markDone, WELCOMED_KEY: WELCOMED_KEY };
})();
