"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { usePresence } from "@/components/motion";
import { Icon, useDismiss } from "@/components/ui";
import { api, unwrap } from "@/lib/api";
import { scanReportHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import styles from "../verify.module.css";

export function whatsappShareHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function ShareCard({
  input,
  initials,
  name,
  level,
  facts,
}: {
  input: string;
  initials: string;
  name: string;
  level: string;
  facts: string;
}) {
  const t = useTranslations("verify.share");
  const report = useTranslations("verify.report");
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, root);
  const card = usePresence(open);

  useEffect(() => {
    if (!open || link) return;
    let alive = true;
    unwrap(api.POST("/api/v1/lookup/store/share", { body: { q: input } }))
      .then(
        (shared) => shared.url,
        () => window.location.origin + scanReportHref(input),
      )
      .then((url) => {
        if (alive) setLink(url);
      });
    return () => {
      alive = false;
    };
  }, [open, link, input]);

  const shown = link ?? "";
  const meta = shown.replace(/^https?:\/\//, "");
  const message = t("message", { name, level, facts, link: shown });

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        className={styles.ghost}
        onClick={() => setOpen((o) => !o)}
        data-testid="report-share"
      >
        <Icon name="share" size={14} strokeWidth={2.2} />
        {report("share")}
      </button>
      {card.mounted ? (
        <div
          {...card.props}
          role="dialog"
          aria-label={t("aria")}
          className={cn(styles.share, "tl-popover tl-origin-top-end")}
          data-testid="share-card"
        >
          <div className={styles.shareCard}>
            <span aria-hidden="true" className={styles.shareMark}>
              {initials}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-[13px] font-bold">
                {name} · {level}
              </span>
              <span className="text-[11.5px] text-muted">{facts}</span>
              <span className="truncate font-mono text-[11px] text-faint">
                {meta ? t("meta", { link: meta }) : t("making")}
              </span>
            </span>
          </div>
          <div className="mt-2.5 flex gap-1.5">
            <a
              href={link ? whatsappShareHref(message) : undefined}
              aria-disabled={!link}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.shareBtn}
            >
              <Icon name="whatsapp" size={14} strokeWidth={2.2} />
              {t("whatsapp")}
            </a>
            <button
              type="button"
              disabled={!link}
              className={styles.shareBtn}
              onClick={async () => {
                if (!link) return;
                await navigator.clipboard?.writeText(link).catch(() => undefined);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1600);
              }}
            >
              <Icon name={copied ? "check" : "copy"} size={14} strokeWidth={2.2} />
              {copied ? report("copied") : t("copy")}
            </button>
          </div>
          <p className="mt-2 mb-0 text-[11.5px] leading-[1.4] text-faint">{t("note")}</p>
        </div>
      ) : null}
    </div>
  );
}
