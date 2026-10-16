// SYNCED FROM frontend/src/features/checkout-orders/../checkout/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Lists of the ordering page, as data (adding one is adding one item, with its words in
 * `messages/checkout.json`).
 */

/** Ready words for the delivery person (or typed; the usual guard applies on the server). */
export const NOTE_CHOICES = ["after17", "callFirst", "caretaker"] as const;

/** "Ce que la boutique verra" (step 3). */
export const SEES = ["number", "nameAddress", "reliability"] as const;
export const NEVER_SEES = ["email", "otherOrders", "disputes", "afterAccess"] as const;

/** The three rules under the recap (step 4). */
export const RULES = ["confirm24", "cancelFree", "nothingHere"] as const;

/** What happens next, after "Commande passée". */
export const NEXT_STEPS = ["confirms", "prepares", "calls", "received"] as const;
