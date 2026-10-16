/**
 * The steps' pages (`data.ts`, shared with the phone app) as the website serves them. A path the
 * site sends on elsewhere is replaced by where it lands, so the guide knows when it has arrived
 * and never pushes a page it is already on: `/dashboard` opens on Aujourd'hui, `/communities` is
 * the home's communities view. Pure.
 */
import { dashboardHref, ROUTES } from "@/lib/routes";

export interface Place {
  /** Locale-free (`usePathname()` of `@/i18n`). */
  pathname: string;
  query: Record<string, string>;
}

const LANDS_ON: Record<string, string> = {
  [ROUTES.dashboard]: dashboardHref("today"),
  [ROUTES.communities]: `${ROUTES.home}?feed=community`,
};

/** A step that shows one view of its page: "Filmez vos colis" is Mes preuves › Mes envois. */
const VIEW_OF: Record<string, string> = {
  packing: `${ROUTES.proofs}?side=store`,
};

export function webPlace(path: string, step?: string): Place {
  const full = (step ? VIEW_OF[step] : undefined) ?? LANDS_ON[path] ?? path;
  const at = full.indexOf("?");
  if (at === -1) return { pathname: full, query: {} };
  return {
    pathname: full.slice(0, at),
    query: Object.fromEntries(new URLSearchParams(full.slice(at + 1))),
  };
}

/** The page shown is the step's: the same path and the same query (a filter of another view is
 * another page: `/home?feed=community` is not the disputes feed). */
export function isAt(place: Place, pathname: string, search: string): boolean {
  if (decodeURI(pathname) !== decodeURI(place.pathname)) return false;
  const here = new URLSearchParams(search);
  const keys = new Set([...here.keys(), ...Object.keys(place.query)]);
  for (const key of keys) if ((here.get(key) ?? null) !== (place.query[key] ?? null)) return false;
  return true;
}
