/**
 * The dispute's small windows, as sheets: share (website share popover: the public link, copy,
 * WhatsApp, the phone's own share, and "Dans une communauté"), the appeal (website `AppealDialog`),
 * and the thread's "⋯" menu (website thread menu: copy the link, a visible personal detail, how we
 * verify, the store's report).
 */
import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, Share, View } from "react-native";

import { Button, Card, Divider, Icon, Input, ListRow, Sheet, Text, tick } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { APPEAL_MIN } from "../data";
import { K } from "./bits";

/** "Dans une communauté" (website band share popup): where it goes, and whose voice the post has. */
export interface CommunityShare {
  /** The home's community composer on this dispute, or signing in first. */
  onOpen: () => void;
  /** A party posts under her own nickname ("on saura que c'est le vôtre"). */
  party: boolean;
}

export function ShareSheet({
  open,
  onClose,
  url,
  community,
}: {
  open: boolean;
  onClose: () => void;
  url: string;
  /** Null: not offered. */
  community: CommunityShare | null;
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
      {community ? (
        <Pressable
          testID="dispute-share-community"
          accessibilityRole="link"
          onPress={() => {
            tick();
            close();
            community.onOpen();
          }}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 52,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
            backgroundColor: pressed ? theme.colors.panel2 : "transparent",
          })}
        >
          <Icon name="users" size={17} tone="redText" strokeWidth={2.2} />
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text size={14} weight={700}>
              {t("community")}
            </Text>
            <Text size={12} tone="muted">
              {community.party ? t("communityMine") : t("communityNote")}
            </Text>
          </View>
          <Icon name="chevronRight" size={14} tone="muted" strokeWidth={2.6} />
        </Pressable>
      ) : null}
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

/**
 * The thread's "⋯" menu (website `ThreadMenu`): "Copier le lien" (the public link, or the parties'
 * own page of a private claim), "Signaler une info personnelle visible" (public disputes only),
 * "Comment on vérifie", and the store's report when it has a page elsewhere.
 */
export function MoreSheet({
  open,
  onClose,
  copyUrl,
  onPersonal,
  onHow,
  onReport,
}: {
  open: boolean;
  onClose: () => void;
  /** The link "Copier le lien" copies (null: not offered). */
  copyUrl: string | null;
  /** The ticket window on this public dispute (null: not offered, e.g. a private claim). */
  onPersonal: (() => void) | null;
  onHow: () => void;
  /** The store's report (null: no page elsewhere to scan). */
  onReport: (() => void) | null;
}) {
  const t = useTranslations("dispute.thread");
  const tb = useTranslations("dispute.band");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const close = () => {
    setCopied(false);
    onClose();
  };
  const run = (action: () => void) => () => {
    close();
    action();
  };
  const copy = () => {
    if (!copyUrl) return;
    Clipboard.setStringAsync(copyUrl).then(
      () => {
        setCopied(true);
        // "Lien copié" stays a moment, then the menu closes (as on the website)
        timer.current = setTimeout(close, 900);
      },
      () => undefined,
    );
  };
  const rows = [
    copyUrl ? (
      <ListRow
        key="copy"
        icon={copied ? "check" : "copy"}
        title={copied ? tb("copied") : tb("copy")}
        onPress={copy}
        testID="more-copy"
      />
    ) : null,
    onPersonal ? (
      <ListRow
        key="personal"
        icon="flag"
        title={t("menu.personal")}
        onPress={run(onPersonal)}
        testID="more-personal"
      />
    ) : null,
    <ListRow key="how" icon="info" title={t("menu.how")} onPress={run(onHow)} testID="more-how" />,
    onReport ? (
      <ListRow
        key="report"
        icon="search"
        title={t("report")}
        onPress={run(onReport)}
        testID="more-report"
      />
    ) : null,
  ].filter((row) => row !== null);
  return (
    <Sheet open={open} onClose={close} title={t("more")} testID="dispute-more-sheet">
      <Card padded={false}>
        {rows.map((row, i) => (
          <View key={row.key}>
            {i > 0 ? <Divider inset={44} /> : null}
            {row}
          </View>
        ))}
      </Card>
    </Sheet>
  );
}
