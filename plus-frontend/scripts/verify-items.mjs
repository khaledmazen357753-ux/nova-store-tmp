/**
 * Verify the shared item master, both opening-stock seeds, and the legacy
 * procurement IndexedDB migration without touching a developer's database.
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const OUT = path.join(ROOT, 'node_modules', '.verify-items');
const BACKEND = path.join(ROOT, '..', 'plus-backend');
const require = createRequire(import.meta.url);
const sourceCatalog = require(path.join(BACKEND, 'src', 'itemCatalog.js'));

let passed = 0;
let failed = 0;
function check(label, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  ✅ ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function values(db, sql, ...params) {
  return db.prepare(sql).all(...params);
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const entry = [
    'src/offline/bridge.ts',
    'src/offline/db.ts',
    'src/offline/engine.ts',
    'src/offline/sha256.ts',
    'src/offline/tabLock.ts',
    'src/offline/sqliteFile.ts',
    'src/lib/api.ts',
    'src/generated/engineBundle.ts',
    'src/offline/itemCatalogMigration.ts',
  ].join(' ');
  execSync(
    `npx esbuild ${entry} --format=cjs --platform=node --outbase=src --outdir=${JSON.stringify(OUT)} --loader:.ts=ts --log-level=error`,
    { cwd: ROOT }
  );

  await import('fake-indexeddb/auto');
  const store = {};
  globalThis.localStorage = {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => { store[key] = String(value); },
    removeItem: (key) => { delete store[key]; },
  };
  globalThis.__PLUS_WASM_BYTES__ = new Uint8Array(
    readFileSync(path.join(ROOT, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'))
  );
  globalThis.performance = globalThis.performance || { now: () => Date.now() };

  const load = (rel) => import(pathToFileURL(path.join(OUT, rel)).href);
  const generated = await load('generated/engineBundle.js');
  const dbModule = await load('offline/db.js');
  const engine = await load('offline/engine.js');
  const api = await load('lib/api.js');
  const migration = await load('offline/itemCatalogMigration.js');
  const catalog = generated.ITEM_CATALOG;

  console.log('\n1) Single source of truth');
  check('generated catalog exactly matches backend source',
    JSON.stringify(catalog) === JSON.stringify(sourceCatalog),
    `${catalog.ITEMS.length} item records`);
  check('all 12 codes are unique and contiguous',
    catalog.ITEMS.length === 12 && new Set(catalog.ITEMS.map((it) => it.code)).size === 12 &&
      catalog.ITEMS.map((it) => it.code).join(',') ===
        Array.from({ length: 12 }, (_, i) => `ITM-${101 + i}`).join(','));
  check('every item has a name and known group',
    catalog.ITEMS.every((it) => it.name && catalog.ITEM_GROUPS.some((g) => g[0] === it.group)));
  check('all six legacy procurement codes map to unique shared codes',
    Object.keys(catalog.LEGACY_ITEM_CODE_MAP).length === 6 &&
      new Set(Object.values(catalog.LEGACY_ITEM_CODE_MAP)).size === 6 &&
      Object.values(catalog.LEGACY_ITEM_CODE_MAP).every((code) => catalog.ITEM_CODES.includes(code)));
  const erpValue = catalog.ITEMS.reduce((sum, it) => sum + it.cost * it.erpOpeningQty, 0);
  const procurementValue = catalog.ITEMS.reduce((sum, it) => sum + it.cost * it.procurementOpeningQty, 0);
  check('ERP opening stock matches its 1104 control account', erpValue === 600000, `${erpValue.toLocaleString()} EGP`);
  check('procurement opening stock matches its 1104 control account', procurementValue === 420000, `${procurementValue.toLocaleString()} EGP`);

  console.log('\n2) ERP seed uses the shared master');
  const erpState = await engine.initOfflineEngine({ namespace: 'items-verify-erp', label: 'catalog verify' });
  const erpRows = values(erpState.db, `SELECT item_code, item_name FROM items ORDER BY item_code`);
  const expectedRows = catalog.ITEMS.map((it) => ({ item_code: it.code, item_name: it.name }));
  check('ERP has all shared item codes and names', JSON.stringify(erpRows) === JSON.stringify(expectedRows), `${erpRows.length} rows`);
  const erpOpening = erpState.db.prepare(`
    SELECT COALESCE(SUM(m.qty_in * m.unit_price), 0) AS value
    FROM item_movements m
    WHERE m.movement_type = 'رصيد افتتاحي' AND m.doc_no = 'OPEN-2026'
  `).get();
  const erpAccount = erpState.db.prepare(`SELECT opening_debit FROM accounts WHERE account_code = '1104'`).get();
  check('ERP opening movements reconcile to account 1104',
    Number(erpOpening.value) === Number(erpAccount.opening_debit) && Number(erpOpening.value) === 600000,
    `${Number(erpOpening.value).toLocaleString()} EGP`);
  check('ERP-only stock balances stay zero in procurement products',
    erpState.db.prepare(`SELECT COUNT(*) AS c FROM items WHERE item_code BETWEEN 'ITM-107' AND 'ITM-112' AND current_balance <> 0`).get().c === 0);

  // This is the exact authenticated endpoint the standalone Admin Portal reads.
  api.configureApi({ namespace: 'items-verify-erp' });
  api.setDataMode('offline');
  const adminLogin = await api.apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'admin', password: 'admin123', portal: 'ADMIN' }),
  });
  api.setStoredToken(adminLogin.token);
  const adminItems = await api.apiFetch('/api/master/items');
  check('admin portal items endpoint returns the shared ERP catalog',
    adminItems.items.length === 12 && adminItems.items.every((row) =>
      catalog.ITEMS.some((item) => item.code === row.item_code && item.name === row.item_name)),
    `${adminItems.items.length} rows`);

  console.log('\n3) Existing ERP browser database gets new catalog rows without balance changes');
  dbModule.setDbNamespace('items-verify-erp-legacy');
  const erpLegacy = (await dbModule.createOfflineDb(generated.SCHEMA_SQL)).db;
  erpLegacy.exec('PRAGMA foreign_keys = ON;');
  const insertErpGroup = erpLegacy.prepare(`INSERT INTO item_groups (group_code, group_name, description) VALUES (?, ?, ?)`);
  for (const group of catalog.ITEM_GROUPS.filter((row) => ['GRP-SRV', 'GRP-POS', 'GRP-NET'].includes(row[0]))) {
    insertErpGroup.run(...group);
  }
  const insertErpItem = erpLegacy.prepare(`
    INSERT INTO items (item_code, item_name, group_code, cost_price, unit_price, current_balance)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertErpMove = erpLegacy.prepare(`
    INSERT INTO item_movements (movement_date, item_code, movement_type, doc_no, qty_in, qty_out, unit_price, balance_after)
    VALUES ('2026-01-01', ?, 'رصيد افتتاحي', 'OPEN-2026', ?, 0, ?, ?)
  `);
  for (const item of catalog.ITEMS.filter((row) => row.erpOpeningQty > 0)) {
    insertErpItem.run(item.code, item.name, item.group, item.cost, item.price, item.erpOpeningQty);
    insertErpMove.run(item.code, item.erpOpeningQty, item.cost, item.erpOpeningQty);
  }
  const erpMigration = migration.migrateItemCatalog(erpLegacy, catalog);
  check('older ERP catalog adds six shared procurement products', erpMigration.added === 6 && erpMigration.remapped === 0,
    `${erpMigration.added} added`);
  check('ERP legacy balances are unchanged and new products start at zero',
    erpLegacy.prepare(`SELECT COUNT(*) AS c FROM items WHERE item_code BETWEEN 'ITM-107' AND 'ITM-112' AND current_balance <> 0`).get().c === 0 &&
      Number(erpLegacy.prepare(`SELECT COALESCE(SUM(current_balance * cost_price),0) AS v FROM items`).get().v) === 600000,
    'opening inventory remains 600,000 EGP');
  check('ERP legacy catalog migration is idempotent', !migration.migrateItemCatalog(erpLegacy, catalog).migrated);

  console.log('\n4) Existing procurement database migrates without losing references');
  dbModule.setDbNamespace('items-verify-legacy');
  const created = await dbModule.createOfflineDb(generated.SCHEMA_SQL);
  const legacyDb = created.db;
  legacyDb.exec('PRAGMA foreign_keys = ON;');
  const insertGroup = legacyDb.prepare(`INSERT INTO item_groups (group_code, group_name, description) VALUES (?, ?, ?)`);
  for (const code of ['GRP-OFF', 'GRP-FUR', 'GRP-PKG']) {
    const group = catalog.ITEM_GROUPS.find((row) => row[0] === code);
    insertGroup.run(...group);
  }
  const insertLegacy = legacyDb.prepare(`
    INSERT INTO items (item_code, item_name, group_code, cost_price, unit_price, current_balance)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertMovement = legacyDb.prepare(`
    INSERT INTO item_movements (movement_date, item_code, movement_type, doc_no, qty_in, qty_out, unit_price, balance_after, notes)
    VALUES ('2026-01-01', ?, 'رصيد افتتاحي', 'OPEN-2026', ?, 0, ?, ?, 'legacy migration test')
  `);
  for (const [oldCode, newCode] of Object.entries(catalog.LEGACY_ITEM_CODE_MAP)) {
    const item = catalog.ITEMS.find((row) => row.code === newCode);
    const qty = item.procurementOpeningQty;
    insertLegacy.run(oldCode, item.name, item.group, item.cost, item.price, qty);
    insertMovement.run(oldCode, qty, item.cost, qty);
  }
  legacyDb.prepare(`INSERT INTO suppliers (supplier_id, supplier_name) VALUES (?, ?)`).run('SUP-LEGACY', 'Legacy supplier');
  legacyDb.prepare(`INSERT INTO purchase_orders (po_no, po_date, supplier_id, status, total_amount) VALUES (?, ?, ?, ?, ?)`)
    .run('PO-LEGACY', '2026-01-02', 'SUP-LEGACY', 'قيد التنفيذ', 9000);
  legacyDb.prepare(`INSERT INTO purchase_order_items (line_no, po_no, item_code, quantity, unit_price, net_amount) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(1, 'PO-LEGACY', 'ITM-202', 1, 9000, 9000);
  legacyDb.prepare(`
    INSERT INTO change_requests (change_id, entity_type, entity_id, entity_label, payload_json, before_json, reason, requested_by)
    VALUES (?, 'items', ?, ?, ?, '{}', ?, ?)
  `).run('CR-LEGACY', 'ITM-201', 'ITM-201 — طابعة قديمة', '{"unit_price": 5900}', 'test migration', 'buyer');

  const result = migration.migrateItemCatalog(legacyDb, catalog);
  check('all six old item cards remapped', result.remapped === 6, `${result.remapped} remapped`);
  check('shared catalog is complete in legacy database',
    legacyDb.prepare(`SELECT COUNT(*) AS c FROM items`).get().c === 12 && result.added === 12,
    `${legacyDb.prepare(`SELECT COUNT(*) AS c FROM items`).get().c} rows`);
  check('no ITM-201…206 cards remain',
    legacyDb.prepare(`SELECT COUNT(*) AS c FROM items WHERE item_code IN ('ITM-201','ITM-202','ITM-203','ITM-204','ITM-205','ITM-206')`).get().c === 0);
  check('purchase-order line now references its shared item code',
    legacyDb.prepare(`SELECT item_code FROM purchase_order_items WHERE po_no = 'PO-LEGACY'`).get().item_code === 'ITM-108');
  check('pending item-change requests follow the remapped card',
    legacyDb.prepare(`SELECT entity_id FROM change_requests WHERE change_id = 'CR-LEGACY'`).get().entity_id === 'ITM-107');
  check('all old stock movements retain their quantities and point to the new codes',
    legacyDb.prepare(`SELECT COUNT(*) AS c FROM item_movements WHERE item_code BETWEEN 'ITM-107' AND 'ITM-112'`).get().c === 6 &&
      Number(legacyDb.prepare(`SELECT COALESCE(SUM(qty_in * unit_price),0) AS v FROM item_movements WHERE movement_type='رصيد افتتاحي'`).get().v) === 420000);
  check('foreign-key check passes after remapping', legacyDb.prepare(`PRAGMA foreign_key_check`).all().length === 0);
  check('migration is idempotent', !migration.migrateItemCatalog(legacyDb, catalog).migrated);

  console.log(`\n${passed} passed · ${failed} failed`);
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error('❌ Item catalog verification stopped:', err);
  process.exitCode = 1;
});
