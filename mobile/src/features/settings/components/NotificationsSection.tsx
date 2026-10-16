/**
 * Notifications (website: NotificationsSection; drawing: a mixing desk, one strip per channel;
 * quiet hours on a 24-hour dial). The channels: the bell, WhatsApp, e-mail and the phone app's
 * notifications (`push`). A dispute always shows in the app: that switch is locked on. During
 * quiet hours WhatsApp, e-mail and the phone's notifications wait until the morning; the bell does
 * not. A store also gets "Un résumé chaque matin". Each tap saves at once ("enregistré"), and
 * "Annuler" puts it back for five seconds.
 */
import { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { Card, Divider, Icon, Kicker, Text, tick } from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import {
  channelBack,
  channelBody,
  channelOn,
  stepHour,
  tokenOfVar,
  type Channel,
  type NotifGroup,
} from "../logic";
import { getNotifications, saveNotifications, type NotificationSettings } from "../web/api";
import { CHANNELS, NOTIFICATION_GROUPS, QUIET_PRESETS } from "../web/data";
import { dialPoint, quietLength } from "../web/rules";
import { Block, Fact, Loading, Toggle, useLoad } from "./parts";
import { DailySummaryRow } from "./StoreSections";
import { useUndo } from "./undo";

/** One channel's column: four fit next to the group's name on a 375 px phone (44 px touch). */
const COL = 46;

type Body = Parameters<typeof saveNotifications>[0];

export function NotificationsSection({ isStore }: { isStore: boolean }) {
  const t = useTranslations("settings.notifications");
  const tn = useTranslations("settings.notifications2");
  const theme = useTheme();
  const offerUndo = useUndo();
  const { data, setData } = useLoad(getNotifications);
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // the guide "Premiers pas" lights the groups up
  const anchor = useGuideAnchor("notifications");
  if (!data) return <Loading rows={6} />;
  const d = data as {
    audience?: string;
    channels?: { code: string; available: boolean }[];
    groups?: NotifGroup[];
    quiet_hours?: { start: number; end: number } | null;
  };
  const groups = d.groups ?? [];
  const available = (c: Channel) => d.channels?.find((x) => x.code === c)?.available !== false;
  const quiet = d.quiet_hours ?? null;
  const store = d.audience === "store";
  // `undo`: the body that puts back what was there (offered for five seconds)
  const save = async (body: Body, undo?: Body) => {
    try {
      setData((await saveNotifications(body)) as NotificationSettings);
      setSaved(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaved(false), 1500);
      if (undo) {
        offerUndo(async () => setData((await saveNotifications(undo)) as NotificationSettings));
      }
    } catch {
      // the switch goes back with the next read
    }
  };
  const saveQuiet = (next: { start: number; end: number } | null) =>
    void save({ quiet_hours: next }, { quiet_hours: quiet });
  const known = (code: string) =>
    (NOTIFICATION_GROUPS[store ? "store" : "buyer"] as readonly string[]).includes(code);
  const groupName = (code: string) =>
    known(code) ? t(`groups.${store ? "store" : "buyer"}.${code}.k`) : code;

  return (
    <View style={{ gap: 14 }} testID="notifications-section">
      <View {...anchor}>
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 24 }}>
            <View style={{ flex: 1 }}>
              <Kicker tone="muted">{t("k")}</Kicker>
            </View>
            {saved ? <Fact tone="green" label={t("saved")} stamp /> : null}
          </View>

          {/* the strips' heads: each channel, and its "tout" switch */}
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 4, marginTop: 12 }}>
            <View style={{ flex: 1 }} />
            {CHANNELS.map((c) => {
              const on = channelOn(groups, c.key);
              return (
                <View
                  key={c.key}
                  style={{
                    width: COL,
                    alignItems: "center",
                    gap: 4,
                    paddingTop: 8,
                    paddingBottom: 6,
                    backgroundColor: theme.colors.panel2,
                    borderTopLeftRadius: theme.radii.lg,
                    borderTopRightRadius: theme.radii.lg,
                  }}
                >
                  <Icon name={c.icon} size={14} tone={tokenOfVar(c.color)} />
                  <Text
                    face="mono"
                    size={8}
                    tone="muted"
                    style={{ textTransform: "uppercase", letterSpacing: 0 }}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {t(`channels.${c.key}`)}
                  </Text>
                  {available(c.key) ? (
                    <Pressable
                      accessibilityRole="switch"
                      aria-checked={on}
                      accessibilityLabel={t("allOf", { channel: t(`channels.${c.key}`) })}
                      hitSlop={10}
                      testID={`notif-all-${c.key}`}
                      onPress={() => {
                        const body = channelBody(groups, c.key);
                        if (Object.keys(body).length) {
                          tick();
                          void save({ groups: body }, { groups: channelBack(groups, c.key) });
                        }
                      }}
                      style={{
                        width: 30,
                        height: 18,
                        borderRadius: 9,
                        borderWidth: 1,
                        padding: 1,
                        borderColor: on ? theme.colors.text : theme.colors.lineHi,
                        backgroundColor: on ? theme.colors.text : "transparent",
                        alignItems: on ? "flex-end" : "flex-start",
                      }}
                    >
                      <View
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: 7,
                          backgroundColor: on ? theme.colors.bg : theme.colors.lineHi,
                        }}
                      />
                    </Pressable>
                  ) : (
                    <View style={{ height: 18 }} />
                  )}
                </View>
              );
            })}
          </View>

          {groups.map((g) => (
            <View key={g.code}>
              <Divider />
              <View style={{ flexDirection: "row", alignItems: "stretch", gap: 4 }}>
                <View style={{ flex: 1, paddingVertical: 9, paddingEnd: 4, gap: 1 }}>
                  <Text weight={700} size={13.5}>
                    {groupName(g.code)}
                  </Text>
                  {known(g.code) ? (
                    <Text size={12} tone="muted">
                      {t(`groups.${store ? "store" : "buyer"}.${g.code}.sub`)}
                    </Text>
                  ) : null}
                </View>
                {CHANNELS.map((c) => {
                  const on = !!g[c.key];
                  const locked = !!g.locked?.includes(c.key);
                  const off = !available(c.key);
                  return (
                    <View
                      key={c.key}
                      style={{
                        width: COL,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: theme.colors.panel2,
                      }}
                    >
                      <Pressable
                        accessibilityRole="checkbox"
                        aria-checked={on}
                        aria-disabled={locked || off}
                        accessibilityLabel={`${groupName(g.code)}, ${t(`channels.${c.key}`)}`}
                        accessibilityHint={locked ? t("locked") : undefined}
                        disabled={off}
                        testID={`notif-${g.code}-${c.key}`}
                        onPress={() => {
                          if (locked || off) return;
                          tick();
                          void save(
                            { groups: { [g.code]: { [c.key]: !on } } },
                            { groups: { [g.code]: { [c.key]: on } } },
                          );
                        }}
                        style={{
                          width: 44,
                          height: 44,
                          alignItems: "center",
                          justifyContent: "center",
                          opacity: locked || off ? 0.55 : 1,
                        }}
                      >
                        <View
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: theme.radii.sm,
                            borderWidth: 1,
                            borderColor: on ? theme.colors.text : theme.colors.lineHi,
                            backgroundColor: on ? theme.colors.text : "transparent",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          {on ? (
                            <Icon
                              name={locked ? "padlock" : "check"}
                              size={12}
                              strokeWidth={3}
                              tone="bg"
                            />
                          ) : null}
                        </View>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </View>
          ))}
          {groups.some((g) => g.locked?.length) ? (
            <Text size={12} tone="muted" style={{ marginTop: 8 }}>
              {t("locked")}
            </Text>
          ) : null}
          {!available("email") ? (
            <Text size={12} tone="muted" style={{ marginTop: 6 }}>
              {t("emailNeeded")}
            </Text>
          ) : null}
          {d.channels && !available("push") ? (
            <Text size={12} tone="muted" style={{ marginTop: 6 }} testID="push-needed">
              {tn("pushNeeded")}
            </Text>
          ) : null}
        </Card>
      </View>

      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Kicker tone="muted">{t("quiet.k")}</Kicker>
          </View>
          <Toggle
            on={!!quiet}
            label={t("quiet.k")}
            testID="quiet-switch"
            onFlip={() => saveQuiet(quiet ? null : { start: 22, end: 7 })}
          />
        </View>
        {quiet ? (
          <View style={{ gap: 12, marginTop: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <Dial start={quiet.start} end={quiet.end} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text face="display" weight={700} size={24}>
                  {quiet.start} h → {quiet.end} h
                </Text>
                <Text size={13} tone="muted">
                  {t("quiet.text", { n: quietLength(quiet.start, quiet.end) })}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(["start", "end"] as const).map((k) => (
                <View
                  key={k}
                  style={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    borderRadius: theme.radii.md,
                    paddingStart: 10,
                  }}
                >
                  <Text
                    face="mono"
                    size={10}
                    tone="muted"
                    style={{ flex: 1, textTransform: "uppercase", letterSpacing: 0.8 }}
                  >
                    {t(`quiet.${k}`)}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t(`quiet.${k}`)} · ${t("quiet.minus")}`}
                    onPress={() => {
                      tick();
                      saveQuiet({ ...quiet, [k]: stepHour(quiet[k], -1) });
                    }}
                    hitSlop={2}
                    style={{
                      width: 40,
                      height: 44,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="minus" size={15} />
                  </Pressable>
                  <Text
                    face="mono"
                    weight={700}
                    size={14}
                    style={{ minWidth: 34, textAlign: "center" }}
                  >
                    {quiet[k]} h
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t(`quiet.${k}`)} · ${t("quiet.plus")}`}
                    onPress={() => {
                      tick();
                      saveQuiet({ ...quiet, [k]: stepHour(quiet[k], 1) });
                    }}
                    hitSlop={2}
                    style={{
                      width: 40,
                      height: 44,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="plus" size={15} />
                  </Pressable>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {QUIET_PRESETS.map(([s, e]) => {
                const on = quiet.start === s && quiet.end === e;
                return (
                  <Pressable
                    key={`${s}-${e}`}
                    accessibilityRole="button"
                    aria-selected={on}
                    onPress={() => {
                      if (on) return;
                      tick();
                      saveQuiet({ start: s, end: e });
                    }}
                    // 36 px high pills; the touch reaches 44 px
                    hitSlop={{ top: 4, bottom: 4 }}
                    style={{
                      minHeight: 36,
                      paddingHorizontal: 14,
                      justifyContent: "center",
                      borderRadius: 18,
                      borderWidth: 1,
                      borderColor: on ? theme.colors.text : theme.colors.line,
                      backgroundColor: on ? theme.colors.text : "transparent",
                    }}
                  >
                    <Text size={13} weight={700} tone={on ? "bg" : "text"}>
                      {s} h – {e} h
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : (
          <Text size={13} tone="muted" style={{ marginTop: 8 }}>
            {t("quiet.off")}
          </Text>
        )}
      </Card>

      {isStore ? (
        <Block>
          <DailySummaryRow />
        </Block>
      ) : null}
    </View>
  );
}

/** The 24-hour dial: the night side from `start` to `end`. */
function Dial({ start, end }: { start: number; end: number }) {
  const theme = useTheme();
  const r = 52;
  const c = 64;
  const a = dialPoint(start, r, c);
  const b = dialPoint(end, r, c);
  const large = quietLength(start, end) > 12 ? 1 : 0;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={104} height={104} viewBox="0 0 128 128">
        <Circle cx={c} cy={c} r={r} fill="none" stroke={theme.colors.lineHi} strokeWidth={10} />
        <Path
          d={`M ${a.x} ${a.y} A ${r} ${r} 0 ${large} 1 ${b.x} ${b.y}`}
          fill="none"
          stroke={theme.colors.text}
          strokeWidth={10}
          strokeLinecap="round"
        />
        <Circle
          cx={a.x}
          cy={a.y}
          r={6}
          fill={theme.colors.bg}
          stroke={theme.colors.text}
          strokeWidth={2.5}
        />
        <Circle cx={b.x} cy={b.y} r={6} fill={theme.colors.green} />
      </Svg>
    </View>
  );
}
