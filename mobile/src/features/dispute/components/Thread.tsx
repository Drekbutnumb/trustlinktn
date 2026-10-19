/**
 * The thread as a timeline (website `Thread`, drawing "the thread"): the reported store, who is who
 * on the line, then every block in order on one rail — the parts' rules (VÉRIFICATION, TOUR n,
 * ISSUE), the small system lines, the two parties' entries with their proofs (P1, P2…), the
 * proposals — then the reader's turn, the wait line, the ending and the card's footer. The claim's
 * entry carries the dated storyline and, for a parcel problem, the way to the delivery company;
 * every entry can be read in the reader's language ("Traduire").
 */
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { Button, Card, Icon, OutlineChip, Text, tick } from "@/components/ui";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { SIDE_TOKEN, SYSTEM_LOOK, SYSTEM_TAG } from "../data";
import { waitTail, waitWords, withAlpha } from "../logic";
import { useOutcomeWords } from "../words";
import { CHECK_CODES } from "../web/data";
import type {
  Entry,
  Proof,
  Proposal,
  StoryEvent,
  SystemLine,
  ThreadView,
  Translation,
} from "../web/types";
import { Facts, Fade, K, Node, Rail, Segments } from "./bits";

export interface ThreadProps {
  view: ThreadView;
  asPublic: boolean;
  /** The card's edge (red for a party's own view, else the status colour). */
  edge: keyof ThemeColors;
  now: number;
  onOpenProof: (proof: Proof) => void;
  onAnswerProposal: ((accept: boolean) => void) | null;
  /** "Traduire" an entry (null when the AI module is off: not offered). */
  onTranslate: ((entry: Entry) => Promise<Translation | null>) | null;
  /** "Signaler la société de livraison" under the claim (null: not offered). */
  deliveryHref: string | null;
  /** The "⋯" menu (copy the link, report personal info, how we verify, the store's report). */
  onMore: () => void;
  /** The reader's turn at the end of the thread (null when the reader can't write now). */
  composer: ReactNode;
  ending: ReactNode;
  footer: ReactNode;
  /** Resolves a proof's link for the phone (relative public copies get the API's origin). */
  srcOf: (src: string | null) => string | null;
}

export function Thread(props: ThreadProps) {
  const { view, asPublic } = props;
  const t = useTranslations("dispute.thread");
  const theme = useTheme();
  const c = theme.colors;
  const hidden = view.state === "private" && view.viewer !== "reporter";
  const target = view.target;
  const openDays = Math.max(
    0,
    Math.floor((props.now - new Date(view.createdAt).getTime()) / 86_400_000),
  );
  const tail = waitTail(view, !!props.composer);

  return (
    <Card accent={props.edge} testID="dispute-thread" style={{ paddingTop: 16 }}>
      {target ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingBottom: 12,
            borderBottomWidth: 1,
            borderBottomColor: c.line2,
          }}
        >
          <View
            style={{
              width: 46,
              height: 46,
              borderRadius: 13,
              backgroundColor: c.panel2,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text face="display" weight={700} size={15}>
              {target.initials}
            </Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 7 }}>
              {target.href ? (
                <Pressable
                  accessibilityRole="link"
                  onPress={() => router.push(target.href as Href)}
                  hitSlop={8}
                  testID="dispute-target-link"
                >
                  <Text
                    size={15.5}
                    weight={700}
                    style={{ textDecorationLine: "underline", textDecorationColor: c.lineHi }}
                  >
                    {target.name}
                  </Text>
                </Pressable>
              ) : (
                <Text size={15.5} weight={700}>
                  {target.name}
                </Text>
              )}
              {target.verified ? (
                <View accessible accessibilityRole="image" accessibilityLabel={t("verifiedStore")}>
                  <Icon name="verify" size={16} tone="redText" strokeWidth={2.4} />
                </View>
              ) : null}
              {target.platform ? (
                <Text size={13} tone="muted">
                  · {target.platform}
                </Text>
              ) : null}
              {view.viewer === "store" && !asPublic ? (
                <OutlineChip size="sm" label={t("mine")} tone="redText" border="redText" />
              ) : null}
            </View>
            <Text face="mono" size={12} tone="faint" numberOfLines={1}>
              {target.link ? `${target.link} · ` : ""}
              {t("opened", { days: openDays })}
            </Text>
          </View>
          <Pressable
            testID="dispute-more"
            accessibilityRole="button"
            accessibilityLabel={t("more")}
            onPress={props.onMore}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: theme.radii.md,
              backgroundColor: pressed ? c.panel2 : "transparent",
            })}
          >
            <Icon name="more" size={18} strokeWidth={3} />
          </Pressable>
        </View>
      ) : null}

      {!hidden ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            columnGap: 14,
            rowGap: 6,
            paddingVertical: 9,
            borderBottomWidth: 1,
            borderBottomColor: c.line2,
          }}
        >
          <LegendKey tone="buyer" label={t("legend.buyer")} />
          <LegendKey
            tone="seller"
            label={target?.kind === "company" ? t("legend.company") : t("legend.store")}
          />
          <LegendKey tone="lineHi" label={t("legend.system")} />
          <Text face="mono" size={11.5} tone="faint">
            {t("summary", { entries: view.counts.entries, proofs: view.counts.proofs })}
          </Text>
        </View>
      ) : (
        <View
          testID="dispute-hidden"
          style={{
            marginTop: 14,
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 12,
            padding: 14,
            borderRadius: theme.radii.strip,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: c.lineHi,
          }}
        >
          <View
            style={{
              width: 38,
              height: 38,
              borderRadius: 11,
              borderWidth: 1,
              borderColor: c.line,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="padlock" size={18} tone="muted" strokeWidth={2.2} />
          </View>
          <View style={{ flex: 1, gap: 5 }}>
            <Text face="display" weight={700} size={17}>
              {t("hidden.title")}
            </Text>
            <Text size={14} tone="textSoft">
              {view.viewer === "store" ? t("hidden.store") : t("hidden.public")}
            </Text>
          </View>
        </View>
      )}

      {!hidden ? (
        <View style={{ marginTop: 14 }}>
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
                    deliveryHref={block.entry.kind === "claim" ? props.deliveryHref : null}
                    srcOf={props.srcOf}
                    last={last}
                  />
                );
            }
            return null;
          })}
          {tail?.rule ? <RuleLine label="turn" turn={1} /> : null}
          {tail ? <WaitRow view={view} /> : null}
          {props.composer}
          {props.ending}
        </View>
      ) : null}
      {props.footer}
    </Card>
  );
}

function LegendKey({ tone, label }: { tone: keyof ThemeColors; label: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
      <View
        style={{
          width: 14,
          height: 3,
          borderRadius: theme.radii.bar,
          backgroundColor: theme.colors[tone],
        }}
      />
      <Text size={12} weight={600} tone="muted">
        {label}
      </Text>
    </View>
  );
}

/** A labelled line between the parts of the dispute (VÉRIFICATION, TOUR n, ISSUE). */
function RuleLine({ label, turn }: { label: "check" | "turn" | "end"; turn?: number }) {
  const t = useTranslations("dispute.thread.rule");
  const theme = useTheme();
  const note =
    label === "check" ? t("checkNote") : label === "turn" && turn === 1 ? t("turnNote") : null;
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View style={{ width: 36, alignItems: "center" }}>
        <View
          style={{
            width: 2,
            flex: 1,
            borderRadius: theme.radii.bar,
            backgroundColor: theme.colors.line,
          }}
        />
      </View>
      <View style={{ flex: 1, paddingTop: 2, paddingBottom: 14, gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <K tone="muted">
            {label === "check"
              ? t("check")
              : label === "end"
                ? t("end")
                : t("turn", { n: turn ?? 1 })}
          </K>
          <Fade />
        </View>
        {note ? (
          <Text size={12} tone="faint">
            {note}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** A small system line: checks (folded behind "n sur n"), a publication, a moderator's step. */
function SystemRow({ line, last }: { line: SystemLine; last: boolean }) {
  const t = useTranslations("dispute.system");
  const tb = useTranslations("dispute.band");
  const tc = useTranslations("dispute.checks");
  const format = useFormatter();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const look = SYSTEM_LOOK[line.tone];
  const checks = line.checks ?? [];
  const isChecks = checks.length > 0;
  const tag = SYSTEM_TAG[line.key];
  const note = t.has(`notes.${line.key}` as never) ? t(`notes.${line.key}` as never) : null;
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <Rail line={!last} color={theme.colors.line}>
        <Node icon={isChecks ? "sparkles" : look.icon} tone={isChecks ? "muted" : look.tone} />
      </Rail>
      <View style={{ flex: 1, paddingBottom: last ? 2 : 12, gap: 4 }}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            minHeight: 28,
          }}
        >
          <Text size={13} weight={700} tone="textSoft">
            {isChecks ? tc("who") : t(line.key as never, line.values as never)}
          </Text>
          {isChecks ? (
            <OutlineChip size="sm" label={tc("tag")} />
          ) : tag ? (
            <OutlineChip size="sm" label={tb(`state.${tag}`)} />
          ) : null}
          {line.at ? (
            <Text face="mono" size={11.5} tone="faint">
              {format.dateTime(new Date(line.at), {
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </Text>
          ) : null}
        </View>
        {isChecks ? (
          <Pressable
            testID="dispute-checks"
            accessibilityRole="button"
            aria-expanded={open}
            accessibilityLabel={t("checksPassed", { n: checks.length })}
            onPress={() => setOpen((o) => !o)}
            // 36 px drawn, 44 px to the thumb (the timeline stays compact)
            hitSlop={4}
            style={({ pressed }) => ({
              alignSelf: "flex-start",
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: 36,
              paddingStart: 10,
              paddingEnd: 8,
              borderRadius: theme.radii.sm,
              borderWidth: 1,
              borderColor: theme.colors.line,
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <Icon name="check" size={13} tone="green" strokeWidth={3} />
            <Text size={12.5} weight={700} tone="textSoft">
              {tc("passed", { n: checks.length })}
            </Text>
            <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
              <Icon name="chevronDown" size={14} tone="muted" strokeWidth={2.6} />
            </View>
          </Pressable>
        ) : null}
        {isChecks && open ? (
          <View style={{ gap: 5, marginTop: 2 }}>
            {checks.map((check) => (
              <View
                key={check.code}
                style={{ flexDirection: "row", alignItems: "flex-start", gap: 7 }}
              >
                <View style={{ marginTop: 3 }}>
                  <Icon name="check" size={13} tone="green" strokeWidth={3} />
                </View>
                <Text size={12.5} tone="textSoft" style={{ flex: 1 }}>
                  {CHECK_CODES.includes(check.code)
                    ? tc(`code.${check.code}` as never)
                    : tc("code.other")}
                  {check.proofs.length ? (
                    <Text face="mono" size={11.5} tone="faint">
                      {" · "}
                      {check.proofs.map((n) => `P${n}`).join(", ")}
                    </Text>
                  ) : null}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {note ? (
          <Text size={13} tone="muted">
            {note}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** The last line while the other side has the turn (drawing `waitNode`). */
function WaitRow({ view }: { view: ThreadView }) {
  const t = useTranslations("dispute.thread.wait");
  const format = useFormatter();
  const turn = view.turn;
  if (!turn?.awaited) return null;
  const words = waitWords(view, turn);
  return (
    <View style={{ flexDirection: "row", gap: 12 }} testID="dispute-wait">
      <Rail line={false} color="transparent">
        <Node icon="clock" tone="muted" />
      </Rail>
      <View style={{ flex: 1, paddingBottom: 2, gap: 4 }}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            minHeight: 28,
          }}
        >
          <Text size={13} weight={700} tone="textSoft">
            {t(words.who)}
          </Text>
          {turn.until ? (
            <Text face="mono" size={11.5} tone="faint">
              {t("until", {
                date: format.dateTime(new Date(turn.until), {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              })}
            </Text>
          ) : null}
        </View>
        <Text size={13} tone="muted">
          {t(`text.${words.text}`)}
        </Text>
      </View>
    </View>
  );
}

/**
 * A party's entry: who, the turn, the text (masked spans for the public), its translation when
 * asked, the claim's storyline, the proofs, and the delivery company's own claim for a parcel.
 */
function EntryRow(props: {
  entry: Entry;
  view: ThreadView;
  asPublic: boolean;
  onOpenProof: (proof: Proof) => void;
  onTranslate: ((entry: Entry) => Promise<Translation | null>) | null;
  deliveryHref: string | null;
  srcOf: (src: string | null) => string | null;
  last: boolean;
}) {
  const { entry, view, asPublic } = props;
  const t = useTranslations("dispute");
  const format = useFormatter();
  const theme = useTheme();
  const c = theme.colors;
  const toneKey = SIDE_TOKEN[entry.side];
  const tone = c[toneKey];
  // "Traduire": read once, then shown or hidden under the original (null = being read)
  const [translation, setTranslation] = useState<Translation | null | undefined>(undefined);
  const [shown, setShown] = useState(false);
  const translate = props.onTranslate;
  const flipTranslation = () => {
    if (!translate) return;
    tick();
    if (translation !== undefined) {
      setShown((open) => !open);
      return;
    }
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
    <View style={{ flexDirection: "row", gap: 12 }} testID={`dispute-entry-${entry.side}`}>
      <Rail line={!props.last} color={withAlpha(tone, 0.55)}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: mine ? c.red : withAlpha(tone, 0.6),
            backgroundColor: mine ? c.red : withAlpha(tone, 0.12),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {entry.side === "seller" ? (
            <Text face="display" weight={700} size={12} tone={mine ? "onRed" : toneKey}>
              {view.target?.initials ?? ""}
            </Text>
          ) : (
            <Icon name="user" size={16} tone={mine ? "onRed" : toneKey} strokeWidth={2.3} />
          )}
        </View>
      </Rail>
      <View style={{ flex: 1, minWidth: 0, paddingBottom: props.last ? 2 : 20 }}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            minHeight: 36,
          }}
        >
          <Text size={14.5} weight={700} tone={toneKey}>
            {who}
          </Text>
          {entry.kind !== "claim" ? (
            <OutlineChip size="sm" label={t(`thread.kind.${entry.kind}`)} />
          ) : null}
          <Text face="mono" size={11.5} tone="faint">
            {format.dateTime(new Date(entry.at), {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </Text>
          {entry.kind === "claim" && view.claimantSince ? (
            <Text size={12.5} tone="faint">
              {t("thread.since", { year: view.claimantSince })}
            </Text>
          ) : null}
          {translate ? (
            <>
              <View style={{ flex: 1 }} />
              <Pressable
                testID="entry-translate"
                accessibilityRole="button"
                aria-expanded={shown}
                accessibilityHint={t("thread.translateTitle")}
                onPress={flipTranslation}
                // a small text link drawn, 44 px to the thumb
                hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                style={{ minHeight: 24, justifyContent: "center" }}
              >
                {({ pressed }) => (
                  <Text
                    size={12.5}
                    weight={600}
                    tone={pressed ? "text" : "muted"}
                    style={{ textDecorationLine: "underline", textDecorationColor: c.lineHi }}
                  >
                    {shown ? t("thread.translateHide") : t("thread.translate")}
                  </Text>
                )}
              </Pressable>
            </>
          ) : null}
        </View>
        {entry.title ? (
          <Text
            face="display"
            weight={700}
            size={21}
            lineHeight={26}
            style={{ marginTop: 4 }}
            accessibilityRole="header"
          >
            <Segments segments={entry.title} />
          </Text>
        ) : null}
        {entry.kind === "claim" ? (
          <View style={{ marginTop: 12 }}>
            <ClaimFacts view={view} />
          </View>
        ) : null}
        <Text
          size={entry.kind === "claim" ? 15 : 14.5}
          lineHeight={entry.kind === "claim" ? 24 : 23}
          tone="textSoft"
          style={{ marginTop: entry.kind === "claim" ? 12 : 2 }}
          selectable
        >
          <Segments segments={entry.text} />
        </Text>
        {translate && shown ? <TranslationBox translation={translation ?? null} /> : null}
        {entry.kind === "claim" && view.timeline?.length ? (
          <Storyline events={view.timeline} />
        ) : null}
        {entry.proofs.length > 0 ? (
          <ProofRail proofs={entry.proofs} onOpen={props.onOpenProof} srcOf={props.srcOf} />
        ) : null}
        {props.deliveryHref ? <DeliveryReport href={props.deliveryHref} /> : null}
      </View>
    </View>
  );
}

/** An entry read in the reader's language, under the original (never instead of it). */
function TranslationBox({ translation }: { translation: Translation | null }) {
  const t = useTranslations("dispute.thread");
  const theme = useTheme();
  return (
    <View
      testID="entry-translation"
      aria-live="polite"
      style={{
        marginTop: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        gap: 4,
        borderRadius: theme.radii.strip,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.lineHi,
      }}
    >
      <K>{t("translationK")}</K>
      <Text size={14} lineHeight={22} tone="textSoft" selectable>
        {translation === null ? t("translating") : (translation.text ?? t("translationNone"))}
      </Text>
      {translation?.text && translation.simple ? (
        <Text size={12} tone="faint">
          {t("translationSimple")}
        </Text>
      ) : null}
    </View>
  );
}

/** The reporter's dated storyline (claims.timeline), read-only: masked for the public. */
function Storyline({ events }: { events: StoryEvent[] }) {
  const t = useTranslations("dispute.thread.story");
  const format = useFormatter();
  const theme = useTheme();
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
    <View
      testID="dispute-storyline"
      accessibilityLabel={t("aria")}
      style={{
        marginTop: 12,
        paddingHorizontal: 12,
        paddingTop: 10,
        paddingBottom: 12,
        gap: 8,
        borderRadius: theme.radii.tile,
        borderWidth: 1,
        borderColor: theme.colors.line2,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <K>{t("k", { n: events.length })}</K>
        <Fade />
      </View>
      {events.map((event, i) => (
        <View
          key={`${event.at}-${i}`}
          style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}
        >
          <View
            style={{
              width: 7,
              height: 7,
              marginTop: 7,
              borderRadius: 4,
              backgroundColor: theme.colors.lineHi,
            }}
          />
          <Text face="mono" size={11.5} tone="faint" style={{ width: 84, paddingTop: 1 }}>
            {when(event.at)}
          </Text>
          <Text
            size={13.5}
            lineHeight={20}
            tone={event.withheld ? "muted" : "textSoft"}
            style={{ flex: 1 }}
          >
            {event.withheld ? (
              <Text size={13.5} tone="muted" style={{ fontStyle: "italic" }}>
                {t("withheld")}
              </Text>
            ) : (
              <Segments segments={event.text} />
            )}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A party of a dispute about a parcel on its way: the delivery company is reported apart. */
function DeliveryReport({ href }: { href: string }) {
  const t = useTranslations("dispute.thread.delivery");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  return (
    <View
      style={{
        marginTop: 12,
        padding: 12,
        gap: 8,
        borderRadius: theme.radii.tile,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.lineHi,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View style={{ marginTop: 2 }}>
          <Icon name="truck" size={16} tone="muted" strokeWidth={2.2} />
        </View>
        <Text size={13} lineHeight={19} tone="textSoft" style={{ flex: 1 }}>
          {t("text")}
        </Text>
      </View>
      <Pressable
        testID="dispute-delivery-report"
        accessibilityRole="link"
        onPress={() => router.push(href as Href)}
        style={({ pressed }) => ({
          alignSelf: "flex-start",
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          minHeight: 44,
          paddingHorizontal: 10,
          borderRadius: theme.radii.sm,
          borderWidth: 1,
          borderColor: pressed ? theme.colors.line : "transparent",
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <Text size={13} weight={600}>
          {t("cta")}
        </Text>
        <View style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }}>
          <Icon name="chevronRight" size={13} strokeWidth={2.6} />
        </View>
      </Pressable>
    </View>
  );
}

/** The claim's facts under its title (type, amount, date, case; or the order's own facts). */
function ClaimFacts({ view }: { view: ThreadView }) {
  const t = useTranslations("dispute.folded");
  const format = useFormatter();
  const date = (iso: string) =>
    format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit", year: "numeric" });
  const short = (iso: string) =>
    format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit" });
  const amount = view.amount ? `${view.amount} ${view.currency}` : "—";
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
  return <Facts items={facts} />;
}

/** The entry's proofs in one sunken rail (PREUVES · P1 À P4); each opens the proof viewer. */
function ProofRail({
  proofs,
  onOpen,
  srcOf,
}: {
  proofs: Proof[];
  onOpen: (proof: Proof) => void;
  srcOf: (src: string | null) => string | null;
}) {
  const t = useTranslations("dispute.proofs");
  const tApp = useTranslations("app.dispute");
  const theme = useTheme();
  const c = theme.colors;
  const first = proofs[0].number;
  const lastN = proofs[proofs.length - 1].number;
  return (
    <View
      style={{
        marginTop: 12,
        paddingTop: 10,
        paddingBottom: 8,
        paddingHorizontal: 10,
        borderRadius: theme.radii.strip,
        borderWidth: 1,
        borderColor: c.line2,
        backgroundColor: c.input,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 2 }}>
        <K>{first === lastN ? t("one", { n: first }) : t("range", { from: first, to: lastN })}</K>
        <Fade />
        <Text size={11.5} tone="faint">
          {tApp("tapToOpen")}
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 10 }}
      >
        {proofs.map((proof) => {
          const src = srcOf(proof.src);
          return (
            <Pressable
              key={proof.number}
              testID={`dispute-proof-${proof.number}`}
              accessibilityRole="button"
              accessibilityLabel={t("aria", { n: proof.number, label: proof.kindLabel })}
              onPress={() => onOpen(proof)}
              style={({ pressed }) => ({
                width: 132,
                borderRadius: theme.radii.tile,
                borderWidth: 1,
                borderColor: pressed ? c.lineHi : c.line,
                backgroundColor: c.paper,
                overflow: "hidden",
              })}
            >
              <View style={{ height: 92, backgroundColor: c.panel2 }}>
                {src ? (
                  <Image
                    source={{ uri: src }}
                    style={{ width: "100%", height: "100%" }}
                    contentFit="cover"
                    transition={theme.reducedMotion ? 0 : theme.durations.fast}
                  />
                ) : (
                  <View
                    style={{
                      flex: 1,
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 4,
                      padding: 6,
                    }}
                  >
                    <Icon name="eyeOff" size={20} tone="faint" strokeWidth={1.8} />
                    {proof.awaitingMask ? (
                      <Text size={11} tone="faint" align="center">
                        {t("awaitingMask")}
                      </Text>
                    ) : null}
                  </View>
                )}
                <View
                  style={{
                    position: "absolute",
                    start: 6,
                    top: 6,
                    height: 19,
                    paddingHorizontal: 6,
                    justifyContent: "center",
                    borderRadius: theme.radii.tag,
                    backgroundColor: withAlpha(c.screen, 0.75),
                  }}
                >
                  <Text face="mono" weight={600} size={11} tone="screenText">
                    P{proof.number}
                  </Text>
                </View>
                {proof.masked ? (
                  <View
                    style={{
                      position: "absolute",
                      end: 6,
                      bottom: 6,
                      height: 20,
                      paddingHorizontal: 7,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      borderRadius: theme.radii.xs,
                      backgroundColor: withAlpha(c.screen, 0.75),
                    }}
                  >
                    <Icon name="eyeOff" size={11} tone="screenText" strokeWidth={2.6} />
                    <Text size={10.5} weight={700} tone="screenText">
                      {t("masked")}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                size={11.5}
                weight={600}
                tone="muted"
                numberOfLines={1}
                style={{ paddingHorizontal: 9, paddingTop: 7, paddingBottom: 8 }}
              >
                {proof.kindLabel}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {proofs.some((proof) => proof.afterReview) ? (
        <View
          testID="proofs-after-review"
          style={{ flexDirection: "row", alignItems: "center", gap: 6, marginHorizontal: 2 }}
        >
          <Icon name="padlock" size={12} tone="muted" strokeWidth={2.2} />
          <Text size={11.5} tone="muted" style={{ flex: 1 }}>
            {t("afterReview")}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** A settlement proposal: its own block; the other side accepts or refuses. */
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
  const words = useOutcomeWords();
  const theme = useTheme();
  const c = theme.colors;
  const toneKey = SIDE_TOKEN[proposal.by];
  const tone = c[toneKey];
  const by = proposal.by === "buyer" ? tSides("buyer") : (view.target?.name ?? "");
  const stateTone: keyof ThemeColors =
    proposal.state === "accepted" ? "green" : proposal.state === "declined" ? "muted" : "warnText";
  return (
    <View style={{ flexDirection: "row", gap: 12 }} testID="dispute-proposal">
      <Rail line={!props.last} color={withAlpha(tone, 0.55)}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: withAlpha(tone, 0.6),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="deal" size={16} tone={toneKey} strokeWidth={2.3} />
        </View>
      </Rail>
      <View style={{ flex: 1, paddingBottom: 24 }}>
        <View
          style={{
            marginTop: 6,
            paddingVertical: 12,
            paddingHorizontal: 14,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: c.lineHi,
            borderStartWidth: 3,
            borderStartColor: tone,
            gap: 4,
          }}
        >
          <K>{t("k")}</K>
          <Text face="display" weight={700} size={17} style={{ marginTop: 2 }}>
            {words(proposal.outcome)}
          </Text>
          <Text size={12.5} tone="muted">
            {t("by", { who: by })}
          </Text>
          {proposal.canAnswer && props.onAnswer && !props.asPublic ? (
            <View style={{ gap: 8, marginTop: 8 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button
                  label={t("accept")}
                  onPress={() => props.onAnswer?.(true)}
                  testID="proposal-accept"
                />
                <Button
                  label={t("decline")}
                  variant="outline"
                  onPress={() => props.onAnswer?.(false)}
                  testID="proposal-decline"
                />
              </View>
              <Text size={12.5} tone="warnText">
                {t("warn")}
              </Text>
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7, marginTop: 6 }}>
              <View
                style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c[stateTone] }}
              />
              <Text size={13} weight={700}>
                {t(`state.${proposal.state}`)}
              </Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}
