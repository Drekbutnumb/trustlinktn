"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import {
  addAddress,
  listAddresses,
  makeDefault,
  removeAddress,
  saveDeliveryNote,
  storeReference,
  updateAddress,
  type Addresses,
} from "../api";
import { NOTE_CHOICES } from "../data";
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

/** Livraison: her addresses as parcel labels, a second number, the word for the delivery person. */
export function DeliverySection() {
  const t = useTranslations("settings.delivery");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const [data, setData] = useState<Addresses | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const offerUndo = useUndo();
  const [tick, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const c = new AbortController();
    listAddresses(c.signal).then(setData, () => undefined);
    return () => c.abort();
  }, [tick]);
  const reload = () => setTick((n) => n + 1);
  const items = ((data as { items?: Addr[] } | null)?.items ?? []) as Addr[];
  const note = (data as { default_note?: string | null } | null)?.default_note ?? null;
  const say = (e: unknown) =>
    setError(
      e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed"),
    );
  const govName = (a: Addr) => {
    const n = a.governorate?.name;
    return typeof n === "string" ? n : (n?.[locale] ?? n?.fr ?? a.governorate?.code ?? "");
  };
  return (
    <div data-testid="delivery-section">
      <div className="px-5 pt-4">
        <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("k")}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3 max-[700px]:grid-cols-1">
          {items.map((a) =>
            editing === a.id ? (
              <AddressForm
                key={a.id}
                initial={a}
                onDone={() => {
                  setEditing(null);
                  reload();
                }}
                onError={say}
              />
            ) : (
              <article
                key={a.id}
                className={cn(
                  "relative rounded-lg border bg-panel p-4",
                  a.is_default ? "border-green" : "border-line",
                )}
                data-testid="address"
              >
                <div className="flex items-center gap-2">
                  <span className="flex-1 font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                    {t("labelK")}
                  </span>
                  {a.is_default ? (
                    <span className="-rotate-2 rounded-sm border border-green px-1.5 font-mono text-[10px] font-bold text-green uppercase">
                      {t("default")}
                    </span>
                  ) : null}
                </div>
                <strong className="mt-1 block font-display text-[17px]">
                  {a.label || t("noLabel")}
                </strong>
                <span className="block text-[12.5px] font-bold">{a.recipient}</span>
                <span className="block text-[12.5px] text-muted">
                  {a.address}
                  {a.city ? `, ${a.city}` : ""}
                </span>
                <span className="mt-1 block font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
                  {govName(a)}
                </span>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setAdding(false);
                      setEditing(a.id);
                    }}
                    data-testid="address-edit"
                  >
                    {t("edit")}
                  </Button>
                  {!a.is_default ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void makeDefault(a.id).then(reload, say)}
                    >
                      {t("makeDefault")}
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void removeAddress(a.id).then(reload, say)}
                  >
                    {t("remove")}
                  </Button>
                </div>
              </article>
            ),
          )}
          {adding ? (
            <AddressForm
              onDone={() => {
                setAdding(false);
                reload();
              }}
              onError={say}
            />
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="grid min-h-36 place-items-center rounded-lg border border-dashed border-line-hi bg-transparent text-[13px] font-bold text-text hover:border-text"
              data-testid="address-add"
            >
              <span className="flex flex-col items-center gap-1">
                <Icon name="plus" size={16} />
                {t("add")}
              </span>
            </button>
          )}
        </div>
        {error ? (
          <p className="m-0 mt-2 text-[12.5px] text-red-text" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line2 px-5 py-4">
        <span className="min-w-0 flex-1">
          <strong className="block text-[14px]">{t("note.k")}</strong>
          <span className="text-[12.5px] text-muted">{t("note.sub")}</span>
        </span>
        <span
          className="inline-flex rounded-md border border-line p-[3px]"
          role="radiogroup"
          aria-label={t("note.k")}
        >
          {NOTE_CHOICES.map((c) => {
            const value = c === "none" ? null : t(`note.values.${c}`);
            // the saved word is the sentence, or its short name ("Appeler avant") as typed elsewhere
            const saved = note?.trim() || null;
            const on =
              value === null ? saved === null : saved === value || saved === t(`note.choices.${c}`);
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() =>
                  void saveDeliveryNote(value).then(() => {
                    reload();
                    if (!on) {
                      offerUndo(() => saveDeliveryNote(note).then(reload));
                    }
                  }, say)
                }
                className={cn(
                  "h-8 rounded-sm border-0 px-3 text-[12.5px] font-bold",
                  on ? "bg-text text-bg" : "bg-transparent text-text",
                )}
              >
                {t(`note.choices.${c}`)}
              </button>
            );
          })}
        </span>
      </div>
    </div>
  );
}

/** A new address, or `initial` changed ("Modifier": only what changed is sent). */
function AddressForm({
  initial,
  onDone,
  onError,
}: {
  initial?: Addr;
  onDone: () => void;
  onError: (e: unknown) => void;
}) {
  const t = useTranslations("settings.delivery.form");
  const locale = useLocale();
  const [govs, setGovs] = useState<{ code: string; name: Record<string, string> }[]>([]);
  useEffect(() => {
    const c = new AbortController();
    storeReference(c.signal).then(
      (r) =>
        setGovs(
          (r as { governorates?: { code: string; name: Record<string, string> }[] }).governorates ??
            [],
        ),
      () => undefined,
    );
    return () => c.abort();
  }, []);
  const start = {
    label: initial?.label ?? "",
    governorate_code: initial?.governorate?.code ?? "sfax",
    city: initial?.city ?? "",
    address: initial?.address ?? "",
    recipient: initial?.recipient ?? "",
    phone2: initial?.phone2 ?? "",
  };
  const [f, setF] = useState(start);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });
  return (
    <form
      className="flex flex-col gap-2 rounded-lg border border-line-hi bg-panel p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          if (initial) {
            const changed = (k: keyof typeof f) => f[k].trim() !== start[k].trim();
            const body: Parameters<typeof updateAddress>[1] = {};
            if (changed("label")) body.label = f.label.trim() || null;
            if (changed("governorate_code")) body.governorate_code = f.governorate_code;
            if (changed("city")) body.city = f.city.trim() || null;
            if (changed("address")) body.address = f.address.trim();
            if (changed("recipient")) body.recipient = f.recipient.trim();
            if (changed("phone2")) body.phone2 = f.phone2.trim() || null;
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
        } catch (er) {
          onError(er);
        }
      }}
      data-testid={initial ? "address-edit-form" : "address-form"}
    >
      {(["label", "recipient", "address", "city", "phone2"] as const).map((k) => (
        <label key={k} className="block">
          <span className="text-[12px] font-bold">{t(k)}</span>
          <input
            value={f[k]}
            onChange={set(k)}
            required={k === "address" || k === "recipient"}
            className="mt-1 h-9 w-full rounded-md border border-line bg-input px-3 text-[13.5px] text-text outline-none"
          />
        </label>
      ))}
      <label className="block">
        <span className="text-[12px] font-bold">{t("governorate")}</span>
        <select
          value={f.governorate_code}
          onChange={set("governorate_code")}
          className="mt-1 h-9 w-full rounded-md border border-line bg-input px-2 text-[13.5px] text-text"
        >
          {govs.map((g) => (
            <option key={g.code} value={g.code}>
              {g.name?.[locale] ?? g.name?.fr ?? g.code}
            </option>
          ))}
        </select>
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={!f.address || !f.recipient}>
          {t("save")}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}
