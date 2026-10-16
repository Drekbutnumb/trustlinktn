/**
 * "Mes preuves" on one order (the website's `OrderProofs`, the order page's block): what is kept
 * for it, "Garder une preuve" (files kept with the order), "Filmer le déballage" (the buyer) or
 * "Filmer l'emballage" (the store, while the order is packed), the link to the locker. Private to
 * the account: the other side never sees it.
 */
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import { Card, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";

import { orderProofs, type Purchase, type Side } from "../api";
import { ORDER_THUMBS } from "../data";
import { canFilmOrder } from "../logic";
import { useProofsReference } from "../web/hooks/useProofsReference";
import { KeepSheet } from "./KeepSheet";
import { FileThumb, FilmButton, LinkText, SideTitle } from "./parts";
import { RecorderSheet } from "./Recorder";

export function OrderProofs({
  orderId,
  side,
  status,
}: {
  orderId: string;
  side: Side;
  /** The order's status (a store films its packing in `packing_order_states` only). */
  status: string;
}) {
  const t = useTranslations("proofs.order");
  const ref = useProofsReference();
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [round, setRound] = useState(0);
  const [keeping, setKeeping] = useState(false);
  const [filming, setFilming] = useState(false);
  const reload = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    const c = new AbortController();
    orderProofs(orderId, side, c.signal).then(
      (out) => setPurchase(out.purchase ?? null),
      () => undefined,
    );
    return () => c.abort();
  }, [orderId, side, round]);

  const purpose = side === "store" ? "packing" : "unboxing";
  const canFilm = canFilmOrder(side, status, ref?.packing_order_states ?? []);
  const files = purchase?.files ?? [];

  return (
    <Card style={{ gap: 8 }} testID="order-proofs">
      <SideTitle>{t("k")}</SideTitle>
      <Text size={12.5} tone="muted" lineHeight={18}>
        {files.length
          ? t("kept", { n: files.length })
          : t(side === "store" ? "leadStore" : "leadBuyer")}
      </Text>
      {files.length ? (
        <View style={{ flexDirection: "row", gap: 6 }}>
          {files.slice(0, ORDER_THUMBS).map((f) => (
            <FileThumb key={f.id} file={f} height={48} width={48} radius={8} />
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <LinkText
          onPress={() => setKeeping(true)}
          chevron={false}
          role="button"
          testID="order-keep-proof"
        >
          {t("keep")}
        </LinkText>
        {canFilm ? (
          <FilmButton
            label={t(side === "store" ? "filmPacking" : "filmUnboxing")}
            onPress={() => setFilming(true)}
            testID="order-film"
          />
        ) : null}
        <LinkText onPress={() => router.push(ROUTES.proofs as Href)} testID="order-proofs-see">
          {t("see")}
        </LinkText>
      </View>
      <KeepSheet
        open={keeping}
        onClose={() => setKeeping(false)}
        target={{ orderId, side }}
        onKept={(p) => setPurchase(p)}
      />
      <RecorderSheet
        open={filming}
        onClose={() => setFilming(false)}
        target={{ purpose, orderId }}
        onDone={reload}
      />
    </Card>
  );
}
