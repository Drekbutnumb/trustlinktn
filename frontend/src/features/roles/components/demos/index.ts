import type { ComponentType } from "react";

import { BuyerDemo } from "./BuyerDemo";
import { DeliveryDemo } from "./DeliveryDemo";
import { StoreDemo } from "./StoreDemo";
import type { RoleId } from "../../data";

export const ROLE_DEMOS: Record<RoleId, ComponentType> = {
  buyers: BuyerDemo,
  stores: StoreDemo,
  delivery: DeliveryDemo,
};
