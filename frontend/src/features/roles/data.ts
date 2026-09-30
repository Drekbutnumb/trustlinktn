import type { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import type { IconName } from "@/components/ui";
import type { Link } from "@/i18n/navigation";
import { DEMO_NUMBERS } from "@/lib/demo";
import { ROUTES } from "@/lib/routes";

/**
 * The three role cards at the bottom of the landing page
 * (docs/design/landing-desktop.dc.html, the last <section> before the footer).
 *
 * Adding a role = adding one item here (+ its mini demo in components/demos and its
 * `roles.<id>.*` messages). Every string shown to the visitor comes from messages/*.json;
 * this file holds only the structure and the demo facts.
 */

/** Keys of the `roles` message namespace, typed from messages/fr.json (src/i18n/next-intl.d.ts). */
export type RolesMessageKey = Parameters<ReturnType<typeof useTranslations<"roles">>>[0];

/** Where a card's link may point (the i18n `Link` href: a path or a `{ pathname, query }` object). */
export type RoleHref = ComponentProps<typeof Link>["href"];

export type RoleId = "buyers" | "stores" | "delivery";

export interface RoleDefinition {
  id: RoleId;
  /** Icon of the eyebrow badge: a name of the shared table (`ICONS` in `@/components/ui`). */
  icon: IconName;
  /** Destination of the card's link (the whole card is clickable). */
  href: RoleHref;
  /** Destination once signed in, when it differs (optional). */
  signedInHref?: RoleHref;
  /**
   * Optional second line under the title (in the drawing only the delivery card has one).
   * A message key of the `roles` namespace, so a typo is a type error.
   */
  noteKey?: RolesMessageKey;
}

/**
 * Which route each card goes to. Paths are spelled once in `@/lib/routes` (`ROUTES`); none of
 * these pages exists yet (docs/frontend-architecture.md, section 15). When one is built the
 * cards need no change.
 */
export const ROLE_ROUTES = {
  /**
   * Checking a number needs an account (api map 5.8). Sign in, then come back to the
   * scanner on the landing page, which handles numbers once signed in.
   */
  checkNumber: { pathname: ROUTES.signIn, query: { next: ROUTES.home } },
  /** Store ownership verification, inside the account (api map 6.1). */
  storeVerification: ROUTES.storeVerification,
  /** Delivery companies (api map 3.2). */
  deliveryCompanies: ROUTES.delivery,
} as const satisfies Record<string, RoleHref>;

/**
 * Facts of the demo seed shown in the mini demos (backend/app/demo/personas.py:
 * `bestdeals_chat` = the chat number linked to the reported demo store, `buyer_problem` = the
 * buyer with two refused parcels; seed.py: the fictional carrier ColisExpress). Never a real
 * person or company.
 *
 * These are illustrations copied from the approved drawing, not API data: the full numbers and
 * the private buyer report would never reach a public page through the API (masked numbers,
 * seller→buyer facts only for verified stores; docs/frontend-api-map.md 2.7). That is why every
 * demo tile carries the "démo" tag (`components/demos/DemoTag`, message `common.demo`).
 */
export const ROLE_DEMO_FACTS = {
  buyers: {
    /** Number that writes to the buyer in the WhatsApp mini chat. */
    chatNumber: "+216 50 610 201",
  },
  stores: {
    /** Buyer number on the order card: the seed's `buyer_problem` (`@/lib/demo`). */
    buyerNumber: DEMO_NUMBERS.buyerWithRefusals,
    /** Watermark code printed on the buyer report. */
    watermark: "TL-7F3K9",
    refusedParcels: 2,
    differentStores: 2,
    deliveredOrders: 3,
  },
  delivery: {
    company: "ColisExpress",
    /** Storyline dates, day/month as the drawing prints them. */
    orderedOn: "12/09",
    markedDeliveredOn: "15/09",
  },
} as const;

export const ROLES: readonly RoleDefinition[] = [
  {
    id: "buyers",
    icon: "user",
    href: ROLE_ROUTES.checkNumber,
    signedInHref: ROUTES.checkNumber,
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
