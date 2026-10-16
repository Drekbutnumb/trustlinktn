/**
 * The pieces of the pages behind the backend's links (the website's public-links `parts.tsx`), in
 * the theme's tokens: the page shell (mono eyebrow, display title, short lead), the notched
 * ticket of the store's facts record, a block under a mono label, count tiles, label / value
 * rows, a state notice, the loading and failure lines, the verified tag, the store's head and
 * the tier line. Kept in the feature: the kit has no notched ticket.
 */
import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, View } from "react-native";

import {
  Button,
  Card,
  DashedLine,
  Icon,
  Screen,
  Text,
  TierChip,
  type IconName,
} from "@/components/ui";
import { asTier } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { ROUTES } from "@/lib/routes";
import { makeStyles, useTheme, type ThemeColors } from "@/theme";

import { initialsOf, retryMinutes, storeName, type LinkFailure } from "../web/rules";

const useStyles = makeStyles((t) => ({
  eyebrow: { flexDirection: "row", alignItems: "center", gap: 8 },
  ticket: {
    backgroundColor: t.colors.panel,
    borderColor: t.colors.lineHi,
    borderWidth: 1,
    borderRadius: t.radii.lg,
    overflow: "hidden",
  },
  head: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: 10,
    rowGap: 2,
    paddingHorizontal: 18,
    paddingVertical: 8,
    backgroundColor: t.colors.input,
  },
  notch: {
    position: "absolute",
    top: -8,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: t.colors.lineHi,
    backgroundColor: t.colors.bg,
    zIndex: 2,
  },
  foot: {
    borderTopWidth: 1,
    borderTopColor: t.colors.line2,
    backgroundColor: t.colors.input,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  tile: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderColor: t.colors.line,
    borderRadius: t.radii.md,
    backgroundColor: t.colors.panel2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
  },
  row: { gap: 2, paddingVertical: 6 },
  notice: {
    flexDirection: "row",
    gap: 12,
    borderWidth: 1,
    borderRadius: t.radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  mark: {
    width: 52,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: t.colors.lineHi,
    borderRadius: t.radii.tile,
    backgroundColor: t.colors.panel2,
  },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    minHeight: 28,
    borderWidth: 1,
    borderColor: t.colors.okLine,
    borderRadius: t.radii.sm,
    paddingHorizontal: 10,
  },
}));

/**
 * A screen reached from a link: the back arrow (to Accueil when the link opened the app), the
 * mono eyebrow with its icon, the display title, a short lead, then the page. `footer` holds the
 * page's main action; `onRefresh` reads the link again (pull to refresh).
 */
export function LinkShell({
  eyebrow,
  icon = "shieldCheck",
  title,
  lead,
  children,
  footer,
  onRefresh,
  refreshing,
  testID,
}: {
  eyebrow: string;
  icon?: IconName;
  title: string;
  lead?: string;
  children?: ReactNode;
  footer?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  testID?: string;
}) {
  const s = useStyles();
  const tApp = useTranslations("app.publicLinks");
  return (
    <Screen
      back
      backLabel={tApp("back")}
      footer={footer}
      onRefresh={onRefresh}
      refreshing={refreshing}
      testID={testID}
    >
      <View style={{ gap: 8, marginBottom: 6 }}>
        <View style={s.eyebrow}>
          <Icon name={icon} size={14} strokeWidth={2.2} tone="redText" />
          <Text caps size={11} weight={600} tone="muted" style={{ flexShrink: 1 }}>
            {eyebrow}
          </Text>
        </View>
        <Text face="display" weight={700} size={27} lineHeight={32} accessibilityRole="header">
          {title}
        </Text>
        {lead ? (
          <Text size={14.5} lineHeight={22} tone="muted">
            {lead}
          </Text>
        ) : null}
      </View>
      {children}
    </Screen>
  );
}

/** The mono label of a block or a ticket (`.k`). */
export function K({ children, style }: { children: string; style?: object }) {
  return (
    <Text caps size={10.5} weight={600} tone="muted" accessibilityRole="header" style={style}>
      {children}
    </Text>
  );
}

/**
 * A record kept by TrustLinkTN (the store's facts record): notched on both sides, a dashed head
 * strip with a mono label and its meta, the facts, an optional foot line.
 */
export function Ticket({
  label,
  meta,
  children,
  foot,
  testID,
}: {
  label: string;
  meta?: string;
  children: ReactNode;
  foot?: ReactNode;
  testID?: string;
}) {
  const s = useStyles();
  return (
    <View style={s.ticket} accessibilityLabel={label} testID={testID}>
      <View style={s.head}>
        <K>{label}</K>
        <View style={{ flex: 1, minWidth: 16 }} />
        {meta ? (
          <Text face="mono" size={11} tone="muted">
            {meta}
          </Text>
        ) : null}
      </View>
      <DashedLine tone="lineHi" weight={1.5} />
      {/* the notches sit on the dashed line, whatever the head's height */}
      <View pointerEvents="none" style={{ height: 0, zIndex: 2 }}>
        <View style={[s.notch, { start: -9 }]} />
        <View style={[s.notch, { end: -9 }]} />
      </View>
      <View style={{ paddingHorizontal: 18, paddingVertical: 16, gap: 14 }}>{children}</View>
      {foot ? <View style={s.foot}>{foot}</View> : null}
    </View>
  );
}

/** One block of facts under a mono heading. */
export function Block({
  k,
  children,
  accent,
  testID,
}: {
  k: string;
  children: ReactNode;
  /** A border colour token (the card check's red line). */
  accent?: keyof ThemeColors;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Card testID={testID} style={accent ? { borderColor: t.colors[accent] } : undefined}>
      <View style={{ gap: 12 }}>
        <K>{k}</K>
        {children}
      </View>
    </Card>
  );
}

/** A number and what it counts. */
export function Tile({ v, l, testID }: { v: string | number; l: string; testID?: string }) {
  const s = useStyles();
  return (
    <View style={s.tile} testID={testID}>
      <Text face="display" weight={700} size={20} lineHeight={24}>
        {String(v)}
      </Text>
      <Text size={12} lineHeight={16} tone="muted">
        {l}
      </Text>
    </View>
  );
}

/** Count tiles two per row (the website's grid at phone width). */
export function Tiles({
  tiles,
}: {
  tiles: readonly { v: string | number; l: string; testID?: string }[];
}) {
  const rows: (typeof tiles)[number][][] = [];
  tiles.forEach((tile, i) => {
    if (i % 2 === 0) rows.push([]);
    rows[rows.length - 1].push(tile);
  });
  return (
    <View style={{ gap: 8 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: 8 }}>
          {row.map((tile) => (
            <Tile key={tile.l} v={tile.v} l={tile.l} testID={tile.testID} />
          ))}
          {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

/** Label / value rows of a ticket, stacked at phone width (the website's narrow layout). */
export function Rows({ rows }: { rows: { k: string; v: ReactNode; testID?: string }[] }) {
  const s = useStyles();
  return (
    <View>
      {rows.map((row) => (
        <View key={row.k} style={s.row} testID={row.testID}>
          <Text size={13} tone="muted">
            {row.k}
          </Text>
          {typeof row.v === "string" ? <Text size={14.5}>{row.v}</Text> : row.v}
        </View>
      ))}
    </View>
  );
}

const NOTICE_TONE = {
  ok: { border: "okLine", bg: "greenBg", icon: "check", ink: "green" },
  warn: { border: "lineHi", bg: "warnBg", icon: "info", ink: "warnText" },
  bad: { border: "redLine", bg: "redBg", icon: "alert", ink: "redText" },
  info: { border: "line", bg: "panel2", icon: "info", ink: "muted" },
} as const satisfies Record<
  string,
  { border: keyof ThemeColors; bg: keyof ThemeColors; icon: IconName; ink: keyof ThemeColors }
>;

export type NoticeTone = keyof typeof NOTICE_TONE;

/** A short state line (done, refused, waiting), its tone shown by the border and the icon. */
export function Notice({
  tone,
  title,
  children,
  testID,
}: {
  tone: NoticeTone;
  title?: string;
  children?: ReactNode;
  testID?: string;
}) {
  const s = useStyles();
  const t = useTheme();
  const look = NOTICE_TONE[tone];
  return (
    <View
      accessibilityRole={tone === "bad" ? "alert" : "summary"}
      accessibilityLiveRegion="polite"
      style={[s.notice, { borderColor: t.colors[look.border], backgroundColor: t.colors[look.bg] }]}
      testID={testID}
    >
      <View style={{ marginTop: 2 }}>
        <Icon name={look.icon} size={17} strokeWidth={2.4} tone={look.ink} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {title ? (
          <Text face="display" weight={700} size={15}>
            {title}
          </Text>
        ) : null}
        {typeof children === "string" ? (
          <Text size={14} lineHeight={21}>
            {children}
          </Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

/** "Chargement…" while a link is read. */
export function Loading() {
  const t = useTranslations("publicLinks.common");
  const theme = useTheme();
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}
      accessibilityRole="progressbar"
      testID="link-loading"
    >
      <ActivityIndicator size="small" color={theme.colors.red} />
      <Text size={14} tone="muted">
        {t("loading")}
      </Text>
    </View>
  );
}

/**
 * A link that could not be read: `gone` says what the page names it and offers "Vérifier une
 * boutique" (or the page's own action); the others offer "Réessayer".
 */
export function Failure({
  failure,
  error,
  gone,
  onRetry,
}: {
  failure: LinkFailure;
  error: unknown;
  gone: { title: string; text: string; action?: ReactNode };
  onRetry: () => void;
}) {
  const t = useTranslations("publicLinks.common");
  if (failure === "gone")
    return (
      <View style={{ gap: 16 }} testID="link-gone">
        <Notice tone="warn" title={gone.title}>
          {gone.text}
        </Notice>
        {gone.action ?? (
          <Button
            label={t("checkStore")}
            variant="outline"
            size="lg"
            block
            onPress={() => router.push(ROUTES.check as Href)}
            testID="link-check-store"
          />
        )}
      </View>
    );
  const minutes = failure === "rate_limited" ? retryMinutes(error) : null;
  return (
    <View style={{ gap: 16 }} testID={`link-${failure}`}>
      <Notice tone="bad">{minutes ? t("rateLimitedIn", { minutes }) : t(failure)}</Notice>
      <Button
        label={t("retry")}
        icon="refresh"
        variant="outline"
        size="lg"
        block
        onPress={onRetry}
        testID="link-retry"
      />
    </View>
  );
}

/** "Vérifiée" (a code on its page elsewhere) or "Vérifiée sur TrustLinkTN" (born here). */
export function VerifiedTag({ kind }: { kind: "social" | "native" | null | undefined }) {
  const s = useStyles();
  const t = useTranslations("publicLinks.common");
  if (!kind) return null;
  return (
    <View style={s.tag} testID="verified-tag">
      <Icon name="verify" size={13} strokeWidth={2.4} tone="green" />
      <Text size={12.5} weight={700} tone="green">
        {kind === "native" ? t("verifiedNative") : t("verified")}
      </Text>
    </View>
  );
}

/** The store as a link shows it: its mark, `@handle` (or link), the platform, the tag. */
export function StoreHead({
  store,
  kind,
  extra,
}: {
  store: { platform: string | null; handle: string | null; url: string };
  kind?: "social" | "native" | null;
  extra?: ReactNode;
}) {
  const s = useStyles();
  const lookups = useLookupWords();
  const name = storeName(store);
  return (
    <View style={{ gap: 12 }} testID="link-store">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={s.mark} accessibilityElementsHidden importantForAccessibility="no">
          <Text face="display" weight={700} size={18}>
            {initialsOf(name)}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text face="display" weight={700} size={19} lineHeight={24}>
            {name}
          </Text>
          {store.platform ? (
            <Text face="mono" size={12.5} tone="muted">
              {lookups.named("platforms", store.platform)}
            </Text>
          ) : null}
        </View>
      </View>
      {kind ? <VerifiedTag kind={kind} /> : null}
      {extra}
    </View>
  );
}

/** The evidence state: the tier chip (lib/tiers) and one sentence of facts. */
export function TierLine({ tier: raw }: { tier: string }) {
  const t = useTranslations("publicLinks.tierText");
  const tier = asTier(raw);
  return (
    <View style={{ gap: 8 }} testID="link-tier">
      <TierChip tier={tier} />
      <Text size={14} tone="textSoft">
        {t(tier)}
      </Text>
    </View>
  );
}

/** A line under a part (a fact note, a hint). */
export function Hint({ children, testID }: { children: string; testID?: string }) {
  return (
    <Text size={13} lineHeight={19} tone="muted" testID={testID}>
      {children}
    </Text>
  );
}
