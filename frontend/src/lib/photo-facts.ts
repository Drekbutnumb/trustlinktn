/**
 * A photo's fact (store-post and product photos): where else this exact photo was seen, as the API
 * says it (`MediaFactsOut`). A fact, never a verdict: "registered as original by @chic.store.demo",
 * "seen earlier at @…". Pure; each page words it in its own namespace.
 */

export interface PhotoMatch {
  platform: string;
  handle?: string | null;
  url: string;
}

export interface PhotoFacts {
  registered_original_of?: PhotoMatch | null;
  seen_earlier_on?: PhotoMatch | null;
}

export interface PhotoFact {
  kind: "originalOf" | "seenEarlier";
  /** "@chic.store.demo", or the page's link when it has no handle. */
  store: string;
  /** The other store's page. */
  url: string;
}

/** The photo's fact to show (the registered original first), or `null`. */
export function photoFactOf(facts: PhotoFacts | null | undefined): PhotoFact | null {
  const match = facts?.registered_original_of ?? facts?.seen_earlier_on ?? null;
  if (!match) return null;
  return {
    kind: facts?.registered_original_of ? "originalOf" : "seenEarlier",
    store: match.handle ? `@${match.handle}` : match.url,
    url: match.url,
  };
}

/** The facts of several photos, one line each, the same fact once. */
export function photoFactsOf(media: readonly { facts?: PhotoFacts | null }[]): PhotoFact[] {
  const seen = new Set<string>();
  const out: PhotoFact[] = [];
  for (const m of media) {
    const fact = photoFactOf(m.facts);
    if (!fact) continue;
    const key = `${fact.kind}:${fact.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(fact);
  }
  return out;
}
