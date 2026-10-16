"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type RefObject } from "react";

import { LogoMark } from "@/components/brand";
import { usePrefersReducedMotion } from "@/components/motion";
import { Icon } from "@/components/ui";

import litiges from "../litiges.module.css";

/** Puts text into the hub's own field as if typed (the hub keeps its state, nothing is copied). */
function fill(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * The scan box follows the feed (drawing: "once the big one is out of sight, a small one stays at
 * the top of the feed"): the hub's words (or its invitation), "Coller", back to the top. A click
 * brings the big box back and puts the cursor in it; nothing is checked from the small one.
 */
export function MiniScan({ hub }: { hub: RefObject<HTMLElement | null> }) {
  const t = useTranslations("home.mini");
  const reduced = usePrefersReducedMotion();
  const [stuck, setStuck] = useState(false);
  const [words, setWords] = useState("");

  useEffect(() => {
    const box = hub.current;
    if (!box || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) =>
      // out of sight above the screen (scrolled past), not below it
      setStuck(!entry.isIntersecting && entry.boundingClientRect.bottom < 0),
    );
    observer.observe(box);
    const input = box.querySelector("input");
    const onInput = () => setWords(input?.value ?? "");
    input?.addEventListener("input", onInput);
    return () => {
      observer.disconnect();
      input?.removeEventListener("input", onInput);
    };
  }, [hub]);

  const backToBox = (then?: (input: HTMLInputElement) => void) => {
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    const input = hub.current?.querySelector("input");
    if (!input) return;
    window.setTimeout(
      () => {
        input.focus({ preventScroll: true });
        then?.(input);
      },
      reduced ? 0 : 350,
    );
  };

  return (
    <div className={`${litiges.miniDock} max-[640px]:hidden`}>
      {stuck ? (
        <div className={litiges.mini} role="search" aria-label={t("aria")} data-testid="mini-scan">
          <LogoMark size={22} className="shrink-0" />
          <button type="button" className={litiges.miniText} onClick={() => backToBox()}>
            {words.trim() || t("placeholder")}
          </button>
          <button
            type="button"
            className={litiges.miniBtn}
            onClick={async () => {
              const text = (await navigator.clipboard?.readText().catch(() => "")) ?? "";
              backToBox((input) => {
                if (text.trim()) fill(input, text.trim());
              });
            }}
          >
            <Icon name="clipboard" size={14} strokeWidth={2.2} />
            {t("paste")}
          </button>
          <button
            type="button"
            className={litiges.miniTop}
            aria-label={t("top")}
            title={t("top")}
            onClick={() => window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" })}
          >
            <Icon name="arrowRight" size={15} strokeWidth={2.6} className="-rotate-90" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
