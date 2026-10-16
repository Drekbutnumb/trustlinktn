import { useEffect, useRef } from "react";
import { Alert, Linking, Platform } from "react-native";

import { onPermissionDenied } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";

/**
 * Says it when the phone refused a permission a photo needs (`pickFiles({ camera })` answers `[]`
 * then, like a cancel): one notice per refused tap, never two at once, with "Ouvrir les réglages".
 * It is the phone's own alert, so it shows above an open sheet too (most photo buttons live in
 * one). Mounted once in app/_layout.tsx; renders nothing.
 */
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
        // the browser build has no phone permission to refuse (nor settings to open)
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
