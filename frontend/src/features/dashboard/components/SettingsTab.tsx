"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui";
import { DashboardFrame } from "@/features/shell";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  addReply,
  getDetails,
  getRules,
  getStoreSettings,
  listChallenges,
  listReplies,
  removeReply,
  saveDetails,
  saveRules,
  storeReference,
  type Rules,
  acceptFaq,
  dismissFaq,
  faqProposals,
  type FaqProposal,
  preparationDelays,
} from "../api";
import { useSub } from "../useSub";
import { StoreGate } from "./StoreGate";

type Any = Record<string, unknown>;

/**
 * "Ma boutique › Réglages" (drawing dashboard-desktop, tab settings; build map ACC-8, STO-5): the
 * shop's words and address, the automatic rules (they apply: confirm by itself, a message at
 * shipping, a reminder to call, a photo before sending), the alerts (Paramètres › Notifications),
 * the ready replies.
 */
export function SettingsTabScreen() {
  return (
    <StoreGate>
      <SettingsTab />
    </StoreGate>
  );
}

function SettingsTab() {
  const { sub, setSub } = useSub("settings");
  return (
    <DashboardFrame tab="settings" sub={sub} onSub={setSub}>
      <div data-testid="settings-tab">
        {sub === "shop" ? (
          <Shop />
        ) : sub === "rules" ? (
          <RulesBox />
        ) : sub === "alerts" ? (
          <Alerts />
        ) : (
          <Replies />
        )}
      </div>
    </DashboardFrame>
  );
}

const SHOP_FIELDS = ["description", "return_policy_text"] as const;

/** "La boutique" (left card) and "Vos pages et votre numéro" (right card), as drawn. */
function Shop() {
  const t = useTranslations("dashboard.settings.shop");
  const errors = useTranslations("errors.codes");
  const [d, setD] = useState<Any | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getDetails(c.signal).then(
      (x) => {
        setD(x as Any);
        setDraft(Object.fromEntries(SHOP_FIELDS.map((k) => [k, String((x as Any)[k] ?? "")])));
      },
      () => undefined,
    );
    return () => c.abort();
  }, []);
  const name = String(d?.name ?? "");
  return (
    <div className="grid grid-cols-2 items-start gap-4 max-[900px]:grid-cols-1">
      <form
        className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4"
        data-testid="settings-shop"
        onSubmit={async (e) => {
          e.preventDefault();
          setNote(null);
          try {
            const body = Object.fromEntries(
              SHOP_FIELDS.map((k) => [k, draft[k]?.trim() ? draft[k]!.trim() : null]),
            );
            setD((await saveDetails(body)) as Any);
            setNote(t("saved"));
          } catch (er) {
            setNote(
              er instanceof ApiError && errors.has(er.code as never)
                ? errors(er.code as never)
                : t("failed"),
            );
          }
        }}
      >
        <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("k")}
        </p>
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-md bg-panel2 font-mono text-[12px] font-bold">
            {name.slice(0, 2).toUpperCase()}
          </span>
          <span
            className="flex h-10 min-w-0 flex-1 items-center rounded-md border border-line bg-input px-3 text-[13.5px]"
            title={t("nameLocked")}
          >
            {name}
          </span>
        </div>
        <PrepDelay />
        {SHOP_FIELDS.map((k) => (
          <label
            key={k}
            className="flex flex-col gap-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase"
          >
            {t(`fields.${k}`)}
            <textarea
              rows={3}
              value={draft[k] ?? ""}
              onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
              className="rounded-md border border-line bg-input px-3 py-2 font-sans text-[13.5px] tracking-normal text-text normal-case"
            />
          </label>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" data-testid="settings-shop-save">
            {t("save")}
          </Button>
          {note ? (
            <span role="status" className="text-[12.5px] text-muted">
              {note}
            </span>
          ) : null}
          <span className="flex-1" />
          <Link href={ROUTES.setup} className="text-[12.5px] font-bold text-text">
            {t("more")} ›
          </Link>
        </div>
      </form>
      <Pages />
    </div>
  );
}

/** "Vos pages et votre numéro": each page proved by its code (or still to prove), the number. */
function Pages() {
  const t = useTranslations("dashboard.settings.shop");
  const [pages, setPages] = useState<
    {
      id: string;
      status: string;
      store: { platform: string; handle: string | null; url: string };
    }[]
  >([]);
  const [phone, setPhone] = useState<string | null>(null);
  useEffect(() => {
    const c = new AbortController();
    listChallenges(c.signal).then(
      (r) => setPages(r as typeof pages),
      () => undefined,
    );
    getStoreSettings(c.signal).then(
      (s) => setPhone((s as { business_phone?: string | null }).business_phone ?? null),
      () => undefined,
    );
    return () => c.abort();
  }, []);
  // one line per page: the newest challenge of each page counts
  const seen = new Set<string>();
  const rows = pages.filter((p) => {
    const key = p.store.url;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return (
    <section className="rounded-xl border border-line bg-panel p-4" data-testid="settings-pages">
      <p className="m-0 mb-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {t("pagesK")}
      </p>
      <ul className="m-0 list-none divide-y divide-line2 p-0">
        {rows.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1">
              <strong className="block text-[13.5px] capitalize">{p.store.platform}</strong>
              <span className="font-mono text-[11.5px] text-muted">
                {p.store.handle ?? p.store.url}
              </span>
            </span>
            <span
              className={cn(
                "rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase",
                p.status === "verified"
                  ? "border-green text-green"
                  : "border-warn-text text-warn-text",
              )}
            >
              {p.status === "verified" ? t("proved") : t("toProve")}
            </span>
          </li>
        ))}
        <li className="flex items-center gap-3 py-2.5">
          <span className="min-w-0 flex-1">
            <strong className="block text-[13.5px]">{t("numberK")}</strong>
            <span className="font-mono text-[11.5px] text-muted">{phone ?? t("noNumber")}</span>
          </span>
          {phone ? (
            <span className="rounded-sm border border-green px-1.5 py-0.5 font-mono text-[10px] font-bold text-green uppercase">
              {t("confirmed")}
            </span>
          ) : null}
        </li>
      </ul>
      <p className="m-0 mt-2 text-[12px] text-muted">{t("pagesNote")}</p>
    </section>
  );
}

const RULE_SWITCHES = [
  "auto_confirm_in_stock",
  "message_on_ship",
  "photo_before_ship",
  "weekly_summary",
] as const;

function RulesBox() {
  const t = useTranslations("dashboard.settings.rules");
  const locale = useLocale();
  const [rules, setRules] = useState<Rules | null>(null);
  const [govs, setGovs] = useState<{ code: string; name: string }[]>([]);
  useEffect(() => {
    const c = new AbortController();
    getRules(c.signal).then(setRules, () => undefined);
    storeReference(c.signal).then(
      (r) =>
        setGovs(
          (((r as Any).governorates as Any[]) ?? []).map((g) => ({
            code: String(g.code),
            name: nameOf(g.name, locale),
          })),
        ),
      () => undefined,
    );
    return () => c.abort();
  }, [locale]);
  const calls = new Set((rules?.call_before ?? []).map((g) => g.code));
  const save = async (patch: Parameters<typeof saveRules>[0]) => {
    const before = rules;
    try {
      setRules(await saveRules(patch));
    } catch {
      setRules(before);
    }
  };
  return (
    <section
      className="flex max-w-[760px] flex-col divide-y divide-line2 rounded-xl border border-line bg-panel"
      data-testid="settings-rules"
    >
      {RULE_SWITCHES.map((k) => (
        <div key={k} className="flex items-center gap-3 px-4 py-3.5">
          <span className="min-w-0 flex-1">
            <strong className="block text-[14px]">{t(`${k}.k`)}</strong>
            <span className="text-[12.5px] text-muted">{t(`${k}.sub`)}</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={!!rules?.[k]}
            aria-label={t(`${k}.k`)}
            disabled={!rules}
            onClick={() => void save({ [k]: !rules?.[k] })}
            className={cn(
              "relative h-6 w-10 shrink-0 rounded-full border border-line-hi disabled:opacity-60",
              rules?.[k] ? "bg-green" : "bg-panel2",
            )}
            data-testid={`rule-${k}`}
          >
            <span
              className={cn(
                "absolute top-[2px] size-[18px] rounded-full bg-text transition-[inset-inline-start] duration-normal",
                rules?.[k] ? "start-[18px]" : "start-[2px]",
              )}
            />
          </button>
        </div>
      ))}
      <div className="px-4 py-3.5">
        <strong className="block text-[14px]">{t("call_before.k")}</strong>
        <span className="text-[12.5px] text-muted">{t("call_before.sub")}</span>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {govs.map((g) => {
            const on = calls.has(g.code);
            return (
              <button
                key={g.code}
                type="button"
                aria-pressed={on}
                disabled={!rules}
                onClick={() =>
                  void save({
                    call_before: on ? [...calls].filter((c) => c !== g.code) : [...calls, g.code],
                  })
                }
                className={cn(
                  "h-7 rounded-full border px-2.5 text-[12px] font-bold",
                  on ? "border-warn-text text-warn-text" : "border-line text-muted",
                )}
              >
                {g.name}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Alerts() {
  const t = useTranslations("dashboard.settings.alerts");
  return (
    <section
      className="flex max-w-[720px] flex-col gap-2 rounded-xl border border-line bg-panel px-4 py-4"
      data-testid="settings-alerts"
    >
      <p className="m-0 text-[13.5px]">{t("lead")}</p>
      <Link href={`${ROUTES.settings}/notifications`} className="text-[13px] font-bold text-text">
        {t("go")} ›
      </Link>
    </section>
  );
}

function Replies() {
  const t = useTranslations("dashboard.settings.replies");
  const [items, setItems] = useState<{ id: string; title: string; body: string }[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [round, setRound] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    listReplies(c.signal).then(
      (r) => setItems(((r as { items?: unknown[] }).items ?? []) as typeof items),
      () => undefined,
    );
    return () => c.abort();
  }, [round]);
  const reload = () => setRound((n) => n + 1);
  return (
    <section className="flex max-w-[760px] flex-col gap-3" data-testid="settings-replies">
      <FaqProposals />
      <p className="m-0 text-[13.5px] text-muted">{t("lead")}</p>
      <ul className="m-0 list-none divide-y divide-line2 overflow-hidden rounded-xl border border-line bg-panel p-0">
        {items.map((r) => (
          <li key={r.id} className="flex items-start gap-3 px-4 py-3 text-[13.5px]">
            <span className="min-w-0 flex-1">
              <strong className="block">{r.title}</strong>
              <span className="text-muted">{r.body}</span>
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void removeReply(r.id).then(reload, () => undefined)}
            >
              {t("remove")}
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim() || !body.trim()) return;
          await addReply({ title: title.trim(), body: body.trim() }).then(
            () => {
              setTitle("");
              setBody("");
              reload();
            },
            () => undefined,
          );
        }}
      >
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("titlePh")}
          aria-label={t("titlePh")}
          className="h-9 rounded-md border border-line bg-input px-3 text-[13.5px] text-text"
        />
        <textarea
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={t("bodyPh")}
          aria-label={t("bodyPh")}
          className="rounded-md border border-line bg-input px-3 py-2 text-[13.5px] text-text"
        />
        <div>
          <Button type="submit" size="sm" disabled={!title.trim() || !body.trim()}>
            {t("add")}
          </Button>
        </div>
      </form>
    </section>
  );
}

function nameOf(name: unknown, locale: string): string {
  if (typeof name === "string") return name;
  const n = (name ?? {}) as Record<string, string | undefined>;
  return n[locale] ?? n.fr ?? "";
}

/** Questions asked at least 3 times in 30 days about my products: answer once, it becomes a line of
 * my FAQ (shown on my page); or ignore it for 90 days. */
function FaqProposals() {
  const t = useTranslations("dashboard.settings");
  const [items, setItems] = useState<FaqProposal[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [round, setRound] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    faqProposals(c.signal).then(setItems, () => undefined);
    return () => c.abort();
  }, [round]);
  if (items.length === 0) return null;
  const reload = () => setRound((n) => n + 1);
  return (
    <div className="rounded-xl border border-line-hi bg-panel p-4" data-testid="faq-proposals">
      <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {t("faq.k")}
      </p>
      <p className="m-0 mt-1 text-[13px] text-muted">{t("faq.lead")}</p>
      <ul className="m-0 mt-2 flex list-none flex-col gap-3 p-0">
        {items.map((p) => (
          <li key={p.key} className="border-t border-line2 pt-3 text-[13.5px]">
            <strong className="block">« {p.question} »</strong>
            <span className="text-[12px] text-muted">
              {t("faq.asks", { n: p.asks })}
              {p.product ? ` · ${p.product.name}` : ""}
            </span>
            <textarea
              rows={2}
              value={answers[p.key] ?? ""}
              onChange={(e) => setAnswers((a) => ({ ...a, [p.key]: e.target.value }))}
              placeholder={t("faq.answerPh")}
              aria-label={t("faq.answerPh")}
              className="mt-2 w-full rounded-md border border-line bg-input px-3 py-2 text-[13.5px] text-text"
            />
            <div className="mt-1.5 flex gap-2">
              <Button
                size="sm"
                disabled={!(answers[p.key] ?? "").trim()}
                onClick={() =>
                  void acceptFaq(p.key, (answers[p.key] ?? "").trim()).then(reload, () => undefined)
                }
              >
                {t("faq.add")}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void dismissFaq(p.key).then(reload, () => undefined)}
              >
                {t("faq.dismiss")}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "Délai de préparation" (drawn in La boutique): the delay a new product starts with; each product
 * can still say its own in its window. Saved at once (the store's rules). */
function PrepDelay() {
  const t = useTranslations("dashboard.settings.shop");
  const locale = useLocale();
  const [delays, setDelays] = useState<{ code: string; name: unknown }[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => {
    const c = new AbortController();
    preparationDelays(c.signal).then(setDelays, () => undefined);
    getRules(c.signal).then(
      (r) => setChosen((r as { preparation_default?: string }).preparation_default ?? "h24"),
      () => undefined,
    );
    return () => c.abort();
  }, []);
  if (!delays.length || chosen === null) return null;
  return (
    <div data-testid="settings-prep">
      <p className="m-0 mb-1.5 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {t("prepK")}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {delays.map((d) => (
          <button
            key={d.code}
            type="button"
            aria-pressed={chosen === d.code}
            onClick={() => {
              const before = chosen;
              setChosen(d.code);
              void saveRules({ preparation_default: d.code }).catch(() => setChosen(before));
            }}
            className={cn(
              "h-8 rounded-full border px-3 text-[12.5px] font-bold",
              chosen === d.code
                ? "border-text bg-text text-bg"
                : "border-line bg-transparent text-text",
            )}
          >
            {nameOf(d.name, locale)}
          </button>
        ))}
      </div>
    </div>
  );
}
