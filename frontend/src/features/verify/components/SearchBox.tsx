"use client";

import { useTranslations } from "next-intl";
import {
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";

import { LogoMark } from "@/components/brand";
import { Icon, Kbd } from "@/components/ui";
import { useRouter } from "@/i18n";
import { api, unwrap, useMe, useReference, type components } from "@/lib/api";
import { deliveryCompanyHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { SAMPLES } from "../data";
import { recentStores, suggest, type RecentStore, type Suggestion } from "../suggest";
import styles from "../verify.module.css";
import { Suggestions } from "./Suggestions";

type Checks = components["schemas"]["MyChecksOut"];

/**
 * The search (drawing "1 · the search: same instrument as the home page, hero size"): a store link or
 * a number; words are not checked here. Ctrl+V pastes, "/" focuses. While the box has the focus,
 * the suggestion list opens under it (VÉRIFIER, a delivery company, PAS ICI, the reader's own store
 * checks, ASTUCE): ↑ ↓ move, Entrée runs, Échap closes.
 */
export function SearchBox({
  value,
  onChange,
  onRun,
  busy,
  onSample,
  onPickStore,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  onRun: () => void;
  busy: boolean;
  onSample: (value: string) => void;
  /** A store of the reader's checks was picked: check it again. */
  onPickStore: (url: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const t = useTranslations("verify.search");
  const id = useId();
  const listId = `${id}-list`;
  const router = useRouter();
  const { me, isSignedIn } = useMe();
  const reference = useReference();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<RecentStore[]>([]);
  const asked = useRef(false);

  const carriers = reference.data?.carriers;
  const list = useMemo(() => suggest(value, recent, carriers ?? []), [value, recent, carriers]);
  const shown = open && !busy && list.groups.length > 0;
  const at = Math.min(active, Math.max(list.choices.length - 1, 0));

  // The reader's own store checks, once, the first time the box is used (never a number).
  const loadRecent = () => {
    if (asked.current || !isSignedIn) return;
    asked.current = true;
    unwrap(api.GET("/api/v1/me/checks")).then(
      (checks: Checks) => setRecent(recentStores(checks)),
      () => undefined,
    );
  };

  const choose = (choice: Suggestion) => {
    setOpen(false);
    if (choice.group === "check") onRun();
    else if (choice.group === "company") router.push(deliveryCompanyHref(choice.code));
    else onPickStore(choice.store.url);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setOpen(false);
    if (!busy && value.trim()) onRun();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      else setActive(Math.min(at + 1, Math.max(list.choices.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive(Math.max(at - 1, 0));
    } else if (event.key === "Enter" && shown && list.choices[at]) {
      event.preventDefault();
      choose(list.choices[at]);
    } else if (event.key === "Escape" && shown) {
      event.preventDefault();
      setOpen(false);
    }
  };

  return (
    <section aria-label={t("aria")} data-guide="check-box">
      <div className={styles.searchWrap}>
        <form onSubmit={submit} className={styles.search}>
          <span aria-hidden="true" className="flex shrink-0">
            <LogoMark size={22} />
          </span>
          <label htmlFor={id} className="sr-only">
            {t("label")}
          </label>
          <input
            id={id}
            ref={inputRef}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              setActive(0);
              setOpen(true);
            }}
            onFocus={() => {
              loadRecent();
              setActive(0);
              setOpen(true);
            }}
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded={shown}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={shown && list.choices[at] ? `${listId}-${at}` : undefined}
            placeholder={t("placeholder")}
            autoComplete="off"
            spellCheck={false}
            className="h-12 min-w-0 flex-1 border-0 bg-transparent font-mono text-[17px] text-text outline-none placeholder:text-faint"
          />
          <button
            type="button"
            className={cn(styles.ghost, "max-[640px]:hidden")}
            onClick={async () => {
              const text = await navigator.clipboard?.readText().catch(() => "");
              if (text) onChange(text.trim());
            }}
          >
            <Icon name="clipboard" size={14} strokeWidth={2.2} />
            {t("paste")}
          </button>
          {/* the two keys of the box, as drawn */}
          <span aria-hidden="true" className="flex items-center gap-1.5 max-[640px]:hidden">
            <Kbd>Ctrl V</Kbd>
            <Kbd>/</Kbd>
          </span>
          <button type="submit" aria-disabled={busy || !value.trim()} className={styles.go}>
            {t("check")}
          </button>
        </form>
        {shown ? (
          <Suggestions
            id={listId}
            list={list}
            active={at}
            store={me?.verified_store ?? false}
            onChoose={choose}
            onHover={setActive}
          />
        ) : null}
      </div>
      <p className="mt-2.5 mb-0 text-[13px] text-muted">{t("help")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted">
        {t("try")}
        {SAMPLES.map((s) => (
          <button
            key={s.key}
            type="button"
            className={styles.sample}
            onClick={() => onSample(s.value)}
          >
            {t(`samples.${s.key}`)}
          </button>
        ))}
      </div>
    </section>
  );
}
