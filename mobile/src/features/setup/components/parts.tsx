/**
 * Small pieces the new-store screen shares (website setup.module.css looks + steps/parts.tsx):
 * the store's tint as a context, the line under a field and under a refused one, the store's
 * logo, a dashed notice, the governorate sheet. The kicker, the pills, the status chip and the
 * seal come from the kit and the brand pieces.
 */
import { Image } from "expo-image";
import { createContext, useContext, type ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";

import { Icon, Kicker, Pill, Sheet, Text, type IconName } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { absUrl, stepErrorKey, tintColors, type TintColors } from "../logic";
import { initialsOf, labelOf } from "../web/data";
import type { StoreReference } from "../web/api";

/* ---------------------------------------------------------------- the tint */

const TintContext = createContext<TintColors | null>(null);

/** The store's tint for everything under it (the page's `--st` / `--stx`). */
export function TintProvider({
  tint,
  children,
}: {
  tint: string | null | undefined;
  children: ReactNode;
}) {
  const t = useTheme();
  const value = tintColors(tint, t.colors as unknown as Record<string, string>, t.mode);
  return <TintContext.Provider value={value}>{children}</TintContext.Provider>;
}

export function useTint(): TintColors {
  const t = useTheme();
  const own = useContext(TintContext);
  return own ?? tintColors(null, t.colors as unknown as Record<string, string>, t.mode);
}

/* ---------------------------------------------------------------- text bits */

/** A quiet line under a field. */
export function Note({
  children,
  tone = "faint",
}: {
  children: ReactNode;
  tone?: keyof ThemeColors;
}) {
  return (
    <Text size={12.5} tone={tone} lineHeight={18}>
      {children}
    </Text>
  );
}

/** The line under a field the server (or a hint) refused (`setup.steps.errors.<code>`). */
export function FieldError({ code, max }: { code: string | null | undefined; max?: number }) {
  const t = useTranslations("setup.steps.errors");
  if (!code) return null;
  return (
    <Text size={12.5} weight={600} tone="redText" accessibilityRole="alert" lineHeight={18}>
      {t(stepErrorKey(code), { max: max ?? 0 })}
    </Text>
  );
}

/* ---------------------------------------------------------------- pills and chips */

/** A grey bar where the page will show something not written yet (drawing `.skeleton`). */
export function Bar({ width, height = 8 }: { width: ViewStyle["width"]; height?: number }) {
  const t = useTheme();
  return <View style={{ width, height, borderRadius: 4, backgroundColor: t.colors.line2 }} />;
}

/** A dashed notice with an icon (drawing `.ob-warn`): warn by default. */
export function Notice({
  icon,
  tone = "warnText",
  dashed = true,
  children,
}: {
  icon: IconName;
  tone?: keyof ThemeColors;
  dashed?: boolean;
  children: ReactNode;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 11,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: t.radii.strip,
        borderWidth: dashed ? 1.5 : 1,
        borderStyle: dashed ? "dashed" : "solid",
        borderColor: tone === "muted" ? t.colors.line2 : t.colors[tone],
      }}
    >
      <View style={{ paddingTop: 2 }}>
        <Icon name={icon} size={17} tone={tone} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>{children}</View>
    </View>
  );
}

/* ---------------------------------------------------------------- the store's logo */

/** The store's logo, or its initials on its deep tint (drawing `logoSm`, `avMock`). */
export function StoreLogo({
  name,
  url,
  size = 38,
  round = false,
}: {
  name: string;
  url: string | null | undefined;
  size?: number;
  round?: boolean;
}) {
  const t = useTheme();
  const tint = useTint();
  const src = absUrl(url);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: round ? size / 2 : t.radii.tile,
        backgroundColor: tint.st,
        borderWidth: round ? 3 : 0,
        borderColor: t.colors.paper,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {src ? (
        <Image source={{ uri: src }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
      ) : (
        <Text face="display" weight={700} size={Math.round(size * 0.34)} tone="onRed">
          {initialsOf(name)}
        </Text>
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- the governorates */

/**
 * The 24 governorates as pills in a sheet (the website opens them under a button): one tap picks
 * and closes. Used for the shop's governorate and for "Vous expédiez depuis".
 */
export function GovernorateSheet({
  open,
  title,
  reference,
  value,
  onPick,
  onClose,
}: {
  open: boolean;
  title: string;
  reference: StoreReference;
  value: string | null;
  onPick: (code: string) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  return (
    <Sheet open={open} onClose={onClose} title={title} testID="governorate-sheet">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {reference.governorates.map((gov) => (
          <Pill
            role="checkbox"
            key={gov.code}
            testID={`gov-${gov.code}`}
            label={labelOf(gov.name, locale)}
            on={value === gov.code}
            onPress={() => {
              onPick(gov.code);
              onClose();
            }}
          />
        ))}
      </View>
    </Sheet>
  );
}

/** A button that looks like a field (drawing `.sp-in` with a pin): opens a picker. */
export function PickerField({
  label,
  value,
  placeholder,
  icon = "mapPin",
  onPress,
  accessibilityLabel,
  testID,
}: {
  label?: string;
  value: string;
  placeholder: string;
  icon?: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label ? <Kicker>{label}</Kicker> : null}
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          minHeight: 46,
          paddingHorizontal: 12,
          borderRadius: t.radii.md,
          borderWidth: 1,
          borderColor: pressed ? t.colors.lineHi : t.colors.line,
          backgroundColor: t.colors.input,
        })}
      >
        <Icon name={icon} size={14} tone="muted" />
        <Text style={{ flex: 1 }} numberOfLines={1} tone={value ? "text" : "faint"}>
          {value || placeholder}
        </Text>
        <Icon name="chevronDown" size={14} tone="muted" />
      </Pressable>
    </View>
  );
}
