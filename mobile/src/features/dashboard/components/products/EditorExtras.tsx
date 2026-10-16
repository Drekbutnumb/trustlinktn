/**
 * The product window's extras on the phone (the website's EditorExtras, holes 2026-10-16; drawing
 * dashboard-desktop, product window): the photos in order (cover, earlier / later instead of the
 * website's drag), the note for a used item, the history, the size guide, the free option of a
 * general product, the store's own lines, the assistant's draft. Each part saves through the
 * window's own savers; nothing here publishes.
 */
import { useEffect, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";

import { ProductPhoto } from "@/components/brand";
import { Button, Divider, Icon, Input, Label, SwitchRow, Text } from "@/components/ui";
import { useAppLocale, useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import {
  draftText,
  productEvents,
  removePhoto,
  reorderPhotos,
  type Product,
  type ProductEvents,
} from "../../catalogue/api";
import {
  addGuideColumn,
  addGuideRow,
  addValue,
  dropGuideColumn,
  dropGuideRow,
  FREE_KEY,
  freeCells,
  guideReady,
  movePhoto,
  setGuideCell,
  startGuide,
  type Guide,
  type Line,
} from "../../catalogue/tools";
import { digits, photoSlots } from "../../logic";

type Photo = Product["photos"][number];
type Cell = { options: Record<string, string>; stock: number };

/* ---------------------------------------------------------------- a number box */

/** A number field for a stock (digits only, the phone's number pad). */
export function NumberBox({
  value,
  onChange,
  label,
  testID,
  wide = false,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  testID?: string;
  wide?: boolean;
}) {
  const theme = useTheme();
  const { rtl } = useAppLocale();
  return (
    <TextInput
      value={value}
      onChangeText={(v) => onChange(digits(v))}
      keyboardType="number-pad"
      inputMode="numeric"
      selectTextOnFocus
      accessibilityLabel={label}
      testID={testID}
      selectionColor={theme.colors.red}
      style={{
        width: wide ? 128 : 66,
        height: 46,
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.input,
        color: theme.colors.text,
        textAlign: "center",
        fontFamily: fontFamily("mono", 400, rtl),
        fontSize: 16,
      }}
    />
  );
}

/* ---------------------------------------------------------------- the photos */

/**
 * The photo slots: each photo with its × ("Retirer cette photo"), "Mettre en couverture" and the
 * arrows that move it earlier or later (PUT …/photos/order; the first one is the cover), then the
 * empty slots that open the gallery.
 */
export function PhotoTiles({
  productId,
  photos,
  slots,
  onProduct,
  onFail,
  onAdd,
}: {
  productId: string | null;
  photos: Photo[];
  slots: number;
  onProduct: (p: Product) => void;
  onFail: (e: unknown) => void;
  onAdd: () => void;
}) {
  const t = useTranslations("catalogue.editor");
  const tx = useTranslations("catalogue.editor.extras");
  const tApp = useTranslations("app.dashboard");
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const ids = photos.map((p) => p.id);

  const order = async (next: string[]) => {
    if (!productId || next.join() === ids.join()) return;
    setBusy(true);
    try {
      onProduct(await reorderPhotos(productId, next));
    } catch (e) {
      onFail(e);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (mediaId: string) => {
    if (!productId) return;
    setBusy(true);
    try {
      onProduct(await removePhoto(productId, mediaId));
    } catch (e) {
      onFail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }} testID="photo-tiles">
        {photoSlots(photos, slots).map((p, i) =>
          p ? (
            <View key={p.id} style={{ width: 100, gap: 6 }} testID="photo-tile">
              <View style={{ width: 100, height: 128 }}>
                <ProductPhoto
                  url={p.thumb_url ?? p.url}
                  seed={p.id}
                  category={null}
                  width={100}
                  height={128}
                  iconSize={43}
                />
                {i === 0 ? (
                  <View
                    style={{
                      position: "absolute",
                      top: 6,
                      start: 6,
                      borderRadius: theme.radii.xs,
                      backgroundColor: theme.colors.mask,
                      opacity: 0.75,
                      paddingHorizontal: 6,
                      paddingVertical: 1,
                    }}
                  >
                    <Text caps size={9.5} tone="onPhoto">
                      {t("cover")}
                    </Text>
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("removePhoto")}
                  disabled={busy}
                  onPress={() => void remove(p.id)}
                  hitSlop={8}
                  style={{
                    position: "absolute",
                    top: 4,
                    end: 4,
                    width: 30,
                    height: 30,
                    borderRadius: 15,
                    backgroundColor: theme.colors.paper,
                    borderWidth: 1,
                    borderColor: theme.colors.lineHi,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="close" size={13} />
                </Pressable>
              </View>
              {photos.length > 1 ? (
                <View style={{ flexDirection: "row", gap: 4 }}>
                  <SmallIcon
                    icon="arrowLeft"
                    label={tApp("photoEarlier", { n: i + 1 })}
                    disabled={busy || i === 0}
                    onPress={() => void order(movePhoto(ids, p.id, i - 1))}
                  />
                  <SmallIcon
                    icon="arrowRight"
                    label={tApp("photoLater", { n: i + 1 })}
                    disabled={busy || i === photos.length - 1}
                    onPress={() => void order(movePhoto(ids, p.id, i + 1))}
                  />
                </View>
              ) : null}
              {i > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tx("coverAria", { n: i + 1 })}
                  disabled={busy}
                  onPress={() => void order(movePhoto(ids, p.id, 0))}
                  testID="photo-cover"
                  style={({ pressed }) => ({
                    minHeight: 34,
                    borderRadius: theme.radii.sm,
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 4,
                    backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                  })}
                  hitSlop={{ top: 5, bottom: 5 }}
                >
                  <Text size={11} weight={700} align="center" numberOfLines={2}>
                    {tx("cover")}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <Pressable
              key={`empty-${i}`}
              accessibilityRole="button"
              accessibilityLabel={t("addPhoto")}
              testID="photo-input"
              onPress={onAdd}
              style={({ pressed }) => ({
                width: 100,
                height: 128,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderStyle: "dashed",
                borderColor: theme.colors.lineHi,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: pressed ? theme.colors.panel2 : "transparent",
              })}
            >
              <Icon name="plus" size={22} tone="muted" />
            </Pressable>
          ),
        )}
      </View>
      {photos.length > 1 ? (
        <Text size={12} tone="muted">
          {tApp("orderHint")}
        </Text>
      ) : null}
    </View>
  );
}

function SmallIcon({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: "arrowLeft" | "arrowRight";
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => ({
        flex: 1,
        height: 32,
        borderRadius: theme.radii.sm,
        borderWidth: 1,
        borderColor: theme.colors.line,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.4 : 1,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
      })}
    >
      <Icon name={icon} size={14} />
    </Pressable>
  );
}

/** A product whose condition is not "new": photos of the item itself. */
export function UsedNote() {
  const tx = useTranslations("catalogue.editor.extras.used");
  const theme = useTheme();
  return (
    <View
      testID="used-note"
      style={{
        flexDirection: "row",
        gap: 10,
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: theme.colors.warnText,
        backgroundColor: theme.colors.bg,
        paddingHorizontal: 12,
        paddingVertical: 10,
      }}
    >
      <View style={{ paddingTop: 2 }}>
        <Icon name="picture" size={15} tone="warnText" />
      </View>
      <Text size={13} style={{ flex: 1 }}>
        <Text size={13} weight={700}>
          {tx("b")}
        </Text>{" "}
        {tx("text")}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- the history */

const EVENT_KINDS = [
  "added",
  "submitted",
  "published",
  "price_changed",
  "promo_started",
  "promo_ended",
  "sold_out",
  "back_in_stock",
  "paused",
  "resumed",
  "removed",
  "approved",
  "refused",
] as const;

/** "Historique": what happened to the product, newest first, with "Voir plus". */
export function HistoryPanel({ productId }: { productId: string }) {
  const tx = useTranslations("catalogue.editor.extras.history");
  const format = useFormatter();
  const locale = useLocale();
  const [page, setPage] = useState<ProductEvents | null>(null);
  useEffect(() => {
    const c = new AbortController();
    productEvents(productId, null, c.signal).then(setPage, () => {
      if (!c.signal.aborted) setPage({ items: [], next_cursor: null });
    });
    return () => c.abort();
  }, [productId]);
  const more = async () => {
    if (!page?.next_cursor) return;
    const next = await productEvents(productId, page.next_cursor).catch(() => null);
    if (next) setPage({ items: [...page.items, ...next.items], next_cursor: next.next_cursor });
  };
  if (!page) return null;
  return (
    <View style={{ gap: 8 }} testID="product-history">
      <Label>{tx("k")}</Label>
      {page.items.length === 0 ? (
        <Text size={13} tone="muted">
          {tx("none")}
        </Text>
      ) : (
        <View>
          {page.items.map((e, i) => {
            const d = (e.data ?? {}) as { old?: string; new?: string; reason?: string };
            const kind = (EVENT_KINDS as readonly string[]).includes(e.kind)
              ? (e.kind as (typeof EVENT_KINDS)[number])
              : null;
            return (
              <View key={e.id}>
                {i > 0 ? <Divider /> : null}
                <View style={{ paddingVertical: 9, gap: 2 }}>
                  <Text face="mono" size={11.5} tone="muted">
                    {format.dateTime(new Date(e.created_at), {
                      day: "2-digit",
                      month: "2-digit",
                      year: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Text>
                  <Text size={13.5}>
                    {kind
                      ? tx(`kinds.${kind}`, {
                          old: d.old != null ? formatDinars(d.old, locale) : "—",
                          new: d.new != null ? formatDinars(d.new, locale) : "—",
                        })
                      : e.kind}
                  </Text>
                  {d.reason ? (
                    <Text size={12.5} tone="muted">
                      {tx("reason", { reason: d.reason })}
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      )}
      {page.next_cursor ? (
        <Button
          label={tx("more")}
          variant="secondary"
          size="sm"
          style={{ alignSelf: "flex-start" }}
          onPress={() => void more()}
        />
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- the size guide */

const GUIDE_CELL = 96;

/** "Ajouter le guide des tailles" (fashion products): a table of measures, saved once complete. */
export function SizeGuideEditor({
  value,
  sizes,
  onChange,
}: {
  value: Guide | null;
  sizes: string[];
  onChange: (guide: Guide | null) => void;
}) {
  const tx = useTranslations("catalogue.editor.extras.guide");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const [guide, setGuide] = useState<Guide | null>(value);
  const edit = (next: Guide) => {
    setGuide(next);
    if (guideReady(next)) onChange(next);
  };
  const box = {
    width: GUIDE_CELL,
    height: 40,
    borderRadius: theme.radii.xs,
    borderWidth: 1,
    borderColor: theme.colors.line,
    backgroundColor: theme.colors.input,
    color: theme.colors.text,
    paddingHorizontal: 8,
    fontSize: 13,
    fontFamily: fontFamily("mono", 400, rtl),
  } as const;
  const bold = { fontFamily: fontFamily("mono", 700, rtl) };
  return (
    <View
      style={{ borderTopWidth: 1, borderTopColor: theme.colors.line2, paddingTop: 6, gap: 8 }}
      testID="size-guide"
    >
      <SwitchRow
        label={tx("k")}
        hint={tx("sub")}
        value={guide !== null}
        onChange={(on) => {
          if (!on) {
            setGuide(null);
            onChange(null);
          } else
            edit(startGuide([tx("col0"), tx("col1"), tx("col2"), tx("col3")], sizes, tx("unit")));
        }}
      />
      {guide ? (
        <View
          style={{
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: theme.colors.line,
            backgroundColor: theme.colors.bg,
            padding: 10,
            gap: 8,
          }}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", gap: 4 }}>
                {guide.columns.map((c, ci) => (
                  <View key={ci} style={{ width: GUIDE_CELL, gap: 2 }}>
                    <TextInput
                      value={c}
                      onChangeText={(v) => edit(setGuideCell(guide, -1, ci, v))}
                      accessibilityLabel={tx("columnAria", { n: ci + 1 })}
                      selectionColor={theme.colors.red}
                      style={[box, bold]}
                    />
                    {ci > 0 && guide.columns.length > 2 ? (
                      <DropButton
                        label={tx("dropColumn", { n: ci + 1 })}
                        onPress={() => edit(dropGuideColumn(guide, ci))}
                      />
                    ) : (
                      <View style={{ height: 28 }} />
                    )}
                  </View>
                ))}
              </View>
              {guide.rows.map((r, ri) => (
                <View key={ri} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  {r.map((cell, ci) => (
                    <TextInput
                      key={ci}
                      value={cell}
                      onChangeText={(v) => edit(setGuideCell(guide, ri, ci, v))}
                      accessibilityLabel={tx("cellAria", { row: ri + 1, col: ci + 1 })}
                      selectionColor={theme.colors.red}
                      style={[box, ci === 0 ? bold : null]}
                    />
                  ))}
                  <DropButton
                    label={tx("dropRow", { n: ri + 1 })}
                    onPress={() => edit(dropGuideRow(guide, ri))}
                  />
                </View>
              ))}
            </View>
          </ScrollView>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <Button
              label={tx("addRow")}
              variant="outline"
              size="sm"
              haptic={false}
              onPress={() => edit(addGuideRow(guide))}
            />
            <Button
              label={tx("addColumn")}
              variant="outline"
              size="sm"
              haptic={false}
              onPress={() => edit(addGuideColumn(guide, tx("newColumn")))}
            />
            <View style={{ flex: 1 }} />
            <TextInput
              value={guide.unit ?? ""}
              onChangeText={(v) => edit({ ...guide, unit: v.slice(0, 8) || null })}
              accessibilityLabel={tx("unitAria")}
              selectionColor={theme.colors.red}
              style={[box, { width: 64, height: 36, textAlign: "center" }]}
            />
          </View>
          {!guideReady(guide) ? (
            <Text size={12} tone="warnText">
              {tx("notReady")}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function DropButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={{ height: 28, minWidth: 28, alignItems: "center", justifyContent: "center" }}
    >
      <Icon name="close" size={11} tone="muted" />
    </Pressable>
  );
}

/* ---------------------------------------------------------------- the free option */

type Free = { name: string; values: string[] };

/** "Une option à vous" (general products): an option with its values, each with its stock. */
export function FreeOptionEditor({
  value,
  cells,
  onOption,
  onCells,
}: {
  value: Free | null;
  cells: Cell[];
  onOption: (next: Free | null) => void;
  onCells: (next: Cell[]) => void;
}) {
  const tx = useTranslations("catalogue.editor.extras.free");
  const theme = useTheme();
  const [name, setName] = useState(value?.name ?? "");
  const [values, setValues] = useState<string[]>(value?.values ?? []);
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(value !== null);
  const send = (n: string, v: string[]) => {
    if (n.trim() && v.length) onOption({ name: n.trim(), values: v });
  };
  const add = () => {
    const next = addValue(values, draft);
    if (next === values) return;
    setValues(next);
    setDraft("");
    send(name, next);
    onCells(freeCells(next, cells));
  };
  if (!open)
    return (
      <View
        testID="free-option"
        style={{
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: theme.colors.lineHi,
          padding: 12,
          gap: 6,
        }}
      >
        <Label>{tx("k")}</Label>
        <Text size={12.5} tone="muted">
          {tx("sub")}
        </Text>
        <Button
          label={tx("on")}
          variant="secondary"
          size="sm"
          icon="plus"
          style={{ alignSelf: "flex-start", marginTop: 4 }}
          onPress={() => setOpen(true)}
        />
      </View>
    );
  return (
    <View
      testID="free-option"
      style={{
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: theme.colors.line,
        padding: 12,
        gap: 10,
      }}
    >
      <Label>{tx("k")}</Label>
      <Input
        value={name}
        onChangeText={(v) => {
          setName(v.slice(0, 40));
          send(v.slice(0, 40), values);
        }}
        placeholder={tx("namePh")}
        accessibilityLabel={tx("nameAria")}
        testID="free-name"
      />
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <Input
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={add}
            placeholder={tx("valuePh")}
            accessibilityLabel={tx("valueAria")}
            returnKeyType="done"
            blurOnSubmit={false}
            testID="free-value"
          />
        </View>
        <Button label={tx("add")} variant="secondary" size="lg" onPress={add} />
      </View>
      {values.length ? (
        <View style={{ gap: 8 }}>
          <Label>{tx("stockK")}</Label>
          {freeCells(values, cells).map((c) => {
            const v = c.options[FREE_KEY] ?? "";
            return (
              <View key={v} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Text size={14} weight={700} style={{ flex: 1 }} numberOfLines={1}>
                  {v}
                </Text>
                <NumberBox
                  value={String(c.stock)}
                  label={tx("stockAria", { v })}
                  onChange={(s) =>
                    onCells(
                      freeCells(values, cells).map((x) =>
                        x.options[FREE_KEY] === v ? { ...x, stock: Number(s || 0) } : x,
                      ),
                    )
                  }
                />
                <DropButton
                  label={tx("remove", { v })}
                  onPress={() => {
                    const next = values.filter((x) => x !== v);
                    setValues(next);
                    // an option has values: without any, it is taken off
                    if (next.length) send(name, next);
                    else onOption(null);
                    onCells(freeCells(next, cells));
                  }}
                />
              </View>
            );
          })}
        </View>
      ) : null}
      <Button
        label={tx("drop")}
        variant="outline"
        size="sm"
        haptic={false}
        style={{ alignSelf: "flex-start" }}
        onPress={() => {
          setOpen(false);
          setName("");
          setValues([]);
          onOption(null);
          onCells([]);
        }}
      />
    </View>
  );
}

/* ---------------------------------------------------------------- the store's own lines */

/** The lines as typed (the window keeps them; only complete ones are sent: `completeLines`). */
export function ExtraLinesEditor({
  lines,
  onLines,
}: {
  lines: Line[];
  onLines: (next: Line[]) => void;
}) {
  const tx = useTranslations("catalogue.editor.extras.lines");
  if (lines.length === 0) return null;
  return (
    <View style={{ gap: 8 }} testID="extra-lines">
      {lines.map((l, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
          <View style={{ flex: 2 }}>
            <Input
              value={l.label}
              onChangeText={(v) =>
                onLines(lines.map((x, k) => (k === i ? { ...x, label: v.slice(0, 60) } : x)))
              }
              placeholder={tx("namePh")}
              accessibilityLabel={tx("nameAria")}
            />
          </View>
          <View style={{ flex: 3 }}>
            <Input
              value={l.value}
              onChangeText={(v) =>
                onLines(lines.map((x, k) => (k === i ? { ...x, value: v.slice(0, 200) } : x)))
              }
              placeholder={tx("valuePh")}
              accessibilityLabel={tx("valueAria")}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx("drop")}
            onPress={() => onLines(lines.filter((_, k) => k !== i))}
            style={{ width: 36, height: 46, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="close" size={12} tone="muted" />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

/* ---------------------------------------------------------------- the assistant's draft */

/** "Écrire un brouillon" (POST /ai/post-caption): a proposed text, shown but never saved by itself. */
export function DraftButton({
  name,
  notes,
  onDraft,
}: {
  name: string;
  notes: string;
  onDraft: (text: string) => void;
}) {
  const tx = useTranslations("catalogue.editor.extras.draft");
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  return (
    <View style={{ gap: 4, alignItems: "flex-start" }}>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        testID="draft-write"
        hitSlop={{ top: 6, bottom: 6 }}
        onPress={async () => {
          setSay(null);
          if (!name.trim()) return setSay(tx("needName"));
          setBusy(true);
          try {
            const out = await draftText(name.trim().slice(0, 120), notes.slice(0, 1000) || null);
            if (out.caption.trim()) onDraft(out.caption.trim());
            else setSay(tx("failed"));
          } catch {
            setSay(tx("failed"));
          } finally {
            setBusy(false);
          }
        }}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          height: 34,
          paddingHorizontal: 12,
          borderRadius: 17,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: theme.colors.lineHi,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <Icon name="pencil" size={13} />
        <Text size={12.5} weight={700}>
          {busy ? tx("writing") : tx("write")}
        </Text>
      </Pressable>
      {say ? (
        <Text size={12} tone="muted" accessibilityLiveRegion="polite">
          {say}
        </Text>
      ) : null}
    </View>
  );
}
