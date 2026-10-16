"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { LogoMark } from "@/components/brand";
import { Icon } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { DEMO_NUMBERS, DEMO_STORES } from "@/lib/demo";
import { postHref, ROUTES, scanReportHref } from "@/lib/routes";
import { detect } from "@/lib/scan";
import { cn } from "@/lib/utils";

import { search, type SearchResult } from "../api";
import styles from "../home.module.css";

/** A known store's one-line answer (HOME-5), or null while the endpoint isn't there. */
export interface StoreBrief {
  name: string;
  initials: string;
  verified: boolean;
  tierLabel: string;
  fact: string;
}

/**
 * The hub (drawing "the hub"): one box for a store, a number, a product or a question. A known store
 * answers in place in one line; a number never does (its report is private: it opens Vérifier); words
 * search the communities and the verified stores, never a recommendation.
 */
export function Hub({ brief }: { brief: ((link: string) => Promise<StoreBrief | null>) | null }) {
  const t = useTranslations("home.hub");
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  // the drawn "/" key: it puts the cursor in the box from anywhere on the page
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "");
      if (event.key !== "/" || typing || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<
    | { kind: "store"; link: string; brief: StoreBrief | null }
    | { kind: "number" }
    | { kind: "results"; q: string; results: SearchResult }
    | null
  >(null);
  const [busy, setBusy] = useState(false);
  const found = query.trim() ? detect(query, "buyer") : null;
  const kind =
    found?.kind === "link"
      ? "store"
      : found?.kind === "phone"
        ? "number"
        : query.trim()
          ? "words"
          : null;

  const run = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!found && !query.trim()) return;
    setBusy(true);
    try {
      if (kind === "store" && found) {
        setAnswer({
          kind: "store",
          link: found.value,
          brief: brief ? await brief(found.value).catch(() => null) : null,
        });
      } else if (kind === "number") {
        // A number never answers in place, and never travels in a link: Vérifier asks for it.
        setAnswer({ kind: "number" });
      } else {
        setAnswer({ kind: "results", q: query.trim(), results: await search(query.trim()) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={t("aria")} className="mt-5">
      <form
        onSubmit={run}
        className="rounded-xl border border-line bg-panel p-2 focus-within:border-line-hi"
      >
        <div className="flex h-14 items-center gap-2 rounded-tile border border-line2 bg-input ps-3.5 pe-1.5">
          <LogoMark size={26} className="shrink-0 max-[640px]:hidden" />
          <label htmlFor={id} className="sr-only">
            {t("label")}
          </label>
          <input
            ref={input}
            id={id}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setAnswer(null);
            }}
            placeholder={t("placeholder")}
            autoComplete="off"
            className="h-full min-w-0 flex-1 border-0 bg-transparent font-mono text-[15.5px] text-text outline-none placeholder:font-sans placeholder:text-[14.5px] placeholder:text-faint"
          />
          <span
            role="img"
            aria-label={kind ? t(`kind.${kind}`) : t("kind.none")}
            className="flex shrink-0 gap-[3px] rounded-md border border-line2 p-[3px] max-[640px]:hidden"
          >
            {(["store", "number", "words"] as const).map((k) => (
              <span
                key={k}
                className={cn(
                  "flex size-[26px] items-center justify-center rounded-[7px] text-faint",
                  kind === k && "bg-panel2 text-text shadow-[inset_0_0_0_1px_var(--line-hi)]",
                  kind && kind !== k && "opacity-55",
                )}
              >
                <Icon
                  name={k === "store" ? "storefront" : k === "number" ? "phone" : "search"}
                  size={14}
                  strokeWidth={2.2}
                />
              </span>
            ))}
          </span>
          <button
            type="button"
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-pill border border-line bg-transparent px-2.5 text-[12.5px] font-bold text-text hover:bg-panel2"
            onClick={async () => {
              const text = await navigator.clipboard?.readText().catch(() => "");
              if (text) {
                setQuery(text.trim());
                setAnswer(null);
              }
            }}
          >
            <Icon name="clipboard" size={14} strokeWidth={2.2} />
            {t("paste")}
          </button>
          <span
            aria-hidden="true"
            className="inline-flex h-5 shrink-0 items-center rounded-tag border border-line px-1.5 font-mono text-[11px] text-faint max-[640px]:hidden"
          >
            /
          </span>
          <button
            type="submit"
            aria-disabled={!query.trim() || busy}
            className="inline-flex h-11 shrink-0 items-center rounded-[11px] border-0 bg-red px-5 font-display text-[15px] font-bold text-on-red aria-disabled:bg-panel2 aria-disabled:text-muted aria-disabled:shadow-[inset_0_0_0_1px_var(--line)]"
          >
            {kind === "words" ? t("search") : t("check")}
          </button>
        </div>
      </form>

      {answer?.kind === "store" ? (
        <Link
          href={scanReportHref(answer.link)}
          className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-line bg-panel px-3.5 py-2.5 text-text no-underline hover:border-line-hi"
          data-testid="hub-store"
        >
          {answer.brief ? (
            <>
              <span className={cn(styles.mark, "size-8 rounded-sm text-[12px]")}>
                {answer.brief.initials}
              </span>
              <strong className="text-[14px]">{answer.brief.name}</strong>
              {answer.brief.verified ? (
                <span role="img" aria-label={t("verifiedOwner")} className="flex text-red-text">
                  <Icon name="verify" size={14} strokeWidth={2.4} />
                </span>
              ) : null}
              <span className={styles.chip}>{answer.brief.tierLabel}</span>
              <span className="min-w-[200px] flex-1 text-[13px] leading-[1.4] text-muted">
                {answer.brief.fact}
              </span>
            </>
          ) : (
            <span className="flex-1 text-[13.5px] text-muted">{t("storeReport")}</span>
          )}
          <span className="text-[13px] font-bold whitespace-nowrap">{t("fullReport")} ›</span>
        </Link>
      ) : answer?.kind === "number" ? (
        <div className="mt-2 flex items-center gap-3 rounded-md border border-dashed border-line px-3.5 py-2.5 text-[13.5px] text-muted">
          <Icon name="padlock" size={15} strokeWidth={2.2} />
          <span className="flex-1">{t("numberPrivate")}</span>
          <button
            type="button"
            className="bg-transparent p-0 text-[13px] font-bold text-text underline-offset-2 hover:underline"
            onClick={() => router.push(ROUTES.check)}
          >
            {t("openCheck")} ›
          </button>
        </div>
      ) : answer?.kind === "results" ? (
        <Results q={answer.q} results={answer.results} onClose={() => setAnswer(null)} />
      ) : null}

      <p className="mt-2 mb-0 px-1.5 text-[12.5px] leading-[1.5] text-faint">{t("help")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 px-1.5 text-[12.5px] text-faint">
        {t("try")}
        {(
          [
            ["store", DEMO_STORES.resolved],
            ["number", DEMO_NUMBERS.anyTunisian],
            ["words", t("sampleWords")],
          ] as const
        ).map(([k, value]) => (
          <button
            key={k}
            type="button"
            className="inline-flex h-[26px] cursor-pointer items-center rounded-[7px] border border-line bg-transparent px-[9px] text-[12px] font-semibold text-muted hover:text-text"
            onClick={() => {
              setQuery(value);
              setAnswer(null);
            }}
          >
            {t(`sample.${k}`)}
          </button>
        ))}
      </div>
    </section>
  );
}

function Results({
  q,
  results,
  onClose,
}: {
  q: string;
  results: SearchResult;
  onClose: () => void;
}) {
  const t = useTranslations("home.hub.results");
  const count = results.posts.length + results.stores.length + results.communities.length;
  return (
    <section
      aria-labelledby="hub-results"
      className="mt-3 rounded-lg border border-line bg-panel p-4"
      data-testid="hub-results"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className={styles.k}>{t("k")}</div>
          <h2 id="hub-results" className="m-0 mt-0.5 truncate font-display text-[16px] font-bold">
            {t("title", { q, n: count })}
          </h2>
        </div>
        <button type="button" className={styles.flat} onClick={onClose}>
          {t("close")}
        </button>
      </div>
      {count === 0 ? <p className="mt-2 mb-0 text-[13.5px] text-muted">{t("none")}</p> : null}
      <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0">
        {results.stores.map((s) => (
          <li key={`s-${s.id}`}>
            <Link
              href={s.href}
              className="flex items-center gap-2 rounded-md px-2 py-2 text-text no-underline hover:bg-panel2"
            >
              <Icon name="storefront" size={15} strokeWidth={2.2} className="text-muted" />
              <strong className="text-[14px]">{s.name}</strong>
              <span className="text-[12.5px] text-muted">{t("store")}</span>
            </Link>
          </li>
        ))}
        {results.communities.map((c) => (
          <li key={`c-${c.id}`}>
            <Link
              href={`${ROUTES.home}?feed=community&community=${encodeURIComponent(c.slug)}`}
              className="flex items-center gap-2 rounded-md px-2 py-2 text-text no-underline hover:bg-panel2"
              data-testid="hub-community"
            >
              <Icon name="users" size={15} strokeWidth={2.2} className="text-muted" />
              <strong className="text-[14px]">{c.name}</strong>
              <span className="text-[12.5px] text-muted">{t("community")}</span>
            </Link>
          </li>
        ))}
        {results.posts.map((p) => (
          <li key={`p-${p.id}`}>
            <Link
              href={postHref(p.id)}
              className="flex flex-col rounded-md px-2 py-2 text-text no-underline hover:bg-panel2"
              data-testid="hub-post"
            >
              <strong className="text-[14px]">{p.title}</strong>
              <span className="text-[12.5px] text-muted">{p.community}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-2 mb-0 text-[12px] text-faint">{t("note")}</p>
    </section>
  );
}
