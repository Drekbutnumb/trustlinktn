/**
 * The top of a pushed screen, once for the whole app: the icon button (44 px tap target), the back
 * arrow (the website's bordered back link, mirrored in Arabic) and the header row (back, an
 * optional lead, the title with its crumb, actions at the end, something under it).
 */
import { router, type Href } from "expo-router";
import { type ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";

import { useTheme, type ThemeColors } from "@/theme";

import { tick } from "./haptics";
import { Icon, type IconName } from "./Icon";
import { hitSlopFor } from "./rules";
import { useTabScreen } from "./tab-screen";
import { Text, Title } from "./Text";

/** Back where the reader came from, or to `fallback` when the screen was opened from a link. */
export function goBack(fallback: string = "/(tabs)/home"): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as Href);
}

/* ---------------------------------------------------------------- IconButton */

export interface IconButtonProps {
  icon: IconName;
  /** Its accessible name (the icon has no words). */
  label: string;
  onPress: () => void;
  /** `ghost` (no border, the default) or `outline` (a line border, the website's icon buttons). */
  variant?: "ghost" | "outline";
  /** `square` (radius md) or `round`. */
  shape?: "square" | "round";
  /** The box in px (44 = the tap target). */
  size?: number;
  iconSize?: number;
  strokeWidth?: number;
  /** The icon's colour token; default `text`, `red` when `on`. */
  tone?: keyof ThemeColors;
  /**
   * A toggle (a saved bookmark): given (`true` or `false`), the button is a toggle, says whether it
   * is on, and ticks under the finger when pressed; on = the icon in red.
   */
  on?: boolean;
  /** The icon filled (a saved bookmark). */
  fill?: boolean;
  /** A red count in the corner (the basket). */
  count?: number;
  /** Mirror the icon in Arabic; arrows and chevrons mirror by themselves (see `Icon`). */
  flipRtl?: boolean;
  disabled?: boolean;
  /** The finger's reach around it; by default what a smaller `size` lacks to reach 44 px. */
  hitSlop?: number;
  testID?: string;
}

/** An icon alone on a button (back, share, search, copy, call), with an optional count. */
export function IconButton({
  icon,
  label,
  onPress,
  variant = "ghost",
  shape = "square",
  size = 44,
  iconSize = 18,
  strokeWidth,
  tone,
  on,
  fill = false,
  count,
  flipRtl,
  disabled,
  hitSlop,
  testID,
}: IconButtonProps) {
  const t = useTheme();
  const toggle = on !== undefined;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-selected={on}
      aria-disabled={!!disabled}
      disabled={disabled}
      onPress={() => {
        if (toggle) tick();
        onPress();
      }}
      hitSlop={hitSlop ?? hitSlopFor(size, size)}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: shape === "round" ? size / 2 : t.radii.md,
        borderWidth: variant === "outline" ? 1 : 0,
        borderColor: t.colors.line,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? t.colors.panel2 : "transparent",
        opacity: disabled ? 0.5 : 1,
      })}
    >
      <Icon
        name={icon}
        size={iconSize}
        strokeWidth={strokeWidth}
        tone={tone ?? (on ? "red" : "text")}
        fill={fill}
        flipRtl={flipRtl}
      />
      {count ? (
        <View
          style={{
            position: "absolute",
            top: 4,
            end: 2,
            minWidth: 18,
            height: 18,
            borderRadius: 9,
            paddingHorizontal: 4,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: t.colors.red,
          }}
        >
          <Text face="mono" size={10.5} weight={700} tone="onRed" lineHeight={14}>
            {count > 99 ? "99+" : String(count)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/* ---------------------------------------------------------------- BackButton */

export interface BackButtonProps {
  /** Its accessible name (the website's "Retour"). */
  label: string;
  /** Somewhere else than back (a step of a flow); default: back, else `fallback`. */
  onPress?: () => void;
  /** Where to go when there is nothing to go back to (a screen opened from a link). */
  fallback?: string;
  /** Round (the Messages screens, as on the website) instead of square. */
  round?: boolean;
  testID?: string;
}

/** The back arrow of a pushed screen: 44 px, a line border, mirrored in Arabic. */
export function BackButton({
  label,
  onPress,
  fallback,
  round = false,
  testID = "back",
}: BackButtonProps) {
  return (
    <IconButton
      icon="arrowLeft"
      label={label}
      onPress={onPress ?? (() => goBack(fallback))}
      variant="outline"
      shape={round ? "round" : "square"}
      iconSize={17}
      flipRtl
      testID={testID}
    />
  );
}

/* ---------------------------------------------------------------- Header */

export interface HeaderProps {
  title?: string;
  /** A line under the title (the crumb "Mes litiges · Chic Store"), or any node. */
  sub?: ReactNode;
  /** A back arrow: `true` goes back (or to `fallback`), a function goes there. */
  back?: boolean | (() => void);
  backLabel?: string;
  backTestID?: string;
  fallback?: string;
  /** A round back arrow (Messages). */
  backRound?: boolean;
  /** Between the back arrow and the title (a logo, an icon). */
  lead?: ReactNode;
  /** At the end of the title row (actions, a count). */
  end?: ReactNode;
  /** Under the row (a state chip, filters). */
  below?: ReactNode;
  titleSize?: number;
  /** Lines the title may take (0 = as many as it needs). */
  titleLines?: number;
  titleTestID?: string;
  style?: ViewStyle;
  testID?: string;
}

/**
 * The header row of a pushed screen: back, lead, the title and its crumb, actions, then `below`.
 * Shown as a tab of the bottom bar (the Marché), a plain `back` has nowhere to go: the row is a
 * tab's instead, no back arrow and the tab's title actions (assistant, bell) after its own.
 */
export function Header({
  title,
  sub,
  back,
  backLabel = "back",
  backTestID,
  fallback,
  backRound = false,
  lead,
  end,
  below,
  titleSize = 26,
  titleLines = 1,
  titleTestID,
  style,
  testID,
}: HeaderProps) {
  const tab = useTabScreen();
  // a pushed screen's plain "back" shown as a tab: the tab's row (a function stays: a flow's step)
  const asTab = tab !== null && back === true;
  const showBack = !!back && !asTab;
  const actions =
    asTab && tab.actions ? (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {end}
        {tab.actions}
      </View>
    ) : (
      end
    );
  return (
    <View style={[{ gap: 6 }, style]} testID={testID}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {showBack ? (
          <BackButton
            label={backLabel}
            onPress={typeof back === "function" ? back : undefined}
            fallback={fallback}
            round={backRound}
            testID={backTestID}
          />
        ) : null}
        {lead}
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          {title ? (
            <Title
              size={titleSize}
              accessibilityRole="header"
              numberOfLines={titleLines || undefined}
              testID={titleTestID}
            >
              {title}
            </Title>
          ) : null}
          {typeof sub === "string" ? (
            <Text size={13} tone="muted" numberOfLines={1}>
              {sub}
            </Text>
          ) : (
            sub
          )}
        </View>
        {actions}
      </View>
      {below}
    </View>
  );
}
