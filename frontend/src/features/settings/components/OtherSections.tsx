"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { useMe } from "@/lib/api";
import { ANCHORS, profileHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { helpTopics, myProfile, saveProfileSwitches } from "../api";
import { DangerZone, HiddenAccountsBlock, MyDataRow } from "./PrivacyExtras";
import { StorePrivacyRows, useStoreSettings } from "./StoreSections";

type Switches = { show_finished_orders?: boolean; show_governorate?: boolean };

/**
 * Confidentialité. A buyer: what the public may see of her (her two profile switches, off at
 * first), who looked at her record (her profile). A store: its number without a click, public
 * questions, what never hides. Both: the accounts she no longer wants to see, "Mes données", and
 * the sensitive zone (delete the account / close the store).
 */
export function PrivacySection({ isStore }: { isStore: boolean }) {
  return isStore ? <StorePrivacy /> : <BuyerPrivacy />;
}

function StorePrivacy() {
  const t = useTranslations("settings.privacy");
  const { me } = useMe();
  const { s, reload, flip } = useStoreSettings();
  return (
    <div className="divide-y divide-line2" data-testid="privacy-section">
      <StorePrivacyRows s={s} onFlip={(k) => void flip(k)} />
      <HiddenAccountsBlock />
      <MyDataRow isStore />
      <p className="m-0 px-5 py-3 text-[12px] text-muted">{t("never")}</p>
      <DangerZone isStore nickname={me?.nickname ?? ""} store={s} onChanged={reload} />
    </div>
  );
}

function BuyerPrivacy() {
  const t = useTranslations("settings.privacy");
  const { me } = useMe();
  const [sw, setSw] = useState<Switches | null>(null);
  useEffect(() => {
    const c = new AbortController();
    myProfile(c.signal).then(
      (p) => setSw(((p as { switches?: Switches }).switches ?? {}) as Switches),
      () => setSw({}),
    );
    return () => c.abort();
  }, []);
  const flip = async (k: keyof Switches) => {
    const next = { ...sw, [k]: !sw?.[k] };
    setSw(next);
    try {
      const p = await saveProfileSwitches({ [k]: next[k] });
      setSw(((p as { switches?: Switches }).switches ?? next) as Switches);
    } catch {
      setSw(sw);
    }
  };
  return (
    <div className="divide-y divide-line2" data-testid="privacy-section">
      {(["show_finished_orders", "show_governorate"] as const).map((k) => (
        <div key={k} className="flex items-center gap-3 px-5 py-3.5">
          <span className="min-w-0 flex-1">
            <strong className="block text-[14px]">{t(`${k}.k`)}</strong>
            <span className="text-[12.5px] text-muted">{t(`${k}.sub`)}</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={!!sw?.[k]}
            aria-label={t(`${k}.k`)}
            disabled={!sw}
            onClick={() => void flip(k)}
            className={cn(
              "relative h-6 w-10 rounded-full border border-line-hi",
              sw?.[k] ? "bg-green" : "bg-panel2",
            )}
          >
            <span
              className={cn(
                "absolute top-[2px] size-[18px] rounded-full bg-text transition-[inset-inline-start] duration-normal",
                sw?.[k] ? "start-[18px]" : "start-[2px]",
              )}
            />
          </button>
        </div>
      ))}
      <div className="flex items-center gap-3 px-5 py-3.5">
        <span className="min-w-0 flex-1">
          <strong className="block text-[14px]">{t("looked.k")}</strong>
          <span className="text-[12.5px] text-muted">{t("looked.sub")}</span>
        </span>
        {me?.nickname ? (
          <Link href={profileHref(me.nickname)} className="text-[13px] font-bold text-text">
            {t("looked.go")} ›
          </Link>
        ) : null}
      </div>
      <HiddenAccountsBlock />
      <MyDataRow isStore={false} />
      <p className="m-0 px-5 py-3 text-[12px] text-muted">{t("never")}</p>
      <DangerZone
        isStore={false}
        nickname={me?.nickname ?? ""}
        store={null}
        onChanged={() => undefined}
      />
    </div>
  );
}

/** Aide: the help topics (rules-based: they answer even when the AI is off). */
export function HelpSection() {
  const t = useTranslations("settings.help");
  const [topics, setTopics] = useState<
    { id?: string; key?: string; title?: string; question?: string }[]
  >([]);
  useEffect(() => {
    const c = new AbortController();
    helpTopics(c.signal).then(
      (r) =>
        setTopics(
          ((r as { topics?: unknown[]; items?: unknown[] }).topics ??
            (r as { items?: unknown[] }).items ??
            []) as never[],
        ),
      () => setTopics([]),
    );
    return () => c.abort();
  }, []);
  return (
    <div className="px-5 py-4" data-testid="help-section">
      <p className="m-0 text-[13px] text-muted">{t("intro")}</p>
      <ul className="m-0 mt-3 grid list-none grid-cols-2 gap-2 p-0 max-[640px]:grid-cols-1">
        {topics.slice(0, 8).map((tp, i) => (
          <li
            key={tp.id ?? tp.key ?? i}
            className="flex items-center gap-2 rounded-tile border border-line px-3 py-2.5 text-[13px] font-bold"
          >
            <Icon name="info" size={13} className="text-muted" />
            {tp.title ?? tp.question ?? tp.key}
          </li>
        ))}
      </ul>
      <Link
        href={`${ROUTES.landing}#${ANCHORS.verify}`}
        className="mt-3 inline-block text-[13px] font-bold text-text"
      >
        {t("howWeVerify")} ›
      </Link>
    </div>
  );
}
