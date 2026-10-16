/**
 * One of her lists, managed (website: SavedScreen's ListRow "…"): rename it, or delete it (asked
 * first: what was in it goes back to no list, nothing saved is lost). Phone touch: a sheet, opened
 * by a long press on the list or the "…" next to the list chosen. "Tout" has none.
 */
import { useState } from "react";
import { View } from "react-native";

import { Button, Input, Presence, Sheet, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

import { deleteList, renameList } from "../web/api";
import { LIST_NAME_MAX } from "../web/data";

export function ListSheet({
  list,
  onClose,
  onChanged,
  onDeleted,
}: {
  list: { id: string; name: string } | null;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: (id: string) => void;
}) {
  // kept while it closes (the motion language: the window goes down before it goes)
  return (
    <Presence open={!!list}>
      {list ? (
        <Manage
          key={list.id}
          list={list}
          onClose={onClose}
          onChanged={onChanged}
          onDeleted={onDeleted}
        />
      ) : null}
    </Presence>
  );
}

function Manage({
  list,
  onClose,
  onChanged,
  onDeleted,
}: {
  list: { id: string; name: string };
  onClose: () => void;
  onChanged: () => void;
  onDeleted: (id: string) => void;
}) {
  const t = useTranslations("saved.holes.lists");
  const [draft, setDraft] = useState(list.name);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState<"rename" | "delete" | null>(null);
  const [error, setError] = useState(false);
  const name = draft.trim();
  const renamable = !!name && name !== list.name;

  const rename = async () => {
    if (!renamable || busy) return;
    setBusy("rename");
    setError(false);
    try {
      await renameList(list.id, name);
      onChanged();
      onClose();
    } catch {
      setError(true);
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    if (busy) return;
    setBusy("delete");
    setError(false);
    try {
      await deleteList(list.id);
      onDeleted(list.id);
      onClose();
    } catch {
      setError(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("manage", { name: list.name })}
      testID="saved-list-sheet"
    >
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Input
            label={t("renameLabel")}
            value={draft}
            onChangeText={setDraft}
            maxLength={LIST_NAME_MAX}
            returnKeyType="done"
            onSubmitEditing={() => void rename()}
            testID="saved-list-name"
          />
        </View>
        <Button
          label={t("rename")}
          disabled={!renamable}
          loading={busy === "rename"}
          onPress={() => void rename()}
          style={{ height: 46 }}
        />
      </View>

      {sure ? (
        <View style={{ gap: 10 }}>
          <Text size={13.5} tone="muted" lineHeight={19}>
            {t("deleteNote")}
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              variant="outline"
              label={t("keep")}
              haptic={false}
              onPress={() => setSure(false)}
            />
            <Button
              label={t("deleteYes")}
              loading={busy === "delete"}
              onPress={() => void remove()}
              style={{ flex: 1 }}
              testID="saved-list-delete-yes"
            />
          </View>
        </View>
      ) : (
        <Button
          variant="subtle"
          label={t("delete")}
          haptic={false}
          onPress={() => setSure(true)}
          testID="saved-list-delete"
          style={{ alignSelf: "flex-start" }}
        />
      )}

      {error ? (
        <Text size={13} tone="warnText" accessibilityRole="alert">
          {t("failed")}
        </Text>
      ) : null}
    </Sheet>
  );
}
