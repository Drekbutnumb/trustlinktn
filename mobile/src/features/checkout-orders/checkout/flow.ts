import { totalOf } from "@/lib/money";

import type { Basket, BasketGroup, PlaceOrder } from "./api";
import {
  defaultMode,
  missingOf,
  slipFilled,
  stepReady,
  STEPS,
  type CheckoutState,
  type Missing,
  type Step,
} from "./rules";

export const NOTE_MAX = 160;
const DAY = 86_400_000;

export interface DeliveryMode {
  code: string;
  fee: string | null;
  delivered: boolean | null;
  delay_days: number | null;
}

export interface CheckoutForm {
  open: Step | null;
  picked: string | null;
  governorate: string | null;
  city: string;
  address: string;
  recipient: string;
  phone2: string;
  note: string;
  consent: boolean;
  commitment: boolean;
}

export type TextField = "city" | "address" | "recipient" | "phone2" | "note";

export type CheckoutAction =
  | { type: "open"; step: Step | null }
  | { type: "loaded"; step: Step }
  | { type: "mode"; code: string }
  | { type: "governorate"; code: string | null }
  | { type: "text"; field: TextField; value: string }
  | { type: "consent"; on: boolean }
  | { type: "commitment"; on: boolean };

export function initialForm(governorate: string | null = null): CheckoutForm {
  return {
    open: null,
    picked: null,
    governorate,
    city: "",
    address: "",
    recipient: "",
    phone2: "",
    note: "",
    consent: false,
    commitment: false,
  };
}

export function checkoutReducer(form: CheckoutForm, action: CheckoutAction): CheckoutForm {
  switch (action.type) {
    case "open":
      return { ...form, open: action.step };
    case "loaded":
      return form.open ? form : { ...form, open: action.step };
    case "mode":
      return { ...form, picked: action.code };
    case "governorate":
      return { ...form, governorate: action.code };
    case "text":
      return {
        ...form,
        [action.field]: action.field === "note" ? action.value.slice(0, NOTE_MAX) : action.value,
      };
    case "consent":
      return { ...form, consent: action.on };
    case "commitment":
      return { ...form, commitment: action.on };
  }
}

export function pickGroup(
  basket: Basket | null,
  storeId: string | null | undefined,
): BasketGroup | null {
  if (!basket) return null;
  return basket.groups.find((g) => g.store.profile_id === storeId) ?? basket.groups[0] ?? null;
}

export function firstStep(group: BasketGroup | null): Step {
  const ready = !!group && group.lines.every((l) => l.missing_options.length === 0 && l.in_stock);
  return ready ? "delivery" : "product";
}

export function nextStepOf(step: Step): Step | null {
  return STEPS[STEPS.indexOf(step) + 1] ?? null;
}

export function modeUsable(m: Pick<DeliveryMode, "code" | "delivered">, gov: string | null) {
  return m.code === "pickup" || !gov || !!m.delivered;
}

export function modeKey(code: string): "carrier" | "own" | "pickup" {
  return code === "pickup" ? "pickup" : code === "own" ? "own" : "carrier";
}

export function storeOff(group: Pick<BasketGroup, "blocked">): boolean {
  return group.blocked === "store_paused" || group.blocked === "store_closed";
}

export function groupBlocked(group: Pick<BasketGroup, "blocked">): boolean {
  return group.blocked === "first_order_pending" || storeOff(group);
}

export function articleCount(group: Pick<BasketGroup, "lines">): number {
  return group.lines.reduce((n, l) => n + l.quantity, 0);
}

export function expectedDay(now: number, delayDays: number | null | undefined): Date | null {
  return delayDays === null || delayDays === undefined ? null : new Date(now + delayDays * DAY);
}

export function addableProducts<
  P extends { id: string; sold_out?: boolean | null; orderable?: boolean | null },
>(list: readonly P[], inOrder: readonly string[]): P[] {
  const already = new Set(inOrder);
  return list.filter((p) => !already.has(p.id) && !p.sold_out && p.orderable !== false);
}

export function modesOf(group: BasketGroup | null): DeliveryMode[] {
  return (group?.modes ?? []) as DeliveryMode[];
}

export interface CheckoutView {
  modes: DeliveryMode[];
  mode: string | null;
  chosen: DeliveryMode | null;
  state: CheckoutState;
  step: Step;
  next: Step | null;
  fee: string | null;
  total: number | null;
  filled: number;
  missing: Missing | null;
  expected: Date | null;
  firstOrder: boolean;
  off: boolean;
  blocked: boolean;
  canContinue: boolean;
  canConfirm: boolean;
}

export function checkoutView(
  form: CheckoutForm,
  group: BasketGroup | null,
  now: number,
): CheckoutView {
  const modes = modesOf(group);
  const mode = form.picked ?? defaultMode(modes);
  const chosen = modes.find((m) => m.code === mode) ?? null;
  const state: CheckoutState = {
    lines: (group?.lines ?? []).map((l) => ({
      optionsComplete: l.missing_options.length === 0,
      quantity: l.quantity,
      inStock: l.in_stock,
    })),
    mode,
    governorate: form.governorate,
    city: form.city,
    address: form.address,
    recipient: form.recipient,
    delivered: mode === "pickup" || !!chosen?.delivered,
    consent: form.consent,
    commitment: form.commitment,
  };
  const step = form.open ?? "product";
  const fee = mode === "pickup" ? "0" : (chosen?.fee ?? null);
  const firstOrder = group?.blocked === "first_order_pending";
  const off = group ? storeOff(group) : false;
  return {
    modes,
    mode,
    chosen,
    state,
    step,
    next: nextStepOf(step),
    fee,
    total: totalOf(group?.subtotal ?? null, fee),
    filled: slipFilled(state),
    missing: missingOf(step, state),
    expected: expectedDay(now, chosen?.delay_days),
    firstOrder,
    off,
    blocked: firstOrder || off,
    canContinue: stepReady(step, state),
    canConfirm: stepReady("confirm", state),
  };
}

export function orderOf(form: CheckoutForm, group: BasketGroup, mode: string | null): PlaceOrder {
  return {
    store_profile_id: group.store.profile_id,
    lines: group.lines.map((l) => ({
      product_id: l.product.id,
      options: (l.options ?? {}) as Record<string, string>,
      quantity: l.quantity,
    })),
    delivery: {
      mode: mode ?? "carrier",
      governorate: mode === "pickup" ? null : form.governorate,
      city: form.city,
      address: form.address,
      recipient: form.recipient,
      phone2: form.phone2 || null,
      note: form.note || null,
    },
    consent: form.consent,
    commitment: form.commitment,
    basket_line_ids: group.lines.map((l) => l.id),
  };
}

export interface SlipTo {
  recipient: string;
  place: string;
}

export function slipTo(form: CheckoutForm, govName: string | null): SlipTo | null {
  if (!form.recipient && !form.address && !form.city) return null;
  return {
    recipient: form.recipient,
    place: [form.city, govName ?? ""].filter(Boolean).join(", "),
  };
}
