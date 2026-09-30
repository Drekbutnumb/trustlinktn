import type { ComponentType } from "react";

import { BuyerDemo } from "./BuyerDemo";
import { DeliveryDemo } from "./DeliveryDemo";
import { StoreDemo } from "./StoreDemo";
import type { RoleId } from "../../data";

/** One mini demo per role (a new role in data.ts needs its demo here: TypeScript enforces it). */
export const ROLE_DEMOS: Record<RoleId, ComponentType> = {
  buyers: BuyerDemo,
  stores: StoreDemo,
  delivery: DeliveryDemo,
};
