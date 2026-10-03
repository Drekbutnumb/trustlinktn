"use client";

import { useTranslations } from "next-intl";

import { Icon, Mono, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

import { platformKey } from "./data";
import styles from "./monitor.module.css";
import { SceneTitle, titleTags } from "./SceneTitle";
import type { StoreVerification } from "../../types";

export interface DoneStoreSceneProps {
  /**
   * A store with a page: its handle, without the @ (from the ownership challenge or the typed
   * link). A store born here (`native`): its name.
   */
  handle: string;
  /** A store born here: no bio, no robot reading a page: the e-mail is its verification. */
  native?: boolean;
  /** The detected link platform (`instagram`, `tiktokShare`...). */
  platform: string | null;
  /** The TL-XXXXXX code to put in the bio (null when the challenge could not start). */
  code: string | null;
  verification: StoreVerification["status"];
}

function statusColor(status: StoreVerification["status"]): string {
  if (status === "verified") return "text-mint";
  if (status === "checking") return "text-screen-text";
  return "text-amber";
}

/**
 * The end, store side: the public page as the robot reads it. The bio chip waits for the code,
 * a red beam sweeps while the check runs, green + "Propriétaire vérifié" once the code is found.
 * A store born here shows its page on TrustLinkTN instead: no bio line, the e-mail check is the
 * status, and the tag once verified is "Vérifiée sur TrustLinkTN".
 */
export function DoneStoreScene({
  handle,
  native = false,
  platform,
  code,
  verification,
}: DoneStoreSceneProps) {
  const t = useTranslations("signup.monitor");
  const checking = verification === "checking";
  const verified = verification === "verified";
  const showCode = Boolean(code) && (checking || verified);
  return (
    <div data-scene="done-store" className="flex flex-col gap-4">
      <SceneTitle>
        {native
          ? t.rich("doneStore.native.title", titleTags)
          : t.rich("doneStore.title", titleTags)}
      </SceneTitle>

      <div
        data-slot="store-mock"
        data-status={verification}
        className={cn(
          "relative flex tl-up2 flex-col gap-3 overflow-hidden rounded-strip border bg-(--m-deep) p-4",
          "transition-[border-color] duration-400",
          verified ? "border-mint/45" : "border-white/10",
        )}
      >
        {checking ? (
          <span
            aria-hidden="true"
            data-slot="beam"
            className={cn(styles.beam, "pointer-events-none absolute inset-x-0 h-[70px]")}
          />
        ) : null}
        <span className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className={cn(styles.storeAvatar, "size-11 shrink-0 rounded-full")}
          />
          <span className="flex min-w-0 flex-col gap-[3px]">
            <span className="flex min-w-0 items-center gap-2 text-[14.5px] font-bold">
              <Mono data-slot="handle" className="truncate font-sans">
                {native ? handle : `@${handle}`}
              </Mono>
              {verified ? (
                <span
                  data-slot="verified"
                  className={cn(
                    styles.pop,
                    "flex h-[22px] shrink-0 items-center gap-[5px] rounded-xs bg-mint/16 px-2 text-[11.5px] font-bold text-mint",
                  )}
                >
                  <Icon name="check" size={11} strokeWidth={3.4} />
                  {native ? t("doneStore.native.verified") : t("doneStore.verified")}
                </span>
              ) : null}
            </span>
            <span className="text-xs text-screen-faint">
              {t("doneStore.publicPage", {
                platform: t(`doneStore.platforms.${platformKey(platform)}`),
              })}
            </span>
          </span>
        </span>
        <span className="flex flex-col gap-1.5 text-[13px] leading-[1.5] text-screen-muted">
          <span>{t("doneStore.bio")}</span>
          {native ? null : (
            <span className="flex items-center gap-2">
              {t("doneStore.bioLabel")}
              <span
                data-slot="bio-code"
                className={cn(
                  "rounded-tag border border-dashed px-2 py-0.5 font-semibold",
                  "transition-[color,border-color] duration-400",
                  verified
                    ? "border-mint/60 text-mint"
                    : checking
                      ? "border-red-hi/60 text-red-hi"
                      : "border-white/20 text-screen-faint",
                )}
              >
                {showCode ? <Mono>{code}</Mono> : t("doneStore.bioWaiting")}
              </span>
            </span>
          )}
        </span>
      </div>

      <span
        data-slot="store-status"
        data-status={verification}
        className={cn(
          "flex tl-up3 items-center gap-2 text-[13.5px] font-semibold",
          statusColor(verification),
        )}
      >
        {checking ? <Spinner size={14} /> : null}
        {native
          ? t(
              `doneStore.native.status.${verification === "pending_review" ? "idle" : verification}`,
            )
          : t(`doneStore.status.${verification}`)}
      </span>

      <p className="m-0 tl-up4 text-[13px] leading-[1.5] text-screen-faint">
        {native ? t("doneStore.native.note") : t("doneStore.note")}
      </p>
    </div>
  );
}
