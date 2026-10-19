import {
  EVERYWHERE_MODE,
  HASHTAG_IDEAS,
  HASHTAG_IDEAS_SHOWN,
  hoursPresets,
  LIMIT_FALLBACKS,
  MAP_FRAME,
  PRICED_PLANS,
  type HoursPresetId,
  type LimitName,
  type PricedPlan,
} from "./data";
import type {
  DeliveryDraft,
  DeliveryZone,
  SetupStep,
  ShopHours,
  StepKey,
  StepState,
  StoreReference,
} from "./types";

export function limitOf(reference: StoreReference, name: LimitName): number {
  const value = reference.limits?.[name];
  return typeof value === "number" && Number.isFinite(value) ? value : LIMIT_FALLBACKS[name];
}

export function stepStateOf(steps: readonly SetupStep[], key: StepKey): StepState {
  const step = steps.find((item) => item.key === key);
  if (!step?.done) return "todo";
  return step.skipped ? "skipped" : "done";
}

export type ProgressStage = "ready" | "start" | "early" | "half" | "last";

export function progressStage(done: number, total: number): ProgressStage {
  if (done >= total) return "ready";
  if (done <= 0) return "start";
  if (total - done === 1) return "last";
  if (done === 1) return "early";
  return "half";
}

export function charsMissing(text: string, min: number): number {
  const length = text.trim().length;
  return length === 0 ? 0 : Math.max(0, min - length);
}

const HASHTAG_MIN = 2;
const HASHTAG_MAX = 40;

export function normaliseHashtag(raw: string): string {
  const text = raw.normalize("NFKC").trim().replace(/^#+/, "").toLowerCase();
  return [...text].filter((c) => /[\p{L}\p{Nd}_]/u.test(c)).join("");
}

export type HashtagCheck =
  | { ok: true; tag: string }
  | {
      ok: false;
      problem:
        | "empty"
        | "duplicate"
        | "too_many_hashtags"
        | "hashtag_invalid"
        | "phone_number_not_allowed";
    };

export function checkHashtag(raw: string, current: readonly string[], max: number): HashtagCheck {
  const tag = normaliseHashtag(raw);
  if (!tag) return { ok: false, problem: "empty" };
  if (current.includes(tag)) return { ok: false, problem: "duplicate" };
  if (current.length >= max) return { ok: false, problem: "too_many_hashtags" };
  if (/\p{Nd}{6,}/u.test(tag)) return { ok: false, problem: "phone_number_not_allowed" };
  if (tag.length < HASHTAG_MIN || tag.length > HASHTAG_MAX || !/\p{L}/u.test(tag)) {
    return { ok: false, problem: "hashtag_invalid" };
  }
  return { ok: true, tag };
}

export function hashtagIdeas(categories: readonly string[], current: readonly string[]): string[] {
  const match = Object.keys(HASHTAG_IDEAS.byCategory).find((code) => categories.includes(code));
  const list = match ? HASHTAG_IDEAS.byCategory[match] : HASHTAG_IDEAS.other;
  return list.filter((tag) => !current.includes(tag)).slice(0, HASHTAG_IDEAS_SHOWN);
}

const MAPS_URL_MAX = 2000;
const GOOGLE_HOST = /^(?:www\.|maps\.)?google\.(?:[a-z]{2,3}\.)?[a-z]{2,3}$/;
const MAPS_PATH = /^\/maps(?:[/@]|$)/;
const BARE_MAPS = /^(?:maps\.app\.goo\.gl|(?:www\.)?goo\.gl|(?:www\.|maps\.)?google\.[a-z.]+)\//i;

export function normaliseMapsLink(text: string): string {
  const url = text.trim();
  return BARE_MAPS.test(url) ? `https://${url}` : url;
}

export function isMapsLink(url: string): boolean {
  if (!url || url.length > MAPS_URL_MAX || /\s/.test(url)) return false;
  let parts: URL;
  try {
    parts = new URL(url);
  } catch {
    return false;
  }
  if (parts.protocol !== "https:" || parts.username || parts.password) return false;
  if (parts.port !== "" && parts.port !== "443") return false;
  const host = parts.hostname.toLowerCase();
  if (host === "maps.app.goo.gl") return parts.pathname.length > 1;
  if (host === "goo.gl" || host === "www.goo.gl" || GOOGLE_HOST.test(host)) {
    return MAPS_PATH.test(parts.pathname);
  }
  return false;
}

export type MapsState = "empty" | "ok" | "bad";

export function mapsStateOf(text: string): MapsState {
  if (!text.trim()) return "empty";
  return isMapsLink(normaliseMapsLink(text)) ? "ok" : "bad";
}

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

function hoursKey(hours: ShopHours): string {
  const days = DAYS.filter((day) => (hours.days?.[day]?.length ?? 0) > 0).map((day) => [
    day,
    hours.days[day],
  ]);
  return JSON.stringify({ days, appointment: hours.appointment === true });
}

export function hoursPresetOf(hours: ShopHours | null | undefined): HoursPresetId | null {
  if (!hours) return null;
  const key = hoursKey(hours);
  return hoursPresets.find((preset) => hoursKey(preset.hours) === key)?.id ?? null;
}

export function hoursOfPreset(id: HoursPresetId): ShopHours {
  const preset = hoursPresets.find((item) => item.id === id);
  if (!preset) throw new Error(`unknown hours preset: ${id}`);
  return { days: { ...preset.hours.days }, appointment: preset.hours.appointment };
}

export function feeNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function parseFeeInput(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  if (!/^\d{1,4}(?:\.\d{1,3})?$/.test(clean)) return null;
  return Number(clean);
}

export function formatFee(value: number, locale: string): string {
  return new Intl.NumberFormat(`${locale}-u-nu-latn`, { maximumFractionDigits: 3 }).format(value);
}

export function isPricedPlan(code: string | null | undefined): code is PricedPlan {
  return (PRICED_PLANS as readonly string[]).includes(code ?? "");
}

export function planFees(
  delivery: DeliveryDraft,
  reference: StoreReference,
): { flat: number; south: number } {
  return {
    flat: feeNumber(delivery.flat_fee) ?? limitOf(reference, "default_flat_fee"),
    south: feeNumber(delivery.south_fee) ?? limitOf(reference, "default_south_fee"),
  };
}

export function withPlan(
  delivery: DeliveryDraft,
  plan: string,
  reference: StoreReference,
): DeliveryDraft {
  const fees = planFees(delivery, reference);
  if (plan === "flat") return { ...delivery, fee_plan: plan, flat_fee: fees.flat };
  if (plan === "flat_south") {
    return { ...delivery, fee_plan: plan, flat_fee: fees.flat, south_fee: fees.south };
  }
  return { ...delivery, fee_plan: plan, zones: zonesToStart(delivery, reference) };
}

export function zonesToStart(delivery: DeliveryDraft, reference: StoreReference): DeliveryZone[] {
  if (delivery.zones.length > 0) return delivery.zones;
  const fees = planFees(delivery, reference);
  const south = delivery.fee_plan === "flat_south" ? fees.south : fees.flat;
  return reference.governorates.map((gov) => ({
    governorate: gov.code,
    served: true,
    fee: gov.region === "south" ? south : fees.flat,
    delay_days: null,
  }));
}

export function withZoneServed(
  delivery: DeliveryDraft,
  code: string,
  served: boolean,
  reference: StoreReference,
): DeliveryDraft {
  const zones = delivery.zones.some((zone) => zone.governorate === code)
    ? delivery.zones.map((zone) => (zone.governorate === code ? { ...zone, served } : zone))
    : [
        ...delivery.zones,
        { governorate: code, served, fee: planFees(delivery, reference).flat, delay_days: null },
      ];
  return { ...delivery, zones };
}

export function withZoneFee(delivery: DeliveryDraft, code: string, fee: number): DeliveryDraft {
  return {
    ...delivery,
    zones: delivery.zones.map((zone) => (zone.governorate === code ? { ...zone, fee } : zone)),
  };
}

export function withMode(
  delivery: DeliveryDraft,
  code: string,
  on: boolean,
  order: readonly string[],
): DeliveryDraft {
  const set = new Set(delivery.modes);
  if (on) set.add(code);
  else set.delete(code);
  return { ...delivery, modes: order.filter((mode) => set.has(mode)) };
}

export function dotLook(code: string, delivery: DeliveryDraft): "from" | "served" | "off" {
  if (delivery.ships_from === code) return "from";
  return delivery.modes.includes(EVERYWHERE_MODE) ? "served" : "off";
}

export function dotPosition(lat: number, lng: number): { left: number; top: number } {
  const f = MAP_FRAME;
  const left = f.x0 + ((lng - f.lngMin) / f.lngSpan) * f.width;
  const top = f.y0 + ((f.latMax - lat) / f.latSpan) * f.height;
  return { left: Math.round(left * 10) / 10, top: Math.round(top * 10) / 10 };
}
