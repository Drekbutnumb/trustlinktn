import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Share, View } from "react-native";

import {
  Icon,
  ListRow,
  OutlineChip,
  ScalePressable,
  Sheet,
  Skeleton,
  tap,
  Text,
  tick,
  useToast,
  type IconName,
} from "@/components/ui";
import { TINTS, tintTokens, type TintCode } from "@/components/brand";
import { webOrigin } from "@/lib/config";
import { toSegments } from "@/lib/masked-text";
import { disputeHref } from "@/lib/routes";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { absoluteUrl, EDGE_TONE, STATE_TONE } from "../data";
import { getThread, type DisputeThread } from "../web/api";
import { STEPS, stepOf } from "../web/data";
import { agoOf } from "../web/rules";
import type { FeedCard as Card } from "../web/types";
import { Dot, Flat, Masked, Rise } from "./parts";

export interface CardActions {
  follow: ((profileId: string, follow: boolean) => Promise<void>) | null;
  notInterested: ((caseNumber: string, on: boolean) => Promise<void>) | null;
  why: ((caseNumber: string) => Promise<string>) | null;
  sameProblem: () => void;
  outcome: (code: string) => string;
  shareTo?: ((caseNumber: string) => string) | null;
  report?: ((card: Card) => void) | null;
}

function miniColors(colors: ThemeColors, target: Card["target"]) {
  const code = (TINTS as readonly string[]).includes(target.tint ?? "")
    ? (target.tint as TintCode)
    : "ardoise";
  const keys = tintTokens(code);
  return { company: target.kind === "company", light: colors[keys.hi], deep: colors[keys.deep] };
}

export function FeedCard({
  card,
  now,
  actions,
  followed = false,
}: {
  card: Card;
  now: Date;
  actions: CardActions;
  followed?: boolean;
}) {
  const t = useTranslations("home.card");
  const format = useFormatter();
  const theme = useTheme();
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(false);
  const [why, setWhy] = useState<string | null>(null);

  const look = STATE_TONE[card.state];
  const mini = miniColors(theme.colors, card.target);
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
  const openPage = () => router.push(href as Href);

  const share = async () => {
    const url = `${webOrigin()}${href}`;
    try {
      await Share.share({ message: url, url, title: t("aria", { case: card.caseNumber }) });
    } catch {
      await Clipboard.setStringAsync(url).catch(() => undefined);
      toast.show(t("copied"), "success");
    }
  };

  if (gone) {
    return (
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingStart: 14,
          paddingEnd: 4,
          paddingVertical: 4,
          borderRadius: theme.radii.lg,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: theme.colors.line,
        }}
      >
        <Text size={13} tone="muted" style={{ flex: 1 }}>
          {t("goneLine")}
        </Text>
        <Flat
          label={t("undo")}
          strong
          onPress={() => {
            setGone(false);
            void actions.notInterested?.(card.caseNumber, false);
          }}
        />
      </View>
    );
  }

  const menu: {
    key: string;
    icon: IconName;
    label: string;
    sub?: string;
    run: () => void;
  }[] = [
    ...(actions.why
      ? [
          {
            key: "why",
            icon: "info" as const,
            label: t("menu.why"),
            run: async () => {
              setWhy(await actions.why!(card.caseNumber).catch(() => null));
            },
          },
        ]
      : []),
    ...(actions.follow && card.target.profileId
      ? [
          {
            key: "follow",
            icon: (followed ? "check" : "plus") as IconName,
            label: followed ? t("menu.unfollow") : t("menu.follow"),
            run: () =>
              void actions.follow!(card.target.profileId!, !followed).catch(() => undefined),
          },
        ]
      : []),
    ...(actions.notInterested
      ? [
          {
            key: "gone",
            icon: "eyeOff" as const,
            label: t("menu.gone"),
            run: () => {
              setGone(true);
              void actions.notInterested!(card.caseNumber, true);
            },
          },
        ]
      : []),
    ...(actions.report
      ? [
          {
            key: "report",
            icon: "flag" as const,
            label: t("menu.report"),
            run: () => actions.report!(card),
          },
        ]
      : []),
    ...(actions.shareTo
      ? [
          {
            key: "community",
            icon: "users" as const,
            label: t("menu.community"),
            sub: card.mine ? t("menu.communityMine") : t("menu.communityNote"),
            run: () => router.push(actions.shareTo!(card.caseNumber) as Href),
          },
        ]
      : []),
    { key: "share", icon: "share", label: t("share"), run: () => void share() },
  ];

  return (
    <Rise>
      <ScalePressable
        testID="feed-card"
        accessibilityLabel={t("aria", { case: card.caseNumber })}
        onPress={openPage}
        onLongPress={() => {
          tap();
          setMenuOpen(true);
        }}
        style={({ pressed }) => ({
          borderRadius: theme.radii.xl,
          borderWidth: 1,
          borderStyle: card.state === "unverified" ? "dashed" : "solid",
          borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
          borderStartWidth: 3,
          borderStartColor: theme.colors[EDGE_TONE[card.status]],
          backgroundColor: theme.colors.panel,
          overflow: "hidden",
        })}
      >
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.line2,
            backgroundColor: theme.colors.strip,
          }}
        >
          <Text face="mono" size={11.5} weight={600} tone="muted" style={{ letterSpacing: 1.2 }}>
            {t("case", { case: card.caseNumber })}
          </Text>
          <Text face="mono" size={11.5} tone="faint">
            · {agoText}
          </Text>
          <View style={{ flex: 1 }} />
          {card.typeLabel ? <OutlineChip label={card.typeLabel} /> : null}
          {card.amount ? (
            <OutlineChip
              mono
              tone="text"
              label={`${format.number(Number(card.amount), { maximumFractionDigits: 3 })} ${t("currency")}`}
            />
          ) : null}
        </View>

        <View style={{ paddingHorizontal: 14, paddingTop: 12, gap: 10 }}>
          <View
            style={{
              height: 56,
              borderRadius: theme.radii.tile,
              borderWidth: 1,
              borderColor: theme.colors.lineHi,
              backgroundColor: mini.company ? theme.colors.panel2 : mini.light,
              overflow: "hidden",
            }}
          >
            {!mini.company ? (
              <View
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  end: 0,
                  width: "55%",
                  backgroundColor: mini.deep,
                  opacity: 0.85,
                }}
              />
            ) : null}
            {card.target.coverUrl ? (
              <Image
                source={{ uri: card.target.coverUrl }}
                style={{ position: "absolute", top: 0, bottom: 0, start: 0, end: 0 }}
                contentFit="cover"
              />
            ) : null}
          </View>
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
            <View
              style={{
                width: 50,
                height: 50,
                marginTop: -34,
                marginStart: 10,
                borderRadius: theme.radii.tile + 2,
                backgroundColor: mini.company ? theme.colors.panel2 : mini.deep,
                borderWidth: 3,
                borderColor: theme.colors.panel,
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
              }}
            >
              {card.target.logoUrl ? (
                <Image
                  source={{ uri: card.target.logoUrl }}
                  style={{ width: "100%", height: "100%" }}
                  contentFit="cover"
                />
              ) : card.target.kind === "company" ? (
                <Icon name="van" size={18} strokeWidth={2.2} />
              ) : (
                <Text face="display" weight={700} size={15} style={{ color: theme.colors.onPhoto }}>
                  {card.target.initials}
                </Text>
              )}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <View
                style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}
              >
                {card.target.href ? (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => router.push(card.target.href as Href)}
                    hitSlop={8}
                  >
                    <Text weight={700} size={15.5} style={{ textDecorationLine: "underline" }}>
                      {card.target.name}
                    </Text>
                  </Pressable>
                ) : (
                  <Text weight={700} size={15.5}>
                    {card.target.name}
                  </Text>
                )}
                {card.target.verified ? (
                  <View accessibilityLabel={t("verifiedOwner")}>
                    <Icon name="verify" size={15} tone="redText" strokeWidth={2.4} />
                  </View>
                ) : null}
                {card.target.platform ? (
                  <Text size={13} tone="muted">
                    · {card.target.platform}
                  </Text>
                ) : null}
              </View>
              {card.target.link ? (
                <Text face="mono" size={11.5} tone="faint" numberOfLines={1}>
                  {card.target.link}
                </Text>
              ) : null}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
                <View testID="feed-card-state" accessibilityHint={t(`stateTitle.${card.state}`)}>
                  <OutlineChip
                    icon={look.icon}
                    label={t(`state.${card.state}`)}
                    tone={look.text}
                    border={look.border}
                    dashed={look.dashed}
                  />
                </View>
                {card.mine ? (
                  <OutlineChip label={t(`mine.${card.mine}`)} tone="redText" border="redText" />
                ) : null}
              </View>
            </View>
            <Pressable
              testID="feed-card-more"
              accessibilityRole="button"
              accessibilityLabel={t("menu.more")}
              onPress={() => setMenuOpen(true)}
              hitSlop={6}
              style={({ pressed }) => ({
                width: 40,
                height: 40,
                marginEnd: -8,
                borderRadius: theme.radii.md,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: pressed ? theme.colors.panel2 : "transparent",
              })}
            >
              <Icon name="more" size={18} tone="muted" strokeWidth={3} />
            </Pressable>
          </View>

          {card.state !== "verified" ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingStart: 10,
                paddingVertical: 3,
                borderStartWidth: 2,
                borderStartColor: theme.colors.lineHi,
              }}
            >
              <Icon name={look.icon} size={14} tone="muted" strokeWidth={2.2} />
              <Text size={13} tone="muted" style={{ flex: 1 }}>
                {t(`stateNote.${card.state}`)}
              </Text>
            </View>
          ) : null}
          {why ? (
            <Text size={13} tone="muted" lineHeight={19}>
              {t.rich("whyLine", {
                why,
                strong: (c) => (
                  <Text size={13} weight={700}>
                    {c}
                  </Text>
                ),
              })}
            </Text>
          ) : null}

          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor:
                    card.mine === "reporter" ? theme.colors.red : theme.colors.panel2,
                }}
              >
                <Icon
                  name="user"
                  size={13}
                  tone={card.mine === "reporter" ? "onRed" : "muted"}
                  strokeWidth={2.4}
                />
              </View>
              <Text size={13} style={{ flex: 1 }} numberOfLines={1}>
                <Text size={13} weight={700} tone="buyer">
                  {card.mine === "reporter" ? t("you") : t("buyer")}
                </Text>
                <Text size={13} tone="muted">
                  {" · "}
                  {card.mine === "reporter"
                    ? t("youNote")
                    : t("claimantFacts", {
                        entries: card.claimant.entries,
                        proofs: card.claimant.proofs,
                      })}
                </Text>
              </Text>
            </View>
            <Masked segments={card.title} face="display" weight={700} size={18} lineHeight={23} />
            <Masked
              segments={card.story}
              size={14.5}
              lineHeight={22}
              numberOfLines={open ? undefined : 3}
            />
          </View>

          {card.proofs.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {card.proofs.slice(0, 4).map((p) => (
                <Pressable
                  key={p.number}
                  accessibilityRole="link"
                  accessibilityLabel={t("proofAria", { n: p.number, label: p.kindLabel })}
                  onPress={openPage}
                  style={{
                    width: 124,
                    borderRadius: theme.radii.tile,
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    backgroundColor: theme.colors.panel2,
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      height: 74,
                      backgroundColor: theme.colors.input,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {p.src ? (
                      <Image
                        source={{ uri: absoluteUrl(p.src) }}
                        contentFit="cover"
                        style={{ width: "100%", height: "100%" }}
                        accessibilityIgnoresInvertColors
                      />
                    ) : (
                      <View style={{ alignItems: "center", gap: 4, paddingHorizontal: 6 }}>
                        <Icon name="eyeOff" size={18} tone="muted" />
                        <Text size={11} tone="muted" align="center">
                          {t("awaitingMask")}
                        </Text>
                      </View>
                    )}
                    {p.masked ? (
                      <View
                        style={{
                          position: "absolute",
                          end: 6,
                          bottom: 6,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                          height: 20,
                          paddingHorizontal: 6,
                          borderRadius: theme.radii.xs,
                          backgroundColor: theme.colors.screen,
                          opacity: 0.85,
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
                    size={12}
                    weight={700}
                    numberOfLines={1}
                    style={{ paddingHorizontal: 9, paddingVertical: 7 }}
                  >
                    {p.kindLabel}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          {card.reply ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                padding: 10,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: theme.colors.line,
                borderStartWidth: 3,
                borderStartColor: theme.colors.seller,
              }}
            >
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: theme.radii.sm,
                  backgroundColor: theme.colors.panel2,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text face="display" weight={700} size={11}>
                  {card.target.initials}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text size={12.5} numberOfLines={2}>
                  <Text size={12.5} weight={700} tone="seller">
                    {card.target.name}
                  </Text>{" "}
                  <Text size={12.5} tone="muted">
                    {t("replied", { date: date(card.reply.at), proofs: card.reply.proofs })}
                  </Text>
                </Text>
                <Text size={13.5} numberOfLines={open ? undefined : 1}>
                  « <Masked segments={card.reply.text} size={13.5} /> »
                </Text>
              </View>
            </View>
          ) : card.status !== "resolved" && card.status !== "decided" ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                padding: 10,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderStyle: "dashed",
                borderColor: theme.colors.line,
              }}
            >
              <Icon name="clock" size={14} tone="muted" strokeWidth={2.2} />
              <Text size={13.5} tone="muted" style={{ flex: 1 }}>
                <Text size={13.5} weight={700} tone="seller">
                  {card.target.name}
                </Text>{" "}
                {card.status === "unanswered" ? t("noReplyLate") : t("noReply")}
              </Text>
            </View>
          ) : null}

          {card.ending ? (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 8,
                padding: 10,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: theme.colors.line,
                borderStartWidth: 3,
                borderStartColor:
                  card.ending.by === "both_parties" ? theme.colors.green : theme.colors.blue,
              }}
            >
              <Icon
                name={card.ending.by === "both_parties" ? "check" : "scale"}
                size={15}
                tone={card.ending.by === "both_parties" ? "green" : "blue"}
                strokeWidth={2.4}
              />
              <Text size={13.5} weight={700} style={{ flexShrink: 1 }}>
                {t(`ending.${card.ending.by}`, { outcome: actions.outcome(card.ending.outcome) })}
              </Text>
              <Text size={12.5} tone="muted">
                {t(`endingSub.${card.ending.by}`)}
                {card.ending.at ? ` · ${date(card.ending.at)}` : ""}
              </Text>
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={{ flexDirection: "row", gap: 4 }}>
                  {STEPS.map((s, i) => (
                    <View
                      key={s}
                      style={{
                        width: 16,
                        height: 3,
                        borderRadius: theme.radii.bar,
                        backgroundColor: i < step ? theme.colors.text : theme.colors.lineHi,
                      }}
                    />
                  ))}
                </View>
                <Text face="mono" size={12} tone="muted">
                  {t("step", { n: step, name: t(`steps.${STEPS[step - 1]}`) })}
                </Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <Dot tone={EDGE_TONE[card.status]} />
                <Text size={13} weight={700} style={{ flex: 1 }}>
                  {card.status === "awaiting"
                    ? card.deadline
                      ? t("now.awaiting", { date: date(card.deadline) })
                      : t("now.awaitingNoDate")
                    : card.status === "unanswered"
                      ? card.deadline
                        ? t("now.unanswered", { date: date(card.deadline) })
                        : t("now.unansweredNoDate")
                      : t("now.disputed")}
                </Text>
              </View>
            </View>
          )}

          {open ? <ThreadInShort caseNumber={card.caseNumber} /> : null}
        </View>

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            marginTop: 10,
            paddingHorizontal: 6,
            borderTopWidth: 1,
            borderTopColor: theme.colors.line2,
          }}
        >
          <Flat icon="share" label={t("share")} onPress={() => void share()} />
          <Flat label={t("sameProblem")} onPress={actions.sameProblem} />
          <View style={{ flex: 1 }} />
          <Flat
            testID="feed-card-toggle"
            label={open ? t("less") : t("more")}
            iconEnd="chevronDown"
            flip={open}
            onPress={() => {
              tick();
              setOpen((o) => !o);
            }}
          />
          <Flat
            testID="feed-card-open"
            label={t("open")}
            iconEnd="arrowRight"
            strong
            onPress={openPage}
          />
        </View>
      </ScalePressable>

      <Sheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={t("menu.more")}
        testID="feed-card-menu"
      >
        <View style={{ marginHorizontal: -16, marginTop: -6 }}>
          {menu.map((m) => (
            <ListRow
              key={m.key}
              testID={`feed-card-menu-${m.key}`}
              icon={m.icon}
              title={m.label}
              subtitle={m.sub}
              chevron={false}
              onPress={() => {
                setMenuOpen(false);
                m.run();
              }}
            />
          ))}
        </View>
      </Sheet>
    </Rise>
  );
}

function ThreadInShort({ caseNumber }: { caseNumber: string }) {
  const t = useTranslations("home.short");
  const format = useFormatter();
  const theme = useTheme();
  const [thread, setThread] = useState<DisputeThread | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getThread(caseNumber, controller.signal).then(setThread, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [caseNumber]);

  if (failed)
    return (
      <Text size={13} tone="muted">
        {t("error")}
      </Text>
    );
  if (!thread) return <Skeleton height={96} radius={theme.radii.md} />;

  return (
    <View
      testID="thread-in-short"
      style={{
        gap: 10,
        paddingStart: 12,
        borderStartWidth: 2,
        borderStartColor: theme.colors.line2,
      }}
    >
      {thread.entries.map((e) => (
        <View key={e.number} style={{ gap: 2 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <Text size={12.5} weight={700} tone={e.side === "claimant" ? "buyer" : "seller"}>
              {e.side === "claimant" ? t("buyer") : thread.respondent.name}
            </Text>
            <OutlineChip
              label={t(
                `kind.${e.kind === "opening" ? "claim" : e.kind === "correction" ? "addition" : "reply"}`,
              )}
            />
            <Text face="mono" size={11.5} tone="faint">
              {format.dateTime(new Date(e.at), { day: "2-digit", month: "2-digit" })}
            </Text>
            {e.proofs.length ? (
              <Text size={12.5} tone="faint">
                · {t("proofs", { n: e.proofs.length })}
              </Text>
            ) : null}
          </View>
          {e.text.withheld ? (
            <Text size={13.5} tone="muted" style={{ fontStyle: "italic" }}>
              {t("withheld")}
            </Text>
          ) : (
            <Masked segments={toSegments(e.text)} size={13.5} lineHeight={20} numberOfLines={2} />
          )}
        </View>
      ))}
    </View>
  );
}
