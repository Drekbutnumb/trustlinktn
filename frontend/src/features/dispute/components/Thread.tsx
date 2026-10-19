"use client";

import { useTranslations } from "next-intl";
import { useCallback, useRef, useState, type ReactNode } from "react";

import { usePresence } from "@/components/motion";
import { Icon, useDismiss, type IconName } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { useLookupWords } from "@/lib/lookups";
import { ANCHORS, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { CHECK_CODES, edgeColor } from "../data";
import styles from "../dispute.module.css";
import type {
  Entry,
  Proof,
  Proposal,
  PublicState,
  Segment,
  StoryEvent,
  SystemLine,
  ThreadView,
  Translation,
} from "../types";

/** The thread card's "⋯" menu (drawing: copy the link, a visible personal detail, how we verify). */
export interface ThreadMenu {
  /** The link "Copier le lien" copies (null: not offered). */
  copyUrl: string | null;
  /** "Signaler une info personnelle visible" (null: not offered, e.g. a private claim). */
  onReportPersonal: (() => void) | null;
}

export interface ThreadProps {
  view: ThreadView;
  /** A party looks at the public (masked) version. */
  asPublic: boolean;
  onOpenProof: (proof: Proof) => void;
  onAnswerProposal: ((accept: boolean) => void) | null;
  /** "Traduire" an entry (null when the AI module is off: not offered). */
  onTranslate: ((entry: Entry) => Promise<Translation | null>) | null;
  menu?: ThreadMenu;
  /** "Signaler la société de livraison" under the claim (null: not offered). */
  deliveryHref?: string | null;
  /** The composer, the last block of the thread (null when the reader can't write). */
  composer: ReactNode;
  /** The block that closes the thread (null while it is open). */
  ending: ReactNode;
  /** The card's footer line (status, fact, case number). */
  footer: ReactNode;
}

/** The side's colour (a token). */
const SIDE_TONE = { buyer: "var(--buyer)", seller: "var(--seller)" } as const;

/**
 * The thread (drawing "the thread"): the reported store, who is who on the line, then every block
 * in order on one line — the parts' rules (VÉRIFICATION, TOUR n, ISSUE), the small system lines,
 * the two parties' entries with their proofs (P1, P2…), the proposals — then the reader's composer
 * and the ending.
 */
export function Thread(props: ThreadProps) {
  const { view, asPublic } = props;
  const t = useTranslations("dispute.thread");
  const tb = useTranslations("dispute.band");
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLElement>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useDismiss(menuOpen, closeMenu, menuRef);
  const menu = usePresence(menuOpen);
  const copyUrl = props.menu?.copyUrl ?? null;
  const reportPersonal = props.menu?.onReportPersonal ?? null;
  const copy = () => {
    if (!copyUrl) return;
    void navigator.clipboard
      ?.writeText(copyUrl)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setMenuOpen(false), 900);
      })
      .catch(() => undefined);
  };
  const [now] = useState(() => Date.now());
  const hidden = view.state === "private" && view.viewer !== "reporter";
  const target = view.target;
  const openDays = Math.max(0, Math.floor((now - new Date(view.createdAt).getTime()) / 86_400_000));
  const tail = blocksTail(view, props.composer);

  return (
    <article
      aria-label={target ? `${target.name}` : undefined}
      className="relative rounded-xl border border-line bg-panel px-[22px] pt-5 pb-4 max-[640px]:p-3.5"
      style={{ boxShadow: `inset 3px 0 0 ${edgeColor(view, asPublic)}` }}
      data-testid="dispute-thread"
    >
      {target ? (
        <header
          ref={menuRef}
          className="relative flex items-center gap-3 border-b border-line2 pb-3"
        >
          <span
            aria-hidden="true"
            className="flex size-[46px] shrink-0 items-center justify-center rounded-[13px] bg-panel2 font-display text-[15px] font-bold"
          >
            {target.initials}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-[7px]">
              {target.href ? (
                <Link
                  href={target.href}
                  className="text-[15.5px] font-bold text-text no-underline hover:underline"
                >
                  {target.name}
                </Link>
              ) : (
                <span className="text-[15.5px] font-bold">{target.name}</span>
              )}
              {target.verified ? (
                <span
                  role="img"
                  aria-label={t("verifiedStore")}
                  title={t("verifiedStore")}
                  className="flex text-red-text"
                >
                  <Icon name="verify" size={16} strokeWidth={2.4} />
                </span>
              ) : null}
              {target.platform ? (
                <span className="text-[13px] text-muted">· {target.platform}</span>
              ) : null}
              {view.viewer === "store" && !asPublic ? (
                <span className={cn(styles.chip, "border-red-text text-red-text")}>
                  {t("mine")}
                </span>
              ) : null}
            </div>
            <div className="mt-0.5 truncate font-mono text-[12px] text-faint">
              {target.link ? `${target.link} · ` : null}
              {t("opened", { days: openDays })}
            </div>
          </div>
          {target.reportHref ? (
            <Link
              href={target.reportHref}
              className="inline-flex h-[30px] shrink-0 items-center gap-1 rounded-sm border border-transparent ps-2.5 pe-1.5 text-[13px] font-semibold whitespace-nowrap text-muted no-underline hover:border-line hover:bg-panel2 hover:text-text max-[640px]:hidden rtl:[&_svg]:-scale-x-100"
            >
              {t("report")}
              <Icon name="chevronRight" size={13} strokeWidth={2.6} />
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setMenuOpen((open) => !open);
              setCopied(false);
            }}
            aria-expanded={menuOpen}
            aria-label={t("more")}
            className={cn(
              styles.ghost,
              "flex size-9 shrink-0 items-center justify-center rounded-md",
            )}
            style={{ borderColor: "transparent" }}
          >
            <Icon name="more" size={18} strokeWidth={3} />
          </button>
          {menu.mounted ? (
            <div
              {...menu.props}
              role="menu"
              className={cn(
                "absolute end-0 top-11 z-20 w-[290px] tl-popover tl-origin-top-end rounded-tile border border-line-hi bg-pop p-1.5 shadow-lg backdrop-blur-md",
              )}
            >
              {copyUrl ? (
                <MenuItem icon={copied ? "check" : "copy"} onClick={copy}>
                  {copied ? tb("copied") : tb("copy")}
                </MenuItem>
              ) : null}
              {reportPersonal ? (
                <MenuItem
                  icon="flag"
                  onClick={() => {
                    setMenuOpen(false);
                    reportPersonal();
                  }}
                  testId="dispute-report-personal"
                >
                  {t("menu.personal")}
                </MenuItem>
              ) : null}
              <Link
                role="menuitem"
                href={{ pathname: ROUTES.landing, hash: ANCHORS.verify }}
                onClick={() => setMenuOpen(false)}
                className={MENU_ITEM}
              >
                <Icon name="info" size={15} strokeWidth={2.2} />
                {t("menu.how")}
              </Link>
            </div>
          ) : null}
        </header>
      ) : null}

      {!hidden ? (
        <div className="flex flex-wrap items-center gap-4 border-b border-line2 py-[9px] text-[12px] font-semibold text-muted">
          <LegendKey color="var(--buyer)" label={t("legend.buyer")} />
          <LegendKey
            color="var(--seller)"
            label={target?.kind === "company" ? t("legend.company") : t("legend.store")}
          />
          <LegendKey color="var(--line-hi)" label={t("legend.system")} />
          <span className="flex-1" />
          <span className="font-mono text-[11.5px] font-medium text-faint">
            {t("summary", { entries: view.counts.entries, proofs: view.counts.proofs })}
          </span>
        </div>
      ) : (
        <div className="mt-4 flex items-start gap-3.5 rounded-strip border border-dashed border-line-hi p-4">
          <span
            aria-hidden="true"
            className="flex size-[38px] shrink-0 items-center justify-center rounded-[11px] border border-line text-muted"
          >
            <Icon name="padlock" size={18} strokeWidth={2.2} />
          </span>
          <div>
            <strong className="font-display text-[17px]">{t("hidden.title")}</strong>
            <p className="mt-[5px] mb-0 text-[14px] leading-[1.55] text-text-soft">
              {view.viewer === "store" ? t("hidden.store") : t("hidden.public")}
            </p>
          </div>
        </div>
      )}

      {!hidden ? (
        <div className="mt-4">
          {view.blocks.map((block, i) => {
            const last = i === view.blocks.length - 1 && !props.composer && !view.ending && !tail;
            switch (block.type) {
              case "rule":
                return <RuleLine key={`rule-${i}`} label={block.label} turn={block.turn} />;
              case "system":
                return <SystemRow key={block.line.id} line={block.line} last={last} />;
              case "proposal":
                return (
                  <ProposalRow
                    key={block.proposal.id}
                    proposal={block.proposal}
                    view={view}
                    asPublic={asPublic}
                    onAnswer={props.onAnswerProposal}
                    last={last}
                  />
                );
              case "entry":
                return (
                  <EntryRow
                    key={block.entry.id}
                    entry={block.entry}
                    view={view}
                    asPublic={asPublic}
                    onOpenProof={props.onOpenProof}
                    onTranslate={props.onTranslate}
                    deliveryHref={
                      block.entry.kind === "claim" ? (props.deliveryHref ?? null) : null
                    }
                    last={last}
                  />
                );
            }
          })}
          {tail?.rule ? <RuleLine label="turn" turn={1} /> : null}
          {tail ? <WaitRow view={view} /> : null}
          {props.composer}
          {props.ending}
        </div>
      ) : null}
      {props.footer}
    </article>
  );
}

function LegendKey({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-[7px]">
      <span
        aria-hidden="true"
        className="h-[3px] w-3.5 rounded-bar"
        style={{ background: color }}
      />
      {label}
    </span>
  );
}

const MENU_ITEM =
  "flex h-10 w-full items-center gap-2.5 rounded-md bg-transparent px-2.5 text-start text-[13.5px] font-semibold text-text no-underline hover:bg-panel2";

function MenuItem({
  icon,
  children,
  onClick,
  testId,
}: {
  icon: IconName;
  children: ReactNode;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={MENU_ITEM}
      data-testid={testId}
    >
      <Icon name={icon} size={15} strokeWidth={2.2} />
      {children}
    </button>
  );
}

/** The thread's rail: the avatar (or icon) and the line under it, in the speaker's colour. */
function Rail({
  children,
  line,
  lineColor,
}: {
  children: ReactNode;
  line: boolean;
  lineColor: string;
}) {
  return (
    <div className="flex w-9 shrink-0 flex-col items-center">
      {children}
      {line ? (
        <span
          aria-hidden="true"
          className="mt-1.5 min-h-3.5 w-0.5 flex-1 rounded-bar"
          style={{ background: lineColor }}
        />
      ) : null}
    </div>
  );
}

/** A labelled line between the parts of the dispute (VÉRIFICATION, TOUR n, ISSUE). */
function RuleLine({ label, turn }: { label: "check" | "turn" | "end"; turn?: number }) {
  const t = useTranslations("dispute.thread.rule");
  const note =
    label === "check" ? t("checkNote") : label === "turn" && turn === 1 ? t("turnNote") : null;
  return (
    <div className="flex gap-3">
      <div className="flex w-9 shrink-0 justify-center">
        <span aria-hidden="true" className="w-0.5 rounded-bar bg-line" />
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2.5 pt-0.5 pb-3.5">
        <span className={cn(styles.k, "text-muted")}>
          {label === "check"
            ? t("check")
            : label === "end"
              ? t("end")
              : t("turn", { n: turn ?? 1 })}
        </span>
        <span aria-hidden="true" className={styles.rule} />
        {note ? <span className="text-[12px] whitespace-nowrap text-faint">{note}</span> : null}
      </div>
    </div>
  );
}

const SYSTEM_TONE: Record<
  SystemLine["tone"],
  { color: string; icon: "check" | "clock" | "scale" | "info" }
> = {
  ok: { color: "var(--green)", icon: "check" },
  warn: { color: "var(--warn-text)", icon: "clock" },
  moderator: { color: "var(--step-blue)", icon: "scale" },
  neutral: { color: "var(--muted)", icon: "info" },
};

/** The public state a published line shows as its tag (drawing: "Revue finale"). */
const SYSTEM_TAG: Partial<Record<string, PublicState>> = {
  publishedUnverified: "unverified",
  publishedFinal: "final_review",
};

/** A compact node's head (drawing `sys`): who in small bold, its tag, its date. */
function CompactHead({ children }: { children: ReactNode }) {
  return <div className="flex min-h-7 flex-wrap items-center gap-2">{children}</div>;
}

function SmallTag({ children }: { children: ReactNode }) {
  return <span className={cn(styles.chip, "h-[21px] text-[11px]")}>{children}</span>;
}

/**
 * A small system line (drawing `sys`: checks, a publication, a moderator's step, a deadline):
 * smaller than the parties' entries. The automatic checks fold their list behind "n sur n".
 */
function SystemRow({ line, last }: { line: SystemLine; last: boolean }) {
  const t = useTranslations("dispute.system");
  const tb = useTranslations("dispute.band");
  const tc = useTranslations("dispute.checks");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const tone = SYSTEM_TONE[line.tone];
  const checks = line.checks ?? [];
  const isChecks = checks.length > 0;
  const tag = SYSTEM_TAG[line.key];
  const note = t.has(`notes.${line.key}` as never) ? t(`notes.${line.key}` as never) : null;
  return (
    <div className="flex gap-3">
      <Rail line={!last} lineColor="var(--line)">
        <span
          aria-hidden="true"
          className="flex size-7 items-center justify-center rounded-full border border-line"
          style={{ color: isChecks ? "var(--muted)" : tone.color }}
        >
          <Icon name={isChecks ? "sparkles" : tone.icon} size={14} strokeWidth={2.3} />
        </span>
      </Rail>
      <div className={cn("min-w-0 flex-1", last ? "pb-0.5" : "pb-3")}>
        <CompactHead>
          <strong className="text-[13px] text-text-soft">
            {isChecks ? tc("who") : t(line.key as never, line.values as never)}
          </strong>
          {isChecks ? (
            <SmallTag>{tc("tag")}</SmallTag>
          ) : tag ? (
            <SmallTag>{tb(`state.${tag}`)}</SmallTag>
          ) : null}
          {line.at ? (
            <span className="font-mono text-[11.5px] text-faint">
              {format.dateTime(new Date(line.at), {
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          ) : null}
          {isChecks ? (
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              title={t("checksPassed", { n: checks.length })}
              className={cn(
                styles.ghost,
                "inline-flex h-[26px] items-center gap-[5px] rounded-sm ps-[9px] pe-1.5 text-[12px] text-text-soft",
              )}
            >
              <Icon name="check" size={13} strokeWidth={3} className="text-green" />
              {tc("passed", { n: checks.length })}
              <Icon
                name="chevronDown"
                size={14}
                strokeWidth={2.6}
                className={cn("transition-transform duration-normal", open && "rotate-180")}
              />
            </button>
          ) : null}
        </CompactHead>
        {isChecks && open ? (
          <ul className={cn(styles.rise, "m-0 mt-1.5 flex list-none flex-col gap-[5px] p-0")}>
            {checks.map((c) => (
              <li
                key={c.code}
                className="flex items-start gap-[7px] text-[12.5px] leading-[1.45] text-text-soft"
              >
                <Icon
                  name="check"
                  size={13}
                  strokeWidth={3}
                  className="mt-[3px] shrink-0 text-green"
                />
                <span>
                  {CHECK_CODES.includes(c.code) ? tc(`code.${c.code}` as never) : tc("code.other")}
                  {c.proofs.length ? (
                    <span className="font-mono text-[11.5px] text-faint">
                      {" · "}
                      {c.proofs.map((n) => `P${n}`).join(", ")}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {note ? (
          <p className="m-0 max-w-[760px] text-[13px] leading-[1.5] text-muted">{note}</p>
        ) : null}
      </div>
    </div>
  );
}

/** Whether the thread ends on "waiting for the other side" (drawing `waitNode`), and its TOUR 1. */
function blocksTail(view: ThreadView, composer: ReactNode): { rule: boolean } | null {
  const turn = view.turn;
  if (composer || view.ending || !turn?.awaited || turn.canWrite) return null;
  if (view.state === "private" || view.status === "unanswered") return null;
  // The reader's own side is awaited: the composer (or its absence) says it, not a wait line.
  if (view.viewer === "reporter" && turn.awaited === "buyer") return null;
  if (view.viewer === "store" && turn.awaited === "seller") return null;
  if (view.blocks.some((b) => b.type === "proposal" && b.proposal.state === "open")) return null;
  return { rule: !view.blocks.some((b) => b.type === "rule" && b.label === "turn") };
}

/** The last line while the other side has the turn (drawing `waitNode`). */
function WaitRow({ view }: { view: ThreadView }) {
  const t = useTranslations("dispute.thread.wait");
  const format = useFormatter();
  const turn = view.turn;
  if (!turn?.awaited) return null;
  const seller = turn.awaited === "seller";
  const who = !seller ? t("buyer") : view.target?.kind === "company" ? t("company") : t("store");
  const text = seller
    ? view.viewer === "reporter"
      ? t("text.reporter")
      : t("text.public")
    : view.viewer === "store"
      ? t("text.store")
      : t("text.buyerPublic");
  return (
    <div className="flex gap-3">
      <Rail line={false} lineColor="var(--line)">
        <span
          aria-hidden="true"
          className="flex size-7 items-center justify-center rounded-full border border-line text-muted"
        >
          <Icon name="clock" size={14} strokeWidth={2.3} />
        </span>
      </Rail>
      <div className="min-w-0 flex-1 pb-0.5" data-testid="dispute-wait">
        <CompactHead>
          <strong className="text-[13px] text-text-soft">{who}</strong>
          {turn.until ? (
            <span className="font-mono text-[11.5px] text-faint">
              {t("until", {
                date: format.dateTime(new Date(turn.until), {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              })}
            </span>
          ) : null}
        </CompactHead>
        <p className="m-0 max-w-[760px] text-[13px] leading-[1.5] text-muted">{text}</p>
      </div>
    </div>
  );
}

/** A party's entry: who, the turn, the text (masked spans for the public), the proofs. */
function EntryRow(props: {
  entry: Entry;
  view: ThreadView;
  asPublic: boolean;
  onOpenProof: (proof: Proof) => void;
  onTranslate: ((entry: Entry) => Promise<Translation | null>) | null;
  deliveryHref: string | null;
  last: boolean;
}) {
  const { entry, view, asPublic } = props;
  const t = useTranslations("dispute");
  const format = useFormatter();
  const tone = SIDE_TONE[entry.side];
  // "Traduire": read once, then shown or hidden under the original (null = being read)
  const [translation, setTranslation] = useState<Translation | null | undefined>(undefined);
  const [shown, setShown] = useState(false);
  const translate = props.onTranslate;
  const flipTranslation = () => {
    if (!translate) return;
    if (translation !== undefined) return setShown((open) => !open);
    setShown(true);
    setTranslation(null);
    void translate(entry).then(
      (out) => setTranslation(out ?? { text: null, simple: false }),
      () => setTranslation({ text: null, simple: false }),
    );
  };
  const mine =
    !asPublic &&
    ((view.viewer === "reporter" && entry.side === "buyer") ||
      (view.viewer === "store" && entry.side === "seller"));
  const who =
    entry.side === "buyer"
      ? view.viewer === "reporter" && !asPublic
        ? t("sides.you")
        : t("sides.buyer")
      : (view.target?.name ?? t("thread.legend.store"));
  return (
    <div className="flex gap-3">
      <Rail line={!props.last} lineColor={`color-mix(in srgb, ${tone} 55%, transparent)`}>
        <span
          aria-hidden="true"
          className={cn(
            "flex size-9 items-center justify-center rounded-full border font-display text-[12px] font-bold",
            mine ? "border-transparent bg-red text-on-red" : "",
          )}
          style={
            mine
              ? undefined
              : {
                  color: tone,
                  borderColor: `color-mix(in srgb, ${tone} 60%, transparent)`,
                  background: `color-mix(in srgb, ${tone} 12%, transparent)`,
                }
          }
        >
          {entry.side === "seller" ? (
            (view.target?.initials ?? "")
          ) : (
            <Icon name="user" size={16} strokeWidth={2.3} />
          )}
        </span>
      </Rail>
      <div className={cn("min-w-0 flex-1", props.last ? "pb-0.5" : "pb-5")}>
        <div className="flex min-h-9 flex-wrap items-center gap-2">
          <strong className="text-[14.5px]" style={{ color: tone }}>
            {who}
          </strong>
          {entry.kind !== "claim" ? (
            <span className={cn(styles.chip, "h-[21px] text-[11px]")}>
              {t(`thread.kind.${entry.kind}`)}
            </span>
          ) : null}
          <span className="font-mono text-[11.5px] text-faint">
            {format.dateTime(new Date(entry.at), {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          {entry.kind === "claim" && view.claimantSince ? (
            <span className="text-[12.5px] text-faint">
              {t("thread.since", { year: view.claimantSince })}
            </span>
          ) : null}
          {translate ? (
            <>
              <span className="flex-1" />
              <button
                type="button"
                title={t("thread.translateTitle")}
                onClick={flipTranslation}
                aria-expanded={shown}
                className="bg-transparent p-0 text-[12.5px] font-semibold text-muted underline-offset-2 hover:text-text hover:underline"
                data-testid="entry-translate"
              >
                {shown ? t("thread.translateHide") : t("thread.translate")}
              </button>
            </>
          ) : null}
        </div>
        {entry.title ? (
          // the party's words keep their own direction (a French story on the Arabic page, and back)
          <h2
            className="m-0 mt-1 font-display text-[23px] leading-[1.22] font-bold tracking-[-0.02em]"
            dir="auto"
          >
            <Segments segments={entry.title} />
          </h2>
        ) : null}
        {entry.kind === "claim" ? <ClaimFacts view={view} /> : null}
        <p
          className={cn(
            "mb-0 max-w-[760px] whitespace-pre-line text-text-soft",
            entry.kind === "claim" ? "mt-3 text-[15px]/[1.6]" : "mt-0 text-[14.5px]/[1.6]",
          )}
          dir="auto"
        >
          <Segments segments={entry.text} />
        </p>
        {translate && shown ? <TranslationBox translation={translation ?? null} /> : null}
        {entry.kind === "claim" && view.timeline?.length ? (
          <Storyline events={view.timeline} />
        ) : null}
        {entry.proofs.length > 0 ? (
          <ProofRail proofs={entry.proofs} onOpen={props.onOpenProof} />
        ) : null}
        {props.deliveryHref ? <DeliveryReport href={props.deliveryHref} /> : null}
      </div>
    </div>
  );
}

/** An entry read in the reader's language, under the original (never instead of it). */
function TranslationBox({ translation }: { translation: Translation | null }) {
  const t = useTranslations("dispute.thread");
  return (
    <div
      className={cn(
        styles.rise,
        "mt-2.5 max-w-[760px] rounded-strip border border-dashed border-line-hi px-3.5 py-2.5",
      )}
      aria-live="polite"
      data-testid="entry-translation"
    >
      <span className={styles.k}>{t("translationK")}</span>
      <p className="mt-1 mb-0 text-[14px] leading-[1.6] whitespace-pre-line text-text-soft">
        {translation === null ? t("translating") : (translation.text ?? t("translationNone"))}
      </p>
      {translation?.text && translation.simple ? (
        <p className="mt-1 mb-0 text-[12px] leading-[1.45] text-faint">{t("translationSimple")}</p>
      ) : null}
    </div>
  );
}

/** The reporter's dated storyline (claims.timeline), read-only: masked for the public. */
function Storyline({ events }: { events: StoryEvent[] }) {
  const t = useTranslations("dispute.thread.story");
  const format = useFormatter();
  const when = (at: string) => {
    const date = new Date(at);
    return Number.isNaN(date.getTime())
      ? at
      : format.dateTime(date, {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        });
  };
  return (
    <section
      aria-label={t("aria")}
      className="mt-3 max-w-[760px] rounded-tile border border-line2 px-3.5 pt-2.5 pb-3"
      data-testid="dispute-storyline"
    >
      <div className="flex items-center gap-2.5">
        <span className={styles.k}>{t("k", { n: events.length })}</span>
        <span aria-hidden="true" className={styles.rule} />
      </div>
      <ol className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
        {events.map((event, i) => (
          <li key={`${event.at}-${i}`} className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="mt-[7px] size-[7px] shrink-0 rounded-full bg-line-hi"
            />
            <span className="w-[92px] shrink-0 pt-px font-mono text-[11.5px] text-faint">
              {when(event.at)}
            </span>
            <span className="min-w-0 flex-1 text-[13.5px] leading-[1.5] text-text-soft" dir="auto">
              {event.withheld ? (
                <em className="text-muted">{t("withheld")}</em>
              ) : (
                <Segments segments={event.text} />
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A party of a dispute about a parcel on its way: the delivery company is reported apart. */
function DeliveryReport({ href }: { href: string }) {
  const t = useTranslations("dispute.thread.delivery");
  return (
    <div className="mt-3 flex max-w-[760px] flex-wrap items-center gap-3 rounded-tile border border-dashed border-line-hi px-3.5 py-2.5">
      <Icon name="truck" size={16} strokeWidth={2.2} className="shrink-0 text-muted" />
      <span className="min-w-[200px] flex-1 text-[13px] leading-[1.5] text-text-soft">
        {t("text")}
      </span>
      <Link
        href={href}
        className="inline-flex h-[30px] shrink-0 items-center gap-1 rounded-sm border border-transparent ps-2.5 pe-1.5 text-[13px] font-semibold whitespace-nowrap text-text no-underline hover:border-line hover:bg-panel2 rtl:[&_svg]:-scale-x-100"
        data-testid="dispute-delivery-report"
      >
        {t("cta")}
        <Icon name="chevronRight" size={13} strokeWidth={2.6} />
      </Link>
    </div>
  );
}

/** The claim's facts row under its title (type, amount, date, case). */
function ClaimFacts({ view }: { view: ThreadView }) {
  const t = useTranslations("dispute.folded");
  const format = useFormatter();
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit", year: "numeric" });
  const amount = view.amount ? `${view.amount} ${view.currency}` : "—";
  const short = (iso: string) =>
    format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit" });
  // An order placed here tells its own facts (drawing: paid at delivery, ordered, received).
  const facts: [string, string][] = view.order
    ? [
        [view.order.cod ? t("paidAtDelivery") : t("amount"), amount],
        [t("ordered"), short(view.order.orderedOn)],
        [t("received"), view.order.deliveredOn ? short(view.order.deliveredOn) : "—"],
        [t("order"), `#${view.order.reference}`],
      ]
    : [
        [t("type"), view.typeLabel ?? "—"],
        [t("amount"), amount],
        [t("incident"), date(view.incidentDate)],
        [t("case"), view.caseNumber ?? "—"],
      ];
  return (
    <div className="mt-3 grid max-w-[760px] grid-cols-4 rounded-tile border border-line2 max-[700px]:grid-cols-2">
      {facts.map(([k, v]) => (
        <div key={k} className={styles.cell}>
          <div className={styles.k}>{k}</div>
          <div className={styles.val}>{v}</div>
        </div>
      ))}
    </div>
  );
}

/** Text with masked spans: a dark bar the public never sees through ("Numéro masqué"). */
export function Segments({ segments }: { segments: Segment[] }) {
  const t = useTranslations("dispute.mask");
  return (
    <>
      {segments.map((segment, i) =>
        segment.kind === "text" ? (
          <span key={i}>{segment.text}</span>
        ) : (
          <span
            key={i}
            role="img"
            aria-label={t(segment.what)}
            title={t(segment.what)}
            className="mx-0.5 inline-block h-[1em] w-[84px] translate-y-[2px] rounded-tag bg-mask align-baseline"
          />
        ),
      )}
    </>
  );
}

/** The entry's proofs in one sunken rail (PREUVES · P1 À P4), each opens the proof viewer. */
function ProofRail({ proofs, onOpen }: { proofs: Proof[]; onOpen: (proof: Proof) => void }) {
  const t = useTranslations("dispute.proofs");
  const first = proofs[0].number;
  const lastN = proofs[proofs.length - 1].number;
  return (
    <div className="mt-3 rounded-strip border border-line2 bg-input px-2.5 pt-2.5 pb-2">
      <div className="mx-0.5 mb-2 flex items-center gap-2.5">
        <span className={styles.k}>
          {first === lastN ? t("one", { n: first }) : t("range", { from: first, to: lastN })}
        </span>
        <span aria-hidden="true" className={styles.rule} />
        <span className="text-[11.5px] text-faint">{t("open")}</span>
      </div>
      <div className="flex gap-2.5 overflow-x-auto pb-0.5">
        {proofs.map((proof) => (
          <button
            key={proof.number}
            type="button"
            onClick={() => onOpen(proof)}
            aria-label={t("aria", { n: proof.number, label: proof.kindLabel })}
            className="w-[150px] shrink-0 overflow-hidden rounded-tile border border-line bg-paper p-0 text-start text-inherit hover:border-line-hi"
          >
            <div className="relative h-24 bg-panel2">
              {proof.src && proof.file !== "image" ? (
                // a PDF or a video: a file to open, never a broken picture
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-muted">
                  <Icon
                    name={proof.file === "video" ? "image" : "clipboard"}
                    size={22}
                    strokeWidth={1.8}
                  />
                  {t(`file.${proof.file}`)}
                </span>
              ) : proof.src ? (
                // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL, not an optimisable image
                <img src={proof.src} alt="" className="size-full object-cover" />
              ) : (
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[11px] text-faint">
                  <Icon name="eyeOff" size={20} strokeWidth={1.8} />
                  {proof.awaitingMask ? t("awaitingMask") : null}
                </span>
              )}
              <span className="absolute start-1.5 top-1.5 flex h-[19px] items-center rounded-tag bg-screen/75 px-1.5 font-mono text-[11px] font-semibold text-on-red">
                P{proof.number}
              </span>
              {proof.masked ? (
                <span className="absolute end-1.5 bottom-1.5 flex h-5 items-center gap-1 rounded-xs bg-screen/75 px-[7px] text-[10.5px] font-bold text-on-red">
                  <Icon name="eyeOff" size={11} strokeWidth={2.6} />
                  {t("masked")}
                </span>
              ) : null}
            </div>
            <div className="truncate px-[9px] pt-[7px] pb-2 text-[11.5px] font-semibold text-muted">
              {proof.kindLabel}
            </div>
          </button>
        ))}
      </div>
      {proofs.some((proof) => proof.afterReview) ? (
        <p
          data-testid="proofs-after-review"
          className="mx-0.5 mt-2 mb-0 flex items-center gap-1.5 text-[11.5px] text-muted"
        >
          <Icon name="padlock" size={12} strokeWidth={2.2} />
          {t("afterReview")}
        </p>
      ) : null}
    </div>
  );
}

/** A settlement proposal: its own block, the other side accepts or refuses. */
function ProposalRow(props: {
  proposal: Proposal;
  view: ThreadView;
  asPublic: boolean;
  onAnswer: ((accept: boolean) => void) | null;
  last: boolean;
}) {
  const { proposal, view } = props;
  const t = useTranslations("dispute.proposal");
  const tSides = useTranslations("dispute.sides");
  const tone = SIDE_TONE[proposal.by];
  const by = proposal.by === "buyer" ? tSides("buyer") : (view.target?.name ?? "");
  const stateTone =
    proposal.state === "accepted"
      ? "var(--green)"
      : proposal.state === "declined"
        ? "var(--muted)"
        : "var(--warn-text)";
  return (
    <div className="flex gap-3">
      <Rail line={!props.last} lineColor={`color-mix(in srgb, ${tone} 55%, transparent)`}>
        <span
          aria-hidden="true"
          className="flex size-9 items-center justify-center rounded-full border"
          style={{ color: tone, borderColor: `color-mix(in srgb, ${tone} 60%, transparent)` }}
        >
          <Icon name="deal" size={16} strokeWidth={2.3} />
        </span>
      </Rail>
      <div className="min-w-0 flex-1 pb-6">
        <div
          className="mt-2 rounded-tile border border-dashed border-line-hi px-3.5 py-3"
          style={{ boxShadow: `inset 3px 0 0 ${tone}` }}
        >
          <span className={styles.k}>{t("k")}</span>
          <div className="mt-1.5 font-display text-[17px] font-bold">
            <OutcomeLabel code={proposal.outcome} />
          </div>
          <div className="mt-0.5 text-[12.5px] text-muted">{t("by", { who: by })}</div>
          {proposal.canAnswer && props.onAnswer && !props.asPublic ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => props.onAnswer?.(true)}
                className={cn(styles.go, "h-[38px] rounded-md px-4 text-[14px]")}
              >
                {t("accept")}
              </button>
              <button
                type="button"
                onClick={() => props.onAnswer?.(false)}
                className={cn(
                  styles.ghost,
                  "h-[38px] rounded-md border-line-hi px-3.5 text-[13.5px] text-text",
                )}
              >
                {t("decline")}
              </button>
              <span className="text-[12.5px] text-warn-text">{t("warn")}</span>
            </div>
          ) : (
            <div className="mt-2.5 flex items-center gap-[7px] text-[13px] font-bold">
              <span
                aria-hidden="true"
                className="size-2 rounded-full"
                style={{ background: stateTone }}
              />
              {t(`state.${proposal.state}`)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * An outcome's words (outcomes are a lookup table): the database's name in the page's locale,
 * else the page's own word, else "other".
 */
export function useOutcomeWords(): (code: string) => string {
  const t = useTranslations("dispute.outcome");
  const lookups = useLookupWords();
  return (code) =>
    lookups.fromApi("outcomes", code) ?? (t.has(code as never) ? t(code as never) : t("other"));
}

export function OutcomeLabel({ code }: { code: string }) {
  return <>{useOutcomeWords()(code)}</>;
}
