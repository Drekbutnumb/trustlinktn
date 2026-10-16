/**
 * The "..." of a saved thing, as a bottom sheet (the phone's form of the website card's tools):
 * open it, the price alert, its list (or a new one), her private note, share its link, take it
 * off her saved things ("Annuler" then rides in the screen's footer). A saved search gets its
 * "Alerte nouveautés", "Renommer" and its note through its own route, and no list. Every change
 * goes through the website's calls (`../web/api.ts`).
 */
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, Share, View } from "react-native";

import {
  Button,
  Divider,
  Icon,
  Input,
  Label,
  ListRow,
  Sheet,
  SwitchRow,
  Text,
  tick,
  useToast,
} from "@/components/ui";
import { toApiError } from "@/lib/api";
import { webOrigin } from "@/lib/config";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { createList, updateSaved, updateSearch } from "../web/api";
import { SEARCH_NAME_MAX } from "../web/data";
import {
  isGone,
  itemHref,
  itemId,
  itemTitle,
  obj,
  shareUrl,
  str,
  subLine,
  type Any,
} from "../logic";

/** The toast of a failed call: the website's words for the code when it has them, else the generic ones. */
export function useFailToast() {
  const toast = useToast();
  const tErr = useTranslations("errors");
  return (error: unknown) => {
    const code = toApiError(error).code;
    const key = `codes.${code}`;
    toast.show(tErr.has(key) ? tErr(key) : tErr("generic.title"), "error");
  };
}

export function ItemSheet({
  it,
  lists,
  onClose,
  onChanged,
  onRemove,
}: {
  it: Any | null;
  lists: Any[];
  onClose: () => void;
  onChanged: () => void;
  /** Takes it off (the screen offers "Annuler"); resolves true once it went. */
  onRemove: (it: Any) => Promise<boolean>;
}) {
  const t = useTheme();
  const tr = useTranslations("saved");
  const th = useTranslations("saved.holes");
  const ta = useTranslations("app.saved");
  const tCommon = useTranslations("common.product");
  const locale = useLocale();
  const fail = useFailToast();
  const [busy, setBusy] = useState<string | null>(null);
  // drafts belong to one thing: a draft made for another key is ignored (no effect needed)
  const [noteDraft, setNoteDraft] = useState<{ key: string; text: string } | null>(null);
  const [listDraft, setListDraft] = useState<{ key: string; name: string } | null>(null);
  const [nameDraft, setNameDraft] = useState<{ key: string; name: string } | null>(null);

  const key = it ? str(it.key) : "";
  const type = it ? str(it.type) : "";
  const id = it ? itemId(it) : "";
  const missing = !it || it.item == null;
  const search = type === "search";
  const note = it ? str(it.note) : "";
  const noteText = noteDraft?.key === key ? noteDraft.text : note;
  const newList = listDraft?.key === key ? listDraft.name : null;
  const searchName = it ? str(obj(it.item).name) : "";
  const nameText = nameDraft?.key === key ? nameDraft.name : searchName || itemTitle(it ?? {});
  const href = it ? itemHref(it) : null;
  const url = it ? shareUrl(it, webOrigin()) : null;
  const title =
    (it && itemTitle(it)) ||
    (missing && type === "product"
      ? tCommon("gone")
      : missing
        ? ta("unavailable")
        : tr(`kindOne.${type}`));
  const sub = it ? subLine(it, (k, v) => tr(k, v), locale) : "";

  async function run(what: string, call: () => Promise<unknown>, after: () => void = onChanged) {
    if (busy) return;
    setBusy(what);
    try {
      await call();
      after();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Sheet open={!!it} onClose={onClose} title={title} testID="saved-sheet">
      {it ? (
        <>
          {sub ? (
            <Text size={13} tone="muted" style={{ marginTop: -8 }}>
              {sub}
            </Text>
          ) : null}

          {href ? (
            <View style={{ marginHorizontal: -14 }}>
              <ListRow
                icon="arrowRight"
                title={ta("open")}
                onPress={() => {
                  onClose();
                  router.push(href as Href);
                }}
              />
            </View>
          ) : null}

          {type === "product" && !missing && !isGone(it) ? (
            <SwitchRow
              label={ta("priceAlert")}
              value={it.alert_price === true}
              disabled={busy !== null}
              onChange={(on) => {
                tick();
                void run("alert", () => updateSaved("product", id, { alert_price: on }));
              }}
            />
          ) : null}

          {search && !missing && it.available !== false ? (
            <>
              <SwitchRow
                label={th("alertNew")}
                value={it.alert_new === true}
                disabled={busy !== null}
                onChange={(on) => {
                  tick();
                  void run("alertNew", () => updateSearch(id, { alert_new: on }));
                }}
              />
              <View style={{ gap: 8 }}>
                <Label>{th("renameLabel")}</Label>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Input
                      testID="search-rename"
                      value={nameText}
                      maxLength={SEARCH_NAME_MAX}
                      onChangeText={(name) => setNameDraft({ key, name })}
                      accessibilityLabel={th("renameLabel")}
                      returnKeyType="done"
                    />
                  </View>
                  <Button
                    label={th("rename")}
                    variant="outline"
                    disabled={nameDraft?.key !== key || nameText.trim() === searchName}
                    loading={busy === "rename"}
                    onPress={() =>
                      void run(
                        "rename",
                        () => updateSearch(id, { name: nameText.trim() || null }),
                        () => {
                          setNameDraft(null);
                          onChanged();
                        },
                      )
                    }
                  />
                </View>
              </View>
            </>
          ) : null}

          {/* a saved search is never in a list (the API keeps searches apart) */}
          {search ? null : (
            <View style={{ gap: 8 }}>
              <Label>{tr("lists.move")}</Label>
              <View
                style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
                accessibilityLabel={tr("lists.move")}
              >
                {lists.map((l) => {
                  const on = str(l.id) === str(it.list_id);
                  return (
                    <Pressable
                      key={str(l.id)}
                      accessibilityRole="button"
                      aria-selected={on}
                      aria-disabled={busy !== null}
                      disabled={busy !== null}
                      onPress={() => {
                        tick();
                        void run("list", () =>
                          updateSaved(type, id, { list_id: on ? null : str(l.id) }),
                        );
                      }}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        minHeight: 44,
                        paddingHorizontal: 12,
                        borderRadius: t.radii.pill,
                        borderWidth: 1,
                        borderColor: on ? t.colors.text : t.colors.line,
                        backgroundColor: on ? t.colors.text : "transparent",
                      }}
                    >
                      {on ? <Icon name="check" size={13} tone="bg" /> : null}
                      <Text size={13} weight={700} tone={on ? "bg" : "muted"}>
                        {str(l.name)}
                      </Text>
                    </Pressable>
                  );
                })}
                {newList === null ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setListDraft({ key, name: "" })}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      minHeight: 44,
                      paddingHorizontal: 12,
                      borderRadius: t.radii.pill,
                      borderWidth: 1,
                      borderStyle: "dashed",
                      borderColor: t.colors.lineHi,
                    }}
                  >
                    <Icon name="plus" size={13} tone="muted" />
                    <Text size={13} weight={700} tone="muted">
                      {tr("lists.new")}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {newList !== null ? (
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Input
                      autoFocus
                      value={newList}
                      onChangeText={(name) => setListDraft({ key, name })}
                      placeholder={tr("lists.new")}
                      accessibilityLabel={tr("lists.new")}
                      maxLength={60}
                      returnKeyType="done"
                    />
                  </View>
                  <Button
                    label={tr("lists.add")}
                    disabled={!newList.trim()}
                    loading={busy === "newList"}
                    onPress={() =>
                      void run(
                        "newList",
                        async () => {
                          // made from a thing's sheet: the new list holds that thing at once
                          const made = (await createList(newList.trim())) as { id?: string };
                          if (made?.id) await updateSaved(type, id, { list_id: made.id });
                        },
                        () => {
                          setListDraft(null);
                          onChanged();
                        },
                      )
                    }
                  />
                </View>
              ) : null}
            </View>
          )}

          {type !== "store" || note ? (
            <View style={{ gap: 8 }}>
              <Label>{note ? ta("editNote") : ta("addNote")}</Label>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="saved-note"
                    multiline
                    style={{ minHeight: 64 }}
                    value={noteText}
                    maxLength={200}
                    onChangeText={(text) => setNoteDraft({ key, text })}
                    placeholder={tr("notePh")}
                    accessibilityLabel={tr("note")}
                  />
                </View>
                <Button
                  label={tr("ok")}
                  variant="outline"
                  disabled={noteText.trim() === note.trim()}
                  loading={busy === "note"}
                  onPress={() =>
                    void run(
                      "note",
                      // a saved search's note goes through its own route (the items one refuses it)
                      () =>
                        search
                          ? updateSearch(id, { note: noteText.trim() || null })
                          : updateSaved(type, id, { note: noteText.trim() || null }),
                      () => {
                        setNoteDraft(null);
                        onChanged();
                      },
                    )
                  }
                />
              </View>
            </View>
          ) : null}

          <View style={{ marginHorizontal: -14 }}>
            {url ? (
              <ListRow
                icon="share"
                title={ta("share")}
                chevron={false}
                onPress={() => {
                  void Share.share({ message: url, url, title }).catch(() => undefined);
                }}
              />
            ) : null}
            {url ? <Divider inset={44} /> : null}
            <Pressable
              testID="saved-remove"
              accessibilityRole="button"
              disabled={busy !== null}
              onPress={() => {
                if (busy) return;
                setBusy("remove");
                void onRemove(it).finally(() => setBusy(null));
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                minHeight: 52,
                paddingHorizontal: 14,
                backgroundColor: pressed ? t.colors.panel2 : "transparent",
                opacity: busy === "remove" ? 0.5 : 1,
              })}
            >
              <Icon name="bookmark" size={18} tone="redText" />
              <Text weight={600} size={15} tone="redText">
                {tr("remove")}
              </Text>
            </Pressable>
          </View>
        </>
      ) : null}
    </Sheet>
  );
}
