"use client";

import { useTranslations } from "next-intl";

import { Avatar, Chip, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { shortId } from "@/lib/ids";
import { postHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  checkedText,
  markText,
  sliceSegments,
  spanMark,
  type ModItem,
  type Segment,
  type TextCheck,
} from "../../data";
import { Age, useWhen } from "../kit";
import { useCodeWords } from "./words";

/** The text with what the check found marked: phone numbers in amber, label words in red. */
function Marked({ segments }: { segments: readonly Segment[] }) {
  const t = useTranslations("modCommunity.case.check");
  return (
    <>
      {segments.map((s, i) =>
        s.mark ? (
          <mark
            key={i}
            title={t(s.mark === "phone" ? "phoneMark" : "wordMark")}
            className={cn(
              "rounded-xs px-0.5",
              s.mark === "phone" ? "bg-warn-bg text-warn-text" : "bg-red-bg text-red-text",
            )}
            data-mark={s.mark}
          >
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

function initials(name: string): string {
  return (
    name
      .replace(/^@/, "")
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "·"
  );
}

/**
 * The post or the comment as members see it in the app: who wrote it (a store shows as the
 * store), when, the title or the post it answers, the text, the price of a store post, its
 * photos with their facts, the stores it names.
 */
export function ContentShown({
  item,
  check,
  now,
}: {
  item: ModItem;
  check: TextCheck | null;
  now: number;
}) {
  const t = useTranslations("modCommunity.case");
  const words = useCodeWords();
  const when = useWhen();
  const c = item.content;
  const comment = item.target_type === "comment";
  const { text, titleEnd } = checkedText(item);
  const segments = markText(text, check?.spans ?? [], spanMark(check), check?.label_words ?? []);
  const title = comment ? null : sliceSegments(segments, 0, titleEnd);
  const body = comment ? segments : sliceSegments(segments, titleEnd + 1, text.length);
  const store = item.author?.store ?? null;
  const name = store?.handle
    ? `@${store.handle}`
    : (item.author?.display_name ?? t("unknownAuthor"));
  return (
    <article
      className={cn(
        "overflow-hidden rounded-xl border bg-panel",
        item.status === "visible" ? "border-line" : "border-dashed border-line-hi",
      )}
      data-testid="modc-shown"
    >
      <header className="flex items-center gap-2.5 border-b border-line2 px-4 py-3">
        <Avatar size="md" tone={store ? "dark" : "plain"}>
          {initials(name)}
        </Avatar>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <strong className="truncate text-[14px]">{name}</strong>
            {store?.verified ? (
              <Chip variant="green">
                <Icon name="shieldCheck" size={11} />
                {store.verification_kind === "native" ? t("verifiedHere") : t("verified")}
              </Chip>
            ) : null}
            <Chip variant="neutral">{words.kind(c.kind)}</Chip>
          </span>
          <span className="block text-[12px] text-muted">
            {item.community.name} · <Age since={c.created_at} now={now} />
            {c.edited_at ? ` · ${t("edited", { at: when(c.edited_at) })}` : ""}
          </span>
        </span>
        <Link
          href={postHref(item.post_id)}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12.5px] font-bold text-text no-underline hover:border-line-hi"
          data-testid="modc-open-post"
        >
          {t("openPost")}
          <Icon name="arrowRight" size={13} className="rtl:rotate-180" />
        </Link>
      </header>
      <div className="flex flex-col gap-2.5 px-4 py-3.5">
        {comment ? (
          <p className="m-0 text-[12.5px] text-muted">
            {t("answers")} <strong className="text-text">{c.title}</strong>
          </p>
        ) : (
          <h3 className="m-0 font-display text-[19px] leading-tight font-bold">
            <Marked segments={title ?? []} />
          </h3>
        )}
        <p className="m-0 text-[14px] leading-[1.6] [overflow-wrap:anywhere] whitespace-pre-wrap">
          <Marked segments={body} />
        </p>
        {c.price ? (
          <p className="m-0 font-mono text-[14px] font-bold">
            {c.price} {c.currency ?? ""}
          </p>
        ) : null}
        {c.media.length ? <Media media={c.media} /> : null}
        {c.mentions.length ? (
          <p className="m-0 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
            <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase">
              {t("mentions")}
            </span>
            {c.mentions.map((m, i) => (
              <Chip key={i} variant="strong">
                {String(m.platform ?? "")} {m.handle ? `@${String(m.handle)}` : ""}
              </Chip>
            ))}
          </p>
        ) : null}
        {c.removal_reason ? (
          <p className="m-0 rounded-md border border-line2 bg-input px-3 py-2 text-[12.5px] text-muted">
            <strong className="text-text">{t("removalReason")}</strong> {c.removal_reason}
          </p>
        ) : null}
      </div>
    </article>
  );
}

/** The photos of the content, each with what is known about it (facts, never a verdict). */
function Media({ media }: { media: ModItem["content"]["media"] }) {
  const t = useTranslations("modCommunity.case");
  const words = useCodeWords();
  return (
    <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2 p-0">
      {media.map((m) => {
        const facts = m.facts;
        return (
          <li key={m.id} className="overflow-hidden rounded-tile border border-line bg-input">
            {m.thumb_url || m.url ? (
              <a href={m.url ?? m.thumb_url ?? undefined} target="_blank" rel="noreferrer">
                {/* A picture of the post, served by the API: next/image can't optimise it. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={m.thumb_url ?? m.url ?? ""}
                  alt=""
                  className="aspect-square w-full object-cover"
                />
              </a>
            ) : (
              <span className="grid aspect-square place-items-center text-faint">
                <Icon name="image" size={20} />
              </span>
            )}
            <div className="flex flex-col gap-1 px-2 py-1.5 text-[11px] leading-snug">
              <span className="flex items-center gap-1 text-muted">
                <Icon name="eye" size={11} />
                {t("check.media", { state: words.mediaCheck(m.check?.state ?? "not_checked") })}
              </span>
              {facts?.registered_original_of ? (
                <a
                  href={facts.registered_original_of.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-bold text-red-text"
                >
                  {t("photo.registered", {
                    who: `${facts.registered_original_of.platform} @${facts.registered_original_of.handle ?? ""}`,
                  })}
                </a>
              ) : null}
              {facts?.seen_earlier_on ? (
                <a
                  href={facts.seen_earlier_on.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-bold text-warn-text"
                >
                  {t("photo.seen", {
                    who: `${facts.seen_earlier_on.platform} @${facts.seen_earlier_on.handle ?? ""}`,
                  })}
                </a>
              ) : null}
              <span className="font-mono text-[10px] text-faint" title={m.id}>
                {shortId(m.id)} · {m.width && m.height ? `${m.width}×${m.height}` : m.mime}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
