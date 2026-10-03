import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";

import { shutterPercent, type Stage } from "../data";
import styles from "../setup.module.css";

export interface ShopFrontProps {
  name: string;
  stage: Stage;
  /** Steps of the set-up done (0-4). */
  done: number;
}

/**
 * The closed shop front (drawing `ob-front`): the sign, the awning in the store's tint, the
 * window with three goods and the shutter. Locked: shutter down and a padlock; then the shutter
 * rises 22 % per step done, the sign lights up when all four are done, and it is up once open.
 */
export function ShopFront({ name, stage, done }: ShopFrontProps) {
  const t = useTranslations("setup.front");
  const isOpen = stage === 3;
  const lit = isOpen || (stage === 2 && done >= 4);
  const note =
    stage === 1
      ? t("noteLocked")
      : isOpen
        ? t("noteOpen")
        : done >= 4
          ? t("noteReady")
          : t("noteSteps");
  const pct = stage === 1 ? t("pctLocked") : isOpen ? t("pctOpen") : t("pct", { done });
  return (
    <div
      className={styles.front}
      data-testid="shop-front"
      data-shutter={shutterPercent(stage, done)}
    >
      <div className={styles.sign} data-lit={lit}>
        <Icon name="storefront" size={18} />
        {name}
      </div>
      <div className={styles.awning} aria-hidden="true" />
      <div className={styles.window} data-lit={lit} aria-hidden="true">
        <div className={styles.windowItems}>
          <Icon name="dress" size={30} strokeWidth={1.3} />
          <Icon name="tag" size={30} strokeWidth={1.3} />
          <Icon name="orders" size={30} strokeWidth={1.3} />
        </div>
        <span className={styles.openTag} data-open={isOpen}>
          {isOpen ? t("open") : t("closed")}
        </span>
        <div className={styles.shutter} style={{ height: `${shutterPercent(stage, done)}%` }} />
        {stage === 1 ? (
          <span className={styles.padlock}>
            <Icon name="padlock" size={22} strokeWidth={2.2} />
          </span>
        ) : null}
      </div>
      <div className={styles.frontFoot}>
        <span className={styles.frontNote}>{note}</span>
        <span className={styles.frontPct}>{pct}</span>
      </div>
    </div>
  );
}
