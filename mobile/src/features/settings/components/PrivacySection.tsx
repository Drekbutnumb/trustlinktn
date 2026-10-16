/**
 * Confidentialité (website: OtherSections' PrivacySection + PrivacyExtras). A buyer: what the
 * public may see of her (two profile switches, off at first) and who looked at her record. A store:
 * its number without a click, public questions, what never hides. Both: the accounts she no longer
 * wants to see, "Mes données" (one copy of everything, built by a job, downloaded on the phone),
 * and the sensitive zone (delete the account / close the store, in a sheet).
 */
import { router, type Href } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { Linking, Pressable, View } from "react-native";

import { Button, Icon, Input, Kicker, Sheet, Text, useToast } from "@/components/ui";
import { logout, useMe } from "@/lib/api";
import { apiOrigin } from "@/lib/config";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { absoluteUrl, nameMatches } from "../logic";
import {
  askDeletion,
  askExport,
  closeStore,
  getExport,
  hideAccount,
  listHidden,
  myProfile,
  reopenStore,
  saveProfileSwitches,
  startStoreClose,
  unhideAccount,
  type StoreSettings,
} from "../web/api";
import { Block, Loading, Note, Row, Toggle, useErrorText, useLoad } from "./parts";
import { storePrivacyRows, useStoreSettings } from "./StoreSections";
import { useUndo } from "./undo";
import { WhoLooked } from "./WhoLooked";

type Switches = { show_finished_orders?: boolean; show_governorate?: boolean };

export function PrivacySection({ isStore }: { isStore: boolean }) {
  return isStore ? <StorePrivacy /> : <BuyerPrivacy />;
}

function StorePrivacy() {
  const t = useTranslations("settings.privacy");
  const ts = useTranslations("settings.privacy.store");
  const { me } = useMe();
  const { s, reload, flip } = useStoreSettings();
  if (!s) return <Loading rows={5} />;
  return (
    <View style={{ gap: 14 }}>
      <Block testID="privacy-section">{storePrivacyRows(ts, s, (k) => void flip(k))}</Block>
      <Block>
        <HiddenAccounts />
        <MyData isStore />
      </Block>
      <Text size={12.5} tone="muted">
        {t("never")}
      </Text>
      <DangerZone isStore nickname={me?.nickname ?? ""} store={s} onChanged={reload} />
    </View>
  );
}

function BuyerPrivacy() {
  const t = useTranslations("settings.privacy");
  const { me } = useMe();
  const profile = useLoad(myProfile);
  type Profile = NonNullable<typeof profile.data>;
  const switchesOf = (p: unknown) =>
    ((p as { switches?: Switches } | null)?.switches ?? {}) as Switches;
  const sw: Switches | null = profile.data ? switchesOf(profile.data) : profile.error ? {} : null;
  const offerUndo = useUndo();
  const flip = async (k: keyof Switches) => {
    const before = profile.data;
    const was = !!sw?.[k];
    const next = { ...sw, [k]: !was };
    profile.setData({ ...(before ?? {}), switches: next } as unknown as Profile);
    try {
      profile.setData((await saveProfileSwitches({ [k]: next[k] })) as unknown as Profile);
      // "Annuler" saves the switch as it was
      offerUndo(async () =>
        profile.setData((await saveProfileSwitches({ [k]: was })) as unknown as Profile),
      );
    } catch {
      profile.setData(before);
    }
  };
  if (!sw) return <Loading rows={5} />;
  return (
    <View style={{ gap: 14 }}>
      <Block testID="privacy-section">
        {(["show_finished_orders", "show_governorate"] as const).map((k) => (
          <Row
            key={k}
            k={t(`${k}.k`)}
            sub={t(`${k}.sub`)}
            end={
              <Toggle
                on={!!sw[k]}
                label={t(`${k}.k`)}
                onFlip={() => void flip(k)}
                testID={`switch-${k}`}
              />
            }
          />
        ))}
        <WhoLooked nickname={me?.nickname ?? null} />
      </Block>
      <Block>
        <HiddenAccounts />
        <MyData isStore={false} />
      </Block>
      <Text size={12.5} tone="muted">
        {t("never")}
      </Text>
      <DangerZone
        isStore={false}
        nickname={me?.nickname ?? ""}
        store={null}
        onChanged={() => undefined}
      />
    </View>
  );
}

/**
 * "Comptes que vous ne voulez plus voir": their posts and comments no longer show to her. Only what
 * she reads changes: never a report, a fact or a dispute.
 */
function HiddenAccounts() {
  const t = useTranslations("settings.privacy.hidden");
  const theme = useTheme();
  const errorText = useErrorText(t("failed"));
  const { data, reload } = useLoad(listHidden);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const items = data?.items ?? [];
  const add = async () => {
    const nick = draft.trim().replace(/^@/, "");
    if (!nick) return;
    setBusy(true);
    setError(null);
    try {
      await hideAccount(nick);
      setDraft("");
      reload();
    } catch (er) {
      setError(errorText(er));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Row
      k={t("k")}
      sub={t("sub")}
      testID="hidden-accounts"
      end={
        <Text face="mono" size={12} tone="muted">
          {items.length ? t("count", { n: items.length }) : t("none")}
        </Text>
      }
    >
      {items.map((h) => (
        <View
          key={h.nickname}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            height: 34,
            paddingStart: 12,
            paddingEnd: 2,
            borderRadius: 17,
            borderWidth: 1,
            borderColor: theme.colors.line,
            backgroundColor: theme.colors.panel2,
          }}
        >
          <Text size={13} weight={700}>
            @{h.nickname}
          </Text>
          {h.name ? (
            <Text size={13} tone="muted">
              · {h.name}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("remove", { name: h.nickname })}
            hitSlop={6}
            onPress={() => void unhideAccount(h.nickname).then(reload, () => undefined)}
            style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="close" size={12} strokeWidth={3} tone="muted" />
          </Pressable>
        </View>
      ))}
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, width: "100%" }}>
        <View style={{ flex: 1 }}>
          <Input
            value={draft}
            onChangeText={(v) => {
              setDraft(v);
              setError(null);
            }}
            placeholder={t("ph")}
            accessibilityLabel={t("ph")}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={() => void add()}
            error={error}
            testID="hide-input"
          />
        </View>
        <Button
          variant="secondary"
          label={t("add")}
          loading={busy}
          disabled={!draft.trim()}
          onPress={() => void add()}
          style={{ height: 46 }}
        />
      </View>
    </Row>
  );
}

/** "Mes données": one copy of everything kept on her, built by a job, kept a few days. */
function MyData({ isStore }: { isStore: boolean }) {
  const t = useTranslations("settings.privacy.data");
  const format = useFormatter();
  const errorText = useErrorText(t("failed"));
  const { data: x, error: loadError, ready, reload } = useLoad(getExport);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const status = x?.status ?? null;
  // while the copy is being built, look again every few seconds
  useEffect(() => {
    if (status !== "queued") return;
    const id = setTimeout(reload, 4000);
    return () => clearTimeout(id);
  }, [status, x, reload]);
  const until = x?.expires_at
    ? format.dateTime(new Date(x.expires_at), {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
  const known = ready || !!loadError;
  return (
    <Row
      k={t("k")}
      sub={status === "ready" ? t("ready", { until }) : t(isStore ? "subStore" : "sub")}
      testID="my-data"
    >
      {!known ? null : status === "ready" && x?.download_url ? (
        <Button
          size="sm"
          variant="outline"
          icon="parcel"
          label={t("download")}
          testID="my-data-download"
          onPress={() => void Linking.openURL(absoluteUrl(x.download_url ?? "", apiOrigin()))}
        />
      ) : status === "queued" ? (
        <Text face="mono" size={12.5} tone="muted" testID="my-data-queued">
          {t("queued")}
        </Text>
      ) : (
        <Button
          size="sm"
          variant="outline"
          label={status === "failed" ? t("again") : t("ask")}
          loading={busy}
          testID="my-data-ask"
          onPress={async () => {
            setBusy(true);
            setError(null);
            try {
              await askExport();
              reload();
            } catch (er) {
              setError(errorText(er));
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
      {error ? <Note text={error} bad /> : null}
    </Row>
  );
}

/**
 * The sensitive zone: a buyer deletes her account (14 days to change her mind: signing in brings it
 * back; her disputes stay, without her name); a store closes (products off the Marché, the facts,
 * reviews and disputes stay; 30 days to reopen; an SMS code).
 */
function DangerZone({
  isStore,
  nickname,
  store,
  onChanged,
}: {
  isStore: boolean;
  nickname: string;
  store: StoreSettings | null;
  onChanged: () => void;
}) {
  const t = useTranslations("settings.privacy.danger");
  const format = useFormatter();
  const theme = useTheme();
  const toast = useToast();
  const errorText = useErrorText(t("failed"));
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kind = isStore ? "store" : "buyer";
  const name = isStore ? (store?.name ?? "") : nickname;
  const matches = nameMatches(typed, name);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (er) {
      setError(errorText(er));
    } finally {
      setBusy(false);
    }
  };
  const frame = (children: ReactNode) => (
    <View
      testID="danger-zone"
      style={{
        borderWidth: 1,
        borderColor: theme.colors.warnText,
        borderStyle: "dashed",
        borderRadius: theme.radii.lg,
        padding: 2,
        gap: 4,
      }}
    >
      <View style={{ paddingHorizontal: 12, paddingTop: 10 }}>
        <Kicker tone="warnText">{t("zone")}</Kicker>
      </View>
      {children}
    </View>
  );

  if (isStore && store?.status === "closed") {
    const until = store.reopen_until
      ? format.dateTime(new Date(store.reopen_until), { day: "numeric", month: "long" })
      : "";
    return frame(
      <Row k={t("closed.k")} sub={until ? t("closed.sub", { until }) : t("closed.over")}>
        {until ? (
          <Button
            size="sm"
            variant="outline"
            label={t("closed.reopen")}
            loading={busy}
            testID="reopen-store"
            onPress={() => void run(() => reopenStore().then(onChanged))}
          />
        ) : null}
        {error ? <Note text={error} bad /> : null}
      </Row>,
    );
  }

  const close = () => {
    setOpen(false);
    setTyped("");
    setPassword("");
    setChallenge(null);
    setCode("");
    setError(null);
  };
  const go = () => {
    if (!matches || busy) return;
    if (!isStore) {
      void run(async () => {
        await askDeletion(nickname, password);
        await logout().catch(() => undefined);
        close();
        router.replace("/home" as Href);
      });
    } else if (!challenge) {
      void run(async () => setChallenge((await startStoreClose()).challenge_id));
    } else {
      void run(async () => {
        await closeStore(challenge, code.trim(), typed.trim());
        close();
        toast.show(t("closed.k"));
        onChanged();
      });
    }
  };

  return frame(
    <>
      <Row k={t(`${kind}.k`)} sub={t(`${kind}.sub`)}>
        <Button
          size="sm"
          variant="outline"
          label={t(`${kind}.btn`)}
          onPress={() => setOpen(true)}
          testID="danger-open"
        />
      </Row>
      <Sheet
        open={open}
        onClose={close}
        title={t(`${kind}.k`)}
        footer={
          <View style={{ gap: 8 }}>
            <Button
              block
              size="lg"
              label={isStore && !challenge ? t("store.sendCode") : t(`${kind}.go`)}
              loading={busy}
              disabled={!matches || (!isStore && !password) || (!!challenge && !code.trim())}
              onPress={go}
              testID="danger-go"
            />
          </View>
        }
      >
        <Text size={14} tone="muted">
          {t(`${kind}.sub`)}
        </Text>
        <Input
          label={t(`${kind}.ph`)}
          value={typed}
          onChangeText={setTyped}
          placeholder={name}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!challenge}
          testID="danger-typed"
        />
        {!isStore ? (
          <Input
            label={t("buyer.password")}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            testID="danger-password"
          />
        ) : challenge ? (
          <Input
            label={t("store.code")}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={8}
            mono
            autoFocus
            style={{ fontSize: 20, letterSpacing: 6 }}
            testID="danger-code"
          />
        ) : null}
        <Note text={error} bad />
        <Text size={12.5} tone="muted">
          {t(`${kind}.note`)}
        </Text>
      </Sheet>
    </>,
  );
}
