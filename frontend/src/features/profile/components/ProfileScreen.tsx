"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { usePresence } from "@/components/motion";
import { Icon, toast, useDismiss } from "@/components/ui";
import { AppPage, useTicketWindow } from "@/features/shell";
import { Link, useRouter, useFormatter } from "@/i18n";
import { ApiError, useMe } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { profileHref, settingsHref, storeHref } from "@/lib/routes";
import { useNarrow } from "@/lib/use-narrow";
import { cn } from "@/lib/utils";

import {
  hideAccount,
  myProfile,
  myRecord,
  mySettings,
  nicknameAvailable,
  publicProfile,
  recordViews,
  saveNickname,
  saveProfile,
  unhideAccount,
  type MyProfile,
  type PublicProfile,
  type Record_,
  type RecordView,
} from "../api";
import { BIO_MAX, EYES, NICK_MAX, TINTS, type Eye } from "../data";
import { cleanNick, nickChangeOpen, nickProblem, showsRecord, tintOf } from "../rules";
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
  const [viewsCursor, setViewsCursor] = useState<string | null>(null);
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
      (v) => {
        setViews(v.items);
        setViewsCursor(v.next_cursor ?? null);
      },
      () => undefined,
    );
    return () => c.abort();
  }, [isMe]);

  // "Qui a regardé" goes on, a page at a time (the whole list is hers)
  const moreViews = async () => {
    if (!viewsCursor) return;
    try {
      const v = await recordViews(undefined, viewsCursor);
      setViews((old) => [...old, ...v.items.filter((x) => !old.some((o) => o.id === x.id))]);
      setViewsCursor(v.next_cursor ?? null);
    } catch {
      // the button stays: one more click tries again
    }
  };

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
      viewsMore={!!viewsCursor}
      onMoreViews={moreViews}
      storeOrder={p.order ?? null}
      watermark={p.watermark ?? null}
      signedIn={signedIn}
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
  viewsMore,
  onMoreViews,
  storeOrder,
  watermark,
  signedIn,
}: {
  p: PublicProfile;
  isMe: boolean;
  eye: Eye;
  onEye: (e: Eye) => void;
  mine: MyProfile | null;
  onSaved: (m: MyProfile) => void;
  record: Record_ | null;
  views: RecordView[];
  viewsMore: boolean;
  onMoreViews: () => Promise<void>;
  storeOrder: { id: string; reference: string; status: string } | null;
  watermark: string | null;
  signedIn: boolean;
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
    <span className="font-mono text-[12.5px] text-muted" dir="ltr">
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
        className={cn(styles.page, "flex flex-col gap-5")}
        style={
          {
            "--st": `var(--tint-${tint}-deep)`,
            "--st-hi": `var(--tint-${tint})`,
            "--st-ink": `var(--tint-${tint}-ink)`,
          } as CSSProperties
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
                <h1 className="m-0 font-display text-[32px] font-bold tracking-[-0.02em]" dir="ltr">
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
              <div className="relative flex items-center gap-2">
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
                {!isMe && signedIn ? <MemberMenu nickname={p.nickname} /> : null}
              </div>
            </div>
            <div className="col-start-2 max-[820px]:col-start-1">
              {editing ? (
                <EditBox mine={mine} onSaved={onSaved} nickname={p.nickname} />
              ) : (
                <>
                  {(source as { bio?: string | null }).bio ? (
                    <p className="m-0 max-w-[560px] text-[14.5px] leading-relaxed" dir="auto">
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

        <ProfileTabs
          nickname={p.nickname}
          counts={counts}
          isMe={isMe}
          eye={eye}
          side={
            <ProfileSide
              eye={eye}
              isMe={isMe}
              mine={mine}
              onSaved={onSaved}
              views={views}
              viewsMore={viewsMore}
              onMoreViews={onMoreViews}
              storeOrder={record_ && !isMe ? storeOrder : null}
            />
          }
        />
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

function EditBox({
  mine,
  onSaved,
  nickname,
}: {
  mine: MyProfile | null;
  onSaved: (m: MyProfile) => void;
  nickname: string;
}) {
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
    <div className="flex max-w-[680px] flex-col gap-3" data-testid="profile-editor">
      <div className="grid grid-cols-[220px_minmax(0,1fr)] gap-2.5 max-[560px]:grid-cols-1">
        <NickField current={nickname} />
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
      </div>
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

type NickState =
  | "same"
  | "short"
  | "digits"
  | "checking"
  | "free"
  | "nickname_taken"
  | "nickname_invalid"
  | "nickname_reserved"
  | "nickname_not_allowed"
  | "failed";

/**
 * "PSEUDO" (drawing profile-desktop, edit view): her public, unique name, the sign-up's rules,
 * checked as she types (`GET /auth/nickname-available`), changed once every 30 days (the
 * settings' change: `PATCH /me/settings`). Her profile then lives at its new address.
 */
function NickField({ current }: { current: string }) {
  const t = useTranslations("profile.nick");
  const format = useFormatter();
  const router = useRouter();
  const { reload } = useMe();
  const [draft, setDraft] = useState(current);
  const [after, setAfter] = useState<string | null | undefined>(undefined);
  const [checked, setChecked] = useState<{ nick: string; state: NickState } | null>(null);
  const [saving, setSaving] = useState(false);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    const c = new AbortController();
    mySettings(c.signal).then(
      (s) => setAfter(s.nickname_change_after ?? null),
      () => setAfter(null),
    );
    return () => c.abort();
  }, []);

  const local: NickState | null =
    draft === current ? "same" : (nickProblem(draft) as NickState | null);
  useEffect(() => {
    if (local) return;
    const c = new AbortController();
    const timer = window.setTimeout(() => {
      nicknameAvailable(draft, { signal: c.signal }).then(
        (r) =>
          setChecked({
            nick: draft,
            state: r.available ? "free" : ((r.reason as NickState | null) ?? "nickname_taken"),
          }),
        () => {
          if (!c.signal.aborted) setChecked({ nick: draft, state: "failed" });
        },
      );
    }, 400);
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
  }, [draft, local]);
  const state: NickState = local ?? (checked?.nick === draft ? checked.state : "checking");
  const open = after !== undefined && nickChangeOpen(after, now);

  const submit = async () => {
    if (state !== "free" || !open) return;
    setSaving(true);
    try {
      await saveNickname(draft);
      reload();
      router.replace(profileHref(draft));
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "failed";
      if (code === "nickname_too_soon") {
        const next = (e as ApiError).details as { next_at?: string } | undefined;
        setAfter(next?.next_at ?? new Date(now + 86_400_000).toISOString());
      } else
        setChecked({
          nick: draft,
          state: (
            [
              "nickname_taken",
              "nickname_invalid",
              "nickname_reserved",
              "nickname_not_allowed",
            ] as const
          ).includes(code as never)
            ? (code as NickState)
            : "failed",
        });
    } finally {
      setSaving(false);
    }
  };

  const bad = !["same", "free", "checking"].includes(state);
  return (
    <div>
      <label className="block">
        <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("k")}
        </span>
        <span className="mt-1.5 flex h-[38px] items-center gap-1 rounded-md border border-line bg-input ps-3 pe-1 focus-within:border-line-hi">
          <span className="font-mono text-[13px] text-faint">@</span>
          <input
            value={draft}
            maxLength={NICK_MAX}
            disabled={!open}
            onChange={(e) => setDraft(cleanNick(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
            }}
            aria-label={t("aria")}
            aria-invalid={bad}
            className="h-full min-w-0 flex-1 border-0 bg-transparent font-mono text-[13.5px] text-text outline-none disabled:text-muted"
            data-testid="profile-nick"
          />
          {state === "free" && open ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void submit()}
              className="h-[30px] shrink-0 rounded-sm border-0 bg-text px-2.5 text-[12px] font-bold text-bg disabled:opacity-60"
              data-testid="profile-nick-save"
            >
              {t(saving ? "saving" : "save")}
            </button>
          ) : null}
        </span>
      </label>
      <p
        className={cn(
          "m-0 mt-1.5 text-[12px] leading-[1.4]",
          bad ? "text-warn-text" : state === "free" ? "text-green" : "text-faint",
        )}
        role={bad ? "alert" : "status"}
        data-testid="profile-nick-note"
      >
        {!open && after
          ? t("after", { date: format.dateTime(new Date(after), { dateStyle: "medium" }) })
          : t(`state.${state}`)}
      </p>
    </div>
  );
}

/**
 * Another member's "⋯" (drawing profile-desktop, public view): "Signaler ce profil" (the ticket
 * window: a member, named by her profile's link; she never learns who wrote) and "Ne plus voir
 * ses publications" (it changes only what you read; Paramètres › Confidentialité shows her again).
 */
function MemberMenu({ nickname }: { nickname: string }) {
  const t = useTranslations("profile.menu");
  const { openTicket } = useTicketWindow();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref);
  const menu = usePresence(open);
  const nick = `@${nickname}`;

  const hide = async () => {
    setOpen(false);
    try {
      await hideAccount(nickname);
      setHidden(true);
      toast.success(t("hidden", { nick }), {
        description: t("hiddenSub"),
        action: {
          label: t("undo"),
          onClick: () =>
            void unhideAccount(nickname).then(
              () => setHidden(false),
              () => undefined,
            ),
        },
      });
    } catch {
      toast.error(t("hideFailed"));
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t("more")}
        className="grid size-[42px] place-items-center rounded-tile border border-line bg-transparent text-text hover:bg-panel2"
        data-testid="profile-menu"
      >
        <Icon name="more" size={16} strokeWidth={2.6} />
      </button>
      {menu.mounted ? (
        <div
          {...menu.props}
          className="absolute end-0 top-[46px] z-40 w-[260px] tl-popover tl-origin-top-end rounded-strip border border-line-hi bg-bg p-1.5 shadow-lg"
        >
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              openTicket({
                subject: "buyer",
                targetType: "user",
                targetUrl: `${window.location.origin}${profileHref(nickname)}`,
                targetLabel: nick,
              });
            }}
            className={MENU_ROW}
            data-testid="profile-report"
          >
            <Icon name="flag" size={15} strokeWidth={2.1} />
            {t("report")}
          </button>
          {hidden ? (
            <p className="m-0 flex h-[38px] items-center gap-[9px] px-2.5 text-[13px] text-muted">
              <Icon name="check" size={15} strokeWidth={2.1} />
              {t("hiddenShort")}
            </p>
          ) : (
            <button
              type="button"
              onClick={() => void hide()}
              className={MENU_ROW}
              data-testid="profile-hide"
            >
              <Icon name="eyeOff" size={15} strokeWidth={2.1} />
              {t("hide")}
            </button>
          )}
          <Link href={settingsHref("privacy")} className={cn(MENU_ROW, "text-muted")}>
            <Icon name="sliders" size={15} strokeWidth={2.1} />
            {t("privacy")}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

const MENU_ROW =
  "flex h-[38px] w-full items-center gap-[9px] rounded-pill border-0 bg-transparent px-2.5 text-start text-[13.5px] font-semibold text-text no-underline hover:bg-panel2";
