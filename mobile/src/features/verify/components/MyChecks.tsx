import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Card, Divider, Icon, OutlineChip, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { forgetCheck, myChecks, type MyCheck, type MyChecks as Checks } from "../api";
import { initialsOf, isChangeKind, isSummaryCode } from "../data";
import { Mark, TextAction } from "./parts";

/**
 * The reader's checks (`GET /me/checks`): loaded on arrival and as soon as the session is back (a
 * link opened in Vérifier shows its report before the session returns: "Suivie" needs them), then
 * each time the screen is back at the start and on pull to refresh; nothing when signed out.
 */
export function useMyChecks(signedIn: boolean) {
  const [checks, setChecks] = useState<Checks | null>(null);
  const reload = useCallback(async () => {
    if (!signedIn) return;
    await myChecks().then(setChecks, () => undefined);
  }, [signedIn]);
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    myChecks().then(
      (c) => live && setChecks(c),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [signedIn]);
  const forget = useCallback(async (id: string) => {
    setChecks((prev) =>
      prev ? { ...prev, recent: prev.recent.filter((c) => c.id !== id) } : prev,
    );
    await forgetCheck(id).catch(() => undefined);
  }, []);
  // signed out: nothing (what was read before stays out of sight)
  return { checks: signedIn ? checks : null, reload, forget };
}

/**
 * "Vos vérifications récentes" (drawing idle): the stores the reader follows (told when they
 * change), then their other checks, each with what changed since. Private, stores only, never a
 * number. A tap checks the store again.
 */
export function MyChecks({
  checks,
  onOpen,
  onForget,
}: {
  checks: Checks | null;
  onOpen: (link: string) => void;
  onForget: (id: string) => void;
}) {
  const t = useTranslations("verify.checks");
  if (!checks || checks.followed.length + checks.recent.length === 0) return null;
  return (
    <Card padded={false} testID="my-checks">
      <View style={{ padding: 14, gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name="clock" size={15} tone="redText" strokeWidth={2.2} />
          <Text
            face="display"
            weight={700}
            size={16}
            style={{ flexShrink: 1 }}
            accessibilityRole="header"
          >
            {t("title")}
          </Text>
          <OutlineChip size="lg" label={t("private")} />
        </View>
        <Text size={12.5} tone="muted">
          {t("note")}
        </Text>
      </View>
      {checks.followed.length > 0 ? (
        <Group k={t("followedK")} rows={checks.followed} followed onOpen={onOpen} onForget={null} />
      ) : null}
      {checks.recent.length > 0 ? (
        <Group
          k={t("recentK")}
          rows={checks.recent}
          followed={false}
          onOpen={onOpen}
          onForget={onForget}
        />
      ) : null}
    </Card>
  );
}

function Group({
  k,
  rows,
  followed,
  onOpen,
  onForget,
}: {
  k: string;
  rows: MyCheck[];
  followed: boolean;
  onOpen: (link: string) => void;
  onForget: ((id: string) => void) | null;
}) {
  const t = useTranslations("verify.checks");
  const tiers = useTranslations("tiers");
  const changes = useTranslations("verify.report.change");
  const summary = useTranslations("verify.checks.summary");
  const format = useFormatter();
  const theme = useTheme();
  return (
    <View>
      <Divider />
      <Text
        caps
        tone="faint"
        weight={600}
        style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 }}
      >
        {k}
      </Text>
      {rows.map((c, i) => {
        const name = c.store.name ?? c.store.handle ?? c.store.url;
        const facts = c.summary
          .map((x) => (isSummaryCode(x.code) ? summary(x.code, { n: x.n }) : String(x.n)))
          .join(" · ");
        const changed = c.changes
          .map((ch) => (isChangeKind(ch.kind) ? changes(ch.kind, { n: ch.n }) : null))
          .filter(Boolean)
          .join(" · ");
        return (
          <View key={c.id ?? `${c.store.url}-${i}`}>
            {i > 0 ? <Divider inset={64} /> : null}
            {/* "Revoir" and "Oublier" sit beside the row, never inside it (a button holds no button) */}
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Pressable
                accessibilityRole="button"
                accessibilityHint={t("again")}
                testID="my-check-row"
                onPress={() => onOpen(c.store.url)}
                style={({ pressed }) => ({
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  minHeight: 64,
                  paddingStart: 14,
                  paddingEnd: 8,
                  paddingVertical: 10,
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <Mark text={initialsOf(name)} size={38} />
                <View style={{ flex: 1, gap: 3 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      alignItems: "center",
                      columnGap: 8,
                      rowGap: 2,
                    }}
                  >
                    <Text weight={700} size={14.5} numberOfLines={1} style={{ flexShrink: 1 }}>
                      {name}
                    </Text>
                    {followed ? <OutlineChip size="lg" label={t("followedTag")} /> : null}
                  </View>
                  {c.store.handle ? (
                    <Text face="mono" size={12} tone="muted" numberOfLines={1}>
                      {c.store.handle}
                    </Text>
                  ) : null}
                  <Text size={12.5} tone="muted">
                    {tiers(`${c.tier}.label`)}
                    {facts ? ` · ${facts}` : ""}
                  </Text>
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      alignItems: "center",
                      columnGap: 10,
                    }}
                  >
                    <Text face="mono" size={11.5} tone="faint">
                      {c.checked_at
                        ? format.dateTime(new Date(c.checked_at), {
                            day: "numeric",
                            month: "short",
                          })
                        : t("never")}
                    </Text>
                    <Text
                      size={12.5}
                      weight={700}
                      tone={changed ? "redText" : "muted"}
                      style={{ flexShrink: 1 }}
                    >
                      {changed || t("nothingNew")}
                    </Text>
                  </View>
                </View>
              </Pressable>
              <View style={{ alignItems: "flex-end", gap: 6, paddingEnd: 14 }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onOpen(c.store.url)}
                  hitSlop={{ top: 12, bottom: 6, left: 8, right: 8 }}
                  style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, paddingVertical: 4 })}
                >
                  <Text size={13} weight={700}>
                    {t("again")} ›
                  </Text>
                </Pressable>
                {onForget && c.id ? (
                  <TextAction label={t("forget")} tone="muted" onPress={() => onForget(c.id!)} />
                ) : null}
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}
