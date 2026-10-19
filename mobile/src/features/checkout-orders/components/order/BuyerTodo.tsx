import { View } from "react-native";

import { Button, Text } from "@/components/ui";

import { asPictured, cancelMine, confirmMine, notReceived, received } from "../../orders/api";
import { buyerTodo } from "../../orders/flow";
import { timeLeft } from "../../orders/rules";
import { LeftLine, Pair, TodoText, TodoTitle } from "./bits";
import type { OrderDeps, TodoParts, TodoWords } from "./types";

export function buyerTodoParts(
  deps: OrderDeps,
  extra: TodoWords & {
    total: string;
    dueIn: string | null;
    reviewed: boolean;
    dayLong: (iso: string) => string;
  },
): TodoParts {
  const { t, leftWords } = extra;
  const { o, view, act, toClaim, openSheet } = deps;
  const off = deps.busy || deps.offline;
  const todo = buyerTodo(o, extra.reviewed);
  if (todo.kind === "confirm")
    return {
      body: (
        <View testID="confirm-mine-box" style={{ gap: 6 }}>
          <TodoTitle>{t("todo.typed.title", { store: o.store?.name ?? "" })}</TodoTitle>
          <TodoText>{t("todo.typed.text")}</TodoText>
          <Text size={13} tone="muted">
            {t("todo.typed.notMine")}
          </Text>
        </View>
      ),
      actions: (
        <Button
          testID="confirm-mine"
          block
          size="lg"
          label={t("todo.typed.button")}
          loading={deps.busy}
          disabled={off}
          onPress={() => void act(() => confirmMine(o.id))}
        />
      ),
    };
  if (todo.kind === "cancel") {
    const left = timeLeft(o.confirm_by, extra.now);
    return {
      body: (
        <>
          <TodoTitle>{t("todo.cancelTitle")}</TodoTitle>
          {left ? (
            <LeftLine testID="confirm-left">
              {left.past
                ? t("todo.left.storePast")
                : t("todo.left.storeHas", { left: leftWords(left) })}
            </LeftLine>
          ) : null}
          <TodoText>{t("todo.cancelText")}</TodoText>
        </>
      ),
      actions: (
        <Button
          testID="cancel-order"
          variant="secondary"
          block
          size="lg"
          label={t("todo.cancel")}
          loading={deps.busy}
          disabled={off}
          onPress={() => void act(() => cancelMine(o.id))}
        />
      ),
    };
  }
  if (todo.kind === "received")
    return {
      body: (
        <>
          <TodoTitle>{t("todo.receivedTitle")}</TodoTitle>
          <TodoText>{t("todo.receivedText")}</TodoText>
        </>
      ),
      actions: (
        <Pair
          first={
            <Button
              testID="received-yes"
              block
              size="lg"
              label={t("todo.yesReceived")}
              disabled={off}
              onPress={() => void act(() => received(o.id))}
            />
          }
          second={
            <Button
              testID="received-no"
              variant="secondary"
              block
              size="lg"
              label={t("todo.notReceived")}
              disabled={off}
              onPress={() => toClaim(() => notReceived(o.id), "store")}
            />
          }
        />
      ),
    };
  if (todo.kind === "asPictured")
    return {
      body: <TodoTitle>{t("todo.asPicturedTitle")}</TodoTitle>,
      actions: (
        <Pair
          first={
            <Button
              testID="as-pictured-yes"
              block
              size="lg"
              label={t("todo.yes")}
              disabled={off}
              onPress={() => void act(() => asPictured(o.id, true))}
            />
          }
          second={
            <Button
              testID="as-pictured-no"
              variant="secondary"
              block
              size="lg"
              label={t("todo.no")}
              disabled={off}
              onPress={() => toClaim(() => asPictured(o.id, false), "store")}
            />
          }
        />
      ),
    };
  if (todo.kind === "onTheWay")
    return {
      body: (
        <>
          {todo.prepare ? (
            <>
              <TodoTitle>
                {t("one.prepareTitle", {
                  total: extra.total,
                  when: extra.dueIn ?? t("one.when.atDelivery"),
                })}
              </TodoTitle>
              <TodoText>{t("one.prepareText")}</TodoText>
            </>
          ) : (
            <TodoTitle>{t(`todo.wait.${view.sentence}`)}</TodoTitle>
          )}
          {todo.anotherDay ? (
            <Text size={13.5} tone="muted" testID="another-day-pending">
              {t("another.pending", { day: extra.dayLong(todo.anotherDay) })}
            </Text>
          ) : (
            <Button
              testID="another-day"
              variant="secondary"
              icon="calendar"
              label={t("another.open")}
              disabled={deps.offline}
              onPress={() => openSheet("another")}
              style={{ marginTop: 4 }}
            />
          )}
        </>
      ),
    };
  if (todo.kind === "review")
    return {
      body: (
        <>
          <TodoTitle>{t(`todo.wait.${view.sentence}`)}</TodoTitle>
          {todo.reviewed ? (
            <Text size={13} tone="green" testID="review-done">
              {t("review.done")}
            </Text>
          ) : (
            <Button
              testID="review-open"
              variant="secondary"
              icon="star"
              label={t("review.open")}
              disabled={deps.offline}
              onPress={() => openSheet("review")}
              style={{ marginTop: 4 }}
            />
          )}
        </>
      ),
    };
  return { body: <TodoTitle>{t(`todo.wait.${view.sentence}`)}</TodoTitle> };
}
