/**
 * The eight steps of the product window on the phone (the website's ProductEditor, middle column):
 * photos, the essentials, options and stock, price, description and sheet, hashtags, delivery,
 * publishing. Each step is a plain view over the editor's state; the editor saves.
 */
import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { mediaUrl, ProductPhoto } from "@/components/brand";
import {
  Button,
  Card,
  DateSheet,
  Icon,
  Input,
  Label,
  Pill,
  SwitchRow,
  Text,
} from "@/components/ui";
import { clockOf, dayDate, localDay, splitDateTime, withTime } from "@/components/ui/calendar";
import { groupGovernorates } from "@/lib/governorates";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";

import { limitOf, type Product, type ProductPatch, type Reference } from "../../catalogue/api";
import { DELIVERY_TERMS, TIPS, WARRANTIES, type ProductStatus } from "../../catalogue/data";
import { gridOf, keepChosen, setCell, totalStock, type Cell } from "../../catalogue/rules";
import type { Guide, Line } from "../../catalogue/tools";
import {
  photoSlots,
  priceText,
  promoEndsOf,
  promoQuick,
  RELEASE_MAX_DAYS,
  RELEASE_STEP,
  releaseBounds,
  releaseQuick,
  releaseTextOf,
  tagFrom,
} from "../../logic";
import { PillRow, Spinner } from "../parts";
import {
  DraftButton,
  ExtraLinesEditor,
  FreeOptionEditor,
  NumberBox,
  PhotoTiles,
  SizeGuideEditor,
  UsedNote,
} from "./EditorExtras";

export type Names = { fr: string; ar: string; en: string };
export type Governorate = { code: string; name: Names };
export type Fact = { field: string | null; label: string; value: string };
export type When = "now" | "later" | "draft";
export type NameOf = (n: Names | undefined, code: string) => string;
type Category = Reference["categories"][number];

export const PHOTO_SLOTS = 5;

export interface StepCtx {
  reference: Reference;
  form: ProductPatch;
  change: (patch: ProductPatch) => void;
  name: NameOf;
  category: Category | undefined;
}

/* ---------------------------------------------------------------- 1. photos */

export function PhotosStep({
  product,
  uploading,
  used,
  onPick,
  onProduct,
  onFail,
}: {
  product: Product | null;
  uploading: number;
  /** A used item: the note about photos of the item itself. */
  used: boolean;
  onPick: (camera: boolean) => void;
  onProduct: (p: Product) => void;
  onFail: (e: unknown) => void;
}) {
  const t = useTranslations("catalogue.editor");
  const tApp = useTranslations("app.dashboard");
  const theme = useTheme();
  const slots = photoSlots(product?.photos ?? [], PHOTO_SLOTS);
  const free = slots.some((s) => s === null);
  return (
    <View style={{ gap: 14 }}>
      <PhotoTiles
        productId={product?.id ?? null}
        photos={product?.photos ?? []}
        slots={PHOTO_SLOTS}
        onProduct={onProduct}
        onFail={onFail}
        onAdd={() => onPick(false)}
      />
      {used ? <UsedNote /> : null}
      {uploading > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Spinner />
          <Text size={13} tone="muted">
            {tApp("uploading")}
          </Text>
        </View>
      ) : null}
      {free ? (
        <View style={{ gap: 8 }}>
          <Button
            label={tApp("camera")}
            variant="outline"
            icon="image"
            block
            onPress={() => onPick(true)}
          />
          <Button
            label={tApp("gallery")}
            variant="outline"
            icon="plus"
            block
            onPress={() => onPick(false)}
          />
        </View>
      ) : null}
      <View
        style={{
          borderWidth: 1,
          borderColor: theme.colors.line,
          borderRadius: theme.radii.md,
          backgroundColor: theme.colors.bg,
          padding: 12,
          gap: 6,
        }}
      >
        <Label>{t("tipsK")}</Label>
        {TIPS.map((k) => (
          <Text key={k} size={13}>
            · {t(`tips.${k}`)}
          </Text>
        ))}
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- 2. the essentials */

export function BaseStep({ ctx }: { ctx: StepCtx }) {
  const t = useTranslations("catalogue.editor");
  const { reference, form, change, name, category } = ctx;
  return (
    <View style={{ gap: 18 }}>
      <Input
        label={t("fields.name")}
        value={form.name ?? ""}
        onChangeText={(v) => change({ name: v.slice(0, limitOf(reference, "name_max", 120)) })}
        placeholder={t("fields.namePh")}
        testID="editor-name"
      />
      <View style={{ gap: 8 }}>
        <Label>{t("fields.category")}</Label>
        <PillRow>
          {reference.categories.map((c) => (
            <Pill
              size="sm"
              key={c.code}
              label={name(c.name, c.code)}
              on={form.category_code === c.code}
              onPress={() => change({ category_code: c.code, type_code: null })}
            />
          ))}
        </PillRow>
        <Text size={12} tone="muted">
          {t("forbidden", {
            list: reference.forbidden.map((f) => name(f.name, f.code)).join(", "),
          })}
        </Text>
        {category?.sensitive ? (
          <Text size={12.5} tone="warnText">
            {t("sensitive")}
          </Text>
        ) : null}
      </View>
      <View style={{ gap: 8 }}>
        <Label>{t("fields.type")}</Label>
        <PillRow>
          {reference.types
            .filter((ty) => ty.category_code === form.category_code)
            .map((ty) => (
              <Pill
                size="sm"
                key={ty.code}
                label={name(ty.name, ty.code)}
                on={form.type_code === ty.code}
                onPress={() => change({ type_code: ty.code })}
              />
            ))}
        </PillRow>
      </View>
      <View style={{ gap: 8 }}>
        <Label>{t("fields.condition")}</Label>
        <PillRow>
          {reference.conditions.map((c) => (
            <Pill
              size="sm"
              key={c.code}
              label={name(c.name, c.code)}
              on={(form.condition_code ?? "new") === c.code}
              onPress={() => change({ condition_code: c.code })}
            />
          ))}
        </PillRow>
      </View>
      <View style={{ gap: 8 }}>
        <Label>{t("fields.warranty")}</Label>
        <PillRow>
          {WARRANTIES.map((m) => (
            <Pill
              size="sm"
              key={m}
              label={m ? t("months", { n: m }) : t("none")}
              on={(form.warranty_months ?? 0) === m}
              onPress={() =>
                change({ warranty_months: m || null, warranty_by: m ? "store" : null })
              }
            />
          ))}
        </PillRow>
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- 3. options and stock */

export function VariantsStep({
  ctx,
  productKey,
  axes,
  rows,
  cols,
  setRows,
  setCols,
  cells,
  editCells,
}: {
  ctx: StepCtx;
  /** The product shown (the free option's editor starts again on another one). */
  productKey: string;
  axes: string[];
  rows: string[];
  cols: string[];
  setRows: (v: string[]) => void;
  setCols: (v: string[]) => void;
  cells: Cell[];
  editCells: (next: Cell[]) => void;
}) {
  const t = useTranslations("catalogue.editor");
  const theme = useTheme();
  const { reference, name, form, change } = ctx;
  const axisRef = (code: string) => reference.option_axes.find((a) => a.code === code);
  if (axes.length === 0)
    return (
      <View style={{ gap: 14 }}>
        {form.free_option ? null : (
          <View style={{ gap: 8 }}>
            <Label>{t("fields.stock")}</Label>
            <NumberBox
              value={String(cells.at(-1)?.stock ?? 0)}
              label={t("fields.stock")}
              testID="editor-stock"
              wide
              onChange={(v) => editCells([{ options: {}, stock: Number(v || 0) }])}
            />
          </View>
        )}
        <FreeOptionEditor
          key={productKey}
          value={(form.free_option as { name: string; values: string[] } | null) ?? null}
          cells={cells}
          onOption={(next) => change({ free_option: next })}
          onCells={editCells}
        />
      </View>
    );
  return (
    <View style={{ gap: 16 }}>
      {axes.map((axis, ai) => {
        const ref = axisRef(axis);
        const chosen = ai === 0 ? rows : cols;
        const setChosen = ai === 0 ? setRows : setCols;
        return (
          <View key={axis} style={{ gap: 8 }}>
            <Label>{name(ref?.name, axis)}</Label>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {(ref?.values ?? []).map((v) => {
                const on = chosen.includes(v.code);
                const toggle = () => {
                  const next = on ? chosen.filter((x) => x !== v.code) : [...chosen, v.code];
                  setChosen(next);
                  const r = ai === 0 ? next : rows;
                  const c = ai === 1 ? next : cols;
                  if (on) editCells(keepChosen(cells, axes, r, c));
                };
                return ref?.kind === "colour" ? (
                  <Pressable
                    key={v.code}
                    accessibilityRole="button"
                    accessibilityLabel={name(v.name, v.code)}
                    aria-selected={on}
                    onPress={toggle}
                    hitSlop={2}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      borderWidth: 2,
                      borderColor: on ? theme.colors.text : theme.colors.line,
                      padding: 3,
                    }}
                  >
                    {/* the colour itself is the product's data (its hex), not a theme colour */}
                    <View
                      style={{
                        flex: 1,
                        borderRadius: 16,
                        backgroundColor: v.hex ?? theme.colors.panel2,
                      }}
                    />
                  </Pressable>
                ) : (
                  <Pill
                    size="sm"
                    key={v.code}
                    label={name(v.name, v.code)}
                    on={on}
                    onPress={toggle}
                  />
                );
              })}
            </View>
          </View>
        );
      })}
      {rows.length && (axes.length < 2 || cols.length) ? (
        <View style={{ gap: 10 }} testID="stock-grid">
          {gridOf(axes, rows, cols, cells).map((r) => (
            <Card key={r.row}>
              <View style={{ gap: 8 }}>
                <Text weight={700} size={14}>
                  {name(axisRef(axes[0])?.values.find((v) => v.code === r.row)?.name, r.row)}
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {r.cols.map((c) => {
                      const colName = c.col
                        ? name(axisRef(axes[1])?.values.find((v) => v.code === c.col)?.name, c.col)
                        : t("fields.stock");
                      return (
                        <View key={c.col} style={{ alignItems: "center", gap: 4 }}>
                          <Text face="mono" size={11.5} tone="muted">
                            {colName}
                          </Text>
                          <NumberBox
                            value={String(c.stock)}
                            label={t("cellAria", { row: r.row, col: c.col })}
                            onChange={(v) => {
                              const opts: Record<string, string> =
                                axes.length > 1
                                  ? { [axes[0]]: r.row, [axes[1]]: c.col }
                                  : { [axes[0]]: r.row };
                              editCells(setCell(cells, axes, opts, Number(v || 0)));
                            }}
                          />
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            </Card>
          ))}
        </View>
      ) : (
        <View
          style={{ borderRadius: theme.radii.md, backgroundColor: theme.colors.bg, padding: 12 }}
        >
          <Text size={13} tone="muted">
            {t("pickBoth")}
          </Text>
        </View>
      )}
      <Text size={13} tone="muted">
        {t("total", { n: totalStock(cells) })}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- 4. price */

export function PriceStep({ ctx }: { ctx: StepCtx }) {
  const t = useTranslations("catalogue.editor");
  const tApp = useTranslations("app.dashboard");
  const format = useFormatter();
  const { form, change } = ctx;
  const [day, setDay] = useState((form.promo_ends_at ?? "").slice(0, 10));
  // the typed field is the fallback of the calendar; the sheet opens on the phone's today
  const [typing, setTyping] = useState(false);
  const [sheetToday, setSheetToday] = useState<string | null>(null);
  const promoOn = form.promo_price !== null && form.promo_price !== undefined;
  const dayBad = day.trim() !== "" && promoEndsOf(day) === null;
  const picked = splitDateTime((form.promo_ends_at ?? "").slice(0, 10));
  const pickDay = (iso: string) => {
    setDay(iso);
    change({ promo_ends_at: promoEndsOf(iso) });
  };
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
        <View style={{ width: 150 }}>
          <Input
            label={t("fields.price")}
            value={String(form.price ?? "")}
            onChangeText={(v) => change({ price: priceText(v) })}
            keyboardType="decimal-pad"
            inputMode="decimal"
            mono
            style={{ fontSize: 18 }}
            testID="editor-price"
          />
        </View>
        <Text face="mono" size={16} style={{ paddingBottom: 12 }}>
          {t("dt")}
        </Text>
      </View>
      <Text size={12.5} tone="muted">
        {t("priceNote")}
      </Text>
      <Card>
        <View style={{ gap: 10 }}>
          <SwitchRow
            label={t("promo")}
            hint={t("promoNote")}
            value={promoOn}
            onChange={(on) =>
              change(
                on
                  ? { promo_price: String(form.price ?? "") }
                  : { promo_price: null, promo_ends_at: null },
              )
            }
          />
          {promoOn ? (
            <View style={{ gap: 10 }}>
              <Input
                label={t("promoPrice")}
                value={String(form.promo_price ?? "")}
                onChangeText={(v) => change({ promo_price: priceText(v) })}
                keyboardType="decimal-pad"
                inputMode="decimal"
                mono
              />
              {typing ? (
                <Input
                  label={t("promoEnds")}
                  value={day}
                  onChangeText={(v) => {
                    setDay(v);
                    const iso = promoEndsOf(v);
                    if (iso || v.trim() === "") change({ promo_ends_at: iso });
                  }}
                  placeholder={tApp("datePh")}
                  keyboardType="numbers-and-punctuation"
                  mono
                  testID="editor-promo-ends-typed"
                  error={dayBad ? tApp("badDate", { example: "2026-10-31" }) : null}
                />
              ) : (
                <DateField
                  label={t("promoEnds")}
                  shown={
                    picked ? format.dateTime(dayDate(picked.day), { dateStyle: "long" }) : null
                  }
                  placeholder={tApp("pickDay")}
                  onOpen={() => setSheetToday(localDay(new Date()))}
                  onClear={
                    form.promo_ends_at
                      ? () => {
                          setDay("");
                          change({ promo_ends_at: null });
                        }
                      : undefined
                  }
                  clearLabel={tApp("clearDate")}
                  testID="editor-promo-ends"
                />
              )}
              <TypeLink
                typing={typing}
                onToggle={() => {
                  setTyping((v) => !v);
                  setDay((form.promo_ends_at ?? "").slice(0, 10));
                }}
              />
            </View>
          ) : null}
        </View>
      </Card>
      {sheetToday ? (
        <DateSheet
          open
          onClose={() => setSheetToday(null)}
          value={picked?.day ?? ""}
          today={sheetToday}
          min={sheetToday}
          onPick={pickDay}
          title={t("promoEnds")}
          labels={{ prevMonth: tApp("prevMonth"), nextMonth: tApp("nextMonth") }}
          quick={promoQuick(sheetToday).map((q) => ({ label: tApp(q.key), day: q.day }))}
          testID="promo-ends-sheet"
          dayTestIDPrefix="promo-day"
        />
      ) : null}
    </View>
  );
}

/**
 * A date of the product window as a field that opens the calendar (the website's date inputs):
 * the date picked, or what to pick; the cross takes the date away.
 */
function DateField({
  label,
  shown,
  placeholder,
  onOpen,
  onClear,
  clearLabel,
  testID,
}: {
  label: string;
  shown: string | null;
  placeholder: string;
  onOpen: () => void;
  onClear?: () => void;
  clearLabel: string;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text size={13} weight={600} tone="muted">
        {label}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={shown ? `${label}, ${shown}` : label}
          onPress={onOpen}
          style={({ pressed }) => ({
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 46,
            paddingHorizontal: 12,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
            backgroundColor: theme.colors.input,
          })}
        >
          <Icon name="calendar" size={17} tone="muted" />
          <Text face="mono" size={14} tone={shown ? "text" : "faint"} style={{ flex: 1 }}>
            {shown ?? placeholder}
          </Text>
          <Icon name="chevronDown" size={15} tone="faint" />
        </Pressable>
        {onClear ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={clearLabel}
            onPress={onClear}
            testID={`${testID}-clear`}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              borderRadius: theme.radii.md,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <Icon name="close" size={14} tone="muted" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** "Écrire la date au clavier" / "Choisir dans le calendrier": the typed field, as a fallback. */
function TypeLink({ typing, onToggle }: { typing: boolean; onToggle: () => void }) {
  const tApp = useTranslations("app.dashboard");
  return (
    <Pressable
      accessibilityRole="button"
      aria-expanded={typing}
      onPress={onToggle}
      style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}
    >
      <Text size={13} weight={700} tone="textSoft" style={{ textDecorationLine: "underline" }}>
        {typing ? tApp("useCalendar") : tApp("typeDate")}
      </Text>
    </Pressable>
  );
}

/* ---------------------------------------------------------------- 5. description and sheet */

export interface DescExtras {
  /** The product shown (the size guide's editor starts again on another one). */
  productKey: string;
  /** The store's own lines as typed (only complete ones are sent). */
  lines: Line[];
  onLines: (next: Line[]) => void;
  /** What the assistant writes from (the sheet the store filled, never a buyer's data). */
  draftNotes: string;
  /** The assistant's draft is shown and not kept yet. */
  aiDraft: boolean;
  onDraft: (text: string) => void;
  onKeepDraft: () => void;
  /** Typing in the description drops the draft's note (the text is then the store's). */
  onTyped: () => void;
  /** A fashion product: the size guide, starting from its chosen sizes. */
  fashion: boolean;
  sizeNames: string[];
}

export function DescStep({ ctx, extras }: { ctx: StepCtx; extras: DescExtras }) {
  const t = useTranslations("catalogue.editor");
  const tx = useTranslations("catalogue.editor.extras");
  const theme = useTheme();
  const { reference, form, change, name, category } = ctx;
  const facts = (form.facts ?? []) as Fact[];
  const fields = reference.fields.filter(
    (f) => f.category_codes.length === 0 || f.category_codes.includes(form.category_code ?? ""),
  );
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 8 }}>
        <DraftButton name={form.name ?? ""} notes={extras.draftNotes} onDraft={extras.onDraft} />
        <Input
          label={t("fields.description")}
          value={form.description ?? ""}
          onChangeText={(v) => {
            extras.onTyped();
            change({ description: v.slice(0, limitOf(reference, "description_max", 4000)) });
          }}
          placeholder={t("fields.descriptionPh")}
          multiline
          style={{ minHeight: 130 }}
          testID="editor-description"
        />
        {extras.aiDraft ? (
          <View
            testID="draft-note"
            style={{
              gap: 8,
              borderRadius: theme.radii.md,
              backgroundColor: theme.colors.bg,
              padding: 10,
            }}
          >
            <Text size={12.5} tone="faint">
              {tx("draft.note")}
            </Text>
            <Button
              label={tx("draft.keep")}
              variant="secondary"
              size="sm"
              style={{ alignSelf: "flex-start" }}
              testID="draft-keep"
              onPress={extras.onKeepDraft}
            />
          </View>
        ) : null}
      </View>
      <View style={{ gap: 10 }}>
        <Label>{t("sheet", { category: name(category?.name, form.category_code ?? "") })}</Label>
        {facts.map((f, i) => (
          <Input
            key={`${f.field ?? f.label}-${i}`}
            label={f.label}
            value={f.value}
            onChangeText={(v) =>
              change({ facts: facts.map((x, k) => (k === i ? { ...x, value: v } : x)) })
            }
          />
        ))}
        <Text weight={700} size={13}>
          {t("addFact")}
        </Text>
        <PillRow>
          {fields
            .filter((f) => !facts.some((x) => x.field === f.code))
            .map((f) => (
              <Pill
                size="sm"
                key={f.code}
                icon="plus"
                label={name(f.name, f.code)}
                on={false}
                onPress={() =>
                  change({
                    facts: [...facts, { field: f.code, label: name(f.name, f.code), value: "" }],
                  })
                }
              />
            ))}
          <Pill
            size="sm"
            icon="plus"
            label={tx("lines.other")}
            on={false}
            testID="extra-line-add"
            onPress={() => extras.onLines([...extras.lines, { label: "", value: "" }])}
          />
        </PillRow>
        <ExtraLinesEditor lines={extras.lines} onLines={extras.onLines} />
        <Text size={12} tone="muted">
          {t("factsNote")}
        </Text>
      </View>
      {extras.fashion ? (
        <SizeGuideEditor
          key={extras.productKey}
          value={(form.size_guide as Guide | null | undefined) ?? null}
          sizes={extras.sizeNames}
          onChange={(g) => change({ size_guide: g })}
        />
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- 6. hashtags */

export function TagsStep({ ctx }: { ctx: StepCtx }) {
  const t = useTranslations("catalogue.editor");
  const theme = useTheme();
  const { reference, form, change } = ctx;
  const [tag, setTag] = useState("");
  const list = form.hashtags ?? [];
  const max = limitOf(reference, "hashtags_max", 8);
  const add = () => {
    const v = tagFrom(tag, list, max);
    if (!v) return;
    change({ hashtags: [...list, v] });
    setTag("");
  };
  return (
    <View style={{ gap: 14 }}>
      <Label>{t("tagsCount", { n: list.length, max })}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {list.map((h) => (
          <Pressable
            key={h}
            accessibilityRole="button"
            accessibilityLabel={t("removeTag", { tag: h })}
            onPress={() => change({ hashtags: list.filter((x) => x !== h) })}
            hitSlop={{ top: 4, bottom: 4 }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: 36,
              paddingHorizontal: 10,
              borderRadius: theme.radii.xs,
              borderWidth: 1,
              borderColor: theme.colors.line,
            }}
          >
            <Text face="mono" weight={700} size={13} tone="warnText">
              #{h}
            </Text>
            <Icon name="close" size={12} tone="muted" />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <Input
            value={tag}
            onChangeText={setTag}
            onSubmitEditing={add}
            placeholder={t("tagPh")}
            accessibilityLabel={t("tagPh")}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            blurOnSubmit={false}
            mono
            testID="editor-tag"
          />
        </View>
        <Button label={t("addTag")} variant="secondary" size="lg" onPress={add} />
      </View>
      <View
        style={{
          borderWidth: 1,
          borderColor: theme.colors.line,
          borderRadius: theme.radii.md,
          backgroundColor: theme.colors.bg,
          padding: 12,
        }}
      >
        <Text size={13}>
          <Text size={13} weight={700}>
            {t("tagsRule.b")}
          </Text>{" "}
          {t("tagsRule.text")}
        </Text>
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- 7. delivery */

export function DeliveryStep({ ctx, governorates }: { ctx: StepCtx; governorates: Governorate[] }) {
  const t = useTranslations("catalogue.editor");
  const { reference, form, change, name, category } = ctx;
  const parcel = form.parcel_size_code ?? category?.default_parcel_size ?? "small";
  const excluded = form.excluded_governorates ?? [];
  return (
    <View style={{ gap: 18 }}>
      <View style={{ gap: 8 }}>
        <Label>{t("fields.parcel")}</Label>
        <PillRow>
          {reference.parcel_sizes.map((p) => (
            <Pill
              size="sm"
              key={p.code}
              label={name(p.name, p.code)}
              on={parcel === p.code}
              onPress={() => change({ parcel_size_code: p.code })}
            />
          ))}
        </PillRow>
        <Text size={12} tone="muted">
          {t("parcelNote")}
        </Text>
      </View>
      <View style={{ gap: 8 }}>
        <Label>{t("fields.preparation")}</Label>
        <PillRow>
          {(reference.preparation_delays ?? []).map((p) => (
            <Pill
              size="sm"
              key={p.code}
              label={name(p.name, p.code)}
              on={(form.preparation_code ?? "h24") === p.code}
              onPress={() => change({ preparation_code: p.code })}
              testID={`prep-${p.code}`}
            />
          ))}
        </PillRow>
      </View>
      <Card testID="delivery-terms">
        {DELIVERY_TERMS.map((k) => (
          <SwitchRow
            key={k}
            label={t(`terms.${k}.k`)}
            hint={t(`terms.${k}.sub`)}
            value={Boolean(form[k])}
            onChange={(on) => change({ [k]: on })}
          />
        ))}
        <Text size={12} tone="muted">
          {t("terms.note")}
        </Text>
      </Card>
      <View style={{ gap: 10 }}>
        <Label>{t("excluded")}</Label>
        {groupGovernorates(governorates).map((g) => (
          <View key={g.key} style={{ gap: 6 }}>
            <Text size={12.5} weight={700}>
              {t(`regions.${g.key}`)}
            </Text>
            <PillRow>
              {g.rows.map((r) => {
                const off = excluded.includes(r.code);
                return (
                  <Pill
                    size="sm"
                    key={r.code}
                    label={name(r.name, r.code)}
                    on={false}
                    strike={off}
                    onPress={() =>
                      change({
                        excluded_governorates: off
                          ? excluded.filter((x) => x !== r.code)
                          : [...excluded, r.code],
                      })
                    }
                  />
                );
              })}
            </PillRow>
          </View>
        ))}
        <Text size={12} tone="muted">
          {t("excludedNote")}
        </Text>
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- 8. publishing */

export function PublishStep({
  ctx,
  when,
  setWhen,
  releaseText,
  setReleaseText,
  status,
  onPause,
  busy,
}: {
  ctx: StepCtx;
  when: When;
  setWhen: (w: When) => void;
  releaseText: string;
  setReleaseText: (v: string) => void;
  status: ProductStatus;
  onPause: (on: boolean) => void;
  busy: boolean;
}) {
  const t = useTranslations("catalogue.editor");
  const tApp = useTranslations("app.dashboard");
  const theme = useTheme();
  const format = useFormatter();
  // the typed field is the fallback of the calendar; the sheet opens on the phone's clock
  const [typing, setTyping] = useState(false);
  const [sheetNow, setSheetNow] = useState<Date | null>(null);
  const picked = splitDateTime(releaseText);
  const moment =
    picked && picked.hour !== null && picked.minute !== null
      ? { day: picked.day, hour: picked.hour, minute: picked.minute }
      : null;
  const bounds = sheetNow
    ? releaseBounds(sheetNow, limitOf(ctx.reference, "release_max_days", RELEASE_MAX_DAYS))
    : null;
  const sheetToday = sheetNow ? localDay(sheetNow) : null;
  return (
    <View style={{ gap: 10 }}>
      {(["now", "later", "draft"] as const).map((w) => {
        const on = when === w;
        return (
          <Pressable
            key={w}
            accessibilityRole="radio"
            aria-checked={on}
            onPress={() => setWhen(w)}
            style={{
              borderRadius: theme.radii.lg,
              borderWidth: 1,
              borderColor: on ? theme.colors.warnText : theme.colors.line,
              backgroundColor: on ? theme.colors.panel2 : "transparent",
              padding: 14,
              gap: 4,
            }}
          >
            <Text weight={700} size={14.5}>
              {t(`when.${w}.title`)}
            </Text>
            <Text size={13} tone="muted">
              {t(`when.${w}.text`)}
            </Text>
            {w === "later" && on ? (
              <View style={{ marginTop: 8 }}>
                {typing ? (
                  <Input
                    label={t("releaseAt")}
                    value={releaseText}
                    onChangeText={setReleaseText}
                    placeholder={tApp("dateTimePh")}
                    keyboardType="numbers-and-punctuation"
                    mono
                    testID="editor-release-typed"
                  />
                ) : (
                  <DateField
                    label={t("releaseAt")}
                    shown={
                      moment
                        ? `${format.dateTime(dayDate(moment.day), { dateStyle: "medium" })} · ${clockOf(moment.hour, moment.minute)}`
                        : null
                    }
                    placeholder={tApp("pickMoment")}
                    onOpen={() => setSheetNow(new Date())}
                    onClear={releaseText ? () => setReleaseText("") : undefined}
                    clearLabel={tApp("clearDate")}
                    testID="editor-release"
                  />
                )}
                <TypeLink typing={typing} onToggle={() => setTyping((v) => !v)} />
              </View>
            ) : null}
          </Pressable>
        );
      })}
      {ctx.category?.sensitive ? (
        <Text size={13} tone="warnText">
          {t("sensitive")}
        </Text>
      ) : null}
      {status !== "draft" ? (
        <Text weight={700} size={13.5} testID="editor-status">
          {t(`statusLine.${status}`)}
        </Text>
      ) : null}
      {status === "published" || status === "paused" ? (
        <Button
          label={status === "published" ? tApp("pause") : tApp("resume")}
          variant="outline"
          disabled={busy}
          onPress={() => onPause(status === "published")}
        />
      ) : null}
      {bounds && sheetToday ? (
        <DateSheet
          open
          onClose={() => setSheetNow(null)}
          value={moment ? withTime(moment.day, moment.hour, moment.minute) : ""}
          today={sheetToday}
          min={bounds.min}
          max={bounds.max}
          time={{
            step: RELEASE_STEP,
            labels: {
              hour: tApp("hour"),
              minute: tApp("minute"),
              done: tApp("done"),
              changeDay: tApp("changeDay"),
            },
          }}
          onPick={(v) => setReleaseText(releaseTextOf(v))}
          title={t("releaseAt")}
          labels={{ prevMonth: tApp("prevMonth"), nextMonth: tApp("nextMonth") }}
          quick={releaseQuick(sheetToday).map((q) => ({ label: tApp(q.key), day: q.day }))}
          testID="release-sheet"
          dayTestIDPrefix="release-day"
        />
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- what the buyer will see */

export function BuyerPreview({ ctx, product }: { ctx: StepCtx; product: Product | null }) {
  const t = useTranslations("catalogue.editor");
  const lang = useLocale();
  const theme = useTheme();
  const { form, name, category } = ctx;
  const cover = mediaUrl(product?.photos[0]?.url);
  return (
    <View style={{ gap: 10 }} testID="editor-preview">
      <Text caps size={10.5} tone="warnText">
        {t("previewK")}
      </Text>
      <View
        style={{
          borderRadius: theme.radii.lg,
          borderWidth: 1,
          borderColor: theme.colors.line,
          overflow: "hidden",
        }}
      >
        <View style={{ height: 240 }}>
          {cover ? (
            <Image source={{ uri: cover }} style={{ flex: 1 }} contentFit="cover" />
          ) : (
            <ProductPhoto
              seed={product?.id ?? "new"}
              category={null}
              width="100%"
              height={240}
              iconSize={43}
              radius={0}
            />
          )}
          <View
            style={{
              position: "absolute",
              bottom: 8,
              start: 8,
              borderRadius: theme.radii.xs,
              backgroundColor: theme.colors.text,
              paddingHorizontal: 8,
              paddingVertical: 2,
            }}
          >
            <Text face="mono" weight={700} size={13} tone="bg">
              {form.price ? formatDinars(String(form.promo_price ?? form.price), lang) : "—"}{" "}
              {t("dt")}
            </Text>
          </View>
        </View>
        <View style={{ padding: 12, gap: 3 }}>
          <Text weight={700} size={15}>
            {form.name || t("namePlaceholder")}
          </Text>
          <Text size={12} tone="muted">
            {name(category?.name, form.category_code ?? "")}
          </Text>
          <Text size={13} tone="textSoft" style={{ marginTop: 6 }}>
            {form.description || t("descPlaceholder")}
          </Text>
        </View>
      </View>
    </View>
  );
}
