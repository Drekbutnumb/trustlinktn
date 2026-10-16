import { router, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { Seal } from "@/components/brand";
import { Button, Card, Text } from "@/components/ui";
import { isApiError, useMe } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { ROUTES, settingsHref } from "@/lib/routes";

import { signInHref } from "../logic";
import { resendEmailLink, verifyEmailLink } from "../web/api";
import { RESEND_ERRORS } from "../web/data";
import { useOnce } from "../web/hooks/useOnce";
import { emailFailure, errorWord } from "../web/rules";
import { LinkShell, Loading, Notice } from "./parts";

type Resend = "idle" | "busy" | "sent" | (typeof RESEND_ERRORS)[number] | "failed";

/**
 * `/verify-email?token=` (api map 4.0, the website's VerifyEmailScreen): the confirmation e-mail's
 * link. The token is posted once (`POST /auth/email/verify`, no sign-in); opening the link again
 * after it worked answers success too. A used, expired or replaced link offers a new one (signed
 * in) or the sign-in. When the confirmation verified the account's store born here, the screen
 * says so and leads to "Mise en route" (the footer).
 */
export function VerifyEmailScreen({ token }: { token: string | null }) {
  const t = useTranslations("publicLinks.email");
  const result = useOnce(token, verifyEmailLink);
  const { isSignedIn, reload } = useMe();

  // A store verified by this link: the menus read `/me.verified_store`.
  const reloaded = useRef(false);
  const verifiedStore = result.status === "done" && result.data.native_store_verified;
  useEffect(() => {
    if (!verifiedStore || !isSignedIn || reloaded.current) return;
    reloaded.current = true;
    void reload().catch(() => undefined);
  }, [verifiedStore, isSignedIn, reload]);

  if (token === null)
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="mail" title={t("missingTitle")} testID="verify-email">
        <Text size={15} lineHeight={22} tone="muted">
          {t("missingText")}
        </Text>
        <NewLink />
      </LinkShell>
    );

  if (result.status === "loading")
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="mail" title={t("checking")} testID="verify-email">
        <Loading />
      </LinkShell>
    );

  if (result.status === "failed") {
    const failure = emailFailure(result.error);
    if (failure === "invalid")
      return (
        <LinkShell
          eyebrow={t("eyebrow")}
          icon="mail"
          title={t("invalidTitle")}
          testID="verify-email"
        >
          <Text size={15} lineHeight={22} tone="muted" testID="email-invalid">
            {t("invalidText")}
          </Text>
          <NewLink />
        </LinkShell>
      );
    return (
      <LinkShell eyebrow={t("eyebrow")} icon="mail" title={t("failedTitle")} testID="verify-email">
        <FailedLine failure={failure} onRetry={result.reload} />
      </LinkShell>
    );
  }

  const store = result.data.native_store_verified;
  return (
    <LinkShell
      eyebrow={t("eyebrow")}
      icon="mail"
      title={t("doneTitle")}
      footer={
        store ? (
          <Button
            label={t("toSetup")}
            size="lg"
            block
            onPress={() =>
              router.replace((isSignedIn ? ROUTES.setup : signInHref(ROUTES.setup)) as Href)
            }
            testID="email-to-setup"
          />
        ) : (
          <Button
            label={isSignedIn ? t("toHome") : t("toSignIn")}
            variant="outline"
            size="lg"
            block
            onPress={() => router.replace((isSignedIn ? ROUTES.home : ROUTES.signIn) as Href)}
            testID="email-next"
          />
        )
      }
      testID="verify-email"
    >
      <Notice tone="ok" testID="email-confirmed">
        {t("doneText")}
      </Notice>
      {store ? (
        <Card testID="email-store-verified">
          <View style={{ alignItems: "center", gap: 14, paddingVertical: 6 }}>
            <Seal size={92} text={t("seal")} tone="green" />
            <Text face="display" weight={700} size={19} lineHeight={24} align="center">
              {t("storeTitle")}
            </Text>
            <Text size={14} lineHeight={21} tone="muted" align="center">
              {t("storeText")}
            </Text>
          </View>
        </Card>
      ) : null}
    </LinkShell>
  );
}

function FailedLine({
  failure,
  onRetry,
}: {
  failure: "network_error" | "failed";
  onRetry: () => void;
}) {
  const common = useTranslations("publicLinks.common");
  return (
    <View style={{ gap: 16 }} testID="email-failed">
      <Notice tone="bad">{common(failure)}</Notice>
      <Button
        label={common("retry")}
        icon="refresh"
        variant="outline"
        size="lg"
        block
        onPress={onRetry}
        testID="email-retry"
      />
    </View>
  );
}

/** "Envoyer un nouveau lien" (signed in), else the sign-in that comes back here. */
function NewLink() {
  const t = useTranslations("publicLinks.email");
  const { isSignedIn } = useMe();
  const [state, setState] = useState<Resend>("idle");

  if (!isSignedIn)
    return (
      <View style={{ gap: 12 }}>
        <Text size={14} tone="textSoft">
          {t("signInToResend")}
        </Text>
        <Button
          label={t("toSignIn")}
          variant="outline"
          size="lg"
          block
          onPress={() => router.replace(signInHref(ROUTES.verifyEmail) as Href)}
          testID="email-sign-in"
        />
      </View>
    );

  return (
    <View style={{ gap: 12 }}>
      {state === "sent" ? (
        <Notice tone="ok" testID="email-sent">
          {t("sent")}
        </Notice>
      ) : state === "idle" || state === "busy" ? null : (
        <Notice
          tone={state === "email_already_verified" ? "ok" : "bad"}
          testID="email-resend-error"
        >
          {t(`resendErrors.${state}`)}
        </Notice>
      )}
      {state === "no_email" ? (
        <Button
          label={t("toSettings")}
          variant="outline"
          size="lg"
          block
          onPress={() => router.push(settingsHref("account") as Href)}
          testID="email-to-settings"
        />
      ) : state === "email_already_verified" ? null : (
        <Button
          label={t("resend")}
          variant={state === "sent" ? "outline" : "primary"}
          size="lg"
          block
          loading={state === "busy"}
          disabled={state === "busy"}
          onPress={async () => {
            setState("busy");
            try {
              await resendEmailLink();
              setState("sent");
            } catch (e) {
              setState(isApiError(e) ? errorWord(e, RESEND_ERRORS) : "failed");
            }
          }}
          testID="email-resend"
        />
      )}
    </View>
  );
}
