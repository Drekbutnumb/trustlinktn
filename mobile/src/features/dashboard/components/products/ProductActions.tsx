import { router, type Href } from "expo-router";
import { useState } from "react";
import { Share, View } from "react-native";

import { Button, Sheet, SwitchRow, Text } from "@/components/ui";
import { webOrigin } from "@/lib/config";
import { useTranslations } from "@/lib/i18n";
import { productHref } from "@/lib/routes";

import type { ProductRow } from "../../catalogue/api";
import { shareInCommunityHref, SWITCHABLE } from "../../logic";

export interface RowActionsHandlers {
  onOpen: (id: string) => void;
  onDuplicate: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onFlip: (row: ProductRow) => Promise<void>;
}

/**
 * One product's actions on the phone (the website's card links and RowActions, in a sheet opened
 * by the card's "⋯"): Modifier, Partager and Partager dans une communauté for a product online,
 * Dupliquer (a draft copy, the window opens on it), the switch "en vente" (pause / resume), and
 * Supprimer, asked first (soft: the orders in progress keep it).
 */
export function ProductActions({
  row,
  onClose,
  handlers,
}: {
  row: ProductRow | null;
  onClose: () => void;
  handlers: RowActionsHandlers;
}) {
  const t = useTranslations("catalogue");
  const tl = useTranslations("catalogue.list");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = row ? row.name || t("untitled") : "";
  const close = () => {
    setAsking(false);
    onClose();
  };
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
      close();
    }
  };
  const url = row ? `${webOrigin()}${productHref(row.id)}` : "";
  return (
    <Sheet open={row !== null} onClose={close} title={name} testID="product-actions">
      {row && asking ? (
        <View style={{ gap: 12 }} testID="remove-ask">
          <Text size={14.5}>{tl("removeAsk")}</Text>
          <Button
            label={tl("removeYes")}
            block
            loading={busy}
            disabled={busy}
            testID="remove-yes"
            onPress={() => void run(() => handlers.onRemove(row.id))}
          />
          <Button
            label={tl("cancel")}
            variant="ghost"
            block
            disabled={busy}
            onPress={() => setAsking(false)}
          />
        </View>
      ) : row ? (
        <View style={{ gap: 8 }}>
          <Button
            label={t("edit")}
            icon="pencil"
            variant="secondary"
            block
            onPress={() => {
              close();
              handlers.onOpen(row.id);
            }}
          />
          {row.status === "published" ? (
            <>
              <Button
                label={t("share")}
                icon="share"
                variant="secondary"
                block
                onPress={() => {
                  close();
                  void Share.share({ message: `${row.name}\n${url}`, url }).catch(() => undefined);
                }}
              />
              <Button
                label={t("shareCommunity")}
                icon="users"
                variant="secondary"
                block
                testID="share-community"
                onPress={() => {
                  close();
                  router.push(shareInCommunityHref(row.id) as Href);
                }}
              />
            </>
          ) : null}
          <Button
            label={tl("duplicate")}
            icon="copy"
            variant="secondary"
            block
            loading={busy}
            disabled={busy}
            testID="product-duplicate"
            onPress={() => void run(() => handlers.onDuplicate(row.id))}
          />
          {SWITCHABLE.includes(row.status) ? (
            <View testID="product-switch">
              <SwitchRow
                label={tl("onSale", { name })}
                value={row.status === "published"}
                disabled={busy}
                onChange={() => void run(() => handlers.onFlip(row))}
              />
            </View>
          ) : null}
          <Button
            label={tl("remove")}
            variant="ghost"
            block
            disabled={busy}
            testID="product-remove"
            onPress={() => setAsking(true)}
          />
        </View>
      ) : null}
    </Sheet>
  );
}
