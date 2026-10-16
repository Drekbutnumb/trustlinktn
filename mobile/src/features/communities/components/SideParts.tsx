import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { Button, Card, Icon, Input, Label, Pill, Sheet, Text, tick } from "@/components/ui";
import { isApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTranslations } from "@/lib/i18n";
import { postHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  followCommunity,
  getForYou,
  getMyCommunities,
  getSubjects,
  getSuggestedCommunities,
  proposeCommunity,
  type Community,
  type ForYou,
  type MyCommunity,
  type Subject,
} from "../api";
import { forYouRows, pulseOf, subjectLevel } from "../data";

/**
 * The website's right column of the Communautés view (`CommunitySide` + `CommunityExtras`), in the
 * phone's one column: "POUR VOUS ICI" as rows, "VOS COMMUNAUTÉS" and "À découvrir" as rows of cards
 * that scroll sideways, "SUJETS DE LA SEMAINE" as chips, "Il manque une communauté ?" with its form
 * in a sheet. Each part loads again with `refreshKey` (pull to refresh).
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

/** "VOS COMMUNAUTÉS": each as a pulse (the week's posts as bars) and what is new since the last visit. */
export function PulseRow({
  refreshKey,
  active,
  onPick,
}: {
  refreshKey: number;
  active: string | null;
  onPick: (slug: string) => void;
}) {
  const t = useTranslations("home.side.pulse");
  const theme = useTheme();
  const { isSignedIn } = useAuth();
  const [loaded, setMine] = useState<MyCommunity[]>([]);
  useEffect(() => {
    if (!isSignedIn) return;
    const controller = new AbortController();
    getMyCommunities(controller.signal).then(setMine, () => undefined);
    return () => controller.abort();
  }, [isSignedIn, refreshKey]);
  const mine = isSignedIn ? loaded : [];
  if (mine.length === 0) return null;
  return (
    <View style={{ gap: 6 }} testID="pulse">
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Label style={{ flex: 1 }}>{t("title")}</Label>
        <Text face="mono" size={10.5} tone="faint">
          {t("legend")}
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {mine.map((c) => {
          const { bars, week } = pulseOf(c.pulse);
          const on = active === c.slug;
          return (
            <Pressable
              key={c.slug}
              accessibilityRole="button"
              aria-selected={on}
              onPress={() => {
                tick();
                onPick(c.slug);
              }}
              style={({ pressed }) => ({
                width: 200,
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
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: theme.colors.red,
                    }}
                  />
                ) : null}
              </View>
              <Text size={11.5} tone="muted" numberOfLines={1}>
                {t("facts", { unanswered: c.unanswered, week })}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
                <View
                  style={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "flex-end",
                    gap: 2,
                    height: 24,
                  }}
                >
                  {bars.map((h, i) => (
                    <View
                      key={c.pulse[i]?.date ?? i}
                      style={{
                        width: 4,
                        height: h,
                        borderRadius: 1.5,
                        backgroundColor:
                          i === bars.length - 1 ? theme.colors.red : theme.colors.lineHi,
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
        })}
      </ScrollView>
    </View>
  );
}

/** "À découvrir": communities to join in one tap (website `CommunitySide`, dashed cards). */
export function DiscoverRow({
  refreshKey,
  onPick,
  onJoined,
}: {
  refreshKey: number;
  onPick: (slug: string) => void;
  onJoined: (slug: string) => void;
}) {
  const t = useTranslations("home.side.communities");
  const theme = useTheme();
  const { isSignedIn } = useAuth();
  const [discover, setDiscover] = useState<Community[]>([]);
  const [joined, setJoined] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const controller = new AbortController();
    getSuggestedCommunities(controller.signal).then(setDiscover, () => undefined);
    return () => controller.abort();
  }, [refreshKey, isSignedIn]);
  if (discover.length === 0) return null;
  return (
    <View style={{ gap: 6 }} testID="discover">
      <Text size={11.5} tone="faint">
        {t("discover")}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {discover.slice(0, 4).map((c) => {
          const done = joined.has(c.slug);
          return (
            <View
              key={c.slug}
              style={{
                width: 220,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingStart: 12,
                paddingEnd: 8,
                paddingVertical: 8,
                borderRadius: theme.radii.tile,
                borderWidth: 1,
                borderStyle: "dashed",
                borderColor: theme.colors.lineHi,
              }}
            >
              <Pressable
                accessibilityRole="button"
                onPress={() => onPick(c.slug)}
                style={{ flex: 1, minHeight: 40, justifyContent: "center" }}
              >
                <Text weight={700} size={13} numberOfLines={1}>
                  #{c.name}
                </Text>
                <Text size={11.5} tone="muted" numberOfLines={1}>
                  {t("members", { n: c.member_count })}
                </Text>
              </Pressable>
              {isSignedIn ? (
                <Button
                  size="sm"
                  variant={done ? "subtle" : "outline"}
                  label={done ? t("joined") : t("join")}
                  disabled={done}
                  onPress={async () => {
                    setJoined((prev) => new Set(prev).add(c.slug));
                    try {
                      await followCommunity(c.slug, true);
                      onJoined(c.slug);
                    } catch {
                      setJoined((prev) => {
                        const copy = new Set(prev);
                        copy.delete(c.slug);
                        return copy;
                      });
                    }
                  }}
                />
              ) : null}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** "SUJETS DE LA SEMAINE": what people talk about (never a store, never a person); a tap filters. */
export function SubjectsRow({
  community,
  picked,
  refreshKey,
  onPick,
}: {
  community: string | null;
  picked: string | null;
  refreshKey: number;
  onPick: (key: string | null) => void;
}) {
  const t = useTranslations("home.side.subjects");
  const [subjects, setSubjects] = useState<Subject[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    getSubjects(community, controller.signal).then(setSubjects, () => undefined);
    return () => controller.abort();
  }, [community, refreshKey]);
  if (subjects.length === 0) return null;
  const top = Math.max(1, ...subjects.map((s) => s.posts));
  return (
    <View style={{ gap: 6 }} testID="subjects">
      <Label>{t("title")}</Label>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6, alignItems: "center" }}
      >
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
      </ScrollView>
      <Text size={11.5} tone="faint">
        {t("note")}
      </Text>
    </View>
  );
}

/** "Il manque une communauté ?": a member proposes, an admin decides with a reason (COM-1). */
export function ProposeCard() {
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
    </View>
  );
}
