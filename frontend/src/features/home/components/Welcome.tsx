"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { usePrefersReducedMotion } from "@/components/motion";
import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { useMe } from "@/lib/api";
import { cn } from "@/lib/utils";

import { getToursSeen, markTourSeen } from "../api";
import styles from "../home.module.css";
import {
  HOME_TOUR,
  HOME_TOUR_KEY,
  TOUR_PARAM,
  TOUR_SETTLE_MS,
  WELCOME_STEPS,
  type HomeTourStep,
} from "../litiges-data";
import litiges from "../litiges.module.css";

/**
 * "BIENVENUE" (drawing home-desktop, first visit: nothing pending yet; HOME-7): three ways to start
 * (a buyer's or a store's) and "Lancer la visite guidée". The card stays until the tour is seen
 * (`GET /me/tours`); the tour, or the card's close, marks it seen (`PUT /me/tours/home`). The profile
 * replays it (`DELETE`); `?tour=home` starts it at once.
 */
export function Welcome() {
  const t = useTranslations("home.tour");
  const { isSignedIn, me } = useMe();
  const params = useSearchParams();
  const [seen, setSeen] = useState<string[] | null>(null);
  const [closed, setClosed] = useState(false);
  const [touring, setTouring] = useState(() => params.get(TOUR_PARAM) === HOME_TOUR_KEY);

  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    getToursSeen(controller.signal).then(setSeen, () => undefined);
    return () => controller.abort();
  }, [isSignedIn]);

  const done = useCallback(() => {
    setClosed(true);
    setTouring(false);
    void markTourSeen(HOME_TOUR_KEY).catch(() => undefined);
  }, []);

  if (!isSignedIn) return null;
  const store = me?.account_type === "store";
  const name = me?.nickname ?? me?.display_name ?? null;
  const showCard = seen !== null && !seen.includes(HOME_TOUR_KEY) && !closed;

  return (
    <>
      {showCard ? (
        <section aria-labelledby="wel-title" className={litiges.welcome} data-testid="first-visit">
          <span aria-hidden="true" className={litiges.welcomeGlow} />
          <div className="relative flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[11.5px] font-semibold tracking-[0.12em] text-red-text">
                {t("k")}
              </div>
              <h2
                id="wel-title"
                className="m-0 mt-1.5 font-display text-[24px] font-bold tracking-[-0.02em]"
              >
                {t("title", { name: name ?? "none" })}
              </h2>
            </div>
            <button
              type="button"
              aria-label={t("close")}
              title={t("close")}
              className={styles.iconBtn}
              onClick={done}
            >
              <Icon name="close" size={15} strokeWidth={2.4} />
            </button>
          </div>
          <p className="relative mt-1.5 mb-0 max-w-[520px] text-[14.5px] leading-[1.5] text-muted">
            {t("text", { kind: store ? "store" : "buyer" })}
          </p>
          <div className="relative mt-[18px] grid grid-cols-3 gap-2.5 max-[640px]:grid-cols-1">
            {WELCOME_STEPS[store ? "store" : "buyer"].map((w) => {
              const inner = (
                <>
                  <span aria-hidden="true" className={litiges.welcomeIcon}>
                    <Icon name={w.icon} size={18} strokeWidth={2.2} />
                  </span>
                  <span className="text-[14.5px] font-bold">{t(`steps.${w.key}.title`)}</span>
                  <span className="text-[12.5px] leading-[1.45] text-muted">
                    {t(`steps.${w.key}.text`)}
                  </span>
                </>
              );
              return w.href.startsWith("#") ? (
                <a key={w.key} href={w.href} className={litiges.welcomeStep}>
                  {inner}
                </a>
              ) : (
                <Link key={w.key} href={w.href} className={litiges.welcomeStep}>
                  {inner}
                </Link>
              );
            })}
          </div>
          <div className="relative mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setTouring(true)}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-line-hi bg-transparent px-3.5 text-[13.5px] font-bold text-text hover:bg-panel2"
              data-testid="tour-start"
            >
              <Icon name="sparkles" size={15} strokeWidth={2.2} />
              {t("launch")}
            </button>
            <span className="text-[12.5px] text-faint">{t("launchNote")}</span>
          </div>
        </section>
      ) : null}
      {touring ? <HomeTour onEnd={done} /> : null}
    </>
  );
}

/** The part of the page a step is about, when it is shown. */
function partOf(step: HomeTourStep): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(step.selector);
  return el && el.getClientRects().length > 0 ? el : null;
}

/**
 * The home tour (as "Ma boutique"'s: a card at the bottom), one step per part of the page shown: the
 * part is outlined and brought into view. Esc or the close ends it, as "Compris" does.
 */
function HomeTour({ onEnd }: { onEnd: () => void }) {
  const t = useTranslations("home.tour");
  const reduced = usePrefersReducedMotion();
  const [steps, setSteps] = useState<readonly HomeTourStep[] | null>(null);
  const [at, setAt] = useState(0);

  // the parts the page shows, once it has settled
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const found = HOME_TOUR.filter((s) => partOf(s) !== null);
      if (found.length === 0) onEnd();
      else setSteps(found);
    }, TOUR_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [onEnd]);

  const step = steps?.[at] ?? null;
  useEffect(() => {
    if (!step) return;
    const el = partOf(step);
    if (!el) return;
    el.classList.add(litiges.tourOn);
    el.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
    return () => el.classList.remove(litiges.tourOn);
  }, [step, reduced]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onEnd();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onEnd]);

  if (!steps || !step) return null;
  const last = at === steps.length - 1;
  return (
    <div
      role="dialog"
      aria-label={t("aria")}
      aria-live="polite"
      className="fixed bottom-[26px] left-1/2 z-80 w-[min(560px,calc(100vw-32px))] -translate-x-1/2 rounded-xl border border-line-hi bg-paper px-[18px] py-4 [box-shadow:var(--shadow-lg),inset_3px_0_0_var(--red)]"
      data-testid="home-tour"
    >
      <div className="flex items-center gap-2.5">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-red-text uppercase">
          {t("stepK", { n: at + 1, total: steps.length })}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          aria-label={t("quit")}
          title={t("quit")}
          onClick={onEnd}
          className="grid size-7 cursor-pointer place-items-center rounded-sm border-0 bg-transparent text-muted hover:text-text"
        >
          <Icon name="close" size={13} />
        </button>
      </div>
      <p className="m-0 mt-1 font-display text-[19px] font-bold tracking-[-0.01em]">
        {t(`tourSteps.${step.key}.title`)}
      </p>
      <p className="m-0 mt-1 text-[13.5px] leading-normal text-muted">
        {t(`tourSteps.${step.key}.text`)}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <div aria-hidden="true" className="flex gap-1">
          {steps.map((s, i) => (
            <span
              key={s.key}
              className={cn(
                "h-1.5 rounded-bar motion-safe:transition-[width]",
                i === at ? "w-[18px] bg-red" : "w-1.5 bg-line-hi",
              )}
            />
          ))}
        </div>
        <span className="flex-1" />
        <button
          type="button"
          disabled={at === 0}
          onClick={() => setAt((i) => Math.max(0, i - 1))}
          className="h-9 cursor-pointer rounded-md border border-line bg-transparent px-3 text-[13px] font-bold text-text disabled:cursor-default disabled:opacity-40"
        >
          {t("prev")}
        </button>
        <button
          type="button"
          onClick={() => (last ? onEnd() : setAt((i) => i + 1))}
          className="h-9 cursor-pointer rounded-md border-0 bg-red px-3.5 text-[13px] font-bold text-on-red"
          data-testid="home-tour-next"
        >
          {last ? t("ok") : t("next")}
        </button>
      </div>
    </div>
  );
}
