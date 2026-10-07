"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Icon,
  Skeleton,
} from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { signInHref } from "@/lib/auth/guard";
import { useLookupWords } from "@/lib/lookups";
import { disputeHref, ROUTES, scanReportHref } from "@/lib/routes";

import { fromClaim, fromPublic, otherOf, toSegments, type Labels } from "../adapters";
import {
  answerSettlement,
  appealOutcome,
  draftReply,
  isFollowing,
  postEntry,
  previewPublicText,
  proposeSettlement,
  publicProofUrl,
  setFollowing,
  type EntryType,
} from "../api";
import { EVIDENCE_KINDS } from "../data";
import { useDispute, type DisputeData } from "../useDispute";
import { DisputePage, type DisputeActions } from "./DisputePage";

/** One dispute, by the parties' claim id or the public case number (route `/disputes/[id]`). */
export function DisputeScreen({ id }: { id: string }) {
  const t = useTranslations("dispute.screen");
  const { state, reload } = useDispute(id);

  if (state.status === "ready") return <Loaded data={state.data} reload={reload} />;

  return (
    <AppPage title={t("title")} titleLead={<BackLink />} narrow>
      {state.status === "loading" ? (
        <div className="flex max-w-[960px] flex-col gap-3.5" aria-busy="true">
          <Skeleton className="h-[132px] rounded-xl" />
          <Skeleton className="h-[420px] rounded-xl" />
        </div>
      ) : state.status === "signIn" ? (
        <EmptyState
          icon={<Icon name="padlock" size={20} />}
          title={t("signIn.title")}
          text={t("signIn.text")}
          action={
            <Button asChild>
              <Link href={signInHref(disputeHref(id))}>{t("signIn.cta")}</Link>
            </Button>
          }
        />
      ) : state.status === "notFound" ? (
        <EmptyState
          icon={<Icon name="padlock" size={20} />}
          title={t("notFound.title")}
          text={t("notFound.text")}
        />
      ) : (
        <EmptyState
          title={t("error.title")}
          action={
            <Button variant="secondary" onClick={reload}>
              {t("error.retry")}
            </Button>
          }
        />
      )}
    </AppPage>
  );
}

function BackLink() {
  const t = useTranslations("dispute.screen");
  return (
    <Link
      href={ROUTES.home}
      aria-label={t("back")}
      title={t("back")}
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-line text-muted no-underline hover:text-text rtl:[&_svg]:-scale-x-100"
    >
      <Icon name="arrowLeft" size={16} strokeWidth={2.6} />
    </Link>
  );
}

function Loaded({ data, reload }: { data: DisputeData; reload: () => void }) {
  const t = useTranslations("dispute");
  const tk = useTranslations("dispute.kinds");
  const format = useFormatter();
  const [publicWanted, setPublicWanted] = useState(false);
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealed, setAppealed] = useState(false);
  const { claim, pub } = data;
  const auth = useAuth();
  // A signed-in reader who is not a party can follow (and so keep) the public dispute.
  const canFollow = !claim && pub !== null && auth.isSignedIn;
  const caseNumber = pub?.case_number ?? null;
  const [following, setFollowingState] = useState(false);
  useEffect(() => {
    if (!canFollow || !caseNumber) return;
    const c = new AbortController();
    isFollowing(caseNumber, c.signal).then(setFollowingState, () => undefined);
    return () => c.abort();
  }, [canFollow, caseNumber]);
  const toggleFollow = () => {
    if (!caseNumber) return;
    const on = !following;
    setFollowingState(on);
    setFollowing(caseNumber, on).catch(() => setFollowingState(!on));
  };

  // the database's names in the page's locale; the page's own words while the reference loads
  const lookups = useLookupWords();
  const labels: Labels = useMemo(
    () => ({
      kind: (code) =>
        lookups.fromApi("evidenceKinds", code) ??
        (EVIDENCE_KINDS.includes(code) ? tk(code as never) : tk("other")),
      type: (code) =>
        lookups.fromApi("claimTypes", code) ??
        (t.has(`types.${code}` as never) ? t(`types.${code}` as never) : t("types.other")),
    }),
    [t, tk, lookups],
  );

  // A party without its originals (or a reader who isn't one) sees the public version.
  const asPublic = !claim || (publicWanted && pub !== null);
  const view = useMemo(() => {
    const pubView = pub
      ? fromPublic(pub, { labels, proofUrl: (n) => publicProofUrl(pub.case_number, n) })
      : null;
    const base =
      asPublic && pubView
        ? pubView
        : fromClaim(claim!, {
            labels,
            proofUrls: data.proofUrls,
            // What only the public thread knows: the store's link, the order, the year.
            target: pubView?.target ?? null,
            order: pubView?.order ?? null,
            claimantSince: pubView?.claimantSince ?? null,
          });
    return base.ending && appealed ? { ...base, ending: { ...base.ending, appealed } } : base;
  }, [asPublic, pub, claim, labels, data.proofUrls, appealed]);

  const claimId = claim?.id ?? null;
  const after = async (work: Promise<void>) => {
    await work;
    reload();
  };
  const entryType = (kind: "reply" | "add" | "proof"): EntryType =>
    kind === "add"
      ? "correction"
      : ((claim?.allowed_entry_types.find((x) => x !== "correction") as EntryType | undefined) ??
        "response");

  const actions: DisputeActions = {
    preview: async (text) => {
      const out = await previewPublicText(text, claimId);
      return {
        segments: toSegments(out.text),
        labels: out.text.label_words,
        masked: out.masked_kinds.length > 0,
      };
    },
    publish: (kind, text, files) =>
      claimId ? after(postEntry(claimId, entryType(kind), text, files)) : Promise.resolve(),
    draft: claimId ? () => draftReply(claimId) : null,
    propose:
      claimId && claim?.can_propose_resolution
        ? (outcome) => after(proposeSettlement(claimId, outcome))
        : null,
    answerProposal:
      claimId && claim?.open_resolution?.can_answer
        ? (accept) => after(answerSettlement(claimId, claim.open_resolution!.id, accept))
        : null,
    appeal: claimId ? () => setAppealOpen(true) : null,
    translate: null,
    follow: canFollow ? toggleFollow : null,
    save: canFollow ? toggleFollow : null,
  };

  const name = view.target?.name ?? "";
  const crumb =
    view.viewer === "reporter"
      ? t("screen.crumb.reporter", { name })
      : view.viewer === "store"
        ? t("screen.crumb.store")
        : t("screen.crumb.outside", { name });
  const shareUrl =
    pub && typeof window !== "undefined"
      ? `${window.location.origin}${disputeHref(pub.case_number)}`
      : null;

  return (
    <AppPage
      title={t("screen.title")}
      titleLead={<BackLink />}
      titleExtra={<span className="truncate text-[13px] text-muted">{crumb}</span>}
      narrow
    >
      <DisputePage
        view={view}
        asPublic={asPublic && claim !== null}
        onAsPublic={setPublicWanted}
        actions={actions}
        shareUrl={shareUrl}
        followed={following}
        saved={following}
        outside={
          pub
            ? {
                others: data.others.map(otherOf).map((o) => ({
                  href: disputeHref(o.caseNumber),
                  title: o.title,
                  status: o.status,
                  when: format.dateTime(new Date(o.at), { month: "short", year: "numeric" }),
                })),
                level: null,
                reportHref: pub.respondent.url ? scanReportHref(pub.respondent.url) : null,
              }
            : null
        }
      />
      {claimId ? (
        <AppealDialog
          open={appealOpen}
          onOpenChange={setAppealOpen}
          onSend={async (text) => {
            await appealOutcome(claimId, text);
            setAppealed(true);
            setAppealOpen(false);
          }}
        />
      ) : null}
    </AppPage>
  );
}

const APPEAL_MIN = 20;

function AppealDialog({
  open,
  onOpenChange,
  onSend,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSend: (text: string) => Promise<void>;
}) {
  const t = useTranslations("dispute.screen.appeal");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" closeLabel={t("cancel")}>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("text")}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            aria-label={t("title")}
            placeholder={t("placeholder")}
            className="w-full resize-y rounded-md border border-line bg-input p-3 text-[14px] leading-[1.55] text-text"
          />
          {failed ? <p className="mt-2 mb-0 text-[13px] text-red-text">{t("error")}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button
            disabled={busy || text.trim().length < APPEAL_MIN}
            onClick={async () => {
              setBusy(true);
              setFailed(false);
              try {
                await onSend(text.trim());
              } catch {
                setFailed(true);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
