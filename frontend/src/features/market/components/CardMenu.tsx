"use client";

import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";

import { usePresence } from "@/components/motion";
import { Icon, useDismiss } from "@/components/ui";
import { Link } from "@/i18n";
import { productHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { followStore } from "../api";
import { ReportPicker } from "./Report";

/** "En parler dans une communauté": the home's composer opens with the product joined. */
export function communityShareHref(productId: string): string {
  return `${ROUTES.home}?feed=community&share=${encodeURIComponent(productId)}`;
}

/** Copies the product's own address (`/products/<id>`); true when the browser allowed it. */
export async function copyProductLink(productId: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(`${window.location.origin}${productHref(productId)}`);
    return true;
  } catch {
    return false;
  }
}

const ITEM =
  "flex min-h-9 w-full items-center rounded-md border-0 bg-transparent px-2.5 py-1.5 text-start text-[13.5px] font-semibold text-text no-underline hover:bg-panel2";

/**
 * The ⋯ of a Marché card (drawing home-desktop): "En parler dans une communauté", "Copier le
 * lien", "Suivre <boutique>" and "Signaler ce produit". Following and reporting need an account;
 * the store's own product offers neither.
 */
export function CardMenu({
  productId,
  store,
  signedIn,
  own,
  onReported,
  placement = "up",
}: {
  productId: string;
  store: { profile_id: string; name: string };
  signedIn: boolean;
  own: boolean;
  onReported: () => void;
  placement?: "up" | "down";
}) {
  const t = useTranslations("market.menu");
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"menu" | "report">("menu");
  const [copied, setCopied] = useState(false);
  const [follows, setFollows] = useState<boolean | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);
  // The menu keeps its view while it closes (the trigger resets it on the next open).
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref);
  const menu = usePresence(open);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t("aria")}
        title={t("aria")}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
          setView("menu");
          setCopied(false);
        }}
        className="grid size-9 place-items-center rounded-md border-0 bg-transparent text-muted"
        data-testid="card-menu"
      >
        <Icon name="more" size={18} strokeWidth={3} />
      </button>
      {menu.mounted ? (
        <div
          {...menu.props}
          role="menu"
          className={cn(
            "absolute end-0 z-30 flex w-64 tl-popover flex-col rounded-lg border border-line-hi bg-bg p-1.5 shadow-lg",
            placement === "up" ? "bottom-10 tl-origin-bottom-end" : "top-10 tl-origin-top-end",
          )}
          onClick={(e) => e.stopPropagation()}
        >
          {view === "report" ? (
            <ReportPicker
              targetType="product"
              targetId={productId}
              onCancel={() => setView("menu")}
              onDone={() => {
                close();
                onReported();
              }}
            />
          ) : (
            <>
              <Link role="menuitem" href={communityShareHref(productId)} className={ITEM}>
                {t("community")}
              </Link>
              <button
                type="button"
                role="menuitem"
                className={ITEM}
                onClick={async () => setCopied(await copyProductLink(productId))}
              >
                {copied ? t("copied") : t("copy")}
              </button>
              {signedIn && !own ? (
                <button
                  type="button"
                  role="menuitem"
                  className={ITEM}
                  onClick={async () => {
                    const next = !(follows ?? false);
                    setFollows(next);
                    await followStore(store.profile_id, next).catch(() => setFollows(!next));
                  }}
                >
                  {follows
                    ? t("unfollow", { store: store.name })
                    : t("follow", { store: store.name })}
                </button>
              ) : null}
              {signedIn && !own ? (
                <button
                  type="button"
                  role="menuitem"
                  className={ITEM}
                  onClick={() => setView("report")}
                  data-testid="report-product"
                >
                  {t("report")}
                </button>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
