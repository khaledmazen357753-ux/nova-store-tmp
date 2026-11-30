/**
 * تهيئة محرك موقع «المشتريات والمخازن والموردين».
 *
 * يبني على نفس `initOfflineEngine` المستخدم في النظام الكامل — نفس كود
 * الخادم، نفس المحرك المحاسبي، نفس قاعدة SQLite — لكن بمساحة عمل
 * معزولة: قاعدة IndexedDB خاصة، جلسة دخول خاصة، قفل كتابة خاص.
 *
 * ولماذا «خاصة» ضرورية: الموقعان على نفس الدومين، فبلا عزل يفتح موقع
 * المشتريات قاعدة النظام الكامل ويعدّل بياناتها. العزل هنا شرط سلامة
 * بيانات لا تحسيناً.
 *
 * ═══ لماذا على مرحلتين؟ ══════════════════════════════════════════════
 *
 * التهيئة تُنفَّذ قبل وجود أي مستخدم، فلا توكن ولا جلسة. والمستندات
 * (فواتير، أذون، سدادات) لا تُكتب بجمل SQL، بل تُنشأ عبر مسارات REST
 * التي تمرّ على auth — أي أنها تحتاج توكن.
 *
 *   المرحلة ١ (هنا، أثناء التهيئة): البيانات الرئيسية — بلا طلبات REST.
 *   المرحلة ٢ (بعد الدخول، من الواجهة): المستندات — بالتوكن الحقيقي.
 *
 * لو أُجبرت المرحلتان على مكان واحد لصار انتظاراً دائرياً: التهيئة تنتظر
 * الدخول، والدخول ينتظر التهيئة.
 */

import { initOfflineEngine, offlineState, canWrite, registerEngineConfig, type EngineConfig } from '../offline/engine';
import type { OfflineDb } from '../offline/db';
import { dispatch } from '../offline/bridge';
import { SERVER_BUNDLE } from '../generated/engineBundle';
import { seedProcurementMaster, createProcurementDocuments } from './data';
import {
  migrateItemCatalog,
  needsCatalogMigration,
  type CatalogMigrationResult,
  type CatalogMigrationSource,
} from '../offline/itemCatalogMigration';
import { ITEM_CATALOG } from '../generated/engineBundle';
import { getDataMode, todayIso } from '../lib/api';

export const PROCUREMENT_NAMESPACE = 'procurement';
export const PROCUREMENT_PREFIX = '/procurement';

/** هل اكتملت المرحلة الثانية لهذه الجلسة؟ (للتشخيص فقط) */
let documentsReady = false;

/**
 * نتيجة ترحيل كتالوج الأصناف في هذه القاعدة — `null` قبل التهيئة.
 * تُعرض للتشخيص، ويقرأها الفحص للتأكد أن الترحيل حدث فعلاً لا نظرياً.
 */
let catalogMigration: CatalogMigrationResult | null = null;
export function procurementCatalogMigration() {
  return catalogMigration;
}
export function procurementDocumentsReady() {
  return documentsReady;
}

function serverAuth(): Record<string, (...args: unknown[]) => unknown> {
  const moduleObj: { exports: Record<string, any> } = { exports: {} };
  const factory = new Function('module', 'exports', SERVER_BUNDLE);
  factory(moduleObj, moduleObj.exports);
  if (typeof moduleObj.exports.auth?.hashPassword !== 'function') {
    throw new Error('دالة تجزئة كلمات المرور غير موجودة في حزمة الخادم');
  }
  return moduleObj.exports.auth as Record<string, (...args: unknown[]) => unknown>;
}

/**
 * يبني دالة الزراعة التي تُنفَّذ من داخل `createOfflineDb` **بعد** تنفيذ
 * المخطط وقبل أي حفظ — أي على قاعدة جديدة تماماً.
 */
function makeSeedFunction() {
  // ⚠️ لا نستدعي serverAuth() هنا: بناء CONFIG يحدث وقت تحميل الوحدة،
  // قبل حقن بدائل التشفير والـ Express في المحرك. الاستدعاء المتأخر هو
  // الفرق بين «دوال التشفير لم تُحقن بعد» وبين نظام يعمل.
  return (db: OfflineDb) => {
    const hashPassword = serverAuth().hashPassword as (p: string) => string;
    // `createOfflineDb` تنتظر قيمة الإرجاع، فدالة async هنا مقبولة.
    // المشكلة الوحيدة: لا نملك `routers` بعد. لذلك لا تلمس هذه المرحلة
    // أي مسار — وهي أصلاً لا تحتاج: البيانات الرئيسية صفوف لا مستندات.
    const state = {
      db: db as unknown as OfflineDb & { persist(): Promise<void> },
      routers: [],
    };
    return seedProcurementMaster(state as never, { dispatch, hashPassword }).then(() => undefined);
  };
}

const CONFIG: EngineConfig = {
  namespace: PROCUREMENT_NAMESPACE,
  apiPrefix: PROCUREMENT_PREFIX,
  label: 'procurement',
  // لا نستخدم زراعة الخادم الكاملة: مبيعات ورواتب وعملاء لا تخص هذا الموقع.
  seed: makeSeedFunction(),
  // وحدة إدارة المستخدمين والنسخ الاحتياطي الكامل تُخفى: تعرض كل بيانات
  // الشركة، ولا يحتاجها مستخدم المشتريات.
  mount: { master: true, transactions: true, reports: true, admin: false, changeRequests: true },
};

// يُسجَّل فور تحميل الوحدة: أي طلب بيانات قبل التهيئة يستخدم إعدادات
// المشتريات لا إعدادات النظام الكامل.
registerEngineConfig(CONFIG);

/**
 * يهيّئ محرك موقع المشتريات (المرحلة ١). آمن للاستدعاء مراراً.
 *
 * بعد فتح القاعدة — وقبل أن تقرأ الواجهة أي صنف — نمرّر ترحيل الكتالوج:
 * القواعد المحفوظة قبل توحيد الأصناف تحمل ITM-201…206، وبلا هذا الترحيل
 * سيفتح المستخدم القاعدة القديمة ويعمل عليها بينما الكود كله يتحدث عن
 * كتالوج آخر. الترحيل مشروح بالتفصيل في `offline/itemCatalogMigration.ts`.
 */
export async function initProcurementEngine() {
  const state = await initOfflineEngine(CONFIG);
  if (!catalogMigration) {
    const catalogSource = ITEM_CATALOG as unknown as CatalogMigrationSource;
    // الترحيل تغيير بيانات محلي؛ لا نتجاوز قفل الكتابة في تبويب قارئ.
    // إذا كان تبويب الكاتب قديمَ قاعدةٍ، سيحفظ الترحيل؛ وإذا أُغلق سيُعاد
    // تحميل هذا التبويب عند انتقال القفل إليه قبل أن يصبح كاتباً.
    if (!canWrite() && needsCatalogMigration(state.db, catalogSource)) {
      console.info('[procurement] كتالوج قديم في قاعدة قارئة؛ ينتظر ترحيل تبويب الكاتب.');
      return state;
    }
    catalogMigration = migrateItemCatalog(state.db, catalogSource);
    if (catalogMigration.migrated) {
      await state.db.persist();
      console.info(
        `[procurement] كتالوج الأصناف وُحِّد: أُنشئت ${catalogMigration.added} بطاقة موحدة، ` +
          `أُعيد ترقيم ${catalogMigration.remapped} منها، وأُضيفت ${catalogMigration.groupsAdded} مجموعة.`
      );
    }
  }
  return state;
}

/**
 * المرحلة الثانية — تُستدعى بعد نجاح تسجيل الدخول.
 *
 * آمنة للتكرار: لا تضيف شيئاً لو كانت المستندات موجودة.
 */
export async function ensureProcurementDocuments(token: string) {
  const state = offlineState();
  if (!state || !canWrite()) return { created: 0, skipped: true };

  // التاريخ الفعلي لا يُستخدم في البيانات، لكن نتحقق أن المستندات لم
  // تُنشأ على قاعدة مستخدم حقيقي فيها مستنداته: عندها نتوقف فوراً.
  const result = await createProcurementDocuments(
    { db: state.db, routers: state.routers },
    { dispatch },
    token
  );
  documentsReady = !result.skipped;
  return result;
}

const DEMO_COMPANY_NAME = 'شركة النيل للتوريدات الهندسية';
const DEMO_STOCK_RESTORE_KEY = 'demo-stock-rop-eoq-v1';
const DEMO_STOCK_RESTORE_REFERENCE = 'DEMO-ROP-EOQ-RESTOCK-V1';

interface DemoStockRow {
  item_code: string;
  item_name: string;
  current_balance: number;
  cost_price: number;
  reorder_point: number;
  eoq: number;
}

export interface DemoStockTopUpLine {
  item_code: string;
  current_quantity: number;
  target_quantity: number;
  quantity: number;
  unit_cost: number;
  total_cost: number;
}

export interface DemoStockRestoreResult {
  skipped: boolean;
  applied: boolean;
  itemCount: number;
  totalValue: number;
  additionNo?: string;
}

/**
 * يخطط لإكمال بيانات العرض إلى نقطة إعادة الطلب + EOQ.
 * لا يخفض رصيداً حالياً أعلى من الهدف، ولا يكتب في القاعدة.
 */
export function planDemoStockTopUp(items: DemoStockRow[]): DemoStockTopUpLine[] {
  return items
    .map((item) => {
      const current = Number(item.current_balance || 0);
      const reorderPoint = Number(item.reorder_point || 0);
      const eoq = Number(item.eoq || 0);
      const unitCost = Number(item.cost_price || 0);
      const target = Math.ceil(Math.max(0, reorderPoint) + Math.max(0, eoq));
      const quantity = Math.max(0, target - current);
      const totalCost = Math.round(quantity * unitCost * 100) / 100;

      return {
        item_code: item.item_code,
        current_quantity: current,
        target_quantity: target,
        quantity,
        unit_cost: unitCost,
        total_cost: totalCost,
      };
    })
    .filter((line) => line.quantity > 0)
    .sort((a, b) => a.item_code.localeCompare(b.item_code));
}

let demoStockRestorePromise: Promise<DemoStockRestoreResult> | null = null;

/**
 * تهيئة مخزون العرض القديمة مرة واحدة، مع الاحتفاظ بسجل المخزون والقيد.
 * تعمل فقط على قاعدة الأوفلاين التجريبية الافتراضية وبعد امتلاك التبويب
 * قفل الكتابة. لا تلمس قواعد cloud أو قاعدة شركة غيّرت اسمها.
 */
export async function ensureProcurementDemoStock(token: string): Promise<DemoStockRestoreResult> {
  if (demoStockRestorePromise) return demoStockRestorePromise;

  demoStockRestorePromise = (async () => {
    const skipped: DemoStockRestoreResult = {
      skipped: true,
      applied: false,
      itemCount: 0,
      totalValue: 0,
    };
    const state = offlineState();
    if (!state || !token || !canWrite() || getDataMode() !== 'offline') return skipped;

    const company = state.db.prepare(`SELECT company_name FROM company_settings WHERE id = 1`).get();
    if (company?.company_name !== DEMO_COMPANY_NAME) return skipped;

    state.db.exec(`
      CREATE TABLE IF NOT EXISTS procurement_data_migrations (
        migration_key TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL,
        details_json TEXT NOT NULL DEFAULT '{}'
      )
    `);
    const alreadyApplied = state.db
      .prepare(`SELECT migration_key FROM procurement_data_migrations WHERE migration_key = ?`)
      .get(DEMO_STOCK_RESTORE_KEY);
    if (alreadyApplied) return skipped;

    // يستعيد حالة تعطل نادرة: قد يكون إذن الإضافة قد حُفظ قبل كتابة علامة
    // الترحيل. المرجع الثابت يمنع إنشاء إذن ثانٍ في إعادة المحاولة.
    const priorAddition = state.db
      .prepare(`SELECT addition_no FROM stock_additions WHERE reference_doc = ?`)
      .get(DEMO_STOCK_RESTORE_REFERENCE);
    if (priorAddition) {
      state.db
        .prepare(`INSERT OR IGNORE INTO procurement_data_migrations (migration_key, applied_at, details_json) VALUES (?, ?, ?)`)
        .run(
          DEMO_STOCK_RESTORE_KEY,
          todayIso(),
          JSON.stringify({ addition_no: priorAddition.addition_no, recovered: true })
        );
      await state.db.persist();
      return skipped;
    }

    const items = state.db
      .prepare(`SELECT item_code, item_name, current_balance, cost_price, reorder_point, eoq FROM items ORDER BY item_code`)
      .all() as unknown as DemoStockRow[];
    const plan = planDemoStockTopUp(items);
    let additionNo: string | undefined;
    let totalValue = 0;

    if (plan.length > 0) {
      const response = await dispatch(state.routers, 'POST', '/api/transactions/stock-additions', {
        headers: { authorization: `Bearer ${token}` },
        body: {
          addition_date: todayIso(),
          warehouse_name: 'المخزن الرئيسي — المنيا',
          reference_doc: DEMO_STOCK_RESTORE_REFERENCE,
          notes: 'إعادة تعبئة تجريبية إلى نقطة إعادة الطلب + EOQ؛ ليست جرداً فعلياً.',
          items: plan.map((line) => ({
            item_code: line.item_code,
            quantity: line.quantity,
            unit_cost: line.unit_cost,
          })),
        },
      });
      const body = response.body as { error?: string; addition_no?: string; total_cost?: number } | null;
      if (response.status >= 400) {
        throw new Error(body?.error || `تعذّر إنشاء إذن الإضافة (HTTP ${response.status})`);
      }
      additionNo = body?.addition_no;
      totalValue = Number(body?.total_cost ?? plan.reduce((sum, line) => sum + line.total_cost, 0));
    }

    const details = {
      target: 'reorder_point + eoq',
      item_count: plan.length,
      total_value: totalValue,
      addition_no: additionNo ?? null,
    };
    state.db
      .prepare(`INSERT OR IGNORE INTO procurement_data_migrations (migration_key, applied_at, details_json) VALUES (?, ?, ?)`)
      .run(DEMO_STOCK_RESTORE_KEY, todayIso(), JSON.stringify(details));
    await state.db.persist();

    return {
      skipped: false,
      applied: plan.length > 0,
      itemCount: plan.length,
      totalValue,
      additionNo,
    };
  })();

  try {
    return await demoStockRestorePromise;
  } finally {
    demoStockRestorePromise = null;
  }
}

/** تاريخ اليوم بصيغة ISO — يُستخدم في شاشة إصدار المستندات اليدوية */
export { todayIso };
