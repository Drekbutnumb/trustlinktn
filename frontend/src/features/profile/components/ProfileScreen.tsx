"use client";

import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState, type CSSProperties } from "react";

import { Icon } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { useRouter } from "@/i18n";
import { ApiError, useMe } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { storeHref } from "@/lib/routes";
import { useNarrow } from "@/lib/use-narrow";
import { cn } from "@/lib/utils";

import {
  myProfile,
  myRecord,
  publicProfile,
  recordViews,
  saveProfile,
  type MyProfile,
  type PublicProfile,
  type Record_,
  type RecordView,
} from "../api";
import { BIO_MAX, EYES, TINTS, type Eye } from "../data";
import { showsRecord, tintOf } from "../rules";
import styles from "./Profile.module.css";
import { ProfileSide } from "./ProfileSide";
import { ProfileTabs } from "./ProfileTabs";
import { RecordCard } from "./RecordCard";

/**
 * A member's profile (docs/design/profile-desktop.dc.html; build map ACC-1, ACC-2), reached by its
 * nickname only (people are never listed). Its owner sees her record and can borrow the public's
 * eyes or a store's; a visitor sees the public profile; a store sees the record only inside a
 * confirmed order with her (`?order=<id>`), watermarked and logged. A store's nickname leads to
 * its page.
 */
export function ProfileScreen({ nickname }: { nickname: string }) {
  const t = useTranslations("profile");
  const params = useSearchParams();
  const router = useRouter();
  const { me } = useMe();
  const orderId = params.get("order");
  const isMe = !!me?.nickname && me.nickname.toLowerCase() === nickname.toLowerCase();
  const [pub, setPub] = useState<PublicProfile | null>(null);
  const [mine, setMine] = useState<MyProfile | null>(null);
  const [record, setRecord] = useState<Record_ | null>(null);
  const [views, setViews] = useState<RecordView[]>([]);
  const [missing, setMissing] = useState(false);
  const [eye, setEye] = useState<Eye>("me");

  // Read once the session is back: a store's view inside an order needs its token.
  const auth = useAuth();
  const ready = !auth.isRestoring;
  const signedIn = auth.isSignedIn;

  useEffect(() => {
    if (!ready) return;
    const c = new AbortController();
    publicProfile(nickname, orderId, c.signal).then(
      (p) => {
        if ("kind" in p && p.kind === "store") {
          if (p.slug) router.replace(storeHref(p.slug));
          else setMissing(true);
        } else setPub(p as PublicProfile);
      },
      (e: unknown) => {
        if (!c.signal.aborted && e instanceof ApiError) setMissing(true);
      },
    );
    return () => c.abort();
  }, [nickname, orderId, router, ready, signedIn]);

  useEffect(() => {
    if (!isMe) return;
    const c = new AbortController();
    myProfile(c.signal).then(setMine, () => undefined);
    myRecord(c.signal).then(setRecord, () => undefined);
    recordViews(c.signal).then(
      (v) => setViews(v.items),
      () => undefined,
    );
    return () => c.abort();
  }, [isMe]);

  if (missing)
    return (
      <AppPage title={t("title")} narrow>
        <div
          className="rounded-lg border border-dashed border-line p-8 text-center"
          data-testid="profile-missing"
        >
          <p className="m-0 font-bold">{t("missing")}</p>
        </div>
      </AppPage>
    );
  if (!pub) return <AppPage title={t("title")} titleHidden />;

  const p = pub as PublicProfile & {
    record?: Record_ | null;
    order?: { id: string; reference: string; status: string } | null;
    watermark?: string | null;
  };
  const view: Eye = isMe ? eye : p.record ? "store" : "public";
  const rec = isMe ? record : (p.record ?? null);
  return (
    <Profile
      p={p}
      isMe={isMe}
      eye={view}
      onEye={setEye}
      mine={mine}
      onSaved={setMine}
      record={rec}
      views={views}
      storeOrder={p.order ?? null}
      watermark={p.watermark ?? null}
    />
  );
}

function Profile({
  p,
  isMe,
  eye,
  onEye,
  mine,
  onSaved,
  record,
  views,
  storeOrder,
  watermark,
}: {
  p: PublicProfile;
  isMe: boolean;
  eye: Eye;
  onEye: (e: Eye) => void;
  mine: MyProfile | null;
  onSaved: (m: MyProfile) => void;
  record: Record_ | null;
  views: RecordView[];
  storeOrder: { id: string; reference: string; status: string } | null;
  watermark: string | null;
}) {
  const t = useTranslations("profile");
  const format = useFormatter();
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [copied, setCopied] = useState(false);
  const source = isMe && mine ? mine : p;
  const tint = tintOf((source as { tint_code?: string | null }).tint_code);
  const nick = `@${p.nickname}`;
  const since = p.member_since
    ? format.dateTime(new Date(`${p.member_since.slice(0, 7)}-15T12:00:00`), {
        month: "long",
        year: "numeric",
      })
    : null;
  const gov = (
    p.shown as { governorate?: { name?: Record<string, string> | string } | null } | null
  )?.governorate;
  const editing = isMe && eye === "me" && edit;
  const narrow = useNarrow(700);
  const record_ = showsRecord(eye, isMe, !!record) ? record : null;
  const counts = p.counts as { posts?: number; reviews?: number; communities?: number };
  // The page's own bar: in the title row, or on top of the page on a phone.
  const bar = isMe ? (
    <span className="flex flex-wrap items-center gap-2">
      <span
        role="group"
        aria-label={t("eyesAria")}
        className="inline-flex rounded-tile border border-line bg-panel p-[3px]"
      >
        {EYES.map((e) => (
          <button
            key={e.key}
            type="button"
            aria-pressed={eye === e.key}
            onClick={() => {
              onEye(e.key);
              setEdit(false);
            }}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md border-0 px-2.5 text-[12.5px] font-bold",
              eye === e.key ? "bg-panel2 text-text" : "bg-transparent text-muted",
            )}
            data-testid={`eye-${e.key}`}
          >
            <Icon name={e.icon} size={13} />
            {t(`eyes.${e.key}`)}
          </button>
        ))}
      </span>
      <button
        type="button"
        aria-pressed={editing}
        onClick={() => {
          onEye("me");
          setEdit((x) => !x);
        }}
        className="inline-flex h-[38px] items-center gap-[7px] rounded-tile border border-line bg-transparent px-[13px] text-[13px] font-bold text-text"
        data-testid="profile-edit"
      >
        <Icon name="pencil" size={14} />
        {t(editing ? "editDone" : "edit")}
      </button>
    </span>
  ) : (
    <span className="font-mono text-[12.5px] text-muted">
      trustlinktn.tn/<strong className="text-text">{nick}</strong>
    </span>
  );
  return (
    <AppPage
      title={nick}
      titleHidden
      titleLead={
        <button
          type="button"
          onClick={() => router.back()}
          aria-label={t("back")}
          className="grid size-10 shrink-0 place-items-center rounded-tile border border-line bg-transparent text-text"
        >
          <Icon name="arrowLeft" size={17} />
        </button>
      }
      titleExtra={narrow ? null : bar}
    >
      <div
        className="flex flex-col gap-5"
        style={
          { "--st": `var(--tint-${tint}-deep)`, "--st-hi": `var(--tint-${tint})` } as CSSProperties
        }
        data-testid="profile"
      >
        {narrow ? bar : null}
        <section aria-label={nick}>
          <div className={styles.band}>
            <span className={styles.eyeBadge}>
              <Icon name={EYES.find((e) => e.key === eye)?.icon ?? "user"} size={13} />
              {t(`eyeBadge.${isMe ? eye : record_ ? "storeOrder" : "visitor"}`, {
                ref: storeOrder?.reference ?? "",
              })}
            </span>
          </div>
          <div className={styles.id}>
            <div className={styles.avatar} aria-hidden>
              {p.nickname.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 pt-[54px] max-[820px]:pt-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="m-0 font-display text-[32px] font-bold tracking-[-0.02em]">
                  {nick}
                </h1>
                <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line px-2.5 text-[12px] font-bold">
                  <Icon name="check" size={13} strokeWidth={3} className="text-green" />
                  {t("phoneConfirmed")}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5 font-mono text-[12px] text-muted">
                <span>{t("kindBuyer")}</span>
                {since ? (
                  <>
                    <span>·</span>
                    <span>{t("since", { date: since })}</span>
                  </>
                ) : null}
                {gov ? (
                  <>
                    <span>·</span>
                    <span>{typeof gov.name === "string" ? gov.name : (gov.name?.fr ?? "")}</span>
                  </>
                ) : null}
              </div>
            </div>
            <div className="col-start-3 row-span-2 row-start-1 flex flex-col items-end gap-3 pt-14 max-[820px]:col-start-1 max-[820px]:row-span-1 max-[820px]:row-start-auto max-[820px]:items-start max-[820px]:pt-1.5">
              <div className="flex gap-5">
                {(["posts", "reviews", "communities"] as const).map((k) => (
                  <div key={k} className="text-center">
                    <strong className="block font-display text-[22px]">{counts[k] ?? 0}</strong>
                    <span className="text-[11.5px] text-muted">{t(`counts.${k}`)}</span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(window.location.href.split("?")[0] ?? "");
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex h-[42px] items-center gap-[7px] rounded-tile border border-line bg-transparent px-3.5 text-[13.5px] font-bold text-text"
              >
                <Icon name="share" size={15} />
                {t(copied ? "copied" : "share")}
              </button>
            </div>
            <div className="col-start-2 max-[820px]:col-start-1">
              {editing ? (
                <EditBox mine={mine} onSaved={onSaved} />
              ) : (
                <>
                  {(source as { bio?: string | null }).bio ? (
                    <p className="m-0 max-w-[560px] text-[14.5px] leading-relaxed">
                      {(source as { bio?: string | null }).bio}
                    </p>
                  ) : isMe ? (
                    <p className="m-0 text-[13.5px] text-muted">{t("noBio")}</p>
                  ) : null}
                  {(p.confirmed as { email?: boolean } | null)?.email ? (
                    <span className="mt-2.5 inline-flex h-7 items-center gap-1.5 rounded-full border border-line px-2.5 text-[12px] font-bold">
                      <Icon name="check" size={12} />
                      {t("emailConfirmed")}
                    </span>
                  ) : null}
                </>
              )}
            </div>
          </div>
          {isMe && eye !== "me" ? (
            <div className={styles.note} data-testid="eye-note">
              <span className="flex-1">{t(`eyeNote.${eye}`)}</span>
              <button
                type="button"
                onClick={() => onEye("me")}
                className="border-0 bg-transparent p-0 text-[13px] font-bold text-text underline"
              >
                {t("backToMe")}
              </button>
            </div>
          ) : null}
        </section>

        {record_ ? (
          <RecordCard
            record={record_}
            eye={eye}
            isMe={isMe}
            watermark={eye === "store" ? (watermark ?? t("watermarkSample")) : null}
          />
        ) : (
          <PublicStrip p={p} />
        )}

        <div className="grid grid-cols-[minmax(0,1fr)_336px] gap-6 max-[1180px]:grid-cols-1">
          <ProfileTabs nickname={p.nickname} counts={counts} />
          <ProfileSide
            eye={eye}
            isMe={isMe}
            mine={mine}
            onSaved={onSaved}
            views={views}
            storeOrder={record_ && !isMe ? storeOrder : null}
          />
        </div>
      </div>
    </AppPage>
  );
}

function PublicStrip({ p }: { p: PublicProfile }) {
  const t = useTranslations("profile");
  const shown = p.shown as { finished_orders?: number | null } | null;
  const counts = p.counts as { reviews?: number };
  const items: {
    key: string;
    icon: "check" | "clock" | "star" | "deal" | "orders";
    text: string;
    ok?: boolean;
  }[] = [
    { key: "phone", icon: "check", text: t("strip.phone"), ok: true },
    { key: "reviews", icon: "star", text: t("strip.reviews", { n: counts.reviews ?? 0 }) },
    {
      key: "useful",
      icon: "deal",
      text: t("strip.useful", { n: (p as { useful_received?: number }).useful_received ?? 0 }),
    },
  ];
  if (shown?.finished_orders != null)
    items.push({
      key: "finished",
      icon: "orders",
      text: t("strip.finished", { n: shown.finished_orders }),
    });
  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-lg border border-line-hi bg-panel px-4 py-3"
      data-testid="public-strip"
    >
      {items.map((i) => (
        <span
          key={i.key}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-[12.5px] font-bold"
        >
          <Icon name={i.icon} size={13} className={i.ok ? "text-green" : "text-muted"} />
          {i.text}
        </span>
      ))}
    </div>
  );
}

function EditBox({ mine, onSaved }: { mine: MyProfile | null; onSaved: (m: MyProfile) => void }) {
  const t = useTranslations("profile");
  const errors = useTranslations("errors.codes");
  const [bio, setBio] = useState(mine?.bio ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const tint = tintOf(mine?.tint_code);
  const save = async (body: Parameters<typeof saveProfile>[0]) => {
    setError(null);
    try {
      onSaved(await saveProfile(body));
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
    } catch (e) {
      setError(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("saveFailed"),
      );
    }
  };
  return (
    <div className="flex max-w-[560px] flex-col gap-3" data-testid="profile-editor">
      <label className="block">
        <span className="flex items-center font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          <span className="flex-1">{t("editBio")}</span>
          <span>
            {bio.length} / {BIO_MAX}
          </span>
        </span>
        <textarea
          value={bio}
          maxLength={BIO_MAX}
          rows={2}
          onChange={(e) => setBio(e.target.value)}
          onBlur={() => void save({ bio: bio.trim() || null })}
          className="mt-1.5 w-full rounded-md border border-line bg-input px-3 py-2 text-[14px] text-text outline-none focus:border-line-hi"
          data-testid="profile-bio"
        />
      </label>
      <div>
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("editTint")}
        </span>
        <div className="mt-1.5 flex gap-2" role="radiogroup" aria-label={t("editTint")}>
          {TINTS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={tint === k}
              aria-label={t(`tints.${k}`)}
              onClick={() => void save({ tint_code: k })}
              className={cn(
                "size-[26px] rounded-full border-2 p-0",
                tint === k
                  ? "border-text shadow-[inset_0_0_0_2px_var(--bg)]"
                  : "border-transparent",
              )}
              style={{
                background: `linear-gradient(135deg, var(--tint-${k}), var(--tint-${k}-deep))`,
              }}
            />
          ))}
        </div>
      </div>
      <p
        className={cn("m-0 text-[12px]", error ? "text-red-text" : "text-muted")}
        role={error ? "alert" : "status"}
      >
        {error ?? (saved ? t("saved") : t("editNote"))}
      </p>
    </div>
  );
}
