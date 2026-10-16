import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import {
  Button,
  Card,
  Icon,
  Input,
  Kicker,
  Label,
  OutlineChip,
  Pill,
  Sheet,
  Text,
  tick,
} from "@/components/ui";
import { isApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { postHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  followCommunity,
  getForYou,
  getMyCommunities,
  getMyProposals,
  getSubjects,
  getSuggestedCommunities,
  proposeCommunity,
  type Community,
  type ForYou,
  type MyCommunity,
  type Proposal,
  type Subject,
} from "../api";
import { forYouRows, pulseOf, subjectLevel } from "../data";

/**
 * The website's right column of the Communautés view (`CommunitySide` + `CommunityExtras`), in the
 * phone's one column: "POUR VOUS ICI" as rows, "VOS COMMUNAUTÉS" then "À découvrir" in one row of
 * cards that scrolls sideways, "SUJETS DE LA SEMAINE" as chips (in the feed's "Filtrer" sheet), "Il
 * manque une communauté ?" with its form in a sheet. Each part loads again with `refreshKey` (pull
 * to refresh).
 */

/** "POUR VOUS ICI": what moved for the reader, a number, what it is, one tap to see it (COM-5). */
export function ForYouCard({
  refreshKey,
  onPick,
}: {
  refreshKey: number;
  onPick: (slug: string) => void;
}) {
  const t = useTranslations("home.side.forYou");
  const theme = useTheme();
  const { isSignedIn } = useAuth();
  const [loaded, setData] = useState<ForYou | null>(null);
  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    getForYou(controller.signal).then(setData, () => undefined);
    return () => controller.abort();
  }, [isSignedIn, refreshKey]);
  const data = isSignedIn ? loaded : null;
  if (!data) return null;
  const rows = forYouRows(data);
  if (rows.length === 0) return null;
  return (
    <View style={{ gap: 6 }} testID="for-you">
      <Label>{t("title")}</Label>
      <Card padded={false}>
        {rows.map((r, i) => (
          <Pressable
            key={r.key}
            accessibilityRole="button"
            onPress={() => {
              if ("post" in r && r.post) router.push(postHref(r.post.id) as Href);
              else if ("slug" in r && r.slug) onPick(r.slug);
            }}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              minHeight: 56,
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderTopWidth: i > 0 ? 1 : 0,
              borderTopColor: theme.colors.line2,
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                borderWidth: 1,
                borderColor: r.fresh ? theme.colors.redLine : theme.colors.line2,
                backgroundColor: theme.colors.input,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text face="mono" weight={600} size={16} tone={r.fresh ? "redText" : "text"}>
                {r.n}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text weight={700} size={13.5} lineHeight={18}>
                {t(`${r.key}.title`, { n: r.n })}
              </Text>
              <Text size={12} tone="muted" numberOfLines={1}>
                {"post" in r && r.post ? `« ${r.post.title} »` : t(`${r.key}.sub`)}
              </Text>
            </View>
            <Icon name="chevronRight" size={14} tone="faint" strokeWidth={2.4} />
          </Pressable>
        ))}
      </Card>
    </View>
  );
}

/**
 * "VOS COMMUNAUTÉS" then "À découvrir", in one row of cards that scrolls sideways: hers first (each
 * as a pulse: the week's posts as bars, what is new since the last visit), then communities to
 * join in one tap (the website's dashed cards, "Rejoindre"). With none of hers, the row is "À
 * découvrir" alone.
 */
export function CommunitiesRow({
  refreshKey,
  active,
  onPick,
  onJoined,
}: {
  refreshKey: number;
  active: string | null;
  onPick: (slug: string) => void;
  onJoined: (slug: string) => void;
}) {
  const tp = useTranslations("home.side.pulse");
  const tc = useTranslations("home.side.communities");
  const { isSignedIn } = useAuth();
  const [loaded, setMine] = useState<MyCommunity[]>([]);
  const [discover, setDiscover] = useState<Community[]>([]);
  const [joined, setJoined] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    getMyCommunities(controller.signal).then(setMine, () => undefined);
    return () => controller.abort();
  }, [isSignedIn, refreshKey]);
  useEffect(() => {
    const controller = new AbortController();
    getSuggestedCommunities(controller.signal).then(setDiscover, () => undefined);
    return () => controller.abort();
  }, [refreshKey, isSignedIn]);
  const mine = isSignedIn ? loaded : [];
  const toJoin = discover.slice(0, 4);
  if (mine.length === 0 && toJoin.length === 0) return null;

  const join = async (slug: string) => {
    setJoined((prev) => new Set(prev).add(slug));
    try {
      await followCommunity(slug, true);
      onJoined(slug);
    } catch {
      setJoined((prev) => {
        const copy = new Set(prev);
        copy.delete(slug);
        return copy;
      });
    }
  };

  return (
    <View style={{ gap: 6 }} testID="communities-row">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Label accessibilityRole="header" style={{ flex: 1 }}>
          {mine.length ? tp("title") : tc("discover")}
        </Label>
        {mine.length ? (
          <Text face="mono" size={10.5} tone="faint">
            {tp("legend")}
          </Text>
        ) : null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {mine.map((c) => (
          <PulseCard key={c.slug} c={c} on={active === c.slug} onPick={onPick} />
        ))}
        {toJoin.map((c) => (
          <JoinCard
            key={c.slug}
            c={c}
            kicker={mine.length > 0}
            done={joined.has(c.slug)}
            signedIn={isSignedIn}
            onPick={onPick}
            onJoin={(slug) => void join(slug)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const CARD_WIDTH = 200;

/** One of her communities: its pulse (the week's posts as bars) and what is new since her visit. */
function PulseCard({
  c,
  on,
  onPick,
}: {
  c: MyCommunity;
  on: boolean;
  onPick: (slug: string) => void;
}) {
  const t = useTranslations("home.side.pulse");
  const theme = useTheme();
  const { bars, week } = pulseOf(c.pulse);
  return (
    <Pressable
      testID="pulse-card"
      accessibilityRole="button"
      aria-selected={on}
      onPress={() => {
        tick();
        onPick(c.slug);
      }}
      style={({ pressed }) => ({
        width: CARD_WIDTH,
        padding: 10,
        gap: 6,
        borderRadius: theme.radii.tile,
        borderWidth: 1,
        borderColor: on ? theme.colors.text : theme.colors.line,
        backgroundColor: pressed ? theme.colors.panel2 : theme.colors.panel,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text weight={700} size={13.5} numberOfLines={1} style={{ flexShrink: 1 }}>
          #{c.name}
        </Text>
        {c.new_since_visit > 0 ? (
          <View
            style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.red }}
          />
        ) : null}
      </View>
      <Text size={11.5} tone="muted" numberOfLines={1}>
        {t("facts", { unanswered: c.unanswered, week })}
      </Text>
      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        <View style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", gap: 2, height: 24 }}>
          {bars.map((h, i) => (
            <View
              key={c.pulse[i]?.date ?? i}
              style={{
                width: 4,
                height: h,
                borderRadius: 1.5,
                backgroundColor: i === bars.length - 1 ? theme.colors.red : theme.colors.lineHi,
              }}
            />
          ))}
        </View>
        <Text face="mono" weight={600} size={13.5} accessibilityLabel={t("newTitle")}>
          {c.new_since_visit}
        </Text>
      </View>
    </Pressable>
  );
}

/** A community to join (website `CommunitySide`, a dashed card): its name opens it, "Rejoindre". */
function JoinCard({
  c,
  kicker,
  done,
  signedIn,
  onPick,
  onJoin,
}: {
  c: Community;
  /** "À DÉCOUVRIR" on the card (after her own communities, the row's label is hers). */
  kicker: boolean;
  done: boolean;
  signedIn: boolean;
  onPick: (slug: string) => void;
  onJoin: (slug: string) => void;
}) {
  const t = useTranslations("home.side.communities");
  const theme = useTheme();
  return (
    <View
      testID="discover-card"
      style={{
        width: CARD_WIDTH,
        padding: 10,
        gap: 6,
        borderRadius: theme.radii.tile,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.lineHi,
      }}
    >
      <Pressable
        accessibilityRole="button"
        onPress={() => onPick(c.slug)}
        style={{ gap: 2, minHeight: 40, justifyContent: "center" }}
      >
        {kicker ? <Kicker>{t("discover")}</Kicker> : null}
        <Text weight={700} size={13.5} numberOfLines={1}>
          #{c.name}
        </Text>
      </Pressable>
      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text size={11.5} tone="muted" numberOfLines={1} style={{ flex: 1 }}>
          {t("members", { n: c.member_count })}
        </Text>
        {signedIn ? (
          <Button
            size="sm"
            variant={done ? "subtle" : "outline"}
            label={done ? t("joined") : t("join")}
            disabled={done}
            onPress={() => onJoin(c.slug)}
          />
        ) : null}
      </View>
    </View>
  );
}

/** "SUJETS DE LA SEMAINE" of the feed (or of the open community), read again on pull to refresh. */
export function useSubjects(community: string | null, refreshKey: number): Subject[] {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    getSubjects(community, controller.signal).then(setSubjects, () => undefined);
    return () => controller.abort();
  }, [community, refreshKey]);
  return subjects;
}

/** "SUJETS DE LA SEMAINE": what people talk about (never a store, never a person); a tap filters. */
export function SubjectsChips({
  subjects,
  picked,
  onPick,
}: {
  subjects: Subject[];
  picked: string | null;
  onPick: (key: string | null) => void;
}) {
  const t = useTranslations("home.side.subjects");
  if (subjects.length === 0) return null;
  const top = Math.max(1, ...subjects.map((s) => s.posts));
  return (
    <View style={{ gap: 8 }} testID="subjects">
      <Label accessibilityRole="header">{t("title")}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        {subjects.map((s) => {
          const level = subjectLevel(s.posts, top);
          return (
            <Pill
              key={s.key}
              testID="subject-chip"
              label={s.label}
              count={s.posts}
              on={picked === s.key}
              size={level === 0 ? "lg" : level === 1 ? "md" : "sm"}
              textSize={level === 0 ? 14 : undefined}
              onPress={() => onPick(picked === s.key ? null : s.key)}
            />
          );
        })}
      </View>
      <Text size={11.5} tone="faint">
        {t("note")}
      </Text>
    </View>
  );
}

/**
 * "Il manque une communauté ?": a member proposes, an admin decides with a reason (COM-1); under
 * it, "Mes propositions" (read again after a new one, and on pull to refresh).
 */
export function ProposeCard({
  refreshKey = 0,
  onOpen,
}: {
  refreshKey?: number;
  /** "Ouvrir #…": the created community, in the feed. */
  onOpen?: (slug: string) => void;
}) {
  const t = useTranslations("home.side.propose");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  const { isSignedIn } = useAuth();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [reason, setReason] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  if (!isSignedIn) return null;

  const submit = async () => {
    setState("busy");
    setError(null);
    try {
      await proposeCommunity({
        name: name.trim(),
        description: description.trim(),
        reason: reason.trim(),
      });
      setState("sent");
      setOpen(false);
      setRound((n) => n + 1);
    } catch (e) {
      const code = isApiError(e) ? e.code : "";
      setError(errors.has(code as never) ? errors(code as never) : t("error"));
      setState("idle");
    }
  };

  return (
    <View
      testID="propose"
      style={{
        padding: 14,
        gap: 10,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.lineHi,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 11,
            borderWidth: 1,
            borderColor: theme.colors.redLine,
            backgroundColor: theme.colors.input,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="plus" size={18} tone="redText" strokeWidth={2.6} />
        </View>
        <View style={{ flex: 1 }}>
          <Text face="display" weight={700} size={14.5}>
            {t("title")}
          </Text>
          <Text size={12} tone="muted">
            {t("text")}
          </Text>
        </View>
      </View>
      {state === "sent" ? (
        <Text size={13} tone="green" accessibilityLiveRegion="polite">
          {t("sent")}
        </Text>
      ) : (
        <Button variant="outline" block label={t("open")} onPress={() => setOpen(true)} />
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={t("title")}
        testID="propose-form"
        footer={
          <Button
            block
            size="lg"
            label={t("send")}
            loading={state === "busy"}
            disabled={name.trim().length < 3}
            onPress={() => void submit()}
          />
        }
      >
        <Text tone="muted" size={13.5}>
          {t("text")}
        </Text>
        <Input
          value={name}
          onChangeText={setName}
          maxLength={80}
          placeholder={t("name")}
          accessibilityLabel={t("name")}
        />
        <Input
          value={description}
          onChangeText={setDescription}
          multiline
          placeholder={t("description")}
          accessibilityLabel={t("description")}
        />
        <Input
          value={reason}
          onChangeText={setReason}
          multiline
          placeholder={t("reason")}
          accessibilityLabel={t("reason")}
        />
        {error ? (
          <Text size={12.5} tone="redText" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
      </Sheet>
      <MyProposals key={`${round}:${refreshKey}`} onOpen={onOpen} />
    </View>
  );
}

const PROPOSAL_LOOK = {
  pending: { tone: "muted", border: "line" },
  accepted: { tone: "green", border: "okLine" },
  refused: { tone: "text", border: "lineHi" },
} as const;

/**
 * "Mes propositions": what she proposed, where it stands, and once decided the admin's written
 * reason and the community that was created (decisions "Communities proposed by members").
 */
function MyProposals({ onOpen }: { onOpen?: (slug: string) => void }) {
  const t = useTranslations("home.side.propose.mine");
  const theme = useTheme();
  const format = useFormatter();
  const [items, setItems] = useState<Proposal[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    getMyProposals(controller.signal).then(setItems, () => undefined);
    return () => controller.abort();
  }, []);
  if (items.length === 0) return null;
  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short" });
  return (
    <View testID="my-proposals" style={{ gap: 8 }}>
      <Text size={11.5} tone="faint">
        {t("title")}
      </Text>
      {items.map((p) => {
        const created = p.community;
        return (
          <View
            key={p.id}
            style={{
              gap: 3,
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderRadius: theme.radii.tile,
              borderWidth: 1,
              borderColor: theme.colors.line2,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text weight={700} size={13} numberOfLines={1} style={{ flex: 1 }}>
                #{p.name}
              </Text>
              <OutlineChip
                size="sm"
                label={t(`status.${p.status}`)}
                tone={PROPOSAL_LOOK[p.status].tone}
                border={PROPOSAL_LOOK[p.status].border}
              />
            </View>
            <Text face="mono" size={11} tone="faint">
              {p.decided_at
                ? t("decidedOn", { sent: date(p.created_at), decided: date(p.decided_at) })
                : t("sentOn", { date: date(p.created_at) })}
            </Text>
            {p.decision_reason ? (
              <Text size={12} tone="textSoft" lineHeight={17}>
                <Text size={12} tone="muted">
                  {t("reason")}
                </Text>{" "}
                {p.decision_reason}
              </Text>
            ) : null}
            {created ? (
              <Pressable
                accessibilityRole="link"
                onPress={() =>
                  onOpen
                    ? onOpen(created.slug)
                    : router.push(
                        `${ROUTES.communities}?community=${encodeURIComponent(created.slug)}` as Href,
                      )
                }
                hitSlop={{ top: 12, bottom: 12 }}
                style={{ alignSelf: "flex-start", minHeight: 24, justifyContent: "center" }}
              >
                <Text size={12} weight={700}>
                  {t("open", { name: created.name })} ›
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
