import { useState } from "react";
import { View } from "react-native";

import { Button, Text, useToast } from "@/components/ui";
import { DEMO_TOOLS } from "@/lib/config";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { DEMO_CLAIM } from "../demo";
import type { ClaimForm } from "../hooks/useClaimForm";

export function DemoFill({ form }: { form: ClaimForm }) {
  const t = useTranslations("app.claim");
  const theme = useTheme();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!DEMO_TOOLS) return null;

  async function fill() {
    setBusy(true);
    try {
      const ok = await form.demoFill(DEMO_CLAIM);
      toast.show(ok ? t("demoDone") : t("demoFailed"), ok ? "success" : "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View
      testID="claim-demo-fill"
      style={{
        borderRadius: theme.radii.strip,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.lineHi,
        backgroundColor: theme.colors.console,
        padding: 12,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View
          style={{
            height: 22,
            paddingHorizontal: 8,
            borderRadius: theme.radii.xs,
            backgroundColor: theme.colors.warnBg,
            justifyContent: "center",
          }}
        >
          <Text face="mono" size={11} weight={700} tone="warnText">
            {t("demoTag")}
          </Text>
        </View>
        <Text size={12} tone="muted" style={{ flex: 1 }} numberOfLines={1}>
          {t("demoHint")}
        </Text>
      </View>
      <Button
        variant="ghost"
        icon="sparkles"
        label={t("demoFill")}
        loading={busy}
        onPress={() => void fill()}
        testID="claim-demo-fill-button"
      />
    </View>
  );
}
