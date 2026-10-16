"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";

import { useGuide } from "../hooks";
import { GuideButton } from "./parts";

/** Paramètres › Aide: "Guide de démarrage", "Revoir le guide" (from its first step again). */
export function GuideSettingsRow() {
  const t = useTranslations("guide.settings");
  const tg = useTranslations("guide");
  const guide = useGuide();
  return (
    <div
      className="flex items-center gap-3.5 border-b border-line2 px-5 py-4 max-[560px]:flex-wrap"
      data-testid="guide-settings"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-tile border border-line text-muted">
        <Icon name="flag" size={17} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-mono text-[10.5px] font-semibold tracking-[0.14em] text-faint uppercase">
          {tg("name")}
        </span>
        <strong className="mt-0.5 block text-[14px]">{t("title")}</strong>
        <span className="block text-[12.5px] text-muted">{t("text")}</span>
      </span>
      <GuideButton
        variant="secondary"
        onClick={() => guide.restart()}
        disabled={guide.active}
        data-testid="guide-replay"
      >
        {t("open")}
      </GuideButton>
    </div>
  );
}
