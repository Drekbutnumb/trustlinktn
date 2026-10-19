import { router, type Href } from "expo-router";
import { type ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";

import { useTheme, type ThemeColors } from "@/theme";

import { tick } from "./haptics";
import { Icon, type IconName } from "./Icon";
import { hitSlopFor } from "./rules";
import { useTabScreen } from "./tab-screen";
import { Text, Title } from "./Text";

export function goBack(fallback: string = "/(tabs)/home"): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as Href);
}

export interface IconButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  variant?: "ghost" | "outline";
  shape?: "square" | "round";
  size?: number;
  iconSize?: number;
  strokeWidth?: number;
  tone?: keyof ThemeColors;
  on?: boolean;
  fill?: boolean;
  count?: number;
  flipRtl?: boolean;
  disabled?: boolean;
  hitSlop?: number;
  testID?: string;
}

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

export interface BackButtonProps {
  label: string;
  onPress?: () => void;
  fallback?: string;
  round?: boolean;
  testID?: string;
}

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

export interface HeaderProps {
  title?: string;
  sub?: ReactNode;
  back?: boolean | (() => void);
  backLabel?: string;
  backTestID?: string;
  fallback?: string;
  backRound?: boolean;
  lead?: ReactNode;
  end?: ReactNode;
  below?: ReactNode;
  titleSize?: number;
  titleLines?: number;
  titleTestID?: string;
  style?: ViewStyle;
  testID?: string;
}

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
