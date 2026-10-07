"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Icon, Mono, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import { addRepresentative, removeRepresentative } from "../../api";
import { shortId, UUID_PATTERN, type Representative } from "../../data";
import { Ago, CopyId, ErrorLine, Label } from "../common";
import { ConfirmDialog } from "../ConfirmDialog";
import { useAccountNames } from "../hooks";

/**
 * A carrier's official accounts (they answer claims against the company): the ones the log shows,
 * add one by its phone number, remove one (confirmed). One not in the log (named before the log, or
 * by the demo seed) is removed by its account id.
 */
export function Representatives({
  carrier,
  reps,
  onChanged,
}: {
  carrier: string;
  reps: readonly Representative[];
  onChanged: () => void;
}) {
  const t = useTranslations("modSystem.carriers");
  const names = useAccountNames([...reps.map((r) => r.user_id), ...reps.map((r) => r.by)]);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<unknown>(null);
  const [byId, setById] = useState("");

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone.trim().length < 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const rep = await addRepresentative(carrier, phone.trim());
      toast.success(t("repAdded", { carrier }), { description: rep.user_id });
      setPhone("");
      refreshModCounts();
      onChanged();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    setRemoveError(null);
    try {
      await removeRepresentative(carrier, removing);
      toast.success(t("repRemoved", { carrier }), { description: removing });
      setRemoving(null);
      setById("");
      refreshModCounts();
      onChanged();
    } catch (err) {
      setRemoveError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-2" data-testid="carrier-reps">
      <Label>{t("repsK", { n: reps.length })}</Label>
      <p className="m-0 text-[12px] text-muted">{t("repsNote")}</p>
      {reps.length ? (
        <ul className="m-0 list-none divide-y divide-line2 rounded-md border border-line2 p-0">
          {reps.map((r) => (
            <li key={r.user_id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-[13px]">
              <Icon name="userCheck" size={15} className="text-muted" />
              <Link href={moderationHref("users", r.user_id)} className="font-bold text-text">
                {names[r.user_id] ?? shortId(r.user_id)}
              </Link>
              <CopyId id={r.user_id} />
              <span className="flex-1" />
              <span className="text-[12px] text-muted">
                {t("since")} <Ago at={r.since} />
                {r.by ? ` · ${names[r.by] ?? shortId(r.by)}` : ""}
              </span>
              <Button size="sm" variant="subtle" onClick={() => setRemoving(r.user_id)}>
                {t("remove")}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-[12.5px] text-muted">{t("repsNone")}</p>
      )}

      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          inputMode="tel"
          placeholder={t("repPhonePh")}
          aria-label={t("repPhone")}
          className="h-9 min-w-[200px] flex-1 rounded-md border border-line bg-input px-3 text-[13px] text-text outline-none focus:border-line-hi"
          data-testid="carrier-rep-phone"
        />
        <Button
          size="sm"
          type="submit"
          disabled={phone.trim().length < 6}
          loading={busy && !removing}
        >
          <Icon name="plus" size={14} />
          {t("addRep")}
        </Button>
      </form>
      {error ? <ErrorLine error={error} /> : null}

      <details className="text-[12.5px]">
        <summary className="cursor-pointer text-muted">{t("removeById")}</summary>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            value={byId}
            onChange={(e) => setById(e.target.value.trim())}
            placeholder={t("accountIdPh")}
            aria-label={t("accountId")}
            dir="ltr"
            className="h-9 min-w-[280px] flex-1 rounded-md border border-line bg-input px-3 font-mono text-[12.5px] text-text outline-none focus:border-line-hi"
          />
          <Button
            size="sm"
            variant="outline"
            disabled={!UUID_PATTERN.test(byId)}
            onClick={() => setRemoving(byId)}
          >
            {t("remove")}
          </Button>
        </div>
      </details>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => {
          if (!o) {
            setRemoving(null);
            setRemoveError(null);
          }
        }}
        title={t("removeTitle", { carrier })}
        text={t("removeText")}
        confirmLabel={t("remove")}
        onConfirm={() => void remove()}
        busy={busy}
        error={removeError}
        testId="carrier-rep-remove"
      >
        {removing ? <Mono className="text-[12px]">{removing}</Mono> : null}
      </ConfirmDialog>
    </section>
  );
}
