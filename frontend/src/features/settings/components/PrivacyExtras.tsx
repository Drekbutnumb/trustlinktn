"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { useRouter } from "@/i18n";
import { logout } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

import {
  askDeletion,
  askExport,
  closeStore,
  getExport,
  hideAccount,
  listHidden,
  reopenStore,
  startStoreClose,
  unhideAccount,
  type DataExport,
  type HiddenAccounts,
  type StoreSettings,
} from "../api";
import { SettingRow, useErrorText } from "./parts";

/**
 * "Comptes que vous ne voulez plus voir" (ACC-7): their posts and comments no longer show to her.
 * Only what she reads changes: never a report, a fact or a dispute.
 */
export function HiddenAccountsBlock() {
  const t = useTranslations("settings.privacy.hidden");
  const errorText = useErrorText(t("failed"));
  const [data, setData] = useState<HiddenAccounts | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    listHidden(c.signal).then(setData, () => undefined);
    return () => c.abort();
  }, [tick]);
  const items = data?.items ?? [];
  return (
    <div className="px-5 py-3.5" data-testid="hidden-accounts">
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-0 flex-1">
          <strong className="block text-[14px]">{t("k")}</strong>
          <span className="text-[12.5px] text-muted">{t("sub")}</span>
        </span>
        <span className="font-mono text-[11.5px] text-muted">
          {items.length ? t("count", { n: items.length }) : t("none")}
        </span>
      </div>
      {items.length ? (
        <ul className="m-0 mt-2.5 flex list-none flex-wrap gap-1.5 p-0">
          {items.map((h) => (
            <li
              key={h.nickname}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-panel2 ps-3 pe-1 text-[12.5px] font-bold"
            >
              @{h.nickname}
              {h.name ? <span className="font-normal text-muted">· {h.name}</span> : null}
              <button
                type="button"
                aria-label={t("remove", { name: h.nickname })}
                title={t("remove", { name: h.nickname })}
                className="grid size-6 place-items-center rounded-full border-0 bg-transparent text-muted hover:text-text"
                onClick={() =>
                  void unhideAccount(h.nickname).then(
                    () => setTick((n) => n + 1),
                    () => undefined,
                  )
                }
              >
                <Icon name="close" size={11} strokeWidth={3} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="mt-2.5 flex flex-wrap items-center gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const nick = draft.trim().replace(/^@/, "");
          if (!nick) return;
          setError(null);
          try {
            await hideAccount(nick);
            setDraft("");
            setTick((n) => n + 1);
          } catch (er) {
            setError(errorText(er));
          }
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t("ph")}
          aria-label={t("ph")}
          className="h-9 w-56 rounded-md border border-line bg-input px-3 text-[13px] text-text"
          data-testid="hide-input"
        />
        <Button type="submit" variant="secondary" size="sm" disabled={!draft.trim()}>
          {t("add")}
        </Button>
        {error ? (
          <span role="alert" className="text-[12.5px] text-warn-text">
            {error}
          </span>
        ) : null}
      </form>
    </div>
  );
}

/** "Mes données" (ACC-7): one copy of everything kept on her, built by a job, kept 72 hours. */
export function MyDataRow({ isStore }: { isStore: boolean }) {
  const t = useTranslations("settings.privacy.data");
  const format = useFormatter();
  const errorText = useErrorText(t("failed"));
  const [x, setX] = useState<DataExport | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const status = x?.status ?? null;
  useEffect(() => {
    const c = new AbortController();
    getExport(c.signal).then(setX, () => setX(null));
    return () => c.abort();
  }, [tick]);
  // while the copy is being built, look again every few seconds
  useEffect(() => {
    if (status !== "queued") return;
    const id = window.setTimeout(() => setTick((n) => n + 1), 4000);
    return () => window.clearTimeout(id);
  }, [status, tick]);
  const until = x?.expires_at
    ? format.dateTime(new Date(x.expires_at), {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
  return (
    <SettingRow
      k={t("k")}
      sub={status === "ready" ? t("ready", { until }) : t(isStore ? "subStore" : "sub")}
      testId="my-data"
    >
      {status === "ready" && x?.download_url ? (
        <a
          href={x.download_url}
          className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-line-hi px-3 text-[12.5px] font-bold text-text no-underline"
          data-testid="my-data-download"
        >
          <Icon name="parcel" size={13} />
          {t("download")}
        </a>
      ) : status === "queued" ? (
        <span className="font-mono text-[12px] text-muted" data-testid="my-data-queued">
          {t("queued")}
        </span>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          disabled={x === undefined}
          data-testid="my-data-ask"
          onClick={async () => {
            setError(null);
            try {
              await askExport();
              setTick((n) => n + 1);
            } catch (er) {
              setError(errorText(er));
            }
          }}
        >
          {status === "failed" ? t("again") : t("ask")}
        </Button>
      )}
      {error ? (
        <span role="alert" className="basis-full text-end text-[12.5px] text-warn-text">
          {error}
        </span>
      ) : null}
    </SettingRow>
  );
}

/**
 * The sensitive zone: a buyer deletes her account (14 days to change her mind: signing in brings it
 * back; her disputes stay, without her name); a store closes (products off the Marché, the facts,
 * reviews and disputes stay; 30 days to reopen; an SMS code).
 */
export function DangerZone({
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
  const router = useRouter();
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
  const matches =
    typed.trim().replace(/^@/, "").toLowerCase().replace(/\s+/g, "") ===
    name.replace(/^@/, "").toLowerCase().replace(/\s+/g, "");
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

  if (isStore && store?.status === "closed") {
    const until = store.reopen_until
      ? format.dateTime(new Date(store.reopen_until), { day: "numeric", month: "long" })
      : "";
    return (
      <div className="border-t border-warn-text/40 px-5 py-4" data-testid="danger-zone">
        <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-warn-text uppercase">
          {t("zone")}
        </p>
        <SettingRow k={t("closed.k")} sub={until ? t("closed.sub", { until }) : t("closed.over")}>
          {until ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void run(() => reopenStore().then(onChanged))}
              data-testid="reopen-store"
            >
              {t("closed.reopen")}
            </Button>
          ) : null}
        </SettingRow>
        {error ? (
          <p role="alert" className="m-0 px-5 text-[12.5px] text-warn-text">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="border-t border-warn-text/40 px-5 py-4" data-testid="danger-zone">
      <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-warn-text uppercase">
        {t("zone")}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <span className="min-w-0 flex-1">
          <strong className="block text-[14px]">{t(`${kind}.k`)}</strong>
          <span className="text-[12.5px] text-muted">{t(`${kind}.sub`)}</span>
        </span>
        <Button
          variant="secondary"
          size="sm"
          className="border-warn-text text-warn-text"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setTyped("");
            setPassword("");
            setChallenge(null);
            setCode("");
            setError(null);
          }}
          data-testid="danger-open"
        >
          {t(`${kind}.btn`)}
        </Button>
      </div>
      {open ? (
        <form
          className="mt-3 flex flex-col gap-2.5 rounded-md border border-warn-text/40 bg-input p-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!matches || busy) return;
            if (!isStore) {
              void run(async () => {
                await askDeletion(nickname, password);
                await logout().catch(() => undefined);
                router.push(ROUTES.landing);
              });
            } else if (!challenge) {
              void run(async () => setChallenge((await startStoreClose()).challenge_id));
            } else {
              void run(async () => {
                await closeStore(challenge, code.trim(), typed.trim());
                setOpen(false);
                onChanged();
              });
            }
          }}
        >
          <label className="flex flex-col gap-1 text-[12.5px] font-bold">
            {t(`${kind}.ph`)}
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={name}
              className="h-9 rounded-md border border-line bg-panel px-3 text-[13px] font-normal text-text"
              data-testid="danger-typed"
            />
          </label>
          {!isStore ? (
            <label className="flex flex-col gap-1 text-[12.5px] font-bold">
              {t("buyer.password")}
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-9 rounded-md border border-line bg-panel px-3 text-[13px] font-normal text-text"
                data-testid="danger-password"
              />
            </label>
          ) : challenge ? (
            <label className="flex flex-col gap-1 text-[12.5px] font-bold">
              {t("store.code")}
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="h-9 w-40 rounded-md border border-line bg-panel px-3 font-mono text-[14px] font-normal tracking-[0.3em] text-text"
                data-testid="danger-code"
              />
            </label>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              size="sm"
              disabled={
                !matches || busy || (!isStore && !password) || (!!challenge && !code.trim())
              }
              data-testid="danger-go"
            >
              {isStore && !challenge ? t("store.sendCode") : t(`${kind}.go`)}
            </Button>
            <span className="text-[12px] text-muted">{t(`${kind}.note`)}</span>
          </div>
          {error ? (
            <p role="alert" className="m-0 text-[12.5px] text-warn-text">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}
