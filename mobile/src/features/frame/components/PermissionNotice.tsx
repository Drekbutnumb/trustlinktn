import { useEffect, useRef } from "react";
import { Alert, Linking, Platform } from "react-native";

import { onPermissionDenied } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";

export function PermissionNotice() {
  const t = useTranslations("app.frame.camera");
  const tActions = useTranslations("common.actions");
  const title = t("title");
  const text = t("text");
  const settings = t("openSettings");
  const close = tActions("close");
  const showing = useRef(false);

  useEffect(
    () =>
      onPermissionDenied(() => {
        if (Platform.OS === "web" || showing.current) return;
        showing.current = true;
        const done = () => {
          showing.current = false;
        };
        Alert.alert(
          title,
          text,
          [
            { text: close, style: "cancel", onPress: done },
            {
              text: settings,
              onPress: () => {
                done();
                void Linking.openSettings();
              },
            },
          ],
          { cancelable: true, onDismiss: done },
        );
      }),
    [title, text, settings, close],
  );
  return null;
}
