import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Icon, Label, Sheet, Text, useToast } from "@/components/ui";
import { toApiError } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import {
  blocksState,
  list,
  obj,
  shownBlocks,
  str,
  tintOfStore,
  tintTokens,
  toggleHidden,
  type Any,
} from "../logic";
import { saveDisplay, storeProducts } from "../store/api";
import {
  BLOCKS,
  LAYOUT_WIRES,
  LAYOUTS,
  PINS_MAX,
  TINTS,
  type Block,
  type Layout,
} from "../store/data";
import { layoutOf, moveBlock, togglePin } from "../store/rules";
import { Gradient } from "./bits";
import { ProductCard } from "./ProductCard";

/**
 * "Affichage de la page" (drawing store-desktop, the owner's display panel) as a sheet: the layout
 * (Vitrine, Journal, Catalogue: the shop front and the first tab), the tint, the showcase's blocks
 * in order (up / hide), "À la une" (5 products at most), and "Voir comme un acheteur". The facts
 * record is not here: the store can never touch it. Every change saves at once.
 */
export function DisplaySheet({
  page,
  open,
  onClose,
  onSaved,
  onPreview,
}: {
  page: Any;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** "Voir comme un acheteur": the page without her tools. */
  onPreview: () => void;
}) {
  const t = useTranslations("store.display");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  const toast = useToast();
  const names = Object.fromEntries(list(page.categories).map((c) => [str(c.code), c.name]));
  const start = blocksState(list(obj(page.showcase).blocks).map(String));
  const [layout, setLayout] = useState<Layout>(layoutOf(str(page.layout_code)));
  const [tint, setTint] = useState(tintOfStore(page.tint_code));
  const [order, setOrder] = useState<Block[]>(start.order);
  const [hidden, setHidden] = useState<Block[]>(start.hidden);
  const [pins, setPins] = useState<string[]>(list(obj(page.showcase).pinned).map((x) => str(x.id)));
  const [products, setProducts] = useState<Any[]>([]);
  const slug = str(page.slug);

  useEffect(() => {
    if (!open || !slug) return;
    const c = new AbortController();
    storeProducts(slug, { sort: "new" }, c.signal).then(
      (r) => setProducts(list(obj(r).items)),
      () => undefined,
    );
    return () => c.abort();
  }, [open, slug]);

  const save = async (body: Parameters<typeof saveDisplay>[0]) => {
    try {
      await saveDisplay(body);
      toast.show(t("saved"), "success");
      onSaved();
    } catch (e) {
      const code = toApiError(e).code;
      toast.show(errors.has(code as never) ? errors(code as never) : t("failed"), "error");
    }
  };

  const square = (on: boolean) => ({
    width: 44,
    height: 44,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: theme.radii.sm,
    borderWidth: 1,
    borderColor: on ? theme.colors.lineHi : theme.colors.line,
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("k")}
      testID="store-display"
      footer={
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="check" size={13} tone="green" />
            <Text size={12} tone="muted" style={{ flex: 1 }}>
              {t("savedNote")}
            </Text>
          </View>
          <Button
            testID="store-preview-buyer"
            label={t("preview")}
            icon="eye"
            variant="outline"
            block
            onPress={onPreview}
          />
        </View>
      }
    >
      <Text size={13} tone="muted">
        {t("note")}
      </Text>

      {/* the layout: the shop front and the first tab */}
      <View style={{ gap: 8 }}>
        <Label>{t("layout")}</Label>
        <View style={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={t("layout")}>
          {LAYOUTS.map((k) => {
            const on = layout === k;
            return (
              <Pressable
                key={k}
                testID={`store-layout-${k}`}
                accessibilityRole="radio"
                aria-checked={on}
                accessibilityLabel={`${t(`layouts.${k}.k`)}, ${t(`layouts.${k}.sub`)}`}
                onPress={() => {
                  if (on) return;
                  setLayout(k);
                  void save({ layout_code: k });
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  padding: 8,
                  borderRadius: theme.radii.strip,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? theme.colors.text : theme.colors.line,
                  backgroundColor: on ? theme.colors.panel2 : "transparent",
                }}
              >
                <View style={{ width: 84 }}>
                  <Wire layout={k} tint={tintTokens(tint).deep} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text size={14} weight={700}>
                    {t(`layouts.${k}.k`)}
                  </Text>
                  <Text size={12} tone="muted" lineHeight={16}>
                    {t(`layouts.${k}.sub`)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* the tint */}
      <View style={{ gap: 8 }}>
        <Label>{t("tint")}</Label>
        <View
          style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}
          accessibilityRole="radiogroup"
        >
          {TINTS.map((k) => {
            const on = tint === k;
            const tok = tintTokens(k);
            return (
              <Pressable
                key={k}
                accessibilityRole="radio"
                aria-checked={on}
                accessibilityLabel={k}
                onPress={() => {
                  if (on) return;
                  setTint(k);
                  void save({ tint_code: k });
                }}
                style={{
                  width: 44,
                  height: 44,
                  padding: 3,
                  borderRadius: 22,
                  borderWidth: 2,
                  borderColor: on ? theme.colors.text : "transparent",
                }}
              >
                <View style={{ flex: 1, borderRadius: 18, overflow: "hidden" }}>
                  <Gradient from={theme.colors[tok.hi]} to={theme.colors[tok.deep]} />
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* the blocks of the showcase */}
      <View style={{ gap: 4 }}>
        <Label>{t("blocks")}</Label>
        {order.map((b, i) => {
          const off = hidden.includes(b);
          const lastShown = !off && shownBlocks(order, hidden).length <= 1;
          return (
            <View
              key={b}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                minHeight: 52,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: theme.colors.line2,
              }}
            >
              <Text
                size={14}
                weight={700}
                tone={off ? "faint" : "text"}
                style={{ flex: 1, textDecorationLine: off ? "line-through" : "none" }}
              >
                {t(`blockNames.${b}`)}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("up")}
                disabled={i === 0}
                onPress={() => {
                  const next = moveBlock(order, b, -1);
                  setOrder(next);
                  void save({ showcase_blocks: shownBlocks(next, hidden) });
                }}
                style={[square(false), { opacity: i === 0 ? 0.4 : 1 }]}
              >
                <View style={{ transform: [{ rotate: "180deg" }] }}>
                  <Icon name="chevronDown" size={15} />
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="switch"
                aria-checked={!off}
                aria-disabled={lastShown}
                accessibilityLabel={t(off ? "show" : "hide")}
                disabled={lastShown}
                onPress={() => {
                  const h = toggleHidden(order, hidden, b);
                  setHidden(h);
                  void save({ showcase_blocks: shownBlocks(order, h) });
                }}
                style={[square(!off), { opacity: lastShown ? 0.4 : 1 }]}
              >
                <Icon name={off ? "eyeOff" : "eye"} size={15} tone={off ? "muted" : "text"} />
              </Pressable>
            </View>
          );
        })}
        <Text size={11.5} tone="faint">
          {t("blocksNote", { n: BLOCKS.length })}
        </Text>
      </View>

      {/* À la une */}
      <View style={{ gap: 8 }}>
        <Label>{t("pins", { n: pins.length, max: PINS_MAX })}</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {products.map((it) => (
            <ProductCard
              key={str(it.id)}
              names={names}
              p={it}
              pinned={pins.includes(str(it.id))}
              onPin={() => {
                const next = togglePin(pins, str(it.id));
                setPins(next);
                void save({ pinned_product_ids: next });
              }}
              style={{ width: "47.5%" }}
            />
          ))}
        </View>
      </View>
    </Sheet>
  );
}

/** A layout's small drawing (drawing `WIRE`): the cover and a round logo in the store's tint. */
function Wire({ layout, tint }: { layout: Layout; tint: keyof ThemeColors }) {
  const theme = useTheme();
  return (
    <View
      style={{
        aspectRatio: 1.25,
        borderRadius: theme.radii.xs,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.input,
        overflow: "hidden",
      }}
      aria-hidden
    >
      {LAYOUT_WIRES[layout].map(([x, y, w, h, kind], i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            start: `${x}%`,
            top: `${y}%`,
            width: `${w}%`,
            height: `${h}%`,
            borderRadius: kind === 2 ? 99 : theme.radii.bar - 1,
            backgroundColor: kind ? theme.colors[tint] : theme.colors.line,
            opacity: kind === 1 ? 0.75 : 1,
            borderWidth: kind === 2 ? 1.5 : 0,
            borderColor: theme.colors.input,
          }}
        />
      ))}
    </View>
  );
}
