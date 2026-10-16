/**
 * The phone's taps under the finger, once for the whole app: never in the browser preview (it has
 * no motor), always light. `Button` already taps by itself.
 */
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

const native = () => Platform.OS !== "web";

/** A light tick: a toggle, a tab, a chip picked. */
export function tick(): void {
  if (native()) void Haptics.selectionAsync();
}

/** A light tap: a main action that is not a `Button`. */
export function tap(): void {
  if (native()) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}

/** The outcome of something sent: done, refused, or a warning. */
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
