/* ============================================================================
   nav.js — the one menu that reaches every page. Publishes `ASTNav`.

   The app grew a page at a time and each one linked back to the ledger and
   nowhere else, so getting from the Money page to the mock jury meant going
   through the ledger and remembering the button was there. On a phone the
   header buttons wrap into a wall. This is one list, in one place, on every
   page, and it is the only thing that has to be edited when a page is added.

   Deliberately a CLASSIC script like the rest of `tracker/`: no modules, no
   build step, opens from `file://`.

   It renders a plain <button> and a list of <a> elements. No routing, no
   history games, no fetch — a link goes to a page, which is what a link is
   for and what works with the middle mouse button, Cmd-click and a
   screenreader.
   ========================================================================== */
var ASTNav = (function () {
  'use strict';

  /* Every page in the app, in the order somebody works through them. `file`
     is matched against the current URL to mark where you already are. The
     `note` is what the page is for, because "Money" alone does not say. */
  var PAGES = [
    { file:'index.html',    label:'Ledger',     note:'Your shows, the map and the route' },
    { file:'browse.html',   label:'All shows',  note:'The catalogue, fit scores and the drawer' },
    { file:'calendar.html', label:'Calendar',   note:'The season, clashes and your own events' },
    { file:'expenses.html', label:'Money',      note:'Expenses, sales and did it pay for itself' },
    { file:'contacts.html', label:'Collectors', note:'Who you met, follow-ups and the debrief' },
    { file:'jury.html',     label:'Mock jury',  note:'Practice review — scaffolding only', labs:true },
    { file:'map.html',      label:'Map',        note:'The full-page map' }
  ];

  /* The five places an artist goes most. On a phone they are a bar along the
     bottom of the screen, under the thumb; on a computer, plain links in the
     header. Everything else is in the menu. "Add" is a door, not a page: the
     ledger's Add window opens from any page. */
  var TABS = [
    { file:'index.html',    label:'Ledger',    d:'M4 5.5h12M4 10h12M4 14.5h8' },
    { file:'browse.html',   label:'All shows', d:'M9 4a5 5 0 1 0 0 10A5 5 0 0 0 9 4zM12.8 12.8 16.5 16.5' },
    { file:'index.html#add', label:'Add', add:true, d:'M10 4.5v11M4.5 10h11' },
    { file:'calendar.html', label:'Calendar',  d:'M3.5 5h13v11.5h-13zM3.5 8.5h13M7 3v3M13 3v3' },
    { file:'expenses.html', label:'Money',     d:'M10 3v14M13.5 6.2C12.8 5.2 11.6 4.8 10 4.8c-2 0-3.4.9-3.4 2.5 0 3.6 7 1.8 7 5.4 0 1.6-1.5 2.6-3.6 2.6-1.8 0-3.1-.6-3.8-1.8' }
  ];

  /* What the studio's sync status means, in words. */
  var STATUS_WORDS = {
    synced: 'Synced',
    syncing: 'Syncing\u2026',
    offline: 'Offline \u2014 changes wait here and sync when you are back online',
    error: 'Sync problem \u2014 open Account & sync',
    signed_out: 'Not signed in'
  };

  /** Which page we are on, from the URL. Empty path means the ledger. */
  function currentFile(href) {
    var path = String(href || window.location.pathname);
    var last = path.split('?')[0].split('#')[0].split('/').pop();
    return last || 'index.html';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
    });
  }

  /**
   * Build the menu and put it at the START of a header-actions container, so
   * it is the first thing reached by tab and the first thing thumbed on a
   * phone. Returns a small handle, mostly so tests can drive it.
   */
  function mount(host, opts) {
    opts = opts || {};
    if (!host) return null;
    var here = opts.current || currentFile();

    var wrap = document.createElement('div');
    wrap.className = 'nav-menu';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-quiet nav-btn';
    btn.id = 'navMenuBtn';
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Menu');
    btn.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" ' +
      'stroke-width="1.6" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M3 5.5h14M3 10h14M3 14.5h14"/></svg><span class="nav-btn-word">Menu</span>' +
      (window.AST && window.AST.Ledger && window.AST.Ledger.current()
        ? ' <span class="nav-ledger-tag">' + esc(window.AST.Ledger.label()) + '</span>' : '');

    var list = document.createElement('div');
    list.className = 'nav-list';
    list.id = 'navMenuList';
    list.hidden = true;
    list.setAttribute('role', 'menu');
    list.innerHTML = PAGES.map(function (p) {
      var on = p.file === here;
      return '<a class="nav-item' + (on ? ' is-here' : '') + (p.labs ? ' labs-only' : '') + '" role="menuitem" href="' +
        esc(p.file) + '"' + (on ? ' aria-current="page"' : '') + '>' +
        '<span class="nav-item-label">' + esc(p.label) +
        (on ? ' <span class="nav-here">you are here</span>' : '') + '</span>' +
        '<span class="nav-item-note">' + esc(p.note) + '</span></a>';
    }).join('');

    /* Account & sync, and Sync now, on every page: the ledger's sync pill is
       small on a phone, and the other pages had no way to it at all. Not
       .nav-item, so PAGES stays the list of pages. */
    var acts = document.createElement('div');
    acts.className = 'nav-actions';
    acts.innerHTML =
      '<a class="nav-action" id="navAccount" role="menuitem" href="index.html#account">' +
      '<span class="nav-item-label">Account &amp; sync</span>' +
      '<span class="nav-item-note" id="navAccountNote"></span></a>' +
      '<button type="button" class="nav-action" id="navSyncNow" role="menuitem" hidden>' +
      '<span class="nav-item-label">Sync now</span>' +
      '<span class="nav-item-note" id="navSyncNote"></span></button>';
    list.appendChild(acts);

    /* The page's occasional tools (back up, share, import a spreadsheet): any
       header control marked data-menu moves in here, listeners and all, so
       the header keeps only what is used every day. */
    var tools = Array.prototype.slice.call(host.querySelectorAll('[data-menu]'));
    var box = document.createElement('div');
    box.className = 'nav-actions nav-tools';
    tools.forEach(function (t) {
      t.className = 'nav-action' + (t.classList.contains('labs-only') ? ' labs-only' : '');
      t.setAttribute('role', 'menuitem');
      var word = document.createElement('span'), note = document.createElement('span');
      word.className = 'nav-item-label';
      word.textContent = t.textContent.trim();
      t.textContent = '';
      t.appendChild(word);
      if (t.title) { note.className = 'nav-item-note'; note.textContent = t.title; t.appendChild(note); t.removeAttribute('title'); }
      t.addEventListener('click', function () { close(); });
      box.appendChild(t);
    });
    /* Light or dark, for phones, where the header has no room for its button. */
    var T = window.AST && window.AST.Theme;
    if (T) {
      var th = document.createElement('button');
      th.type = 'button';
      th.className = 'nav-action nav-theme';
      th.id = 'navTheme';
      th.setAttribute('role', 'menuitem');
      th.innerHTML = '<span class="nav-item-label">Light or dark</span>';
      th.addEventListener('click', function (e) { e.stopPropagation(); T.toggle(); });
      box.appendChild(th);
    }
    if (box.children.length) list.appendChild(box);

    /* The public basics (plan C7), at the foot of the menu on every page. */
    var legal = document.createElement('div');
    legal.className = 'nav-legal';
    legal.innerHTML = '<a href="privacy.html" role="menuitem">Privacy</a><a href="terms.html" role="menuitem">Terms</a>';
    list.appendChild(legal);

    /* Which ledger every page is showing: Winter or Summer. Switching is a
       device pref and a reload, so every page reads the same ledger. */
    var L = window.AST && window.AST.Ledger;
    if (L) {
      var led = document.createElement('div');
      led.className = 'nav-ledger';
      led.setAttribute('role', 'group');
      led.setAttribute('aria-label', 'Ledger');
      led.innerHTML = '<span class="nav-item-label" aria-hidden="true">Ledger</span>' +
        '<span class="nav-ledger-opts">' + L.LEDGERS.map(function (l) {
          var on = l.value === L.current();
          return '<button type="button" class="btn btn-quiet nav-ledger-btn' + (on ? ' is-on' : '') +
            '" role="menuitemradio" data-ledger="' + esc(l.value) + '" aria-checked="' + on + '">' +
            esc(l.label) + '</button>';
        }).join('') + '</span>';
      list.insertBefore(led, list.firstChild);
      led.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-ledger]');
        if (!b) return;
        e.stopPropagation();
        if (b.getAttribute('data-ledger') === L.current()) { close(); return; }
        L.set(b.getAttribute('data-ledger'));
        window.location.reload();
      });
    }
    var accountNote = acts.querySelector('#navAccountNote');
    var syncBtn = acts.querySelector('#navSyncNow');
    var syncNote = acts.querySelector('#navSyncNote');

    function studio() {
      var S = window.ASTStudio;
      return S && S.available && S.available() ? S : null;
    }
    function paintAccount() {
      var S = studio();
      var sess = S && S.session();
      accountNote.textContent = sess
        ? 'Signed in as ' + sess.email
        : (S ? 'Sign in to keep shows and sales on every device' : 'Sync settings');
      syncBtn.hidden = !sess;
      if (sess) syncNote.textContent = STATUS_WORDS[S.status()] || '';
    }

    wrap.appendChild(btn);
    wrap.appendChild(list);
    host.insertBefore(wrap, host.firstChild);

    function open() {
      paintAccount();
      list.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
    }
    function close() {
      list.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
    function toggle() { list.hidden ? open() : close(); }

    btn.addEventListener('click', function (e) { e.stopPropagation(); toggle(); });
    /* On the ledger the drawer is right here: open it rather than reload. */
    acts.querySelector('#navAccount').addEventListener('click', function (e) {
      if (here === 'index.html' && typeof window.ASTOpenAccount === 'function') {
        e.preventDefault();
        close();
        window.ASTOpenAccount();
      }
    });
    syncBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var S = studio();
      if (!S) return;
      syncNote.textContent = STATUS_WORDS.syncing;
      S.sync().then(paintAccount, paintAccount);
    });
    if (studio()) {
      studio().on('status', paintAccount);
      studio().on('session', paintAccount);
    }
    /* Anywhere else on the page, and Escape, close it. A menu you cannot get
       rid of on a phone is worse than no menu. */
    document.addEventListener('click', function (e) {
      if (!wrap.contains(e.target)) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !list.hidden) { close(); btn.focus(); }
    });

    return { open: open, close: close, toggle: toggle, el: wrap, button: btn, list: list };
  }

  /** The tab bar: in the header on a computer, along the bottom of a phone. */
  function tabs(header, here) {
    if (!header || header.querySelector('.tabbar')) return null;
    var bar = document.createElement('nav');
    bar.className = 'tabbar';
    bar.setAttribute('aria-label', 'Main pages');
    bar.innerHTML = TABS.map(function (t) {
      var on = t.file === here;
      return '<a class="tabbar-item' + (t.add ? ' tabbar-add' : '') + (on ? ' is-here' : '') + '" href="' + esc(t.file) + '"' +
        (on ? ' aria-current="page"' : '') + (t.add ? ' aria-label="Add a show"' : '') + '>' +
        '<svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + t.d + '"/></svg>' +
        '<span>' + esc(t.label) + '</span></a>';
    }).join('');
    /* On the ledger the Add window is right here: open it, no reload. */
    bar.querySelector('.tabbar-add').addEventListener('click', function (e) {
      if (here === 'index.html' && typeof window.ASTOpenAdd === 'function') {
        e.preventDefault();
        window.ASTOpenAdd();
      }
    });
    header.insertBefore(bar, header.querySelector('.header-actions'));
    document.body.classList.add('has-tabbar');
    return bar;
  }

  /** Mount into the page's own header without every page repeating the call. */
  function auto(opts) {
    var host = document.querySelector('.header-actions');
    demoBanner();
    tabs(document.querySelector('.app-header'), (opts && opts.current) || currentFile());
    return host ? mount(host, opts) : null;
  }

  /* A demo tab (?demo=1, set up in each page's head) says so on every page,
     with the way out, so nobody mistakes the invented season for theirs. */
  function demoBanner() {
    if (!window.AST_DEMO || document.getElementById('demoBanner')) return;
    var bar = document.createElement('div');
    bar.id = 'demoBanner';
    bar.className = 'demo-banner';
    bar.setAttribute('role', 'note');
    bar.innerHTML = '<strong>Demo.</strong> These shows are invented, and nothing you do here is kept' +
      '<span class="wide-only">: closing this tab clears it, and your own season is not touched</span>. ' +
      '<a href="' + location.pathname.split('/').pop() + '?demo=0">Leave the demo</a>';
    document.body.insertBefore(bar, document.body.firstChild);
  }

  return { PAGES: PAGES, TABS: TABS, mount: mount, auto: auto, currentFile: currentFile };
})();
