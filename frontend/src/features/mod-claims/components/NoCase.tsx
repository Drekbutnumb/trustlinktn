"use client";

import { useTranslations } from "next-intl";

import { CornerBrackets } from "@/components/brand";
import { Button, Icon, Kbd } from "@/components/ui";

import { useClaimsNav } from "../context";
import { LIST_SHORTCUTS } from "../data";
import { Panel } from "./bits";

/** The right side before a case is open (desktop): how to move, and the oldest one in one click. */
export function NoCase() {
  const t = useTranslations("modClaims");
  const nav = useClaimsNav();
  return (
    <Panel
      className="relative flex min-h-[420px] flex-col items-center justify-center gap-4 p-8 text-center"
      data-testid="mod-claims-pick"
    >
      <CornerBrackets state="locked" />
      <span className="grid size-12 place-items-center rounded-tile bg-panel2 text-muted">
        <Icon name="claims" size={22} />
      </span>
      <div>
        <p className="m-0 font-display text-[22px] font-bold">{t("pick.title")}</p>
        <p className="m-0 mt-1 max-w-[440px] text-[13.5px] text-muted">{t("pick.text")}</p>
      </div>
      {nav?.firstId ? (
        <Button onClick={() => nav.open(nav.firstId)} data-testid="mod-claims-open-first">
          {t("pick.first")}
          <Kbd className="border-on-red/50 text-on-red">↵</Kbd>
        </Button>
      ) : null}
      <ul className="m-0 flex list-none flex-wrap justify-center gap-x-4 gap-y-2 p-0 text-[12px] text-muted">
        {LIST_SHORTCUTS.filter((s) => s.id !== "back").map((s) => (
          <li key={s.id} className="inline-flex items-center gap-1.5">
            {s.keys.map((k) => (
              <Kbd key={k}>{k}</Kbd>
            ))}
            {t(`help.keys.${s.id}` as "help.keys.next")}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
