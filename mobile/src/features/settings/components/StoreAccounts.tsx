/**
 * "Vérification de la boutique" (website: StoreAccounts; drawing settings-desktop, shop section;
 * kept by TrustLinkTN): the pages whose ownership the account proved (`GET /stores/mine`), each with
 * how long it stays verified ("Vérifiée jusqu'au …", "Revérifier" near the end or once it lapsed);
 * the pages being proved or refused (`GET /me/ownership-challenges`, "Reprendre", "Faire appel");
 * and "Ajouter un compte", which runs the same proof: a code to put on the page, then "Vérifier
 * maintenant". Phone touch: the link and the proof open in sheets; the code is copied with the
 * clipboard; when the platform hides the page, a screenshot comes from the phone's photos.
 */
import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import {
  Button,
  Card,
  Icon,
  Input,
  Kicker,
  OutlineChip,
  Presence,
  Sheet,
  Text,
} from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { pickFiles, toUploadSource } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { useTheme } from "@/theme";

import { pageHost, pageLinkOk } from "../logic";
import {
  checkOwnership,
  myStores,
  myVerifications,
  readOwnership,
  sendOwnershipScreenshot,
  startOwnership,
  type MyStore,
  type MyVerification,
  type Ownership,
} from "../web/api";
import { CHECK_RESULTS, REVERIFY_DAYS } from "../web/data";
import { openAttempts, verificationState } from "../web/rules";
import { AppealSheet } from "./AppealSheet";
import { Locked, useErrorText, useLoad } from "./parts";

/** How often, and how many times, a running page check is read again (the website's numbers). */
const POLL_MS = 2500;
const POLL_MAX = 12;

export function StoreAccounts() {
  const t = useTranslations("settings.accounts");
  const format = useFormatter();
  const theme = useTheme();
  const words = useLookupWords();
  const stores = useLoad(myStores);
  const attempts = useLoad(myVerifications);
  // one sheet: the page's link first ("Ajouter un compte"), then its proof; "Revérifier" and
  // "Reprendre" open it on the proof (two sheets one after the other would cross on the phone)
  const [flow, setFlow] = useState<{ challenge: Ownership | null; name: string } | null>(null);
  const [appealing, setAppealing] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const errorText = useErrorText(t("failed"));
  // the guide "Premiers pas" lights the pages elsewhere up ("Reliez vos pages", "Vos autres pages")
  const anchor = useGuideAnchor("store-accounts");
  const reload = () => {
    stores.reload();
    attempts.reload();
  };
  const mine: MyStore[] = stores.data ?? [];
  const native = mine.some((s) => s.verification_kind === "native");
  const verifiedUrls = mine.filter((s) => s.active).map((s) => s.store.url);
  const open: MyVerification[] = openAttempts(attempts.data ?? [], verifiedUrls);
  const platform = (code: string) => words.named("platforms", code);
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { day: "numeric", month: "long", year: "numeric" });

  const start = async (url: string, name: string) => {
    setError(null);
    try {
      const r = await startOwnership(url);
      setFlow({ challenge: r.challenge, name });
      reload();
    } catch (er) {
      setError(errorText(er));
    }
  };

  return (
    <View
      {...anchor}
      style={{ paddingHorizontal: 14, paddingVertical: 13, gap: 10 }}
      testID="store-accounts"
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Kicker tone="text" header>
            {t("k")}
          </Kicker>
        </View>
        <Locked label={t("kept")} />
      </View>

      {mine.map((s) => {
        const state = verificationState(s, now, REVERIFY_DAYS);
        const name = s.verification_kind === "native" ? t("here") : platform(s.store.platform);
        const late = state === "lapsed" || state === "soon";
        return (
          <Card key={s.profile_id} testID="store-account" style={{ gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <ChainTile />
              <View style={{ flex: 1, gap: 1 }}>
                <Text weight={700} size={14.5}>
                  {name}
                </Text>
                <Text size={12.5} tone="muted" numberOfLines={1}>
                  {s.store.handle ? `@${s.store.handle.replace(/^@/, "")}` : s.store.url}
                </Text>
              </View>
              <OutlineChip
                tone={state === "lapsed" ? "warnText" : "green"}
                label={t(`state.${state}`)}
              />
            </View>
            <Text size={12.5} tone={late ? "warnText" : "muted"} testID="store-account-until">
              {state === "native"
                ? t("never")
                : state === "lapsed"
                  ? s.valid_until
                    ? t("lapsedOn", { date: day(s.valid_until) })
                    : t("lapsed")
                  : s.valid_until
                    ? t("until", { date: day(s.valid_until) })
                    : t("since", { date: day(s.verified_since) })}
            </Text>
            {s.verification_kind === "social" ? (
              <View style={{ flexDirection: "row" }}>
                <Button
                  size="sm"
                  variant={late ? "primary" : "outline"}
                  icon="refresh"
                  label={t("reverify")}
                  onPress={() => void start(s.store.url, name)}
                  testID="reverify"
                />
              </View>
            ) : null}
          </Card>
        );
      })}

      {open.map((a) => {
        const name = platform(a.store.platform);
        const refused = a.status === "rejected";
        return (
          <View
            key={a.id}
            testID="store-attempt"
            style={{
              gap: 8,
              padding: 14,
              borderRadius: theme.radii.lg,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: theme.colors.lineHi,
              backgroundColor: theme.colors.panel,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <ChainTile />
              <View style={{ flex: 1, gap: 1 }}>
                <Text weight={700} size={14.5}>
                  {name}
                </Text>
                <Text size={12.5} tone="muted" numberOfLines={1}>
                  {a.store.url}
                </Text>
              </View>
              <OutlineChip
                tone={refused ? "warnText" : "blue"}
                label={t(
                  `attempt.${refused ? "rejected" : a.status === "pending_review" ? "review" : "pending"}`,
                )}
              />
            </View>
            {refused && a.decision_reason ? (
              <Text size={13} tone="muted">
                {t("reason", { reason: a.decision_reason })}
              </Text>
            ) : null}
            {refused && a.appeal_id ? (
              <Text size={12.5} tone="muted">
                {t("appealed")}
              </Text>
            ) : null}
            {a.status === "pending" || (refused && a.appealable) ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {a.status === "pending" ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    label={t("resume")}
                    onPress={() => setFlow({ challenge: a, name })}
                  />
                ) : null}
                {refused && a.appealable ? (
                  <Button
                    size="sm"
                    variant="outline"
                    icon="scale"
                    label={t("appeal")}
                    onPress={() => setAppealing({ id: a.id, name })}
                    testID="attempt-appeal"
                  />
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}

      <Button
        variant="outline"
        block
        icon="plus"
        label={t(native ? "addPage" : "add")}
        onPress={() => {
          setError(null);
          setFlow({ challenge: null, name: "" });
        }}
        testID="account-add"
      />
      {error ? (
        <Text size={13} tone="warnText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <Presence open={!!flow}>
        {flow ? (
          <OwnershipSheet
            key={flow.challenge?.id ?? "new"}
            challenge={flow.challenge}
            name={flow.name}
            addTitle={t(native ? "addPage" : "add")}
            onClose={() => setFlow(null)}
            onChanged={reload}
          />
        ) : null}
      </Presence>
      <AppealSheet
        target="ownership_rejection"
        id={appealing?.id ?? null}
        title={appealing?.name ?? ""}
        onClose={() => setAppealing(null)}
        onDone={() => {
          setAppealing(null);
          reload();
        }}
      />
    </View>
  );
}

function ChainTile() {
  const theme = useTheme();
  return (
    <View
      style={{
        width: 34,
        height: 34,
        borderRadius: theme.radii.md,
        backgroundColor: theme.colors.panel2,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name="chain" size={15} tone="muted" />
    </View>
  );
}

/**
 * One proof: "Ajouter un compte" starts with the page's link ("Prouver que c'est à moi"); then the
 * code to put on the page, "Vérifier maintenant" (a job reads the page; the answer is read again
 * until it comes), and when the platform hides the page, a screenshot of the bio for a moderator.
 */
function OwnershipSheet({
  challenge: first,
  name: firstName,
  addTitle,
  onClose,
  onChanged,
}: {
  /** null: the link is asked first. */
  challenge: Ownership | null;
  name: string;
  addTitle: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [proof, setProof] = useState<{ challenge: Ownership; name: string } | null>(
    first ? { challenge: first, name: firstName } : null,
  );
  if (!proof) {
    return (
      <LinkStep
        title={addTitle}
        onClose={onClose}
        onStarted={(challenge, name) => {
          setProof({ challenge, name });
          onChanged();
        }}
      />
    );
  }
  return (
    <ProofStep
      challenge={proof.challenge}
      name={proof.name}
      onClose={onClose}
      onChanged={onChanged}
    />
  );
}

/** "Ajouter un compte": the page's link, then "Prouver que c'est à moi". */
function LinkStep({
  title,
  onClose,
  onStarted,
}: {
  title: string;
  onClose: () => void;
  onStarted: (challenge: Ownership, name: string) => void;
}) {
  const t = useTranslations("settings.accounts");
  const errorText = useErrorText(t("failed"));
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = pageLinkOk(draft);
  const prove = async () => {
    if (!ok || busy) return;
    const url = draft.trim();
    setBusy(true);
    setError(null);
    try {
      const r = await startOwnership(url);
      onStarted(r.challenge, pageHost(url));
    } catch (er) {
      setError(errorText(er));
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      testID="account-add-sheet"
      footer={
        <Button
          block
          size="lg"
          label={t("prove")}
          loading={busy}
          disabled={!ok}
          onPress={() => void prove()}
          testID="account-prove"
        />
      }
    >
      <Input
        label={t("linkLabel")}
        value={draft}
        onChangeText={setDraft}
        placeholder={t("linkPh")}
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        error={error}
        hint={t("proveNote")}
        onSubmitEditing={() => void prove()}
        testID="account-link"
      />
    </Sheet>
  );
}

function ProofStep({
  challenge: first,
  name,
  onClose,
  onChanged,
}: {
  challenge: Ownership;
  name: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations("settings.accounts.flow");
  const format = useFormatter();
  const theme = useTheme();
  const errorText = useErrorText(t("failed"));
  const [c, setC] = useState<Ownership>(first);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      let now = await checkOwnership(c.id);
      setC(now);
      for (let i = 0; i < POLL_MAX && alive.current && now.status === "checking"; i += 1) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        now = await readOwnership(c.id);
        if (alive.current) setC(now);
      }
      onChanged();
    } catch (er) {
      setError(errorText(er));
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const screenshot = async () => {
    const picked = (await pickFiles())[0];
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      const source = await toUploadSource(picked);
      // the website's call takes a browser File; the phone's picked file is the same kind of Blob
      const next = await sendOwnershipScreenshot(c.id, source as unknown as File);
      if (alive.current) setC(next);
      onChanged();
    } catch (er) {
      setError(errorText(er));
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const result = c.last_check_result;
  const knownResult = (CHECK_RESULTS as readonly string[]).includes(result ?? "");
  const verified = c.status === "verified";
  const review = c.status === "pending_review";
  const footer =
    verified || review ? (
      <Button block size="lg" variant="outline" label={t("close")} onPress={onClose} />
    ) : (
      <View style={{ gap: 8 }}>
        {result === "blocked" ? (
          <Button
            block
            size="lg"
            variant="outline"
            icon="picture"
            label={t("screenshot")}
            disabled={busy}
            onPress={() => void screenshot()}
            testID="ownership-screenshot"
          />
        ) : null}
        <Button
          block
          size="lg"
          label={busy ? t("checking") : t("check")}
          loading={busy}
          onPress={() => void check()}
          testID="ownership-check"
        />
      </View>
    );

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("title", { name })}
      testID="ownership-flow"
      footer={footer}
    >
      {verified ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name="check" size={16} tone="green" strokeWidth={2.6} />
          <Text weight={700} size={15} tone="green" style={{ flex: 1 }}>
            {t("done")}
          </Text>
        </View>
      ) : review ? (
        <Text size={14} tone="muted">
          {c.method === "bio_code" ? t("results.code_in_page_body") : t("review")}
        </Text>
      ) : (
        <View style={{ gap: 12 }} accessibilityLiveRegion="polite">
          <Text size={14} tone="muted" lineHeight={20}>
            {t("how")}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                flex: 1,
                height: 52,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: theme.colors.lineHi,
                backgroundColor: theme.colors.input,
              }}
            >
              <Text
                face="mono"
                weight={700}
                size={20}
                style={{ letterSpacing: 2.4 }}
                selectable
                testID="ownership-code"
              >
                {c.code}
              </Text>
            </View>
            <Button
              variant="outline"
              icon={copied ? "check" : "copy"}
              label={copied ? t("copied") : t("copy")}
              haptic={false}
              onPress={() =>
                void Clipboard.setStringAsync(c.code).then(
                  () => setCopied(true),
                  () => undefined,
                )
              }
            />
          </View>
          <Text size={12.5} tone="muted">
            {t("valid", {
              date: format.dateTime(new Date(c.expires_at), {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              }),
            })}
          </Text>
          {result && !busy ? (
            <Text
              size={13.5}
              lineHeight={19}
              tone={result === "code_found" ? "green" : "warnText"}
              testID="ownership-result"
            >
              {knownResult ? t(`results.${result as (typeof CHECK_RESULTS)[number]}`) : result}
            </Text>
          ) : null}
        </View>
      )}
      {error ? (
        <Text size={13} tone="warnText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}
