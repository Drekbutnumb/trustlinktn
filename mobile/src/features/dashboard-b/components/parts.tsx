/**
 * Small pieces shared by the "Ma boutique" tabs of this feature: loading a tab's data (each loader
 * joins the tab's pull to refresh), the website's pills, card heads, bars, figures and links,
 * drawn from the theme's tokens.
 */
import { router, type Href } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Linking, Pressable, ScrollView, View, type LayoutChangeEvent, type ViewStyle } from "react-native";

import { Button, Card, EmptyState, Icon, Skeleton, Text, type IconName } from "@/components/ui";
import { webOrigin } from "@/lib/config";
import { useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { barWidth } from "../logic";

/* ---------------------------------------------------------------- data */

type Reload = () => Promise<unknown>;

/** The tab's pull to refresh: every loader below registers its reload here. */
const PullContext = createContext<((reload: Reload) => () => void) | null>(null);

/**
 * The pull to refresh of a tab: `<DashboardFrame onRefresh={pull.onRefresh}>` and the tab's content
 * inside `<pull.Provider>`; the frame waits until every loader has its answer.
 */
export function usePullHub() {
  const all = useRef(new Set<Reload>());
  const register = useCallback((reload: Reload) => {
    all.current.add(reload);
    return () => {
      all.current.delete(reload);
    };
  }, []);
  const onRefresh = useCallback(() => Promise.all([...all.current].map((r) => r())), []);
  return { register, onRefresh };
}

export function PullProvider({ register, children }: { register: (reload: Reload) => () => void; children: ReactNode }) {
  return <PullContext.Provider value={register}>{children}</PullContext.Provider>;
}

export interface Loaded<T> {
  data: T | null;
  failed: boolean;
  /** Read again (after an action, or pulled down). */
  reload: () => Promise<void>;
}

/**
 * One call of a tab: loads on mount and when `key` changes; `reload` reads again without hiding
 * what is on screen (pull to refresh, after an action).
 */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, key: unknown = null): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const live = useRef(load);
  useEffect(() => {
    live.current = load;
  });
  const run = useCallback(async (signal: AbortSignal) => {
    try {
      const out = await live.current(signal);
      if (!signal.aborted) {
        setData(out);
        setFailed(false);
      }
    } catch {
      if (!signal.aborted) setFailed(true);
    }
  }, []);
  useEffect(() => {
    const c = new AbortController();
    void run(c.signal);
    return () => c.abort();
  }, [run, key]);
  const reload = useCallback(() => run(new AbortController().signal), [run]);
  const register = useContext(PullContext);
  useEffect(() => register?.(reload), [register, reload]);
  return { data, failed, reload };
}

/** Opens an app page (the website's URL). */
export function go(href: string) {
  router.push(href as Href);
}

/** Opens a page that lives on the website only (the set-up). */
export function openWeb(path: string) {
  void Linking.openURL(`${webOrigin()}${path}`);
}

/* ---------------------------------------------------------------- states */

/** While a tab's data loads: grey blocks; when it failed: the retry. */
export function LoadState({ failed, onRetry, blocks = 3 }: { failed: boolean; onRetry: () => void; blocks?: number }) {
  const t = useTranslations("app.dashboardB");
  const tActions = useTranslations("common.actions");
  const tStatus = useTranslations("common.status");
  if (failed) {
    return (
      <EmptyState
        icon="alert"
        title={t("failed")}
        action={<Button label={tActions("retry")} variant="outline" onPress={onRetry} />}
      />
    );
  }
  return (
    <View style={{ gap: 12 }} accessibilityLabel={tStatus("loading")}>
      {Array.from({ length: blocks }, (_, i) => (
        <Skeleton key={i} height={i === 0 ? 120 : 72} />
      ))}
    </View>
  );
}

/** A quiet sentence when a list is empty (the website's muted line). */
export function Quiet({ children }: { children: ReactNode }) {
  return (
    <Text size={14} tone="muted">
      {children}
    </Text>
  );
}

/* ---------------------------------------------------------------- pieces */

/** The website's filter pills: one row that scrolls sideways; the chosen one is filled. */
export function Pills<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: readonly { id: T; label: string; count?: number | null; dot?: keyof ThemeColors }[];
  value: T;
  onChange: (id: T) => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} testID={testID} contentContainerStyle={{ gap: 8 }}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.id)}
            hitSlop={{ top: 4, bottom: 4 }}
            testID={testID ? `${testID}-${o.id}` : undefined}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: 36,
              paddingHorizontal: 13,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: on ? t.colors.text : t.colors.line,
              backgroundColor: on ? t.colors.text : "transparent",
            }}
          >
            {o.dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.colors[o.dot] }} /> : null}
            <Text size={13} weight={700} tone={on ? "bg" : "text"} numberOfLines={1}>
              {o.label}
            </Text>
            {o.count != null ? (
              <Text face="mono" size={11} tone={on ? "bg" : "muted"}>
                {o.count}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** A card's head as drawn: the tab's dot, the mono kicker, a rule fading out. */
export function CardHead({ tint, children, end }: { tint: keyof ThemeColors; children: ReactNode; end?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 4 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.colors[tint] }} />
      <Text caps size={10.5} tone="faint" weight={600} accessibilityRole="header" style={{ flexShrink: 1 }}>
        {children}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: t.colors.line, opacity: 0.7 }} />
      {end}
    </View>
  );
}

/** A thin bar (0-100), its fill in the tab's colour. */
export function Bar({ value, tint, height = 6, min = true }: { value: number; tint: keyof ThemeColors; height?: number; min?: boolean }) {
  const t = useTheme();
  const w = min ? barWidth(value) : Math.max(0, Math.min(100, value));
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height, borderRadius: height / 2, backgroundColor: t.colors.line2, overflow: "hidden" }}
    >
      <View style={{ width: `${w}%`, height: "100%", borderRadius: height / 2, backgroundColor: t.colors[tint] }} />
    </View>
  );
}

/** A row "label · bar · value" of an answer, with its amber note. */
export function BarLine({
  k,
  v,
  bar,
  note,
  tint,
}: {
  k: string;
  v: string;
  bar: number;
  note?: string;
  tint: keyof ThemeColors;
}) {
  return (
    <View style={{ paddingVertical: 7, gap: 5 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 10 }}>
        <Text size={13.5} numberOfLines={1} style={{ flex: 1 }}>
          {k}
        </Text>
        <Text face="mono" size={12} tone="muted">
          {v}
        </Text>
      </View>
      <Bar value={bar} tint={tint} height={8} />
      {note ? (
        <Text size={12.5} tone="warnText">
          {note}
        </Text>
      ) : null}
    </View>
  );
}

/** A grid of big figures (2 per row on the phone), as the website's `dl` of tiles. */
export function Figures({
  items,
  testID,
}: {
  items: { k: string; v: string; tone?: keyof ThemeColors; sub?: ReactNode }[];
  testID?: string;
}) {
  const t = useTheme();
  return (
    <View
      testID={testID}
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        borderWidth: 1,
        borderColor: t.colors.line2,
        borderRadius: t.radii.lg,
        backgroundColor: t.colors.input,
        overflow: "hidden",
      }}
    >
      {items.map((x, i) => {
        const full = items.length % 2 === 1 && i === items.length - 1;
        return (
          <View
            key={x.k}
            style={{
              width: full ? "100%" : "50%",
              paddingHorizontal: 14,
              paddingVertical: 12,
              borderColor: t.colors.line2,
              borderTopWidth: i > 1 ? 1 : 0,
              borderStartWidth: i % 2 === 1 ? 1 : 0,
              gap: 3,
            }}
          >
            <Text caps size={10.5} tone="muted">
              {x.k}
            </Text>
            <Text face="display" weight={700} size={22} tone={x.tone ?? "text"} numberOfLines={1} adjustsFontSizeToFit>
              {x.v}
            </Text>
            {x.sub}
          </View>
        );
      })}
    </View>
  );
}

/** A text link of a card ("Voir ma page ›"), a 44 px tap target. */
export function LinkText({
  label,
  onPress,
  tone = "text",
  icon,
  testID,
}: {
  label: string;
  onPress: () => void;
  tone?: keyof ThemeColors;
  icon?: IconName;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        alignSelf: "flex-start",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={15} tone={tone} /> : null}
      <Text size={14} weight={700} tone={tone}>
        {label} ›
      </Text>
    </Pressable>
  );
}

/** A plain list card: rows split by thin lines (the website's `divide-y` lists). */
export function ListCard({ children, testID, style }: { children: ReactNode; testID?: string; style?: ViewStyle }) {
  const t = useTheme();
  const rows = (Array.isArray(children) ? children : [children]).flat().filter(Boolean);
  return (
    <Card padded={false} testID={testID} style={style}>
      {rows.map((row, i) => (
        <View key={i} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: t.colors.line2 }}>
          {row}
        </View>
      ))}
    </Card>
  );
}

/** The mono reference of an order, tappable (opens the order). */
export function RefLink({ reference, onPress }: { reference: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={10} style={{ minHeight: 32, justifyContent: "center" }}>
      <Text face="mono" weight={700} size={14} style={{ textDecorationLine: "underline" }}>
        {reference}
      </Text>
    </Pressable>
  );
}

/** A small outlined state tag ("prouvée", "à prouver", "confirmé"). */
export function StateTag({ label, tone }: { label: string; tone: keyof ThemeColors }) {
  const t = useTheme();
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: t.colors[tone],
        borderRadius: t.radii.xs,
        paddingHorizontal: 6,
        paddingVertical: 2,
      }}
    >
      <Text face="mono" size={10} weight={700} tone={tone} style={{ textTransform: "uppercase" }}>
        {label}
      </Text>
    </View>
  );
}

/** The width a chart can draw on (measured once laid out). */
export function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const next = Math.round(e.nativeEvent.layout.width);
    setW((old) => (old === next ? old : next));
  }, []);
  return [w, onLayout];
}

/** A pill that is a radio choice (a governorate, a fee plan, a delay). */
export function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={{
        minHeight: 36,
        justifyContent: "center",
        paddingHorizontal: 13,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: on ? theme.colors.text : theme.colors.line,
        backgroundColor: on ? theme.colors.text : "transparent",
      }}
    >
      <Text size={13} weight={700} tone={on ? "bg" : "text"}>
        {label}
      </Text>
    </Pressable>
  );
}
