import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { View } from "react-native";

import { Button, Input, Text, useToast } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

import {
  cardAnswer,
  cardAnswerTone,
  cardCheckFailure,
  cardCheckValue,
  type CardAnswer,
} from "../logic";
import { checkTrustCard } from "../web/api";
import { type CheckedLookalike, checkedLookalikeName } from "../web/rules";
import { Block, Notice } from "./parts";

export function CardCheck({ slug, onGone }: { slug: string; onGone: () => void }) {
  const t = useTranslations("publicLinks.card");
  const tApp = useTranslations("app.publicLinks");
  const toast = useToast();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<CardAnswer | null>(null);
  const [alike, setAlike] = useState<CheckedLookalike | null>(null);

  const submit = async (raw: string = value) => {
    if (busy) return;
    const typed = cardCheckValue(raw);
    if (typed === null) {
      setAnswer("unreadable");
      return;
    }
    setBusy(true);
    setAnswer(null);
    setAlike(null);
    try {
      const { match, lookalike } = await checkTrustCard(slug, typed);
      setAlike(match === false ? (lookalike ?? null) : null);
      setAnswer(cardAnswer(match));
    } catch (e) {
      const failure = cardCheckFailure(e);
      if (failure === "gone") onGone();
      else setAnswer(failure);
    } finally {
      setBusy(false);
    }
  };

  const paste = async () => {
    const text = (await Clipboard.getStringAsync().catch(() => "")).trim();
    if (!text) {
      toast.show(tApp("clipboardEmpty"), "info");
      return;
    }
    setValue(text);
    setAnswer(null);
  };

  return (
    <Block k={t("checkK")} accent="redLine" testID="card-check">
      <Text size={14} lineHeight={21} tone="textSoft">
        {t("checkText")}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Input
            mono
            value={value}
            maxLength={2048}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
            returnKeyType="search"
            accessibilityLabel={t("checkLabel")}
            placeholder={t("checkPlaceholder")}
            onChangeText={(next) => {
              setValue(next);
              if (answer) setAnswer(null);
            }}
            onSubmitEditing={() => void submit()}
            testID="card-check-input"
          />
        </View>
        <Button
          label={tApp("paste")}
          icon="clipboard"
          variant="outline"
          size="lg"
          haptic={false}
          onPress={() => void paste()}
          testID="card-check-paste"
        />
      </View>
      <Button
        label={t("check")}
        size="lg"
        block
        loading={busy}
        disabled={busy}
        onPress={() => void submit()}
        testID="card-check-go"
      />
      {answer ? (
        <Notice tone={cardAnswerTone(answer)} testID={`card-check-${answer}`}>
          {answer === "noMatch" && alike
            ? `${t(answer)} ${t("lookalike", {
                name: checkedLookalikeName(alike),
                tag: t(alike.verification_kind === "native" ? "lookalikeTagHere" : "lookalikeTag"),
              })}`
            : t(answer)}
        </Notice>
      ) : null}
    </Block>
  );
}
