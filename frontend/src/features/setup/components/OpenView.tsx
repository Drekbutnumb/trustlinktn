"use client";

import { useTranslations } from "next-intl";
import { type CSSProperties, useEffect, useId, useState } from "react";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { settingsHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getMyStoreQr, type StoreSetup } from "../api";
import { NEXTS, OPEN_LINKS, pagePathOf, shareLabelOf } from "../data";
import styles from "../setup.module.css";
import { ShopFront } from "./ShopFront";

/** How long "Lien copié ✓" stays (drawing: 1.8 s). */
const COPIED_MS = 1800;

/** The QR code of the store's page, read once (a PNG made by the backend), as an object URL. */
function useQrUrl(): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let made: string | null = null;
    getMyStoreQr(controller.signal)
      .then((blob) => {
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => {
        /* no QR: the link and "Copier le lien" are enough */
      });
    return () => {
      controller.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, []);
  return url;
}

/**
 * The store is open (drawing start-desktop, stage 3): the stamped seal, where to go next, the link
 * and its QR code to share, the shop front with the shutter up, then how a first order goes.
 */
export function OpenView({ store, name }: { store: StoreSetup; name: string }) {
  const t = useTranslations("setup.open");
  const arcId = useId();
  const qr = useQrUrl();
  const [copied, setCopied] = useState(false);
  const pageUrl = store.page_url ?? null;
  const pagePath = pagePathOf(pageUrl);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = () => {
    if (!pageUrl) return;
    void navigator.clipboard
      ?.writeText(pageUrl)
      .then(() => setCopied(true))
      .catch(() => {
        /* the link stays readable on the page */
      });
  };

  return (
    <>
      <section className={styles.open} data-testid="setup-open">
        <div className="relative min-w-0">
          <div className="flex items-center gap-4">
            <svg
              className={styles.seal}
              viewBox="0 0 120 120"
              width="104"
              height="104"
              aria-hidden="true"
            >
              <defs>
                <path id={arcId} d="M60 60m-49 0a49 49 0 1 1 98 0a49 49 0 1 1-98 0" />
              </defs>
              <circle
                cx="60"
                cy="60"
                r="58"
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                strokeDasharray="1.5 4.2"
                opacity=".8"
              />
              <g className={styles.spin}>
                <text
                  fontFamily="var(--font-mono)"
                  fontSize="7.4"
                  fontWeight="700"
                  letterSpacing="2.3"
                  fill="currentColor"
                >
                  <textPath href={`#${arcId}`}>{t("seal")}</textPath>
                </text>
              </g>
              <circle cx="60" cy="60" r="38" fill="currentColor" opacity=".15" />
              <circle cx="60" cy="60" r="38" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <path
                d="M5 12.5l4.5 4.5L19 7.5"
                transform="translate(40 40) scale(1.667)"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div>
              <div className={cn(styles.k, "text-green")}>{t("kicker")}</div>
              <h2 className="m-0 mt-1 font-display text-[34px] leading-[1.1] font-bold tracking-[-0.02em]">
                {t("title", { name })}
              </h2>
            </div>
          </div>
          <p className="mt-3.5 mb-0 max-w-[520px] text-[15px] leading-[1.6] text-muted">
            {t("text")}
          </p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            {pagePath ? (
              <Link
                href={pagePath}
                className={cn(styles.go, "h-[46px] rounded-tile px-[22px] text-[15px]")}
              >
                {t("seePage")}
              </Link>
            ) : null}
            <Link
              href={OPEN_LINKS.firstPost}
              className={cn(styles.ghost, "h-[46px] rounded-tile px-[18px] text-[14px]")}
            >
              {t("firstPost")}
            </Link>
            <Link
              href={OPEN_LINKS.dashboard}
              className={cn(styles.ghost, "h-[46px] rounded-tile px-[18px] text-[14px]")}
            >
              {t("dashboard")}
            </Link>
          </div>
          {pageUrl ? (
            <div className={styles.share}>
              {qr ? (
                // eslint-disable-next-line @next/next/no-img-element -- a local object URL, not an optimisable image
                <img src={qr} alt={t("qrAlt")} className={styles.qr} />
              ) : null}
              <span>
                <span className={styles.k}>{t("share")}</span>
                <span className="mt-1 block font-mono text-[13px]" dir="ltr">
                  {shareLabelOf(pageUrl)}
                </span>
                <button type="button" onClick={copy} className={cn(styles.tool, "mt-2")}>
                  <Icon name={copied ? "check" : "copy"} size={12} strokeWidth={2.2} />
                  <span aria-live="polite">{copied ? t("copied") : t("copy")}</span>
                </button>
              </span>
            </div>
          ) : null}
          {store.kind === "here" ? (
            // a store born here links its pages elsewhere the same way any store proves one: a
            // code; then they lead to this store (its page, a store report, the facts card)
            <div className={styles.share} data-testid="link-pages">
              <Icon name="link" size={18} strokeWidth={2.1} className="mt-0.5 shrink-0" />
              <span>
                <span className={styles.k}>{t("pagesK")}</span>
                <span className="mt-1 block text-[13.5px] leading-[1.5] text-muted">
                  {t("pagesText")}
                </span>
                <Link
                  href={`${settingsHref("shop")}#store-accounts`}
                  className={cn(styles.tool, "mt-2 no-underline")}
                >
                  <Icon name="plus" size={12} strokeWidth={2.2} />
                  {t("pagesAdd")}
                </Link>
              </span>
            </div>
          ) : null}
        </div>
        <div className="relative">
          <ShopFront name={name} stage={3} done={4} />
        </div>
      </section>

      <div className="mt-[26px] flex items-center gap-2.5">
        <span aria-hidden="true" className={styles.dot} />
        <h2 className={cn(styles.k, "m-0")}>{t("nextsTitle")}</h2>
        <span className={styles.rule} />
      </div>
      <ol className={styles.nexts}>
        {NEXTS.map((next, index) => (
          <li key={next.key} className={styles.next}>
            <span
              className={styles.nextIcon}
              aria-hidden="true"
              style={{ "--sc": next.tone } as CSSProperties}
            >
              <Icon name={next.icon} size={17} strokeWidth={2.1} />
            </span>
            <span className="mt-1.5 font-mono text-[11px] font-bold tracking-[0.14em] text-faint">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="text-[15px] font-bold">{t(`nexts.${next.key}.k`)}</span>
            <span className="text-[13px] leading-[1.5] text-muted">{t(`nexts.${next.key}.v`)}</span>
          </li>
        ))}
      </ol>
    </>
  );
}
