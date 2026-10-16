import { useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import { Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { CODE_LENGTH } from "../../web/components/window/data";
import { digitsOf } from "../../web/components/window/view";

const BOXES = Array.from({ length: CODE_LENGTH }, (_, index) => index);

export interface CodeBoxesProps {
  value: string;
  onChange: (value: string) => void;
  /** The sixth digit is in: the parent confirms. */
  onComplete: (value: string) => void;
  readOnly?: boolean;
  invalid?: boolean;
}

/**
 * The six boxes of the e-mail code (drawing `ob-boxes`), on the phone: one real field under the
 * six boxes (the numeric keyboard, the code from the mail app pasted or proposed by the keyboard
 * fills every box), the box to type in next lit. The parent sends the code at the sixth digit.
 * Digits always read left to right.
 */
export function CodeBoxes({ value, onChange, onComplete, readOnly = false, invalid = false }: CodeBoxesProps) {
  const t = useTheme();
  const tr = useTranslations("setup.window.mail");
  const input = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const current = Math.min(value.length, CODE_LENGTH - 1);

  return (
    <Pressable
      accessibilityLabel={tr("group")}
      onPress={() => input.current?.focus()}
      style={{ direction: "ltr" } as object}
    >
      <View style={{ flexDirection: "row", gap: 8, justifyContent: "center" }}>
        {BOXES.map((index) => {
          const digit = value[index] ?? "";
          const active = focused && !readOnly && index === current;
          return (
            <View
              key={index}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{
                flex: 1,
                maxWidth: 52,
                height: 58,
                borderRadius: t.radii.tile,
                borderWidth: active ? 2 : 1,
                borderColor: invalid ? t.colors.redText : active ? t.colors.stepBlue : digit ? t.colors.lineHi : t.colors.line,
                backgroundColor: t.colors.input,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text face="mono" weight={700} size={24} tone={readOnly ? "muted" : "text"}>
                {digit}
              </Text>
            </View>
          );
        })}
      </View>
      <TextInput
        ref={input}
        testID="email-code-input"
        value={value}
        editable={!readOnly}
        onChangeText={(raw) => {
          const digits = digitsOf(raw, CODE_LENGTH);
          onChange(digits);
          if (digits.length === CODE_LENGTH && digits !== value) onComplete(digits);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        inputMode="numeric"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={CODE_LENGTH}
        caretHidden
        accessibilityLabel={tr("group")}
        selectionColor="transparent"
        style={{
          position: "absolute",
          top: 0,
          start: 0,
          end: 0,
          bottom: 0,
          opacity: 0.02,
          color: "transparent",
          fontSize: 1,
        }}
      />
    </Pressable>
  );
}
