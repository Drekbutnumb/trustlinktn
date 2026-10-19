import { router, type Href } from "expo-router";
import { View } from "react-native";

import { Button, Chip, Input, Text } from "@/components/ui";
import type { useTheme } from "@/theme";

import { TRACKING_MAX } from "../../data";
import { refusedAtDoor, setExpected, storeAction, wentWell } from "../../orders/api";
import { storeTodo, type StoreStep } from "../../orders/flow";
import { claimFromOrder, timeLeft } from "../../orders/rules";
import { LeftLine, Pair, TodoText, TodoTitle } from "./bits";
import type { OrderDeps, TodoParts, TodoWords } from "./types";

type StoreWords = TodoWords & {
  awaitBuyer: string;
  theme: ReturnType<typeof useTheme>;
  tracking: string;
  onTracking: (value: string) => void;
  dayLong: (iso: string) => string;
};

export function storeTodoParts(deps: OrderDeps, w: StoreWords): TodoParts {
  const { o, act, openSheet } = deps;
  const { t, theme } = w;
  const off = deps.busy || deps.offline;
  const todo = storeTodo(o);
  const steps = storeStepParts(deps, todo.step, w);
  const proposal = todo.proposal;
  if (!proposal) return steps;
  return {
    body: (
      <>
        <View
          testID="day-proposal"
          style={{
            gap: 6,
            padding: 12,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: theme.colors.warnText,
            backgroundColor: theme.colors.warnBg,
          }}
        >
          <Text weight={700} size={13.5}>
            {t("another.proposed", { day: w.dayLong(proposal.day) })}
          </Text>
          {proposal.note ? (
            <Text size={13} tone="muted">
              « {proposal.note} »
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Button
              testID="day-take"
              size="sm"
              label={t("another.take")}
              disabled={off}
              onPress={() => void act(() => setExpected(o.id, proposal.day))}
            />
            <Button
              size="sm"
              variant="secondary"
              icon="calendar"
              label={t("another.setOther")}
              disabled={off}
              onPress={() => openSheet("otherDay")}
            />
          </View>
        </View>
        {steps.body}
      </>
    ),
    actions: steps.actions,
  };
}

function storeStepParts(deps: OrderDeps, step: StoreStep, w: StoreWords): TodoParts {
  const { o, view, act, toClaim, openSheet } = deps;
  const { t, theme } = w;
  const off = deps.busy || deps.offline;
  if (step.kind === "shipped")
    return {
      body: (
        <>
          <TodoTitle>{t("todo.shippedTitle")}</TodoTitle>
          <TodoText>{t("todo.shippedText")}</TodoText>
          <Button
            testID="store-refused"
            variant="secondary"
            label={t("todo.refused")}
            disabled={off}
            onPress={() => void act(() => refusedAtDoor(o.id))}
            style={{ marginTop: 4 }}
          />
        </>
      ),
      actions: (
        <Pair
          first={
            <Button
              testID="store-delivered"
              block
              size="lg"
              label={t("todo.delivered")}
              disabled={off}
              onPress={() => void act(() => storeAction(o.id, "delivered"))}
            />
          }
          second={
            <Button
              testID="store-returned"
              variant="secondary"
              block
              size="lg"
              label={t("todo.cameBack")}
              disabled={off}
              onPress={() => openSheet("back")}
            />
          }
        />
      ),
    };
  if (step.kind === "confirm") {
    const left = timeLeft(o.confirm_by, w.now);
    return {
      body: (
        <>
          <TodoTitle>{t("todo.confirmTitle")}</TodoTitle>
          {left ? (
            <LeftLine testID="confirm-left">
              {left.past
                ? t("todo.left.youPast")
                : t("todo.left.youHave", { left: w.leftWords(left) })}
            </LeftLine>
          ) : (
            <TodoText>{t("todo.confirmText")}</TodoText>
          )}
        </>
      ),
      actions: (
        <Pair
          first={
            <Button
              testID="store-confirm"
              block
              size="lg"
              label={t("todo.confirm")}
              disabled={off}
              onPress={() => void act(() => storeAction(o.id, "confirm"))}
            />
          }
          second={
            <Button
              variant="secondary"
              block
              size="lg"
              label={t("todo.decline")}
              disabled={off}
              onPress={() => openSheet("decline")}
            />
          }
        />
      ),
    };
  }
  if (step.kind === "confirmed") {
    const { moves, mode: kind } = step;
    const handOver = moves.handOver ? (
      <Button
        testID="store-handed-over"
        variant={moves.ship ? "secondary" : "primary"}
        block={!moves.ship}
        size={moves.ship ? "sm" : "lg"}
        label={moves.handOver === "to_buyer" ? t("todo.handedToBuyer") : t("todo.handedOver")}
        disabled={off}
        onPress={() => void act(() => storeAction(o.id, "delivered"))}
      />
    ) : null;
    const notPickedUp = moves.notPickedUp ? (
      <Button
        testID="store-not-picked-up"
        variant="secondary"
        block={!moves.ship}
        size={moves.ship ? "sm" : "lg"}
        label={t("todo.notPickedUp")}
        disabled={off}
        onPress={() => void act(() => storeAction(o.id, "not-picked-up"))}
      />
    ) : null;
    return {
      body: (
        <>
          <TodoTitle>{kind ? t(`todo.mode.${kind}.title`) : t("todo.shipTitle")}</TodoTitle>
          <TodoText>{kind ? t(`todo.mode.${kind}.text`) : t("todo.shipText")}</TodoText>
          {moves.ship ? (
            <>
              <Input
                testID="tracking-input"
                value={w.tracking}
                onChangeText={w.onTracking}
                placeholder={t("todo.trackingPh")}
                accessibilityLabel={t("todo.trackingPh")}
                maxLength={TRACKING_MAX}
                autoCapitalize="characters"
                autoCorrect={false}
                mono
              />
              {handOver ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 }}>
                  {handOver}
                </View>
              ) : null}
            </>
          ) : null}
          {moves.pickupWaits ? (
            <Text size={12.5} tone="muted" testID="pickup-waits">
              {t("todo.mode.pickup.wait")}
            </Text>
          ) : null}
          {moves.cancel ? (
            <View
              style={{
                marginTop: 4,
                paddingTop: 8,
                borderTopWidth: 1,
                borderTopColor: theme.colors.line2,
              }}
            >
              <Button
                testID="store-cancel"
                variant="subtle"
                size="sm"
                label={t("todo.storeCancel")}
                disabled={off}
                onPress={() => openSheet("cancel")}
                style={{ alignSelf: "flex-start" }}
              />
            </View>
          ) : null}
        </>
      ),
      actions: moves.ship ? (
        <Button
          testID="store-ship"
          block
          size="lg"
          icon="truck"
          label={t("todo.ship")}
          disabled={off}
          onPress={() =>
            void act(() => storeAction(o.id, "ship", { tracking_number: w.tracking || null }))
          }
        />
      ) : handOver && notPickedUp ? (
        <Pair first={handOver} second={notPickedUp} />
      ) : (
        (handOver ?? notPickedUp ?? undefined)
      ),
    };
  }
  if (step.kind === "howItWent")
    return {
      body: <TodoTitle>{t("todo.wentTitle")}</TodoTitle>,
      actions: (
        <Pair
          first={
            <Button
              testID="went-well-yes"
              block
              size="lg"
              label={t("todo.yes")}
              disabled={off}
              onPress={() => void act(() => wentWell(o.id, true))}
            />
          }
          second={
            <Button
              testID="went-well-no"
              variant="secondary"
              block
              size="lg"
              label={t("todo.aProblem")}
              disabled={off}
              onPress={() => toClaim(() => wentWell(o.id, false), "buyer")}
            />
          }
        />
      ),
    };
  if (step.kind === "report")
    return {
      body: (
        <>
          <Text size={14}>{t(`todo.waitStore.${view.sentence}`)}</Text>
          <Text size={12.5} tone="muted">
            {t("todo.reportNote")}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 }}>
            <Button
              testID="report-buyer"
              variant="outline"
              size="sm"
              icon="flag"
              label={t("todo.reportBuyer")}
              onPress={() => router.push(claimFromOrder(o.id, "buyer") as Href)}
            />
            {step.company ? (
              <Button
                testID="report-company"
                variant="outline"
                size="sm"
                icon="truck"
                label={t("todo.reportCompany")}
                onPress={() => router.push(claimFromOrder(o.id, "company") as Href)}
              />
            ) : null}
          </View>
        </>
      ),
    };
  return {
    body: (
      <>
        <Text size={14}>{t(`todo.waitStore.${view.sentence}`)}</Text>
        {step.awaitBuyer ? <Chip icon="timer" label={w.awaitBuyer} /> : null}
      </>
    ),
  };
}
