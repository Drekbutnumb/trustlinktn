// Generates docs/translations-review.md from frontend/messages/{fr,ar,en}.json:
// one table per namespace with FR | AR | EN and an "à vérifier" column for the Arabic lines to
// check (hand-written notes in NOTES below + automatic flags). Run from frontend/:
//   node scripts/translations-review.mjs [harmonize-log.json]
// The optional log (key/before/after/reasons entries) lists Arabic lines that were rewritten for
// consistency; they get a note too. Regenerate the document after every change of the catalogs.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const messagesDir = join(here, "..", "messages");
const output = join(here, "..", "..", "docs", "translations-review.md");
const locales = ["fr", "ar", "en"];

/** Arabic lines the translator is less sure about: key -> what to check. */
const NOTES = {
  "common.tagline": "ton : « تحقّق » (vérifie) ; alternative plus derja « ثبّت » comme le tampon",
  "common.meta.description": "noms des plateformes en arabe (فيسبوك، إنستغرام، تيك توك، تيّارة)",
  "common.demo": "« تجريبي » (démo) — ou « عرض » ?",
  "header.nav.scanner": "« الفحص » (le scan) — « افحص » (impératif) possible",
  "header.nav.communities": "« المجتمعات »",
  "header.signUp": "« إنشاء حساب »",
  "footer.principles.claims": "« immuables » rendu par « لا تُعدَّل » (non modifiables)",
  "footer.principles.reply": "« حقّ الردّ للجميع »",
  "errors.codes.conflict_of_interest": "formulation « لأنك طرف فيه »",
  "errors.codes.assigned_to_other": "مُشرف = modérateur, مدير = administrateur",
  "errors.codes.refresh_superseded": "تبويب = onglet",
  "errors.codes.content_blocked": "formulation de « décrivez les faits, pas la personne »",
  "hero.mode.buyer": "« أنا مشترٍ » (tanwin) — « أنا مشتري » plus courant à l'oral",
  "hero.mode.label": "libellé du groupe de boutons (aria) : « أفحص بصفتي »",
  "hero.account.cta": "flèche ← (sens de lecture RTL) ; vérifier le rendu à côté du texte",
  "hero.platforms.ai": "« ذكاء اصطناعي يقرأ الدارجة »",
  "scanner.submit.buyer": "« افحص » (impératif) sur le bouton ; « فحص » (nom) possible",
  "scanner.submit.store": "« تحقّق » pour « Vérifier » en mode boutique",
  "scanner.detected.label": "« تمّ التعرّف: … » pour « Détecté : … »",
  "scanner.helper.store": "quatre segments séparés par « · », ordre RTL à contrôler à l'écran",
  "console.title.buyer": "« لوحة الفحص » pour « Console de scan »",
  "console.waiting":
    "« في الانتظار » (EN ATTENTE, étiquette mono en capitales : pas de capitales en arabe)",
  "console.logs.identity": "pluriels ICU arabes (zero/one/two/few/many/other) avec #",
  "console.logs.aiReport": "« examinées » rendu par « مُراجَع(ة) » ; accord au pluriel",
  "console.logs.aiEmpty": "pluriels ICU arabes des photos",
  "console.report.seenFor": "« vue depuis 4 mois » = « على رادارنا منذ … » (image du radar)",
  "console.report.summary.corroborated":
    "accord du verbe أكّد avec le pluriel (أكّده / أكّدهما / أكّدها)",
  "console.report.replies.count": "pluriel de ردّ : ردود / ردًّا",
  "console.report.replies.window":
    "« pour chaque signalement » = « لكلّ تبليغ » ; pluriel de يوم (يوم واحد / يومان / أيام / يومًا)",
  "console.report.replies.windowRange": "« selon le type de signalement » = « حسب نوع التبليغ »",
  "console.report.replies.lateReply": "Contesté = « متنازَع عليه »",
  "console.report.replies.settled":
    "« réglé à l'amiable, par accord des deux parties » : accord de سُوّي avec le nombre (سُوّي / سُوّيا / سُوّيت)",
  "console.report.replies.noReviewed": "« Aucun signalement examiné » = « لا تبليغات مُراجَعة بعد »",
  "console.report.replies.noReviewedText":
    "« Les réponses sont comptées sur les signalements examinés » = « تُحتسب الردود على … »",
  "console.report.settled":
    "sans nom (suit « X/Y réponses ») : « واحد سُوّي بالتراضي » — préciser « تبليغ » ?",
  "console.report.tiles.noReviewed":
    "sous un grand « 0 » : « تبليغات مُراجَعة » (0 signalement examiné)",
  "console.report.history.renamed":
    "chaque identifiant latin est isolé (balises <handle>) : la ligne se lit ancien nom, « ← », nouveau nom de droite à gauche",
  "console.empty.headline":
    "genre : « جديد » (masculin, المتجر) alors que le français dit « Nouvelle » (la page)",
  "console.buyerGate.blurred.reports": "pluriels ICU de تبليغ et متجر",
  "console.phoneGate.text": "« رقمك أنت؟ سترى كلّ ما يخصّه » pour « Votre propre numéro ? … »",
  "console.checks.store.distinctStores.text": "« 3 رفضات عند 3 متاجر تزن أكثر » (pèsent plus)",
  "console.checks.buyer.replies.text": "« هل سُوّي النزاع؟ » pour « le litige a-t-il été réglé ? »",
  "console.errors.rateLimited.detail":
    "sans chiffre : la limite est un réglage admin (`store_lookups_per_ip_per_hour`) que la réponse 429 ne renvoie pas ; le délai d'attente, lui, vient de la réponse (`retry_after_seconds`)",
  "console.errors.rateLimited.textMinutes":
    "pluriel arabe de دقيقة (دقيقتين / دقائق / دقيقة) ; affiché quand l'attente dépasse 60 s",
  "console.errors.retryInMinutes": "abréviation « د » pour minutes (comme « ث » pour secondes)",
  "levels.legend.more":
    "flèche ← et « نحو اليمين » : si la carte n'est pas inversée en RTL, garder « la droite »",
  "console.errors.blocked.title":
    "nouveau texte (revue 2) : « lien non relié à une boutique » = « رابط غير مرتبط بمتجر »",
  "console.errors.blocked.text":
    "nouveau texte (revue 2) : « relier ce lien à une page de boutique » = « ربط هذا الرابط بصفحة متجر » ; « profil du vendeur » = « حساب البائع »",
  "levels.badge":
    "remplace la citation « de confiance » / «موثوق» du dessin (mot de la liste « jamais affiché ») ; « un fait, pas un avis » = « واقعة، لا رأي » — en attente de validation",
  "levels.legend.noLabel":
    "remplace la citation du mot « arnaqueur » du dessin (règle « jamais d'étiquette », sans exception)",
  "tiers.corroborated.label": "Corroborés = « مؤكَّدة » ; alternatives « متطابقة », « متعاضدة »",
  "levels.tiers.corroborated.chip": "« تبليغات مؤكَّدة »",
  "tiers.disputed.label": "Contesté = « متنازَع عليه » (alternative « مُعترَض عليه »)",
  "tiers.resolved.label":
    "Résolu à l'amiable = « مسوّى بالتراضي » (alternative « محلول بالتراضي »)",
  "levels.tiers.multiple_reports.count":
    "« ≥ 2 » écrit « 2 أو أكثر » : le signe ≥ est inversé en RTL",
  "levels.tiers.corroborated.count": "idem : « 2 أو أكثر · مؤكَّدة »",
  "journey.steps.human.text":
    "« ≥ 90 % » écrit « 90 % أو أكثر » ; « المسار السريع » pour « voie rapide »",
  "journey.steps.ai.demo.result": "flèche ← en tête de ligne (sens RTL)",
  "journey.steps.ai.text": "« دارجة، عربيزي، فرنسية » ; « لا يقرّر أبدًا »",
  "journey.steps.evidence.demo.chat": "« لقطة الدردشة » pour CAPTURE CHAT (étiquette capitale)",
  "roles.buyers.demo.message": "message WhatsApp en derja légère : « سلام! الساك موجود… تأكّد؟ »",
  "roles.stores.demo.item": "« د.ت » pour DT ; « الدفع عند التسليم » pour « à la livraison »",
  "roles.stores.cta": "« وثّق متجري » (fais vérifier ma boutique)",
  "roles.delivery.title": "« توصيل لم يسر كما يجب » pour « qui s'est mal passée »",
  "roles.delivery.text": "« عمّال التوصيل لا يُكشفون أبدًا » (livreurs jamais exposés)",
  "auth.code.resendIn": "abréviation « ث » pour secondes dans un compte à rebours",
  "auth.phone.hint": "« أو مع +216 »",
  "auth.profile.text": "« يمكن تغييرهما في أيّ وقت »",
  "assistant.online": "« متصل » (en ligne)",
  "assistant.greeting": "« تحتاج مساعدة؟ أجيبك بالدارجة أو الفرنسية أو العربية. »",
};

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function flatten(obj, prefix = "", acc = new Map()) {
  for (const [key, value] of Object.entries(obj)) {
    if (!prefix && key.startsWith("_")) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (isObject(value)) flatten(value, path, acc);
    else acc.set(path, value);
  }
  return acc;
}

const flat = {};
for (const locale of locales) {
  flat[locale] = flatten(JSON.parse(readFileSync(join(messagesDir, `${locale}.json`), "utf8")));
}
const keys = [...new Set(locales.flatMap((l) => [...flat[l].keys()]))].sort((a, b) => {
  // keep the fr.json order for the namespaces, alphabetical inside
  const na = a.split(".")[0];
  const nb = b.split(".")[0];
  if (na !== nb) return namespaceOrder(na) - namespaceOrder(nb);
  return a.localeCompare(b, "fr");
});

function namespaceOrder(ns) {
  const order = Object.keys(JSON.parse(readFileSync(join(messagesDir, "fr.json"), "utf8")));
  const i = order.indexOf(ns);
  return i === -1 ? order.length : i;
}

const harmonised = new Map();
if (process.argv[2]) {
  for (const entry of JSON.parse(readFileSync(resolve(process.argv[2]), "utf8"))) {
    harmonised.set(entry.key, entry);
  }
}

const cell = (v) =>
  v === undefined
    ? "**(manquant)**"
    : String(v).replaceAll("|", "\\|").replaceAll("\n", " ").replaceAll("`", "\\`");

function autoFlags(key) {
  const ar = flat.ar.get(key);
  const fr = flat.fr.get(key);
  const flags = [];
  if (typeof ar === "string") {
    if (/[→≥≤]/.test(ar))
      flags.push("flèche ou signe ≥ dans une phrase RTL : vérifier le sens à l'écran");
    if (ar === fr && /[a-zà-ÿ]{4,}/i.test(fr) && !/^[\p{L}\p{N}]+(\.[\p{L}\p{N}]+)+/u.test(fr)) {
      flags.push("identique au français : volontaire ?");
    }
  }
  if (locales.some((l) => !flat[l].has(key))) flags.push("clé absente d'un fichier");
  return flags;
}

const lines = [];
lines.push("# Traductions à relire — TrustLinkTN (web)");
lines.push("");
lines.push(
  "Généré par `node scripts/translations-review.mjs` (dans `frontend/`) à partir de " +
    "`frontend/messages/{fr,ar,en}.json`. Le français vient du dessin approuvé " +
    "(`docs/design/landing-desktop.dc.html`) ; l'arabe est en arabe standard moderne avec une " +
    "touche tunisienne légère ; l'anglais est court et naturel. La ligne derja « ثبّت قبل ما تحصل » " +
    "ne change jamais.",
);
lines.push("");
lines.push(
  "Colonne **à vérifier** : ce que le relecteur arabophone doit confirmer (vide = rien à signaler).",
);
lines.push("");
lines.push("## Glossaire arabe (un mot par notion)");
lines.push("");
lines.push("| Notion | FR | AR | EN |");
lines.push("|---|---|---|---|");
for (const [notion, fr, ar, en] of [
  ["scanner (une boutique)", "scanner / scan", "فحص / افحص", "scan"],
  ["examiner (un modérateur)", "examiner / examen", "مراجعة / قيد المراجعة", "review"],
  ["vérifié (boutique, propriétaire)", "vérifié", "موثَّق", "verified"],
  ["vérifier (un numéro)", "vérifier", "تحقّق", "check"],
  ["signalement", "signalement", "تبليغ", "report"],
  ["réclamation (dossier)", "réclamation", "شكوى", "claim"],
  ["preuve(s)", "preuve", "دليل / أدلّة", "evidence"],
  ["modérateur", "modérateur", "مشرف", "moderator"],
  ["boutique", "boutique", "متجر", "store"],
  ["acheteur", "acheteur", "مشترٍ", "buyer"],
  ["niveau Corroborés", "Corroborés", "مؤكَّدة", "Corroborated"],
  ["niveau Contesté", "Contesté", "متنازَع عليه", "Disputed"],
  ["niveau Résolu à l'amiable", "Résolu à l'amiable", "مسوّى بالتراضي", "Resolved by agreement"],
  [
    "En examen / En examen final",
    "En examen",
    "قيد المراجعة / قيد المراجعة النهائية",
    "Under review / Under final review",
  ],
  ["livraison / livreur", "livraison / livreur", "توصيل / عامل توصيل", "delivery / delivery agent"],
  ["faits seulement", "faits seulement", "وقائع فقط", "facts only"],
  ["étiquette (jamais)", "étiquette", "تصنيف", "label"],
]) {
  lines.push(`| ${notion} | ${fr} | ${ar} | ${en} |`);
}
lines.push("");
lines.push("## Points à décider (pas seulement de la traduction)");
lines.push("");
lines.push(
  "- `levels.legend.noLabel` (décidé) : le dessin affichait le mot « arnaqueur » " +
    "(« نصّاب », “scammer”) pour dire qu'il n'existe pas sur le site ; la règle « jamais d'étiquette » " +
    "et le test e2e `expectNoLabels` le refusent, sans exception. Texte retenu : " +
    "« Aucune étiquette sur ce site : des faits, jamais un jugement. » / " +
    "« لا تصنيفات على هذا الموقع: وقائع، لا أحكام. » / “No labels on this site: facts, never a judgement.” " +
    "(cf. `docs/decisions.md`, Frontend design).",
);
lines.push(
  "- `levels.badge` (à valider) : le dessin citait « de confiance » (“trusted”, «موثوق») pour dire " +
    "que le badge ne veut pas dire cela ; ce mot est sur la liste « jamais affiché » (api map 2.7), " +
    "même règle que pour « arnaqueur ». Texte proposé : « Badge « Propriétaire vérifié » à part — un " +
    "fait, pas un avis sur la boutique » / «شارة «مالك موثَّق» على حدة — واقعة، لا رأي في المتجر» / " +
    "“Owner verified” badge kept apart — a fact, not an opinion on the store " +
    "(cf. `docs/decisions.md`, Frontend design).",
);
lines.push(
  "- `console.errors.rateLimited.detail` (décidé) : plus de chiffre dans la phrase. La limite est le " +
    "réglage admin `store_lookups_per_ip_per_hour` et la réponse 429 ne la renvoie pas : un nombre " +
    "écrit en dur serait invérifiable. Le délai d'attente, lui, est un fait : la réponse 429 donne " +
    "`retry_after_seconds` (et l'en-tête `Retry-After`), la console fait le compte à rebours, en " +
    "minutes au-delà de 60 s (`console.errors.rateLimited.textMinutes`, " +
    "`console.errors.retryInMinutes`), puis en secondes.",
);
lines.push(
  "- Le signe « ≥ » et les flèches « → » sont inversés en écriture RTL : l'arabe écrit « 2 أو أكثر » " +
    "et utilise « ← » ; vérifier le rendu de la carte des niveaux en `/ar` (miroir ou non).",
);
lines.push(
  "- Les nombres restent en chiffres occidentaux (usage courant en Tunisie) ; « DT » devient « د.ت ».",
);
lines.push("");

let currentNs = null;
let flagged = 0;
for (const key of keys) {
  const ns = key.split(".")[0];
  if (ns !== currentNs) {
    currentNs = ns;
    lines.push(`## \`${ns}\``);
    lines.push("");
    lines.push("| Clé | FR | AR | EN | à vérifier |");
    lines.push("|---|---|---|---|---|");
  }
  const notes = [];
  if (NOTES[key]) notes.push(NOTES[key]);
  notes.push(...autoFlags(key));
  const h = harmonised.get(key);
  if (h) notes.push(`harmonisé (${h.reasons.join(" ; ")}) — avant : « ${h.before} »`);
  if (notes.length) flagged++;
  lines.push(
    `| \`${key}\` | ${cell(flat.fr.get(key))} | ${cell(flat.ar.get(key))} | ${cell(flat.en.get(key))} | ${cell(notes.join(" · "))} |`,
  );
}
lines.push("");
lines.push(`_${keys.length} clés, ${flagged} lignes à vérifier._`);
lines.push("");

writeFileSync(output, lines.join("\n"), "utf8");
console.log(`${output}: ${keys.length} keys, ${flagged} flagged`);
