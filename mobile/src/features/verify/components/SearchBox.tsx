import * as Clipboard from "expo-clipboard";
import { useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import { Button, Icon, Text, useToast } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { makeStyles, useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { SAMPLES, detectedPlatform, pastedText, targetOf } from "../data";
import { formatPhoneInput } from "../detect";

const useStyles = makeStyles((t) => ({
  ring: { borderRadius: t.radii.xl + 4, borderWidth: 4, borderColor: t.colors.accBg },
  box: {
    borderRadius: t.radii.xl,
    borderWidth: 1,
    backgroundColor: t.colors.input,
    padding: 8,
    paddingTop: 4,
    gap: 6,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  sample: {
    minHeight: 36,
    paddingHorizontal: 12,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: t.colors.line,
    borderRadius: t.radii.sm,
  },
}));

/**
 * The scan box (drawing "1 · the search", hero size): a store link or a number, typed or pasted.
 * "Coller" reads the phone's clipboard with the website's rule (a link or a number is checked at
 * once; anything else stays in the box, words are not checked here). Numbers are formatted
 * `+216 XX XXX XXX` while typed, as on the website's paste box.
 */
export function SearchBox({
  value,
  onChange,
  onRun,
  busy,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Run a check of this text (the box already shows it). */
  onRun: (text: string) => void;
  busy: boolean;
}) {
  const t = useTranslations("verify.search");
  const tApp = useTranslations("app.verify");
  const tDetected = useTranslations("scanner.detected");
  const s = useStyles();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const toast = useToast();
  const input = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const platform = detectedPlatform(value);

  const run = (text: string) => {
    if (busy || !text.trim()) return;
    input.current?.blur();
    onRun(text);
  };

  const paste = async () => {
    const raw = await Clipboard.getStringAsync().catch(() => "");
    if (!raw.trim()) {
      toast.show(tApp("clipboardEmpty"));
      return;
    }
    const text = pastedText(raw);
    onChange(text);
    const target = targetOf(text);
    if (target && target !== "words") run(text);
  };

  return (
    <View style={{ gap: 10 }} accessibilityLabel={t("aria")}>
      <View style={s.ring}>
        <View style={[s.box, { borderColor: focused ? theme.colors.red : theme.colors.redLine }]}>
          <View style={s.row}>
            <Icon name="search" size={20} tone="redText" strokeWidth={2.2} />
            <TextInput
              ref={input}
              testID="verify-input"
              value={value}
              onChangeText={(next) => onChange(formatPhoneInput(next, value))}
              onSubmitEditing={() => run(value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={t("placeholder")}
              placeholderTextColor={theme.colors.faint}
              selectionColor={theme.colors.red}
              accessibilityLabel={t("label")}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              spellCheck={false}
              returnKeyType="search"
              style={{
                flex: 1,
                minHeight: 52,
                paddingVertical: 8,
                color: theme.colors.text,
                fontFamily: fontFamily("mono", 400, false),
                fontSize: 15,
                textAlign: rtl ? "right" : "left",
              }}
            />
            {value ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tApp("clear")}
                onPress={() => {
                  onChange("");
                  input.current?.focus();
                }}
                hitSlop={8}
                style={{ width: 36, height: 44, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="close" size={16} tone="muted" />
              </Pressable>
            ) : null}
          </View>
          <View style={s.row}>
            <Button
              testID="verify-paste"
              label={t("paste")}
              icon="clipboard"
              variant="outline"
              size="lg"
              onPress={() => void paste()}
              disabled={busy}
            />
            <View style={{ flex: 1 }} />
            <Button
              testID="verify-run"
              label={t("check")}
              variant="secondary"
              size="lg"
              loading={busy}
              disabled={!value.trim()}
              onPress={() => run(value)}
              style={{ minWidth: 120 }}
            />
          </View>
        </View>
      </View>

      {platform ? (
        <Text size={13} tone="muted" testID="verify-detected">
          {tDetected("label", { platform: tDetected(`kinds.${platform}`) })}
        </Text>
      ) : null}
      <Text size={13} tone="muted">
        {t("help")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Text size={13} tone="muted">
          {t("try")}
        </Text>
        {SAMPLES.map((sample) => (
          <Pressable
            key={sample.key}
            testID={`verify-sample-${sample.key}`}
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              onChange(sample.value);
              run(sample.value);
            }}
            style={({ pressed }) => [
              s.sample,
              pressed ? { backgroundColor: theme.colors.panel2 } : null,
            ]}
          >
            <Text size={12.5} weight={700}>
              {t(`samples.${sample.key}`)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
