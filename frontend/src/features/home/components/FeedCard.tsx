"use client";

import { useTranslations } from "next-intl";
import { useState, type CSSProperties } from "react";

import { usePresence } from "@/components/motion";
import { Icon } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { useLookupWords } from "@/lib/lookups";
import { disputeHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { EDGE, STATE_LOOK, STEPS, stepOf } from "../data";
import styles from "../home.module.css";
import litiges from "../litiges.module.css";
import { agoOf } from "../rules";
import type { FeedCard as Card } from "../types";
import { Masked } from "./Masked";
import { ThreadInShort } from "./ThreadInShort";

/** What the reader can do on a card; a null action is not offered (signed out, not built yet). */
export interface CardActions {
  follow: ((profileId: string, follow: boolean) => Promise<void>) | null;
  notInterested: ((caseNumber: string, on: boolean) => Promise<void>) | null;
  why: ((caseNumber: string) => Promise<string>) | null;
  /** "Dans une communauté": the page where the community composer opens with this dispute. */
  shareTo?: ((caseNumber: string) => string) | null;
  /** "Signaler": the ticket window, with this dispute as what is reported. */
  report?: ((card: Card) => void) | null;
}

/**
 * One public dispute in the feed (drawing "public disputes" card): its case strip, the reported store,
 * its state, the claim (masked), the store's voice, where it stands, then share / see more / open.
 * `current`: the card in the viewfinder (J / K); `expanded` / `onExpand`: "Voir plus" held by the
 * feed (O opens it), else by the card.
 */
export function FeedCard({
  card,
  now,
  followed,
  actions,
  current = false,
  expanded,
  onExpand,
}: {
  card: Card;
  now: Date;
  followed: boolean;
  actions: CardActions;
  current?: boolean;
  expanded?: boolean;
  onExpand?: (open: boolean) => void;
}) {
  const t = useTranslations("home.card");
  const format = useFormatter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [ownOpen, setOwnOpen] = useState(false);
  const menu = usePresence(menuOpen);
  const open = expanded ?? ownOpen;
  const setOpen = (next: boolean) => (onExpand ? onExpand(next) : setOwnOpen(next));
  const [gone, setGone] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const look = STATE_LOOK[card.state];
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit" });
  const ago = agoOf(card.at, now);
  const agoText =
    ago.key === "date"
      ? format.dateTime(ago.values.date, { day: "2-digit", month: "2-digit" })
      : ago.key === "minutes" || ago.key === "hours"
        ? t(`ago.${ago.key}`, ago.values)
        : t(`ago.${ago.key}`);
  const step = stepOf(card.status, card.reply !== null);
  const href = disputeHref(card.caseNumber);

  if (gone) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-dashed border-line px-4 py-3 text-[13px] text-muted">
        <span className="flex-1">{t("goneLine")}</span>
        <button
          type="button"
          className="bg-transparent p-0 text-[13px] font-bold text-text underline-offset-2 hover:underline"
          onClick={() => {
            setGone(false);
            void actions.notInterested?.(card.caseNumber, false);
          }}
        >
          {t("undo")}
        </button>
      </div>
    );
  }

  const edge = EDGE[card.status];
  const lit = current || open;
  return (
    <article
      id={`d-${card.caseNumber}`}
      aria-label={t("aria", { case: card.caseNumber })}
      aria-current={current ? "true" : undefined}
      data-testid="feed-card"
      className={cn(
        styles.card,
        card.state === "unverified" && styles.cardDashed,
        lit && litiges.current,
        "scroll-mt-[90px]",
      )}
      style={
        {
          "--st": edge,
          boxShadow: lit
            ? `var(--shadow-md), inset 3px 0 0 ${edge}, 0 0 0 1px color-mix(in srgb, ${edge} 45%, transparent)`
            : `inset 3px 0 0 ${edge}`,
        } as CSSProperties
      }
    >
      {/* the case strip: its number, when, what kind, how much */}
      <div className={styles.strip}>
        <span className="font-mono text-[11.5px] font-semibold tracking-[0.12em] text-muted">
          {t("case", { case: card.caseNumber })}
        </span>
        <span className="font-mono text-[11.5px] text-faint">· {agoText}</span>
        <span className="flex-1" />
        {card.typeLabel ? <span className={styles.chip}>{card.typeLabel}</span> : null}
        {card.amount ? (
          <span className={cn(styles.chip, "font-mono text-text")}>
            {format.number(Number(card.amount), { maximumFractionDigits: 3 })} {t("currency")}
          </span>
        ) : null}
      </div>

      <div className="px-5 pb-1 max-[640px]:px-3.5">
        {/* the reported store / company */}
        <header className="relative flex items-center gap-3 border-b border-line2 py-3.5">
          <span aria-hidden="true" className={styles.mark}>
            {card.target.kind === "company" ? (
              <Icon name="van" size={18} strokeWidth={2.2} />
            ) : (
              card.target.initials
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-[7px]">
              {card.target.href ? (
                <Link
                  href={card.target.href}
                  className="text-[15.5px] font-bold text-text no-underline hover:underline"
                >
                  {card.target.name}
                </Link>
              ) : (
                <strong className="text-[15.5px]">{card.target.name}</strong>
              )}
              {card.target.verified ? (
                <span
                  role="img"
                  aria-label={t("verifiedOwner")}
                  title={t("verifiedOwner")}
                  className="flex text-red-text"
                >
                  <Icon name="verify" size={15} strokeWidth={2.4} />
                </span>
              ) : null}
              {card.target.platform ? (
                <span className="text-[13px] text-muted">· {card.target.platform}</span>
              ) : null}
              {card.mine ? (
                <span className={cn(styles.chip, "border-red-text text-red-text")}>
                  {t(`mine.${card.mine}`)}
                </span>
              ) : null}
            </div>
            {card.target.link ? (
              <div className="mt-0.5 truncate font-mono text-[11.5px] text-faint">
                {card.target.link}
              </div>
            ) : null}
          </div>
          <span
            className={cn(styles.badge, look.text)}
            data-border={look.border}
            title={t(`stateTitle.${card.state}`)}
            data-testid="feed-card-state"
            data-guide-alt="states"
          >
            <Icon name={look.icon} size={13} strokeWidth={2.4} />
            {t(`state.${card.state}`)}
          </span>
          <button
            type="button"
            aria-label={t("menu.more")}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className={styles.iconBtn}
          >
            <Icon name="more" size={18} strokeWidth={3} />
          </button>
          {menu.mounted ? (
            <div
              {...menu.props}
              role="menu"
              className={cn(styles.menu, "tl-popover tl-origin-top-end")}
            >
              {actions.why ? (
                <MenuItem
                  icon="info"
                  label={t("menu.why")}
                  onClick={async () => {
                    setMenuOpen(false);
                    setWhy(await actions.why!(card.caseNumber));
                  }}
                />
              ) : null}
              {actions.follow && card.target.profileId ? (
                <MenuItem
                  icon={followed ? "check" : "plus"}
                  label={followed ? t("menu.unfollow") : t("menu.follow")}
                  onClick={() => {
                    setMenuOpen(false);
                    // the home's list of follows changes at once, and comes back on a failure
                    void actions.follow!(card.target.profileId!, !followed).catch(() => undefined);
                  }}
                />
              ) : null}
              {actions.notInterested ? (
                <MenuItem
                  icon="eyeOff"
                  label={t("menu.gone")}
                  onClick={() => {
                    setMenuOpen(false);
                    setGone(true);
                    void actions.notInterested!(card.caseNumber, true);
                  }}
                />
              ) : null}
              {actions.report ? (
                <MenuItem
                  icon="flag"
                  label={t("menu.report")}
                  onClick={() => {
                    setMenuOpen(false);
                    actions.report!(card);
                  }}
                />
              ) : null}
              {actions.shareTo ? (
                <MenuItem
                  icon="users"
                  label={t("menu.community")}
                  sub={card.mine ? t("menu.communityMine") : t("menu.communityNote")}
                  onClick={() => setMenuOpen(false)}
                  asLink={actions.shareTo(card.caseNumber)}
                />
              ) : null}
              <MenuItem
                icon="share"
                label={t("share")}
                onClick={() => setMenuOpen(false)}
                asLink={href}
              />
            </div>
          ) : null}
        </header>

        {card.state !== "verified" ? (
          <p className={styles.note}>
            <Icon name={look.icon} size={14} strokeWidth={2.2} />
            <span>{t(`stateNote.${card.state}`)}</span>
          </p>
        ) : null}
        {why ? (
          <p className="mt-3 mb-0 text-[13px] leading-[1.5] text-muted">
            {t.rich("whyLine", { why, strong: (c) => <strong className="text-text">{c}</strong> })}
          </p>
        ) : null}

        {/* the claim */}
        <div className="mt-3.5 flex items-center gap-2 text-[13px]">
          <span
            aria-hidden="true"
            className={cn(styles.who, card.mine === "reporter" && styles.whoMine)}
          >
            <Icon name="user" size={13} strokeWidth={2.4} />
          </span>
          <strong className="text-buyer">{card.mine === "reporter" ? t("you") : t("buyer")}</strong>
          <span className="text-muted">
            ·{" "}
            {card.mine === "reporter"
              ? t("youNote")
              : t("claimantFacts", {
                  entries: card.claimant.entries,
                  proofs: card.claimant.proofs,
                })}
          </span>
        </div>
        {/* the buyer's words in their own direction (an Arabic story in the French feed, and back) */}
        <h3
          className="m-0 mt-1.5 font-display text-[19px] leading-[1.3] font-bold tracking-[-0.01em]"
          dir="auto"
        >
          <Masked segments={card.title} />
        </h3>
        <p
          className={cn("mt-1.5 mb-0 text-[14.5px] leading-[1.6] text-text", !open && styles.clamp)}
          dir="auto"
        >
          <Masked segments={card.story} />
        </p>

        {card.proofs.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2.5">
            {card.proofs.slice(0, 4).map((p) => (
              <Link
                key={p.number}
                href={href}
                aria-label={t("proofAria", { n: p.number, label: p.kindLabel })}
                className={styles.thumb}
              >
                <span className={styles.thumbArt}>
                  {p.src ? (
                    // A masked copy served by the API: next/image can't optimise it.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.src} alt="" className="size-full object-cover" />
                  ) : (
                    <span className="flex flex-col items-center gap-1 text-[11px] text-muted">
                      <Icon name="eyeOff" size={18} strokeWidth={2} />
                      {t("awaitingMask")}
                    </span>
                  )}
                  {p.masked ? (
                    <span className={styles.maskedTag}>
                      <Icon name="eyeOff" size={11} strokeWidth={2.6} />
                      {t("masked")}
                    </span>
                  ) : null}
                </span>
                <span className="block truncate px-2.5 py-2 text-[12px] font-bold">
                  {p.kindLabel}
                </span>
              </Link>
            ))}
          </div>
        ) : null}

        {/* the other voice */}
        {card.reply ? (
          <div className={styles.voice}>
            <span aria-hidden="true" className={cn(styles.mark, "size-8 rounded-sm text-[11px]")}>
              {card.target.initials}
            </span>
            <span className="min-w-0 flex-1">
              <span className="text-[12.5px]">
                <strong className="text-seller">{card.target.name}</strong>{" "}
                <span className="text-muted">
                  {t("replied", { date: date(card.reply.at), proofs: card.reply.proofs })}
                </span>
              </span>
              <span className="block truncate text-[13.5px]">
                «{" "}
                <bdi>
                  <Masked segments={card.reply.text} />
                </bdi>{" "}
                »
              </span>
            </span>
          </div>
        ) : card.status !== "resolved" && card.status !== "decided" ? (
          <div className={cn(styles.voice, styles.voiceEmpty)}>
            <Icon name="clock" size={14} strokeWidth={2.2} />
            <span className="text-[13.5px]">
              <strong className="text-seller">{card.target.name}</strong>{" "}
              {card.status === "unanswered" ? t("noReplyLate") : t("noReply")}
            </span>
          </div>
        ) : null}

        {/* where it stands, or how it ended */}
        {card.ending ? (
          <div
            className={styles.ending}
            data-tone={card.ending.by === "both_parties" ? "ok" : "moderator"}
          >
            <Icon
              name={card.ending.by === "both_parties" ? "check" : "scale"}
              size={15}
              strokeWidth={2.4}
            />
            <strong>
              <Outcome code={card.ending.outcome} by={card.ending.by} />
            </strong>
            <span className="text-[12.5px] text-muted">
              {t(`endingSub.${card.ending.by}`)}
              {card.ending.at ? ` · ${date(card.ending.at)}` : ""}
            </span>
          </div>
        ) : (
          <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
            <span className="flex gap-1" aria-hidden="true">
              {STEPS.map((s, i) => (
                <span key={s} className={cn(styles.stepBar, i < step && styles.stepOn)} />
              ))}
            </span>
            <span className="font-mono text-[12px] text-muted">
              {t("step", { n: step, name: t(`steps.${STEPS[step - 1]}`) })}
            </span>
            <span className="flex-1" />
            <span
              className="inline-flex items-center gap-1.5 text-[13px] font-bold"
              style={{ color: EDGE[card.status] }}
            >
              <span aria-hidden="true" className="size-[7px] rounded-full bg-current" />
              <span className="text-text">
                {card.status === "awaiting"
                  ? card.deadline
                    ? t("now.awaiting", { date: date(card.deadline) })
                    : t("now.awaitingNoDate")
                  : card.status === "unanswered"
                    ? card.deadline
                      ? t("now.unanswered", { date: date(card.deadline) })
                      : t("now.unansweredNoDate")
                    : t("now.disputed")}
              </span>
            </span>
          </div>
        )}

        {open ? <ThreadInShort caseNumber={card.caseNumber} /> : null}

        {/* share / see more / open */}
        <footer className="mt-3.5 flex flex-wrap items-center gap-1 border-t border-line2 py-2.5">
          <button
            type="button"
            className={styles.flat}
            onClick={async () => {
              const url = `${window.location.origin}${href}`;
              await navigator.clipboard?.writeText(url).catch(() => undefined);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            }}
          >
            <Icon name="share" size={15} strokeWidth={2.2} />
            {copied ? t("copied") : t("share")}
          </button>
          <Link href={`${ROUTES.newClaim}?about=store`} className={cn(styles.flat, "no-underline")}>
            {t("sameProblem")}
          </Link>
          <span className="flex-1" />
          <button
            type="button"
            className={styles.flat}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? t("less") : t("more")}
            <Icon
              name="chevronDown"
              size={14}
              strokeWidth={2.4}
              className={cn(open && "rotate-180")}
            />
          </button>
          <Link href={href} className={cn(styles.flat, "font-bold text-text no-underline")}>
            {t("open")}
            <Icon name="arrowRight" size={15} strokeWidth={2.4} />
          </Link>
        </footer>
      </div>
    </article>
  );
}

function MenuItem({
  icon,
  label,
  sub,
  onClick,
  asLink,
}: {
  icon: "info" | "check" | "plus" | "eyeOff" | "share" | "flag" | "users";
  label: string;
  /** A second line under the label (drawing: "Dans une communauté" says under which name). */
  sub?: string;
  onClick: () => void;
  asLink?: string;
}) {
  const inner = sub ? (
    <>
      <Icon name={icon} size={15} strokeWidth={2.2} className="shrink-0 text-red-text" />
      <span className="flex min-w-0 flex-col py-1.5">
        <span className="font-bold">{label}</span>
        <span className="text-[12px] font-medium text-muted">{sub}</span>
      </span>
    </>
  ) : (
    <>
      <Icon name={icon} size={15} strokeWidth={2.2} />
      {label}
    </>
  );
  return asLink ? (
    <Link role="menuitem" href={asLink} onClick={onClick} className={styles.menuItem}>
      {inner}
    </Link>
  ) : (
    <button type="button" role="menuitem" onClick={onClick} className={styles.menuItem}>
      {inner}
    </button>
  );
}

/** An ending as a fact: "Résolu : remboursement", "Issue du modérateur : …". */
function Outcome({ code, by }: { code: string; by: "both_parties" | "moderator" | "system" }) {
  const t = useTranslations("home.card.ending");
  const words = useTranslations("outcomes");
  const lookups = useLookupWords();
  const outcome = lookups.outcome(code) ?? words("other");
  return <>{t(by, { outcome })}</>;
}
