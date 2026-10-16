/**
 * The phone's own small rules for the new-store page (`/setup`). Everything the website already
 * decides lives in `./web/*` (synced from frontend/src/features/setup); this file only adds what
 * the phone needs on top: absolute picture URLs, the store's tint as theme colours, a platform's
 * name, the step summaries without next-intl, the rate-limit countdown. Pure, tested in
 * `__tests__/logic.test.ts`.
 */
import type { Reference } from "@/lib/api";
import { apiOrigin } from "@/lib/config";
import { ROUTES } from "@/lib/routes";

import { DESCRIBED_MODES, type DescribedMode, type PricedPlan } from "./web/components/steps/data";
import { formatFee, isPricedPlan, planFees, stepStateOf } from "./web/components/steps/rules";
import type {
  DeliveryDraft,
  DetailsDraft,
  SetupStep,
  StepKey,
  StoreReference,
} from "./web/components/steps/types";
import { ERROR_LINES, type ErrorLine } from "./web/components/window/data";
import { DEFAULT_TINT, labelOf, type ChipState, type HeroState } from "./web/data";

/* ---------- pictures ---------- */

/** A picture's URL as the phone can load it (the API may give a path: "/api/v1/media/..."). */
export function absUrl(
  url: string | null | undefined,
  origin: string = apiOrigin(),
): string | null {
  if (!url) return null;
  if (/^(https?:|data:|blob:|file:)/i.test(url)) return url;
  return `${origin.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`;
}

/* ---------- the store's tint ---------- */

/** The token names of a tint code (`sable` -> `tintSable`, `tintSableDeep`). */
export function tintTokenNames(code: string | null | undefined): { light: string; deep: string } {
  const clean = code && /^[a-z]+$/.test(code) ? code : DEFAULT_TINT;
  const cap = clean.charAt(0).toUpperCase() + clean.slice(1);
  return { light: `tint${cap}`, deep: `tint${cap}Deep` };
}

export interface TintColors {
  /** The deep tint: awnings, the logo's ground, a picked card's bar (website `--st`). */
  st: string;
  /** The tint as text or a light mark: the light tint on dark, the deep one on light (`--stx`). */
  stx: string;
  /** The light tint (a swatch's first stop). */
  light: string;
}

/**
 * A tint code as colours of the theme (an unknown code falls back to the default tint). On the
 * light theme the tint as text is the deep tint brought 20 % towards the text colour, as the
 * website does, so every tint reads on the page.
 */
export function tintColors(
  code: string | null | undefined,
  colors: Readonly<Record<string, string>>,
  mode: "dark" | "light",
): TintColors {
  let names = tintTokenNames(code);
  if (!(names.light in colors) || !(names.deep in colors)) names = tintTokenNames(DEFAULT_TINT);
  const light = colors[names.light];
  const deep = colors[names.deep];
  return {
    st: deep,
    light,
    stx: mode === "dark" ? light : mixHex(deep, colors.text ?? deep, 0.8),
  };
}

/** `a` and `b` (#rrggbb) mixed: `weight` of `a`. Anything else comes back as `a`. */
export function mixHex(a: string, b: string, weight: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return a;
  const w = Math.min(1, Math.max(0, weight));
  const out = pa.map((v, i) => Math.round(v * w + pb[i] * (1 - w)));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/* ---------- names and tones ---------- */

/** A platform code as people know it: the reference's word in the locale, its name, the code. */
export function platformName(
  reference: Pick<Reference, "platforms"> | null | undefined,
  code: string | null | undefined,
  locale: string,
): string {
  if (!code) return "";
  const row = reference?.platforms?.find((p) => p.code === code);
  const words = row?.names as Record<string, string | null | undefined> | undefined;
  const word = words?.[locale]?.trim();
  if (word) return word;
  if (row?.name) return row.name;
  return code.charAt(0).toUpperCase() + code.slice(1);
}

/** The colour token of the header chip (website `CHIP_TONE`: green, blue, warn). */
export function chipToneOf(chip: ChipState): "green" | "stepBlue" | "warnText" {
  if (chip === "open") return "green";
  if (chip === "preparing") return "stepBlue";
  return "warnText";
}

/** The locked hero's colour (`--tc`): blue while a moderator looks, warn otherwise. */
export function heroToneOf(state: HeroState): "stepBlue" | "warnText" {
  return state === "review" ? "stepBlue" : "warnText";
}

/** "Lever le rideau" refused: the codes the page words (`setup.errors.<key>`). */
export function openErrorKey(
  code: string,
): "setupIncomplete" | "alreadyOpen" | "notVerified" | "generic" {
  if (code === "setup_incomplete") return "setupIncomplete";
  if (code === "already_open") return "alreadyOpen";
  if (code === "store_not_verified") return "notVerified";
  return "generic";
}

/* ---------- step summaries (website summaries.ts, without next-intl) ---------- */

export interface SummaryWords {
  /** "depuis {place}" */
  from: (place: string) => string;
  /** "votre règle" */
  ownRule: string;
  /** "un transporteur", "vous-même", "retrait" */
  modeShort: (code: DescribedMode) => string;
  /** "7 DT partout", "7 DT, 9 DT au Sud" */
  plan: (code: PricedPlan, fee: string, south: string) => string;
}

const DOT = " · ";

function isDescribedMode(code: string): code is DescribedMode {
  return (DESCRIBED_MODES as readonly string[]).includes(code);
}

/** The fee plan's words ("7 DT partout"), shared by the delivery step and its summary. */
export function feePlanLabel(
  code: string,
  delivery: DeliveryDraft,
  reference: StoreReference,
  locale: string,
  words: Pick<SummaryWords, "plan">,
): string {
  if (isPricedPlan(code)) {
    const fees = planFees(delivery, reference);
    return words.plan(code, formatFee(fees.flat, locale), formatFee(fees.south, locale));
  }
  const plan = reference.fee_plans.find((item) => item.code === code);
  return plan ? labelOf(plan.name, locale) : code;
}

/** A delivery mode in a few words ("un transporteur", "retrait"). */
export function modeShortLabel(
  code: string,
  reference: StoreReference,
  locale: string,
  words: Pick<SummaryWords, "modeShort">,
): string {
  if (isDescribedMode(code)) return words.modeShort(code);
  const mode = reference.delivery_modes.find((item) => item.code === code);
  return mode ? labelOf(mode.name, locale).toLowerCase() : code;
}

/** The line under a step once it is done (what was chosen); null while it is to do. */
export function stepSummaries(
  input: {
    details: DetailsDraft;
    delivery: DeliveryDraft;
    reference: StoreReference;
    steps: readonly SetupStep[];
  },
  locale: string,
  words: SummaryWords,
): Record<StepKey, string | null> {
  const { details, delivery, reference, steps } = input;
  const done = (key: StepKey) => stepStateOf(steps, key) === "done";

  const identity = () => {
    const type = reference.store_types.find((item) => item.code === details.store_type);
    const categories = reference.categories
      .filter((item) => details.categories.includes(item.code))
      .map((item) => labelOf(item.name, locale));
    return [type ? labelOf(type.name, locale) : "", categories.join(", "), details.tagline.trim()]
      .filter(Boolean)
      .join(DOT);
  };

  const shipping = () => {
    const from = reference.governorates.find((item) => item.code === delivery.ships_from);
    const modes = delivery.modes.map((code) => modeShortLabel(code, reference, locale, words));
    return [
      from ? words.from(labelOf(from.name, locale)) : "",
      modes.join(", "),
      delivery.fee_plan ? feePlanLabel(delivery.fee_plan, delivery, reference, locale, words) : "",
    ]
      .filter(Boolean)
      .join(DOT);
  };

  const returns = () => {
    const rule = reference.return_policies.find((item) => item.code === details.return_policy);
    return rule ? labelOf(rule.title, locale) : words.ownRule;
  };

  return {
    identity: done("identity") ? identity() || null : null,
    delivery: done("delivery") ? shipping() || null : null,
    returns: done("returns") ? returns() : null,
    first_product: null,
  };
}

/* ---------- the live copy of the page ---------- */

/** Which fee line the live copy shows (website LivePreview): `preview.fee`, `feeRange`, `feeByRegion`. */
export function previewFee(
  delivery: DeliveryDraft,
): { key: "fee" | "feeRange" | "feeByRegion"; fee: number | null; south: number | null } | null {
  const num = (v: unknown) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  if (delivery.fee_plan === "flat") return { key: "fee", fee: num(delivery.flat_fee), south: null };
  if (delivery.fee_plan === "flat_south") {
    return { key: "feeRange", fee: num(delivery.flat_fee), south: num(delivery.south_fee) };
  }
  return delivery.fee_plan ? { key: "feeByRegion", fee: null, south: null } : null;
}

/** A fee as the live copy writes it ("7", "7,5"), Latin digits. */
export function feeText(value: number | null, locale: string): string {
  return value === null ? "" : formatFee(value, locale);
}

/* ---------- the verification window ---------- */

/** A backend code as one of the window's error lines (website `ERROR_LINES`). */
export function errorLineOf(code: string): ErrorLine | "rate_limited" {
  if (code === "rate_limited") return "rate_limited";
  const lines: Record<string, ErrorLine> = ERROR_LINES;
  return lines[code] ?? "generic";
}

/** What is left of a rate limit, in the window's words: null once it has run out. */
export function retryLeft(
  retryUntil: number,
  now: number,
): { unit: "seconds" | "minutes"; n: number } | null {
  const seconds = Math.ceil((retryUntil - now) / 1000);
  if (seconds <= 0) return null;
  return seconds <= 60
    ? { unit: "seconds", n: seconds }
    : { unit: "minutes", n: Math.ceil(seconds / 60) };
}

/* ---------- the set-up card's error lines (website steps/parts.tsx) ---------- */

/** The error codes the steps have words for (`setup.steps.errors.<code>`); others say `unknown`. */
export const STEP_ERROR_CODES = [
  "unknown_code",
  "too_many_hashtags",
  "hashtag_invalid",
  "phone_number_not_allowed",
  "accusation_not_allowed",
  "maps_link_invalid",
  "fee_required",
  "zone_duplicate",
  "shop_hours_invalid",
  "return_policy_conflict",
  "name_too_long",
  "name_locked",
  "store_name_taken",
  "store_name_invalid",
  "store_name_required",
  "invalid_input",
  "media_not_found",
  "invalid_file_type",
  "file_too_large",
  "store_not_verified",
  "rate_limited",
  "network",
] as const;

export type StepErrorCode = (typeof STEP_ERROR_CODES)[number];

/** A code of the API (or of the page: "network") as one of the steps' error lines. */
export function stepErrorKey(code: string): StepErrorCode | "unknown" {
  if (code === "network_error") return "network";
  return (STEP_ERROR_CODES as readonly string[]).includes(code)
    ? (code as StepErrorCode)
    : "unknown";
}

/**
 * The fields a step shows its own error for (website SetupCard `SHOWN_FIELDS`); any other refused
 * field is said in the card's header.
 */
export const SHOWN_FIELDS: ReadonlySet<string> = new Set([
  "name",
  "tagline",
  "store_type",
  "categories",
  "hashtags",
  "has_shop",
  "shop_address",
  "shop_governorate",
  "shop_hours",
  "maps_url",
  "tint",
  "logo_media_id",
  "ships_from",
  "modes",
  "fee_plan",
  "flat_fee",
  "south_fee",
  "zones",
  "return_policy",
  "return_policy_text",
]);

/** The first refused field no step shows (or the network), for the card's header. */
export function otherErrorOf(errors: Readonly<Record<string, string | undefined>>): string | null {
  const found = Object.entries(errors).find(([field, code]) => code && !SHOWN_FIELDS.has(field));
  return found?.[1] ?? null;
}

/* ---------- the store's page, open ---------- */

/** The open store's page inside the app (`/stores/<slug>`) from the backend's link, else null. */
export function storePathOf(pageUrl: string | null | undefined): string | null {
  if (!pageUrl) return null;
  const m = /^(?:https?:\/\/[^/]+)?(\/stores\/[^?#\s]+)/i.exec(pageUrl.trim());
  return m ? m[1].replace(/\/+$/, "") : null;
}

/**
 * "Publier ma première annonce": the communities feed, writing as the store (the website's
 * `OPEN_LINKS.firstPost` is `/home?feed=community&compose=store`). On the phone that feed is the
 * Communautés tab, so the same ask is `/communities?compose=store` (the tab opens its composer).
 */
export const FIRST_POST_HREF = `${ROUTES.communities}?compose=store`;
