import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { Linking, Platform, Share, View } from "react-native";

import { Button, Sheet, Text } from "@/components/ui";
import { webOrigin } from "@/lib/config";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { shareStore } from "../api";
import { COPIED_MS, linkMeta, shareLinkOf, whatsappShareHref } from "../data";

/**
 * "Partager le rapport" (website ShareCard, drawing: the share popover of the report header) as a
 * sheet: the card the link shows (the store, its evidence state and its facts), "WhatsApp", "Copier
 * le lien", the phone's own share sheet, and the note. The link is the store's short code
 * (`POST /lookup/store/share` -> `/check/s/<code>`, the neutral preview), asked once the first time
 * the sheet opens; a store with nothing public yet shares its report's address instead. Stores
 * only: a number's report is never shared.
 */
export function ShareSheet({
  open,
  onClose,
  input,
  initials,
  name,
  level,
  facts,
}: {
  open: boolean;
  onClose: () => void;
  /** The store link the report was made from. */
  input: string;
  initials: string;
  name: string;
  /** The evidence state's short name ("Corroborés"). */
  level: string;
  /** The facts line of the card ("3 signalements examinés · 0 réponse"). */
  facts: string;
}) {
  const t = useTranslations("verify.share");
  const report = useTranslations("verify.report");
  const tApp = useTranslations("app.verify.share");
  const theme = useTheme();
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The short code, once per report, the first time the sheet opens.
  useEffect(() => {
    if (!open || link) return;
    let alive = true;
    shareStore(input)
      .then(
        (shared) => shared.url,
        () => null,
      )
      .then((url) => {
        if (alive) setLink(shareLinkOf(url, input, webOrigin()));
      });
    return () => {
      alive = false;
    };
  }, [open, link, input]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const message = t("message", { name, level, facts, link: link ?? "" });
  const meta = linkMeta(link);

  const copy = async () => {
    if (!link) return;
    await Clipboard.setStringAsync(link).catch(() => undefined);
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPIED_MS);
  };

  const more = async () => {
    if (!link) return;
    const line = `${name} · ${level}\n${facts}`;
    try {
      await Share.share(
        Platform.OS === "ios"
          ? { message: line, url: link, title: name }
          : { message: message, title: name },
      );
    } catch {
      // no share sheet (the browser preview): the link goes to the clipboard instead
      await copy();
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("aria")} testID="share-card">
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          padding: 12,
          borderWidth: 1,
          borderColor: theme.colors.line,
          borderRadius: theme.radii.md,
          backgroundColor: theme.colors.panel2,
        }}
      >
        <View
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={{
            width: 40,
            height: 40,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: theme.radii.sm,
            backgroundColor: theme.colors.panel,
            borderWidth: 1,
            borderColor: theme.colors.line,
          }}
        >
          <Text face="display" weight={700} size={14}>
            {initials}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text size={13.5} weight={700} numberOfLines={1}>
            {`${name} · ${level}`}
          </Text>
          <Text size={12} tone="muted">
            {facts}
          </Text>
          <Text face="mono" size={11.5} tone="faint" numberOfLines={1} testID="share-link">
            {meta ? t("meta", { link: meta }) : t("making")}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button
          testID="share-whatsapp"
          label={t("whatsapp")}
          icon="whatsapp"
          variant="whatsapp"
          size="lg"
          disabled={!link}
          onPress={() => void Linking.openURL(whatsappShareHref(message)).catch(() => undefined)}
          style={{ flex: 1 }}
        />
        <Button
          testID="share-copy"
          label={copied ? report("copied") : t("copy")}
          icon={copied ? "check" : "copy"}
          variant="outline"
          size="lg"
          disabled={!link}
          onPress={() => void copy()}
          style={{ flex: 1 }}
        />
      </View>
      <Button
        label={tApp("more")}
        icon="share"
        variant="subtle"
        size="md"
        block
        disabled={!link}
        onPress={() => void more()}
      />
      <Text size={12} tone="faint" lineHeight={18}>
        {t("note")}
      </Text>
    </Sheet>
  );
}
