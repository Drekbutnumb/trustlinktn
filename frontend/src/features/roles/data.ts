import type { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import type { IconName } from "@/components/ui";
import type { Link } from "@/i18n/navigation";
import { DEMO_NUMBERS } from "@/lib/demo";
import { ROUTES } from "@/lib/routes";

export type RolesMessageKey = Parameters<ReturnType<typeof useTranslations<"roles">>>[0];

export type RoleHref = ComponentProps<typeof Link>["href"];

export type RoleId = "buyers" | "stores" | "delivery";

export interface RoleDefinition {
  id: RoleId;
  icon: IconName;
  href: RoleHref;
  signedInHref?: RoleHref;
  noteKey?: RolesMessageKey;
}

export const ROLE_ROUTES = {
  checkNumber: { pathname: ROUTES.signIn, query: { next: ROUTES.landing } },
  storeVerification: ROUTES.setup,
  deliveryCompanies: ROUTES.delivery,
} as const satisfies Record<string, RoleHref>;

export const ROLE_DEMO_FACTS = {
  buyers: {
    chatNumber: "+216 50 610 201",
  },
  stores: {
    buyerNumber: DEMO_NUMBERS.buyerWithRefusals,
    watermark: "TL-7F3K9",
    refusedParcels: 2,
    differentStores: 2,
    deliveredOrders: 3,
  },
  delivery: {
    company: "ColisExpress",
    orderedOn: "12/09",
    markedDeliveredOn: "15/09",
  },
} as const;

export const ROLES: readonly RoleDefinition[] = [
  {
    id: "buyers",
    icon: "user",
    href: ROLE_ROUTES.checkNumber,
    signedInHref: ROUTES.check,
  },
  {
    id: "stores",
    icon: "store",
    href: ROLE_ROUTES.storeVerification,
  },
  {
    id: "delivery",
    icon: "truck",
    href: ROLE_ROUTES.deliveryCompanies,
    noteKey: "delivery.note",
  },
];
