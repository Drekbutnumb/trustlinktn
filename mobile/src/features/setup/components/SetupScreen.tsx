/**
 * The new-store page on the phone (`/setup`; website frontend/src/features/setup, drawing
 * start-desktop, api map 6.1). Three stages on one line:
 * 1. verify: the locked hero, the closed shop front, the locked tiles, what a buyer can already
 *    do, and the verification sheet (a code on the page elsewhere, or the e-mail code of a store
 *    born here);
 * 2. prepare: "Mise en route" (the four steps, one open at a time), the shutter rising with each
 *    step done, the live copy of the page, and "Lever le rideau" as the sticky main action;
 * 3. open: the seal, the link and its QR code to share, how a first order goes.
 * The data is the website's hook (`useStoreSetup`, synced): drafts saved by themselves a moment
 * after each change, the same rules. Pull to refresh reads where the store stands again.
 */
import * as Haptics from "expo-haptics";
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";

import { Button, Card, EmptyState, Icon, Screen, Skeleton, Text, Title } from "@/components/ui";
import { isApiError, useCounters, useMe } from "@/lib/api";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { chipToneOf, openErrorKey, storePathOf } from "../logic";
import type { StoreSetup } from "../web/api";
import { chipStateOf, doneCount, heroStateOf, MODERATOR_HREF, nativeLimitsOf, stageOf, type Stage } from "../web/data";
import { UnsavedChangesError, useStoreSetup } from "../web/hooks/useStoreSetup";
import { prefillOf } from "../web/prefill";
import type { StepKey } from "../web/types";
import { LivePreview } from "./LivePreview";
import { LockedView } from "./LockedView";
import { OpenView } from "./OpenView";
import { Kicker, StatusChip, StoreLogo, TintProvider } from "./parts";
import { ShopFront } from "./ShopFront";
import { Stations } from "./Stations";
import { SetupCard } from "./steps/SetupCard";
import { Unlocks } from "./window/screens";
import { VerifySheet } from "./window/VerifySheet";

/** While the store's page is being read and the sheet is closed, how often the page asks again. */
const CHECK_POLL_MS = 3000;

/** The page for a signed-in account only (a visitor is asked to sign in). */
export function SetupScreen() {
  const { isSignedIn, loading } = useMe();
  if (isSignedIn) return <SetupPage />;
  return <SignedOut loading={loading} />;
}

/** The title row: back, the store's logo and name, its state chip. */
function TopBar({ title, lead, end }: { title: string; lead?: ReactNode; end?: ReactNode }) {
  const ta = useTranslations("app.setup");
  const { rtl } = useAppLocale();
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ta("back")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.home as Href))}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", marginStart: -10 }}
        >
          <Icon name={rtl ? "arrowRight" : "arrowLeft"} size={20} />
        </Pressable>
        {lead}
        <Title size={24} style={{ flex: 1 }} accessibilityRole="header" numberOfLines={1} testID="setup-name">
          {title}
        </Title>
      </View>
      {end ? <View style={{ flexDirection: "row" }}>{end}</View> : null}
    </View>
  );
}

function SignedOut({ loading }: { loading: boolean }) {
  const tr = useTranslations("setup");
  const ta = useTranslations("app.setup");
  return (
    <Screen edges={["top", "bottom"]} testID="setup-signed-out">
      <TopBar title={tr("title")} />
      {loading ? (
        <Loading />
      ) : (
        <EmptyState
          icon="storefront"
          title={tr("title")}
          text={ta("signInText")}
          action={<Button label={ta("signIn")} onPress={() => router.push("/sign-in" as Href)} />}
        />
      )}
    </Screen>
  );
}

function Loading() {
  return (
    <View style={{ gap: 14 }} accessibilityState={{ busy: true }}>
      <Skeleton height={64} />
      <Skeleton height={260} />
      <Skeleton height={120} />
    </View>
  );
}

function SetupPage() {
  const t = useTheme();
  const tr = useTranslations("setup");
  const setup = useStoreSetup();
  const me = useMe();
  const counters = useCounters();
  const scroll = useRef<ScrollView>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [openStep, setOpenStep] = useState<StepKey | null>("identity");
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const { load, details, delivery, refresh, openStore, retry } = setup;
  const state = load.status === "ready" ? load.store.verification.state : null;

  // Verified, however it happened (the sheet, a moderator, the e-mail link): the frame follows.
  const meVerified = me.me?.verified_store === true;
  const reloadMe = me.reload;
  const reloadCounters = counters.reload;
  useEffect(() => {
    if (state !== "verified" || meVerified) return;
    void reloadMe().catch(() => undefined);
    void reloadCounters().catch(() => undefined);
  }, [state, meVerified, reloadMe, reloadCounters]);

  // The page is being read and the sheet is closed: the screen follows the check by itself.
  useEffect(() => {
    if (state !== "checking" || sheetOpen) return;
    const id = setInterval(() => void refresh().catch(() => undefined), CHECK_POLL_MS);
    return () => clearInterval(id);
  }, [state, sheetOpen, refresh]);

  const onRefresh = useCallback(async () => {
    if (load.status === "error") {
      retry();
      return;
    }
    setRefreshing(true);
    try {
      await refresh();
    } catch {
      // the last state stays on screen
    } finally {
      setRefreshing(false);
    }
  }, [load.status, retry, refresh]);

  const onOpen = useCallback(async () => {
    setOpening(true);
    setOpenError(null);
    try {
      await openStore();
      if (Platform.OS !== "web") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void counters.reload().catch(() => undefined);
      scroll.current?.scrollTo({ y: 0, animated: !t.reducedMotion });
    } catch (error) {
      if (Platform.OS !== "web") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setOpenError(
        error instanceof UnsavedChangesError
          ? tr("errors.unsaved")
          : isApiError(error)
            ? tr(`errors.${openErrorKey(error.code)}`)
            : tr("errors.offline"),
      );
    } finally {
      setOpening(false);
    }
  }, [openStore, counters, tr, t.reducedMotion]);

  if (load.status === "loading") {
    return (
      <Screen edges={["top", "bottom"]} testID="setup-loading">
        <TopBar title={tr("title")} />
        <Loading />
      </Screen>
    );
  }

  if (load.status === "error") {
    return (
      <Screen edges={["top", "bottom"]} testID="setup-error" onRefresh={retry} refreshing={false}>
        <TopBar title={tr("title")} />
        <Card>
          <View accessibilityRole="alert" style={{ gap: 10 }}>
            <Text size={14}>{tr("errors.load")}</Text>
            <Button variant="outline" label={tr("errors.retry")} onPress={retry} icon="refresh" />
          </View>
        </Card>
      </Screen>
    );
  }

  const { store, reference } = load;

  if (store.kind === null) {
    return (
      <Screen edges={["top", "bottom"]} testID="setup-no-store">
        <TopBar title={tr("title")} />
        <EmptyState
          icon="storefront"
          title={tr("noStore.title")}
          text={tr("noStore.text")}
          action={<Button variant="outline" label={tr("noStore.home")} onPress={() => router.replace(ROUTES.home as Href)} />}
        />
      </Screen>
    );
  }

  const native = store.kind === "here";
  const name = details.name.trim() || store.profile?.name?.trim() || tr("defaultName");
  const stage = stageOf(store);
  const done = doneCount(store.steps);
  const chip = chipStateOf(store);
  const openSheet = () => setSheetOpen(true);

  return (
    <TintProvider tint={details.tint}>
      <Screen
        edges={["top", "bottom"]}
        scroll={false}
        contentStyle={{ paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0 }}
        testID="setup-screen"
        footer={
          <Footer
            stage={stage}
            store={store}
            opening={opening}
            openError={openError}
            onVerify={openSheet}
            onOpen={() => void onOpen()}
          />
        }
      >
        <ScrollView
          ref={scroll}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 28, gap: 16 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void onRefresh()}
              tintColor={t.colors.red}
              colors={[t.colors.red]}
              progressBackgroundColor={t.colors.panel2}
            />
          }
        >
          <TopBar
            title={name}
            lead={<StoreLogo name={name} url={details.logo?.url} size={34} />}
            end={<StatusChip label={tr(`state.${chip}`)} tone={chipToneOf(chip)} dot />}
          />
          <Stations stage={stage} native={native} />

          {stage === 1 ? <LockedView store={store} name={name} onVerify={openSheet} /> : null}

          {stage === 2 ? (
            <>
              <View style={{ gap: 8 }}>
                <Kicker tone="green">{tr("unlocked.title")}</Kicker>
                <Unlocks words={(id) => tr(`unlocked.${id}`)} />
              </View>
              <ShopFront name={name} stage={2} done={done} />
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
                openStep={openStep}
              />
            </>
          ) : null}

          {stage === 3 ? <OpenView store={store} name={name} /> : null}
        </ScrollView>

        {/* Mounted whatever the stage: once verified it shows its seal, and "Passer à la mise en
            route" closes it on the set-up. */}
        <VerifySheet
          store={store}
          details={details}
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          refresh={refresh}
          onDone={() => setSheetOpen(false)}
          nativeLimits={nativeLimitsOf(reference)}
        />
      </Screen>
    </TintProvider>
  );
}

/* ---------------------------------------------------------------- the sticky main action */

function Footer({
  stage,
  store,
  opening,
  openError,
  onVerify,
  onOpen,
}: {
  stage: Stage;
  store: StoreSetup;
  opening: boolean;
  openError: string | null;
  onVerify: () => void;
  onOpen: () => void;
}) {
  const tr = useTranslations("setup");

  if (stage === 1) {
    const hero = heroStateOf(store.verification);
    if (hero === "locked") {
      return <Button testID="verify-store" block size="lg" label={tr("hero.locked.go")} onPress={onVerify} />;
    }
    if (hero === "review") {
      return <Button block size="lg" variant="outline" label={tr("hero.review.alt")} onPress={onVerify} />;
    }
    return (
      <View style={{ gap: 8 }}>
        <Button block size="lg" label={tr("hero.refused.go")} onPress={() => router.push(MODERATOR_HREF as Href)} />
        <Button block size="lg" variant="outline" label={tr("hero.refused.alt")} onPress={onVerify} />
      </View>
    );
  }

  if (stage === 2) {
    const ready = store.ready_to_open;
    const remaining = Math.max(0, store.steps.length - doneCount(store.steps));
    return (
      <View style={{ gap: 8 }}>
        {openError ? (
          <Text size={12.5} tone="redText" align="center" accessibilityRole="alert" testID="open-error">
            {openError}
          </Text>
        ) : null}
        <Button
          testID="open-store"
          block
          size="lg"
          icon={ready ? "storefront" : "padlock"}
          label={ready ? tr("preview.open") : tr("preview.left", { count: remaining })}
          disabled={!ready}
          loading={opening}
          onPress={onOpen}
        />
      </View>
    );
  }

  const pagePath = storePathOf(store.page_url);
  if (!pagePath) return null;
  return (
    <Button testID="see-page" block size="lg" label={tr("open.seePage")} icon="storefront" onPress={() => router.push(pagePath as Href)} />
  );
}
