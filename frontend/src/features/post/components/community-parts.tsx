"use client";

/**
 * Small parts every place of the communities shows the same way (the home's feed and composer, the
 * post page): the live rule check line, the posting limits line, store mentions as fact cards, an
 * author's name as a link, a reply's text with its member mentions, the "modifié" mark.
 */
import { useTranslations } from "next-intl";
import { useState, type MouseEvent, type ReactNode } from "react";

import { Icon } from "@/components/ui";
import { Link, useRouter, useFormatter } from "@/i18n";
import { profileHref, ROUTES, scanReportHref, storeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  claimDraftFrom,
  storeSlugOf,
  type Author,
  type MemberMention,
  type Mention,
  type TextCheck,
} from "../api";
import { mentionPieces, refusedWords, type LimitState } from "../rules";

/**
 * The live check refused the text (drawing "compHasViolation"): what it found, and the way to say
 * it with proof, a claim (the words go to a private draft, never into a link).
 */
export function TextCheckLine({
  check,
  title = "",
  text,
}: {
  check: TextCheck | null;
  /** The title, for the claim draft. */
  title?: string;
  /** The text that was checked (the words are read from it). */
  text: string;
}) {
  const t = useTranslations("post.parts.check");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!check || check.allowed) return null;
  const words = refusedWords(check, text);
  const toClaim = async () => {
    if (busy) return;
    setBusy(true);
    const id = await claimDraftFrom(title, text).catch(() => null);
    router.push(id ? `${ROUTES.newClaim}?about=store&draft=${id}` : ROUTES.newClaim);
  };
  return (
    <div
      role="alert"
      className="mt-2 flex items-start gap-2 text-[13px] leading-[1.5] text-red-text"
      data-testid="text-check"
    >
      <Icon name="alert" size={15} strokeWidth={2.4} className="mt-0.5 shrink-0" />
      <span>
        {t("refused")}
        {words.length > 0 ? (
          <>
            {" "}
            <span className="font-mono font-semibold">{words.join(", ")}</span>.
          </>
        ) : null}{" "}
        {check.suggest === "remove_phone" ? (
          t("removePhone")
        ) : (
          <>
            {t("withProof")}{" "}
            <button
              type="button"
              onClick={() => void toClaim()}
              aria-disabled={busy}
              className="border-0 bg-transparent p-0 font-bold text-red-text underline underline-offset-[3px]"
            >
              {t("fileClaim")}
            </button>
            .
          </>
        )}
      </span>
    </div>
  );
}

/** "Publication en pause jusqu'au…", "limite atteinte", or what is left today. */
export function LimitsLine({
  state,
  action,
}: {
  state: LimitState | null;
  action: "post" | "comment";
}) {
  const t = useTranslations("post.parts.limits");
  const format = useFormatter();
  if (!state) return null;
  const date = (iso: string) =>
    format.dateTime(new Date(iso), {
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    });
  if (state.kind === "suspended")
    return (
      <p role="status" className="mt-2 mb-0 text-[12.5px] text-warn-text" data-testid="limits-line">
        {t("suspended")}
      </p>
    );
  if (state.kind === "paused")
    return (
      <p role="status" className="mt-2 mb-0 text-[12.5px] text-warn-text" data-testid="limits-line">
        {state.until ? t("pausedUntil", { date: date(state.until) }) : t("paused")}
      </p>
    );
  if (state.kind === "rate")
    return (
      <p role="status" className="mt-2 mb-0 text-[12.5px] text-warn-text" data-testid="limits-line">
        {t("rate", { n: state.minutes })}
      </p>
    );
  if (state.left === null && !state.newUntil) return null;
  return (
    <p className="mt-2 mb-0 text-[12px] text-faint" data-testid="limits-line">
      {state.left !== null
        ? t(action === "post" ? "leftPosts" : "leftReplies", { n: state.left })
        : null}
      {state.left !== null && state.newUntil ? " · " : null}
      {state.newUntil ? t("newAccount", { date: date(state.newUntil) }) : null}
    </p>
  );
}

/**
 * A link to a store's page (`/stores/<slug>`): the short name is asked when it is clicked; a store
 * without a page (not verified, not open) opens its public report in Vérifier instead.
 */
export function StoreLink({
  profileId,
  url,
  className,
  children,
}: {
  profileId: string | null;
  url: string;
  className?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const fallback = scanReportHref(url);
  const open = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (!profileId || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
      return;
    event.preventDefault();
    const slug = await storeSlugOf(profileId);
    router.push(slug ? storeHref(slug) : fallback);
  };
  return (
    <Link href={fallback} onClick={(e) => void open(e)} className={className}>
      {children}
    </Link>
  );
}

/** A post's or a reply's author: a member to her profile, a store to its page. */
export function AuthorName({
  author,
  label,
  className,
}: {
  author: Author;
  /** What to show (defaults to the display name). */
  label?: string;
  className?: string;
}) {
  // "@amira" or a Latin store name keeps its order in an Arabic line
  const shown = <bdi>{label ?? author.display_name}</bdi>;
  const cls = cn("font-bold no-underline hover:underline", className);
  if (author.kind === "store" && author.store) {
    return (
      <StoreLink profileId={author.store.profile_id} url={author.store.url} className={cls}>
        {shown}
      </StoreLink>
    );
  }
  if (author.kind === "user" && author.display_name) {
    return (
      <Link href={profileHref(author.display_name)} className={cls}>
        {shown}
      </Link>
    );
  }
  return <strong className={className}>{shown}</strong>;
}

/** A reply's text: the `@nickname` the server recognised link to the member's profile. */
export function BodyText({ text, members }: { text: string; members: readonly MemberMention[] }) {
  const pieces = mentionPieces(
    text,
    members.map((m) => m.nickname),
  );
  return (
    <>
      {pieces.map((p, i) =>
        p.kind === "text" ? (
          <span key={i}>{p.text}</span>
        ) : (
          <Link
            key={i}
            href={profileHref(p.nickname)}
            className="font-bold text-text no-underline hover:underline"
            dir="ltr"
          >
            @{p.nickname}
          </Link>
        ),
      )}
    </>
  );
}

/**
 * The stores a text cites, as small fact cards: where it is, its handle, whether its owner is
 * verified. Only a verified store links to its page; another one to its public report.
 */
export function StoreMentions({ mentions }: { mentions: readonly Mention[] }) {
  const t = useTranslations("post.parts.mention");
  if (mentions.length === 0) return null;
  return (
    <ul className="m-0 mt-3 flex list-none flex-wrap gap-2 p-0" data-testid="store-mentions">
      {mentions.map((m) => {
        const name = m.handle ? `@${m.handle.replace(/^@/, "")}` : m.url;
        const tag = !m.verified
          ? t("unverified")
          : m.verification_kind === "native"
            ? t("verifiedHere")
            : t("verified");
        return (
          <li
            key={`${m.platform}:${m.url}`}
            className="flex min-w-0 items-center gap-2.5 rounded-tile border border-line bg-input py-1.5 ps-2 pe-3 text-[12.5px]"
          >
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-sm border border-line2 text-muted"
            >
              <Icon name="storefront" size={14} strokeWidth={2.2} />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-1.5">
                <strong className="truncate text-[13px] text-text">{name}</strong>
                {m.verified ? (
                  <span className="flex text-red-text">
                    <Icon name="verify" size={13} strokeWidth={2.4} />
                  </span>
                ) : null}
              </span>
              <span className="block text-[11.5px] text-muted">
                {m.platform} · {tag}
              </span>
            </span>
            {m.verified ? (
              <StoreLink
                profileId={m.profile_id ?? null}
                url={m.url}
                className="ms-1 text-[12px] font-bold whitespace-nowrap text-text no-underline hover:underline"
              >
                {t("page")} ›
              </StoreLink>
            ) : (
              <Link
                href={scanReportHref(m.url)}
                className="ms-1 text-[12px] font-bold whitespace-nowrap text-text no-underline hover:underline"
              >
                {t("check")} ›
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** "· modifié" after the time of an edited post or reply. */
export function EditedMark({ at }: { at: string | null | undefined }) {
  const t = useTranslations("post.parts");
  const format = useFormatter();
  if (!at) return null;
  return (
    <span
      className="font-mono text-[11.5px] text-faint"
      title={format.dateTime(new Date(at), {
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
      })}
      data-testid="edited-mark"
    >
      · {t("edited")}
    </span>
  );
}
