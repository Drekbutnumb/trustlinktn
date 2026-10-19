import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { cn } from "@/lib/utils";

import type { StoreSetup } from "../api";
import { CANS, heroStateOf, HOW, isPageReview, isTakenPage, LOCKS, MODERATOR_HREF } from "../data";
import styles from "../setup.module.css";
import { RefusalAppeal } from "./RefusalAppeal";
import { ShopFront } from "./ShopFront";

export interface LockedViewProps {
  store: StoreSetup;
  name: string;
  /** Opens the verification window ("Vérifier ma boutique", a locked tile, "Réessayer…"). */
  onVerify: () => void;
}

/**
 * Before verification (drawing start-desktop, stage 1): the hero with what to do next (three
 * versions: waiting for the owner, a moderator looking at a screenshot, a refusal), the closed shop
 * front, the locked tiles (each opens the window) and what the account can already do as a buyer.
 */
export function LockedView({ store, name, onVerify }: LockedViewProps) {
  const t = useTranslations("setup");
  const native = store.kind === "here";
  const state = heroStateOf(store.verification);
  // refused: the page is someone else's (a check said so), or a moderator said no (with a reason)
  const taken = isTakenPage(store.verification);
  const reason = taken ? undefined : store.verification.refused_reason?.trim();
  // a code that ran out is not shown: the window gives a new one
  const code = store.verification.state === "pending" ? store.verification.code : null;

  const onPage = isPageReview(store.verification);
  const how =
    state === "locked" ? HOW[native ? "here" : "page"] : HOW[onPage ? "reviewPage" : state];
  const title =
    state === "locked"
      ? t(native ? "hero.locked.titleHere" : "hero.locked.titlePage", { name })
      : state === "review"
        ? t(onPage ? "hero.review.titlePage" : "hero.review.title")
        : taken
          ? t("hero.refused.title")
          : t("hero.refused.titleModerator");
  const locked = new Set(store.locked_actions);

  return (
    <>
      <section
        className={styles.hero}
        role="status"
        data-tone={state}
        data-testid="setup-hero"
        data-guide="setup-verify"
      >
        <div className={cn(styles.above, "min-w-0")}>
          <div className={styles.k} style={{ color: "var(--tc)" }}>
            {t(`hero.${state}.kicker`)}
          </div>
          <h2 className={styles.heroTitle}>{title}</h2>
          <p className={styles.heroText}>
            {state === "refused" && reason ? (
              <>
                {t("hero.refused.reason", { reason })} {t("hero.refused.text")}
              </>
            ) : onPage ? (
              t("hero.review.textPage")
            ) : (
              t(`hero.${state}.text`)
            )}
          </p>
          <ol className={styles.how}>
            {how.map((step) => (
              <li key={step.key} className={styles.howItem}>
                <span className={styles.howN}>{step.mark}</span>
                <span className="text-[14px] font-bold">{t(`hero.how.${step.key}.k`)}</span>
                <span className="text-[12.5px] leading-[1.4] text-muted">
                  {step.key === "copy" && code
                    ? t("hero.how.copy.vCode", { code })
                    : t(`hero.how.${step.key}.v`)}
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {state === "locked" ? (
              <button
                type="button"
                onClick={onVerify}
                className={cn(styles.go, "h-12 rounded-[13px] px-[22px] text-[15.5px]")}
              >
                {t("hero.locked.go")}
              </button>
            ) : null}
            {state === "refused" ? (
              <Link
                href={MODERATOR_HREF}
                className={cn(styles.go, "h-12 rounded-[13px] px-[22px] text-[15.5px]")}
              >
                {t("hero.refused.go")}
              </Link>
            ) : null}
            {state === "refused" && store.verification.state === "refused" ? (
              <RefusalAppeal challengeId={store.verification.challenge_id} place="hero" />
            ) : null}
            {state !== "locked" ? (
              <button
                type="button"
                onClick={onVerify}
                className={cn(styles.ghost, "h-12 rounded-[13px] px-4 text-[14px]")}
              >
                {t(`hero.${state}.alt`)}
              </button>
            ) : null}
            {state === "locked" ? (
              <span className="text-[12.5px] text-faint">{t("hero.locked.foot")}</span>
            ) : null}
          </div>
        </div>
        <div className={styles.above}>
          <ShopFront name={name} stage={1} done={0} />
        </div>
      </section>

      <div className={styles.two}>
        <section aria-labelledby="setup-locks">
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className={styles.dot} />
            <h2 id="setup-locks" className={cn(styles.k, "m-0")}>
              {t("locks.title")}
            </h2>
            <span className={styles.rule} />
          </div>
          <div className={styles.locks}>
            {LOCKS.filter((lock) => locked.has(lock.action)).map((lock) => (
              <button
                key={lock.action}
                type="button"
                className={styles.lock}
                onClick={onVerify}
                title={t("locks.after")}
              >
                <span className="flex items-center gap-2">
                  <Icon name={lock.icon} size={18} strokeWidth={2.1} />
                  <span className="flex-1" />
                  <span className={styles.lockPad}>
                    <Icon name="padlock" size={14} strokeWidth={2.4} />
                  </span>
                </span>
                <span className="text-[14.5px] font-bold">{t(`locks.${lock.action}.k`)}</span>
                <span className="text-[12px] leading-[1.4]">{t(`locks.${lock.action}.v`)}</span>
              </button>
            ))}
          </div>
        </section>
        <section className={styles.box} aria-labelledby="setup-cans">
          <h2 id="setup-cans" className={cn(styles.k, "m-0 text-green")}>
            {t("cans.title")}
          </h2>
          <p className="mt-1.5 mb-1.5 text-[13px] leading-[1.5] text-muted">{t("cans.text")}</p>
          {CANS.map((can) => (
            <Link key={can.key} href={can.href} className={styles.can}>
              <span className={styles.canIcon}>
                <Icon name={can.icon} size={16} strokeWidth={2.1} />
              </span>
              <span className="text-[14px] font-bold">{t(`cans.${can.key}`)}</span>
              <span className="text-muted rtl:rotate-180" aria-hidden="true">
                ›
              </span>
            </Link>
          ))}
        </section>
      </div>
    </>
  );
}
