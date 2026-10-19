import { router, type Href } from "expo-router";
import {
  Children,
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Pressable, Switch as RNSwitch, View } from "react-native";

import {
  Button,
  Card,
  Divider,
  EmptyState,
  Header,
  Icon,
  Skeleton,
  Text,
  tick,
  type IconName,
} from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

export const RefreshVersion = createContext(0);

export interface Loaded<T> {
  data: T | null;
  setData: (d: T | null) => void;
  error: unknown;
  ready: boolean;
  reload: () => void;
}

export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, enabled = true): Loaded<T> {
  const version = useContext(RefreshVersion);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [ready, setReady] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    load(c.signal).then(
      (d) => {
        setData(d);
        setReady(true);
        setError(null);
      },
      (e: unknown) => {
        if (!c.signal.aborted) setError(e);
      },
    );
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, version, enabled]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, setData, error, ready, reload };
}

export function useErrorText(fallback: string): (e: unknown) => string {
  const errors = useTranslations("errors.codes");
  return (e) =>
    e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : fallback;
}

export function Block({ children, testID }: { children: ReactNode; testID?: string }) {
  const parts = Children.toArray(children);
  return (
    <Card padded={false} testID={testID}>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 ? <Divider /> : null}
          {p}
        </Fragment>
      ))}
    </Card>
  );
}

export function Row({
  k,
  sub,
  end,
  children,
  testID,
}: {
  k: string;
  sub?: string | null;
  end?: ReactNode;
  children?: ReactNode;
  testID?: string;
}) {
  return (
    <View style={{ paddingHorizontal: 14, paddingVertical: 13, gap: 8 }} testID={testID}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight={700} size={15}>
            {k}
          </Text>
          {sub ? (
            <Text size={13} tone="muted">
              {sub}
            </Text>
          ) : null}
        </View>
        {end}
      </View>
      {children ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          {children}
        </View>
      ) : null}
    </View>
  );
}

export function Value({ children }: { children: ReactNode }) {
  return (
    <Text face="mono" size={13.5}>
      {children}
    </Text>
  );
}

export function Fact({
  tone,
  label,
  stamp = false,
}: {
  tone: "green" | "warn";
  label: string;
  stamp?: boolean;
}) {
  const t = useTheme();
  const c = tone === "green" ? "green" : "warnText";
  return (
    <View
      style={{
        borderWidth: stamp ? 1.5 : 1,
        borderColor: stamp ? t.colors[c] : t.colors.line,
        borderRadius: t.radii.xs,
        paddingHorizontal: 7,
        paddingVertical: 2,
        transform: stamp ? [{ rotate: "-3deg" }] : undefined,
      }}
    >
      <Text
        size={11}
        weight={700}
        tone={c}
        face={stamp ? "mono" : "sans"}
        style={stamp ? { textTransform: "uppercase", letterSpacing: 0.8 } : undefined}
      >
        {label}
      </Text>
    </View>
  );
}

export function Toggle({
  on,
  label,
  disabled,
  onFlip,
  testID,
}: {
  on: boolean;
  label: string;
  disabled?: boolean;
  onFlip: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <RNSwitch
      testID={testID}
      accessibilityLabel={label}
      value={on}
      disabled={disabled}
      onValueChange={() => {
        tick();
        onFlip();
      }}
      trackColor={{ false: t.colors.panel2, true: t.colors.green }}
      thumbColor={t.colors.text}
      ios_backgroundColor={t.colors.panel2}
      {...({ activeThumbColor: t.colors.text } as object)}
    />
  );
}

export function Locked({ label }: { label: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderWidth: 1,
        borderColor: t.colors.line,
        borderRadius: t.radii.sm,
        paddingHorizontal: 8,
        paddingVertical: 5,
      }}
    >
      <Icon name="padlock" size={11} tone="muted" />
      <Text face="mono" size={11} tone="muted">
        {label}
      </Text>
    </View>
  );
}

export function GoLink({ label, href, testID }: { label: string; href: string; testID?: string }) {
  const { rtl } = useAppLocale();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      onPress={() => router.push(href as Href)}
      hitSlop={8}
      style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 }}
    >
      <Text weight={700} size={14}>
        {label}
      </Text>
      <Icon name={rtl ? "arrowLeft" : "arrowRight"} size={14} />
    </Pressable>
  );
}

export function Note({ text, bad = false }: { text: string | null; bad?: boolean }) {
  if (!text) return null;
  return (
    <Text size={13} tone={bad ? "redText" : "muted"} accessibilityRole={bad ? "alert" : undefined}>
      {text}
    </Text>
  );
}

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <Card>
      <View style={{ gap: 14 }}>
        {Array.from({ length: rows }, (_, i) => (
          <View key={i} style={{ gap: 6 }}>
            <Skeleton height={14} width="55%" />
            <Skeleton height={12} width="85%" />
          </View>
        ))}
      </View>
    </Card>
  );
}

export function TopBar({ title, sub, end }: { title: string; sub?: string; end?: ReactNode }) {
  const ta = useTranslations("app.settings");
  return (
    <Header back backLabel={ta("back")} fallback="/profile" title={title} sub={sub} end={end} />
  );
}

export function SignedOut({ loading }: { loading: boolean }) {
  const ta = useTranslations("app.settings");
  if (loading) return <Loading rows={4} />;
  return (
    <EmptyState
      icon="sliders"
      title={ta("signInTitle")}
      text={ta("signInText")}
      action={<Button label={ta("signIn")} onPress={() => router.push("/sign-in" as Href)} />}
    />
  );
}

export function IconTile({
  name,
  tone,
  size = 40,
}: {
  name: IconName;
  tone: keyof ThemeColors;
  size?: number;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderColor: t.colors.line,
        backgroundColor: t.colors.panel2,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={name} size={size * 0.45} tone={tone} />
    </View>
  );
}
