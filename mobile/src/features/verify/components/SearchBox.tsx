import * as Clipboard from "expo-clipboard";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Pressable, TextInput, View } from "react-native";

import { Button, Icon, Text, useToast } from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { useMe, useReference } from "@/lib/api";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { formatPhoneInput } from "@/lib/scan";
import { makeStyles, useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import {
  SAMPLES,
  SUGGEST_CLOSE_MS,
  detectedPlatform,
  pastedText,
  suggest,
  targetOf,
  type RecentStore,
  type Suggestion,
} from "../data";
import { Suggestions } from "./Suggestions";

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
 * `+216 XX XXX XXX` while typed, as on the website's paste box. While the box has the focus, the
 * suggestion list opens under it (VÉRIFIER, a delivery company, PAS ICI, the reader's own store
 * checks, ASTUCE); a tap runs a line.
 */
export function SearchBox({
  value,
  onChange,
  onRun,
  onPickStore,
  onCompany,
  recent,
  busy,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Run a check of this text (the box already shows it). */
  onRun: (text: string) => void;
  /** A store of the reader's checks was picked: check it again. */
  onPickStore: (url: string) => void;
  /** A delivery company named in words was picked: its public page. */
  onCompany: (code: string) => void;
  /** The reader's own store checks (followed first, never a number). */
  recent: readonly RecentStore[];
  busy: boolean;
  /** The box, for "Nouveau scan" and "Coller l'adresse de la page" (they focus it). */
  inputRef?: RefObject<TextInput | null>;
}) {
  const t = useTranslations("verify.search");
  const tApp = useTranslations("app.verify");
  const tDetected = useTranslations("scanner.detected");
  const s = useStyles();
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const toast = useToast();
  // the guide "Premiers pas" lights the box up ("Vérifier avant de payer")
  const anchor = useGuideAnchor("check-box");
  const { me } = useMe();
  const reference = useReference();
  const ownRef = useRef<TextInput>(null);
  const input = inputRef ?? ownRef;
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const platform = detectedPlatform(value);

  const carriers = reference.data?.carriers;
  const list = useMemo(() => suggest(value, recent, carriers ?? []), [value, recent, carriers]);
  const shown = open && !busy && list.groups.length > 0;

  useEffect(
    () => () => {
      if (closing.current) clearTimeout(closing.current);
    },
    [],
  );

  const run = (text: string) => {
    if (busy || !text.trim()) return;
    setOpen(false);
    input.current?.blur();
    onRun(text);
  };

  const choose = (choice: Suggestion) => {
    setOpen(false);
    input.current?.blur();
    if (choice.group === "check") run(value);
    else if (choice.group === "company") onCompany(choice.code);
    else onPickStore(choice.store.url);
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
    <View {...anchor} style={{ gap: 10 }} accessibilityLabel={t("aria")}>
      <View style={s.ring}>
        <View style={[s.box, { borderColor: focused ? theme.colors.red : theme.colors.redLine }]}>
          <View style={s.row}>
            <Icon name="search" size={20} tone="redText" strokeWidth={2.2} />
            <TextInput
              ref={input}
              testID="verify-input"
              value={value}
              onChangeText={(next) => {
                onChange(formatPhoneInput(next, value));
                setOpen(true);
              }}
              onSubmitEditing={() => run(value)}
              onFocus={() => {
                if (closing.current) clearTimeout(closing.current);
                setFocused(true);
                setOpen(true);
              }}
              onBlur={() => {
                setFocused(false);
                // a tap on a line lands before the list goes (the browser preview blurs first)
                closing.current = setTimeout(() => setOpen(false), SUGGEST_CLOSE_MS);
              }}
              placeholder={t("placeholder")}
              placeholderTextColor={theme.colors.faint}
              selectionColor={theme.colors.red}
              accessibilityLabel={t("label")}
              aria-expanded={shown}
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

      {shown ? (
        <Suggestions list={list} store={me?.verified_store ?? false} onChoose={choose} />
      ) : null}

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
