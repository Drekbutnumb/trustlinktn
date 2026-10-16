"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { useMe } from "@/lib/api";
import { ANCHORS, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { helpTopics, myProfile, saveProfileSwitches, type HelpTopic } from "../api";
import { DangerZone, HiddenAccountsBlock, MyDataRow } from "./PrivacyExtras";
import { StorePrivacyRows, useStoreSettings } from "./StoreSections";
import { useUndo } from "./undo";
import { WhoLooked } from "./WhoLooked";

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
  const offerUndo = useUndo();
  const flip = async (k: keyof Switches) => {
    const before = !!sw?.[k];
    const next = { ...sw, [k]: !before };
    setSw(next);
    try {
      const p = await saveProfileSwitches({ [k]: next[k] });
      setSw(((p as { switches?: Switches }).switches ?? next) as Switches);
      offerUndo(async () => {
        const back = await saveProfileSwitches({ [k]: before });
        setSw(((back as { switches?: Switches }).switches ?? { ...next, [k]: before }) as Switches);
      });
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
      <WhoLooked nickname={me?.nickname ?? null} />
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

/**
 * Aide: the help topics (rules-based: they answer even when the AI is off). A topic opens its
 * answer, with the pages it points to when the website has them.
 */
export function HelpSection() {
  const t = useTranslations("settings.help");
  const th = useTranslations("settings.help2");
  const locale = useLocale();
  const [topics, setTopics] = useState<HelpTopic[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const c = new AbortController();
    const lang = locale === "ar" || locale === "en" ? locale : "fr";
    helpTopics(lang, c.signal).then(
      (r) => setTopics(Array.isArray(r) ? r : []),
      () => setTopics([]),
    );
    return () => c.abort();
  }, [locale]);
  return (
    <div className="px-5 py-4" data-testid="help-section">
      <p className="m-0 text-[13px] text-muted">{t("intro")}</p>
      <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
        {(topics ?? []).map((tp) => {
          const on = open === tp.id;
          return (
            <li
              key={tp.id}
              className={cn("rounded-tile border bg-panel", on ? "border-line-hi" : "border-line")}
              data-testid="help-topic"
            >
              <button
                type="button"
                aria-expanded={on}
                onClick={() => setOpen(on ? null : tp.id)}
                className="flex w-full items-center gap-2 border-0 bg-transparent px-3 py-2.5 text-start text-[13px] font-bold text-text"
              >
                <Icon name="info" size={13} className="text-muted" />
                <span className="min-w-0 flex-1">{tp.title}</span>
                <Icon
                  name="chevronDown"
                  size={13}
                  className={cn("text-muted motion-safe:transition-transform", on && "rotate-180")}
                />
              </button>
              {on ? (
                <div className="border-t border-line2 px-3 pt-2.5 pb-3" data-testid="help-answer">
                  <p className="m-0 text-[13px] leading-[1.55] whitespace-pre-line">{tp.answer}</p>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {topics && !topics.length ? (
        <p className="m-0 mt-2 text-[12.5px] text-muted">{th("none")}</p>
      ) : null}
      <Link
        href={`${ROUTES.landing}#${ANCHORS.verify}`}
        className="mt-3 inline-block text-[13px] font-bold text-text"
      >
        {t("howWeVerify")} ›
      </Link>
    </div>
  );
}
