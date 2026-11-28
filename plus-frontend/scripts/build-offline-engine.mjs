/**
 * يبني حزمة «العقل المحاسبي» للمتصفح من **ملفات الخادم نفسها**.
 *
 * ماذا يفعل:
 *   1. يأخذ `plus-backend/src/db.js` ويستبدل فيه `openDatabase` فقط (تحتاج
 *      fs + libsql وهما غير متاحين في المتصفح). **`seedDatabase` تُحزَّم كما
 *      هي بالحرف** — نفس بيانات الخادم.
 *   2. يحزّم `auth.js` + الراوترات الخمسة + `accountingEngine.js` مع بدائل
 *      مصغّرة لـ express و node:crypto و node:fs و node:path.
 *   3. يضمّن `sql/schema.sql` نصاً ويكتب كل شيء في
 *      `src/generated/engineBundle.ts`.
 *
 * التشغيل: node scripts/build-offline-engine.mjs
 * (يُشغَّل تلقائياً عبر predev و prebuild)
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.join(HERE, '..');
const BACKEND = path.join(FRONTEND, '..', 'plus-backend');
const OUT_DIR = path.join(FRONTEND, 'src', 'generated');
const OUT_FILE = path.join(OUT_DIR, 'engineBundle.ts');

const REQUIRED = [
  'src/db.js',
  'src/itemCatalog.js',
  'src/auth.js',
  'src/accountingEngine.js',
  'src/routes/auth.js',
  'src/routes/master.js',
  'src/routes/transactions.js',
  'src/routes/reports.js',
  'src/routes/admin.js',
  'src/changeRequests.js',
  'sql/schema.sql',
];

/* ── بديل node:crypto — نفس ناتج node:crypto بالبايت ────────────── */
const CRYPTO_SHIM = `
const api = globalThis.__PLUS_CRYPTO__;
if (!api) throw new Error('دوال التشفير لم تُحقن قبل تحميل الحزمة');

function digestOf(keyBytes, data) {
  return api.hmacSha256(keyBytes, api.utf8(String(data)));
}

export function createHmac(alg, key) {
  if (alg !== 'sha256') throw new Error('خوارزمية غير مدعومة: ' + alg);
  const keyBytes = api.utf8(String(key));
  return {
    update(data) {
      const digest = digestOf(keyBytes, data);
      return {
        digest(enc) {
          if (enc === 'hex') return api.toHex(digest);
          if (enc === 'base64url') return api.toBase64Url(digest);
          throw new Error('ترميز غير مدعوم: ' + enc);
        },
        update: () => { throw new Error('غير مدعوم'); },
      };
    },
  };
}

export function createHash(alg) {
  if (alg !== 'sha256') throw new Error('خوارزمية غير مدعومة: ' + alg);
  return {
    update(data) {
      const digest = api.sha256(api.utf8(String(data)));
      return {
        digest: (enc) => (enc === 'hex' ? api.toHex(digest) : api.toBase64Url(digest)),
      };
    },
  };
}

export function randomBytes(n) {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return bytes;
}

export default { createHmac, createHash, randomBytes };
`;

/* ── بديل node:fs — المخطط مضمّن في الحزمة ─────────────────────── */
const FS_SHIM = `
export function readFileSync() {
  return globalThis.__PLUS_SCHEMA_SQL__ || '';
}
export function existsSync() { return true; }
export function mkdirSync() {}
export function writeFileSync() {}
export default { readFileSync, existsSync, mkdirSync, writeFileSync };
`;

/* ── بديل node:path ────────────────────────────────────────────── */
const PATH_SHIM = `
export function join(...parts) {
  return parts
    .filter((p) => p !== '' && p !== undefined && p !== null)
    .join('/')
    .replace(/\\/{2,}/g, '/');
}
export function dirname(p) {
  const s = String(p);
  const i = s.lastIndexOf('/');
  return i <= 0 ? '.' : s.slice(0, i);
}
export const sep = '/';
export default { join, dirname, sep };
`;

/* ── بديل libsql — غير قابل للاستخدام في المتصفح ───────────────── */
const LIBSQL_SHIM = `
export function createDatabase() {
  throw new Error('libsql غير متاح في المتصفح — استخدم createOfflineDb()');
}
export default { createDatabase };
`;

/** openDatabase تُستبدل: في المتصفح تُفتح القاعدة عبر sql.js */
const OPEN_DATABASE_STUB = `function openDatabase() {
  throw new Error('openDatabase() الخاصة بالخادم غير متاحة في المتصفح');
}`;

/**
 * نقطة الدخول: db.js المعدّل + وحدات الخادم المتبقية، كلها عبر require
 * الحقيقي حتى يُحزّمها esbuild من المصدر الأصلي.
 */
function entrySource(patchedDb) {
  return `
const __dbModule = (function () {
  const module = { exports: {} };
  const exports = module.exports;
${patchedDb}
  return module.exports;
})();

module.exports = {
  seedDatabase: __dbModule.seedDatabase,
  itemCatalog: require('./itemCatalog.js'),
  auth: require('./auth.js'),
  createAuthRouter: require('./routes/auth.js'),
  createMasterRouter: require('./routes/master.js'),
  createTransactionsRouter: require('./routes/transactions.js'),
  createReportsRouter: require('./routes/reports.js'),
  createAdminRouter: require('./routes/admin.js'),
  createChangeRequestRouter: require('./changeRequests.js'),
};
`;
}

/** يعدّل db.js: يستبدل openDatabase فقط ويحول node: إلى اسم قابل للاستبدال */
function patchDbSource() {
  const src = readFileSync(path.join(BACKEND, 'src', 'db.js'), 'utf8');

  const start = src.indexOf('function openDatabase()');
  if (start === -1) throw new Error('لم أجد openDatabase في db.js');
  const end = src.indexOf('\n}\n', start);
  if (end === -1) throw new Error('لم أجد نهاية openDatabase في db.js');

  const patched = src.slice(0, start) + OPEN_DATABASE_STUB + src.slice(end + 3);

  const untouched = patched.includes('function seedDatabase(db)');
  if (!untouched) throw new Error('seedDatabase اختفت أثناء التعديل — توقف البناء');

  return patched;
}


/* ── بديل Buffer — كود الخادم يستخدمه في توقيع التوكن ──────────────
 *
 * auth.js يستدعي Buffer.from(...).toString('base64url') و Buffer.from(s,'base64url')
 * و Buffer غير موجودة في المتصفح إطلاقاً. النتيجة كانت فشل كل محاولة تسجيل
 * دخول في الوضع الأوفلاين برسالة "Buffer is not defined".
 *
 * البديل يغطي الأوجه المستخدمة فعلاً في المشروع، وبنفس الترميز بالبايت
 * (base64url بلا حشو)، فالتوكن المولّد في المتصفح مقبول على الخادم والعكس.
 */
/* جسم شيم Buffer — يُحقن في مقدمة الحزمة ويُستخدم أيضاً كوحدة node:buffer */
const BUFFER_BODY = `
const api = globalThis.__PLUS_CRYPTO__;
if (!api) throw new Error('دوال التشفير لم تُحقن قبل تحميل الحزمة');

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeBase64(bytes, urlSafe) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += B64[b0 >> 2];
    out += B64[((b0 & 0x03) << 4) | ((b1 || 0) >> 4)];
    out += i + 1 < bytes.length ? B64[((b1 & 0x0f) << 2) | ((b2 || 0) >> 6)] : '';
    out += i + 2 < bytes.length ? B64[b2 & 0x3f] : '';
  }
  if (urlSafe) return out.replaceAll('+', '-').replaceAll('/', '_');
  const pad = bytes.length % 3;
  return pad ? out + '='.repeat(3 - pad) : out;
}

function decodeBase64(str) {
  const clean = String(str).replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, '');
  const len = clean.length;
  const bytes = [];
  for (let i = 0; i < len; i += 4) {
    const c0 = B64.indexOf(clean[i]);
    const c1 = B64.indexOf(clean[i + 1]);
    const c2 = i + 2 < len ? B64.indexOf(clean[i + 2]) : -1;
    const c3 = i + 3 < len ? B64.indexOf(clean[i + 3]) : -1;
    if (c0 < 0 || c1 < 0) break;
    bytes.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) bytes.push(((c1 & 0x0f) << 4) | (c2 >> 2));
    if (c3 >= 0) bytes.push(((c2 & 0x03) << 6) | c3);
  }
  return new Uint8Array(bytes);
}

function toBytes(input, encoding) {
  if (input instanceof Uint8Array) return new Uint8Array(input);
  if (typeof input === 'string') {
    if (encoding === 'base64url' || encoding === 'base64') return decodeBase64(input);
    if (encoding === 'hex') {
      const out = new Uint8Array(Math.floor(input.length / 2));
      for (let i = 0; i < out.length; i += 1) out[i] = parseInt(input.substr(i * 2, 2), 16);
      return out;
    }
    return api.utf8(input);
  }
  if (Array.isArray(input)) return new Uint8Array(input);
  throw new Error('نوع غير مدعوم في Buffer.from');
}

class PlusBuffer extends Uint8Array {
  toString(encoding) {
    const enc = String(encoding || 'utf8').toLowerCase();
    if (enc === 'base64url') return encodeBase64(this, true);
    if (enc === 'base64') return encodeBase64(this, false);
    if (enc === 'hex') {
      let out = '';
      for (let i = 0; i < this.length; i += 1) out += this[i].toString(16).padStart(2, '0');
      return out;
    }
    return api.fromUtf8(this);
  }
}

const BufferShim = {
  from(input, encoding) {
    const bytes = toBytes(input, encoding);
    return new PlusBuffer(bytes.buffer.slice(0));
  },
  isBuffer(v) {
    return v instanceof PlusBuffer;
  },
  alloc(n) {
    return new PlusBuffer(new ArrayBuffer(n));
  },
};

globalThis.Buffer = typeof globalThis.Buffer !== 'undefined' ? globalThis.Buffer : BufferShim;
`;

const BUFFER_SHIM = BUFFER_BODY + `
export { BufferShim as Buffer };
export default { Buffer: BufferShim };
`;

function shimPlugin() {
  return {
    name: 'browser-shims',
    setup(b) {
      const map = [
        [/^express$/, 'express', () => 'module.exports = globalThis.__PLUS_EXPRESS__;'],
        [/^node:crypto$|^crypto$/, 'crypto', () => CRYPTO_SHIM],
        [/^node:buffer$|^buffer$/, 'buffer', () => BUFFER_SHIM],
        [/^node:fs$|^fs$/, 'fs', () => FS_SHIM],
        [/^node:path$|^path$/, 'path', () => PATH_SHIM],
        [/^\.\/libsql-adapter$|^libsql$/, 'libsql', () => LIBSQL_SHIM],
      ];

      for (const [filter, name] of map) {
        b.onResolve({ filter }, () => ({ path: name, namespace: 'shim' }));
      }

      b.onLoad({ filter: /.*/, namespace: 'shim' }, (args) => {
        const found = map.find(([, name]) => name === args.path);
        if (found) return { contents: found[2](), loader: 'js' };
        return {
          contents: `module.exports = new Proxy({}, { get: () => () => { throw new Error('واجهة Node غير متاحة في المتصفح'); } });`,
          loader: 'js',
        };
      });
    },
  };
}

/** يُضاف في بداية الحزمة: Buffer عامة كما يفترضها كود Node */
const BUFFER_PREAMBLE = `(function(){ if (typeof globalThis.Buffer !== 'undefined') return; /* يُحقن لاحقاً */ })();`;

async function main() {
  for (const rel of REQUIRED) {
    if (!existsSync(path.join(BACKEND, rel))) {
      throw new Error(`ملف مطلوب غير موجود: plus-backend/${rel}`);
    }
  }

  const schemaSql = readFileSync(path.join(BACKEND, 'sql', 'schema.sql'), 'utf8');
  // نحمّل الكتالوج من الملف نفسه (لا نسخة يدوية): تعديل صنف واحد يسري على
  // الخادم والمتصفح معاً
  const catalogPath = path.join(BACKEND, 'src', 'itemCatalog.js');
  const itemCatalog = JSON.parse(JSON.stringify(createRequire(catalogPath)(catalogPath)));
  const engineSrc = readFileSync(path.join(BACKEND, 'src', 'accountingEngine.js'), 'utf8');
  const patchedDb = patchDbSource();

  const result = await build({
    stdin: {
      contents: entrySource(patchedDb),
      resolveDir: path.join(BACKEND, 'src'),
      sourcefile: 'server-entry.js',
      loader: 'js',
    },
    bundle: true,
    // CJS: نغلّفه بأنفسنا في المتصفح عبر new Function('module','exports',...) 
    format: 'cjs',
    platform: 'browser',
    target: ['es2020'],
    write: false,
    legalComments: 'none',
    logLevel: 'silent',
    define: {
      'process.env.VERCEL': 'undefined',
      'process.env.AWS_LAMBDA_FUNCTION_NAME': 'undefined',
      'process.env.PLUS_DB_PATH': 'undefined',
      'process.env.PLUS_JWT_SECRET': 'undefined',
      'process.env.TURSO_DATABASE_URL': '"__OFFLINE__"',
      'process.env.TURSO_AUTH_TOKEN': '"__OFFLINE__"',
      'process.env.NODE_ENV': '"production"',
      // db.js يحسب مسار المخطط من __dirname — المخطط مضمّن، فالمسار رمزي فقط
      __dirname: '"/offline/plus-backend/src"',
      __filename: '"/offline/plus-backend/src/db.js"',
    },
    // auth.js يستخدم Buffer كمتغير عام بلا استيراد (كما تفترض Node)،
    // و esbuild لا يعرف عنها شيئاً. الحقن في مقدمة الحزمة هو المكان الوحيد
    // الذي يجعلها مرئية لكل الملفات المحزَّمة — وبلا تعديل سطر واحد من كود الخادم.
    banner: { js: `(function(){ ${BUFFER_BODY} })();` },
    plugins: [shimPlugin()],
  });

  const bundleJs = result.outputFiles[0].text;

  const tables = (schemaSql.match(/CREATE TABLE/gi) || []).length;
  mkdirSync(OUT_DIR, { recursive: true });

  writeFileSync(
    OUT_FILE,
    `/* ═══════════════════════════════════════════════════════════════════
 * ملف مُولَّد تلقائياً — لا تعدّله يدوياً.
 *
 * المصدر: plus-backend/src/{db.js,auth.js,accountingEngine.js,routes/*.js}
 *         plus-backend/sql/schema.sql
 * التوليد: node scripts/build-offline-engine.mjs
 *
 * كل ما هنا منقول من كود الخادم الحقيقي — هذه هي الطريقة التي يعمل بها
 * «العقل المحاسبي» داخل المتصفح بلا إعادة كتابة.
 * ═══════════════════════════════════════════════════════════════════ */

/** plus-backend/sql/schema.sql — ${tables} جدول */
export const SCHEMA_SQL = ${JSON.stringify(schemaSql)};

/** plus-backend/src/accountingEngine.js — نص أصلي يُحمَّل كما هو */
export const ACCOUNTING_ENGINE_SOURCE = ${JSON.stringify(engineSrc)};

/**
 * كتالوج الأصناف الموحَّد — منقول من plus-backend/src/itemCatalog.js.
 *
 * موقع المشتريات يزرع أصنافه من هنا، والنظام الكامل يزرعها من الملف نفسه
 * على الخادم. النسخة المنقولة ضرورية لأن المتصفح لا يقرأ ملفات Node —
 * والفحص verify-items.mjs يقارن هذه النسخة بالملف الأصلي، فأي تباعد بين
 * الموقعين يُكشف فوراً بدل أن يعيش صامتاً.
 */
export const ITEM_CATALOG = ${JSON.stringify(itemCatalog, null, 2)};

/** db.js + auth.js + الراوترات الخمسة، مبنية للمتصفح */
export const SERVER_BUNDLE = ${JSON.stringify(bundleJs)};

export const BUNDLE_META = ${JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        tables,
        schemaBytes: schemaSql.length,
        engineBytes: engineSrc.length,
        bundleBytes: bundleJs.length,
      },
      null,
      2
    )};
`,
    'utf8'
  );

  const kb = (n) => `${(n / 1024).toFixed(1)} kb`;
  console.log('✅ حزمة العقل المحاسبي جاهزة');
  console.log(`   المخطط:  ${kb(schemaSql.length).padStart(9)} — ${tables} جدول`);
  console.log(`   المحرك:  ${kb(engineSrc.length).padStart(9)} (نص أصلي بلا تعديل)`);
  console.log(`   الخادم:  ${kb(bundleJs.length).padStart(9)} (db + auth + 5 راوترات)`);
  console.log(`   الناتج:  src/generated/engineBundle.ts`);
}

main().catch((err) => {
  console.error('❌ فشل بناء حزمة العقل المحاسبي:', err.message);
  process.exit(1);
});
