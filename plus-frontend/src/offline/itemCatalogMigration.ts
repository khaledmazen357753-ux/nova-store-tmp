/**
 * ترحيل كتالوج المشتريات المحفوظ في IndexedDB إلى الأكواد الموحدة.
 *
 * قبل التوحيد كانت الأصناف تحمل الأكواد ITM-201…206. يحوّلها هذا الترحيل
 * إلى ITM-107…112 ويحدّث كل المراجع ذات المفتاح الأجنبي داخل المعاملة نفسها؛
 * تبقى الفواتير والحركات والأرصدة كما هي، لكن كود الصنف واسمه يصبحان نفسهما
 * في النظام الكامل والمشتريات وبوابة المدير.
 *
 * الأكواد ITM-101…106 الخاصة بـ ERP تُضاف في قاعدة المشتريات برصيد صفري،
 * لأن مخزون الموقعين وجلساتهما يظلّان معزولين. لا تُستبدل قاعدة ولا يُحذف
 * أي مستند أو حركة. أي خطأ يلغي المعاملة كلها ولا يحفظ نصف ترحيل.
 */

import type { OfflineDb } from './db';

export interface CatalogItem {
  code: string;
  name: string;
  group: string;
  type: string;
  uom: string;
  cost: number;
  price: number;
  annual: number;
  safety: number;
  lead: number;
  eoq: number;
  erpOpeningQty: number;
  procurementOpeningQty: number;
}

export type LegacyItemCodeMap = Record<string, string>;

export interface CatalogMigrationSource {
  ITEMS: CatalogItem[];
  ITEM_GROUPS: [string, string, string][];
  LEGACY_ITEM_CODE_MAP: LegacyItemCodeMap;
}

export interface CatalogMigrationResult {
  /** هل أُجري تغيير فعلي في القاعدة؟ */
  migrated: boolean;
  /** عدد الأكواد القديمة التي نُقلت إلى الكود الموحد */
  remapped: number;
  /** عدد أصناف الكتالوج المشترك التي أُضيفت للقاعدة */
  added: number;
  /** عدد مجموعات الكتالوج التي أُضيفت للقاعدة */
  groupsAdded: number;
}

const EMPTY: CatalogMigrationResult = { migrated: false, remapped: 0, added: 0, groupsAdded: 0 };

/** كل جدول يشير إلى items.item_code في plus-backend/sql/schema.sql */
const ITEM_REFERENCE_TABLES = [
  'sales_invoice_items',
  'sales_return_items',
  'purchase_order_items',
  'purchase_invoice_items',
  'purchase_return_items',
  'stock_addition_items',
  'stock_issue_items',
  'item_movements',
] as const;

function reorderPoint(item: CatalogItem): number {
  // نفس computeReorderPoint في accountingEngine.js بالحرف.
  return Math.ceil((Number(item.annual || 0) / 365) * Number(item.lead || 0) + Number(item.safety || 0));
}

function catalogRow(
  db: OfflineDb,
  item: CatalogItem,
  currentBalance: number
) {
  db.prepare(`
    INSERT INTO items (
      item_code, item_name, group_code, item_type, unit_of_measure,
      cost_price, unit_price, annual_demand, safety_stock, lead_time_days,
      eoq, reorder_point, current_balance
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    item.code,
    item.name,
    item.group,
    item.type,
    item.uom,
    item.cost,
    item.price,
    item.annual,
    item.safety,
    item.lead,
    item.eoq,
    reorderPoint(item),
    currentBalance
  );
}

/**
 * True عند وجود أي صنف قديم 201–206 أو أي نقص عن قائمة master الحالية.
 * يعمل على قواعد جديدة وقديمة، ولا يلمس قاعدة النظام الكامل (لا تستدعيه
 * إلا من bootstrap المشتريات).
 */
export function needsCatalogMigration(db: OfflineDb, catalog: CatalogMigrationSource): boolean {
  try {
    const oldCodes = Object.keys(catalog.LEGACY_ITEM_CODE_MAP);
    if (oldCodes.length) {
      const placeholders = oldCodes.map(() => '?').join(',');
      const oldCount = db
        .prepare(`SELECT COUNT(*) AS c FROM items WHERE item_code IN (${placeholders})`)
        .get(...oldCodes);
      if (Number(oldCount?.c || 0) > 0) return true;
    }

    const expected = catalog.ITEMS.map((item) => item.code);
    if (!expected.length) return false;
    const placeholders = expected.map(() => '?').join(',');
    const present = db
      .prepare(`SELECT COUNT(*) AS c FROM items WHERE item_code IN (${placeholders})`)
      .get(...expected);
    if (Number(present?.c || 0) !== expected.length) return true;

    const groupCodes = catalog.ITEM_GROUPS.map(([code]) => code);
    if (!groupCodes.length) return false;
    const groupPlaceholders = groupCodes.map(() => '?').join(',');
    const groups = db
      .prepare(`SELECT COUNT(*) AS c FROM item_groups WHERE group_code IN (${groupPlaceholders})`)
      .get(...groupCodes);
    return Number(groups?.c || 0) !== groupCodes.length;
  } catch {
    // جدول items غير موجود = قاعدة لم تُبنَ بعد، والزراعة ستتكفّل.
    return false;
  }
}

/**
 * ينفّذ إعادة التسمية وإضافة العناصر الناقصة في معاملة SQLite واحدة.
 * آمن للاستدعاء بعد نجاحه: لا تبقى أكواد قديمة ولا صفوف ناقصة.
 */
export function migrateItemCatalog(
  db: OfflineDb,
  catalog: CatalogMigrationSource
): CatalogMigrationResult {
  if (!needsCatalogMigration(db, catalog)) return { ...EMPTY };

  const legacyCodes = Object.keys(catalog.LEGACY_ITEM_CODE_MAP);
  const legacyRows = legacyCodes.length
    ? db
        .prepare(`SELECT * FROM items WHERE item_code IN (${legacyCodes.map(() => '?').join(',')})`)
        .all(...legacyCodes) as Record<string, any>[]
    : [];
  const legacyByCode = new Map(legacyRows.map((row) => [String(row.item_code), row]));

  // نكشف تصادم الأكواد قبل بدء أي تعديل؛ لا ندمج سجلين مختلفين بصمت.
  for (const [oldCode, newCode] of Object.entries(catalog.LEGACY_ITEM_CODE_MAP)) {
    if (!legacyByCode.has(oldCode)) continue;
    const target = db.prepare(`SELECT 1 AS present FROM items WHERE item_code = ?`).get(newCode);
    if (target) {
      throw new Error(
        `تعذّر توحيد الصنف ${oldCode}: الكود الموحد ${newCode} موجود مسبقاً. ` +
          'لم تُحفظ أي تغييرات؛ احتفظ بنسخة احتياطية وراجع تعارض الأكواد.'
      );
    }
  }

  let remapped = 0;
  let added = 0;
  let groupsAdded = 0;
  db.exec('BEGIN');
  try {
    // أضف المجموعات المشتركة أولاً لسلامة المفتاح الأجنبي.
    const insertGroup = db.prepare(`
      INSERT OR IGNORE INTO item_groups (group_code, group_name, description) VALUES (?, ?, ?)
    `);
    for (const group of catalog.ITEM_GROUPS) {
      if (Number(insertGroup.run(...group).changes || 0) > 0) groupsAdded += 1;
    }

    // ننشئ بطاقة الكود الجديد من المصدر المشترك، ونرحّل رصيد الصنف القديم
    // كما هو. بعدها ننقل إليه كل الحركات والمستندات قبل حذف البطاقة القديمة.
    for (const item of catalog.ITEMS) {
      const oldCode = Object.entries(catalog.LEGACY_ITEM_CODE_MAP)
        .find(([, newCode]) => newCode === item.code)?.[0];
      const oldRow = oldCode ? legacyByCode.get(oldCode) : undefined;
      const existing = db.prepare(`SELECT 1 AS present FROM items WHERE item_code = ?`).get(item.code);

      if (oldRow) {
        catalogRow(db, item, Number(oldRow.current_balance || 0));
        for (const table of ITEM_REFERENCE_TABLES) {
          db.prepare(`UPDATE ${table} SET item_code = ? WHERE item_code = ?`).run(item.code, oldCode);
        }
        // طلبات تعديل الأصناف المعلّقة تشير للمفتاح الأساسي نصياً لا بمفتاح
        // أجنبي؛ حدّثها كي يظل الاعتماد يطبّق على البطاقة نفسها. سجل الطلبات
        // المكتملة يبقى تاريخياً كما هو.
        db.prepare(`
          UPDATE change_requests
          SET entity_id = ?, entity_label = REPLACE(entity_label, ?, ?)
          WHERE entity_type = 'items' AND entity_id = ? AND status = 'pending'
        `).run(item.code, oldCode, item.code, oldCode);
        db.prepare(`DELETE FROM items WHERE item_code = ?`).run(oldCode);
        remapped += 1;
        added += 1;
      } else if (!existing) {
        // الأكواد 101–106 (وكذلك أي عنصر مستقبلي ناقص) تُضاف بلا رصيد
        // ولا حركة افتتاحية كي لا تتغيّر أرصدة/قيود قاعدة المشتريات القائمة.
        catalogRow(db, item, 0);
        added += 1;
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { migrated: remapped > 0 || added > 0 || groupsAdded > 0, remapped, added, groupsAdded };
}
