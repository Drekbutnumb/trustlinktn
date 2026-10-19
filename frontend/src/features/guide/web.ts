import { dashboardHref, ROUTES } from "@/lib/routes";

export interface Place {
  pathname: string;
  query: Record<string, string>;
}

const LANDS_ON: Record<string, string> = {
  [ROUTES.dashboard]: dashboardHref("today"),
  [ROUTES.communities]: `${ROUTES.home}?feed=community`,
};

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

export function isAt(place: Place, pathname: string, search: string): boolean {
  if (decodeURI(pathname) !== decodeURI(place.pathname)) return false;
  const here = new URLSearchParams(search);
  const keys = new Set([...here.keys(), ...Object.keys(place.query)]);
  for (const key of keys) if ((here.get(key) ?? null) !== (place.query[key] ?? null)) return false;
  return true;
}
