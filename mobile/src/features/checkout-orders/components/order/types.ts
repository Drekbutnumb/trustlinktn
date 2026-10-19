import type { ReactNode } from "react";

import type { useTranslations } from "@/lib/i18n";

import type { MyOrder, StoreOrder } from "../../orders/api";
import type { OrderView } from "../../orders/flow";
import type { ClaimAbout } from "../../orders/rules";

export type Order = MyOrder | StoreOrder;
export type FullOrder = MyOrder & StoreOrder;

export type SheetId =
  null | "decline" | "back" | "cancel" | "another" | "otherDay" | "review" | "fixTracking";

export interface OrderDeps {
  o: FullOrder;
  view: OrderView;
  busy: boolean;
  offline: boolean;
  act: (run: () => Promise<unknown>, after?: () => void) => Promise<void>;
  toClaim: (run: () => Promise<unknown>, about: ClaimAbout) => void;
  openSheet: (sheet: SheetId) => void;
}

export interface TodoParts {
  body: ReactNode;
  actions?: ReactNode;
}

export interface TodoWords {
  t: ReturnType<typeof useTranslations<"orders">>;
  leftWords: (left: { hours: number; minutes: number }) => string;
  now: number;
}
