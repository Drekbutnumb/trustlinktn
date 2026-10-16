import { router, type Href } from "expo-router";
import { Linking, Pressable, View } from "react-native";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button, Icon, Text, tap } from "@/components/ui";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";

import { cardLine, moveButton, nameOf, storeOrderHref } from "../../logic";
import { storeAction, whatsappAgain, type BoardItem } from "../../orders/api";
import type { BoardColumn } from "../../orders/data";
import { boardMove } from "../../orders/rules";
import { CheckBox } from "../parts";

/**
 * One order on the board (the website's board Card): its photo and reference, the private note's
 * flag, what it is, for whom and where, where it came from, its amount, its line, its next move
 * (the website's `boardMove`: confirm, ship, or hand over in person when no carrier takes it), and
 * "⋯" for every move the store may make now (the order's own rules). The website drags a card to
 * its next column; on the phone a long press opens the card's sheet with the same move.
 */
export function OrderCard({
  o,
  column,
  picked,
  onPick,
  busy,
  onAct,
  onMore,
  onLongPress,
}: {
  o: BoardItem;
  column: BoardColumn;
  picked: boolean;
  onPick: (on: boolean) => void;
  busy: boolean;
  onAct: (run: () => Promise<unknown>) => Promise<void>;
  onMore: () => void;
  /** The card's sheet (its move, picking it, opening the order). */
  onLongPress?: () => void;
}) {
  const t = useTranslations("orders.board");
  const tApp = useTranslations("app.dashboard");
  const lang = useLocale();
  const format = useFormatter();
  const theme = useTheme();
  const book = o.source !== "market";
  const move = boardMove(column, o);
  const button = move ? moveButton(move) : null;
  const who = book
    ? t("card.bookBuyer", { tail: o.buyer_phone_tail ?? "•••" })
    : o.buyer?.nickname
      ? `@${o.buyer.nickname}`
      : t("card.buyer");
  const place = o.governorate ? nameOf(o.governorate.name, lang) : (o.city ?? "");
  const line = cardLine(o, column);
  const lineText = !line
    ? null
    : line.key === "confirmBy"
      ? t("card.confirmBy", {
          time: format.dateTime(new Date(line.at), { hour: "2-digit", minute: "2-digit" }),
        })
      : line.key === "expected"
        ? t("card.expected", { day: format.dateTime(new Date(line.day), { weekday: "long" }) })
        : line.key === "tracking"
          ? line.text
          : t(`card.${line.key}`);
  const count = o.lines_summary?.count ?? 1;
  return (
    <View
      testID="store-order-row"
      style={{
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: picked
          ? theme.colors.text
          : column === "to_confirm"
            ? theme.colors.warnText
            : column === "to_prepare"
              ? theme.colors.redLine
              : theme.colors.line,
        backgroundColor: theme.colors.input,
        padding: 12,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityHint={onLongPress ? tApp("cardHint") : undefined}
          aria-selected={picked}
          onPress={() => router.push(storeOrderHref(o.id) as Href)}
          onLongPress={
            onLongPress
              ? () => {
                  tap();
                  onLongPress();
                }
              : undefined
          }
          testID="board-card"
          style={({ pressed }) => ({ flex: 1, gap: 8, opacity: pressed ? 0.7 : 1 })}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <ProductPhoto
              url={o.lines_summary?.photo?.url ?? null}
              seed={o.id}
              category={null}
              size={40}
              iconSize={14}
              radius={theme.radii.sm}
            />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text face="mono" size={11.5} tone="muted" numberOfLines={1} style={{ flex: 1 }}>
                  {o.reference}
                </Text>
                {o.has_note ? (
                  // the store's private note: a flag only, the text stays inside the order
                  <View
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel={t("card.note")}
                    testID="board-note-mark"
                  >
                    <Icon name="pencil" size={13} tone="muted" />
                  </View>
                ) : null}
              </View>
              <Text weight={700} size={14} numberOfLines={2}>
                {o.lines_summary?.first_name ?? o.reference}
                {count > 1 ? ` + ${count - 1}` : ""}
              </Text>
            </View>
          </View>
          <Text size={12.5} tone="muted" numberOfLines={1}>
            {who}
            {place ? ` · ${place}` : ""}
          </Text>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              borderTopWidth: 1,
              borderTopColor: theme.colors.line2,
              paddingTop: 8,
            }}
          >
            <View
              style={{
                borderWidth: 1,
                borderColor: theme.colors.line,
                borderRadius: theme.radii.xs,
                paddingHorizontal: 6,
                paddingVertical: 2,
              }}
            >
              <Text size={11} weight={700}>
                {book
                  ? o.channel
                    ? nameOf(o.channel.name, lang)
                    : t("source.book")
                  : t("source.market")}
              </Text>
            </View>
            <View style={{ flex: 1 }} />
            <PriceTag amount={formatDinars(o.total, lang)} unit={t("dt")} />
          </View>
          {lineText ? (
            <Text
              size={12}
              weight={700}
              tone={line?.tone === "warn" ? "warnText" : line?.tone === "ok" ? "green" : "muted"}
              face={line?.key === "tracking" ? "mono" : "sans"}
            >
              {lineText}
            </Text>
          ) : null}
        </Pressable>
        <View style={{ paddingTop: 10 }}>
          <CheckBox on={picked} onChange={onPick} label={t("card.pick", { ref: o.reference })} />
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {move && button ? (
          <Button
            label={t(`card.${button.label}`)}
            size="sm"
            variant="outline"
            disabled={busy}
            testID={button.testID}
            style={{ flex: 1 }}
            onPress={() => void onAct(() => storeAction(o.id, move.action))}
          />
        ) : null}
        {column === "to_confirm" && book ? (
          <Button
            label={t("card.whatsappAgain")}
            size="sm"
            variant="outline"
            icon="whatsapp"
            testID="board-whatsapp"
            style={{ flex: 1 }}
            onPress={() =>
              void whatsappAgain(o.id).then(
                (w) => Linking.openURL(w.link),
                () => undefined,
              )
            }
          />
        ) : null}
        {o.actions?.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tApp("more")}
            onPress={onMore}
            testID="board-more"
            // 34 px high like the card's small buttons; the touch reaches 44 px
            hitSlop={{ top: 5, bottom: 5 }}
            style={({ pressed }) => ({
              width: 44,
              height: 34,
              marginStart: "auto",
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: theme.colors.lineHi,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <Icon name="more" size={16} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
