import { View } from "react-native";
import Svg, { Line } from "react-native-svg";

import { Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { STATIONS, type Stage } from "../web/data";

/**
 * The line with three stations (drawing `ob-line`): Vérifier, Préparer, Ouvrir. The part already
 * travelled is solid; the current station carries the red marker with its icon.
 */
export function Stations({ stage, native }: { stage: Stage; native: boolean }) {
  const t = useTheme();
  const tr = useTranslations("setup.stations");
  return (
    <View accessibilityRole="list" accessibilityLabel={tr("label")} style={{ paddingTop: 4 }}>
      {/* the track, between the first and the last node */}
      <View
        pointerEvents="none"
        style={{ position: "absolute", top: 21, start: "16.66%", end: "16.66%", height: 4 }}
      >
        <Svg width="100%" height={4}>
          <Line
            x1="0"
            y1="2"
            x2="100%"
            y2="2"
            stroke={t.colors.lineHi}
            strokeWidth={4}
            strokeDasharray="8 6"
          />
        </Svg>
        <View
          style={{
            position: "absolute",
            start: 0,
            top: 0,
            bottom: 0,
            width: `${(stage - 1) * 50}%`,
            borderRadius: 2,
            backgroundColor: t.colors.text,
          }}
        />
      </View>
      <View style={{ flexDirection: "row" }}>
        {STATIONS.map((station, index) => {
          const n = index + 1;
          const passed = stage > n;
          const here = stage === n;
          return (
            <View
              key={station.key}
              accessibilityRole="text"
              aria-selected={here}
              style={{ flex: 1, alignItems: "center", gap: 8 }}
            >
              <View style={{ height: 42, alignItems: "center", justifyContent: "center" }}>
                {here ? (
                  <View
                    style={{
                      width: 48,
                      height: 36,
                      borderRadius: 13,
                      backgroundColor: t.colors.red,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name={station.icon} size={18} tone="onRed" strokeWidth={2.1} />
                  </View>
                ) : (
                  <View
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 15,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: passed ? t.colors.text : t.colors.bg,
                      borderWidth: passed ? 0 : 1,
                      borderColor: t.colors.lineHi,
                    }}
                  >
                    <Text face="mono" weight={700} size={12} tone={passed ? "bg" : "faint"}>
                      {passed ? "✓" : String(n)}
                    </Text>
                  </View>
                )}
              </View>
              <View style={{ alignItems: "center", paddingHorizontal: 4 }}>
                <Text
                  face="display"
                  weight={700}
                  size={15}
                  tone={passed || here ? "text" : "muted"}
                >
                  {tr(`${station.key}.k`)}
                </Text>
                <Text size={11.5} tone="muted" align="center" lineHeight={15}>
                  {station.key === "verify"
                    ? tr(native ? "verify.here" : "verify.page")
                    : tr(`${station.key}.v`)}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
