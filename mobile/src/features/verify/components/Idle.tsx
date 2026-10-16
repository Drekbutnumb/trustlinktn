import { View } from "react-native";

import { Card, Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { MyChecks as Checks } from "../api";
import { HOW } from "../data";
import { MyChecks } from "./MyChecks";

/** Before any check (drawing "idle"): the reader's own checks, how it works, what is never shown. */
export function Idle({
  checks,
  onOpen,
  onForget,
}: {
  checks: Checks | null;
  onOpen: (link: string) => void;
  onForget: (id: string) => void;
}) {
  const t = useTranslations("verify.idle");
  const theme = useTheme();
  return (
    <>
      <MyChecks checks={checks} onOpen={onOpen} onForget={onForget} />
      {HOW.map((h, i) => (
        <Card key={h.key}>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View
              style={{
                width: 36,
                height: 36,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 1,
                borderColor: theme.colors.line,
                borderRadius: theme.radii.md,
              }}
            >
              <Icon name={h.icon} size={16} tone="redText" strokeWidth={2.2} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text caps tone="faint" weight={600}>
                {`${String(i + 1).padStart(2, "0")} · ${t(`how.${h.key}.k`)}`}
              </Text>
              <Text weight={700} size={15}>
                {t(`how.${h.key}.title`)}
              </Text>
              <Text size={13.5} tone="textSoft" lineHeight={20}>
                {t(`how.${h.key}.text`)}
              </Text>
            </View>
          </View>
        </Card>
      ))}
      <Text size={13} tone="muted" lineHeight={20}>
        {t("never")}
      </Text>
    </>
  );
}
