# CLAUDE.md

Art show tracker for working artists choosing which shows to apply to. Built
around one artist (Isaac) and now being opened to others. Wrong numbers cost
real money, so unknowns stay unknown.

**Read `docs/START-HERE.md` first.** `docs/product-plan.md` is the build plan
and says what is next; `docs/audit-2026-11.md` is why. `docs/build-phases.md`
is the older idea list, still cited by number.

## Critical rules
- `verified` = a page was actually opened. Search never earns it.
- A fact with no source is `null` and renders "not known" — never a number.
- An unscored factor drops out of the weighted average; never defaults to 5.
- Sales tax: state rate only, labelled. Never a combined figure.
- "Not mentioned" ≠ zero (`commissionPct` stays null).
- 10 is always good for the artist.
- Facts / editorial / member intel are three layers the UI never blurs.
- Calendar layers (ledger / catalogue / personal) are never blurred either, and
  the calendar never copies a show — it reads the ledger and the catalogue.
- A reminder with no delivery channel says so. Nothing claims to have been sent.
- The heart is one shortlist shared by the catalogue and the calendar, stored
  per catalogue record. No catalogue record, no heart.
- An application is a child record, one per show per season — never fields on
  the show. A partial fee total must say it is partial.
- A saved ranking is private by default and never carries shows, calendar,
  applications or fees. An imported one stays marked imported.
- Expenses: an uncosted row is null, never $0, and a total says how many rows
  it could see. No mileage rate ships with the app — the artist sets it.
- Gross sales are one field on the show, null = not recorded, never $0. A net
  over a partial expense total is provisional, and a show with no gross drops
  out of the season net instead of counting as zero.
- A sale is a child record, one row per sale per show, and it never rewrites
  the show's stated gross. Where both exist the page shows both and names which
  figure it is displaying. An unpriced sale is null, never $0. Sell-through
  quotes no rate, because nothing records how many pieces were brought.
- A CSV import is untrusted input: an unknown file is refused whole, refunds
  are skipped, and an imported row stays marked as imported.
- Never say anything is deductible. Categorising a row is bookkeeping.
- A Pro feature is always disabled and never shows a price, plan or sign-up.
  There is no billing in this project.
- Contacts are other people's details: device-only, never synced, and they
  leave only by hand. The mailing CSV never includes anyone marked "do not
  contact"; the full backup file holds everyone, and says so.
- A backup file is untrusted input: anything that is not a backup, is from a
  newer version, or is damaged is refused whole. A restore replaces, offers
  Undo, and never touches what a signed-in account owns (shows; studio sales).
- Mock jury: a juror's score is never shown as a show's acceptance odds and
  never enters the fit model. Nothing is owed until a juror claims a request.
  No uploads and no transport exist, and the page says so before you start.

## How to report back
Write the summary at the end of a task **80% shorter** than feels natural, and
in **plain language** — assume a beginner engineer. Aim for under ~150 words.

- Lead with what now works, in one sentence.
- Say what broke or was skipped. Never hide it to stay short.
- Cut: restating the ask, design rationale, anything the code comments say,
  anything already said earlier in the session.
- Define a term the first time, or pick a simpler one.
- Detail belongs in the commit message and the docs, not the chat reply.

## Stack
- **`tracker/`** — vanilla classic scripts. No build, no modules, no framework.
  Each publishes one global (`AST`, `ASTCalendar`, `ASTCatalogue`, `ASTIntel`,
  `ASTMembers`, `ASTVersion`, `ASTSupabase`). Opens via `file://` by design.
- **`build/`** — Python 3, stdlib + `openpyxl`/`zipcodes`. Writes JSON to `tracker/`.
- **`worker/`** — Cloudflare Worker, D1 + KV + R2, wrangler 4. Complete, undeployed.
- **`qa/`** — browser tests from `yitzhach/site-qa` (skill `/site-qa`): an audit of
  every page at desktop and phone size and in dark mode, plus `qa/tests/site/`.
  Only `qa/site.config.ts`, `qa/audit-baseline.json` and `qa/tests/site/` are
  this repo's; the rest is shared — change it in site-qa, then "update site-qa".
- **Studio platform** — shows and sales sync through Isaac's studio API
  (`/v1/*`, repo `yitzhach/Art-Talk-Back`) when the device is signed in there.
  `app-worker.js` serves `tracker/` and forwards `/v1/*` to the `studio-api`
  Worker (service binding), so app and API share one origin.
- **Root `App.tsx`, `components/`, `vite.config.ts`** — a *separate* React + Vite
  portfolio site, unrelated to the tracker.

## Architecture
`build/*.py` turns pristine sources (`catalogue-source.json`, the xlsx, overrides)
into `tracker/fit-data.json`, `catalogue.json`, `version.json`. The browser reads
those flat files — no server in the read path. State is `localStorage` under
`artShowTracker.*`, versioned by `SCHEMA_VERSION`; migrations and the only store
adapter both live in `core.js`. Optional sync: the studio (shows + sales only, through
`studio-store.js` behind `AST.Store`; offline-first, conflicts become review
cards), else Supabase (last-write-wins on `updatedAt`), plus the Worker (member
intel). Signed in to the studio, Supabase is off for the ledger. Solo mode works
fully without any of them, and from `file://` the studio is off entirely.

## Key files
- `core.js` — model (`makeShow`), store adapter, migrations, theme.
- `fit.js` — the scoring model.
- `pipeline.js` — the application pipeline's arithmetic (spend, expected value).
  DOM-free like `calendar.js`, so a phone app can reuse it.
- `import.js` / `import-ui.js` — the Import window: paste any show page, email
  or results list (`readAny`), or a CSV. DOM-free reader; nothing is saved
  before review. Its contract is `build/fixtures/paste/` — check a change
  against those raw texts, never by reading the code.
- `reader.js` (`ASTReader`) — turns a link, picture or PDF into text for the
  Import window. Pictures and PDFs are read on the device (`tracker/vendor/`);
  a link goes to this app's own `POST /page`.
- `app-worker.js` — serves `tracker/`, forwards `/v1/*` and `/assistant/*`, and
  answers `POST /page`: opens one public page, stores nothing. `page-reader.js`
  is generated in Art-Talk-Back (`pnpm --filter @studio/sdk bundle:page-reader`,
  its D-188); never edit it by hand. Application sites whose terms forbid
  automated access are never opened.
- `send.html` / `send-button.js` — "Add from anywhere": the iPhone Share-button
  Shortcut and the bookmark, which pass a page's text on the artist's own device.
- `ranker.js` — saved named rankings; compiles to a fit profile, never scores.
  Owns import validation, which is untrusted input.
- `expenses.js` / `expenses.html` — the expense log, landed cost, break-even,
  lodging finds. DOM-free maths, same as `pipeline.js`.
- `sales.js` — individual sales: the mix by price band and state, the stated
  gross vs. the rows, and the Square/Stripe CSV import. DOM-free.
- `contacts.js` / `contacts.html` — collectors, follow-ups, the debrief.
  Contacts are device-only: `Store` never hands them to a sync backend.
- `backup.js` — the full backup and restore: every collection plus hearts,
  fit profile, private reports and prefs, in one file. DOM-free; the buttons
  are on the ledger. Sessions, API settings and caches are never in the file.
- `route.js` — the season plan on the ledger. Straight-line miles are a floor;
  legs are judged only against the artist's own daily limit.
- `nav.js` — the one page menu, mounted into `.header-actions` on every page;
  also "Account & sync" (→ `index.html#account`) and, signed in, "Sync now".
  Add a page here and nowhere else. On a phone it also draws the tab bar, and
  moves any header button marked `data-menu` into the menu.
- `welcome.js` — the first-visit welcome (plan C1): two questions, then the
  catalogue. Only for a browser with no shows, no sign-in, no saved answers.
- Demo and labs (plan C5, C6) — the inline scripts at the top of each page's
  head. `?demo=1` swaps `localStorage` for the tab's own copy, seeded with the
  sample season (`core.js`), bannered by `nav.js`; studio sign-in is refused
  in it. `?labs=1` shows `.labs-only` things (unfinished). A new page copies
  both scripts.
- `privacy.html` / `terms.html` — drafts until Isaac approves; they describe
  what the app does, so change them when that changes (a new outside service,
  something new synced).
- `plan.js` — Pro previews. Renders disabled cards only; no billing exists.
- `jury.js` / `jury.html` — mock jury review. Mostly refusals: no storage, no
  transport, no billing, and it says so up front.
- `browse.html` / `index.html` — catalogue / ledger, same drawer.
- `calendar.html` / `calendar.js` — the calendar. All the date maths, lane
  packing, clash detection and the .ics live in the js, DOM-free, so a phone
  app can reuse them; the html only renders.
- `studio-store.js` / `studio-ui.js` — the studio backend for shows + sales,
  "Import my existing data", sign-in, review/refused cards. Every other
  collection stays in localStorage; contacts never leave the device.
- `studio-assistant.js` — `<studio-assistant>`, the assistant panel (Phase 3): streams
  replies from `/assistant/chat` (forwarded to the `studio-assistant` Worker), shows
  confirm cards that save only on Confirm, Undo, and buttons when a name matches
  several records. Only while signed in to the studio. A pop-up the artist drags,
  resizes and shrinks (its place kept per device), with a second button in
  `.header-actions`; keys typed in it never reach the page's own shortcuts. Each
  message sends `appMap` (the menu's pages and this page's controls) and
  `commands: ["open"]`: "take me to …" opens the page or outlines the control,
  never pressing it (D-075). It also sends `appData`: the catalogue's apply-by
  deadlines for the next 45 days, with hearts, so "what do I need to apply to this
  week?" has an answer; links in replies are tappable and each catalogue show a
  reply names gets an "Open" button to `browse.html#show=<id>` (D-077).
- `studio-sdk.js` — vendored, generated in Art-Talk-Back
  (`pnpm --filter @studio/sdk bundle:classic`). Never edit by hand.
- `sw.js`, `pwa.js`, `manifest.webmanifest` — installable app shell (offline).
- `build/build_fit_data.py` — the build; also date rules and cache-busting.
- `build/import_show_research.py` — booth fee parser. Fails closed on purpose.
- `build/research-overrides.json` — hand-audited facts, each with provenance.

## Commands
```bash
python3 build/build_fit_data.py             # after any data edit
python3 build/build_fit_data.py --selftest
python3 -m http.server 8765                 # leave up for the two below
node build/browser-tests.cjs
node build/ledger-view-tests.cjs
node build/calendar-tests.cjs
node build/pipeline-tests.cjs
node build/ranker-tests.cjs
node build/expense-tests.cjs
node build/jury-tests.cjs
node build/contacts-tests.cjs
node build/route-tests.cjs                  # pure node, no server
node build/assistant-tests.cjs              # the assistant panel, studio answers mocked
node build/backup-tests.cjs                 # full backup: round trip, refusals, undo
node build/identity-tests.cjs               # no default person; Account & sync for a newcomer
node build/first-run-tests.cjs              # empty first run, sample season, old data untouched
node build/paste-tests.cjs                  # the paste reader vs build/fixtures/paste, then the Import window
node build/freshness-tests.cjs              # capture dates on facts, last checked, the near-deadline prompt
node build/welcome-tests.cjs                # first visit: welcome, its two questions, who skips it
node build/labs-tests.cjs                   # unfinished things hidden unless ?labs=1
node build/demo-tests.cjs                   # ?demo=1: sample season, real data untouched, no sign-in
node build/public-tests.cjs                 # privacy/terms drafts, meta and link-preview tags
node build/phone-tests.cjs                  # iPhone size: tab bar, full-screen map, folds, no sideways scroll
node build/add-tests.cjs                    # Add a show: link, screenshot, PDF, clipboard, updates
node build/page-tests.mjs                   # POST /page; pure node, no server
node build/run-suites.cjs                   # all of the above + pwa + studio
npm ci --prefix qa && npm --prefix qa test  # page audit + qa specs → qa/results/audit.json
qa/browse open <url>                        # read and drive a page as text (Playwright CLI)
STUDIO_PLATFORM=../Art-Talk-Back node e2e/two-devices.cjs   # offline sync, 2 devices
cd worker && npm test
```
Deploy: push to `main`; Cloudflare (root `wrangler.toml`) deploys `art-show-tracker`.
Every other branch gets a preview at `https://<branch, / as ->-art-show-tracker.bobdylan2000.workers.dev/`
(its PR's Cloudflare comment names it); live is `https://art-show-tracker.bobdylan2000.workers.dev/`.
Its `studio-api` binding must exist first. Staging (`studio-show-tracker-staging`)
is deployed by Art-Talk-Back's "Deploy staging" workflow.

## Gotchas
- Page looks stale? Check `version.json`'s `commit` against `main` — almost always
  a cached script, never a broken feature.
- Audit the fee parser against the **raw xlsx text**, never by reading the code.
  Every bug in it was found that way.
- No web egress: weather tests assert the failure path plus a stubbed one.
- Worker suite saying `Something went wrong` = stale `wrangler dev` holding D1.
- Pages set `data-theme` inline in `<head>` before paint, or dark mode flashes
  white on navigation. New pages need that snippet.
- A `.modal` MUST wrap its head/body/foot in `<div class="modal-card">`. The
  outer `.modal` is `pointer-events:none` scaffolding; without the wrapper the
  dialog renders transparent and cannot be typed into at all. Three shipped
  that way and the suites missed it, because `el.click()` in a test ignores
  `pointer-events` — assert the computed style, not just that a click worked.
- `npm --prefix qa test` saying `Executable doesn't exist … headless_shell-1194`:
  the cloud session's Chromium is newer than the pinned Playwright. Make a
  folder holding `chromium_headless_shell-1194/chrome-linux/headless_shell` as
  a link to the installed headless shell under `/opt/pw-browsers`, and run with
  `PLAYWRIGHT_BROWSERS_PATH=<that folder>`. CI installs the pinned one itself.
- iPhone Safari has no Fullscreen API for a page element. The full-screen map
  is a fixed sheet (`setSheet`), never `requestFullscreen`.
- Text inputs are 16px on phones. Under that, iOS zooms in on focus and never
  zooms back out.

## Do NOT
- Rename the Worker: saved seasons live on this origin's localStorage.
- Send contacts, or anything but shows and sales, to the studio.
- Assume React/TS — root `package.json` is the portfolio site.
- Add a build step, bundler, or `type="module"` to `tracker/`.
- Write to `build/catalogue-source.json` — pristine export, read-only.
- Split the fee parser on whitespace runs: gains 1 show, corrupts 6
  (`zapp-14601` $375→$75). Tried, reverted.
- Put counts or stats in this file. They rot, and it loads every session.

<!-- site-qa:begin (yitzhach/site-qa writes this block; update refreshes it) -->
## Shipping

Isaac wants this hands-off (2026-11-13). Claude may open a pull request,
merge it to `main` once every check passes, and let the deploy run, without
asking. This replaces "wait for the owner" in steps 3 and 7 of the Site QA
workflow below; the rest of that workflow still holds (side branch, local
audit, preview audit, live audit after landing).

- Stop for Isaac only at a checkpoint in `docs/product-plan.md`, or for
  something on its "Still Isaac's" list: secrets, spending, deleting data or
  a Worker, a new Worker's first deploy, a domain, real email to real people.
- His real season is in his browser on the live site. Checkpoint 1 (his full
  backup) is done, so changes to how saved data is stored may ship, each with
  a migration test against old data.
- Undo: Cloudflare → Workers & Pages → `art-show-tracker` → Deployments →
  Rollback, then revert the pull request.
- A change that spans this repo and Art-Talk-Back uses a branch of the same
  name in each, and ships the app before the platform (its `docs/SHIPPING.md`).

## Site QA workflow (the default for every change)

`qa/` is site-qa (yitzhach/site-qa): a browser audit plus this project's
specs, at desktop size, phone size and in dark mode. Known issues sit in
`qa/audit-baseline.json` (and `views.known` in `qa/site.config.ts`); only
new ones fail.

1. Work on a side branch, never straight on the branch that deploys.
2. Test a local build: `npm --prefix qa test` builds, serves and audits it.
3. Report findings in plain words first; change no app code until the owner
   approves which fixes.
4. Fix in small batches; after each, the project's own tests and
   `npm --prefix qa test` must both pass.
5. Anything near saved data: also check against existing data, with a
   second tab open.
6. If the host builds a preview of the branch (Cloudflare, Netlify, Vercel),
   audit it before asking to land:
   `SITE_QA_URL=<preview URL> npm --prefix qa test`.
7. Land on the deploying branch only on the owner's word; then audit the
   live site: `npm --prefix qa run test:live` (`liveURL` in site.config.ts).
   A cloud session needs that host under Allowed domains in the
   environment's network settings; until then say the live check is blocked.

Tedious sweeps may go to a Haiku subagent to save usage: reading long test
output or `audit.json`, sorting findings, listing what a page offers, checking
many pages or links for one thing. It reports back in a few lines. Decisions,
code changes, fixes and anything the owner approves stay in the main session.

- `npm ci --prefix qa && npm --prefix qa test` — browser tests → `qa/results/audit.json`
- `qa/browse open <url>` — read and drive a page as text
- `npm --prefix qa run audit:baseline` — re-record known issues (should only shrink)
<!-- site-qa:end -->
