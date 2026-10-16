/**
 * "Enregistré · Annuler" for five seconds after a change that saved itself (website: undo.ts, the
 * app's toast with an action; drawing settings-desktop): the notification boxes, the channels'
 * "tout" switches, the quiet hours, the privacy switches, the store's switches, the word for the
 * delivery person. A newer change replaces the offer; "Annuler" saves the value from before.
 *
 * Phone touch: the kit's toast has no button, so the offer rides in the section's footer, above
 * its main action (`useUndoBar` in the section screen, `useUndo` in the sections).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { View } from "react-native";

import { Button, Icon, Text, useToast } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { UNDO_MS } from "../web/data";

/** Offers "Annuler" for a change just saved: `undo` puts the value from before back. */
export type OfferUndo = (undo: () => unknown) => void;

const UndoContext = createContext<OfferUndo>(() => undefined);
export const UndoProvider = UndoContext.Provider;

/** The offer, for a section's switches (outside a section screen it does nothing). */
export function useUndo(): OfferUndo {
  return useContext(UndoContext);
}

/** The section screen's side: the offer to hand down, and the bar to show in its footer. */
export function useUndoBar(): { offer: OfferUndo; bar: ReactNode } {
  const t = useTranslations("settings.undo");
  const toast = useToast();
  const [current, setCurrent] = useState<{ undo: () => unknown } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const offer = useCallback<OfferUndo>((undo) => {
    if (timer.current) clearTimeout(timer.current);
    setCurrent({ undo });
    timer.current = setTimeout(() => setCurrent(null), UNDO_MS);
  }, []);
  const run = () => {
    if (!current) return;
    if (timer.current) clearTimeout(timer.current);
    const { undo } = current;
    setCurrent(null);
    void Promise.resolve()
      .then(undo)
      .catch(() => toast.show(t("failed"), "error"));
  };
  const bar = current ? (
    <UndoBar label={t("saved")} action={t("go")} onUndo={run} testID="settings-undo" />
  ) : null;
  return { offer, bar };
}

/** The bar itself: what happened, and "Annuler". */
export function UndoBar({
  label,
  action,
  onUndo,
  testID,
}: {
  label: string;
  action: string;
  onUndo: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <View
      testID={testID}
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 44,
        paddingStart: 12,
        paddingEnd: 4,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderColor: t.colors.lineHi,
        backgroundColor: t.colors.panel2,
      }}
    >
      <Icon name="check" size={15} tone="green" strokeWidth={2.6} />
      <Text size={14} weight={600} style={{ flex: 1 }}>
        {label}
      </Text>
      <Button
        size="sm"
        variant="ghost"
        label={action}
        onPress={onUndo}
        testID={testID ? `${testID}-go` : undefined}
      />
    </View>
  );
}
