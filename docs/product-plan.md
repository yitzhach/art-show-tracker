# Product plan — opening Show Ledger to other artists

Written 2026-11-13, after the read-only audit (`docs/audit-2026-11.md`, cited
below as F1…F10). This is the build plan of record. `docs/build-phases.md` is
the older idea list; its numbering still stands and is cited here by number.

**The goal:** a product ready to demo to artists and to show organisers, built
to last, with the owner (Isaac) looking in only at the checkpoints below.

**How to use this file:** find the first row in the status table that is not
`done`, read that phase, build it, tick it off here, and carry on. Stop only
at a checkpoint or at something on "Still Isaac's".

---

## Status

| Phase | What | State |
|---|---|---|
| A | Safe for anyone, no account needed | **done 2026-11-23** — A1 to A5 shipped, A6 mostly (two small items in "Pick up here"). Checkpoint 1 done 2026-11-14 |
| B | Add a show from anywhere | **done 2026-11-23** — B1 to B4 shipped, B5 designed (`docs/offer-back-design.md`) |
| C | Demo-ready | **in progress** — C1, C5, C6, C7 merged; C2 built 2026-12-23 (branch `claude/epic-ptolemy-j095tp`, waiting on Isaac); C3, C4 open |
| D | Accounts, backup and sync | not started — opens with checkpoint 3 |
| E | Sharing and the common catalogue | not started |
| F | Paid tier | not started |
| W | Show watch and the feed: a daily check of each show's own website, and "what's new" inside the app | **proposed 2026-11-17, not approved** — `docs/watch-and-feed-plan.md`. Waiting on Isaac's yes to its decisions W-1 … W-6. Does not change what is next: C |

Update the State column, and the "Done so far" list under each phase, in the
same pull request as the work.

---

## Pick up here (written 2026-12-23)

**C2 (phone first) and a rebuilt "Add a show", on branch
`claude/epic-ptolemy-j095tp`, not merged: Isaac tests first.** It contains the
"Send to tracker" fix from pull request 32.

- Phone: a tab bar on every page, a one-line header, occasional tools in the
  menu, the catalogue's settings behind Filters, the edit form's extras folded,
  and a full-screen map that does not need the Fullscreen API (iPhone Safari
  has none). `build/phone-tests.cjs`.
- Add a show: one window takes a link, a screenshot, a photo, a PDF, copied
  text or typing. No account needed. `build/add-tests.cjs`,
  `build/page-tests.mjs`.
- From another page, such as Zapplication: an iPhone Share-button Shortcut the
  artist sets up once (`send.html`). **Not yet tried on a real iPhone.**
- Fixed: updating a show through the Import window blanked the fields the new
  text did not mention, and dropped its sales figure.

**Next:** C3, then C4, then Gate C on a phone → checkpoint 2.

## Earlier (written 2026-12-21)

**Phase C, four of seven built, on branch `claude/youthful-planck-kshcg3`
(art-show-tracker and Art-Talk-Back), not yet merged: Isaac reviews first.**

- **C1** the welcome (`tracker/welcome.js`): a browser with no shows, no
  studio sign-in and no saved answers opens on two sentences and two
  questions, then the catalogue. `build/welcome-tests.cjs`.
- **C5** `?demo=1` (inline script first in each page's head; seeding in
  `core.js`; banner in `nav.js`): the invented season in the tab's own
  storage, sign-in refused, real season untouched. `build/demo-tests.cjs`,
  `docs/demo-script.md`.
- **C6** unfinished things hidden unless `?labs=1` (`.labs-only`).
  `build/labs-tests.cjs`.
- **C7** `privacy.html`, `terms.html` (both say Draft until Isaac reads
  them; the privacy page still needs a contact address), descriptions and
  link-preview tags on every page, `docs/what-this-is.md`.
  `build/public-tests.cjs`.
- Also on that branch: **the assistant reads links** the artist gives it
  (Art-Talk-Back D-187), with "Read: …" shown above the reply.

**Next:** the rest of C2 (catalogue filters collapse on a phone; ledger
header down to the menu and "Add show"), then C3 (coverage line, "tell us
about a missing show" from an empty search), then C4 (needs Isaac: the
address organisers' corrections go to). Then Gate C on a phone →
**checkpoint 2**. The paste reader's contract is `build/fixtures/paste/`.
Phase W stays parked until the owner answers W-1 … W-6.

Earlier context (2026-11-23): what the owner's backup showed: he is signed
in to the studio (shows and sales come from the account); 16 shows, 1 test
sale; his share settings hold his name. `build/first-run-tests.cjs` holds a
fixture shaped like that season and checks it comes through every page.

Small things still open from Phase A, none blocking:

- The version stamp still carries a `commit` field nobody writes (A6).
- Only the ledger refreshes when another tab changes the season (A5).
- The branch preview address is not reachable from a cloud session in the
  "Show Tracker and Studio" environment (only the live address is allowed),
  so previews are not audited before landing; the live site is audited
  straight after. Isaac can add the preview host to that environment's
  allowed domains to close this.
- The CI runner pin (`ubuntu-24.04`) needs carrying into `yitzhach/site-qa`.
- The sample season's dates are fixed (January to March 2027). Once they
  pass, the sample still loads but reads as a past season; move them forward
  then, or compute them from today.

---

## Decisions already made — do not reopen without a new fact

| # | Decision | Why |
|---|---|---|
| P-1 | **Artists first; shows second.** The promise to an artist: *know which shows are worth applying to, and whether they paid.* Show organisers are a data partner and the second audience | The whole app already serves this; nothing in the audit argues for a different user |
| P-2 | **Free is everything that runs in the artist's own browser:** catalogue, fit scores, ledger, calendar, money, collectors, full backup. **Paid, later, is what costs money to run or is scarce:** sync across devices, the assistant and page reader, road miles, mock jury, member intel | A free tier that costs nothing to host can stay free forever. F6: the free outside services cannot carry a paid product |
| P-3 | **No automated collection from application sites.** Show data comes from four places: the artist's own hands, the show's own website, other artists' corrections, and written permission | The sites' terms forbid it (audit, "What the show sites allow"), and a product resting on one site's pages breaks when that site changes |
| P-4 | **Stars, hearts, statuses, notes, money and contacts belong to the artist.** They never enter the shared catalogue. Sharing is a deliberate act, per item. The ten factor scores and editorial notes are the product and ship to everyone | Isaac, 2026-11-13 |
| P-5 | **One account system: the studio platform's sign-in** (repo `yitzhach/Art-Talk-Back`), with outside artists in a database separate from Isaac's own studio. The Supabase option is hidden from newcomers and retired later | It is the only back end built for many studios, with isolation tests. A second sign-in system would be a second thing to secure. Needs the platform's on-hold "second studio" work (its D-170), so Phase D opens with a checkpoint |
| P-6 | **Working name: Show Ledger.** The Worker name, the code names and the storage keys do not change. The artist's own name comes from their profile, never from a default | Renaming the Worker strands saved seasons (`CLAUDE.md`, Do NOT). A final name and a domain are Isaac's, at checkpoint 2 |
| P-7 | **The stack stays:** classic scripts, no build step, Cloudflare, the honesty rules. No rewrite | No finding in the audit is caused by the stack. Page weight was measured and is fine |
| P-8 | **Claude ships when everything is green.** See `CLAUDE.md` → Shipping. Isaac sees checkpoints, not pull requests | Isaac asked for a hands-off build |
| P-9 | **Unfinished surfaces are hidden from newcomers**, not shown disabled: Mock jury, the Pro cards, Network, "Share to network", the calendar's disabled connect buttons. The code and its tests stay | In a demo a disabled control reads as a broken one. The honesty rule is unchanged: nothing claims to work that does not |
| P-10 | **The full backup file includes contacts**, do-not-contact people included, and says so. The mailing CSV still drops them. Contacts are still never synced to any server | A backup that silently loses people is not a backup. This narrows the wording of the contacts rule in `CLAUDE.md`; update that line when A1 ships |

---

## Checkpoints — the only times Isaac is needed

A checkpoint is a short message (under 150 words, plain language) with a link
to try and one thing to do or decide. Work that does not depend on the answer
carries on.

| # | When | What Isaac does |
|---|---|---|
| 1 | ~~Full backup (A1) is live~~ **Done 2026-11-14** | Made one full backup of his real season and kept the file |
| 2 | End of Phase C | Runs the five-minute demo on his own phone. Decides the name and whether to buy a domain |
| 3 | Start of Phase D | Says go. Does the parts only he can: a new database, secrets, a new Worker's first deploy |
| 4 | Start of Phase F | Chooses the payment provider and the price |

## Still Isaac's — never done without him

Secrets. Spending money. Deleting data, a database or a Worker. A new
Worker's first deploy. A domain. Any real email to real people. Anything
legal: the privacy and terms pages are drafted by Claude and read by him, and
a lawyer's hour is worth having before a public launch or a first charge.

Three things he can do at any time, none of which block the build:

1. **Until checkpoint 1:** use the export buttons on the Ledger, Money,
   Collectors and Calendar pages and keep the files. Today most of his season
   exists in one browser (F1).
2. **Ask permission.** Two short emails, drafts at the end of this file: to
   Creative West (ZAPP's owner) and to EntryThingy.
3. **Turn on Cloudflare Web Analytics** for the site (free, no cookies), so
   there is evidence of use by the time of the demo.

---

## Phase A — Safe for anyone, no account needed

**Why first:** today a new visitor sees Isaac's season under Isaac's name,
and anyone without an account can lose a year of records by clearing a
browser (F1, F1b, F2, F3). Nothing else matters until that is fixed.

Build in this order.

- **A1. Full backup and restore.** One file holding every collection and
  every setting the artist made (shows, events, applications, rankings,
  expenses, sales, contacts, debriefs, reviews, catalogue hearts and ratings,
  the fit profile, layout). Restore treats the file as untrusted input: an
  unknown or newer-versioned file is refused whole with a reason; a good one
  replaces the device's data with Undo. Old shows-only exports still import.
  The page says when the last backup was made and nudges when it is old.
  → **Checkpoint 1.**
- **A2. An honest first run.** No seeded season. A new browser opens to an
  empty ledger with three ways to start: browse the catalogue, add a show,
  or load a clearly labelled sample season (fictional shows, the same loud
  TEST DATA treatment as the practice show). A device still holding the
  untouched seed is cleared to empty; a device with real data is not touched.
- **A3. No Isaac in the defaults.** Artist name and website come from a
  profile the artist fills in, and are used in the titles, header, share
  card, embed and manifest. Empty profile → no name shown, never a
  placeholder person.
- **A4. Account & sync tells the truth to a newcomer.** "Your season is saved
  in this browser. Back it up." The Supabase form moves behind "Advanced" and
  only appears when a Supabase project is already configured on the device.
- **A5. Keep the data alive.** Ask the browser for persistent storage; on an
  iPhone, say how to add the app to the home screen and why it matters; listen
  for changes from a second tab so a stale tab cannot overwrite a newer edit
  (F8).
- **A6. Housekeeping.** A real `README.md`. The version stamp stops
  promising a `commit` nobody writes (F10). Basic security headers on every
  response (no sniffing, no framing by other sites, a referrer policy) and a
  content security policy in report-only mode (F7) — check Cloudflare's
  current documentation for how static assets set headers. Also: both CI
  workflows were pinned to `ubuntu-24.04` on 2026-11-13 because the pinned
  Playwright cannot install on the newer image; carry that pin into
  `yitzhach/site-qa`, or "update site-qa" will undo it.

**Gate A.** A fresh browser shows no trace of Isaac. A test backs up a full
database, wipes it, restores it, and finds every collection identical. A
fixture shaped like a real schema-v11 season loads unchanged. Every suite and
`npm --prefix qa test` pass, and the preview is audited before landing.

Done so far:

- **A1, 2026-11-13.** `tracker/backup.js`, "Back up" / "Restore" on the
  ledger (the old Export / Import JSON buttons), `build/backup-tests.cjs`.
  Decisions taken while building it:
  - Signed in to a sync backend, a restore leaves the account's collections
    alone (shows; in the studio, sales too) and says so. Pushing an old
    season over a newer one on every device is not something a restore
    should do quietly.
  - A setting the backup does not carry is cleared on restore, so the device
    ends up as the backup had it, not as a mix.
  - Tombstones (deleted rows) travel in the file, so a restore does not
    resurrect a deleted show.
  - Not in the file: sign-in sessions, Supabase and network settings, the
    studio's state, and the geocode / route / weather caches.
- **A3, 2026-11-14.** No person in the defaults: titles, header, manifest,
  share card, caption and embed. The artist's name is the share panel's
  "Name on the card" (one setting, already in the backup); empty means no
  name shown. The embed now defaults to this app's own `embed.html`.
  `build/identity-tests.cjs`. The seeded season itself went with A2.
- **A4, 2026-11-14.** Account & sync opens on "Where your season is saved",
  in words, with Back up and Restore, and is reachable from the menu on every
  page. The Supabase form is under "Advanced" and opens by itself only on a
  device already using it.
- **A5, 2026-11-14.** After a save or a backup the app asks the browser to
  keep this site's data (never on page load: some browsers ask the person).
  On an iPhone or iPad in the browser, Account & sync says to add the app to
  the home screen and why. The ledger refreshes when another tab changes the
  season. Not done: the other pages do not yet listen for a second tab.
- **A6, partly, 2026-11-14.** `tracker/_headers` (no sniffing, no framing by
  other sites except `embed.html`, a referrer policy, and a content policy in
  report-only mode); `app-worker.js` attaches the same to "/". Cloudflare's
  docs say `_headers` is not applied to responses a Worker builds, which is
  why "/" is done by hand. The README was done with the plan. Still open: the
  version stamp's `commit` field.
- **A2, 2026-11-23.** A new device starts empty; the ledger offers "Browse
  the shows", "Add a show yourself" and "Load a sample season" (six invented
  shows in invented towns, each named "Sample: …", tagged NOT REAL, removed
  in one tap). A device still holding the untouched old seed is cleared to
  empty when read; one real write anywhere keeps everything.
  `build/first-run-tests.cjs`. Decisions taken while building it:
  - Sample shows never leave the device or pose as real: skipped by the
    studio's "Import my existing data", the Supabase push, and every public
    list (share card, caption, shows.json, embed).
  - Sample shows never become catalogue records, so they cannot be hearted
    and leave nothing in All shows once removed. Their drawer says there is
    no catalogue record, as for any hand-typed show.
  - The sample is not offered, and its note is hidden, while a sync backend
    holds the season: the account's season is the artist's, and sample rows
    in local storage would not be what the page lists.

---

## Phase B — Add a show from anywhere

**Why:** the catalogue cannot be the only way in, and the only importer is
written for one site's page layout (F4). The durable answer is that the
artist brings the show in, from whatever page they are looking at (P-3).

- **B1. Paste anything.** One paste box for the text of any show page or
  email. A general reader looks for the things every prospectus states —
  name, place, dates, deadline, jury fee, booth fee, notification date — and
  hands candidates with a confidence to the review table that already exists
  (`import.js`). The ZAPP reader stays as one recogniser among several.
  Nothing is fetched; nothing is saved before review; a value it cannot read
  is "not found", never a guess.
- **B2. Keep the source.** The page's link is stored on the show as its
  source and opens in a new tab. The app never fetches it.
- **B3. From a phone.** Register the app as a share target, so on Android
  "Share → Show Ledger" from a browser lands in the paste box. iPhone has no
  equivalent for web apps: the paste box is the path, and the page says so.
- **B4. Freshness.** Every catalogue fact shows the date it was captured. A
  show in the ledger carries "last checked", and near its deadline the app
  asks the artist to look at the show's own page rather than trusting an old
  date.
- **B5. Offer it back (design only in this phase).** After an artist adds a
  show the catalogue does not have, the app can say "share these facts with
  other artists?" — facts only, never stars or notes. Until accounts exist
  there is nowhere to send them, so this phase writes the design and the
  provenance grade (`member`, with a date), and builds nothing that pretends
  to send.

**Gate B.** Hand-written sample texts in at least five different page
layouts (written for the tests, not copied from any site) read to the right
fields or to "not found". A wrong number never appears without the artist
having seen it in review. The fee reader's audit rule applies: check the
output against the raw text, not by reading the code.

Done so far:

- **B1 and B2, 2026-11-23.** The Import window's first tab is now "Paste a
  page or email", and the empty ledger offers it too. `readAny()` in
  `tracker/import.js` decides what it was given: a copied table (column
  mapping, as before), a list of several shows (the ZAPP reader, unchanged),
  or one show's page, prospectus, listing, post or email (the new
  `readOne()`). An optional "Link to that page" is kept as the show's link;
  the edit pane opens it in a new tab and nothing fetches it. Fixtures in
  seven layouts plus a table and a non-show, all invented:
  `build/fixtures/paste/`, `build/paste-tests.cjs`. Decisions taken:
  - A pasted show is `source: 'paste'`. (The Supabase table's columns are
    not in this repo; if it constrains `source`, that push fails loudly and
    the row stays local. The studio keeps `source` in free-form meta.)
  - Several booth prices: the 10x10 is taken, marked low, and the note names
    the others; add-ons, corners and electricity never count; with no 10x10
    among several, the booth fee is "not found" and the note lists them.
  - Several deadlines: the one labelled final wins; otherwise the earliest,
    marked low, with the others named. A late-entry deadline is never the
    deadline. Dates next to fees, payments, refunds, check-in or set-up are
    never read as a deadline or as show dates.
  - The notification date goes into the show's notes. The show has no field
    for it, and the application's `notifiedOn` means "when I was told", a
    different fact.
  - A list of shows never gets the page link: one results page is not each
    show's page. The review says so.
  - One show under review is a form, one field per line, with the reason
    for each flag written under it (a phone shows no tooltips, and Gate B
    says a picked number must be seen). Several shows keep the table.
- **B3, 2026-11-23.** The installed app is a share target
  (`manifest.webmanifest`, GET to `index.html` with `share_title`,
  `share_text`, `share_url`). A share opens the paste box filled in, takes
  the query off the address at once, and reads or saves nothing until the
  artist presses "Read the text". Android browsers usually send only the
  title and link, so the box says how to copy the page's text in. A shared
  link that is not http(s) is dropped. The paste tab tells iPhone users
  plainly that web apps cannot receive shares there. Tests in
  `build/paste-tests.cjs`.
- **B4, 2026-11-23.** Freshness. Decisions taken:
  - Every sourced fact in the drawer says "as of <date>": its own `checked`
    date, else the date of the export it came from (`catalogue-source.json`
    `importedAt`), else the date of the research pass (`show-research.json`
    `generatedAt`). A sourced fact with none says "date not recorded"; an
    estimate says nothing, because it was never captured. Never the build
    date: `catalogue.json`'s `importedAt` is stamped by the build.
    `stamp_captured()` in `build/build_fit_data.py`.
  - A ledger show has `checkedAt`: the artist's own word that the details
    match the show's page. Set by "I checked it today" (edit pane, and the
    deadlines panel), and by importing a pasted show page. Not set by a CSV,
    a results list or the catalogue: none of those is the show's own page.
  - Within 14 days of a deadline, a show not yet applied to whose details
    were never checked, or checked over 30 days ago, gets a line in Next
    deadlines: "Check the show's own page before you apply", with its link.
  - No schema bump: `makeShow` adds `checkedAt: ''` in memory, so a saved
    season is not rewritten by loading it (tested byte for byte). The studio
    carries it in `meta.checkedAt`. Supabase has no such column, so on that
    backend a newer remote copy can blank it; Supabase is being retired (P-5).
  - Tests: `build/freshness-tests.cjs`.
- **B5, 2026-11-23.** Designed, not built: `docs/offer-back-design.md`.
  Facts only, chosen per fact on a screen (money unticked by default);
  graded `member` with `captured`, `how` and `confirmations`, never
  `verified`; a quote goes only from a public page, never from an email;
  retractable. Ships in Phase E through its review queue.

**Gate B: met.** Seven hand-written layouts plus a table and a non-show
read to the right fields or to "not found" (`build/paste-tests.cjs`); every
value passes through review before it is saved, and a value picked from
several is marked low with the others named, in words on the page.

---

## Phase C — Demo-ready

**Why:** the pieces are strong and the first five minutes are not. Seen on
the live site at phone size: the catalogue's controls fill two screens before
the first show; the ledger's header wraps ten controls over five rows; the
count reads "237 shows" above "135 of 240"; Account & sync asks for a
database key.

- **C1. The first five minutes.** A new browser lands on a welcome that says
  what this is in two sentences, asks two questions (what you make, what it
  sells for), and drops the artist into their ranked list. A returning
  browser goes straight to the ledger.
- **C2. Phone first.** On the catalogue the filters collapse and the first
  show is on the first screen. On the ledger the header keeps the menu and
  "Add show"; the rest moves into the menu. One count, stated one way.
- **C3. Say where the catalogue is strong.** 100 of 237 shows are in
  Florida. The catalogue page states its coverage honestly, and "tell us
  about a show we are missing" is one tap from an empty search.
- **C4. For shows.** One page an organiser can be sent to: this is how your
  show appears, here is how to correct it. Until accounts exist the
  correction is an email the organiser sends from their own mail app, and the
  page says that is what it is. A corrected fact carries the grade
  `organiser` and a date.
- **C5. A demo that is not Isaac's season.** `?demo=1` loads the fictional
  sample season without touching saved data, and banners itself as a demo.
- **C6. Hide what is not finished (P-9).**
- **C7. The public basics.** A plain-language privacy page (what is stored,
  where, and that contacts never leave the device) and terms page, both
  marked draft until Isaac has read them. Page descriptions and link-preview
  tags. A demo script and a one-page "what this is" in `docs/`.

**Gate C.** From a clean browser on a phone, in under five minutes: land →
answer two questions → see ranked shows → open one → heart it → add it to the
ledger → add an outside show by paste → see a calendar clash → log a sale →
see whether the show paid. Site QA clean at phone, desktop and dark.
→ **Checkpoint 2.**

Done so far:

- C1, C5, C6, C7 built 2026-12-21 on branch `claude/youthful-planck-kshcg3`
  (see "Pick up here"); move this line to "shipped" with the merge date.
- C2 built 2026-12-23 on branch `claude/epic-ptolemy-j095tp` (see "Pick up
  here"); move this line to "shipped" with the merge date.
- C2, part: the catalogue states one count, one way. The header's separate
  "237 shows" is gone (it also cost header room on a phone); the line above
  the list reads "Showing 135 of 240 shows (237 in the catalogue, 3 added by
  you)", the split only when you have added shows. 2026-11-23.

---

## Phase D — Accounts, backup and sync

Opens with **checkpoint 3**: it resumes platform work Isaac put on hold, and
needs things only he can do.

- Sign-up by emailed code on the studio platform, for anyone. Outside
  artists' data in its own database, separate from Isaac's studio.
- First account feature: **the full backup, kept for you.** One versioned
  snapshot per account, saved after changes, restorable on a new device.
  Contacts are left out of it (they never go to a server); the page says so
  and points at the backup file.
- Shows and sales keep the per-record sync they already have. More
  collections move to per-record sync only when two-device editing of them is
  a real need.
- Delete my account, and everything in it, from the app.
- Before any artist's content is shown to another: the content security
  policy is enforced, which means the inline scripts on those pages move into
  files (F7).
- The page reader: paste text or a screenshot and the assistant proposes
  fields. Same review table, graded `search` at best, never `verified`.

**Gate D.** The platform's isolation tests cover a second studio. A new
artist signs up on a phone, enters a season, and finds it on a laptop.
Deleting the account leaves nothing behind.

## Phase E — Sharing and the common catalogue

- Share a show, a note or a ranking with one other artist, by invitation;
  private until then (P-4).
- Artists' corrections and new shows flow into the catalogue through a
  review queue, each fact dated and graded `member`; a second artist
  confirming it upgrades it.
- Organisers can claim and maintain their own listing.
- The member intel network (`worker/`, `docs/handoff.md`) is folded into the
  platform rather than deployed as a third back end.
- **Launch gate for the catalogue:** every record's facts trace to the
  show's own site, an organiser, a member, or written permission. Records
  that still rest only on the original ZAPP capture are counted on a
  dashboard and worked down before a public launch.

## Phase F — Paid tier

Opens with **checkpoint 4**. Billing and entitlements; `plan.js` cards turn
into real offers only when they can be bought. Before the first charge, the
free outside services are replaced or licensed: road miles, address lookup,
weather (F6).

---

## Rules for every phase

- Everything in `CLAUDE.md` still holds. The honesty rules are the product.
- One phase item per pull request where practical; small beats clever.
- Nothing ships that changes how saved data is stored until checkpoint 1 is
  done. After that, a schema change needs a migration test against old data.
- New pages need the theme snippet, the nav entry, and the service worker
  list (the suites enforce the last two).
- When a phase finishes: tick the status table, write "Done so far", update
  `docs/START-HERE.md`, and send the checkpoint message if there is one.

---

## Appendix — two emails for Isaac to send

**To Creative West (ZAPP and CaFÉ):**

> I'm a working artist who applies through ZAPP. I've built a free planning
> tool for artists — a season ledger that helps us decide which shows to
> apply to and track deadlines — and every listing in it links back to the
> show's ZAPP page to apply. I'd like to do this properly. Your terms mention
> "Specific Terms" for uses beyond personal use: could we talk about what
> would let the tool show basic event facts (name, dates, deadline, fees)
> with a link to ZAPP? I'm glad to show it to you.

**To EntryThingy:**

> I'm a working artist building a free season-planning tool for artists.
> I'd like to list calls hosted on EntryThingy — name, dates, deadline and
> fee only — with a link straight to your entry page. Is there a way you'd
> prefer I do that, or a feed I should use?
