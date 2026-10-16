"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";

import { Button, Icon } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { ApiError, useMe } from "@/lib/api";
import { postHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  getForYou,
  getMyCommunities,
  getMyProposals,
  getSubjects,
  proposeCommunity,
  type ForYou as ForYouData,
  type MyCommunity,
  type Proposal,
  type Subject,
} from "../api";
import { SideSection } from "./LitigesSide";

/** "POUR VOUS ICI": what moved for the reader, a number, what it is, one click to see it (COM-5). */
export function ForYou({ onPick }: { onPick: (slug: string) => void }) {
  const t = useTranslations("home.side.forYou");
  const { isSignedIn } = useMe();
  const [data, setData] = useState<ForYouData | null>(null);
  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    getForYou(controller.signal).then(setData, () => undefined);
    return () => controller.abort();
  }, [isSignedIn]);
  if (!data) return null;
  const rows = [
    {
      key: "answers",
      fresh: true,
      n: data.answers_to_my_posts.count,
      post: data.answers_to_my_posts.posts[0]?.post,
    },
    {
      key: "replies",
      fresh: true,
      n: data.replies_to_my_comments.count,
      post: data.replies_to_my_comments.posts[0]?.post,
    },
    { key: "accepted", fresh: false, n: data.accepted.count, post: data.accepted.items[0]?.post },
    {
      key: "unanswered",
      fresh: false,
      n: data.new_in_my_communities.unanswered,
      slug: data.new_in_my_communities.communities.find((c) => c.unanswered > 0)?.community.slug,
    },
  ] as const;
  const shown = rows.filter((r) => r.n > 0);
  if (shown.length === 0) return null;
  return (
    <SideSection id="side-for-you" title={t("title")}>
      <ul className="m-0 -mx-2 mt-1.5 flex list-none flex-col p-0">
        {shown.map((r) => {
          const inner = (
            <>
              {/* drawing: what answers the reader in red, the rest neutral */}
              <span
                className={cn(
                  "flex size-[38px] shrink-0 items-center justify-center rounded-[11px] border bg-input font-mono text-[16px] font-semibold",
                  r.fresh ? "border-red/45 text-red-text" : "border-line2 text-text",
                )}
              >
                {r.n}
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-[13.5px] leading-[1.3]">
                  {t(`${r.key}.title`, { n: r.n })}
                </strong>
                <span className="mt-px block truncate text-[12px] text-muted">
                  {"post" in r && r.post ? `« ${r.post.title} »` : t(`${r.key}.sub`)}
                </span>
              </span>
              <Icon
                name="chevronRight"
                size={14}
                strokeWidth={2.4}
                className="shrink-0 text-faint rtl:-scale-x-100"
              />
            </>
          );
          const cls =
            "flex w-full items-center gap-3 rounded-tile border-0 bg-transparent p-2 text-start text-text no-underline hover:bg-panel2";
          return (
            <li key={r.key}>
              {"post" in r && r.post ? (
                <Link href={postHref(r.post.id)} className={cls}>
                  {inner}
                </Link>
              ) : (
                <button
                  type="button"
                  className={cls}
                  onClick={() => "slug" in r && r.slug && onPick(r.slug)}
                >
                  {inner}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </SideSection>
  );
}

/** "VOS COMMUNAUTÉS": each as a pulse (the week's posts as bars) and what is new since the last visit. */
export function Pulse({ onPick }: { onPick: (slug: string) => void }) {
  const t = useTranslations("home.side.pulse");
  const { isSignedIn } = useMe();
  const [mine, setMine] = useState<MyCommunity[]>([]);
  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    getMyCommunities(controller.signal).then(setMine, () => undefined);
    return () => controller.abort();
  }, [isSignedIn]);
  if (mine.length === 0) return null;
  return (
    <SideSection
      id="side-pulse"
      title={t("title")}
      action={
        <span className="font-mono text-[10.5px] whitespace-nowrap text-faint">{t("legend")}</span>
      }
    >
      <ul className="m-0 -mx-2 mt-1.5 flex list-none flex-col p-0">
        {mine.map((c) => {
          const top = Math.max(1, ...c.pulse.map((d) => d.posts));
          const week = c.pulse.reduce((sum, d) => sum + d.posts, 0);
          return (
            <li key={c.slug}>
              <button
                type="button"
                onClick={() => onPick(c.slug)}
                className="flex w-full items-center gap-3 rounded-tile border-0 bg-transparent p-2 text-start text-text hover:bg-panel2"
              >
                <span className="min-w-0 flex-1">
                  <strong className="flex items-center gap-1.5 text-[13.5px]">
                    <span className="truncate">
                      <bdi>#{c.name}</bdi>
                    </span>
                    {c.new_since_visit > 0 ? (
                      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-red" />
                    ) : null}
                  </strong>
                  <span className="mt-px block truncate text-[11.5px] text-muted">
                    {t("facts", { unanswered: c.unanswered, week })}
                  </span>
                </span>
                <span aria-hidden="true" className="flex h-6 shrink-0 items-end gap-[2px]">
                  {c.pulse.map((d, i) => (
                    <span
                      key={d.date}
                      className={cn(
                        "w-1 rounded-[1.5px]",
                        i === c.pulse.length - 1 ? "bg-red" : "bg-line-hi",
                      )}
                      style={{ height: Math.max(3, Math.round((d.posts / top) * 24)) }}
                    />
                  ))}
                </span>
                <span
                  className="w-[26px] shrink-0 text-end font-mono text-[13.5px] font-semibold"
                  title={t("newTitle")}
                >
                  {c.new_since_visit}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </SideSection>
  );
}

/** "Il manque une communauté ?": a member proposes, an admin decides with a reason (COM-1). */
export function ProposeCommunity() {
  const t = useTranslations("home.side.propose");
  const errors = useTranslations("errors.codes");
  const { isSignedIn } = useMe();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [reason, setReason] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  if (!isSignedIn) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState("busy");
    setError(null);
    try {
      await proposeCommunity({
        name: name.trim(),
        description: description.trim(),
        reason: reason.trim(),
      });
      setState("sent");
      setRound((n) => n + 1);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      setError(errors.has(code as never) ? errors(code as never) : t("error"));
      setState("idle");
    }
  };

  return (
    <section aria-labelledby="side-propose" className="mt-4 first:mt-0">
      <div className="rounded-lg border border-dashed border-line-hi p-3.5">
        <div className="flex items-center gap-3">
          <span className="flex size-[38px] shrink-0 items-center justify-center rounded-[11px] border border-red/45 bg-input text-red-text">
            <Icon name="plus" size={18} strokeWidth={2.6} />
          </span>
          <div className="min-w-0 flex-1">
            <h2
              id="side-propose"
              className="m-0 font-display text-[14.5px] font-bold tracking-[-0.01em]"
            >
              {t("title")}
            </h2>
            <p className="mt-0.5 mb-0 text-[12px] leading-[1.4] text-muted">{t("text")}</p>
          </div>
        </div>
        {state === "sent" ? (
          <p role="status" className="mt-3 mb-0 text-[13px] text-green">
            {t("sent")}
          </p>
        ) : open ? (
          <form onSubmit={submit} className="mt-3 flex flex-col gap-2" data-testid="propose-form">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder={t("name")}
              aria-label={t("name")}
              className="h-10 rounded-md border border-line bg-input px-3 text-[14px] text-text"
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder={t("description")}
              aria-label={t("description")}
              className="rounded-md border border-line bg-input px-3 py-2 text-[13.5px] text-text"
            />
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              placeholder={t("reason")}
              aria-label={t("reason")}
              className="rounded-md border border-line bg-input px-3 py-2 text-[13.5px] text-text"
            />
            {error ? (
              <p role="alert" className="m-0 text-[12.5px] text-red-text">
                {error}
              </p>
            ) : null}
            <Button type="submit" size="sm" disabled={state === "busy" || name.trim().length < 3}>
              {t("send")}
            </Button>
          </form>
        ) : (
          <button
            type="button"
            className="mt-3 h-9 w-full cursor-pointer rounded-md border border-line-hi bg-transparent text-[13px] font-bold text-text hover:bg-panel2"
            onClick={() => setOpen(true)}
          >
            {t("open")}
          </button>
        )}
      </div>
      <MyProposals key={round} />
    </section>
  );
}

const PROPOSAL_TONE: Record<Proposal["status"], string> = {
  pending: "border-line text-muted",
  accepted: "border-ok-line text-green",
  refused: "border-line-hi text-text",
};

/**
 * "Mes propositions": what she proposed, where it stands, and once decided the admin's written
 * reason and the community that was created (decisions "Communities proposed by members").
 */
function MyProposals() {
  const t = useTranslations("home.side.propose.mine");
  const format = useFormatter();
  const [items, setItems] = useState<Proposal[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    getMyProposals(controller.signal).then(setItems, () => undefined);
    return () => controller.abort();
  }, []);
  if (items.length === 0) return null;
  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short" });
  return (
    <div className="mt-3 px-1" data-testid="my-proposals">
      <h3 className="m-0 text-[11.5px] font-normal text-faint">{t("title")}</h3>
      <ul className="m-0 mt-1.5 flex list-none flex-col gap-2 p-0">
        {items.map((p) => (
          <li key={p.id} className="rounded-tile border border-line2 px-3 py-2">
            <div className="flex items-center gap-2">
              <strong className="min-w-0 flex-1 truncate text-[13px]">
                <bdi>#{p.name}</bdi>
              </strong>
              <span
                className={cn(
                  "inline-flex h-5 items-center rounded-xs border px-1.5 text-[11px] font-bold",
                  PROPOSAL_TONE[p.status],
                )}
              >
                {t(`status.${p.status}`)}
              </span>
            </div>
            <p className="m-0 mt-0.5 font-mono text-[11px] text-faint">
              {p.decided_at
                ? t("decidedOn", { sent: date(p.created_at), decided: date(p.decided_at) })
                : t("sentOn", { date: date(p.created_at) })}
            </p>
            {p.decision_reason ? (
              <p className="m-0 mt-1 text-[12px] leading-[1.45] text-text-soft">
                <span className="text-muted">{t("reason")}</span> {p.decision_reason}
              </p>
            ) : null}
            {p.community ? (
              <Link
                href={`${ROUTES.home}?feed=community&community=${encodeURIComponent(p.community.slug)}`}
                className="mt-1 inline-block text-[12px] font-bold text-text"
              >
                {t("open", { name: p.community.name })} ›
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "SUJETS DE LA SEMAINE": what people talk about (never a store, never a person). */
export function Subjects({ community }: { community: string | null }) {
  const t = useTranslations("home.side.subjects");
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const picked = useSearchParams().get("subject");
  useEffect(() => {
    const controller = new AbortController();
    getSubjects(community, controller.signal).then(setSubjects, () => undefined);
    return () => controller.abort();
  }, [community]);
  if (subjects.length === 0) return null;
  // drawing: the size says how much people talk about it (relative to the week's top subject)
  const top = Math.max(1, ...subjects.map((s) => s.posts));
  const size = (n: number) =>
    n >= top * 0.75
      ? "h-[34px] border-line-hi px-[13px] text-[14px] font-bold text-text"
      : n >= top * 0.5
        ? "h-[30px] border-line px-2.5 text-[13px] font-semibold text-muted"
        : "h-[27px] border-line px-2.5 text-[12px] font-semibold text-muted";
  return (
    <SideSection id="side-subjects" title={t("title")}>
      <div className="mt-[11px] flex flex-wrap items-center gap-1.5">
        {subjects.map((s) => (
          // a click shows only that subject's posts (open question 9)
          <Link
            key={s.key}
            href={
              picked === s.key
                ? `${ROUTES.home}?feed=community`
                : `${ROUTES.home}?feed=community&subject=${encodeURIComponent(s.key)}`
            }
            aria-current={picked === s.key ? "true" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border no-underline hover:text-text",
              picked === s.key
                ? "h-[30px] border-text bg-text px-2.5 text-[13px] font-bold text-bg hover:text-bg"
                : size(s.posts),
            )}
            data-testid="subject-chip"
          >
            {s.label}
            <span className="font-mono text-[10.5px] font-medium opacity-70">{s.posts}</span>
          </Link>
        ))}
      </div>
      <p className="mt-2.5 mb-0 text-[11.5px] leading-[1.5] text-faint">{t("note")}</p>
    </SideSection>
  );
}
