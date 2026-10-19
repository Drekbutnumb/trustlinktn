import { router, type Href } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { Linking, Pressable, View } from "react-native";

import { Button, Icon, Input, Kicker, Text } from "@/components/ui";
import { ApiError, type Tier } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { receiptHref, storeHref } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { useTheme, type ThemeColors } from "@/theme";

import { hoursGroups, WEEK, type Day } from "../checkout/rules";
import { COUNTDOWN_MS, PRIVATE_NOTE_MAX } from "../data";
import { leftWordsOf, tokenKey } from "../logic";
import { issueReceipt, myReceipt, setNote } from "../orders/api";
import { Dot } from "./parts";

export function SideKicker({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Kicker header>{children}</Kicker>
      <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line }} />
    </View>
  );
}

export function useNow(every = COUNTDOWN_MS): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

export function useLeftWords(): (left: { hours: number; minutes: number }) => string {
  const t = useTranslations("orders.left");
  return (left) => {
    const w = leftWordsOf(left);
    return t(w.key, w.values);
  };
}

function isTier(code: string | null | undefined): code is Tier {
  return !!code && code in TIER_LOOK;
}

export function LevelDot({ tier, size = 7 }: { tier?: string | null; size?: number }) {
  const tiers = useTranslations("tiers");
  const theme = useTheme();
  if (!isTier(tier)) return null;
  const label = tiers(`${tier}.label`);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <Dot size={size} color={theme.colors[tokenKey(TIER_LOOK[tier].color) as keyof ThemeColors]} />
    </View>
  );
}

export function VerifiedTick({
  kind,
  size = 13,
}: {
  kind?: "social" | "native" | null;
  size?: number;
}) {
  const t = useTranslations("market.window");
  const label = kind === "native" ? t("verifiedHere") : t("verified");
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <Icon name="verify" size={size} strokeWidth={2.4} />
    </View>
  );
}

export function StoreLine({
  store,
  tier,
  size = 14,
  testID,
}: {
  store: { name: string; slug?: string | null; verification_kind?: "social" | "native" | null };
  tier?: string | null;
  size?: number;
  testID?: string;
}) {
  const t = useTranslations("market.store");
  const body = (
    <>
      <Text
        size={size}
        weight={700}
        numberOfLines={1}
        style={[{ flexShrink: 1 }, store.slug ? { textDecorationLine: "underline" } : null]}
      >
        {store.name}
      </Text>
      <VerifiedTick kind={store.verification_kind} size={size - 1} />
      <LevelDot tier={tier} />
    </>
  );
  const row = { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, minWidth: 0 };
  if (!store.slug)
    return (
      <View style={row} testID={testID}>
        {body}
      </View>
    );
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityHint={t("page")}
      hitSlop={{ top: 12, bottom: 12 }}
      onPress={() => router.push(storeHref(store.slug!) as Href)}
      style={({ pressed }) => [row, { opacity: pressed ? 0.7 : 1 }]}
      testID={testID ?? "store-link"}
    >
      {body}
    </Pressable>
  );
}

function useFailText() {
  const t = useTranslations("orders.receipt");
  const errors = useTranslations("errors.codes");
  return (e: unknown) =>
    e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed");
}

async function openFrom(get: () => Promise<string | null>): Promise<void> {
  const url = await get();
  if (!url) throw new Error("no link");
  await Linking.openURL(url);
}

export function StoreReceipt({ orderId, number }: { orderId: string; number: string | null }) {
  const t = useTranslations("orders.receipt");
  const failText = useFailText();
  const [issued, setIssued] = useState(number);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const issue = async () => {
    setBusy(true);
    setError(null);
    try {
      await openFrom(async () => {
        const out = await issueReceipt(orderId);
        setIssued(out.receipt_number);
        return out.pdf_url;
      });
    } catch (e) {
      setError(failText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View testID="store-receipt" style={{ gap: 6 }}>
      <SideKicker>{t("k")}</SideKicker>
      {issued ? (
        <Text face="mono" size={12.5} testID="receipt-number" selectable>
          {t("number", { n: issued })}
        </Text>
      ) : null}
      <Text size={12} tone="faint">
        {t("storeText")}
      </Text>
      <Button
        testID="receipt-issue"
        variant="secondary"
        size="sm"
        icon="clipboard"
        label={issued ? t("again") : t("issue")}
        loading={busy}
        disabled={busy}
        onPress={() => void issue()}
        style={{ alignSelf: "flex-start" }}
      />
      {error ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function MyReceipt({
  orderId,
  number,
  store,
}: {
  orderId: string;
  number: string;
  store: string;
}) {
  const t = useTranslations("orders.receipt");
  const failText = useFailText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      const out = await myReceipt(orderId);
      if (out.pdf_url) await Linking.openURL(out.pdf_url);
      else router.push(receiptHref(out.receipt_number) as Href);
    } catch (e) {
      setError(failText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View testID="my-receipt" style={{ gap: 6 }}>
      <SideKicker>{t("mineK")}</SideKicker>
      <Text face="mono" size={12.5} selectable>
        {t("number", { n: number })}
      </Text>
      <Text size={12} tone="faint">
        {t("mineText", { store })}
      </Text>
      <Button
        testID="my-receipt-open"
        variant="secondary"
        size="sm"
        icon="clipboard"
        label={t("open")}
        loading={busy}
        disabled={busy}
        onPress={() => void open()}
        style={{ alignSelf: "flex-start" }}
      />
      {error ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function OrderNote({ orderId, note }: { orderId: string; note: string | null }) {
  const t = useTranslations("orders.note");
  const [text, setText] = useState(note ?? "");
  const [saved, setSaved] = useState(note ?? "");
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed">("idle");
  const save = async () => {
    if (text.trim() === saved.trim()) return;
    setState("busy");
    try {
      await setNote(orderId, text);
      setSaved(text);
      setState("saved");
    } catch {
      setState("failed");
    }
  };
  return (
    <View testID="order-note" style={{ gap: 6 }}>
      <SideKicker>{t("k")}</SideKicker>
      <Input
        testID="order-note-input"
        value={text}
        multiline
        maxLength={PRIVATE_NOTE_MAX}
        onChangeText={(v) => {
          setText(v);
          if (state !== "busy") setState("idle");
        }}
        onBlur={() => void save()}
        placeholder={t("ph")}
        accessibilityLabel={t("aria")}
      />
      {state === "saved" ? (
        <Text size={12} tone="green" accessibilityRole="text" accessibilityLiveRegion="polite">
          {t("saved")}
        </Text>
      ) : state === "failed" ? (
        <Text size={12} tone="redText" accessibilityRole="alert">
          {t("failed")}
        </Text>
      ) : null}
    </View>
  );
}

type ShopHoursValue = { days?: unknown; appointment?: boolean | null } | null | undefined;

export function ShopHours({ hours }: { hours: ShopHoursValue }) {
  const t = useTranslations("checkout.pickup");
  const format = useFormatter();
  const dayName = (d: Day) =>
    format.dateTime(new Date(2026, 0, 5 + WEEK.indexOf(d), 12), { weekday: "short" });
  const groups = hoursGroups((hours?.days ?? {}) as Partial<Record<Day, string[][]>>);
  const parts = groups.map(
    (g) =>
      `${g.from === g.to ? dayName(g.from) : `${dayName(g.from)}–${dayName(g.to)}`} ${g.ranges.join(", ")}`,
  );
  if (hours?.appointment) parts.push(t("appointment"));
  if (parts.length === 0) return null;
  return (
    <Text size={13} tone="muted">
      {t("hours", { hours: parts.join(" · ") })}
    </Text>
  );
}
