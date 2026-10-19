import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

const native = () => Platform.OS !== "web";

export function tick(): void {
  if (native()) void Haptics.selectionAsync();
}

export function tap(): void {
  if (native()) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}

export function buzz(kind: "success" | "error" | "warning"): void {
  if (!native()) return;
  void Haptics.notificationAsync(
    kind === "success"
      ? Haptics.NotificationFeedbackType.Success
      : kind === "error"
        ? Haptics.NotificationFeedbackType.Error
        : Haptics.NotificationFeedbackType.Warning,
  );
}
