"use client";

import { useTranslations } from "next-intl";
import { type CSSProperties, useCallback, useEffect, useState } from "react";

import { Icon, Skeleton } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { Link } from "@/i18n";
import { isApiError, useCounters, useMe } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  CHIP_TONE,
  chipStateOf,
  doneCount,
  initialsOf,
  nativeLimitsOf,
  stageOf,
  tintVars,
  unlockDelay,
  UNLOCKS,
} from "../data";
import { UnsavedChangesError, useStoreSetup } from "../hooks/useStoreSetup";
import { prefillOf } from "../prefill";
import styles from "../setup.module.css";
import type { StepKey } from "../types";
import { LivePreview } from "./LivePreview";
import { LockedView } from "./LockedView";
import { OpenView } from "./OpenView";
import { Stations } from "./Stations";
import { SetupCard } from "./steps";
import { VerificationWindow } from "./window";

/** While the store's page is being read, how often the page asks again (api map 6.1: ~3 s). */
const CHECK_POLL_MS = 3000;

/** The page for a signed-in account only (a visitor goes to sign-in and comes back here). */
export function SetupScreen() {
  const t = useTranslations("setup");
  return (
    <RequireAuth fallback={<Loading title={t("title")} />}>
      <SetupPage />
    </RequireAuth>
  );
}

function Loading({ title }: { title: string }) {
  return (
    <AppPage title={title}>
      <div className="mt-6 flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    </AppPage>
  );
}

/**
 * The new-store page (`/setup`, drawing start-desktop, api map 6.1). Three stages on one line:
 * 1. verify: the locked hero, the locked tiles, the verification window;
 * 2. prepare: "Mise en route" (four steps) on the left, the live copy of the page on the right;
 * 3. open: the seal, the link to share, how a first order goes.
 * The page owns the data (`useStoreSetup`); the window and the set-up card are controlled parts.
 */
export function SetupPage() {
  const t = useTranslations("setup");
  const setup = useStoreSetup();
  const me = useMe();
  const counters = useCounters();
  const [windowOpen, setWindowOpen] = useState(false);
  const [openStep, setOpenStep] = useState<StepKey | null>("identity");
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);

  const { load, details, delivery, refresh, openStore } = setup;
  const state = load.status === "ready" ? load.store.verification.state : null;

  /** After the window's last action: the account is now a verified store (menu, counters). */
  const afterVerified = useCallback(() => {
    setWindowOpen(false);
  }, []);

  // Verified, however it happened (the window, a moderator, the e-mail in another tab): the
  // frame's menu and badges follow (the account becomes a verified store).
  const meVerified = me.me?.verified_store === true;
  const reloadMe = me.reload;
  const reloadCounters = counters.reload;
  useEffect(() => {
    if (state !== "verified" || meVerified) return;
    void reloadMe().catch(() => undefined);
    void reloadCounters().catch(() => undefined);
  }, [state, meVerified, reloadMe, reloadCounters]);

  // The page is being read and the window is closed: the page follows the check by itself
  // (the window polls on its own while it is open).
  useEffect(() => {
    if (state !== "checking" || windowOpen) return;
    const id = setInterval(() => void refresh().catch(() => undefined), CHECK_POLL_MS);
    return () => clearInterval(id);
  }, [state, windowOpen, refresh]);

  const onOpen = useCallback(async () => {
    setOpening(true);
    setOpenError(null);
    try {
      await openStore();
      void counters.reload().catch(() => undefined);
      window.scrollTo({ top: 0 });
    } catch (error) {
      setOpenError(
        error instanceof UnsavedChangesError
          ? t("errors.unsaved")
          : isApiError(error)
            ? t(`errors.${errorKey(error.code)}`)
            : t("errors.offline"),
      );
    } finally {
      setOpening(false);
    }
  }, [openStore, counters, t]);

  if (load.status === "loading") return <Loading title={t("title")} />;

  if (load.status === "error") {
    return (
      <AppPage title={t("title")}>
        <div role="alert" className={cn(styles.box, "mt-6 flex flex-wrap items-center gap-3")}>
          <span className="flex-1 text-[14px]">{t("errors.load")}</span>
          <button
            type="button"
            onClick={setup.retry}
            className={cn(styles.ghost, "h-10 rounded-md px-4")}
          >
            {t("errors.retry")}
          </button>
        </div>
      </AppPage>
    );
  }

  const { store, reference } = load;

  if (store.kind === null) {
    return (
      <AppPage title={t("title")}>
        <div className={cn(styles.box, "mt-6")} data-testid="setup-no-store">
          <p className="m-0 text-[15px] font-bold">{t("noStore.title")}</p>
          <p className="mt-1.5 mb-3 text-[13.5px] text-muted">{t("noStore.text")}</p>
          <Link href={ROUTES.home} className={cn(styles.ghost, "h-10 rounded-md px-4 text-[14px]")}>
            {t("noStore.home")}
          </Link>
        </div>
      </AppPage>
    );
  }

  const native = store.kind === "here";
  const name = details.name.trim() || store.profile?.name?.trim() || t("defaultName");
  const stage = stageOf(store);
  const done = doneCount(store.steps);
  const chip = chipStateOf(store);
  const logoUrl = details.logo?.url;

  const lead = (
    <span
      aria-hidden="true"
      className={cn(styles.logo, styles.logoSmall)}
      style={logoUrl ? { backgroundImage: `url(${JSON.stringify(logoUrl)})` } : undefined}
    >
      {logoUrl ? null : initialsOf(name)}
    </span>
  );
  const extra = (
    <span className={cn(styles.chip, "h-[26px]", CHIP_TONE[chip])} data-testid="setup-state">
      <span aria-hidden="true" className={styles.chipDot} />
      {t(`state.${chip}`)}
    </span>
  );

  return (
    <div className={styles.page} style={tintVars(details.tint) as CSSProperties} data-stage={stage}>
      <span aria-hidden="true" className={styles.glow} />
      <div className={styles.above}>
        <AppPage title={name} titleLead={lead} titleExtra={extra}>
          <Stations stage={stage} native={native} />

          {stage === 1 ? (
            <LockedView store={store} name={name} onVerify={() => setWindowOpen(true)} />
          ) : null}
          {/* Mounted whatever the stage: once verified it shows its seal and the unlocked
              actions, and "Passer à la mise en route" (onDone) closes it on the set-up. */}
          <VerificationWindow
            store={store}
            details={details}
            open={windowOpen}
            onClose={() => setWindowOpen(false)}
            refresh={refresh}
            onDone={afterVerified}
            nativeLimits={nativeLimitsOf(reference)}
          />

          {stage === 2 ? (
            <>
              <div className="mt-[18px] flex flex-wrap items-center gap-2">
                <span className={cn(styles.k, "text-green")}>{t("unlocked.title")}</span>
                {UNLOCKS.map((key, index) => (
                  <span
                    key={key}
                    className={styles.unlocked}
                    style={{ animationDelay: unlockDelay(index) }}
                  >
                    <span className="flex text-green">
                      <Icon name="check" size={12} strokeWidth={3} />
                    </span>
                    {t(`unlocked.${key}`)}
                  </span>
                ))}
              </div>
              <div className={cn(styles.two, styles.twoSetup)}>
                <SetupCard
                  store={store}
                  reference={reference}
                  details={details}
                  delivery={delivery}
                  steps={store.steps}
                  openStep={openStep}
                  onOpenStep={setOpenStep}
                  onDetailsChange={setup.changeDetails}
                  onDeliveryChange={setup.changeDelivery}
                  onImportLogo={setup.importLogo}
                  onSkipProduct={setup.skipProduct}
                  saving={setup.saving}
                  errors={setup.errors}
                  prefill={native ? undefined : prefillOf(setup)}
                />
                <LivePreview
                  store={store}
                  reference={reference}
                  details={details}
                  delivery={delivery}
                  name={name}
                  done={done}
                  openStep={openStep}
                  opening={opening}
                  openError={openError}
                  onOpen={() => void onOpen()}
                />
              </div>
            </>
          ) : null}

          {stage === 3 ? <OpenView store={store} name={name} /> : null}
        </AppPage>
      </div>
    </div>
  );
}

/** The open action's refusals the page words; anything else is a plain "try again". */
function errorKey(code: string): "setupIncomplete" | "alreadyOpen" | "notVerified" | "generic" {
  if (code === "setup_incomplete") return "setupIncomplete";
  if (code === "already_open") return "alreadyOpen";
  if (code === "store_not_verified") return "notVerified";
  return "generic";
}
