import type { Dispatch } from "react";

import type { Basket, BasketGroup } from "../api";
import type { CheckoutAction, CheckoutForm, CheckoutView } from "../flow";
import type { Step } from "../rules";

export type Names = { fr: string; ar: string; en: string };
export type Gov = { code: string; name: Names };
export type Axis = {
  code: string;
  values: { code: string; hex?: string | null; in_stock: boolean }[];
};

export const GOV_KEY = "tl_market_gov";
export const INPUT =
  "h-10 w-full rounded-md border border-line bg-input px-3 text-[14px] text-text";

export interface CheckoutCtx {
  group: BasketGroup;
  basket: Basket | null;
  form: CheckoutForm;
  dispatch: Dispatch<CheckoutAction>;
  view: CheckoutView;
  dayWord: string;
  name: (n: Names | undefined, code: string) => string;
  value: (axis: string, code: string) => string;
  summaryOf: (s: Step) => string;
}
