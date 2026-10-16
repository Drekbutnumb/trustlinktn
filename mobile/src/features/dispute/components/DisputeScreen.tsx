/**
 * One dispute on the phone (website `DisputeScreen` + `DisputePage`, drawing dispute-desktop):
 * by the parties' claim id (originals) or by its public case number (masked, readable signed out).
 * The band, the thread as a timeline with the reader's turn, the ending, the outside reader's
 * cards; the reader's next step sits in the sticky footer; windows are sheets (composer, proof
 * viewer, share, appeal, the "⋯" menu); pull to refresh reloads the thread.
 */
import { router, type Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, View } from "react-native";

import { Button, EmptyState, Icon, Screen, Skeleton, Text, Title, useToast } from "@/components/ui";
import type { PickedAsset } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { apiOrigin, webOrigin } from "@/lib/config";
import { useAppLocale, useFormatter, useNow, useTranslations } from "@/lib/i18n";
import { ANCHORS, disputeHref, ROUTES, scanReportHref, settingsHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  answerSettlement,
  appealOutcome,
  draftReply,
  isFollowing,
  previewPublicText,
  proposeSettlement,
  publicProofUrl,
  publishEntry,
  setFollowing,
} from "../api";
import { NEXT_TOKEN } from "../data";
import {
  absoluteSrc,
  composerForCta,
  crumbKey,
  edgeToken,
  entryTypeFor,
  footerAction,
  inlineComposerKind,
  partyOf,
  type ComposerKind,
} from "../logic";
import { fromClaim, fromPublic, otherOf, toSegments } from "../web/adapters";
import { deadlineOf, flatProofs, nextPlan, sideOf, type NextPlan } from "../web/rules";
import type { ThreadView } from "../web/types";
import { useDispute, type DisputeData, type DisputeState } from "../web/useDispute";
import { useLabels, useOutcomeWords } from "../words";
import { ActionBar } from "./ActionBar";
import { Band, type NextStep } from "./Band";
import { ComposerSheet, TurnPrompt, type PublicPreview } from "./Composer";
import { EndingBlock, ThreadFooter } from "./Ending";
import { OutsideReader, type OtherDispute } from "./Outside";
import { ProofViewer } from "./ProofViewer";
import { AppealSheet, MoreSheet, ShareSheet } from "./Sheets";
import { Thread } from "./Thread";

/** One dispute, by the parties' claim id or the public case number (route `/disputes/[id]`). */
export function DisputeScreen({ id }: { id: string }) {
  const t = useTranslations("dispute.screen");
  const { state, reload } = useDispute(id);
  // pulled on this state: refreshing until the next one arrives
  const [pulledOn, setPulledOn] = useState<DisputeState | null>(null);
  const refreshing = pulledOn !== null && pulledOn === state;
  const refresh = () => {
    setPulledOn(state);
    reload();
  };

  if (state.status === "ready") {
    return <Loaded data={state.data} reload={reload} refreshing={refreshing} onRefresh={refresh} />;
  }

  return (
    <Screen
      edges={["top", "bottom"]}
      onRefresh={state.status === "loading" ? undefined : refresh}
      refreshing={refreshing}
      testID="dispute-screen"
    >
      <Header />
      {state.status === "loading" ? (
        <View style={{ gap: 14 }} accessibilityState={{ busy: true }}>
          <Skeleton height={190} radius={16} />
          <Skeleton height={420} radius={16} />
        </View>
      ) : state.status === "signIn" ? (
        <EmptyState
          icon="padlock"
          title={t("signIn.title")}
          text={t("signIn.text")}
          action={
            <Button
              label={t("signIn.cta")}
              onPress={() => router.push(`${ROUTES.signIn}?next=${encodeURIComponent(disputeHref(id))}` as Href)}
            />
          }
        />
      ) : state.status === "notFound" ? (
        <EmptyState icon="padlock" title={t("notFound.title")} text={t("notFound.text")} />
      ) : (
        <EmptyState
          icon="alert"
          title={t("error.title")}
          action={<Button variant="secondary" label={t("error.retry")} onPress={reload} />}
        />
      )}
    </Screen>
  );
}

/** The title row: back, "Litige", and the crumb (Mes litiges · store, Litiges publics · store…). */
function Header({ crumb }: { crumb?: string }) {
  const t = useTranslations("dispute.screen");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Pressable
        testID="dispute-back"
        accessibilityRole="button"
        accessibilityLabel={t("back")}
        onPress={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.home as Href))}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: theme.colors.line,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }}>
          <Icon name="arrowLeft" size={17} tone="muted" strokeWidth={2.6} />
        </View>
      </Pressable>
      <View style={{ flex: 1, gap: 1 }}>
        <Title size={24} accessibilityRole="header">
          {t("title")}
        </Title>
        {crumb ? (
          <Text size={13} tone="muted" numberOfLines={1}>
            {crumb}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** What the reader can do; a null action is not offered (module off, not allowed). */
interface DisputeActions {
  preview: (text: string) => Promise<PublicPreview>;
  publish: (kind: ComposerKind, text: string, files: PickedAsset[]) => Promise<void>;
  draft: (() => Promise<string>) | null;
  propose: ((outcome: string) => Promise<void>) | null;
  answerProposal: ((accept: boolean) => Promise<void>) | null;
  appeal: (() => void) | null;
  follow: (() => void) | null;
  save: (() => void) | null;
}

function Loaded({
  data,
  reload,
  refreshing,
  onRefresh,
}: {
  data: DisputeData;
  reload: () => void;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const t = useTranslations("dispute");
  const format = useFormatter();
  const labels = useLabels();
  const auth = useAuth();
  const [publicWanted, setPublicWanted] = useState(false);
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealed, setAppealed] = useState(false);
  const { claim, pub } = data;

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

  // A party without its originals (or a reader who isn't one) sees the public version.
  const asPublic = !claim || (publicWanted && pub !== null);
  const view = useMemo(() => {
    const pubView = pub ? fromPublic(pub, { labels, proofUrl: (n) => publicProofUrl(pub.case_number, n) }) : null;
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

  const actions: DisputeActions = {
    preview: async (text) => {
      const out = await previewPublicText(text, claimId);
      return { segments: toSegments(out.text), labels: out.text.label_words, masked: out.masked_kinds.length > 0 };
    },
    publish: (kind, text, files) =>
      claimId ? after(publishEntry(claimId, entryTypeFor(kind, claim?.allowed_entry_types), text, files)) : Promise.resolve(),
    draft: claimId ? () => draftReply(claimId) : null,
    propose: claimId && claim?.can_propose_resolution ? (outcome) => after(proposeSettlement(claimId, outcome)) : null,
    answerProposal:
      claimId && claim?.open_resolution?.can_answer
        ? (accept) => after(answerSettlement(claimId, claim.open_resolution!.id, accept))
        : null,
    appeal: claimId ? () => setAppealOpen(true) : null,
    follow: canFollow ? toggleFollow : null,
    save: canFollow ? toggleFollow : null,
  };

  const name = view.target?.name ?? "";
  const crumb = t(`screen.crumb.${crumbKey(view.viewer)}`, { name });
  const shareUrl = pub ? `${webOrigin()}${disputeHref(pub.case_number)}` : null;
  const outside = pub
    ? {
        others: data.others.map(otherOf).map(
          (o): OtherDispute => ({
            href: disputeHref(o.caseNumber),
            title: o.title,
            status: o.status,
            when: format.dateTime(new Date(o.at), { month: "short", year: "numeric" }),
          }),
        ),
        level: null,
        reportHref: pub.respondent.url ? scanReportHref(pub.respondent.url) : null,
      }
    : null;

  return (
    <>
      <DisputePage
        view={view}
        asPublic={asPublic && claim !== null}
        onAsPublic={setPublicWanted}
        actions={actions}
        shareUrl={shareUrl}
        followed={following}
        saved={following}
        outside={outside}
        crumb={crumb}
        refreshing={refreshing}
        onRefresh={onRefresh}
      />
      {claimId ? (
        <AppealSheet
          open={appealOpen}
          onClose={() => setAppealOpen(false)}
          onSend={async (text) => {
            await appealOutcome(claimId, text);
            setAppealed(true);
            setAppealOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function DisputePage(props: {
  view: ThreadView;
  asPublic: boolean;
  onAsPublic: (asPublic: boolean) => void;
  actions: DisputeActions;
  shareUrl: string | null;
  followed: boolean;
  saved: boolean;
  outside: { others: OtherDispute[]; level: string | null; reportHref: string | null } | null;
  crumb: string;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { view, asPublic, actions } = props;
  const t = useTranslations("dispute");
  const tApp = useTranslations("app.dispute");
  const format = useFormatter();
  const words = useOutcomeWords();
  const toast = useToast();
  const now = useNow({ updateInterval: 30_000 }).getTime();
  const [folded, setFolded] = useState(false);
  const [composer, setComposer] = useState<ComposerKind | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [viewerAt, setViewerAt] = useState<number | null>(null);
  const [dealBusy, setDealBusy] = useState<"accept" | "decline" | null>(null);

  const side = sideOf(view, asPublic);
  const party = partyOf(view.viewer);
  const plan = nextPlan(view, asPublic);
  const proofs = flatProofs(view);
  const turn = view.turn;
  const edge = edgeToken(view, asPublic);
  const inlineKind = inlineComposerKind(view, plan, side);
  const srcOf = (src: string | null) => absoluteSrc(src, apiOrigin());

  const openComposer = (kind: ComposerKind) => {
    setFolded(false);
    setComposer(kind);
    setComposerOpen(true);
  };
  const runCta = (cta: NonNullable<NextPlan["cta"]>) => {
    if (cta === "appeal") {
      actions.appeal?.();
      return;
    }
    const kind = composerForCta(cta);
    if (kind) openComposer(kind);
  };
  const answer = actions.answerProposal
    ? async (accept: boolean) => {
        if (dealBusy) return;
        setDealBusy(accept ? "accept" : "decline");
        try {
          await actions.answerProposal?.(accept);
        } catch {
          toast.show(t("composer.error"), "error");
        } finally {
          setDealBusy(null);
        }
      }
    : null;

  const longDate = (iso: string | null) =>
    iso
      ? format.dateTime(new Date(iso), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
      : "—";
  const day = (iso: string | null) => (iso ? format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit" }) : "");
  const next = buildNext(plan, view, {
    t,
    words,
    longDate,
    day,
    run: runCta,
    answer,
  });
  const action = footerAction(plan, answer !== null);
  const dealOutcome = plan.outcome ? words(plan.outcome) : null;

  return (
    <Screen
      edges={["top", "bottom"]}
      onRefresh={props.onRefresh}
      refreshing={props.refreshing}
      testID="dispute-page"
      footer={
        action ? (
          <ActionBar
            action={action}
            plan={plan}
            outcome={dealOutcome}
            now={now}
            busy={dealBusy}
            onCta={runCta}
            onDeal={(accept) => void answer?.(accept)}
          />
        ) : undefined
      }
    >
      <Header crumb={props.crumb} />
      <Band
        view={view}
        now={now}
        edge={edge}
        folded={folded}
        onFold={setFolded}
        asPublic={asPublic}
        onAsPublic={props.onAsPublic}
        deadline={deadlineOf(view, now)}
        onShare={props.shareUrl ? () => setShareOpen(true) : null}
        followed={props.followed}
        onFollow={actions.follow}
        saved={props.saved}
        onSave={actions.save}
        next={next}
      />

      {!folded ? (
        <Thread
          view={view}
          asPublic={asPublic}
          edge={edge}
          now={now}
          srcOf={srcOf}
          onOpenProof={(proof) => setViewerAt(proofs.findIndex((p) => p.proof.number === proof.number))}
          onAnswerProposal={answer ? (accept) => void answer(accept) : null}
          onMore={() => setMoreOpen(true)}
          composer={
            inlineKind && side ? (
              <TurnPrompt
                kind={inlineKind}
                side={side}
                initials={view.target?.initials ?? ""}
                late={turn?.late ?? false}
                onOpen={() => openComposer(inlineKind)}
              />
            ) : null
          }
          ending={<EndingBlock view={view} asPublic={asPublic} onAppeal={actions.appeal} />}
          footer={<ThreadFooter view={view} asPublic={asPublic} />}
        />
      ) : null}

      {props.outside && !party && view.state !== "private" ? (
        <OutsideReader
          others={props.outside.others}
          level={props.outside.level}
          reportHref={props.outside.reportHref}
          onFile={() => router.push(ROUTES.newClaim as Href)}
        />
      ) : null}

      <View style={{ gap: 6, marginHorizontal: 4 }}>
        <Text size={12.5} tone="faint">
          {asPublic || !party ? t("page.footPublic") : t("page.footParty")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
          <Button
            variant="ghost"
            size="sm"
            label={t("page.how")}
            haptic={false}
            onPress={() => void Linking.openURL(`${webOrigin()}${ROUTES.landing}#${ANCHORS.verify}`).catch(() => undefined)}
          />
          <Button
            variant="ghost"
            size="sm"
            label={t("page.report")}
            haptic={false}
            onPress={() => router.push(settingsHref("tickets") as Href)}
          />
        </View>
      </View>

      <ProofViewer
        proofs={proofs}
        index={viewerAt}
        onIndex={setViewerAt}
        onClose={() => setViewerAt(null)}
        party={party}
        asPublic={asPublic}
        onAsPublic={props.onAsPublic}
        srcOf={srcOf}
      />
      {composer && side ? (
        <ComposerSheet
          key={composer}
          open={composerOpen}
          onClose={() => setComposerOpen(false)}
          kind={composer}
          side={side}
          late={turn?.late ?? false}
          onPreview={actions.preview}
          onPublish={async (text, files) => {
            await actions.publish(composer, text, files);
            toast.show(tApp("published"), "success");
          }}
          onDraft={actions.draft}
          onPropose={
            composer === "reply" && view.canPropose && actions.propose
              ? async (outcome) => {
                  await actions.propose?.(outcome);
                  toast.show(tApp("proposalSent"), "success");
                }
              : null
          }
        />
      ) : null}
      {props.shareUrl ? <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} url={props.shareUrl} /> : null}
      <MoreSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        onPersonal={() => router.push(settingsHref("tickets") as Href)}
        onHow={() => void Linking.openURL(`${webOrigin()}${ROUTES.landing}#${ANCHORS.verify}`).catch(() => undefined)}
        onReport={view.target?.reportHref ? () => router.push(view.target!.reportHref as Href) : null}
      />
    </Screen>
  );
}

/** The folded card's next step: the plan with its words and taps (website `nextStep`). */
function buildNext(
  plan: NextPlan,
  view: ThreadView,
  ctx: {
    t: ReturnType<typeof useTranslations>;
    words: (code: string) => string;
    longDate: (iso: string | null) => string;
    day: (iso: string | null) => string;
    run: (cta: NonNullable<NextPlan["cta"]>) => void;
    answer: ((accept: boolean) => Promise<void>) | null;
  },
): NextStep {
  const { t } = ctx;
  const target = view.target?.kind === "company" ? "company" : "store";
  const cta = plan.cta
    ? { label: t(`folded.cta.${plan.cta}`), red: plan.tone === "red", run: () => ctx.run(plan.cta!) }
    : null;

  if (plan.key === "ending" && view.ending) {
    const outcome = ctx.words(view.ending.outcome);
    const resolved = view.ending.kind === "resolved";
    return {
      key: "ending",
      text: t(`ending.k.${view.ending.kind}`, { date: ctx.day(view.ending.at) }),
      endingTitle: resolved ? t("ending.resolvedTitle", { outcome }) : outcome,
      tone: resolved ? "green" : "blue",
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
            date: ctx.longDate(plan.until),
            outcome: plan.outcome ? ctx.words(plan.outcome) : "",
            other: view.viewer === "store" ? "buyer" : target,
            target,
          });
  const answer = ctx.answer;
  return {
    key: plan.key,
    text,
    tone: NEXT_TOKEN[plan.tone],
    icon: plan.icon,
    cta,
    deal: plan.key === "deal" && answer ? { accept: () => void answer(true), decline: () => void answer(false) } : null,
  };
}
