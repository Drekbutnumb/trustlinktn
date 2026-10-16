"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Icon, Kbd, type IconName } from "@/components/ui";
import { asTier } from "@/lib/api";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import type { Suggestion, Suggestions as List } from "../suggest";
import styles from "../verify.module.css";

/**
 * The list under the box (drawing "cmd-pal"): one group per kind of line, the line ↑ ↓ point at is
 * selected, Entrée runs it, Échap closes. Lines that only say something (PAS ICI, ASTUCE) are
 * disabled options: the arrows skip them. Facts only; a number is never kept in the list.
 */
export function Suggestions({
  id,
  list,
  active,
  store,
  onChoose,
  onHover,
}: {
  id: string;
  list: List;
  /** Index in `list.choices` of the selected line. */
  active: number;
  /** A verified store checks buyers: the number line says "rapport acheteur". */
  store: boolean;
  onChoose: (choice: Suggestion) => void;
  onHover: (index: number) => void;
}) {
  const t = useTranslations("verify.suggest");
  const tiers = useTranslations("tiers");

  const line = (choice: Suggestion): Line => {
    switch (choice.group) {
      case "check":
        return choice.kind === "store"
          ? {
              icon: "search",
              text: choice.value,
              sub: t("store.sub", { platform: t(`platforms.${choice.platform}`) }),
              kind: t("store.kind"),
              dot: "var(--red)",
            }
          : {
              icon: "user",
              text: choice.display,
              sub: store ? t("phone.subStore") : t("phone.sub"),
              kind: store ? t("phone.kindStore") : t("phone.kind"),
              dot: "var(--faint)",
            };
      case "company":
        return {
          icon: "truck",
          text: choice.name,
          sub: t("company.sub"),
          kind: t("company.kind"),
          dot: "var(--blue)",
        };
      case "recent":
        return {
          icon: "verify",
          text: choice.store.url,
          sub: `${choice.store.name} · ${tiers(`${asTier(choice.store.tier)}.label`)}`,
          kind: t("store.kind"),
          dot: `var(${TIER_LOOK[asTier(choice.store.tier)].color})`,
        };
    }
  };

  let index = -1;
  return (
    <div
      id={id}
      role="listbox"
      aria-label={t("aria")}
      className={cn(styles.pal, "tl-popover tl-origin-top")}
      // keep the focus in the box while a line is clicked
      onMouseDown={(e) => e.preventDefault()}
      data-testid="verify-suggestions"
    >
      {list.groups.map((g) => {
        const head = `${id}-${g.key}`;
        return (
          <div key={g.key} role="group" aria-labelledby={head}>
            <div id={head} className={styles.palHead}>
              {t(`groups.${g.key}`)}
            </div>
            {"items" in g ? (
              g.items.map((choice) => {
                index += 1;
                const at = index;
                return (
                  <Row
                    key={choice.id}
                    id={`${id}-${at}`}
                    selected={at === active}
                    onClick={() => onChoose(choice)}
                    onHover={() => onHover(at)}
                    {...line(choice)}
                  />
                );
              })
            ) : g.key === "notHere" ? (
              <Row
                id={`${id}-not-here`}
                icon="users"
                text={t("notHere.text", { q: g.query })}
                sub={t("notHere.sub")}
                info
              />
            ) : (
              <Row id={`${id}-tip`} icon="sparkles" text={t("tip.text")} sub={t("tip.sub")} info />
            )}
          </div>
        );
      })}
      <div className={styles.palFoot} aria-hidden="true">
        <span>
          <Kbd>↑</Kbd> <Kbd>↓</Kbd> {t("keys.move")}
        </span>
        <span>
          <Kbd>{t("keys.enterKey")}</Kbd> {t("keys.run")}
        </span>
        <span>
          <Kbd>{t("keys.escKey")}</Kbd> {t("keys.close")}
        </span>
      </div>
    </div>
  );
}

interface Line {
  icon: IconName;
  text: ReactNode;
  sub: string;
  kind?: string;
  dot?: string;
}

function Row({
  id,
  icon,
  text,
  sub,
  kind,
  dot,
  selected = false,
  info = false,
  onClick,
  onHover,
}: Line & {
  id: string;
  selected?: boolean;
  info?: boolean;
  onClick?: () => void;
  onHover?: () => void;
}) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={selected}
      aria-disabled={info || undefined}
      className={styles.opt}
      onClick={onClick}
      onMouseMove={onHover}
    >
      <span aria-hidden="true" className={cn(styles.optIcon, info ? "text-red-text" : "text-text")}>
        <Icon name={icon} size={16} strokeWidth={2.2} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[14px] font-semibold">{text}</span>
        <span className="truncate text-[12px] text-muted">{sub}</span>
      </span>
      {kind ? (
        <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px] whitespace-nowrap text-faint">
          <span aria-hidden="true" className={styles.dot} style={{ background: dot }} />
          {kind}
        </span>
      ) : null}
    </div>
  );
}
