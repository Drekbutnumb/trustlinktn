import { router, type Href } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { Button, Divider, Input, Label, Pill, Sheet, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";

import { refreshDashboardCounts } from "../../frame/head";
import { useErrorText } from "../../hooks";
import { carrierTakes, movesOf, storeOrderHref, type StoreMove } from "../../logic";
import {
  refusedAtDoor,
  storeAction,
  storeCancel,
  wentWell,
  type BoardItem,
} from "../../orders/api";
import { DECLINE_REASONS, RETURN_REASONS, STORE_CANCEL_REASONS } from "../../orders/data";
import { PillRow } from "../parts";

/**
 * "⋯" on a card: every move the store may make on this order now, from the order's own rules (the
 * server's `actions`), with the words and reasons of the order page (`orders.todo`): confirm or
 * decline (why), ship with the tracking number (only what a carrier takes: a pickup or the store's
 * own delivery is handed over, as on the website's order page) or hand it over, cancel (why),
 * delivered, came back (why), refused at the door, not picked up, how it went.
 */
export function MovesSheet({
  order,
  onClose,
  onDone,
}: {
  order: BoardItem | null;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <Sheet open={order !== null} onClose={onClose} title={order?.reference} testID="moves-sheet">
      {order ? <Moves key={order.id} o={order} onDone={onDone} onClose={onClose} /> : null}
    </Sheet>
  );
}

function Moves({ o, onDone, onClose }: { o: BoardItem; onDone: () => void; onClose: () => void }) {
  const t = useTranslations("orders");
  const tApp = useTranslations("app.dashboard");
  const tToday = useTranslations("dashboard.today");
  const lang = useLocale();
  const errorText = useErrorText();
  const moves = movesOf(o);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracking, setTracking] = useState("");
  const [decline, setDecline] = useState<(typeof DECLINE_REASONS)[number]>("out_of_stock");
  const [cancel, setCancel] = useState<(typeof STORE_CANCEL_REASONS)[number]>("out_of_stock");
  const [back, setBack] = useState<(typeof RETURN_REASONS)[number]>("unreachable");
  const has = (m: StoreMove) => moves.includes(m);
  const ship = has("ship") && carrierTakes(o);

  const act = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await run();
      void refreshDashboardCounts();
      onDone();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <Text size={14} tone="muted">
        {o.lines_summary?.first_name ?? o.reference} · {formatDinars(o.total, lang)} {t("board.dt")}
      </Text>

      {has("confirm") || has("decline") ? (
        <View style={{ gap: 10 }}>
          <Text weight={700}>{t("todo.confirmTitle")}</Text>
          <Text size={13} tone="muted">
            {t("todo.confirmText")}
          </Text>
          {has("confirm") ? (
            <Button
              label={t("todo.confirm")}
              block
              disabled={busy}
              testID="move-confirm"
              onPress={() => void act(() => storeAction(o.id, "confirm"))}
            />
          ) : null}
          {has("decline") ? (
            <>
              <Label>{t("todo.declineWhy")}</Label>
              <PillRow>
                {DECLINE_REASONS.map((r) => (
                  <Pill
                    size="sm"
                    key={r}
                    label={t(`decline.${r}`)}
                    on={decline === r}
                    onPress={() => setDecline(r)}
                  />
                ))}
              </PillRow>
              <Button
                label={t("todo.decline")}
                variant="secondary"
                block
                disabled={busy}
                testID="move-decline"
                onPress={() => void act(() => storeAction(o.id, "decline", { reason: decline }))}
              />
            </>
          ) : null}
        </View>
      ) : null}

      {ship || (o.status === "confirmed" && has("delivered")) ? (
        <View style={{ gap: 10 }}>
          <Text weight={700}>{t("todo.shipTitle")}</Text>
          <Text size={13} tone="muted">
            {t("todo.shipText")}
          </Text>
          {ship ? (
            <>
              <Input
                value={tracking}
                onChangeText={setTracking}
                placeholder={t("todo.trackingPh")}
                accessibilityLabel={t("todo.trackingPh")}
                autoCapitalize="characters"
                autoCorrect={false}
                mono
                testID="move-tracking"
              />
              <Button
                label={t("todo.ship")}
                block
                disabled={busy}
                testID="move-ship"
                onPress={() =>
                  void act(() =>
                    storeAction(o.id, "ship", { tracking_number: tracking.trim() || null }),
                  )
                }
              />
            </>
          ) : null}
          {o.status === "confirmed" && has("delivered") ? (
            <Button
              label={t("todo.handedOver")}
              variant="secondary"
              block
              disabled={busy}
              onPress={() => void act(() => storeAction(o.id, "delivered"))}
            />
          ) : null}
        </View>
      ) : null}

      {o.status !== "confirmed" && (has("delivered") || has("returned") || has("refused")) ? (
        <View style={{ gap: 10 }}>
          {o.status === "shipped" ? (
            <>
              <Text weight={700}>{t("todo.shippedTitle")}</Text>
              <Text size={13} tone="muted">
                {t("todo.shippedText")}
              </Text>
            </>
          ) : null}
          {has("delivered") ? (
            <Button
              label={t("todo.delivered")}
              block
              disabled={busy}
              testID="move-delivered"
              onPress={() => void act(() => storeAction(o.id, "delivered"))}
            />
          ) : null}
          {has("returned") ? (
            <>
              <Label>{t("todo.backWhy")}</Label>
              <PillRow>
                {RETURN_REASONS.map((r) => (
                  <Pill
                    size="sm"
                    key={r}
                    label={t(`back.${r}`)}
                    on={back === r}
                    onPress={() => setBack(r)}
                  />
                ))}
              </PillRow>
              <Button
                label={t("todo.cameBack")}
                variant="secondary"
                block
                disabled={busy}
                testID="move-returned"
                onPress={() =>
                  void act(() => storeAction(o.id, "returned", { note: `reason: ${back}` }))
                }
              />
            </>
          ) : null}
          {has("refused") ? (
            <Button
              label={t("todo.refused")}
              variant="secondary"
              block
              disabled={busy}
              testID="move-refused"
              onPress={() => void act(() => refusedAtDoor(o.id))}
            />
          ) : null}
        </View>
      ) : null}

      {has("not_picked_up") ? (
        <Button
          label={tApp("notPickedUp")}
          variant="secondary"
          block
          disabled={busy}
          onPress={() => void act(() => storeAction(o.id, "not-picked-up"))}
        />
      ) : null}

      {has("went_well") ? (
        <View style={{ gap: 10 }}>
          <Text weight={700}>{t("todo.wentTitle")}</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              label={t("todo.yes")}
              disabled={busy}
              style={{ flex: 1 }}
              onPress={() => void act(() => wentWell(o.id, true))}
            />
            <Button
              label={t("todo.aProblem")}
              variant="secondary"
              disabled={busy}
              style={{ flex: 1 }}
              onPress={() => void act(() => wentWell(o.id, false))}
            />
          </View>
        </View>
      ) : null}

      {has("cancel") ? (
        <View style={{ gap: 10 }}>
          <Divider />
          <Label>{t("todo.cancelWhy")}</Label>
          <PillRow>
            {STORE_CANCEL_REASONS.map((r) => (
              <Pill
                size="sm"
                key={r}
                label={t(`storeCancel.${r}`)}
                on={cancel === r}
                onPress={() => setCancel(r)}
              />
            ))}
          </PillRow>
          <Button
            label={t("todo.storeCancel")}
            variant="subtle"
            block
            disabled={busy}
            testID="move-cancel"
            onPress={() => void act(() => storeCancel(o.id, cancel))}
          />
        </View>
      ) : null}

      {error ? (
        <Text size={13} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <Button
        label={tToday("kinds.order_to_confirm.go")}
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
