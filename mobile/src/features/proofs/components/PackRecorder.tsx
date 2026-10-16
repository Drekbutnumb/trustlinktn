/**
 * "Filmer l'emballage" in "Ma boutique › Commandes", pack mode (the website's `PackRecorder`, beside
 * "Photo avant l'envoi"): the recorder opens in a sheet above the pack mode. The video stays
 * private with the order, ready for a dispute; once kept, the button says so.
 */
import { useState } from "react";
import type { ViewStyle } from "react-native";

import { useTranslations } from "@/lib/i18n";

import { FilmButton } from "./parts";
import { RecorderSheet } from "./Recorder";

export function PackRecorder({
  orderId,
  reference,
  style,
}: {
  orderId: string;
  reference: string;
  style?: ViewStyle;
}) {
  const t = useTranslations("proofs.pack");
  const [open, setOpen] = useState(false);
  const [kept, setKept] = useState(false);
  return (
    <>
      <FilmButton
        big
        label={kept ? t("kept") : t("film")}
        onPress={() => setOpen(true)}
        style={style}
        testID="pack-film"
      />
      <RecorderSheet
        open={open}
        onClose={() => setOpen(false)}
        title={t("title", { ref: reference })}
        target={{ purpose: "packing", orderId }}
        onDone={() => setKept(true)}
      />
    </>
  );
}
