"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Link, useFormatter } from "@/i18n";
import { ANCHORS, ROUTES, settingsHref } from "@/lib/routes";

import {
  communityShareHref,
  deadlineOf,
  deliveryReportHref,
  flatProofs,
  nextPlan,
  sideOf,
  type NextPlan,
} from "../rules";
import type { Entry, ThreadView, Translation } from "../types";
import { Band, type NextStep } from "./Band";
import { Composer, type ComposerKind, type PublicPreview } from "./Composer";
import { EndingBlock, ThreadFooter } from "./Ending";
import { OutsideReader, type OtherDispute } from "./Outside";
import { ProofViewer } from "./ProofViewer";
import { Thread, useOutcomeWords } from "./Thread";

/** What the reader can do; a null action is not offered (module off, not allowed). */
export interface DisputeActions {
  preview: (text: string) => Promise<PublicPreview>;
  publish: (kind: ComposerKind, text: string, files: File[], kept?: string[]) => Promise<void>;
  draft: (() => Promise<string>) | null;
  propose: ((outcome: string) => Promise<void>) | null;
  answerProposal: ((accept: boolean) => Promise<void>) | null;
  appeal: (() => void) | null;
  /** "Traduire" an entry: its text in the reader's language (null when the AI module is off). */
  translate: ((entry: Entry) => Promise<Translation | null>) | null;
  follow: (() => void) | null;
  save: (() => void) | null;
  /** "Signaler une info personnelle visible": the ticket window on this public dispute. */
  reportPersonal?: (() => void) | null;
}

export interface DisputePageProps {
  /** The thread as the reader sees it now (originals, or the public version). */
  view: ThreadView;
  /** A party looks at the public (masked) version. */
  asPublic: boolean;
  onAsPublic: (asPublic: boolean) => void;
  actions: DisputeActions;
  shareUrl: string | null;
  /**
   * Where "Dans une communauté" goes (the community composer on this dispute, or signing in
   * first); unset: the page builds it from the case number.
   */
  communityHref?: string | null;
  /** The link "Copier le lien" of the thread's menu copies (unset: the share link). */
  copyUrl?: string | null;
  followed: boolean;
  saved: boolean;
  /** A reader who is not a party: the store's other public disputes and its public level. */
  outside: {
    others: OtherDispute[];
    level: string | null;
    reportHref: string | null;
    /** The store's page here, when it has one. */
    storeHref?: string | null;
  } | null;
}

const TONES = {
  muted: "var(--muted)",
  red: "var(--red-text)",
  warn: "var(--warn-text)",
} as const;

/** Unfold the thread and put the cursor in the composer (drawing `goReply`). */
function focusComposer() {
  window.setTimeout(() => {
    const el = document.getElementById("reply");
    if (el) {
      el.scrollIntoView({ block: "center" });
      el.focus();
    }
  }, 120);
}

/**
 * One dispute (docs/design/dispute-desktop.dc.html): the sticky band, the thread with the reader's
 * composer and the ending, the outside reader's cards, and the proof viewer. Data-free: the screen
 * (`DisputeScreen`) loads the thread and gives the actions.
 */
export function DisputePage(props: DisputePageProps) {
  const { view, asPublic, actions } = props;
  const t = useTranslations("dispute");
  const format = useFormatter();
  const words = useOutcomeWords();
  const [now] = useState(() => Date.now());
  const [folded, setFolded] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [viewerAt, setViewerAt] = useState<number | null>(null);

  const side = sideOf(view, asPublic);
  const party = view.viewer === "reporter" || view.viewer === "store";
  const plan = nextPlan(view, asPublic);
  const proofs = flatProofs(view);
  const turn = view.turn;

  const openComposer = (add: boolean) => {
    setFolded(false);
    if (add) setAddOpen(true);
    focusComposer();
  };

  const composerKind: ComposerKind | null =
    side === null || view.ending
      ? null
      : plan.cta === "proof"
        ? "proof"
        : turn?.canWrite
          ? "reply"
          : addOpen && turn?.canAdd
            ? "add"
            : null;

  const next = nextStep(plan, {
    view,
    t,
    words,
    date: (iso) =>
      iso
        ? format.dateTime(new Date(iso), {
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "—",
    day: (iso) => (iso ? format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit" }) : ""),
    run: (cta) => (cta === "appeal" ? actions.appeal?.() : openComposer(cta === "add")),
    answer: actions.answerProposal,
  });

  return (
    <div className="relative max-w-[960px] min-w-0 pb-24" data-testid="dispute-page">
      <Band
        view={view}
        now={now}
        folded={folded}
        onFold={setFolded}
        asPublic={asPublic}
        onAsPublic={props.onAsPublic}
        deadline={deadlineOf(view, now)}
        shareUrl={props.shareUrl}
        communityHref={
          props.communityHref !== undefined
            ? props.communityHref
            : view.caseNumber && view.state !== "private"
              ? communityShareHref(view.caseNumber)
              : null
        }
        followed={props.followed}
        onFollow={actions.follow}
        saved={props.saved}
        onSave={actions.save}
        next={next}
      />

      {!folded ? (
        <div className="mt-3">
          <Thread
            view={view}
            asPublic={asPublic}
            onOpenProof={(proof) =>
              setViewerAt(proofs.findIndex((p) => p.proof.number === proof.number))
            }
            onAnswerProposal={
              actions.answerProposal ? (accept) => void actions.answerProposal?.(accept) : null
            }
            onTranslate={actions.translate}
            menu={{
              copyUrl: props.copyUrl !== undefined ? props.copyUrl : props.shareUrl,
              onReportPersonal: actions.reportPersonal ?? null,
            }}
            deliveryHref={deliveryReportHref(view, asPublic)}
            composer={
              composerKind ? (
                <Composer
                  key={composerKind}
                  kind={composerKind}
                  side={side ?? "buyer"}
                  responding={view.viewer === "store"}
                  initials={view.target?.initials ?? ""}
                  late={turn?.late ?? false}
                  onPreview={actions.preview}
                  onPublish={async (text, files, kept) => {
                    await actions.publish(composerKind, text, files, kept);
                    setAddOpen(false);
                  }}
                  onDraft={actions.draft}
                  onPropose={composerKind === "reply" && view.canPropose ? actions.propose : null}
                />
              ) : null
            }
            ending={<EndingBlock view={view} asPublic={asPublic} onAppeal={actions.appeal} />}
            footer={<ThreadFooter view={view} asPublic={asPublic} />}
          />
        </div>
      ) : null}

      {props.outside && !party && view.state !== "private" ? (
        <OutsideReader
          fileHref={ROUTES.newClaim}
          others={props.outside.others}
          level={props.outside.level}
          reportHref={props.outside.reportHref}
          storeHref={props.outside.storeHref ?? null}
        />
      ) : null}

      <div className="mx-1.5 mt-4 flex flex-wrap items-center gap-3 text-[12.5px] text-faint">
        <span>{asPublic || !party ? t("page.footPublic") : t("page.footParty")}</span>
        <span className="flex-1" />
        <Link
          href={{ pathname: ROUTES.landing, hash: ANCHORS.verify }}
          className="inline-flex h-[30px] items-center rounded-sm border border-transparent px-2.5 text-[13px] font-semibold text-muted no-underline hover:border-line hover:bg-panel2 hover:text-text"
        >
          {t("page.how")}
        </Link>
        <Link
          href={settingsHref("tickets")}
          className="inline-flex h-[30px] items-center rounded-sm border border-transparent px-2.5 text-[13px] font-semibold text-muted no-underline hover:border-line hover:bg-panel2 hover:text-text"
        >
          {t("page.report")}
        </Link>
      </div>

      <ProofViewer
        proofs={proofs}
        index={viewerAt}
        onIndex={setViewerAt}
        onClose={() => setViewerAt(null)}
        party={party}
        asPublic={asPublic}
        onAsPublic={props.onAsPublic}
      />
    </div>
  );
}

/** The folded card's next step: the plan with its words and clicks. */
function nextStep(
  plan: NextPlan,
  ctx: {
    view: ThreadView;
    t: ReturnType<typeof useTranslations<"dispute">>;
    words: (code: string) => string;
    date: (iso: string | null) => string;
    day: (iso: string | null) => string;
    run: (cta: NonNullable<NextPlan["cta"]>) => void;
    answer: ((accept: boolean) => Promise<void>) | null;
  },
): NextStep {
  const { view, t } = ctx;
  const target = view.target?.kind === "company" ? "company" : "store";
  const cta = plan.cta
    ? {
        label: t(`folded.cta.${plan.cta}`),
        red: plan.tone === "red",
        run: () => ctx.run(plan.cta!),
      }
    : null;

  if (plan.key === "ending" && view.ending) {
    const outcome = ctx.words(view.ending.outcome);
    return {
      key: "ending",
      text: t(`ending.k.${view.ending.kind}`, { date: ctx.day(view.ending.at) }),
      endingTitle:
        view.ending.kind === "resolved" ? t("ending.resolvedTitle", { outcome }) : outcome,
      tone: view.ending.kind === "resolved" ? "var(--green)" : "var(--blue)",
      icon: plan.icon,
      cta,
      deal: null,
    };
  }

  const text =
    plan.text === "hiddenStore"
      ? t("thread.hidden.store")
      : plan.text === "hiddenPublic" || plan.text === "ending"
        ? t("thread.hidden.public")
        : t(`next.${plan.text}`, {
            date: ctx.date(plan.until),
            outcome: plan.outcome ? ctx.words(plan.outcome) : "",
            other: view.viewer === "store" ? "buyer" : target,
            target,
          });

  const answer = ctx.answer;
  return {
    key: plan.key,
    text,
    tone: plan.tone === "ending" ? TONES.muted : TONES[plan.tone],
    icon: plan.icon,
    cta,
    deal:
      plan.key === "deal" && answer
        ? { accept: () => void answer(true), decline: () => void answer(false) }
        : null,
  };
}
