/**
 * The verification window of the website (components/window/VerificationWindow.tsx), as a
 * bottom sheet: the step's kicker, the screen of the moment, and at the bottom the line that says
 * what is missing or what went wrong, "Plus tard" and the step's button. On a phone the website
 * already hides the steps column and the copy of the page, so the sheet keeps the middle column.
 *
 * `store.verification.state` drives it (`web/components/window/view.ts`); every action calls the
 * API then `refresh()`, and the new store comes back through the props. "Plus tard", the handle
 * and a tap outside call `onClose` (the lock stays); "Passer à la mise en route" calls `onDone`.
 */
import { router, type Href } from "expo-router";
import { View } from "react-native";

import { Button, Kicker, Sheet, Text } from "@/components/ui";
import { useReference } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";

import {
  useVerifyFlow,
  type VerifyFlow,
  type WindowAction,
  type WindowError,
} from "../../hooks/useVerifyFlow";
import { platformName, retryLeft } from "../../logic";
import { CODE_LENGTH } from "../../web/components/window/data";
import { useNow } from "../../web/components/window/useNow";
import { currentStep, kindOf, stepCount, type WindowView } from "../../web/components/window/view";
import { isPageReview, MODERATOR_HREF } from "../../web/data";
import type { VerificationWindowProps } from "../../web/types";
import {
  CheckingScreen,
  CodeScreen,
  DoneScreen,
  MailScreen,
  NotFoundScreen,
  StatusScreen,
  type StatusView,
} from "./screens";

export function VerifySheet(props: VerificationWindowProps) {
  const { open, onClose } = props;
  // Mounted only while open: a closed sheet keeps no timer and no poll of its own.
  if (!open) return null;
  return (
    <Sheet open={open} onClose={onClose} testID="verify-sheet">
      <VerifyContent {...props} />
    </Sheet>
  );
}

function VerifyContent({
  store,
  details,
  refresh,
  onClose,
  onDone,
  nativeLimits,
}: VerificationWindowProps) {
  const tr = useTranslations("setup.window");
  const locale = useLocale();
  const reference = useReference();
  const flow = useVerifyFlow(store, refresh);
  const kind = kindOf(store);
  const { view } = flow;
  const verification = store.verification;
  const code = verification.code ?? flow.lastCode ?? "";
  const onPage = isPageReview(verification);

  const platform = platformName(reference.data, store.profile?.platform, locale);
  const handle = store.profile?.handle ? `@${store.profile.handle}` : (store.profile?.url ?? "");
  const pageText =
    !store.profile || store.kind === "here" ? tr("slip.platformHere") : `${platform} · ${handle}`;
  const name =
    details.name.trim() ||
    store.profile?.name?.trim() ||
    store.profile?.handle?.trim() ||
    tr("fallbackName");

  const kicker =
    view === "done"
      ? tr("kickerDone")
      : tr("kickerStep", { n: currentStep(kind, view) + 1, total: stepCount(kind) });

  const { text: errorText, now } = useErrorText(flow.error, flow.maxMb);
  const hint = errorText ?? hintOf(view, flow, tr);
  const warn = Boolean(errorText) || (view === "mail" && flow.code.length < CODE_LENGTH);
  const blocked = (action: WindowAction) => isBlocked(flow.error, action, now);

  let body;
  switch (view) {
    case "code":
      body = (
        <CodeScreen
          pageText={pageText}
          platform={platform}
          pageUrl={store.profile?.url ?? null}
          code={code}
          expiresAt={verification.expires_at}
          copied={flow.copied}
          onCopy={() => void flow.copy()}
          place={flow.place}
          onPlace={flow.setPlace}
        />
      );
      break;
    case "checking":
      body = <CheckingScreen pageText={pageText} code={code} />;
      break;
    case "notfound":
      body = (
        <NotFoundScreen
          shot={flow.shot}
          sending={flow.busy === "shot"}
          progress={flow.progress}
          maxMb={flow.maxMb}
          onPick={() => void flow.pickShot()}
          onDrop={flow.dropShot}
        />
      );
      break;
    case "mail":
      body = (
        <MailScreen
          emailHint={verification.email_hint}
          name={name}
          code={flow.code}
          onCode={flow.setCode}
          onComplete={(value) => {
            if (!blocked("code")) void flow.confirmCode(value);
          }}
          checking={flow.busy === "code"}
          invalid={flow.error?.line === "email_code_invalid"}
          resent={flow.resent}
          resending={flow.busy === "resend"}
          onResend={() => {
            if (!blocked("resend")) void flow.resend();
          }}
        />
      );
      break;
    case "done":
      body = (
        <DoneScreen
          kind={kind}
          name={name}
          logoUrl={details.logo?.url}
          limits={nativeLimits ?? null}
        />
      );
      break;
    default:
      body = (
        <StatusScreen
          view={view as StatusView}
          reason={verification.refused_reason}
          challengeId={verification.state === "refused" ? verification.challenge_id : null}
          onPage={onPage}
        />
      );
  }

  return (
    <View style={{ gap: 14 }} testID={`verify-${view}`}>
      <View style={{ gap: 4 }}>
        <Kicker tone={kind === "here" ? "stepBlue" : "stepAmber"}>{kicker}</Kicker>
        <Text
          face="display"
          weight={700}
          size={21}
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
        >
          {view === "review" && onPage ? tr("titles.reviewPage") : tr(`titles.${view}`)}
        </Text>
      </View>
      {body}
      <View style={{ gap: 10, paddingTop: 4 }}>
        {hint ? (
          <Text
            size={12.5}
            tone={warn ? "warnText" : "muted"}
            accessibilityRole={errorText ? "alert" : undefined}
            testID="verify-hint"
          >
            {hint}
          </Text>
        ) : null}
        <Footer
          view={view}
          flow={flow}
          blocked={blocked}
          canRenew={Boolean(store.profile?.url)}
          onClose={onClose}
          onDone={onDone}
        />
      </View>
    </View>
  );
}

/* ---------- the buttons ---------- */

interface FooterProps {
  view: WindowView;
  flow: VerifyFlow;
  blocked: (action: WindowAction) => boolean;
  canRenew: boolean;
  onClose: () => void;
  onDone: () => void;
}

/** The step's button, then "Plus tard" while something is left to do (drawing `w.canLater`). */
function Footer({ view, flow, blocked, canRenew, onClose, onDone }: FooterProps) {
  const tr = useTranslations("setup.window");
  const later =
    view !== "checking" && view !== "done" && view !== "review" ? (
      <Button
        variant="outline"
        size="lg"
        block
        label={tr("later")}
        onPress={onClose}
        haptic={false}
      />
    ) : null;
  const busy = flow.busy !== null;

  let primary;
  switch (view) {
    case "code":
      primary = (
        <Button
          testID="verify-check"
          size="lg"
          block
          label={tr("actions.check")}
          loading={flow.busy === "check"}
          disabled={busy || blocked("check")}
          onPress={() => void flow.check()}
        />
      );
      break;
    case "checking":
      primary = <Button size="lg" block label={tr("actions.checking")} loading disabled />;
      break;
    case "notfound":
      primary = flow.shot ? (
        <Button
          testID="verify-send"
          size="lg"
          block
          label={tr("actions.send")}
          loading={flow.busy === "shot"}
          disabled={busy || blocked("shot")}
          onPress={() => void flow.sendShot()}
        />
      ) : (
        <Button
          size="lg"
          block
          label={tr("actions.retry")}
          loading={flow.busy === "check"}
          disabled={busy || blocked("check")}
          onPress={() => void flow.check()}
        />
      );
      break;
    case "mail":
      primary = (
        <Button
          testID="verify-confirm"
          size="lg"
          block
          label={tr("actions.confirm")}
          loading={flow.busy === "code"}
          disabled={flow.code.length < CODE_LENGTH || busy || blocked("code")}
          onPress={() => void flow.confirmCode()}
        />
      );
      break;
    case "done":
      primary = (
        <Button
          testID="verify-continue"
          size="lg"
          block
          label={tr("actions.continue")}
          onPress={onDone}
        />
      );
      break;
    case "review":
      primary = (
        <Button size="lg" block variant="secondary" label={tr("close")} onPress={onClose} />
      );
      break;
    case "taken":
      primary = (
        <Button
          size="lg"
          block
          label={tr("actions.moderator")}
          onPress={() => {
            onClose();
            router.push(MODERATOR_HREF as Href);
          }}
        />
      );
      break;
    default:
      primary = (
        <Button
          size="lg"
          block
          label={tr("actions.newCode")}
          loading={flow.busy === "renew"}
          disabled={!canRenew || busy || blocked("renew")}
          onPress={() => void flow.renew()}
        />
      );
  }
  return (
    <View style={{ gap: 8 }}>
      {primary}
      {later}
    </View>
  );
}

type WindowT = ReturnType<typeof useTranslations>;

/** The footer line when nothing went wrong (drawing `w.hint`). */
function hintOf(view: WindowView, flow: VerifyFlow, tr: WindowT): string {
  switch (view) {
    case "code":
    case "refused":
    case "renew":
    case "start":
      return tr("hints.code");
    case "notfound":
      return tr("hints.notfound");
    case "mail":
      return flow.code.length < CODE_LENGTH ? tr("hints.mail") : "";
    case "done":
      return tr("hints.done");
    default:
      return "";
  }
}

/* ---------- errors ---------- */

/** An action waiting out a `rate_limited` delay. */
function isBlocked(error: WindowError | null, action: WindowAction, now: number): boolean {
  return (
    error?.action === action &&
    error.line === "rate_limited" &&
    error.retryUntil !== null &&
    error.retryUntil > now
  );
}

/** The error as one line, with the time left on a rate limit, and the clock it was read with. */
function useErrorText(
  error: WindowError | null,
  maxMb: number,
): { text: string | null; now: number } {
  const tr = useTranslations("setup.window.errors");
  const counting = error?.line === "rate_limited" && error.retryUntil !== null;
  const clock = useNow(1000, counting);
  const now = Math.max(clock, error?.at ?? 0);
  if (!error) return { text: null, now };
  if (error.line === "rate_limited") {
    if (error.retryUntil === null) return { text: tr("rate_limited_later"), now };
    const left = retryLeft(error.retryUntil, now);
    if (!left) return { text: null, now };
    return { text: tr("rate_limited", { time: tr(left.unit, { n: left.n }) }), now };
  }
  if (error.line === "file_too_large") return { text: tr("file_too_large", { max: maxMb }), now };
  return { text: tr(error.line), now };
}
