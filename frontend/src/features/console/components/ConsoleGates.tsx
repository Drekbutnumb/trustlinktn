"use client";

import { useTranslations } from "next-intl";

import { Button, Mono, Skeleton } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { Link } from "@/i18n/navigation";
import { useMe } from "@/lib/api";
import { useAuth } from "@/lib/auth";

import styles from "../console.module.css";
import { CONSOLE_ROUTES, STORE_GATE_DEMO } from "../data";
import { LockTitle, Panel } from "./parts";

/* ------------------------------------------------------------------ */
/* Buyer mode + a number: "Vérifier un numéro demande un compte"       */
/* ------------------------------------------------------------------ */

export function PhoneGate({ input }: { input: string }) {
  const t = useTranslations("console");
  const { isSignedIn } = useAuth();
  return (
    <div className="flex flex-col gap-3 px-6 pt-3.5 pb-5">
      <Mono className="tl-up text-[17px] font-semibold break-all">{input}</Mono>
      <Panel className="flex tl-up2 flex-col gap-2 border-line p-4">
        <LockTitle>{isSignedIn ? t("phoneGate.titleSignedIn") : t("phoneGate.title")}</LockTitle>
        <span className="text-[13.5px] leading-[1.5] text-muted">
          {isSignedIn ? t("phoneGate.signedIn") : t("phoneGate.text")}
        </span>
      </Panel>
      {isSignedIn ? (
        <Button asChild variant="primary" size="lg" className="h-12 tl-up3 text-[15px] tl-cta">
          <Link href={CONSOLE_ROUTES.checkNumber}>{t("phoneGate.check")}</Link>
        </Button>
      ) : (
        <>
          <Button asChild variant="primary" size="lg" className="h-12 tl-up3 text-[15px] tl-cta">
            <Link href={CONSOLE_ROUTES.signUp}>{t("phoneGate.signUp")}</Link>
          </Button>
          <span className="tl-up4 text-center text-[13px] text-muted">
            {t("phoneGate.haveAccount")}{" "}
            <Link
              href={CONSOLE_ROUTES.signIn}
              className="font-bold text-text underline underline-offset-[3px]"
            >
              {t("phoneGate.signIn")}
            </Link>
          </span>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Store mode + a number: blurred demo report behind the lock          */
/* ------------------------------------------------------------------ */

function DemoReport({ input }: { input: string }) {
  const t = useTranslations("console");
  const format = useFormatter();
  return (
    <div className={`${styles.blur} flex flex-col gap-3`} aria-hidden="true">
      <Mono className="text-[15px] font-semibold">{input}</Mono>
      <div className="flex gap-2.5">
        <Panel className="flex grow basis-0 flex-col gap-0.5 rounded-md px-3.5 py-3">
          <span className="font-display text-2xl font-bold">{STORE_GATE_DEMO.reports}</span>
          <span className="text-xs text-muted">{t("storeGate.demo.reports")}</span>
        </Panel>
        <Panel className="flex grow basis-0 flex-col gap-0.5 rounded-md px-3.5 py-3">
          <span className="font-display text-2xl font-bold">{STORE_GATE_DEMO.delivered}</span>
          <span className="text-xs text-muted">{t("storeGate.demo.delivered")}</span>
        </Panel>
      </div>
      <div className="flex flex-col text-sm">
        {STORE_GATE_DEMO.rows.map((row) => (
          <div key={row.id} className="flex justify-between border-b border-line2 py-2.5">
            <span>
              {format.dateTime(new Date(`${row.month}-01T00:00:00`), {
                month: "short",
                year: "numeric",
              })}
            </span>
            <span>{t(`storeGate.demo.rows.${row.id}`)}</span>
            <span>{t(`storeGate.demo.results.${row.result}`)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Who is looking at the lock (`GET /me`, api map 2.1), so the gate names the step that is
 * really left instead of telling a signed-in store to create an account:
 *
 * - `visitor`: no session (or the refresh cookie has not answered yet): the drawing's buttons;
 * - `checking`: signed in, `/me` still loading: no step is claimed yet;
 * - `verified`: a verified store: the buyer check page (api map 6.5; the number is typed there);
 * - `unverified`: an account without a verified store: the store verification (api map 6.1);
 * - `unknown`: signed in but `/me` failed: the verification page shows the real status.
 */
type StoreGateViewer = "visitor" | "checking" | "verified" | "unverified" | "unknown";

function useStoreGateViewer(): StoreGateViewer {
  const { me, isSignedIn, error } = useMe();
  if (!isSignedIn) return "visitor";
  if (me) return me.verified_store ? "verified" : "unverified";
  return error ? "unknown" : "checking";
}

function StoreGateActions({ viewer }: { viewer: StoreGateViewer }) {
  const t = useTranslations("console");
  if (viewer === "visitor") {
    return (
      <>
        <Button asChild variant="primary" size="lg" className="grow tl-cta">
          <Link href={CONSOLE_ROUTES.signUp}>{t("storeGate.signUp")}</Link>
        </Button>
        <Button asChild variant="outline" size="lg" className="grow">
          <Link href={CONSOLE_ROUTES.signIn}>{t("storeGate.signIn")}</Link>
        </Button>
      </>
    );
  }
  // Same height as the `lg` button it stands for, so the lock does not jump when `/me` answers.
  if (viewer === "checking") return <Skeleton className="h-[46px] grow rounded-md" />;
  if (viewer === "verified") {
    return (
      <Button asChild variant="primary" size="lg" className="grow tl-cta">
        <Link href={CONSOLE_ROUTES.checkNumber}>{t("storeGate.check")}</Link>
      </Button>
    );
  }
  return (
    <Button asChild variant="primary" size="lg" className="grow tl-cta">
      <Link href={CONSOLE_ROUTES.storeVerification}>{t("storeGate.verifyStore")}</Link>
    </Button>
  );
}

export function StoreGate({ input }: { input: string }) {
  const t = useTranslations("console");
  const viewer = useStoreGateViewer();
  // The two-step sentence stays until `/me` says which step is left.
  let text = t("storeGate.text");
  if (viewer === "verified") text = t("storeGate.verified");
  else if (viewer === "unverified") text = t("storeGate.signedIn");
  return (
    <div className="relative flex min-h-[420px] flex-col gap-3 px-6 pt-3.5 pb-5">
      <DemoReport input={input} />
      <div
        data-viewer={viewer}
        className="absolute inset-x-6 top-1/2 flex -translate-y-1/2 tl-pop flex-col gap-2.5 rounded-strip border border-line-hi bg-panel p-[18px] shadow-lg tl-glass"
      >
        <LockTitle>{t("storeGate.title")}</LockTitle>
        <span className="text-[13.5px] leading-[1.5] text-muted">{text}</span>
        <div className="mt-1 flex gap-2" aria-busy={viewer === "checking" || undefined}>
          <StoreGateActions viewer={viewer} />
        </div>
        <span className="text-xs text-faint">{t("storeGate.demoNote")}</span>
      </div>
    </div>
  );
}
