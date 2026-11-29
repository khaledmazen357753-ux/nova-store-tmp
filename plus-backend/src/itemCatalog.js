/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  كتالوج الأصناف الموحَّد — مصدر الحقيقة للمواقع الثلاثة
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * الموقعان اللذان يحتويان على قاعدة أصناف (ERP والمشتريات) كان لكل منهما
 * قائمة مختلفة. الآن يقرآن الاثنين من هذا الملف: النظام الكامل مباشرةً،
 * وموقع المشتريات من نسخة مولَّدة آلياً في engineBundle.ts.
 * بوابة المدير تستعرض القائمة نفسها عبر GET /api/master/items.
 *
 * الأكواد الموحدة: ITM-101 … ITM-112.
 *   • ITM-101 … 106 أكواد النظام الكامل القديمة — باقية كما هي كي لا تنكسر
 *     فواتير الإنتاج أو حركات المخزون أو أي سجل يشير إليها.
 *   • ITM-107 … 112 أصناف المشتريات القديمة ITM-201 … 206 بعد ترحيل آمن.
 *     لا ندمج ITM-103 مع طابعة ITM-201: الأولى LaserJet Enterprise والثانية
 *     LaserJet Pro M404 — موديلان مختلفان، ورقم الصنف يعرّف منتجاً بعينه لا
 *     فئة عامة مثل «طابعة».
 *
 * المخزون والجلسات يظلان معزولين بين الموقعين. لذلك تحتوي كل بطاقة على
 * رصيد افتتاحي مستقل لكل قاعدة (`erpOpeningQty` و`procurementOpeningQty`):
 * هذه بيانات مخزون تشغيلية، وليست جزءاً من هوية الصنف المشتركة (الكود/الاسم).
 *
 * ثوابت الجرد الافتتاحي مفحوصة من سكربت verify-items.mjs:
 *   ERP         Σ (erpOpeningQty × cost)         = 600,000 = حساب 1104
 *   المشتريات  Σ (procurementOpeningQty × cost) = 420,000 = حساب 1104
 * لا تُغيّر كميات افتتاحية أو تكاليفها من غير تعديل رصيد الحساب المقابل.
 */

/** مجموعات الأصناف: كود → الاسم والوصف */
const ITEM_GROUPS = [
  ['GRP-SRV', 'خوادم وحاسبات الأعمال', 'أجهزة خوادم وحاسبات محمولة للشركات'],
  ['GRP-POS', 'أنظمة نقاط البيع والطابعات', 'تجهيزات المحاسبة والباركود والطابعات الشبكية'],
  ['GRP-NET', 'وحدات التخزين والشبكات', 'أنظمة التخزين الاحتياطي ومستلزمات الشبكات'],
  ['GRP-OFF', 'أجهزة ومستلزمات مكتبية', 'حاسبات وطابعات وشاشات ومستلزمات تشغيل'],
  ['GRP-FUR', 'أثاث وتجهيزات', 'مكاتب وكراسي ووحدات تنظيم'],
  ['GRP-PKG', 'مواد تغليف وورقيات', 'ورق تصوير ومواد تعبئة ومستهلكات'],
];

/**
 * بيانات الصنف الرئيسية المشتركة: code, name, group, type, uom, cost, price,
 * annual, safety, lead, eoq. آخر حقلين هما مخزون البداية لكل مساحة معزولة.
 */
const ITEMS = [
  {
    code: 'ITM-101',
    name: 'خادم أعمال Dell PowerEdge R550',
    group: 'GRP-SRV',
    type: 'بضاعة تامة الصنع',
    uom: 'جهاز',
    cost: 18000,
    price: 24500,
    annual: 120,
    safety: 3,
    lead: 10,
    eoq: 15,
    erpOpeningQty: 12,
    procurementOpeningQty: 0,
  },
  {
    code: 'ITM-102',
    name: 'حاسب محمول Lenovo ThinkPad X1 Carbon',
    group: 'GRP-SRV',
    type: 'بضاعة تامة الصنع',
    uom: 'جهاز',
    cost: 12000,
    price: 16800,
    annual: 365,
    safety: 6,
    lead: 8,
    eoq: 25,
    erpOpeningQty: 10,
    procurementOpeningQty: 0,
  },
  {
    code: 'ITM-103',
    name: 'طابعة ليزر شبكية HP LaserJet Enterprise',
    group: 'GRP-POS',
    type: 'بضاعة تامة الصنع',
    uom: 'طابعة',
    cost: 5500,
    price: 7900,
    annual: 220,
    safety: 5,
    lead: 9,
    eoq: 20,
    erpOpeningQty: 8,
    procurementOpeningQty: 0,
  },
  {
    code: 'ITM-104',
    name: 'منظومة كاشير ونقاط بيع ذكية Plus POS Pro',
    group: 'GRP-POS',
    type: 'بضاعة تامة الصنع',
    uom: 'منظومة',
    cost: 4000,
    price: 6200,
    annual: 300,
    safety: 6,
    lead: 7,
    eoq: 30,
    erpOpeningQty: 25,
    procurementOpeningQty: 0,
  },
  {
    code: 'ITM-105',
    name: 'وحدة تخزين شبكي Synology NAS 8-Bay',
    group: 'GRP-NET',
    type: 'بضاعة تامة الصنع',
    uom: 'وحدة',
    cost: 6000,
    price: 8900,
    annual: 140,
    safety: 4,
    lead: 10,
    eoq: 18,
    erpOpeningQty: 15,
    procurementOpeningQty: 0,
  },
  {
    code: 'ITM-106',
    name: 'حزمة كابلات ألياف ضوئية قياسية (صنف راكد)',
    group: 'GRP-NET',
    type: 'مستلزمات شبكات',
    uom: 'كرتونة',
    cost: 1000,
    price: 1550,
    annual: 40,
    safety: 5,
    lead: 5,
    eoq: 15,
    erpOpeningQty: 30,
    procurementOpeningQty: 0,
  },
  {
    code: 'ITM-107',
    name: 'طابعة ليزر مكتبية HP LaserJet Pro M404',
    group: 'GRP-OFF',
    type: 'بضاعة تامة الصنع',
    uom: 'جهاز',
    cost: 4200,
    price: 5900,
    annual: 180,
    safety: 8,
    lead: 7,
    eoq: 25,
    erpOpeningQty: 0,
    procurementOpeningQty: 30,
  },
  {
    code: 'ITM-108',
    name: 'حاسب مكتبي Dell OptiPlex 7010',
    group: 'GRP-OFF',
    type: 'بضاعة تامة الصنع',
    uom: 'جهاز',
    cost: 9000,
    price: 12500,
    annual: 90,
    safety: 4,
    lead: 10,
    eoq: 12,
    erpOpeningQty: 0,
    procurementOpeningQty: 14,
  },
  {
    code: 'ITM-109',
    name: 'شاشة عرض 27 بوصة LG IPS',
    group: 'GRP-OFF',
    type: 'بضاعة تامة الصنع',
    uom: 'شاشة',
    cost: 3000,
    price: 4200,
    annual: 120,
    safety: 6,
    lead: 8,
    eoq: 20,
    erpOpeningQty: 0,
    procurementOpeningQty: 20,
  },
  {
    code: 'ITM-110',
    name: 'كرسي مكتبي طبي بدعامة قطنية',
    group: 'GRP-FUR',
    type: 'بضاعة تامة الصنع',
    uom: 'كرسي',
    cost: 2500,
    price: 3600,
    annual: 150,
    safety: 10,
    lead: 12,
    eoq: 30,
    erpOpeningQty: 0,
    procurementOpeningQty: 24,
  },
  {
    code: 'ITM-111',
    name: 'مكتب تنفيذي خشبي ١٨٠ سم',
    group: 'GRP-FUR',
    type: 'بضاعة تامة الصنع',
    uom: 'قطعة',
    cost: 6000,
    price: 8900,
    annual: 24,
    safety: 2,
    lead: 15,
    eoq: 6,
    erpOpeningQty: 0,
    procurementOpeningQty: 4,
  },
  {
    code: 'ITM-112',
    name: 'ورق تصوير A4 — كرتونة ٥ رزم',
    group: 'GRP-PKG',
    type: 'بضاعة تامة الصنع',
    uom: 'كرتونة',
    cost: 600,
    price: 830,
    annual: 900,
    safety: 25,
    lead: 5,
    eoq: 60,
    erpOpeningQty: 0,
    procurementOpeningQty: 40,
  },
];

/** أكواد المشتريات القديمة إلى الأكواد الموحدة — تُستهلك في ترحيل IndexedDB */
const LEGACY_ITEM_CODE_MAP = {
  'ITM-201': 'ITM-107',
  'ITM-202': 'ITM-108',
  'ITM-203': 'ITM-109',
  'ITM-204': 'ITM-110',
  'ITM-205': 'ITM-111',
  'ITM-206': 'ITM-112',
};

const ERP_OPENING_STOCK_VALUE = ITEMS.reduce(
  (sum, it) => sum + it.cost * it.erpOpeningQty,
  0
);
const PROCUREMENT_OPENING_STOCK_VALUE = ITEMS.reduce(
  (sum, it) => sum + it.cost * it.procurementOpeningQty,
  0
);
const ITEM_CODES = ITEMS.map((it) => it.code);

module.exports = {
  ITEM_GROUPS,
  ITEMS,
  ITEM_CODES,
  LEGACY_ITEM_CODE_MAP,
  ERP_OPENING_STOCK_VALUE,
  PROCUREMENT_OPENING_STOCK_VALUE,
};
