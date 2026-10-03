import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";

import { STATIONS, type Stage } from "../data";
import styles from "../setup.module.css";

/** Where the red marker stands on the line, per stage (the middle of each third). */
const TRAIN_AT = ["16.66%", "50%", "83.34%"] as const;

/**
 * The line with three stations (drawing `ob-line`): Vérifier, Préparer, Ouvrir. The part already
 * travelled is solid; the red marker sits on the current station with its icon.
 */
export function Stations({ stage, native }: { stage: Stage; native: boolean }) {
  const t = useTranslations("setup.stations");
  const current = STATIONS[stage - 1];
  return (
    <div className={styles.line}>
      <span className={styles.track} aria-hidden="true">
        <i className={styles.trackDone} style={{ width: `${(stage - 1) * 50}%` }} />
      </span>
      <span
        className={styles.train}
        aria-hidden="true"
        style={{ insetInlineStart: TRAIN_AT[stage - 1] }}
        data-testid="stations-train"
      >
        <Icon name={current.icon} size={18} strokeWidth={2.1} />
      </span>
      <ol className={styles.stations} aria-label={t("label")}>
        {STATIONS.map((station, index) => {
          const n = index + 1;
          const passed = stage > n;
          const here = stage === n;
          return (
            <li
              key={station.key}
              className={styles.station}
              aria-current={here ? "step" : undefined}
              data-reached={passed || here}
            >
              <span className={styles.node} data-done={passed} aria-hidden="true">
                {passed ? "✓" : String(n)}
              </span>
              <span>
                <span className={styles.stationK}>{t(`${station.key}.k`)}</span>
                <span className={styles.stationV}>
                  {station.key === "verify"
                    ? t(native ? "verify.here" : "verify.page")
                    : t(`${station.key}.v`)}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
