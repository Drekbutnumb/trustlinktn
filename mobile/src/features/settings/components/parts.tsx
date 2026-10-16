/**
 * The pieces every settings section uses (website: components/parts.tsx): a setting's row, the
 * on / off switch, the padlock for what never changes, the coloured fact chip, the section's
 * card, the error words, and one loader that the screen's pull to refresh reloads.
 */
import * as Haptics from "expo-haptics";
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
import { Platform, Pressable, Switch as RNSwitch, View } from "react-native";

import { Button, Card, Divider, EmptyState, Icon, Skeleton, Text, type IconName } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

/* ---------------------------------------------------------------- loading */

/** Bumped by the screen's pull to refresh: every loader of the section reads again. */
export const RefreshVersion = createContext(0);

export interface Loaded<T> {
  data: T | null;
  setData: (d: T | null) => void;
  error: unknown;
  /** The first read answered (its answer may be null). */
  ready: boolean;
  /** Read again (after a change). */
  reload: () => void;
}

/** One API read for a section, again on `reload()` and on every pull to refresh. */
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
    // `load` is a new function each render; the reads are driven by the counters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, version, enabled]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, setData, error, ready, reload };
}

/* ---------------------------------------------------------------- words */

/** The words of an API error code, or the section's own "failed" sentence. */
export function useErrorText(fallback: string): (e: unknown) => string {
  const errors = useTranslations("errors.codes");
  return (e) => (e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : fallback);
}

/** A light tick under the finger (switches, choices); not in the browser preview. */
export function tick(): void {
  if (Platform.OS !== "web") void Haptics.selectionAsync();
}

/* ---------------------------------------------------------------- layout */

/** A section's block: the panel with its rows split by thin lines. */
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

/** One line of a section: what it is, a sentence under it, a control at its end, more below. */
export function Row({
  k,
  sub,
  end,
  children,
  testID,
}: {
  k: string;
  sub?: string | null;
  /** A switch or a padlock, on the end of the title. */
  end?: ReactNode;
  /** The value and its buttons, under the sentence. */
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
      {children ? <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>{children}</View> : null}
    </View>
  );
}

/** A small mono capital label ("APPAREILS CONNECTÉS"). */
export function Kicker({ children, tone = "muted" }: { children: ReactNode; tone?: keyof ThemeColors }) {
  return (
    <Text caps size={10.5} weight={600} tone={tone}>
      {children}
    </Text>
  );
}

/** A value of hers, in the data face ("@amira", "+216 •• ••• 456"). */
export function Value({ children }: { children: ReactNode }) {
  return (
    <Text face="mono" size={13.5}>
      {children}
    </Text>
  );
}

/** A fact next to a value ("à confirmer", "confirmé par SMS"), in its colour. */
export function Fact({ tone, label, stamp = false }: { tone: "green" | "warn"; label: string; stamp?: boolean }) {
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
      <Text size={11} weight={700} tone={c} face={stamp ? "mono" : "sans"} style={stamp ? { textTransform: "uppercase", letterSpacing: 0.8 } : undefined}>
        {label}
      </Text>
    </View>
  );
}

/** An on / off switch (saved at once by its owner); green when on, as on the website. */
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
      // react-native-web (the preview) reads its own prop for the on state
      {...({ activeThumbColor: t.colors.text } as object)}
    />
  );
}

/** A setting that cannot change ("toujours ainsi"), with a padlock. */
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

/** "Ouvrir ›": a link to another page of the app. */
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

/** A line of feedback under a block ("Enregistré.", an error). */
export function Note({ text, bad = false }: { text: string | null; bad?: boolean }) {
  if (!text) return null;
  return (
    <Text size={13} tone={bad ? "redText" : "muted"} accessibilityRole={bad ? "alert" : undefined}>
      {text}
    </Text>
  );
}

/** Rows while the section loads. */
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

/** The title row of a settings screen: back, then the title. */
export function TopBar({ title, end }: { title: string; end?: ReactNode }) {
  const ta = useTranslations("app.settings");
  const { rtl } = useAppLocale();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={ta("back")}
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile" as Href))}
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", marginStart: -10 }}
      >
        <Icon name={rtl ? "arrowRight" : "arrowLeft"} size={20} />
      </Pressable>
      <Text face="display" weight={700} size={26} style={{ flex: 1 }} accessibilityRole="header" numberOfLines={1}>
        {title}
      </Text>
      {end}
    </View>
  );
}

/** Signed out: settings need an account. */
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

/** The icon tile of a section, in its colour. */
export function IconTile({ name, tone, size = 40 }: { name: IconName; tone: keyof ThemeColors; size?: number }) {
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
