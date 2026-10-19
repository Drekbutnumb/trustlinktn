import type { MyOrder, StoreOrder } from "../../api";
import type { OrderView } from "../../flow";
import type { ClaimAbout } from "../../rules";

export type Order = MyOrder | StoreOrder;
export type FullOrder = MyOrder & StoreOrder;

export interface OrderDeps {
  o: FullOrder;
  view: OrderView;
  busy: boolean;
  act: (run: () => Promise<unknown>) => Promise<void>;
  toClaim: (run: () => Promise<unknown>, about: ClaimAbout) => void;
  reload: () => void;
}

export const TODO_TITLE = "m-0 mt-1.5 font-display text-[19px] font-bold tracking-[-0.01em]";
export const TODO_TEXT = "m-0 mt-1 text-[14px] leading-[1.55] text-muted";

export function initials(name: string): string {
  const words = name.replace(/^@/, "").trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? "").slice(0, 2).toUpperCase();
}
