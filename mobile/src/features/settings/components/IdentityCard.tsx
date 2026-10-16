/**
 * "Carte du compte" (website: SettingsScreen's IdentityCard; drawing settings-desktop): the account
 * in one glance, the four facts that protect it (each opens the section where it is set; neutral,
 * a missing one dashed with a red ✕), the lock that closes one quarter per fact ("3 sur 4": her own
 * account's facts, never a score), and the passport strip at the foot (one line, clipped).
 */
import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { Card, Chip, Icon, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { CHECKS, missingChecks, mrzLine, protectionOf, ringArc, str } from "../logic";
import { protectionCount } from "../web/rules";
import type { Settings } from "../web/api";

export function IdentityCard({ s, isStore }: { s: Settings | null; isStore: boolean }) {
  const t = useTranslations("settings.card");
  const format = useFormatter();
  const theme = useTheme();
  const p = protectionOf(s);
  const count = protectionCount(p);
  const a = (s ?? {}) as Record<string, unknown>;
  const nick = str(a.nickname);
  const created = str(a.created_at);
  const missing = missingChecks(p);
  const code = mrzLine({
    isStore,
    nickname: nick,
    phone: str(a.phone),
    createdAt: created,
    emailOk: p?.email === true,
  });
  // the lock closes step by step: one quarter of the ring per fact (her own facts, never a
  // status colour: neutral, as the facts above)
  const quarter = (i: number) => (count > i ? theme.colors.textSoft : theme.colors.lineHi);

  return (
    <Card padded={false} testID="identity-card">
      <View style={{ padding: 14, gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <View
            style={{
              width: 62,
              height: 62,
              borderRadius: 31,
              backgroundColor: theme.colors.red,
              borderWidth: 3,
              borderColor: theme.colors.panel2,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text face="display" weight={700} size={24} tone="onRed">
              {nick.slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text caps size={10.5} weight={600} tone="faint">
              {t("k")}
            </Text>
            <Text face="display" weight={700} size={22} numberOfLines={1}>
              {nick ? `@${nick}` : " "}
            </Text>
            <Chip label={t(isStore ? "store" : "buyer")} variant="strong" size="sm" />
          </View>
        </View>
        {created ? (
          <Text size={13} tone="muted">
            {t("since", {
              date: format.dateTime(new Date(created), { month: "long", year: "numeric" }),
            })}
          </Text>
        ) : null}

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {CHECKS.map((c) => {
            const ok = p?.[c.key] === true;
            return (
              <Pressable
                key={c.key}
                accessibilityRole="link"
                accessibilityLabel={t(`checks.${c.key}.${ok ? "on" : "off"}`)}
                onPress={() => router.push(`/settings/${c.go}` as Href)}
                hitSlop={4}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  minHeight: 32,
                  paddingHorizontal: 9,
                  borderRadius: theme.radii.xs,
                  borderWidth: 1,
                  // a fact still missing: a dashed edge and a red ✕ (what to do next)
                  borderStyle: ok ? "solid" : "dashed",
                  borderColor: pressed || !ok ? theme.colors.lineHi : theme.colors.line,
                  backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                })}
              >
                <Icon
                  name={ok ? "check" : "close"}
                  size={11}
                  strokeWidth={3}
                  tone={ok ? "muted" : "redText"}
                />
                <Text size={12} weight={700} tone={ok ? "textSoft" : "text"}>
                  {t(`checks.${c.key}.on`)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Svg width={64} height={64} viewBox="0 0 84 84">
            {[-84, 6, 96, 186].map((r, i) => (
              // the website's dash of 44 on a ring of 34: about 74 degrees per quarter
              <Path
                key={r}
                d={ringArc(r, 74)}
                fill="none"
                stroke={quarter(i)}
                strokeWidth={6}
                strokeLinecap="round"
              />
            ))}
            <Rect
              x={31}
              y={40}
              width={22}
              height={17}
              rx={4}
              fill={theme.colors.panel2}
              stroke={theme.colors.text}
              strokeWidth={2.6}
            />
            <Path
              d={count === 4 ? "M35 40v-5a7 7 0 0 1 14 0v5" : "M35 40v-6a7 7 0 0 1 13.2-3.3"}
              fill="none"
              stroke={theme.colors.text}
              strokeWidth={2.6}
              strokeLinecap="round"
            />
            <Path
              d="M42 46.5v4"
              stroke={theme.colors.text}
              strokeWidth={2.6}
              strokeLinecap="round"
            />
          </Svg>
          <View style={{ flex: 1, gap: 2 }}>
            <Text face="display" weight={700} size={22}>
              {t("score", { n: count })}
            </Text>
            <Text size={12.5} tone="muted">
              {missing.length
                ? t("missing", { what: t(`checks.${missing[0]}.short`) })
                : t("allDone")}
            </Text>
          </View>
        </View>
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          borderTopWidth: 1,
          borderStyle: "dashed",
          borderTopColor: theme.colors.lineHi,
          backgroundColor: theme.colors.input,
          paddingHorizontal: 14,
          paddingVertical: 8,
        }}
      >
        <Text
          face="mono"
          size={10}
          tone="faint"
          numberOfLines={1}
          ellipsizeMode="clip"
          style={{ letterSpacing: 1.1 }}
        >
          {code}
        </Text>
      </View>
    </Card>
  );
}
