import { useLocale, useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { StoreReference, StoreSetup } from "../api";
import { initialsOf, labelOf } from "../data";
import styles from "../setup.module.css";
import type { DeliveryDraft, DetailsDraft, StepKey } from "../types";
import { ShopFront } from "./ShopFront";
import { hoursPresetOf } from "./steps";

export interface LivePreviewProps {
  store: StoreSetup;
  reference: StoreReference;
  details: DetailsDraft;
  delivery: DeliveryDraft;
  name: string;
  done: number;
  /** The step open on the left: its part of the page lights up. */
  openStep: StepKey | null;
  opening: boolean;
  openError: string | null;
  onOpen: () => void;
}

/** A fee as written on the page: "7", "7,5" (no trailing zeros). */
function feeNumber(value: number | string | null | undefined, locale: string): string {
  const n = Number(value);
  if (value === null || value === undefined || Number.isNaN(n)) return "";
  return new Intl.NumberFormat(locale === "ar" ? "ar-TN-u-nu-latn" : locale, {
    maximumFractionDigits: 3,
  }).format(n);
}

/**
 * The right column while the store gets ready (drawing start-desktop, stage 2): the shop front
 * whose shutter rises step by step, a live copy of the store's public page built from what the
 * owner types (empty parts stay as grey lines), and "Lever le rideau", off until the four steps
 * are done.
 */
export function LivePreview({
  store,
  reference,
  details,
  delivery,
  name,
  done,
  openStep,
  opening,
  openError,
  onOpen,
}: LivePreviewProps) {
  const t = useTranslations("setup.preview");
  const tHours = useTranslations("setup.steps.identity.hoursPresets");
  const locale = useLocale();
  const native = store.kind === "here";
  const stepDone = (key: StepKey) => store.steps.some((step) => step.key === key && step.done);

  const type = reference.store_types.find((x) => x.code === details.store_type);
  const tagline = details.tagline.trim();
  const place = details.has_shop ? details.shop_address.trim() : "";
  const hours = hoursPresetOf(details.shop_hours);
  // drawing: "the address · the opening hours"
  const placeLine = hours ? `${place} · ${tHours(hours)}` : place;

  const shipsFrom = reference.governorates.find((g) => g.code === delivery.ships_from);
  const modes = delivery.modes
    .map((code) => labelOf(reference.delivery_modes.find((m) => m.code === code)?.name, locale))
    .filter(Boolean)
    .join(", ");
  const fee =
    delivery.fee_plan === "flat"
      ? t("fee", { fee: feeNumber(delivery.flat_fee, locale) })
      : delivery.fee_plan === "flat_south"
        ? t("feeRange", {
            fee: feeNumber(delivery.flat_fee, locale),
            south: feeNumber(delivery.south_fee, locale),
          })
        : delivery.fee_plan
          ? t("feeByRegion")
          : "";
  const policy = reference.return_policies.find((p) => p.code === details.return_policy);
  const remaining = Math.max(0, store.steps.length - done);
  const ready = store.ready_to_open;
  const limits = reference.limits as Record<string, number | undefined>;

  return (
    <aside className={styles.aside} aria-label={t("label")}>
      <ShopFront name={name} stage={2} done={done} />

      <div className={styles.live} data-testid="live-preview">
        <div className="flex items-center gap-2 px-3.5 py-2.5">
          <span
            className={cn(styles.k, "flex-1 whitespace-nowrap")}
            style={{ color: "var(--stx)" }}
          >
            {t("title")}
          </span>
          <span className="text-[11.5px] text-faint">{ready ? t("ready") : t("hidden")}</span>
        </div>
        <div className={styles.cover} />

        {/* 1 · l'enseigne */}
        <div className={styles.part} data-lit={openStep === "identity"}>
          <div className="-mt-[30px] flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className={cn(styles.logo, styles.logoLive)}
              style={
                details.logo
                  ? { backgroundImage: `url(${JSON.stringify(details.logo.url)})` }
                  : undefined
              }
            >
              {details.logo ? null : initialsOf(name)}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-[7px]">
            <span className="font-display text-[18px] font-bold">{name}</span>
            <span className={styles.verifiedTag} data-native={native}>
              <span className={native ? "flex text-muted" : "flex text-red-text"}>
                <Icon name={native ? "rings" : "verify"} size={11} strokeWidth={2.4} />
              </span>
              {native ? t("tagHere") : t("tagPage")}
            </span>
          </div>
          {type ? (
            <span className={cn(styles.chip, "mt-[7px] text-text")}>
              <Icon name="storefront" size={11} strokeWidth={2.2} />
              {labelOf(type.name, locale)}
            </span>
          ) : null}
          {tagline ? (
            <p className="mt-[7px] mb-0 text-[12.5px] leading-[1.5] text-muted">{tagline}</p>
          ) : (
            <div className="mt-[9px] flex flex-col gap-1.5" aria-hidden="true">
              <span className={styles.skeleton} style={{ width: "94%" }} />
              <span className={styles.skeleton} style={{ width: "62%" }} />
            </div>
          )}
          {details.hashtags.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-[5px]">
              {details.hashtags.map((tag) => (
                <span key={tag} className={styles.hashtag}>
                  {tag.startsWith("#") ? tag : `#${tag}`}
                </span>
              ))}
            </div>
          ) : null}
          {place ? (
            <div
              className={cn(
                styles.rise,
                "mt-[9px] flex items-center gap-[7px] text-[12px] text-text",
              )}
            >
              <span className="flex text-muted">
                <Icon name="mapPin" size={12} strokeWidth={2.2} />
              </span>
              <span className="min-w-0 flex-1 truncate">{placeLine}</span>
              {details.maps_url.trim() ? (
                <span className={cn(styles.chip, "h-5 text-[10.5px] text-muted")}>{t("maps")}</span>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* 2 · la livraison */}
        <div className={styles.part} data-lit={openStep === "delivery"}>
          {stepDone("delivery") ? (
            <div className={cn(styles.rise, "flex items-center gap-[9px]")}>
              <span className="flex text-muted">
                <Icon name="van" size={15} strokeWidth={2.1} />
              </span>
              <span className="min-w-0 flex-1 truncate text-[12.5px]">
                {t("from", { place: labelOf(shipsFrom?.name, locale), modes })}
              </span>
              {fee ? <span className={styles.fee}>{fee}</span> : null}
            </div>
          ) : (
            <div className="flex items-center gap-[9px]" aria-hidden="true">
              <span className="flex text-faint">
                <Icon name="van" size={15} strokeWidth={2.1} />
              </span>
              <span className={styles.skeleton} style={{ width: "70%" }} />
            </div>
          )}
        </div>

        {/* 3 · les retours */}
        <div className={styles.part} data-lit={openStep === "returns"}>
          {stepDone("returns") ? (
            <span className={cn(styles.stamp, styles.rise)}>
              {policy ? labelOf(policy.title, locale) : t("ownRule")}
            </span>
          ) : (
            <div className="flex items-center gap-[9px]" aria-hidden="true">
              <span className={styles.stampEmpty} />
              <span className={styles.skeleton} style={{ width: "46%" }} />
            </div>
          )}
        </div>

        {/* 4 · un premier produit (the product window comes with the catalogue) */}
        <div className={styles.part} data-lit={openStep === "first_product"}>
          <div className={styles.ghostRow} aria-hidden="true">
            <span className={styles.ghostShot}>
              <Icon name="plus" size={18} strokeWidth={2.4} />
            </span>
            <span className="flex flex-col gap-[7px]">
              <span className={styles.skeleton} style={{ width: "80%" }} />
              <span className={styles.skeleton} style={{ width: "40%" }} />
            </span>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={ready && !opening ? onOpen : undefined}
        aria-disabled={!ready || opening}
        className={cn(styles.go, "mt-3.5 h-12 w-full rounded-strip text-[15.5px]")}
        data-testid="open-store"
      >
        {ready ? t("open") : t("left", { count: remaining })}
      </button>
      {openError ? (
        <p role="alert" className="mt-2.5 mb-0 text-center text-[12.5px] text-red-text">
          {openError}
        </p>
      ) : null}
      {native &&
      limits.native_open_orders_max !== undefined &&
      limits.native_finished_orders_to_unlock !== undefined ? (
        <div className="mt-2.5 text-center text-[12px] leading-[1.5] text-faint">
          {t("limit", {
            open: limits.native_open_orders_max,
            finished: limits.native_finished_orders_to_unlock,
          })}
        </div>
      ) : null}
    </aside>
  );
}
