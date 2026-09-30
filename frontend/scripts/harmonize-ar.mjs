// Idempotent clean-up of frontend/messages/ar.json. Run from frontend/: node scripts/harmonize-ar.mjs
// (owner: translations agent; re-run after any wholesale rewrite of ar.json by another agent).
// Other agents write Arabic lines too; this pass makes them consistent:
//  - Arabic punctuation never takes a space before ":" "؟" "؛" "!" (French habit carried over);
//  - guillemets without inner spaces («x», not « x »);
//  - one term per concept (see TERMS): Contesté, Corroborés, En examen, "IA :" prefix, hours/seconds
//    in prose, "seen since" wording.
// Writes a log of the changed keys to <tmpdir>/trustlinktn-harmonize-log.json (pass that path to
// scripts/translations-review.mjs to annotate the review document).
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = join(here, "..", "messages", "ar.json");
const logFile = join(tmpdir(), "trustlinktn-harmonize-log.json");

/** [pattern, replacement, reason] applied to every Arabic string. */
const TERMS = [
  [/\s+([:؟؛!])/g, "$1", "pas d'espace avant la ponctuation en arabe"],
  [/«\s+/g, "«", "guillemets sans espace intérieur"],
  [/\s+»/g, "»", "guillemets sans espace intérieur"],
  [/مُعترَض عليه/g, "متنازَع عليه", "Contesté = متنازَع عليه partout"],
  [/تبليغات متطابقة/g, "تبليغات مؤكَّدة", "Corroborés = مؤكَّدة partout"],
  [/قيد الفحص/g, "قيد المراجعة", "En examen = قيد المراجعة (فحص = scan)"],
  [/في المراجعة النهائية/g, "قيد المراجعة النهائية", "En examen final = قيد المراجعة النهائية"],
  [/(^|[^ا])ذكاء اصطناعي:/g, "$1الذكاء الاصطناعي:", "préfixe « IA : » = الذكاء الاصطناعي:"],
  [/(\d+) ث\)/g, "$1 ثانية)", "secondes en toutes lettres dans une phrase"],
  [/(\d+) س\)/g, "$1 ساعة)", "heures en toutes lettres dans une phrase"],
  [/· (\d+) ث$/g, "· $1 ثانية", "secondes en toutes lettres sur un bouton"],
  [/مرئي منذ/g, "على رادارنا منذ", "« vue depuis » = على رادارنا منذ"],
  [/« موثوق به »|«موثوق به»/g, "«موثوق»", "« de confiance » = موثوق"],
];

/**
 * Whole-line rewrites of other agents' Arabic plurals: Arabic needs few (3-10), many (11-99) and
 * other (100+) with different noun forms ("30 ثانية", not "30 ثوانٍ"). Applied only while the
 * line still equals `before` (idempotent, never clobbers a later edit).
 */
const EXACT = {
  "console.errors.rateLimited.text": [
    "أعد المحاولة بعد {seconds, plural, one {ثانية واحدة} two {ثانيتين} other {# ثوانٍ}}.",
    "أعد المحاولة بعد {seconds, plural, one {ثانية واحدة} two {ثانيتين} few {# ثوانٍ} many {# ثانية} other {# ثانية}}.",
  ],
  "console.tiers.under_review.text": [
    "{count, plural, one {تبليغ واحد وصل ولم يُراجَع بعد} two {تبليغان وصلا ولم يُراجَعا بعد} other {# تبليغات وصلت ولم تُراجَع بعد}}: العدد والنوع فقط",
    "{count, plural, one {تبليغ واحد وصل ولم يُراجَع بعد} two {تبليغان وصلا ولم يُراجَعا بعد} few {# تبليغات وصلت ولم تُراجَع بعد} many {# تبليغًا وصل ولم يُراجَع بعد} other {# تبليغ وصل ولم يُراجَع بعد}}: العدد والنوع فقط",
  ],
  "console.tiers.under_final_review.text": [
    "{count, plural, one {تبليغ واحد نُشر بعد الفحوصات الآلية} two {تبليغان نُشرا بعد الفحوصات الآلية} other {# تبليغات نُشرت بعد الفحوصات الآلية}} · مشرف يؤكّد لاحقًا",
    "{count, plural, one {تبليغ واحد نُشر بعد الفحوصات الآلية} two {تبليغان نُشرا بعد الفحوصات الآلية} few {# تبليغات نُشرت بعد الفحوصات الآلية} many {# تبليغًا نُشر بعد الفحوصات الآلية} other {# تبليغ نُشر بعد الفحوصات الآلية}} · مشرف يؤكّد لاحقًا",
  ],
  "console.log.identity": [
    "{numbers, plural, =0 {لا رقم مرتبط} one {رقم مرتبط واحد} two {رقمان مرتبطان} other {# أرقام مرتبطة}} · {handles, plural, =0 {لا اسم قديم} one {اسم قديم واحد} two {اسمان قديمان} other {# أسماء قديمة}}",
    "{numbers, plural, =0 {لا رقم مرتبط} one {رقم مرتبط واحد} two {رقمان مرتبطان} few {# أرقام مرتبطة} many {# رقمًا مرتبطًا} other {# رقم مرتبط}} · {handles, plural, =0 {لا اسم قديم} one {اسم قديم واحد} two {اسمان قديمان} few {# أسماء قديمة} many {# اسمًا قديمًا} other {# اسم قديم}}",
  ],
  "console.log.aiReport": [
    "الذكاء الاصطناعي: {photos, plural, =0 {مقارنة الصور} one {مقارنة صورة واحدة} two {مقارنة صورتين} other {مقارنة # صور}} · {reviewed, plural, =0 {لا تبليغ مُراجَع} one {تبليغ واحد مُراجَع} two {تبليغان مُراجَعان} other {# تبليغات مُراجَعة}}",
    "الذكاء الاصطناعي: {photos, plural, =0 {مقارنة الصور} one {مقارنة صورة واحدة} two {مقارنة صورتين} few {مقارنة # صور} many {مقارنة # صورة} other {مقارنة # صورة}} · {reviewed, plural, =0 {لا تبليغ مُراجَع} one {تبليغ واحد مُراجَع} two {تبليغان مُراجَعان} few {# تبليغات مُراجَعة} many {# تبليغًا مُراجَعًا} other {# تبليغ مُراجَع}}",
  ],
  "console.log.aiEmpty": [
    "الذكاء الاصطناعي: تسجيل الصفحة · {photos, plural, =0 {لا صورة مفهرسة} one {صورة واحدة مفهرسة} two {صورتان مفهرستان} other {# صور مفهرسة}}",
    "الذكاء الاصطناعي: تسجيل الصفحة · {photos, plural, =0 {لا صورة مفهرسة} one {صورة واحدة مفهرسة} two {صورتان مفهرستان} few {# صور مفهرسة} many {# صورة مفهرسة} other {# صورة مفهرسة}}",
  ],
  "console.report.history.reviewed": [
    "{count, plural, one {تبليغ واحد مُراجَع} two {تبليغان مُراجَعان} other {# تبليغات مُراجَعة}} · المستوى <b>{tier}</b>",
    "{count, plural, one {تبليغ واحد مُراجَع} two {تبليغان مُراجَعان} few {# تبليغات مُراجَعة} many {# تبليغًا مُراجَعًا} other {# تبليغ مُراجَع}} · المستوى <b>{tier}</b>",
  ],
  "console.report.history.underReview": [
    "{count, plural, one {تبليغ واحد قيد المراجعة} two {تبليغان قيد المراجعة} other {# تبليغات قيد المراجعة}}",
    "{count, plural, one {تبليغ واحد قيد المراجعة} two {تبليغان قيد المراجعة} few {# تبليغات قيد المراجعة} many {# تبليغًا قيد المراجعة} other {# تبليغ قيد المراجعة}}",
  ],
  "console.report.shareFacts.orders": [
    "{count, plural, one {طلب واحد مؤكَّد} two {طلبان مؤكَّدان} other {# طلبات مؤكَّدة}}",
    "{count, plural, one {طلب واحد مؤكَّد} two {طلبان مؤكَّدان} few {# طلبات مؤكَّدة} many {# طلبًا مؤكَّدًا} other {# طلب مؤكَّد}}",
  ],
  "console.report.shareFacts.nameChanges": [
    "{count, plural, one {تغيير اسم واحد} two {تغييرا اسم} other {# تغييرات اسم}}",
    "{count, plural, one {تغيير اسم واحد} two {تغييرا اسم} few {# تغييرات اسم} many {# تغييرًا للاسم} other {# تغيير اسم}}",
  ],
};
const PLURAL_REASON = "pluriel arabe complété (few 3-10 / many 11-99 / other)";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const log = [];

function walk(node, path) {
  for (const [key, value] of Object.entries(node)) {
    const full = path ? `${path}.${key}` : key;
    if (isObject(value)) {
      walk(value, full);
      continue;
    }
    if (typeof value !== "string") continue;
    let next = value;
    const reasons = new Set();
    if (EXACT[full] && next === EXACT[full][0]) {
      next = EXACT[full][1];
      reasons.add(PLURAL_REASON);
    }
    for (const [pattern, replacement, reason] of TERMS) {
      const candidate = next.replace(pattern, replacement);
      if (candidate !== next) {
        reasons.add(reason);
        next = candidate;
      }
    }
    if (next !== value) {
      node[key] = next;
      log.push({ key: full, before: value, after: next, reasons: [...reasons] });
    }
  }
}

const catalog = JSON.parse(readFileSync(file, "utf8"));
walk(catalog, "");
writeFileSync(file, JSON.stringify(catalog, null, 2) + "\n", "utf8");
const previous = (() => {
  try {
    return JSON.parse(readFileSync(logFile, "utf8"));
  } catch {
    return [];
  }
})();
const merged = [...previous.filter((p) => !log.some((l) => l.key === p.key)), ...log];
writeFileSync(logFile, JSON.stringify(merged, null, 2) + "\n", "utf8");
console.log(
  `${log.length} Arabic line(s) harmonised this run (${merged.length} in total) — log: ${logFile}`,
);
for (const entry of log) console.log(`  ${entry.key}: ${entry.reasons.join("; ")}`);
