/**
 * The dispute's small windows, as sheets: share (website share popover: the public link, copy,
 * WhatsApp, and the phone's own share), the appeal (website `AppealDialog`), and the thread's "⋯"
 * menu (website thread menu: personal info visible, how we verify, the store's report).
 */
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Linking, Share, View } from "react-native";

import { Button, Card, Divider, Input, ListRow, Sheet, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { APPEAL_MIN } from "../data";
import { K } from "./bits";

export function ShareSheet({
  open,
  onClose,
  url,
}: {
  open: boolean;
  onClose: () => void;
  url: string;
}) {
  const t = useTranslations("dispute.band");
  const theme = useTheme();
  const [copied, setCopied] = useState(false);
  const close = () => {
    setCopied(false);
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title={t("shareTitle")} testID="dispute-share-sheet">
      <K>{t("shareK")}</K>
      <Text size={13.5} tone="textSoft">
        {t("shareText")}
      </Text>
      <View
        style={{
          minHeight: 44,
          justifyContent: "center",
          paddingHorizontal: 10,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.input,
        }}
      >
        <Text
          face="mono"
          size={12}
          tone="muted"
          selectable
          numberOfLines={2}
          style={{ writingDirection: "ltr" }}
        >
          {url.replace(/^https?:\/\//, "")}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button
            testID="share-copy"
            block
            variant="outline"
            icon={copied ? "check" : "copy"}
            label={copied ? t("copied") : t("copy")}
            onPress={() => {
              Clipboard.setStringAsync(url).then(
                () => setCopied(true),
                () => undefined,
              );
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            testID="share-whatsapp"
            block
            variant="whatsapp"
            icon="whatsapp"
            label={t("whatsapp")}
            onPress={() =>
              void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(url)}`).catch(
                () => undefined,
              )
            }
          />
        </View>
      </View>
      <Button
        testID="share-system"
        block
        variant="secondary"
        icon="share"
        label={t("share")}
        onPress={() => void Share.share({ message: url, url }).catch(() => undefined)}
      />
    </Sheet>
  );
}

export function AppealSheet({
  open,
  onClose,
  onSend,
}: {
  open: boolean;
  onClose: () => void;
  onSend: (text: string) => Promise<void>;
}) {
  const t = useTranslations("dispute.screen.appeal");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("title")}
      testID="dispute-appeal-sheet"
      footer={
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button label={t("cancel")} variant="ghost" size="lg" onPress={onClose} haptic={false} />
          <View style={{ flex: 1 }}>
            <Button
              testID="appeal-send"
              label={t("send")}
              size="lg"
              block
              loading={busy}
              disabled={text.trim().length < APPEAL_MIN}
              onPress={async () => {
                setBusy(true);
                setFailed(false);
                try {
                  await onSend(text.trim());
                  setText("");
                } catch {
                  setFailed(true);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </View>
        </View>
      }
    >
      <Text size={14} tone="textSoft">
        {t("text")}
      </Text>
      <Input
        testID="appeal-text"
        multiline
        value={text}
        onChangeText={setText}
        placeholder={t("placeholder")}
        accessibilityLabel={t("title")}
        style={{ minHeight: 130 }}
      />
      {failed ? (
        <Text size={13} tone="redText" accessibilityRole="alert">
          {t("error")}
        </Text>
      ) : null}
    </Sheet>
  );
}

export function MoreSheet({
  open,
  onClose,
  onPersonal,
  onHow,
  onReport,
}: {
  open: boolean;
  onClose: () => void;
  onPersonal: () => void;
  onHow: () => void;
  /** The store's report (null: no page elsewhere to scan). */
  onReport: (() => void) | null;
}) {
  const t = useTranslations("dispute.thread");
  const run = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("more")} testID="dispute-more-sheet">
      <Card padded={false}>
        <ListRow
          icon="flag"
          title={t("menu.personal")}
          onPress={run(onPersonal)}
          testID="more-personal"
        />
        <Divider inset={44} />
        <ListRow icon="info" title={t("menu.how")} onPress={run(onHow)} testID="more-how" />
        {onReport ? (
          <>
            <Divider inset={44} />
            <ListRow
              icon="search"
              title={t("report")}
              onPress={run(onReport)}
              testID="more-report"
            />
          </>
        ) : null}
      </Card>
    </Sheet>
  );
}
