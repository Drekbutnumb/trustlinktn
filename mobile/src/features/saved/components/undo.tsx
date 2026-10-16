/**
 * Taking something off (website: SavedScreen's useRemove, drawing saved-desktop's floating toast):
 * it goes at once, and "Annuler" stays five seconds. The thing is saved again through its own path
 * (a product's save, a post's "save" reaction, following the dispute or the store), with its note,
 * its list and its price alert; a saved search comes back with its words, name, alert and note.
 *
 * Phone touch: the kit's toast has no button, so the offer rides in the screen's footer.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";

import { Button, Icon, Text, useToast } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { itemId, restoreBody, searchAgain, str, type Any } from "../logic";
import { saveAgain, saveSearchAgain, unsave, updateSaved, updateSearch } from "../web/api";
import { UNDO_MS } from "../web/data";

/** Saves it again as it was (its own route, then its note, list and alert). */
export async function restore(it: Any): Promise<void> {
  const type = str(it.type);
  const id = itemId(it);
  const note = str(it.note) || null;
  if (type === "search") {
    const again = (await saveSearchAgain(searchAgain(it))) as Any;
    if (note && str(again.id)) await updateSearch(str(again.id), { note });
    return;
  }
  await saveAgain(type, id);
  const body = restoreBody(it);
  if (Object.keys(body).length) await updateSaved(type, id, body);
}

export function useRemove(onChanged: () => void): {
  remove: (it: Any) => Promise<boolean>;
  bar: ReactNode;
} {
  const t = useTranslations("saved.holes.undo");
  const toast = useToast();
  const [removed, setRemoved] = useState<Any | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const remove = useCallback(
    async (it: Any) => {
      try {
        await unsave(str(it.type), itemId(it));
      } catch {
        toast.show(t("removeFailed"), "error");
        return false;
      }
      onChanged();
      if (timer.current) clearTimeout(timer.current);
      setRemoved(it);
      timer.current = setTimeout(() => setRemoved(null), UNDO_MS);
      return true;
    },
    [onChanged, t, toast],
  );
  const undo = () => {
    if (!removed) return;
    if (timer.current) clearTimeout(timer.current);
    const it = removed;
    setRemoved(null);
    void restore(it).then(onChanged, () => toast.show(t("failed"), "error"));
  };
  const bar = removed ? <UndoBar label={t("removed")} action={t("go")} onUndo={undo} /> : null;
  return { remove, bar };
}

function UndoBar({ label, action, onUndo }: { label: string; action: string; onUndo: () => void }) {
  const t = useTheme();
  return (
    <View
      testID="saved-undo"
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
      <Icon name="bookmark" size={15} tone="muted" />
      <Text size={14} weight={600} style={{ flex: 1 }}>
        {label}
      </Text>
      <Button size="sm" variant="ghost" label={action} onPress={onUndo} testID="saved-undo-go" />
    </View>
  );
}
