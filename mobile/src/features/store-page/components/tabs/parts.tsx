/**
 * Small pieces the store page's tabs share (the website's tabs/parts.tsx, on the phone): "Voir
 * plus" under a list, the "tenu par TrustLinkTN" lock chip, public text with its masked parts, a
 * question of the FAQ, and a small segmented switch with icons.
 */
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";

import { Button, hitSlopFor, Icon, type IconName, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { toSegments } from "@/lib/masked-text";
import { useTheme, type ThemeColors } from "@/theme";

import { maskedIn } from "../../logic";

/** "Voir plus" under a list: the next page (a failed one leaves the button for another try). */
export function More({
  pagination,
  testID,
}: {
  pagination: { hasMore: boolean; loadingMore: boolean; loadMore: () => Promise<void> };
  testID?: string;
}) {
  const t = useTranslations("store.moreList");
  if (!pagination.hasMore) return null;
  return (
    <Button
      testID={testID}
      label={t(pagination.loadingMore ? "loading" : "label")}
      variant="outline"
      block
      loading={pagination.loadingMore}
      onPress={() => void pagination.loadMore()}
    />
  );
}

/** "tenu par TrustLinkTN": the lock chip of what the store cannot change. */
export function KeptBy() {
  const t = useTranslations("store.facts");
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 20,
        paddingHorizontal: 7,
        borderRadius: theme.radii.xs,
        borderWidth: 1,
        borderColor: theme.colors.line,
      }}
    >
      <Icon name="padlock" size={10} tone="faint" />
      <Text face="mono" size={9.5} weight={600} tone="faint" numberOfLines={1}>
        {t("keptBy")}
      </Text>
    </View>
  );
}

/**
 * Public text with its masked parts (`{text, masks}`): plain parts as text, each masked part a bar
 * nobody sees through, read aloud as what it was ("Numéro masqué"). Nothing when it is empty.
 */
export function Masked({
  text,
  size = 14,
  weight = 400,
  tone = "text",
  lines,
  lineHeight,
}: {
  text: unknown;
  size?: number;
  weight?: 400 | 500 | 600 | 700;
  tone?: keyof ThemeColors;
  lines?: number;
  lineHeight?: number;
}) {
  const theme = useTheme();
  const tm = useTranslations("store.mask");
  const segments = toSegments(maskedIn(text));
  if (!segments.length) return null;
  return (
    <Text size={size} weight={weight} tone={tone} numberOfLines={lines} lineHeight={lineHeight}>
      {segments.map((s, i) =>
        s.kind === "text" ? (
          s.text
        ) : (
          <Text
            key={i}
            size={size}
            accessibilityLabel={tm(s.what)}
            style={{
              backgroundColor: theme.colors.mask2,
              color: theme.colors.mask2,
              borderRadius: theme.radii.bar,
            }}
          >
            {" ▇▇▇▇ "}
          </Text>
        ),
      )}
    </Text>
  );
}

/** One question and its answer, opened by a tap (the website's `<details>`). */
export function FaqRow({
  q,
  a,
  first,
  small,
}: {
  q: string;
  a: string;
  first?: boolean;
  small?: boolean;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderTopColor: theme.colors.line2 }}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        onPress={() => setOpen((o) => !o)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          minHeight: 44,
          paddingVertical: 8,
        }}
      >
        <Text size={small ? 13 : 13.5} weight={700} style={{ flex: 1 }}>
          {q}
        </Text>
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <Icon name="chevronDown" size={14} tone="muted" />
        </View>
      </Pressable>
      {open ? (
        <Text size={small ? 12.5 : 13.5} tone="muted" style={{ paddingBottom: 10 }}>
          {a}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * A small segmented switch (drawing `.sp-seg`): each option an icon, the chosen one with its
 * words too (as on the website), or words only. 44 px to tap.
 */
export function Seg<T extends string>({
  options,
  value,
  onChange,
  label,
  testID,
}: {
  options: readonly { key: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (k: T) => void;
  label: string;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        padding: 3,
        gap: 2,
        borderRadius: theme.radii.tile,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel,
      }}
    >
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            testID={testID ? `${testID}-${o.key}` : undefined}
            accessibilityRole="radio"
            aria-checked={on}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.key)}
            hitSlop={hitSlopFor(38)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              minWidth: 40,
              height: 38,
              paddingHorizontal: 10,
              borderRadius: theme.radii.md,
              backgroundColor: on ? theme.colors.panel2 : "transparent",
            }}
          >
            {o.icon ? <Icon name={o.icon} size={14} tone={on ? "text" : "muted"} /> : null}
            {!o.icon || on ? (
              <Text size={12.5} weight={700} tone={on ? "text" : "muted"} numberOfLines={1}>
                {o.label}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** A row of the Infos tab and the cards: an icon, then what it says. */
export function IconLine({
  icon,
  children,
  end,
}: {
  icon: IconName;
  children: ReactNode;
  end?: ReactNode;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}>
      <Icon name={icon} size={15} tone="muted" />
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      {end}
    </View>
  );
}
