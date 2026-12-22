/* ==========================================================================
   Send to tracker: a bookmark button (a "bookmarklet").

   The artist opens a show's page in their own browser, Zapplication
   included, and taps the bookmark. The bookmark runs in that page, in the
   artist's own browser, on the artist's tap: it takes the page's visible text
   (or the part the artist selected), its title and its address, and opens
   this app's ledger with them in the address's #fragment. The ledger opens
   Import shows on that text and reads it, and nothing is saved before the
   artist presses Import. Nothing on this site ever fetches or frames the
   show's page (Zapplication's terms forbid automated access; see
   docs/audit-2026-11.md), and a #fragment is never sent to any server.

   The text also goes to the clipboard where the browser allows it, because
   an iPhone keeps a home-screen app's storage apart from Safari's: there the
   artist opens the app and pastes it into Import shows.

   source(page) is the bookmark's address, for the ledger beside the page
   given (the live site serves the ledger at /index.html, a local copy at
   /tracker/index.html); decode(hash) reads one back.
   ========================================================================== */
(function (root) {
  'use strict';

  var MAX_TEXT = 12000;

  /* No literal '%' or '#' in the bookmark: browsers decode '%' sequences in a
     javascript: address, and some cut it at '#'. "\x23" is '#'. */
  function source(page) {
    var home = new URL('index.html', String(page || '')).href;
    return 'javascript:(function(){' +
      'var d=document,g=window.getSelection?String(getSelection()):"",' +
      'x=(g.length>40?g:(d.body?d.body.innerText:"")).replace(/[ \\u00a0]+\\n/g,"\\n").replace(/\\n{3,}/g,"\\n\\n").trim().slice(0,' + MAX_TEXT + '),' +
      'h=' + JSON.stringify(home) + '+"\\x23send="+encodeURIComponent(JSON.stringify({v:1,t:d.title,u:location.href,x:x}));' +
      'try{navigator.clipboard.writeText(x).catch(function(){})}catch(e){}' +
      'var w=window.open(h,"_blank");if(!w)location.href=h' +
      '})();';
  }

  /* '#send=…' to { title, url, text }, or null when it is not one of ours. */
  function decode(hash) {
    var m = /^#send=(.+)$/.exec(String(hash || ''));
    if (!m) return null;
    var o;
    try { o = JSON.parse(decodeURIComponent(m[1])); } catch (_) { return null; }
    if (!o || typeof o !== 'object') return null;
    var url = String(o.u || '').trim();
    return {
      title: String(o.t || '').slice(0, 300),
      url: /^https?:\/\/\S+$/i.test(url) ? url : '',
      text: String(o.x || '').slice(0, MAX_TEXT)
    };
  }

  root.ASTSendButton = { source: source, decode: decode, MAX_TEXT: MAX_TEXT };
})(typeof window !== 'undefined' ? window : this);
