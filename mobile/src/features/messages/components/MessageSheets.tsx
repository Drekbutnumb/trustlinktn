/**
 * The phone's touches on a message: a long press opens its actions (copy the text, translate,
 * report), and a tap on a photo opens it full screen.
 */
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Divider, IconButton, ListRow, Sheet, useToast, Window } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { Message, Translation } from "./Stream";

export function MessageActionsSheet({
  message,
  translation,
  onClose,
  onTranslate,
  onReport,
}: {
  message: Message | null;
  translation: Translation | undefined;
  onClose: () => void;
  onTranslate: (m: Message) => void;
  onReport: (m: Message) => void;
}) {
  const t = useTranslations("messages");
  const tApp = useTranslations("app.messages");
  const toast = useToast();
  const m = message;
  const rows: {
    key: string;
    icon: "copy" | "sparkles" | "flag";
    title: string;
    run: () => void;
  }[] = [];
  if (m && m.body && !m.removed) {
    rows.push({
      key: "copy",
      icon: "copy",
      title: tApp("copy"),
      run: () => {
        void Clipboard.setStringAsync(m.body ?? "").then(() =>
          toast.show(tApp("copied"), "success"),
        );
      },
    });
  }
  if (m && !m.mine && m.body && !m.removed) {
    rows.push({
      key: "translate",
      icon: "sparkles",
      title: translation?.open ? t("hideTranslation") : t("translate"),
      run: () => onTranslate(m),
    });
  }
  if (m && !m.mine && !m.removed) {
    rows.push({ key: "report", icon: "flag", title: t("report"), run: () => onReport(m) });
  }
  return (
    <Sheet open={!!m} onClose={onClose} title={tApp("actions")}>
      <View>
        {rows.map((r, i) => (
          <View key={r.key}>
            {i > 0 ? <Divider inset={44} /> : null}
            <ListRow
              icon={r.icon}
              title={r.title}
              chevron={false}
              testID={`message-action-${r.key}`}
              onPress={() => {
                onClose();
                r.run();
              }}
            />
          </View>
        ))}
      </View>
    </Sheet>
  );
}

/** A message's photo, full screen (tap the cross to come back). */
export function PhotoViewer({ url, onClose }: { url: string | null; onClose: () => void }) {
  const t = useTranslations("messages");
  const tCommon = useTranslations("common.actions");
  const theme = useTheme();
  return (
    // the photo fades in from slightly smaller, and fades out (the kit's Window)
    <Window
      open={!!url}
      onClose={onClose}
      kind="photo"
      style={{ backgroundColor: theme.colors.bg }}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", padding: 12 }}>
          <IconButton
            icon="close"
            variant="outline"
            shape="round"
            size={40}
            iconSize={16}
            hitSlop={4}
            label={tCommon("close")}
            onPress={onClose}
          />
        </View>
        {url ? (
          <Image
            source={{ uri: url }}
            style={{ flex: 1 }}
            contentFit="contain"
            accessibilityLabel={t("photoAlt")}
          />
        ) : null}
      </SafeAreaView>
    </Window>
  );
}
