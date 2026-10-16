/**
 * Small pieces of the delivery screens (website: delivery/components/parts.tsx): the tier of a
 * company's claims, its delivery facts as a grid (or "not enough data yet"), masked public text
 * and a section with its small label.
 */
import type { ReactNode } from "react";
import { View } from "react-native";

import { Label, Text, TierChip } from "@/components/ui";
import type { Segment } from "@/lib/masked-text";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { inRows, statCells } from "../logic";
import type { CompanyClaims, CompanyStats } from "../web/api";
import type { StatCell } from "../web/data";
import { tierOf } from "../web/rules";

/** The tier of a company's claims (the evidence state), as the level map's filled chip. */
export function ClaimsTier({ claims }: { claims: CompanyClaims }) {
  return <TierChip tier={tierOf(claims)} size="sm" />;
}

/** One value of the stats, written for its kind (a count, a share, days), "—" when unknown. */
export function useStatText(): (cell: StatCell, stats: CompanyStats) => string {
  const format = useFormatter();
  const t = useTranslations("delivery.stats");
  return (cell, stats) => {
    const value = cell.value(stats);
    if (value === null || value === undefined) return "—";
    if (cell.format === "percent") return format.number(value, { style: "percent" });
    if (cell.format === "days") {
      return t("days", { days: format.number(value, { maximumFractionDigits: 1 }) });
    }
    return format.number(value);
  };
}

/**
 * The delivery facts of a company, from orders the buyers confirmed: a grid (two cells on a list
 * card, six on a company), or the "not enough data yet" line while too few orders from too few
 * stores exist (`enough_data`).
 */
export function StatsGrid({ stats, compact = false }: { stats: CompanyStats; compact?: boolean }) {
  const t = useTranslations("delivery.stats");
  const theme = useTheme();
  const text = useStatText();
  if (!stats.enough_data) {
    return (
      <View
        testID="delivery-few-data"
        style={{
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: theme.colors.lineHi,
        }}
      >
        <Text size={13} tone="muted" lineHeight={19}>
          {compact ? t("fewShort") : t("few")}
        </Text>
      </View>
    );
  }
  const columns = compact ? 2 : 3;
  return (
    <View
      style={{
        gap: 1,
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: theme.colors.line2,
        backgroundColor: theme.colors.line2,
        overflow: "hidden",
      }}
    >
      {inRows(statCells(compact), columns).map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: 1 }}>
          {row.map((cell) => (
            <View
              key={cell.key}
              style={{
                flex: 1,
                minWidth: 0,
                paddingHorizontal: 10,
                paddingVertical: 9,
                backgroundColor: theme.colors.bg,
              }}
            >
              <Text size={12} tone="muted" numberOfLines={1}>
                {t(cell.key)}
              </Text>
              <Text face="mono" size={15} weight={700}>
                {text(cell, stats)}
              </Text>
            </View>
          ))}
          {/* a short last row keeps its cells the size of the others */}
          {Array.from({ length: columns - row.length }, (_, i) => (
            <View key={`pad-${i}`} style={{ flex: 1, backgroundColor: theme.colors.bg }} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** Masked public text: plain parts as text, each hidden part a bar nobody sees through. */
export function Masked({ segments, size = 14.5 }: { segments: Segment[]; size?: number }) {
  const t = useTranslations("delivery.mask");
  const theme = useTheme();
  return (
    <Text size={size} weight={600} lineHeight={size * 1.4}>
      {segments.map((s, i) =>
        s.kind === "text" ? (
          s.text
        ) : (
          <Text
            key={i}
            accessibilityLabel={t(s.what)}
            style={{ backgroundColor: theme.colors.mask, color: theme.colors.mask }}
          >
            {" ".repeat(11)}
          </Text>
        ),
      )}
    </Text>
  );
}

/** A section of the company's screen: its small label and a rule, an extra at the end, its body. */
export function Section({
  label,
  extra,
  children,
  testID,
}: {
  label: string;
  extra?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: 10 }} testID={testID}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 28 }}>
        <Label accessibilityRole="header">{label}</Label>
        <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line2 }} />
        {extra}
      </View>
      {children}
    </View>
  );
}
