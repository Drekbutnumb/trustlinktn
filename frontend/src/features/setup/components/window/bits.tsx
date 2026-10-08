"use client";

/**
 * Small pieces the window's screens share (drawing start-desktop): the mono kicker (`dp-k`), the
 * section label (`ob-lab`), the green tick, the two button looks (`hm-go`, `hm-ghost`), the store's
 * logo (`logoSm`, `avMock`) and the store's name and page line.
 */
import { useTranslations } from "next-intl";
import type { ComponentProps, ReactNode } from "react";

import { Icon, Mono } from "@/components/ui";
import { useReference } from "@/lib/api";
import type { CSSVarStyle } from "@/lib/css-vars";
import { useLookupWords } from "@/lib/lookups";
import { cn, focusRing } from "@/lib/utils";

import styles from "./window.module.css";
import type { StoreSetup } from "../../api";
import { initialsOf } from "../../data";
import type { DetailsDraft } from "../../types";

export function Kicker({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "block font-mono text-[10.5px] font-semibold tracking-[.12em] text-faint",
        className,
      )}
      {...props}
    />
  );
}

export function SectionLabel({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "mt-3.5 mb-[7px] block font-mono text-[10.5px] font-semibold tracking-[.12em] text-faint",
        className,
      )}
      {...props}
    />
  );
}

export function Tick({ size = 13, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("flex text-green", className)}>
      <Icon name="check" size={size} strokeWidth={3} />
    </span>
  );
}

type ButtonLook = "go" | "ghost";

export interface WindowButtonProps extends ComponentProps<"button"> {
  look?: ButtonLook;
  /** Shown but not usable (drawing `aria-disabled`): it keeps the focus and says why nearby. */
  off?: boolean;
}

/** The footer buttons: red gradient (`hm-go`) or outlined (`hm-ghost`), 42 px high. */
export function WindowButton({
  look = "go",
  off = false,
  className,
  onClick,
  type,
  ...props
}: WindowButtonProps) {
  return (
    <button
      type={type ?? "button"}
      aria-disabled={off || undefined}
      onClick={(event) => {
        if (off) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      className={cn(
        "inline-flex h-[42px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-tile font-bold whitespace-nowrap",
        look === "go"
          ? cn(styles.go, "px-5 font-display text-[14.5px]")
          : "border border-line-hi bg-transparent px-[15px] text-[14px] text-text transition-colors duration-200 hover:bg-panel2",
        focusRing,
        className,
      )}
      {...props}
    />
  );
}

/** The store's name as the window shows it: the details' name, else the page's, else "Votre boutique". */
export function useStoreName(store: StoreSetup, details: DetailsDraft): string {
  const t = useTranslations("setup.window");
  return (
    details.name.trim() ||
    store.profile?.name?.trim() ||
    store.profile?.handle?.trim() ||
    t("fallbackName")
  );
}

/** A platform code as people know it ("Instagram", "إنستغرام"), from `GET /reference` platforms
 * in the page's locale. */
export function usePlatformName(code: string | null | undefined): string {
  const reference = useReference();
  const words = useLookupWords();
  if (!code) return "";
  const found = reference.data?.platforms.find((platform) => platform.code === code);
  return words.named(
    "platforms",
    code,
    found?.name ?? code.charAt(0).toUpperCase() + code.slice(1),
  );
}

/** "Instagram · @chic.store.demo" (a page elsewhere) or "TrustLinkTN" (a store born here). */
export function PageLine({ store, className }: { store: StoreSetup; className?: string }) {
  const t = useTranslations("setup.window.slip");
  const platform = usePlatformName(store.profile?.platform);
  if (store.kind === "here" || store.verification.kind === "native" || !store.profile) {
    return <span className={className}>{t("platformHere")}</span>;
  }
  const handle = store.profile.handle ? `@${store.profile.handle}` : store.profile.url;
  return (
    <span className={className}>
      {t.rich("pageLine", {
        platform,
        handle,
        // inline (not inline-block): the line still ends in "…" when the handle is long
        mono: (chunks: ReactNode) => <Mono className="inline font-sans">{chunks}</Mono>,
      })}
    </span>
  );
}

/** The page line as plain text, for a sentence ("Publiez ce code sur Instagram · @…"). */
export function usePageText(store: StoreSetup): string {
  const t = useTranslations("setup.window.slip");
  const platform = usePlatformName(store.profile?.platform);
  if (!store.profile || store.kind === "here") return t("platformHere");
  const handle = store.profile.handle ? `@${store.profile.handle}` : store.profile.url;
  return `${platform} · ${handle}`;
}

export interface StoreLogoProps {
  name: string;
  details: DetailsDraft;
  /** `square` = the slip and badge row (38 px, 12 px corners); `round` = the page copy (46 px). */
  shape?: "square" | "round";
  className?: string;
}

/** The store's logo, or its initials on its tint (drawing `logoSm` / `avMock`). */
export function StoreLogo({ name, details, shape = "square", className }: StoreLogoProps) {
  const logo = details.logo?.url;
  const style: CSSVarStyle = logo
    ? { backgroundImage: `url(${JSON.stringify(logo)})` }
    : {
        backgroundImage:
          "linear-gradient(150deg, var(--st), color-mix(in srgb, var(--st) 55%, var(--screen)))",
      };
  return (
    <span
      aria-hidden="true"
      data-slot="store-logo"
      style={style}
      className={cn(
        "flex shrink-0 items-center justify-center bg-cover bg-center font-display font-bold text-white",
        shape === "square"
          ? "size-[38px] rounded-tile text-[13px]"
          : "size-[46px] rounded-full border-[3px] border-paper text-[14px]",
        className,
      )}
    >
      {logo ? null : initialsOf(name)}
    </span>
  );
}
