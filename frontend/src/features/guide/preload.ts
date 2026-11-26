"use client";

import { useLocale } from "next-intl";
import { useEffect, type RefObject } from "react";

import { getPathname, useRouter } from "@/i18n";

import { nextStep, stepPath, type GuideContext, type GuideStep } from "./data";
import { isAt, webPlace } from "./web";

export function usePreloadNext(
  steps: readonly GuideStep[],
  stepKey: string,
  ctx: GuideContext,
  shown: boolean,
  pathRef: RefObject<string>,
) {
  const router = useRouter();
  const locale = useLocale();
  const next = nextStep(steps, stepKey);
  const path = next ? stepPath(next, ctx) : null;
  const place = next && path ? webPlace(path, next.key) : null;
  const href = place ? `${place.pathname}?${new URLSearchParams(place.query).toString()}` : null;

  useEffect(() => {
    if (!shown || !place || !href) return;
    if (isAt(place, pathRef.current, window.location.search)) return;
    router.prefetch({ pathname: place.pathname, query: place.query });
    if (process.env.NODE_ENV === "development") {
      const url = getPathname({ href: place, locale });
      void fetch(url, { credentials: "same-origin" }).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- href stands for place
  }, [shown, href, locale, router]);
}
