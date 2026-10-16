import { useState, type Ref } from "react";
import { Pressable, TextInput, View, type TextInputProps } from "react-native";

import { useAppLocale } from "@/lib/i18n";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { Icon, type IconName } from "./Icon";
import { hitSlopFor } from "./rules";

/** The clear button is drawn 40 x 40 inside the 46 px box; its touch area is 44 x 44. */
const CLEAR_SIZE = 40;
const CLEAR_SLOP = hitSlopFor(CLEAR_SIZE, CLEAR_SIZE);

export interface SearchFieldProps extends Omit<
  TextInputProps,
  "value" | "onChangeText" | "style" | "placeholder"
> {
  ref?: Ref<TextInput>;
  value: string;
  onChangeText: (q: string) => void;
  placeholder: string;
  /** The clear button's accessible name (the website's "Fermer" / "Effacer"). */
  clearLabel: string;
  /** The leading icon (a magnifier by default). */
  icon?: IconName;
}

/** A search box: the leading magnifier, the words typed, a clear button once there is text. */
export function SearchField({
  ref,
  value,
  onChangeText,
  placeholder,
  clearLabel,
  icon = "search",
  accessibilityLabel,
  onFocus,
  onBlur,
  ...rest
}: SearchFieldProps) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        height: 46,
        paddingStart: 12,
        paddingEnd: 4,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderColor: focused ? t.colors.lineHi : t.colors.line,
        backgroundColor: t.colors.input,
      }}
    >
      <Icon name={icon} size={16} strokeWidth={2.2} tone="muted" />
      <TextInput
        ref={ref}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        accessibilityLabel={accessibilityLabel ?? placeholder}
        placeholderTextColor={t.colors.faint}
        selectionColor={t.colors.red}
        returnKeyType="search"
        autoCorrect={false}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={{
          flex: 1,
          minWidth: 0,
          height: 44,
          color: t.colors.text,
          fontFamily: fontFamily("sans", 400, rtl),
          fontSize: 15,
          textAlign: rtl ? "right" : "left",
        }}
        {...rest}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          onPress={() => onChangeText("")}
          hitSlop={CLEAR_SLOP}
          style={{
            width: CLEAR_SIZE,
            height: CLEAR_SIZE,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="close" size={15} tone="muted" />
        </Pressable>
      ) : null}
    </View>
  );
}
