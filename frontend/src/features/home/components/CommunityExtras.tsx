"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { ApiError, useMe } from "@/lib/api";
import { postHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  getForYou,
  getMyCommunities,
  getSubjects,
  proposeCommunity,
  type ForYou as ForYouData,
  type MyCommunity,
  type Subject,
} from "../api";
import styles from "../home.module.css";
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
      n: data.answers_to_my_posts.count,
      post: data.answers_to_my_posts.posts[0]?.post,
    },
    {
      key: "replies",
      n: data.replies_to_my_comments.count,
      post: data.replies_to_my_comments.posts[0]?.post,
    },
    { key: "accepted", n: data.accepted.count, post: data.accepted.items[0]?.post },
    {
      key: "unanswered",
      n: data.new_in_my_communities.unanswered,
      slug: data.new_in_my_communities.communities.find((c) => c.unanswered > 0)?.community.slug,
    },
  ] as const;
  const shown = rows.filter((r) => r.n > 0);
  if (shown.length === 0) return null;
  return (
    <SideSection id="side-for-you" title={t("title")}>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {shown.map((r) => {
          const inner = (
            <>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-red-text font-display text-[16px] font-bold text-red-text">
                {r.n}
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-[13.5px]">{t(`${r.key}.title`, { n: r.n })}</strong>
                <span className="block truncate text-[12px] text-muted">
                  {"post" in r && r.post ? `« ${r.post.title} »` : t(`${r.key}.sub`)}
                </span>
              </span>
              <Icon
                name="chevronRight"
                size={14}
                strokeWidth={2.4}
                className="text-muted rtl:-scale-x-100"
              />
            </>
          );
          const cls =
            "flex w-full items-center gap-3 rounded-md border-0 bg-transparent px-1 py-1 text-start text-text no-underline hover:bg-panel2";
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
        <span className="font-mono text-[11px] whitespace-nowrap text-faint">{t("legend")}</span>
      }
    >
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {mine.map((c) => {
          const top = Math.max(1, ...c.pulse.map((d) => d.posts));
          const week = c.pulse.reduce((sum, d) => sum + d.posts, 0);
          return (
            <li key={c.slug}>
              <button
                type="button"
                onClick={() => onPick(c.slug)}
                className="flex w-full items-center gap-3 rounded-md border-0 bg-transparent px-1 py-1.5 text-start text-text hover:bg-panel2"
              >
                <span className="min-w-0 flex-1">
                  <strong className="flex items-center gap-1.5 text-[14px]">
                    #{c.name}
                    {c.new_since_visit > 0 ? (
                      <span aria-hidden="true" className="size-1.5 rounded-full bg-red" />
                    ) : null}
                  </strong>
                  <span className="block text-[12px] text-muted">
                    {t("facts", { unanswered: c.unanswered, week })}
                  </span>
                </span>
                <span aria-hidden="true" className="flex h-6 items-end gap-[2px]">
                  {c.pulse.map((d, i) => (
                    <span
                      key={d.date}
                      className={cn(
                        "w-[3px] rounded-t-[1px]",
                        i === c.pulse.length - 1 ? "bg-red" : "bg-muted",
                      )}
                      style={{ height: `${Math.max(12, (d.posts / top) * 100)}%` }}
                    />
                  ))}
                </span>
                <span
                  className="w-6 text-end font-display text-[15px] font-bold"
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
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      setError(errors.has(code as never) ? errors(code as never) : t("error"));
      setState("idle");
    }
  };

  return (
    <section aria-labelledby="side-propose" className={cn(styles.side, "mt-1")}>
      <div className="rounded-lg border border-dashed border-line-hi p-3.5">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-red-text text-red-text">
            <Icon name="plus" size={16} strokeWidth={2.4} />
          </span>
          <div>
            <h2 id="side-propose" className="m-0 text-[14.5px] font-bold">
              {t("title")}
            </h2>
            <p className="mt-0.5 mb-0 text-[12.5px] text-muted">{t("text")}</p>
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
          <Button
            variant="secondary"
            size="sm"
            className="mt-3 w-full"
            onClick={() => setOpen(true)}
          >
            {t("open")}
          </Button>
        )}
      </div>
    </section>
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
  return (
    <SideSection id="side-subjects" title={t("title")}>
      <div className="flex flex-wrap gap-2">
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
              styles.chip,
              "h-8 gap-1.5 text-[12.5px] no-underline",
              picked === s.key ? "border-text text-text" : "text-text",
            )}
            data-testid="subject-chip"
          >
            {s.label}
            <span className="font-mono text-[11px] text-muted">{s.posts}</span>
          </Link>
        ))}
      </div>
      <p className="mt-2 mb-0 text-[12px] text-faint">{t("note")}</p>
    </SideSection>
  );
}
