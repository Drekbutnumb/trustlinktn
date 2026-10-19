import { Pressable, View } from "react-native";

import { ProductPhoto } from "@/components/brand";
import { Icon, Sheet, Skeleton, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";

import { patchLine, removeLine, type StoreProduct } from "../../checkout/api";
import { addableProducts } from "../../logic";
import { StepButton } from "./StepButton";
import type { Axis, CheckoutCtx } from "./types";

export function ProductStep({
  c,
  axes,
  lineBusy,
  editLine,
  onAddOpen,
}: {
  c: CheckoutCtx;
  axes: Record<string, Axis[]>;
  lineBusy: string | null;
  editLine: (id: string, run: () => Promise<unknown>) => Promise<void>;
  onAddOpen: () => void;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const theme = useTheme();
  const { group, value } = c;
  return (
    <View style={{ gap: 12 }}>
      {group.lines.map((l) => (
        <View
          key={l.id}
          style={{
            flexDirection: "row",
            gap: 12,
            padding: 12,
            borderRadius: theme.radii.lg,
            borderWidth: 1,
            borderColor: theme.colors.line,
            backgroundColor: theme.colors.panel,
            opacity: lineBusy === l.id ? 0.6 : 1,
          }}
        >
          <ProductPhoto
            url={l.product.photo?.thumb_url}
            seed={l.product.id}
            category={l.product.category_code}
            size={64}
          />
          <View style={{ flex: 1, gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
              <Text weight={700} size={14} style={{ flex: 1 }}>
                {l.product.name}
              </Text>
              <Text face="mono" size={13}>
                {formatDinars(l.line_total, locale)} {t("dt")}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("removeLine")}
                hitSlop={8}
                onPress={() => void editLine(l.id, () => removeLine(l.id))}
                style={{
                  width: 32,
                  height: 32,
                  alignItems: "center",
                  justifyContent: "center",
                  marginTop: -6,
                }}
              >
                <Icon name="close" size={15} tone="muted" />
              </Pressable>
            </View>
            {(axes[l.product.id] ?? []).map((axis) => (
              <View key={axis.code} style={{ gap: 6 }}>
                <Text
                  size={12.5}
                  tone={l.missing_options.includes(axis.code) ? "warnText" : "muted"}
                >
                  {axis.code === "colour" ? t("colour") : t("size")}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {axis.values.map((v) => {
                    const on = (l.options as Record<string, string> | null)?.[axis.code] === v.code;
                    const pick = () =>
                      void editLine(l.id, () =>
                        patchLine(l.id, {
                          options: {
                            ...((l.options ?? {}) as Record<string, string>),
                            [axis.code]: v.code,
                          },
                        }),
                      );
                    return axis.code === "colour" ? (
                      <Pressable
                        key={v.code}
                        accessibilityRole="radio"
                        accessibilityLabel={value(axis.code, v.code)}
                        aria-checked={on}
                        aria-disabled={!v.in_stock}
                        disabled={!v.in_stock}
                        onPress={pick}
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 22,
                          borderWidth: 2,
                          borderColor: on ? theme.colors.text : theme.colors.line,
                          padding: 3,
                          opacity: v.in_stock ? 1 : 0.4,
                        }}
                      >
                        <View
                          style={{
                            flex: 1,
                            borderRadius: 18,
                            backgroundColor: v.hex ?? theme.colors.panel2,
                          }}
                        />
                      </Pressable>
                    ) : (
                      <Pressable
                        key={v.code}
                        accessibilityRole="radio"
                        accessibilityLabel={value(axis.code, v.code)}
                        aria-checked={on}
                        aria-disabled={!v.in_stock}
                        disabled={!v.in_stock}
                        onPress={pick}
                        style={{
                          minWidth: 44,
                          height: 44,
                          paddingHorizontal: 10,
                          borderRadius: theme.radii.sm,
                          borderWidth: 1,
                          alignItems: "center",
                          justifyContent: "center",
                          borderColor: on ? theme.colors.text : theme.colors.line,
                          backgroundColor: on ? theme.colors.panel2 : "transparent",
                          opacity: v.in_stock ? 1 : 0.4,
                        }}
                      >
                        <Text
                          face="mono"
                          size={13}
                          weight={on ? 700 : 400}
                          style={v.in_stock ? undefined : { textDecorationLine: "line-through" }}
                        >
                          {value(axis.code, v.code)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
            <Text size={12.5} tone="muted">
              {t("quantity")}
            </Text>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 8,
                marginTop: -4,
              }}
            >
              <StepButton
                icon="minus"
                label={t("less")}
                disabled={l.quantity <= 1}
                onPress={() =>
                  void editLine(l.id, () => patchLine(l.id, { quantity: l.quantity - 1 }))
                }
              />
              <Text face="mono" size={15} weight={700} style={{ minWidth: 24 }} align="center">
                {l.quantity}
              </Text>
              <StepButton
                icon="plus"
                label={t("more")}
                onPress={() =>
                  void editLine(l.id, () => patchLine(l.id, { quantity: l.quantity + 1 }))
                }
              />
              {!l.in_stock ? (
                <Text size={12.5} tone="redText">
                  {t("outOfStock")}
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      ))}
      <Pressable
        testID="checkout-add-other"
        accessibilityRole="button"
        onPress={onAddOpen}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          alignSelf: "flex-start",
          gap: 6,
          minHeight: 44,
          paddingHorizontal: 12,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: theme.colors.lineHi,
          backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        })}
      >
        <Icon name="plus" size={14} strokeWidth={2.4} />
        <Text size={13} weight={700} style={{ flexShrink: 1 }}>
          {t("addOther", { store: group.store.name })}
        </Text>
      </Pressable>
      <Text size={12.5} tone="muted">
        {t("oneStore")}
      </Text>
    </View>
  );
}

export function AddOtherSheet({
  open,
  onClose,
  storeName,
  inOrder,
  others,
  adding,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  storeName: string;
  inOrder: string[];
  others: StoreProduct[] | null;
  adding: string | null;
  onAdd: (productId: string) => void;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const theme = useTheme();
  const list = others === null ? null : addableProducts(others, inOrder);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("addOther", { store: storeName })}
      testID="checkout-others"
    >
      {list === null ? (
        <View style={{ gap: 8 }}>
          <Skeleton height={52} />
          <Skeleton height={52} />
        </View>
      ) : list.length === 0 ? (
        <Text tone="muted" size={13.5}>
          {t("addNone", { store: storeName })}
        </Text>
      ) : (
        <View style={{ gap: 2 }}>
          {list.map((p) => (
            <Pressable
              key={p.id}
              testID="checkout-other"
              accessibilityRole="button"
              accessibilityLabel={`${p.name}, ${formatDinars(p.promo_price ?? p.price, locale)} ${t("dt")}`}
              disabled={!!adding}
              onPress={() => onAdd(p.id)}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                minHeight: 56,
                paddingHorizontal: 8,
                borderRadius: theme.radii.md,
                backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                opacity: adding && adding !== p.id ? 0.5 : 1,
              })}
            >
              <ProductPhoto
                url={p.photos[0]?.thumb_url ?? p.photos[0]?.url}
                seed={p.id}
                category={p.category_code}
                size={40}
              />
              <Text weight={700} size={14} numberOfLines={2} style={{ flex: 1 }}>
                {p.name}
              </Text>
              <Text face="mono" weight={700} size={13}>
                {formatDinars(p.promo_price ?? p.price, locale)} {t("dt")}
              </Text>
              <Icon name="plus" size={16} tone="muted" />
            </Pressable>
          ))}
        </View>
      )}
    </Sheet>
  );
}
