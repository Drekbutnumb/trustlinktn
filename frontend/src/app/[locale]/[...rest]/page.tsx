import { notFound } from "next/navigation";

/**
 * Any path under a valid locale that no route handles renders src/app/[locale]/not-found.tsx
 * with a real `404` status.
 *
 * The status only holds while nothing streams before this call: a `loading.tsx` (or a
 * `<Suspense>`) at the locale level wraps this page, flushes the shell as `200` and turns every
 * unknown URL into a soft 404 (Next.js: "404 for non-streamed responses"). So no
 * `src/app/[locale]/loading.tsx`: a route that wants an instant loading state adds its own
 * `loading.tsx` inside its own folder, below this catch-all. `e2e/landing.spec.ts` ("unknown
 * paths") guards the status code.
 */
export default function CatchAllPage() {
  notFound();
}
