import { router, type Href } from "expo-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Pressable, ScrollView, View, type LayoutChangeEvent, type ViewStyle } from "react-native";

import {
  Button,
  Card,
  EmptyState,
  Icon,
  OutlineChip,
  Pill,
  SectionLabel,
  Skeleton,
  Text,
  type IconName,
} from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { barWidth } from "../logic";

type Reload = () => Promise<unknown>;

const PullContext = createContext<((reload: Reload) => () => void) | null>(null);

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

export function PullProvider({
  register,
  children,
}: {
  register: (reload: Reload) => () => void;
  children: ReactNode;
}) {
  return <PullContext.Provider value={register}>{children}</PullContext.Provider>;
}

export interface Loaded<T> {
  data: T | null;
  failed: boolean;
  reload: () => Promise<void>;
}

export function useLoad<T>(
  load: (signal: AbortSignal) => Promise<T>,
  key: unknown = null,
): Loaded<T> {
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

export function go(href: string) {
  router.push(href as Href);
}

export function LoadState({
  failed,
  onRetry,
  blocks = 3,
}: {
  failed: boolean;
  onRetry: () => void;
  blocks?: number;
}) {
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

export function Quiet({ children }: { children: ReactNode }) {
  return (
    <Text size={14} tone="muted">
      {children}
    </Text>
  );
}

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
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      testID={testID}
      contentContainerStyle={{ gap: 8 }}
    >
      {options.map((o) => (
        <Pill
          key={o.id}
          label={o.label}
          count={o.count}
          dot={o.dot}
          on={o.id === value}
          onPress={() => onChange(o.id)}
          testID={testID ? `${testID}-${o.id}` : undefined}
        />
      ))}
    </ScrollView>
  );
}

export function CardHead({
  tint,
  children,
  end,
}: {
  tint: keyof ThemeColors;
  children: ReactNode;
  end?: ReactNode;
}) {
  return (
    <View style={{ marginBottom: 4 }}>
      <SectionLabel tone="faint" dot={tint} end={end}>
        {children}
      </SectionLabel>
    </View>
  );
}

export function Bar({
  value,
  tint,
  height = 6,
  min = true,
}: {
  value: number;
  tint: keyof ThemeColors;
  height?: number;
  min?: boolean;
}) {
  const t = useTheme();
  const w = min ? barWidth(value) : Math.max(0, Math.min(100, value));
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        height,
        borderRadius: height / 2,
        backgroundColor: t.colors.line2,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          width: `${w}%`,
          height: "100%",
          borderRadius: height / 2,
          backgroundColor: t.colors[tint],
        }}
      />
    </View>
  );
}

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
        <Text size={12.5} weight={600}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}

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
            <Text
              face="display"
              weight={700}
              size={22}
              tone={x.tone ?? "text"}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {x.v}
            </Text>
            {x.sub}
          </View>
        );
      })}
    </View>
  );
}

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

export function ListCard({
  children,
  testID,
  style,
}: {
  children: ReactNode;
  testID?: string;
  style?: ViewStyle;
}) {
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

export function RefLink({ reference, onPress }: { reference: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      hitSlop={10}
      style={{ minHeight: 32, justifyContent: "center" }}
    >
      <Text face="mono" weight={700} size={14} style={{ textDecorationLine: "underline" }}>
        {reference}
      </Text>
    </Pressable>
  );
}

export function StateTag({ label, tone }: { label: string; tone: keyof ThemeColors }) {
  return <OutlineChip size="sm" caps label={label} tone={tone} border={tone} />;
}

export function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const next = Math.round(e.nativeEvent.layout.width);
    setW((old) => (old === next ? old : next));
  }, []);
  return [w, onLayout];
}

export function Choice({
  label,
  on,
  onPress,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
}) {
  return <Pill role="radio" label={label} on={on} onPress={onPress} />;
}
