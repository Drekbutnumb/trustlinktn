import type { Dispatch } from "react";

import type { useTheme } from "@/theme";

import type { Basket, BasketGroup } from "../../checkout/api";
import type { CheckoutAction, CheckoutForm, CheckoutView } from "../../checkout/flow";
import type { Step } from "../../checkout/rules";
import type { Names } from "../../refs";

export type Axis = {
  code: string;
  values: { code: string; hex?: string | null; in_stock: boolean }[];
};

export interface CheckoutCtx {
  group: BasketGroup;
  basket: Basket | null;
  form: CheckoutForm;
  dispatch: Dispatch<CheckoutAction>;
  view: CheckoutView;
  dayWord: string;
  govName: string | null;
  name: (n: Names | undefined, code: string) => string;
  value: (axis: string, code: string) => string;
  summaryOf: (s: Step) => string;
}

type Theme = ReturnType<typeof useTheme>;

export const box = (theme: Theme) => ({
  gap: 8,
  padding: 12,
  borderRadius: theme.radii.lg,
  borderWidth: 1,
  borderColor: theme.colors.line,
});

export const warnBox = (theme: Theme) => ({
  padding: 12,
  borderRadius: theme.radii.lg,
  borderWidth: 1,
  borderColor: theme.colors.warnText,
  backgroundColor: theme.colors.warnBg,
});
