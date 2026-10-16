/**
 * A store's own settings (website: StoreSections; build map ACC-8): "Boutique" (the business number
 * changed by an SMS code to the new one, or taken off, the name that needs a new verification, its
 * verified accounts and their proofs, what it sells, the pause, its page, "L'enseigne et le
 * magasin"), "Vente et livraison" (pick-up, its own delivery), its privacy rows and the morning
 * summary. Saved switch by switch, with "Annuler" for five seconds.
 */
import { useCallback, useState } from "react";
import { View } from "react-native";

import { Button, Input, Presence, Sheet, Text, useToast } from "@/components/ui";
import { api, unwrap } from "@/lib/api";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { dashboardHref, ROUTES, storeHref } from "@/lib/routes";

import { labelIn } from "../logic";
import {
  getStoreSettings,
  pauseStore,
  removeBusinessPhone,
  resumeStore,
  saveStoreSettings,
  type StoreSettings,
} from "../web/api";
import { IdentitySheet } from "./IdentityEditor";
import { StoreAccounts } from "./StoreAccounts";
import { useUndo } from "./undo";
import {
  Block,
  GoLink,
  Loading,
  Locked,
  Note,
  Row,
  Toggle,
  useErrorText,
  useLoad,
  Value,
} from "./parts";

type Switch =
  "show_phone_without_click" | "public_questions" | "daily_summary" | "pickup" | "own_delivery";

/**
 * The store's own settings, loaded once per section, saved switch by switch (back on failure;
 * "Annuler" for five seconds saves the switch as it was).
 */
export function useStoreSettings() {
  const { data: s, setData, reload } = useLoad(getStoreSettings);
  const offerUndo = useUndo();
  const flip = useCallback(
    async (k: Switch) => {
      if (!s) return;
      const before = s;
      setData({ ...s, [k]: !s[k] });
      try {
        setData(await saveStoreSettings({ [k]: !before[k] }));
        offerUndo(async () => setData(await saveStoreSettings({ [k]: !!before[k] })));
      } catch {
        setData(before);
      }
    },
    [s, setData, offerUndo],
  );
  return { s, reload, flip };
}

export function ShopSection() {
  const t = useTranslations("settings.shop");
  const format = useFormatter();
  const locale = useLocale();
  const { s, reload } = useStoreSettings();
  const errorText = useErrorText(t("failed"));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [numberOpen, setNumberOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [identity, setIdentity] = useState(false);
  if (!s) return <Loading rows={6} />;
  const paused = s.status === "paused";
  const sells = s.sells ?? [];
  return (
    <View style={{ gap: 14 }}>
      <Block testID="shop-section">
        <Row k={t("number.k")} sub={t("number.sub")} testID="business-number">
          <Value>{s.business_phone ?? t("number.none")}</Value>
          <View style={{ flex: 1 }} />
          <Button
            size="sm"
            variant="outline"
            label={t("number.change")}
            onPress={() => setNumberOpen(true)}
          />
          {s.business_phone ? (
            <Button
              size="sm"
              variant="subtle"
              label={t("numberRemove.go")}
              onPress={() => setRemoving(true)}
              testID="business-number-remove"
            />
          ) : null}
        </Row>
        <Row
          k={t("name.k")}
          sub={t("name.sub", { name: s.name ?? "" })}
          end={<Locked label={t("name.lock")} />}
        />
        <Row
          k={t("verified.k")}
          sub={t(s.verification_kind === "native" ? "verified.here" : "verified.social")}
        />
        <StoreAccounts />
        <Row
          k={t("sells.k")}
          sub={
            sells.length ? sells.map((c) => labelIn(c.name, locale)).join(" · ") : t("sells.none")
          }
        >
          <GoLink label={t("sells.go")} href={dashboardHref("products")} />
        </Row>
        <Row
          k={t("pause.k")}
          sub={
            paused
              ? t("pause.on", {
                  since: s.paused_at
                    ? format.dateTime(new Date(s.paused_at), { day: "numeric", month: "short" })
                    : "",
                })
              : t("pause.off")
          }
          testID="pause-row"
          end={
            <Toggle
              on={paused}
              label={t("pause.k")}
              disabled={busy || (s.status !== "open" && s.status !== "paused")}
              testID="pause-switch"
              onFlip={async () => {
                setBusy(true);
                setError(null);
                try {
                  await (paused ? resumeStore() : pauseStore());
                  reload();
                } catch (er) {
                  setError(errorText(er));
                } finally {
                  setBusy(false);
                }
              }}
            />
          }
        >
          {error ? <Note text={error} bad /> : null}
        </Row>
        <Row k={t("page.k")} sub={t("page.sub")}>
          {s.slug ? <GoLink label={t("page.go")} href={storeHref(s.slug)} /> : null}
        </Row>
        <Row k={t("rules.k")} sub={t("rules.sub")}>
          <GoLink label={t("rules.go")} href={ROUTES.dashboard} />
        </Row>
        <Row k={t("identity.k")} sub={t("identity.sub")}>
          <Button
            size="sm"
            variant="outline"
            label={t("identity.open")}
            icon="pencil"
            onPress={() => setIdentity(true)}
            testID="identity-open"
          />
        </Row>
      </Block>
      <BusinessNumberSheet
        open={numberOpen}
        profileId={s.profile_id}
        onClose={() => setNumberOpen(false)}
        onDone={() => {
          setNumberOpen(false);
          reload();
        }}
      />
      <Presence open={removing && !!s.business_phone}>
        {removing && s.business_phone ? (
          <RemoveNumberSheet
            profileId={s.profile_id}
            phone={s.business_phone}
            onClose={() => setRemoving(false)}
            onDone={() => {
              setRemoving(false);
              reload();
            }}
          />
        ) : null}
      </Presence>
      <IdentitySheet open={identity} onClose={() => setIdentity(false)} />
    </View>
  );
}

/** "Retirer ce numéro": asks first; the number stops showing on its page (kept in history). */
function RemoveNumberSheet({
  profileId,
  phone,
  onClose,
  onDone,
}: {
  profileId: string;
  phone: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("settings.shop.numberRemove");
  const tn = useTranslations("settings.shop.number");
  const errorText = useErrorText(tn("failed"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await removeBusinessPhone(profileId);
      onDone();
    } catch (er) {
      setError(errorText(er));
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={t("go")}
      testID="business-number-confirm"
      footer={
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button variant="outline" size="lg" label={t("no")} onPress={onClose} haptic={false} />
          <Button
            size="lg"
            label={t("yes")}
            loading={busy}
            onPress={() => void remove()}
            style={{ flex: 1 }}
            testID="business-number-remove-yes"
          />
        </View>
      }
    >
      <Text size={14.5} lineHeight={21}>
        {t("confirm", { phone })}
      </Text>
      <Note text={error} bad />
    </Sheet>
  );
}

/** "Numéro professionnel": shown on its page; a new one is confirmed by an SMS code sent to it. */
function BusinessNumberSheet({
  open,
  profileId,
  onClose,
  onDone,
}: {
  open: boolean;
  profileId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("settings.shop.number");
  const tAccount = useTranslations("settings.account");
  const toast = useToast();
  const errorText = useErrorText(t("failed"));
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reset = () => {
    setPhone("");
    setSent(false);
    setCode("");
    setError(null);
  };
  const submit = async () => {
    setBusy(true);
    setError(null);
    const path = { params: { path: { profile_id: profileId } } };
    try {
      if (!sent) {
        await unwrap(
          api.POST("/api/v1/stores/{profile_id}/business-phone/start", {
            ...path,
            body: { phone: phone.trim() },
          }),
        );
        setSent(true);
      } else {
        await unwrap(
          api.POST("/api/v1/stores/{profile_id}/business-phone/verify", {
            ...path,
            body: { phone: phone.trim(), code: code.trim() },
          }),
        );
        reset();
        toast.show(tAccount("saved"), "success");
        onDone();
      }
    } catch (er) {
      setError(errorText(er));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title={t("k")}
      footer={
        <Button
          block
          size="lg"
          label={sent ? t("confirm") : t("send")}
          loading={busy}
          disabled={sent ? !code.trim() : !phone.trim()}
          onPress={() => void submit()}
        />
      }
    >
      <Input
        label={t("new")}
        value={phone}
        onChangeText={setPhone}
        editable={!sent}
        keyboardType="phone-pad"
        placeholder="+216 71 555 000"
        mono
        autoFocus
        error={sent ? null : error}
      />
      {sent ? (
        <Input
          label={t("code")}
          value={code}
          onChangeText={setCode}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={8}
          mono
          autoFocus
          error={error}
          style={{ fontSize: 20, letterSpacing: 6 }}
        />
      ) : null}
      <Text size={12.5} tone="muted">
        {t("hint")}
      </Text>
    </Sheet>
  );
}

/** "Vente et livraison": pick-up at the shop and its own delivery; the rest is set in "Ma boutique". */
export function SellingSection() {
  const t = useTranslations("settings.selling");
  const { s, flip } = useStoreSettings();
  if (!s) return <Loading rows={3} />;
  return (
    <Block testID="selling-section">
      {(["pickup", "own_delivery"] as const).map((k) => (
        <Row
          key={k}
          k={t(`${k}.k`)}
          sub={t(`${k}.sub`)}
          end={
            <Toggle
              on={!!s[k]}
              label={t(`${k}.k`)}
              onFlip={() => void flip(k)}
              testID={`switch-${k}`}
            />
          }
        />
      ))}
      <Row k={t("dashboard.k")} sub={t("dashboard.sub")}>
        <GoLink label={t("dashboard.go")} href={dashboardHref("settings")} />
      </Row>
    </Block>
  );
}

/** A store's privacy lines: its number without a click, public questions, what never hides. */
export function storePrivacyRows(
  t: (key: string) => string,
  s: StoreSettings | null,
  onFlip: (k: Switch) => void,
) {
  return [
    ...(["show_phone_without_click", "public_questions"] as const).map((k) => (
      <Row
        key={k}
        k={t(`${k}.k`)}
        sub={t(`${k}.sub`)}
        end={
          <Toggle
            on={!!s?.[k]}
            label={t(`${k}.k`)}
            disabled={!s}
            onFlip={() => onFlip(k)}
            testID={`switch-${k}`}
          />
        }
      />
    )),
    <Row
      key="facts"
      k={t("facts.k")}
      sub={t("facts.sub")}
      end={<Locked label={t("facts.lock")} />}
    />,
    <Row
      key="followers"
      k={t("followers.k")}
      sub={t("followers.sub")}
      end={<Locked label={t("followers.lock")} />}
    />,
  ];
}

/** "Un résumé chaque matin" (store, Notifications): at 8 h, orders to confirm, questions, low stock. */
export function DailySummaryRow() {
  const t = useTranslations("settings.notifications.daily");
  const { s, flip } = useStoreSettings();
  return (
    <Row
      k={t("k")}
      sub={t("sub")}
      testID="daily-summary"
      end={
        <Toggle
          on={!!s?.daily_summary}
          label={t("k")}
          disabled={!s}
          onFlip={() => void flip("daily_summary")}
        />
      }
    />
  );
}
