/* Winter and Summer ledgers: pure node, no server, no browser.
   Run: node build/ledger-split-tests.cjs */
'use strict';
const fs = require('fs'), path = require('path');
const store = {};
global.window = {};
global.document = {};
global.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; }
};
eval(fs.readFileSync(path.join(__dirname, '..', 'tracker', 'core.js'), 'utf8'));
const A = window.AST;
let failed = 0;
function check(name, ok) { console.log((ok ? '  PASS  ' : '  FAIL  ') + name); if (!ok) failed++; }
const names = rows => rows.map(s => s.name).sort().join(',');

(async () => {
  check('a device starts on Winter', A.Ledger.current() === '' && A.Ledger.label() === 'Winter');
  check('an older show with no ledger is Winter', A.makeShow({ name: 'x' }).ledger === '');
  check('only summer is a second ledger', A.makeShow({ ledger: 'bogus' }).ledger === '');

  await A.Store.upsert(A.makeShow({ name: 'Naples' }));
  A.Ledger.set('summer');
  await A.Store.upsert(A.makeShow({ name: 'Aspen' }));
  check('Summer shows only summer shows', names(await A.Store.list()) === 'Aspen');
  const aspen = (await A.Store.list())[0];
  check('a new show lands in the ledger on screen', aspen.ledger === 'summer');

  await A.Store.replaceAll([{ name: 'Vail' }]);
  check('replacing Summer replaces only Summer', names(await A.Store.list()) === 'Vail');

  A.Ledger.set('');
  const winter = await A.Store.list();
  check('Winter is untouched by a Summer replace', names(winter) === 'Naples');
  await A.Store.upsert(Object.assign({}, winter[0], { notes: 'edited' }));
  check('editing a Winter show keeps it in Winter', (await A.Store.list())[0].ledger === '');

  A.Ledger.set('summer');
  const naples = (await A.Store.listAllLedgers()).find(s => s.name === 'Naples');
  await A.Store.upsert(Object.assign({}, naples, { notes: 'edited from summer' }));
  check('editing a Winter show while on Summer keeps it in Winter',
    (await A.Store.listAllLedgers()).find(s => s.name === 'Naples').ledger === '');
  check('a backup read sees every ledger', names(await A.Store.listAllLedgers()) === 'Naples,Vail');

  await A.Store.replaceAll([{ name: 'Old', ledger: '' }, { name: 'New', ledger: 'summer' }]);
  A.Ledger.set('');
  check('rows that name their ledger keep it', names(await A.Store.list()) === 'Naples,Old');

  console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
