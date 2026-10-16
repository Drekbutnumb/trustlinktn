import { View } from "react-native";

import { Label, Sheet } from "@/components/ui";
import { groupGovernorates } from "@/lib/governorates";
import { useLocale, useTranslations } from "@/lib/i18n";

import { nameIn, useRefs } from "../refs";
import { RadioRow } from "./parts";

/** "Gouvernorat": the 24 governorates in their seven regions (the website's grouped `<select>`). */
export function GovSheet({
  open,
  onClose,
  value,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  value: string | null;
  onPick: (code: string) => void;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const refs = useRefs();
  return (
    <Sheet open={open} onClose={onClose} title={t("governorate")} testID="gov-sheet">
      {groupGovernorates(refs?.govs ?? []).map((g) => (
        <View key={g.key} style={{ gap: 2 }}>
          <Label>{t(`regions.${g.key}`)}</Label>
          {g.rows.map((r) => (
            <RadioRow
              key={r.code}
              testID={`gov-${r.code}`}
              label={nameIn(r.name, locale, r.code)}
              selected={value === r.code}
              onPress={() => {
                onPick(r.code);
                onClose();
              }}
            />
          ))}
        </View>
      ))}
    </Sheet>
  );
}
