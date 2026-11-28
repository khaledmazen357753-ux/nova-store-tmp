/**
 * Verify an empty ERP seed, an already-deployed ERP database, and repeat
 * startup. Uses a temporary SQLite file and never touches real user data.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plus-item-catalog-'));
process.env.PLUS_DB_PATH = path.join(tempDir, 'erp.sqlite');

const catalog = require('../src/itemCatalog');
const { openDatabase } = require('../src/db');
let db;

try {
  db = openDatabase();
  assert.equal(db.prepare(`SELECT COUNT(*) AS c FROM items`).get().c, catalog.ITEMS.length);
  assert.equal(db.prepare(`SELECT COUNT(*) AS c FROM item_groups`).get().c, catalog.ITEM_GROUPS.length);
  assert.equal(db.prepare(`SELECT opening_debit FROM accounts WHERE account_code = '1104'`).get().opening_debit, 600000);

  // Simulate the currently deployed production catalog (ITM-101…106 only).
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec(`DELETE FROM items WHERE item_code BETWEEN 'ITM-107' AND 'ITM-112'`);
  db.exec(`DELETE FROM item_groups WHERE group_code IN ('GRP-OFF', 'GRP-FUR', 'GRP-PKG')`);
  db.exec('PRAGMA foreign_keys = ON');
  db.close();
  db = openDatabase();

  const rows = db.prepare(`SELECT item_code, item_name, current_balance FROM items ORDER BY item_code`).all();
  assert.equal(rows.length, 12);
  for (const item of catalog.ITEMS) {
    const row = rows.find((entry) => entry.item_code === item.code);
    assert.ok(row, `Missing shared item ${item.code}`);
    assert.equal(row.item_name, item.name, `Name mismatch for ${item.code}`);
    if (item.code >= 'ITM-107') assert.equal(row.current_balance, 0, `Existing balances changed for ${item.code}`);
  }
  assert.equal(db.prepare(`SELECT opening_debit FROM accounts WHERE account_code = '1104'`).get().opening_debit, 600000);
  db.close();

  // The migration is safe on every subsequent cold start.
  db = openDatabase();
  assert.equal(db.prepare(`SELECT COUNT(*) AS c FROM items`).get().c, 12);
  db.close();
  console.log('✅ ERP item catalog: seed, existing-database migration, and idempotency passed');
} finally {
  try { db?.close(); } catch { /* already closed */ }
  fs.rmSync(tempDir, { recursive: true, force: true });
}
