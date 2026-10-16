import { router, type Href } from "expo-router";
import { View } from "react-native";

import { Button, Sheet, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";

import { moveButton, storeOrderHref } from "../../logic";
import type { BoardItem } from "../../orders/api";
import type { BoardColumn } from "../../orders/data";
import { boardMove, type BoardMove } from "../../orders/rules";

/**
 * A long press on a board card (the phone's form of the website's drag to the next column): the
 * card's own move (the same action as its button, `boardMove`) and the column it lands in, picking
 * it for the bulk bar, and opening the order. Never a move backwards; a card without a next move
 * only offers the other two.
 */
export function CardSheet({
  card,
  picked,
  busy,
  onClose,
  onMove,
  onPick,
}: {
  card: { o: BoardItem; column: BoardColumn } | null;
  picked: boolean;
  busy: boolean;
  onClose: () => void;
  /** Runs the card's move (then the board is read again). */
  onMove: (o: BoardItem, move: BoardMove) => void;
  onPick: (o: BoardItem, on: boolean) => void;
}) {
  return (
    <Sheet open={card !== null} onClose={onClose} title={card?.o.reference} testID="card-sheet">
      {card ? (
        <Body
          key={card.o.id}
          o={card.o}
          column={card.column}
          picked={picked}
          busy={busy}
          onClose={onClose}
          onMove={onMove}
          onPick={onPick}
        />
      ) : null}
    </Sheet>
  );
}

function Body({
  o,
  column,
  picked,
  busy,
  onClose,
  onMove,
  onPick,
}: {
  o: BoardItem;
  column: BoardColumn;
  picked: boolean;
  busy: boolean;
  onClose: () => void;
  onMove: (o: BoardItem, move: BoardMove) => void;
  onPick: (o: BoardItem, on: boolean) => void;
}) {
  const t = useTranslations("orders.board");
  const tOrders = useTranslations("orders");
  const tApp = useTranslations("app.dashboard");
  const lang = useLocale();
  const move = boardMove(column, o);
  const button = move ? moveButton(move) : null;
  return (
    <View style={{ gap: 12 }}>
      <Text size={14} tone="muted">
        {o.lines_summary?.first_name ?? o.reference} · {formatDinars(o.total, lang)} {t("dt")}
      </Text>
      {move && button ? (
        <View style={{ gap: 6 }}>
          <Button
            label={t(`card.${button.label}`)}
            block
            size="lg"
            disabled={busy}
            testID="card-sheet-move"
            onPress={() => {
              onClose();
              onMove(o, move);
            }}
          />
          <Text size={12.5} tone="muted" align="center">
            {tApp("moveTo", { col: t(`col.${move.to}.title`) })}
          </Text>
        </View>
      ) : null}
      <Button
        label={picked ? tApp("unpick") : t("card.pick", { ref: o.reference })}
        variant="outline"
        block
        icon={picked ? "close" : "check"}
        testID="card-sheet-pick"
        onPress={() => {
          onPick(o, !picked);
          onClose();
        }}
      />
      <Button
        label={tOrders("open")}
        variant="ghost"
        iconEnd="chevronRight"
        block
        haptic={false}
        onPress={() => {
          onClose();
          router.push(storeOrderHref(o.id) as Href);
        }}
      />
    </View>
  );
}
