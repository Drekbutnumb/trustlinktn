/**
 * The ending of the sign-up (website profile/DoneStep.tsx and its three endings), from the
 * sign-up result:
 *
 * - a buyer: "Compte créé", what the account can do, the optional e-mail confirmation (masked
 *   address, "Renvoyer"), then back to where the reader came from (`?next=`) or "Mon espace";
 * - a store with a page elsewhere: "Vérifiez votre boutique", the TL code to paste in its bio
 *   (Copier, and the phone's "Ouvrir ma page"), "Vérifier maintenant" (our robot reads the public
 *   page), or a screenshot of the page from the phone's photos for a moderator;
 * - a store born here: "Confirmez votre e-mail", "J'ai ouvert le lien" reads the account again,
 *   then the store is verified on TrustLinkTN.
 *
 * "Plus tard" and "Continuer vers ma boutique" go to the set-up page, as on the website. The main
 * action of each ending sits in the screen's footer (`EndingFooter`).
 */
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Linking, Pressable, View } from "react-native";

import { Button, buzz, Icon, Text } from "@/components/ui";
import { pickFiles } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { continueTarget, COPIED_MS, HOUR_MS, maskEmail, storePageUrl } from "../data";
import { isProfileErrorCode, useErrorText } from "../errors";
import { endingKind } from "../flow";
import { formatFileSize, isDetectedPlatform } from "../rules";
import { useSignupFlow } from "../useSignupFlow";
import { getNativeStoreLimits, type NativeStoreLimits } from "../web/api";
import { useEmailResend } from "../web/components/profile/useEmailResend";
import { useNow } from "../web/hooks/useNow";
import type { StoreShot } from "../web/types";
import { isolate, StatusBox, useForwardIcon } from "./parts";

const go = (href: string) => router.replace(href as Href);
const toSetup = () => go(ROUTES.setup);

/** Which ending the result asks for. */
function useEnding(): "buyer" | "store" | "native" | null {
  const { state } = useSignupFlow();
  const result = state.result;
  if (!result) return null;
  const kind = endingKind(result.accountType, result.storeKind);
  // A store with a page whose challenge did not come back: the buyer's ending (website DoneStep).
  return kind === "store" && !result.storeChallenge ? "buyer" : kind;
}

export function EndingBody() {
  const ending = useEnding();
  if (ending === "native") return <NativeStoreEnding />;
  if (ending === "store") return <StoreEnding />;
  if (ending === "buyer") return <BuyerEnding />;
  return null;
}

export function EndingFooter() {
  const ending = useEnding();
  if (ending === "native") return <NativeFooter />;
  if (ending === "store") return <StoreFooter />;
  if (ending === "buyer") return <BuyerFooter />;
  return null;
}

/** Two buttons side by side: the main one grows, the second keeps its size. */
function Pair({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>{children}</View>;
}

/* ---------------------------------------------------------------- buyer */

function BuyerEnding() {
  const t = useTranslations("signup.done.buyer");
  const { state } = useSignupFlow();
  return (
    <View testID="buyer-ending" style={{ gap: 18 }}>
      <Text size={15.5} tone="muted">
        {t("text")}
      </Text>
      {state.fields.email.trim() ? (
        <EmailBox email={state.fields.email} emailSent={!!state.result?.emailSent} />
      ) : null}
    </View>
  );
}

function EmailBox({ email, emailSent }: { email: string; emailSent: boolean }) {
  const t = useTranslations("signup.done.buyer.email");
  const th = useTheme();
  const errorText = useErrorText();
  const { status, error, resend } = useEmailResend();
  const masked = maskEmail(email);
  // A new link was just sent (or is on its way): no second one from this screen.
  const busy = status === "sending" || status === "sent";
  const mono = (chunks: ReactNode) => (
    <Text face="mono" size={13.5}>
      {isolate(chunks)}
    </Text>
  );

  let line: ReactNode;
  if (status === "failed" && error) {
    line = (
      <Text size={13.5} weight={600} tone="redText" accessibilityRole="alert">
        {errorText(error)}
      </Text>
    );
  } else {
    const key = status === "sent" ? "resent" : emailSent ? "sent" : "notSent";
    line = (
      <Text size={13.5} tone="muted">
        {t.rich(key, { email: masked, mono })}
      </Text>
    );
  }

  return (
    <View
      testID="email-box"
      style={{
        gap: 12,
        padding: 14,
        borderRadius: th.radii.tile,
        backgroundColor: th.colors.panel2,
      }}
    >
      <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
        <View style={{ paddingTop: 2 }}>
          <Icon name="mail" size={18} strokeWidth={2.2} />
        </View>
        <View style={{ flex: 1, gap: 2 }} accessibilityLiveRegion="polite">
          <Text size={14.5} weight={700}>
            {t("title")}
          </Text>
          {line}
        </View>
      </View>
      <Button
        testID="email-resend"
        label={t("resend")}
        variant="outline"
        size="sm"
        loading={status === "sending"}
        style={
          status === "sent" ? { opacity: 0.5, alignSelf: "flex-end" } : { alignSelf: "flex-end" }
        }
        onPress={() => {
          if (!busy) void resend();
        }}
      />
    </View>
  );
}

function BuyerFooter() {
  const t = useTranslations("signup.done.buyer");
  const params = useLocalSearchParams<{ next?: string }>();
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const target = continueTarget(next);
  return (
    <Pair>
      <Button
        testID="ending-continue"
        label={t(`continue.${target.key}`)}
        size="lg"
        style={{ flex: 1 }}
        onPress={() => go(target.href)}
      />
      <Button
        testID="ending-account"
        label={t("account")}
        variant="outline"
        size="lg"
        onPress={() => go(ROUTES.home)}
      />
    </Pair>
  );
}

/* ---------------------------------------------------------------- store with a page */

function StoreEnding() {
  const t = useTranslations("signup.done.store");
  const tKinds = useTranslations("scanner.detected.kinds");
  const tApp = useTranslations("app.signup");
  const th = useTheme();
  const errorText = useErrorText();
  const { state, derived } = useSignupFlow();
  const now = useNow(60_000);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  const challenge = state.result?.storeChallenge;
  if (!challenge) return null;
  const verification = state.storeVerification;
  const status = verification.status;
  const verified = status === "verified";
  const handle = (challenge.handle ?? derived.store?.handle ?? "").replace(/^@/, "");
  const platform = isDetectedPlatform(challenge.platform)
    ? tKinds(challenge.platform)
    : challenge.platform;
  const left = Date.parse(challenge.expires_at) - now;
  const hours = Number.isFinite(left) ? Math.max(1, Math.round(left / HOUR_MS)) : null;
  const bold = (chunks: ReactNode) => (
    <Text size={15.5} weight={700}>
      {chunks}
    </Text>
  );
  const pageUrl = storePageUrl(state.fields.storeUrl);

  async function copy() {
    if (!challenge) return;
    try {
      await Clipboard.setStringAsync(challenge.code);
    } catch {
      return;
    }
    buzz("success");
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), COPIED_MS);
  }

  const failedText =
    verification.message && isProfileErrorCode(verification.message)
      ? errorText(verification.message)
      : t("failed");

  return (
    <View testID="store-ending" style={{ gap: 16 }}>
      <Text size={15.5} tone="muted">
        {handle
          ? t.rich("text", { platform, handle, b: bold, ltr: isolate })
          : t.rich("textNoHandle", { platform, b: bold })}
      </Text>

      <View
        testID="store-code"
        style={{
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 14,
          borderRadius: th.radii.tile,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: verified ? th.colors.green : th.colors.lineHi,
          backgroundColor: th.colors.input,
        }}
      >
        <Text
          face="mono"
          weight={600}
          size={34}
          lineHeight={42}
          tone={verified ? "green" : "text"}
          accessibilityLabel={`${t("codeLabel")} ${challenge.code}`}
          selectable
          style={{ letterSpacing: 2.5, textAlign: "center" }}
        >
          {challenge.code}
        </Text>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button
            testID="store-copy"
            label={copied ? t("copied") : t("copy")}
            icon={copied ? "check" : "copy"}
            variant="outline"
            size="md"
            style={{ flex: 1 }}
            onPress={() => void copy()}
          />
          {pageUrl && !verified ? (
            <Button
              testID="store-open-page"
              label={tApp("openPage")}
              icon="link"
              variant="outline"
              size="md"
              style={{ flex: 1 }}
              onPress={() => void Linking.openURL(pageUrl).catch(() => undefined)}
            />
          ) : null}
        </View>
      </View>

      {verified ? (
        <StatusBox tone="ok" icon="check" testID="store-verified">
          {handle ? t.rich("verified", { handle, ltr: isolate }) : t("verifiedNoHandle")}
        </StatusBox>
      ) : status === "pending_review" ? (
        <StatusBox tone="neutral" icon="clock" testID="store-pending">
          {t("pendingReview")}
        </StatusBox>
      ) : status === "failed" ? (
        <StatusBox tone="warn" icon="alert" testID="store-failed">
          {failedText}
        </StatusBox>
      ) : null}

      {verified || status === "pending_review" ? null : <ShotImport shot={state.shot} />}

      {hours !== null ? (
        <Text size={13} tone="muted">
          {t("footer", { hours })}
        </Text>
      ) : null}
    </View>
  );
}

function StoreFooter() {
  const t = useTranslations("signup.done.store");
  const tCommon = useTranslations("common.actions");
  const { state, actions } = useSignupFlow();
  const forward = useForwardIcon();
  const status = state.storeVerification.status;
  const checking = status === "checking";
  if (status === "verified") {
    return (
      <Button
        testID="ending-setup"
        label={t("continue")}
        iconEnd={forward}
        size="xl"
        block
        onPress={toSetup}
      />
    );
  }
  if (status === "pending_review") {
    return (
      <Button
        testID="ending-setup"
        label={t("continueHome")}
        iconEnd={forward}
        size="xl"
        block
        onPress={toSetup}
      />
    );
  }
  return (
    <Pair>
      <Button
        testID="store-verify"
        label={checking ? t("checking") : status === "failed" ? tCommon("retry") : t("verify")}
        loading={checking}
        size="lg"
        style={{ flex: 1 }}
        onPress={() => {
          if (!checking) void actions.verifyStore();
        }}
      />
      <Button
        testID="ending-later"
        label={t("later")}
        variant="outline"
        size="lg"
        onPress={toSetup}
      />
    </Pair>
  );
}

/**
 * "Pas possible ? Importez une capture de votre page": a screenshot from the phone's photos. Once
 * picked, the row shows it back (thumbnail, name, size in plain words) with "Retirer" while it
 * goes up; "Continuer" then hands it to the moderators and goes on to the set-up page.
 */
function ShotImport({ shot }: { shot: StoreShot }) {
  const t = useTranslations("signup.done.store.shot");
  const th = useTheme();
  const locale = useLocale();
  const errorText = useErrorText();
  const { actions } = useSignupFlow();

  async function pick() {
    const [asset] = await pickFiles({});
    if (asset) actions.chooseShot(asset);
  }
  async function continueWithShot() {
    if (await actions.submitShot()) toSetup();
  }

  const error = shot.error ? (
    <Text size={13} weight={600} tone="redText" accessibilityRole="alert" testID="shot-error">
      {errorText(shot.error)}
    </Text>
  ) : null;

  if (shot.status === "none") {
    return (
      <View style={{ gap: 8 }}>
        <Pressable
          testID="shot-import"
          accessibilityRole="button"
          accessibilityLabel={t("inputLabel")}
          onPress={() => void pick()}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: 14,
            paddingVertical: 12,
            borderRadius: th.radii.md,
            borderWidth: 1.5,
            borderStyle: "dashed",
            borderColor: pressed ? th.colors.text : th.colors.lineHi,
          })}
        >
          <Icon name="image" size={20} tone="muted" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text size={14} weight={700}>
              {t("title")}
            </Text>
            <Text size={12.5} tone="muted">
              {t("text")}
            </Text>
          </View>
          <View
            style={{
              height: 36,
              paddingHorizontal: 12,
              justifyContent: "center",
              borderRadius: th.radii.md,
              borderWidth: 1,
              borderColor: th.colors.lineHi,
            }}
          >
            <Text size={13.5} weight={700}>
              {t("import")}
            </Text>
          </View>
        </Pressable>
        {error}
      </View>
    );
  }

  const size = formatFileSize(shot.size, locale);
  const sizeText = t(`size.${size.unit}`, { value: size.value });
  const busy = shot.status === "uploading" || shot.status === "sending" || shot.status === "sent";
  const info =
    shot.status === "uploading"
      ? t("uploading", { size: sizeText })
      : shot.status === "ready"
        ? t("ready", { size: sizeText })
        : t("sending", { size: sizeText });

  return (
    <View style={{ gap: 8 }} testID="shot-row">
      <View
        style={{
          gap: 10,
          padding: 12,
          borderRadius: th.radii.md,
          borderWidth: 1,
          borderColor: th.colors.okLine,
          backgroundColor: th.colors.greenBg,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          {shot.previewUrl ? (
            <Image
              source={{ uri: shot.previewUrl }}
              contentFit="cover"
              accessibilityIgnoresInvertColors
              style={{
                width: 44,
                height: 44,
                borderRadius: th.radii.sm,
                borderWidth: 1,
                borderColor: th.colors.lineHi,
                backgroundColor: th.colors.input,
              }}
            />
          ) : (
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: th.radii.sm,
                backgroundColor: th.colors.input,
              }}
            />
          )}
          <View style={{ flex: 1, gap: 2 }}>
            <Text size={14} weight={700} numberOfLines={1} testID="shot-name">
              {shot.name}
            </Text>
            <Text size={12.5} tone="muted" accessibilityLiveRegion="polite">
              {info}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <Button
            testID="shot-remove"
            label={t("remove")}
            variant="ghost"
            size="sm"
            disabled={shot.status === "sending" || shot.status === "sent"}
            onPress={actions.removeShot}
          />
          <Button
            testID="shot-continue"
            label={t("continue")}
            variant="outline"
            size="sm"
            loading={shot.status === "sending" || shot.status === "sent"}
            style={busy ? { opacity: 0.6 } : undefined}
            onPress={() => {
              if (!busy) void continueWithShot();
            }}
          />
        </View>
      </View>
      {error}
    </View>
  );
}

/* ---------------------------------------------------------------- store born here */

function NativeStoreEnding() {
  const t = useTranslations("signup.done.native");
  const th = useTheme();
  const errorText = useErrorText();
  const { state } = useSignupFlow();
  const { status: resendStatus, error: resendError, resend } = useEmailResend();
  const limits = useNativeStoreLimits();
  const check = state.emailCheck;
  const verified = check.status === "verified";
  const name = state.result?.nativeStore?.name ?? state.fields.storeName.trim();
  const emailSent = !!state.result?.emailSent;
  const bold = (chunks: ReactNode) => (
    <Text size={15.5} weight={700}>
      {chunks}
    </Text>
  );
  const boldOk = (chunks: ReactNode) => (
    <Text size={14.5} weight={700}>
      {chunks}
    </Text>
  );
  // A new link was just sent (or is on its way): no second one from this screen.
  const resendBusy = resendStatus === "sending" || resendStatus === "sent";

  const notYet =
    check.status === "not_yet" || check.status === "failed"
      ? check.status === "failed" && check.error && isProfileErrorCode(check.error)
        ? errorText(check.error)
        : t("notYet")
      : null;

  return (
    <View testID="native-ending" style={{ gap: 16 }}>
      <Text size={15.5} tone="muted">
        {t.rich("text", { name, b: bold })}
      </Text>
      <View style={{ gap: 8 }}>
        <View
          testID="native-email"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: 16,
            paddingVertical: 14,
            borderRadius: th.radii.tile,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: verified ? th.colors.green : th.colors.lineHi,
            backgroundColor: th.colors.input,
          }}
        >
          <Icon name="mail" size={24} strokeWidth={1.8} tone={verified ? "green" : "text"} />
          <Text
            face="mono"
            weight={600}
            size={17}
            numberOfLines={1}
            tone={verified ? "green" : "text"}
            accessibilityLabel={`${t("emailLabel")} ${maskEmail(state.fields.email)}`}
            style={{ flex: 1 }}
          >
            {maskEmail(state.fields.email)}
          </Text>
          <Button
            testID="native-resend"
            label={resendStatus === "sent" ? t("resent") : t("resend")}
            variant="outline"
            size="sm"
            loading={resendStatus === "sending"}
            style={resendStatus === "sent" ? { opacity: 0.6 } : undefined}
            onPress={() => {
              if (!resendBusy) void resend();
            }}
          />
        </View>
        {resendStatus === "failed" && resendError ? (
          <Text size={13} weight={600} tone="redText" accessibilityRole="alert">
            {errorText(resendError)}
          </Text>
        ) : resendStatus === "idle" && !emailSent ? (
          <Text size={13} tone="muted" testID="native-not-sent">
            {t("notSent")}
          </Text>
        ) : null}
      </View>

      {verified ? (
        <StatusBox tone="ok" icon="check" testID="native-verified">
          {t.rich("verified", { name, b: boldOk })}
        </StatusBox>
      ) : notYet ? (
        <StatusBox tone="warn" icon="alert" testID="native-not-yet">
          {notYet}
        </StatusBox>
      ) : null}

      {limits ? (
        <Text size={13} tone="muted">
          {t("note", { ...limits })}
        </Text>
      ) : null}
    </View>
  );
}

function NativeFooter() {
  const t = useTranslations("signup.done.native");
  const { state, actions } = useSignupFlow();
  const forward = useForwardIcon();
  const check = state.emailCheck;
  const checking = check.status === "checking";
  if (check.status === "verified") {
    return (
      <Button
        testID="ending-setup"
        label={t("continue")}
        iconEnd={forward}
        size="xl"
        block
        onPress={toSetup}
      />
    );
  }
  return (
    <Pair>
      <Button
        testID="native-check"
        label={checking ? t("checking") : t("check")}
        loading={checking}
        size="lg"
        style={{ flex: 1 }}
        onPress={() => {
          if (!checking) void actions.checkEmail();
        }}
      />
      <Button
        testID="ending-later"
        label={t("later")}
        variant="outline"
        size="lg"
        onPress={toSetup}
      />
    </Pair>
  );
}

/** The order cap from the server's settings (read once; no note until it answers). */
function useNativeStoreLimits(): NativeStoreLimits | null {
  const [limits, setLimits] = useState<NativeStoreLimits | null>(null);
  useEffect(() => {
    let live = true;
    getNativeStoreLimits()
      .then((value) => {
        if (live) setLimits(value);
      })
      .catch(() => {
        /* the note is left out */
      });
    return () => {
      live = false;
    };
  }, []);
  return limits;
}
