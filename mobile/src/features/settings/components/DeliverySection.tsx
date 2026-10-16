/**
 * Livraison (buyer; website: DeliverySection): her addresses as parcel labels (the default one
 * stamped), each one changed with "Modifier" (only what changed is sent), a second number for the
 * delivery person, and the word added to every order ("Annuler" for five seconds). Phone touch:
 * "Ajouter une adresse" is the screen's main action at the bottom; a new or changed address opens
 * a sheet with the 24 governorates as pills.
 */
import { useState } from "react";
import { Pressable, View } from "react-native";

import {
  Button,
  Card,
  EmptyState,
  Input,
  Kicker,
  Label,
  Presence,
  Segmented,
  Sheet,
  Text,
  tick,
  useToast,
} from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { addressChanges, addressStart, labelIn, noteChoiceOf } from "../logic";
import {
  addAddress,
  listAddresses,
  makeDefault,
  removeAddress,
  saveDeliveryNote,
  storeReference,
  updateAddress,
} from "../web/api";
import { NOTE_CHOICES } from "../web/data";
import { Fact, Loading, Row, useErrorText, useLoad } from "./parts";
import { useUndo } from "./undo";

type Addr = {
  id: string;
  label?: string | null;
  governorate?: { code: string; name?: Record<string, string> | string } | null;
  city?: string | null;
  address?: string;
  recipient?: string;
  phone2?: string | null;
  is_default?: boolean;
};

export function DeliverySection({
  adding,
  onAdding,
}: {
  adding: boolean;
  onAdding: (open: boolean) => void;
}) {
  const t = useTranslations("settings.delivery");
  const theme = useTheme();
  const locale = useLocale();
  const toast = useToast();
  const errorText = useErrorText(t("failed"));
  const offerUndo = useUndo();
  const { data, reload } = useLoad(listAddresses);
  const [editing, setEditing] = useState<Addr | null>(null);
  const say = (e: unknown) => toast.show(errorText(e), "error");
  if (!data) return <Loading rows={4} />;
  const items = ((data as { items?: Addr[] }).items ?? []) as Addr[];
  const note = (data as { default_note?: string | null }).default_note ?? null;
  const valueOf = (c: (typeof NOTE_CHOICES)[number]) =>
    c === "none" ? null : t(`note.values.${c}`);
  const choice = noteChoiceOf(note, NOTE_CHOICES, valueOf);

  return (
    <View style={{ gap: 14 }} testID="delivery-section">
      <Kicker tone="muted">{t("k")}</Kicker>
      {items.length === 0 ? (
        <Card>
          <EmptyState icon="mapPin" title={t("add")} />
        </Card>
      ) : null}
      {items.map((a) => (
        <View
          key={a.id}
          testID="address"
          style={{
            borderWidth: 1,
            borderColor: a.is_default ? theme.colors.green : theme.colors.line,
            borderRadius: theme.radii.lg,
            backgroundColor: theme.colors.panel,
            padding: 14,
            gap: 3,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Kicker tone="muted">{t("labelK")}</Kicker>
            </View>
            {a.is_default ? <Fact tone="green" label={t("default")} stamp /> : null}
          </View>
          <Text face="display" weight={700} size={17}>
            {a.label || t("noLabel")}
          </Text>
          <Text size={13.5} weight={700}>
            {a.recipient}
          </Text>
          <Text size={13.5} tone="muted">
            {a.address}
            {a.city ? `, ${a.city}` : ""}
          </Text>
          {a.phone2 ? (
            <Text face="mono" size={12.5} tone="muted">
              {a.phone2}
            </Text>
          ) : null}
          <Text caps size={10.5} tone="muted">
            {labelIn(a.governorate?.name, locale) || a.governorate?.code || ""}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            <Button
              variant="secondary"
              size="sm"
              icon="pencil"
              label={t("edit")}
              onPress={() => setEditing(a)}
              testID="address-edit"
            />
            {!a.is_default ? (
              <Button
                variant="secondary"
                size="sm"
                label={t("makeDefault")}
                onPress={() => void makeDefault(a.id).then(reload, say)}
              />
            ) : null}
            <Button
              variant="subtle"
              size="sm"
              label={t("remove")}
              onPress={() => void removeAddress(a.id).then(reload, say)}
            />
          </View>
        </View>
      ))}

      <Card padded={false}>
        <Row k={t("note.k")} sub={t("note.sub")}>
          <Segmented
            options={NOTE_CHOICES.map((c) => ({ id: c, label: t(`note.choices.${c}`) }))}
            value={choice ?? "none"}
            onChange={(c) => {
              if (c === (choice ?? "none")) return;
              tick();
              void saveDeliveryNote(valueOf(c)).then(() => {
                reload();
                // "Annuler" puts the word from before back
                offerUndo(() => saveDeliveryNote(note).then(reload));
              }, say);
            }}
          />
        </Row>
      </Card>

      {/* one sheet at a time: a new address, or the one being changed */}
      <Presence open={adding || !!editing}>
        {adding || editing ? (
          <AddressSheet
            key={editing?.id ?? "new"}
            initial={adding ? undefined : (editing ?? undefined)}
            onClose={() => {
              onAdding(false);
              setEditing(null);
            }}
            onDone={() => {
              onAdding(false);
              setEditing(null);
              reload();
            }}
          />
        ) : null}
      </Presence>
    </View>
  );
}

/** A new address, or `initial` changed ("Modifier": only what changed is sent). */
function AddressSheet({
  initial,
  onClose,
  onDone,
}: {
  initial?: Addr;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("settings.delivery.form");
  const td = useTranslations("settings.delivery");
  const theme = useTheme();
  const locale = useLocale();
  const errorText = useErrorText(td("failed"));
  const ref = useLoad(storeReference);
  const govs =
    (ref.data as { governorates?: { code: string; name: Record<string, string> }[] } | null)
      ?.governorates ?? [];
  const [start] = useState(() => addressStart(initial));
  const [f, setF] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (initial) {
        const body = addressChanges(start, f);
        if (Object.keys(body).length) await updateAddress(initial.id, body);
      } else {
        await addAddress({
          label: f.label || undefined,
          governorate_code: f.governorate_code,
          city: f.city || undefined,
          address: f.address,
          recipient: f.recipient,
          phone2: f.phone2 || undefined,
        });
      }
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const close = onClose;
  return (
    <Sheet
      open
      onClose={close}
      title={initial ? td("edit") : td("add")}
      testID={initial ? "address-edit-form" : "address-form"}
      footer={
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button variant="outline" size="lg" label={t("cancel")} onPress={close} haptic={false} />
          <Button
            size="lg"
            label={t("save")}
            loading={busy}
            disabled={!f.address.trim() || !f.recipient.trim()}
            onPress={() => void submit()}
            style={{ flex: 1 }}
          />
        </View>
      }
    >
      <Input label={t("label")} value={f.label} onChangeText={set("label")} />
      <Input
        label={t("recipient")}
        value={f.recipient}
        onChangeText={set("recipient")}
        autoComplete="name"
      />
      <Input
        label={t("address")}
        value={f.address}
        onChangeText={set("address")}
        autoComplete="street-address"
      />
      <Input label={t("city")} value={f.city} onChangeText={set("city")} />
      <Input
        label={t("phone2")}
        value={f.phone2}
        onChangeText={set("phone2")}
        keyboardType="phone-pad"
        mono
      />
      <View style={{ gap: 8 }}>
        <Label>{t("governorate")}</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {govs.map((g) => {
            const on = f.governorate_code === g.code;
            return (
              <Pressable
                key={g.code}
                accessibilityRole="radio"
                aria-checked={on}
                onPress={() => {
                  tick();
                  set("governorate_code")(g.code);
                }}
                // 36 px high pills; the touch reaches 44 px
                hitSlop={{ top: 4, bottom: 4 }}
                style={{
                  minHeight: 36,
                  paddingHorizontal: 12,
                  justifyContent: "center",
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: on ? theme.colors.text : theme.colors.line,
                  backgroundColor: on ? theme.colors.text : "transparent",
                }}
              >
                <Text size={13} weight={700} tone={on ? "bg" : "text"}>
                  {labelIn(g.name, locale) || g.code}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {error ? (
        <Text size={13} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}
