import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Icon, Label, Sheet, Text, useToast } from "@/components/ui";
import { toApiError } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import {
  blocksState,
  layoutOf,
  LAYOUTS,
  list,
  obj,
  shownBlocks,
  str,
  tintOfStore,
  tintTokens,
  toggleHidden,
  WIRES,
  type Any,
  type Layout,
} from "../logic";
import { saveDisplay, storeProducts } from "../store/api";
import { BLOCKS, PINS_MAX, TINTS, type Block } from "../store/data";
import { moveBlock, togglePin } from "../store/rules";
import { Gradient } from "./bits";
import { ProductCard } from "./ProductCard";

/**
 * "Affichage de la page" (drawing store-desktop, the owner's display panel) as a sheet: the layout
 * (as drawn: Vitrine, Journal, Catalogue), the tint, the showcase's blocks in order (up / hide),
 * "À la une" (5 products at most). The facts record is not here: the store can never touch it.
 * Every change saves at once.
 */
export function DisplaySheet({
  page,
  open,
  onClose,
  onSaved,
}: {
  page: Any;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("store.display");
  const tApp = useTranslations("app.storePage");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  const toast = useToast();
  const names = Object.fromEntries(list(page.categories).map((c) => [str(c.code), c.name]));
  const start = blocksState(list(obj(page.showcase).blocks).map(String));
  const [layout, setLayout] = useState<Layout>(layoutOf(page.layout_code));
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
    <Sheet open={open} onClose={onClose} title={t("k")} testID="store-display">
      <Text size={13} tone="muted">
        {t("note")}
      </Text>

      {/* the layout, as drawn */}
      <View style={{ gap: 8 }}>
        <Label>{tApp("layouts.k")}</Label>
        <View style={{ flexDirection: "row", gap: 10 }} accessibilityRole="radiogroup">
          {LAYOUTS.map((k) => {
            const on = layout === k;
            return (
              <Pressable
                key={k}
                testID={`store-layout-${k}`}
                accessibilityRole="radio"
                aria-checked={on}
                accessibilityLabel={tApp(`layouts.${k}`)}
                onPress={() => {
                  if (on) return;
                  setLayout(k);
                  void save({ layout_code: k });
                }}
                style={{
                  flex: 1,
                  gap: 6,
                  padding: 8,
                  borderRadius: theme.radii.md,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? theme.colors.text : theme.colors.line,
                  backgroundColor: on ? theme.colors.panel2 : "transparent",
                }}
              >
                <Wire layout={k} />
                <Text size={12.5} weight={700} align="center">
                  {tApp(`layouts.${k}`)}
                </Text>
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

/** A layout's small drawing (drawing `WIRE`): the cover, the logo, the blocks. */
function Wire({ layout }: { layout: Layout }) {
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
      {WIRES[layout].map((r, i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            start: `${r[0]}%`,
            top: `${r[1]}%`,
            width: `${r[2]}%`,
            height: `${r[3]}%`,
            borderRadius: r[4] === 2 ? 99 : 2,
            backgroundColor:
              r[4] === 1
                ? theme.colors.lineHi
                : r[4] === 2
                  ? theme.colors.muted
                  : theme.colors.line,
            borderWidth: r[4] === 2 ? 1.5 : 0,
            borderColor: theme.colors.input,
          }}
        />
      ))}
    </View>
  );
}
