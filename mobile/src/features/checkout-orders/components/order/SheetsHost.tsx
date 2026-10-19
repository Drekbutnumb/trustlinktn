import { useToast } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

import { STORE_DAY_CHOICES } from "../../data";
import { setExpected, storeAction, storeCancel } from "../../orders/api";
import { DECLINE_REASONS, RETURN_REASONS, STORE_CANCEL_REASONS } from "../../orders/data";
import {
  AnotherDaySheet,
  OtherDaySheet,
  ReasonSheet,
  ReviewSheet,
  TrackingFixSheet,
} from "../OrderSheets";
import type { OrderDeps, SheetId } from "./types";

export function SheetsHost({
  deps,
  store,
  sheet,
  onClose,
  onReload,
  onReviewed,
}: {
  deps: OrderDeps;
  store: boolean;
  sheet: SheetId;
  onClose: () => void;
  onReload: () => void;
  onReviewed: () => void;
}) {
  const t = useTranslations("orders");
  const toast = useToast();
  const { o, busy, act } = deps;
  return (
    <>
      <ReasonSheet
        testID="decline-sheet"
        open={sheet === "decline"}
        onClose={onClose}
        title={t("todo.declineWhy")}
        reasons={DECLINE_REASONS}
        label={(r) => t(`decline.${r}`)}
        confirmLabel={t("todo.decline")}
        busy={busy}
        onConfirm={(reason) => void act(() => storeAction(o.id, "decline", { reason }), onClose)}
      />
      <ReasonSheet
        testID="back-sheet"
        open={sheet === "back"}
        onClose={onClose}
        title={t("todo.backWhy")}
        reasons={RETURN_REASONS}
        label={(r) => t(`back.${r}`)}
        confirmLabel={t("todo.cameBack")}
        busy={busy}
        onConfirm={(r) =>
          void act(() => storeAction(o.id, "returned", { note: `reason: ${r}` }), onClose)
        }
      />
      <ReasonSheet
        testID="store-cancel-sheet"
        open={sheet === "cancel"}
        onClose={onClose}
        title={t("todo.cancelWhy")}
        reasons={STORE_CANCEL_REASONS}
        label={(r) => t(`storeCancel.${r}`)}
        confirmLabel={t("todo.storeCancel")}
        busy={busy}
        onConfirm={(r) => void act(() => storeCancel(o.id, r), onClose)}
      />
      {!store ? (
        <>
          <AnotherDaySheet
            open={sheet === "another"}
            onClose={onClose}
            orderId={o.id}
            onSent={() => {
              onClose();
              toast.show(t("another.sent"), "success");
              onReload();
            }}
          />
          <ReviewSheet
            open={sheet === "review"}
            onClose={onClose}
            orderId={o.id}
            onDone={() => {
              onClose();
              onReviewed();
              toast.show(t("review.done"), "success");
            }}
          />
        </>
      ) : (
        <>
          <OtherDaySheet
            open={sheet === "otherDay"}
            onClose={onClose}
            count={STORE_DAY_CHOICES}
            busy={busy}
            onPick={(day) => void act(() => setExpected(o.id, day), onClose)}
          />
          <TrackingFixSheet
            open={sheet === "fixTracking"}
            onClose={onClose}
            orderId={o.id}
            onSaved={() => {
              onClose();
              onReload();
            }}
          />
        </>
      )}
    </>
  );
}
