"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { cn } from "@/lib/utils";

import { type Lookalike, lookalikeHref, lookalikeName } from "../lookalike";
import styles from "../verify.module.css";

export function LookalikeBand({ items }: { items: readonly Lookalike[] }) {
  const t = useTranslations("verify.lookalike");
  if (items.length === 0) return null;
  return (
    <div
      role="note"
      className={cn(styles.block, styles.lookalike, "flex items-start gap-3")}
      data-testid="report-lookalike"
    >
      <span aria-hidden="true" className={cn(styles.unresolvedIcon, styles.lookalikeIcon)}>
        <Icon name="copy" size={16} strokeWidth={2.2} />
      </span>
      <div className="min-w-0 flex-1">
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {items.map((item) => {
            const { href, external } = lookalikeHref(item);
            return (
              <li key={`${item.platform}:${item.url}`} data-testid="lookalike-row">
                <strong className="text-[15px] leading-[1.45]">
                  {t("notLinked", {
                    name: lookalikeName(item),
                    tag: t(item.verification_kind === "native" ? "tagHere" : "tag"),
                  })}
                </strong>{" "}
                <span className="text-[14px] text-text-soft">{t("alike")}</span>{" "}
                {external ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(styles.link, "whitespace-nowrap")}
                  >
                    {t("see")} ›
                  </a>
                ) : (
                  <Link href={href} className={cn(styles.link, "whitespace-nowrap")}>
                    {t("see")} ›
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-1.5 mb-0 text-[13px] leading-[1.55] text-muted">{t("why")}</p>
      </div>
    </div>
  );
}
