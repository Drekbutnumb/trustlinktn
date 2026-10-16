import { useEffect, useState } from "react";
import { View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { SCAN_STEPS, SCAN_STEP_MS } from "../data";

/** The scan, in place (drawing "2 · what follows"): what is gathered, step by step. */
export function ScanSteps({ kind }: { kind: "store" | "phone" }) {
  const t = useTranslations("verify.scan");
  const theme = useTheme();
  const steps = SCAN_STEPS[kind];
  const [at, setAt] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setAt((n) => Math.min(n + 1, steps.length - 1)), SCAN_STEP_MS);
    return () => clearInterval(timer);
  }, [steps.length]);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLiveRegion="polite"
      testID="verify-scan"
      style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
    >
      {steps.map((step, i) => {
        const on = i <= at;
        return (
          <View
            key={step}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: 32,
              paddingHorizontal: 10,
              borderWidth: 1,
              borderColor: on ? theme.colors.lineHi : theme.colors.line,
              borderRadius: theme.radii.sm,
            }}
          >
            <Icon
              name={i < at ? "check" : "clock"}
              size={13}
              strokeWidth={2.4}
              tone={on ? "text" : "faint"}
            />
            <Text size={12.5} weight={600} tone={on ? "text" : "faint"}>
              {t(step)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
