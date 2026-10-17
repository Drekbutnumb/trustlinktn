"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui";
import { StoreReturnsEditor } from "@/features/setup";
import { DashboardFrame } from "@/features/shell";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { useLookupWords } from "@/lib/lookups";
import { formatDinars } from "@/lib/money";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  addReply,
  cancelHolidays,
  getDetails,
  getRules,
  getStoreSettings,
  listChallenges,
  listReplies,
  pauseStore,
  planHolidays,
  removeReply,
  resumeStore,
  saveDetails,
  saveRules,
  storeReference,
  updateReply,
  weeklyPreview,
  type Rules,
  type StoreSettings,
  type WeeklyPreview,
  acceptFaq,
  dismissFaq,
  faqProposals,
  type FaqProposal,
  preparationDelays,
} from "../api";
import { dayOf } from "../tools";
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
          <div className="grid grid-cols-2 items-start gap-4 max-[1000px]:grid-cols-1">
            <OpeningBox />
            <RulesBox />
          </div>
        ) : sub === "alerts" ? (
          <div className="grid grid-cols-2 items-start gap-4 max-[1000px]:grid-cols-1">
            <Alerts />
            <MondayBox />
          </div>
        ) : (
          <Replies />
        )}
      </div>
    </DashboardFrame>
  );
}

// The returns are the set-up's own editor (a ready rule or the store's words, saved by itself): a
// plain box here showed nothing for a ready rule and its words collided with it.
const SHOP_FIELDS = ["description"] as const;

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
        <div className="flex flex-col gap-1" data-testid="settings-returns">
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("fields.return_policy_text")}
          </p>
          <StoreReturnsEditor />
        </div>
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
  const words = useLookupWords();
  const [pages, setPages] = useState<
    {
      id: string;
      status: string;
      method?: string | null;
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
        {rows.map((p) => {
          // a store born here has its page on TrustLinkTN, verified by its e-mail, not by a code
          const bornHere = p.store.platform === "trustlinktn";
          return (
            <li
              key={p.id}
              className="flex items-center gap-3 py-2.5"
              data-platform={p.store.platform}
            >
              <span className="min-w-0 flex-1">
                <strong className="block text-[13.5px]">
                  {bornHere ? t("bornHere") : words.named("platforms", p.store.platform)}
                </strong>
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
                {p.status === "verified"
                  ? bornHere || p.method === "email"
                    ? t("byEmail")
                    : t("proved")
                  : t("toProve")}
              </span>
            </li>
          );
        })}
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
          <ReplyRow key={r.id} reply={r} onChanged={reload} />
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

/** One ready reply: "Modifier" in place (the same guards as a new one), "Retirer". */
function ReplyRow({
  reply,
  onChanged,
}: {
  reply: { id: string; title: string; body: string };
  onChanged: () => void;
}) {
  const t = useTranslations("dashboard.settings.replies");
  const te = useTranslations("dashboard.settings.replyEdit");
  const errors = useTranslations("errors.codes");
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(reply.title);
  const [body, setBody] = useState(reply.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!editing)
    return (
      <li className="flex items-start gap-3 px-4 py-3 text-[13.5px]" data-testid="ready-reply">
        <span className="min-w-0 flex-1">
          <strong className="block">{reply.title}</strong>
          <span className="text-muted">{reply.body}</span>
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setTitle(reply.title);
            setBody(reply.body);
            setError(null);
            setEditing(true);
          }}
          data-testid="ready-reply-edit"
        >
          {te("edit")}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void removeReply(reply.id).then(onChanged, () => undefined)}
        >
          {t("remove")}
        </Button>
      </li>
    );
  return (
    <li className="px-4 py-3 text-[13.5px]" data-testid="ready-reply">
      <form
        className="flex flex-col gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim() || !body.trim()) return;
          setBusy(true);
          setError(null);
          try {
            await updateReply(reply.id, { title: title.trim(), body: body.trim() });
            setEditing(false);
            onChanged();
          } catch (er) {
            setError(
              er instanceof ApiError && errors.has(er.code as never)
                ? errors(er.code as never)
                : te("failed"),
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value.slice(0, 64))}
          aria-label={t("titlePh")}
          className="h-9 rounded-md border border-line bg-input px-3 text-[13.5px] text-text"
        />
        <textarea
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-label={t("bodyPh")}
          className="rounded-md border border-line bg-input px-3 py-2 text-[13.5px] text-text"
        />
        {error ? (
          <p role="alert" className="m-0 text-[12.5px] text-red-text">
            {error}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button
            type="submit"
            size="sm"
            disabled={busy || !title.trim() || !body.trim()}
            data-testid="ready-reply-save"
          >
            {te("save")}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(false)}>
            {te("cancel")}
          </Button>
        </div>
      </form>
    </li>
  );
}

/** A switch as drawn in Réglages (role switch, the green when on). */
function Switch({
  on,
  label,
  disabled,
  onFlip,
  testId,
}: {
  on: boolean;
  label: string;
  disabled?: boolean;
  onFlip: () => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onFlip}
      className={cn(
        "relative h-6 w-10 shrink-0 rounded-full border border-line-hi disabled:opacity-60",
        on ? "bg-green" : "bg-panel2",
      )}
      data-testid={testId}
    >
      <span
        className={cn(
          "absolute top-[2px] size-[18px] rounded-full bg-text transition-[inset-inline-start] duration-normal",
          on ? "start-[18px]" : "start-[2px]",
        )}
      />
    </button>
  );
}

/** A card's head as drawn: the tab's dot, the mono kicker, a rule fading out. */
function Head({ children }: { children: ReactNode }) {
  return (
    <div className="mb-1 flex items-center gap-2.5">
      <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
      <h2 className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
        {children}
      </h2>
      <span aria-hidden className="h-px flex-1 bg-linear-to-r from-line to-transparent" />
    </div>
  );
}

/**
 * "Ouverture" (drawing dashboard-desktop, Réglages › Règles, left card; holes 2026-10-16): the pause
 * switch, the night reply (one automatic answer per conversation and night, never counted as the
 * store's answer) and "Congés prévus": the store pauses itself on the first day and reopens after
 * the last; the orders already placed go on.
 */
function OpeningBox() {
  const t = useTranslations("dashboard.settings.opening");
  const errors = useTranslations("errors.codes");
  const format = useFormatter();
  const [s, setS] = useState<StoreSettings | null>(null);
  const [rules, setRules] = useState<Rules | null>(null);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    getStoreSettings(c.signal).then(
      (x) => {
        setS(x);
        setFirst(x.holidays?.first_day ?? dayOf(new Date()));
        setLast(x.holidays?.last_day ?? dayOf(new Date(), 3));
      },
      () => undefined,
    );
    getRules(c.signal).then(setRules, () => undefined);
    return () => c.abort();
  }, []);
  const run = async (work: () => Promise<StoreSettings>) => {
    setBusy(true);
    setSay(null);
    try {
      setS(await work());
    } catch (e) {
      setSay(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  const date = (d: string) =>
    format.dateTime(new Date(`${d}T12:00:00`), { day: "numeric", month: "long" });
  const paused = s?.status === "paused";
  const canPause = s?.status === "open" || s?.status === "paused";
  return (
    <section
      className="rounded-xl border border-line bg-panel px-4 py-4"
      data-testid="settings-opening"
    >
      <Head>{t("k")}</Head>
      <div className="flex items-center gap-3 border-b border-line2 py-3">
        <span className="min-w-0 flex-1">
          <strong className="block text-[13.5px]">{t("pause.k")}</strong>
          <span className="text-[12.5px] text-muted">
            {paused && s?.paused_by === "holiday" && s.holidays
              ? t("pause.holiday", { last: date(s.holidays.last_day) })
              : t("pause.sub")}
          </span>
        </span>
        <Switch
          on={paused}
          label={t("pause.k")}
          disabled={!canPause || busy}
          onFlip={() => void run(paused ? resumeStore : pauseStore)}
          testId="opening-pause"
        />
      </div>
      <div className="flex items-center gap-3 border-b border-line2 py-3">
        <span className="min-w-0 flex-1">
          <strong className="block text-[13.5px]">{t("night.k")}</strong>
          <span className="text-[12.5px] text-muted">{t("night.sub")}</span>
        </span>
        <Switch
          on={!!rules?.night_reply}
          label={t("night.k")}
          disabled={!rules}
          onFlip={() => {
            const before = rules;
            void saveRules({ night_reply: !rules?.night_reply }).then(setRules, () =>
              setRules(before),
            );
          }}
          testId="opening-night"
        />
      </div>
      <p className="m-0 mt-3.5 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {t("holidays.k")}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="opening-holidays">
        <button
          type="button"
          aria-pressed={!s?.holidays}
          disabled={!s || busy}
          onClick={() => void run(cancelHolidays)}
          className={chipOf(!s?.holidays)}
        >
          {t("holidays.none")}
        </button>
        {s?.holidays ? (
          <span className={chipOf(true)} data-testid="opening-holidays-planned">
            {t("holidays.range", {
              first: date(s.holidays.first_day),
              last: date(s.holidays.last_day),
            })}
          </span>
        ) : null}
      </div>
      <form
        className="mt-2.5 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (first && last) void run(() => planHolidays(first, last));
        }}
      >
        <label className="flex flex-col gap-1 text-[12px] text-muted">
          {t("holidays.from")}
          <input
            type="date"
            value={first}
            min={dayOf(new Date())}
            onChange={(e) => setFirst(e.target.value)}
            className="h-9 rounded-md border border-line bg-input px-2 text-[13px] text-text"
            data-testid="holidays-first"
          />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-muted">
          {t("holidays.to")}
          <input
            type="date"
            value={last}
            min={first || dayOf(new Date())}
            onChange={(e) => setLast(e.target.value)}
            className="h-9 rounded-md border border-line bg-input px-2 text-[13px] text-text"
            data-testid="holidays-last"
          />
        </label>
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          className="h-9"
          disabled={!canPause || busy || !first || !last}
          data-testid="holidays-save"
        >
          {t("holidays.save")}
        </Button>
      </form>
      {say ? (
        <p role="alert" className="m-0 mt-2 text-[12.5px] text-red-text">
          {say}
        </p>
      ) : null}
      <p className="m-0 mt-2 text-[12px] leading-[1.45] text-faint">{t("holidays.note")}</p>
    </section>
  );
}

const chipOf = (on: boolean) =>
  cn(
    "inline-flex h-8 items-center rounded-full border px-3 text-[12.5px] font-bold",
    on ? "border-text bg-text text-bg" : "border-line bg-transparent text-text",
  );

/**
 * "Le résumé du lundi" (drawing dashboard-desktop, Réglages › Alertes, right card): the switch and
 * "Ce que vous recevrez lundi à 9 h", the five lines as the summary words them, with the numbers of
 * the last whole week. Facts only.
 */
function MondayBox() {
  const t = useTranslations("dashboard.settings.monday");
  const tr = useTranslations("dashboard.settings.rules");
  const format = useFormatter();
  const locale = useLocale();
  const [p, setP] = useState<WeeklyPreview | null>(null);
  const [rules, setRules] = useState<Rules | null>(null);
  useEffect(() => {
    const c = new AbortController();
    weeklyPreview(c.signal).then(setP, () => undefined);
    getRules(c.signal).then(setRules, () => undefined);
    return () => c.abort();
  }, []);
  const diff = p ? p.orders - p.orders_before : 0;
  const lines = p
    ? [
        diff > 0
          ? t("lines.ordersMore", { n: p.orders, diff })
          : diff < 0
            ? t("lines.ordersLess", { n: p.orders, diff: -diff })
            : t("lines.ordersSame", { n: p.orders }),
        p.returned
          ? p.returned_top_governorate
            ? t("lines.returnedFrom", {
                n: p.returned,
                place: nameOf(p.returned_top_governorate.name, locale),
              })
            : t("lines.returned", { n: p.returned })
          : t("lines.returnedNone"),
        p.best_product ? t("lines.best", { product: p.best_product.name }) : t("lines.bestNone"),
        p.answer_hours_avg != null
          ? t("lines.answer", { h: Math.max(1, Math.round(p.answer_hours_avg)) })
          : t("lines.answerNone"),
        Number(p.cash_waiting) > 0
          ? t("lines.cash", { v: formatDinars(p.cash_waiting, locale) })
          : t("lines.cashNone"),
      ]
    : [];
  const day = (d: string) =>
    format.dateTime(new Date(`${d}T12:00:00`), { day: "numeric", month: "long" });
  return (
    <section
      className="rounded-xl border border-line bg-panel px-4 py-4"
      data-testid="settings-monday"
    >
      <Head>{t("k")}</Head>
      <div className="flex items-center gap-3 py-3">
        <span className="min-w-0 flex-1">
          <strong className="block text-[13.5px]">{tr("weekly_summary.k")}</strong>
          <span className="text-[12.5px] text-muted">{tr("weekly_summary.sub")}</span>
        </span>
        <Switch
          on={!!rules?.weekly_summary}
          label={tr("weekly_summary.k")}
          disabled={!rules}
          onFlip={() => {
            const before = rules;
            void saveRules({ weekly_summary: !rules?.weekly_summary }).then(setRules, () =>
              setRules(before),
            );
          }}
          testId="monday-switch"
        />
      </div>
      {p ? (
        <div
          className="rounded-lg border border-line2 bg-input px-3.5 py-3"
          data-testid="monday-preview"
        >
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("previewK")}
          </p>
          <ol className="m-0 list-none p-0">
            {lines.map((line, i) => (
              <li key={i} className="mt-2 flex gap-2.5 text-[13px] leading-[1.45]">
                <span className="font-mono text-[11px] font-bold text-(--tint)">{i + 1}</span>
                <span>{line}</span>
              </li>
            ))}
          </ol>
          <p className="m-0 mt-2.5 text-[11.5px] text-faint">
            {t("week", { from: day(p.week_start), to: day(p.week_end) })}{" "}
            {!rules?.weekly_summary ? t("off") : !p.would_send ? t("nothing") : ""}
          </p>
        </div>
      ) : null}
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
