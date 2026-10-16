import { useState } from "react";
import { Pressable, View } from "react-native";

import {
  addDays,
  Button,
  Card,
  DateSheet,
  Icon,
  Input,
  SwitchRow,
  Text,
  useToast,
} from "@/components/ui";
import { StoreReturnsEditor } from "@/features/setup";
import { ApiError } from "@/lib/api";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { ROUTES, settingsHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  acceptFaq,
  addReply,
  cancelHolidays,
  dismissFaq,
  faqProposals,
  getDetails,
  getRules,
  getStoreSettings,
  listChallenges,
  listReplies,
  pauseStore,
  planHolidays,
  preparationDelays,
  removeReply,
  resumeStore,
  saveDetails,
  saveRules,
  storeReference,
  updateReply,
  weeklyPreview,
  type Rules,
  type StoreSettings,
} from "../dashboard/api";
import { dayOf } from "../dashboard/tools";
import { holidayDraft, initials, mondayLines, nameOf, onePerPage, toggleCode } from "../logic";
import { CardHead, Choice, go, LinkText, ListCard, LoadState, StateTag, useLoad } from "./parts";

type Any = Record<string, unknown>;

/**
 * "Ma boutique › Réglages" (drawing dashboard-desktop, tab settings; website SettingsTab): the
 * shop's words (the name is locked), the preparation delay, the pages and the number; "Ouverture"
 * (the pause, the night reply, planned holidays) and the automatic rules (they apply: confirm by
 * itself, a message at shipping, a reminder to call, a photo before sending, the weekly summary);
 * the alerts (Paramètres › Notifications) and the Monday summary's preview; the ready replies
 * (edited in place) and the questions that come back.
 */
export function SettingsTab({ sub }: { sub: string | null }) {
  return (
    <View testID="settings-tab">
      {sub === "shop" ? (
        <Shop />
      ) : sub === "rules" ? (
        <View style={{ gap: 14 }}>
          <OpeningBox />
          <RulesBox />
        </View>
      ) : sub === "alerts" ? (
        <View style={{ gap: 14 }}>
          <Alerts />
          <MondayBox />
        </View>
      ) : (
        <Replies />
      )}
    </View>
  );
}

/** The tab's colour group (running: mint, the green token). */
const TINT = "green" as const;

/* ---------------------------------------------------------------- Ouverture */

/**
 * "Ouverture" (drawing dashboard-desktop, Réglages › Règles; the website's OpeningBox): the pause
 * switch, the night reply (one automatic answer per conversation and night, never counted as the
 * store's answer) and "Congés prévus": the store pauses itself on the first day and reopens after
 * the last; the orders already placed go on. The days are picked in the calendar sheet.
 */
function OpeningBox() {
  const t = useTranslations("dashboard.settings.opening");
  const tApp = useTranslations("app.dashboardB");
  const errors = useTranslations("errors.codes");
  const format = useFormatter();
  const theme = useTheme();
  const settings = useLoad((signal) => getStoreSettings(signal));
  const loadedRules = useLoad((signal) => getRules(signal));
  // what the card shows: the server's answer, or the one an action just gave
  const [s, setS] = useState<StoreSettings | null>(null);
  const [seenS, setSeenS] = useState<StoreSettings | null>(null);
  if (settings.data !== seenS) {
    setSeenS(settings.data);
    setS(settings.data);
  }
  const [rules, setRules] = useState<Rules | null>(null);
  const [seenRules, setSeenRules] = useState<Rules | null>(null);
  if (loadedRules.data !== seenRules) {
    setSeenRules(loadedRules.data);
    setRules(loadedRules.data);
  }
  const [today] = useState(() => dayOf(new Date()));
  const [days, setDays] = useState<{ first: string; last: string } | null>(null);
  const [picking, setPicking] = useState<"first" | "last" | null>(null);
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!s) return <LoadState failed={settings.failed} onRetry={() => void settings.reload()} />;
  const range = days ?? holidayDraft(s.holidays, today, addDays(today, 3));

  const run = async (work: () => Promise<StoreSettings>) => {
    setBusy(true);
    setSay(null);
    try {
      setS(await work());
    } catch (e) {
      setSay(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  const date = (d: string) =>
    format.dateTime(new Date(`${d}T12:00:00`), { day: "numeric", month: "long" });
  const paused = s.status === "paused";
  const canPause = s.status === "open" || s.status === "paused";
  const pick = (iso: string) => {
    if (picking === "first")
      setDays({ first: iso, last: range.last < iso ? addDays(iso, 3) : range.last });
    else if (picking === "last") setDays({ ...range, last: iso });
  };

  return (
    <Card testID="settings-opening">
      <CardHead tint={TINT}>{t("k")}</CardHead>
      <View testID="opening-pause">
        <SwitchRow
          label={t("pause.k")}
          hint={
            paused && s.paused_by === "holiday" && s.holidays
              ? t("pause.holiday", { last: date(s.holidays.last_day) })
              : t("pause.sub")
          }
          value={paused}
          disabled={!canPause || busy}
          onChange={() => void run(paused ? resumeStore : pauseStore)}
        />
      </View>
      <View
        testID="opening-night"
        style={{ borderTopWidth: 1, borderTopColor: theme.colors.line2 }}
      >
        <SwitchRow
          label={t("night.k")}
          hint={t("night.sub")}
          value={!!rules?.night_reply}
          disabled={!rules}
          onChange={(on) => {
            const before = rules;
            if (rules) setRules({ ...rules, night_reply: on });
            void saveRules({ night_reply: on }).then(setRules, () => setRules(before));
          }}
        />
      </View>
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
          paddingTop: 12,
          gap: 10,
        }}
      >
        <Text caps size={10.5} tone="muted">
          {t("holidays.k")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }} testID="opening-holidays">
          <Choice
            label={t("holidays.none")}
            on={!s.holidays}
            onPress={() => {
              if (s.holidays && !busy) void run(cancelHolidays);
            }}
          />
          {s.holidays ? (
            <View testID="opening-holidays-planned">
              <Choice
                label={t("holidays.range", {
                  first: date(s.holidays.first_day),
                  last: date(s.holidays.last_day),
                })}
                on
                onPress={() => undefined}
              />
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <DayField
            label={t("holidays.from")}
            shown={date(range.first)}
            onPress={() => setPicking("first")}
            testID="holidays-first"
          />
          <DayField
            label={t("holidays.to")}
            shown={date(range.last)}
            onPress={() => setPicking("last")}
            testID="holidays-last"
          />
        </View>
        <Button
          label={t("holidays.save")}
          variant="secondary"
          block
          loading={busy}
          disabled={!canPause || busy}
          testID="holidays-save"
          onPress={() => void run(() => planHolidays(range.first, range.last))}
        />
        {say ? (
          <Text size={12.5} tone="redText" accessibilityRole="alert">
            {say}
          </Text>
        ) : null}
        <Text size={12} tone="faint">
          {t("holidays.note")}
        </Text>
      </View>
      {picking ? (
        <DateSheet
          open
          onClose={() => setPicking(null)}
          value={picking === "first" ? range.first : range.last}
          today={today}
          min={picking === "first" ? today : range.first}
          max={addDays(today, 365)}
          onPick={(iso) => {
            pick(iso);
            setPicking(null);
          }}
          title={picking === "first" ? t("holidays.from") : t("holidays.to")}
          labels={{ prevMonth: tApp("prevMonth"), nextMonth: tApp("nextMonth") }}
          quick={[]}
          testID="holidays-sheet"
          dayTestIDPrefix="holiday-day"
        />
      ) : null}
    </Card>
  );
}

/** A day of "Congés prévus" as a field that opens the calendar sheet. */
function DayField({
  label,
  shown,
  onPress,
  testID,
}: {
  label: string;
  shown: string;
  onPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text size={12} tone="muted">
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${shown}`}
        onPress={onPress}
        testID={testID}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          minHeight: 46,
          paddingHorizontal: 12,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
          backgroundColor: theme.colors.input,
        })}
      >
        <Icon name="calendar" size={16} tone="muted" />
        <Text size={14} numberOfLines={1} style={{ flex: 1 }}>
          {shown}
        </Text>
      </Pressable>
    </View>
  );
}

/* ---------------------------------------------------------------- Le résumé du lundi */

/**
 * "Le résumé du lundi" (drawing dashboard-desktop, Réglages › Alertes; the website's MondayBox):
 * the switch and "Ce que vous recevrez lundi à 9 h", the five lines as the summary words them,
 * with the numbers of the last whole week. Facts only.
 */
function MondayBox() {
  const t = useTranslations("dashboard.settings.monday");
  const tr = useTranslations("dashboard.settings.rules");
  const format = useFormatter();
  const locale = useLocale();
  const theme = useTheme();
  const preview = useLoad((signal) => weeklyPreview(signal));
  const loadedRules = useLoad((signal) => getRules(signal));
  const [rules, setRules] = useState<Rules | null>(null);
  const [seen, setSeen] = useState<Rules | null>(null);
  if (loadedRules.data !== seen) {
    setSeen(loadedRules.data);
    setRules(loadedRules.data);
  }
  const p = preview.data;
  const day = (d: string) =>
    format.dateTime(new Date(`${d}T12:00:00`), { day: "numeric", month: "long" });
  const lines = p
    ? mondayLines(p, locale).map((l) =>
        t(
          `lines.${l.key}` as "lines.ordersSame",
          l.key === "cash" && l.values
            ? { ...l.values, v: formatDinars(String(l.values.v), locale) }
            : l.values,
        ),
      )
    : [];
  return (
    <Card testID="settings-monday">
      <CardHead tint={TINT}>{t("k")}</CardHead>
      <View testID="monday-switch">
        <SwitchRow
          label={tr("weekly_summary.k")}
          hint={tr("weekly_summary.sub")}
          value={!!rules?.weekly_summary}
          disabled={!rules}
          onChange={(on) => {
            const before = rules;
            if (rules) setRules({ ...rules, weekly_summary: on });
            void saveRules({ weekly_summary: on }).then(setRules, () => setRules(before));
          }}
        />
      </View>
      {p ? (
        <View
          testID="monday-preview"
          style={{
            marginTop: 6,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: theme.colors.line2,
            backgroundColor: theme.colors.input,
            paddingHorizontal: 14,
            paddingVertical: 12,
            gap: 8,
          }}
        >
          <Text caps size={10.5} tone="muted">
            {t("previewK")}
          </Text>
          {lines.map((line, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 10 }}>
              <Text face="mono" size={11.5} weight={700} tone="faint">
                {i + 1}
              </Text>
              <Text size={13.5} style={{ flex: 1 }}>
                {line}
              </Text>
            </View>
          ))}
          <Text size={12} tone="faint">
            {t("week", { from: day(p.week_start), to: day(p.week_end) })}{" "}
            {!rules?.weekly_summary ? t("off") : !p.would_send ? t("nothing") : ""}
          </Text>
        </View>
      ) : (
        <LoadState failed={preview.failed} onRetry={() => void preview.reload()} blocks={1} />
      )}
    </Card>
  );
}

/** Saved with "Enregistrer"; the returns have their own editor (a ready rule or the store's words). */
const SHOP_FIELDS = ["description"] as const;

/* ---------------------------------------------------------------- La boutique */

function Shop() {
  const t = useTranslations("dashboard.settings.shop");
  const errors = useTranslations("errors.codes");
  const theme = useTheme();
  const toast = useToast();
  const details = useLoad((signal) => getDetails(signal) as Promise<Any>);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // the form starts from the saved words once they are in (later reads keep what is typed)
  if (details.data && draft === null) {
    setDraft(Object.fromEntries(SHOP_FIELDS.map((k) => [k, String(details.data![k] ?? "")])));
  }
  if (!details.data || !draft)
    return <LoadState failed={details.failed} onRetry={() => void details.reload()} />;
  const name = String(details.data.name ?? "");

  const save = async () => {
    setBusy(true);
    setNote(null);
    try {
      const body = Object.fromEntries(
        SHOP_FIELDS.map((k) => [k, draft[k]?.trim() ? draft[k]!.trim() : null]),
      );
      await saveDetails(body);
      await details.reload();
      toast.show(t("saved"), "success");
    } catch (er) {
      setNote(
        er instanceof ApiError && errors.has(er.code as never)
          ? errors(er.code as never)
          : t("failed"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <Card testID="settings-shop">
        <View style={{ gap: 14 }}>
          <Text caps size={10.5} tone="muted">
            {t("k")}
          </Text>
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: theme.radii.md,
                  backgroundColor: theme.colors.panel2,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text face="mono" weight={700} size={12.5}>
                  {initials(name)}
                </Text>
              </View>
              <View
                style={{
                  flex: 1,
                  minHeight: 44,
                  justifyContent: "center",
                  paddingHorizontal: 12,
                  borderRadius: theme.radii.md,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  backgroundColor: theme.colors.input,
                }}
              >
                <Text size={15} numberOfLines={1}>
                  {name}
                </Text>
              </View>
            </View>
            <Text size={12.5} tone="faint">
              {t("nameLocked")}
            </Text>
          </View>
          <PrepDelay />
          {SHOP_FIELDS.map((k) => (
            <Input
              key={k}
              label={t(`fields.${k}`)}
              multiline
              value={draft[k] ?? ""}
              onChangeText={(v) => setDraft({ ...draft, [k]: v })}
            />
          ))}
          <Button
            label={t("save")}
            block
            loading={busy}
            onPress={() => void save()}
            testID="settings-shop-save"
          />
          {note ? (
            <Text size={13} tone="redText" accessibilityRole="alert">
              {note}
            </Text>
          ) : null}
          {/* what the store page shows under "Retours et échanges": the rule picked at the set-up,
              or the store's own words (saved as they change, like the set-up) */}
          <View style={{ gap: 8 }}>
            <Text caps size={10.5} tone="muted">
              {t("fields.return_policy_text")}
            </Text>
            <StoreReturnsEditor />
          </View>
          <LinkText label={t("more")} onPress={() => go(ROUTES.setup)} />
        </View>
      </Card>
      <Pages />
    </View>
  );
}

/** "Délai de préparation": the delay a new product starts with; saved at once (the store's rules). */
function PrepDelay() {
  const t = useTranslations("dashboard.settings.shop");
  const tApp = useTranslations("app.dashboardB");
  const locale = useLocale();
  const toast = useToast();
  const delays = useLoad((signal) => preparationDelays(signal));
  const rules = useLoad((signal) => getRules(signal));
  const [chosen, setChosen] = useState<string | null>(null);
  const current =
    chosen ??
    (rules.data as { preparation_default?: string } | null)?.preparation_default ??
    (rules.data ? "h24" : null);
  if (!delays.data?.length || current === null) return null;
  return (
    <View style={{ gap: 8 }} testID="settings-prep">
      <Text caps size={10.5} tone="muted">
        {t("prepK")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {delays.data.map((d) => (
          <Choice
            key={d.code}
            label={nameOf(d.name, locale)}
            on={current === d.code}
            onPress={() => {
              const before = current;
              setChosen(d.code);
              void saveRules({ preparation_default: d.code }).catch(() => {
                setChosen(before);
                toast.show(tApp("actionFailed"), "error");
              });
            }}
          />
        ))}
      </View>
    </View>
  );
}

/** "Vos pages et votre numéro": each page proved by its code (or still to prove), the number. */
function Pages() {
  const t = useTranslations("dashboard.settings.shop");
  const theme = useTheme();
  const pages = useLoad(
    (signal) =>
      listChallenges(signal) as Promise<
        {
          id: string;
          status: string;
          store: { platform: string; handle: string | null; url: string };
        }[]
      >,
  );
  const settings = useLoad((signal) => getStoreSettings(signal));
  const phone =
    (settings.data as { business_phone?: string | null } | null)?.business_phone ?? null;
  const rows = onePerPage(pages.data ?? []);
  return (
    <Card testID="settings-pages">
      <Text caps size={10.5} tone="muted" style={{ marginBottom: 4 }}>
        {t("pagesK")}
      </Text>
      {rows.map((p) => (
        <View
          key={p.id}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            minHeight: 52,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.line2,
          }}
        >
          <View style={{ flex: 1, gap: 1 }}>
            <Text size={14} weight={700} style={{ textTransform: "capitalize" }}>
              {p.store.platform}
            </Text>
            <Text face="mono" size={12} tone="muted" numberOfLines={1}>
              {p.store.handle ?? p.store.url}
            </Text>
          </View>
          <StateTag
            label={p.status === "verified" ? t("proved") : t("toProve")}
            tone={p.status === "verified" ? "green" : "redText"}
          />
        </View>
      ))}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 }}>
        <View style={{ flex: 1, gap: 1 }}>
          <Text size={14} weight={700}>
            {t("numberK")}
          </Text>
          <Text face="mono" size={12} tone="muted">
            {phone ?? t("noNumber")}
          </Text>
        </View>
        {phone ? <StateTag label={t("confirmed")} tone="green" /> : null}
      </View>
      <Text size={12.5} tone="muted" style={{ marginTop: 6 }}>
        {t("pagesNote")}
      </Text>
    </Card>
  );
}

/* ---------------------------------------------------------------- Règles */

const RULE_SWITCHES = [
  "auto_confirm_in_stock",
  "message_on_ship",
  "photo_before_ship",
  "weekly_summary",
] as const;

function RulesBox() {
  const t = useTranslations("dashboard.settings.rules");
  const tApp = useTranslations("app.dashboardB");
  const locale = useLocale();
  const theme = useTheme();
  const toast = useToast();
  const loaded = useLoad((signal) => getRules(signal));
  const ref = useLoad((signal) => storeReference(signal) as Promise<Any>, locale);
  // what the switches show: the server's rules, or the change being saved
  const [rules, setRules] = useState<Rules | null>(loaded.data);
  const [seen, setSeen] = useState<Rules | null>(loaded.data);
  if (loaded.data !== seen) {
    setSeen(loaded.data);
    setRules(loaded.data);
  }
  if (!rules) return <LoadState failed={loaded.failed} onRetry={() => void loaded.reload()} />;
  const govs = ((ref.data?.governorates as Any[] | undefined) ?? []).map((g) => ({
    code: String(g.code),
    name: nameOf(g.name, locale),
  }));
  const calls = (rules.call_before ?? []).map((g) => g.code);
  const save = async (patch: Parameters<typeof saveRules>[0], optimistic: Rules) => {
    const before = rules;
    setRules(optimistic);
    try {
      setRules(await saveRules(patch));
    } catch {
      setRules(before);
      toast.show(tApp("actionFailed"), "error");
    }
  };
  return (
    <View style={{ gap: 14 }}>
      <Card padded={false} testID="settings-rules">
        {RULE_SWITCHES.map((k, i) => (
          <View
            key={k}
            style={{
              paddingHorizontal: 14,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: theme.colors.line2,
            }}
            testID={`rule-${k}`}
          >
            <SwitchRow
              label={t(`${k}.k`)}
              hint={t(`${k}.sub`)}
              value={!!rules[k]}
              onChange={(on) => void save({ [k]: on }, { ...rules, [k]: on })}
            />
          </View>
        ))}
      </Card>
      <Card>
        <View style={{ gap: 4 }}>
          <Text size={15} weight={600}>
            {t("call_before.k")}
          </Text>
          <Text size={13} tone="muted">
            {t("call_before.sub")}
          </Text>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
          {govs.map((g) => {
            const on = calls.includes(g.code);
            return (
              <Pressable
                key={g.code}
                accessibilityRole="checkbox"
                aria-checked={on}
                onPress={() => {
                  const next = toggleCode(calls, g.code);
                  void save(
                    { call_before: next },
                    {
                      ...rules,
                      call_before: next.map((code) => ({
                        code,
                        name: govs.find((x) => x.code === code)?.name ?? code,
                      })),
                    },
                  );
                }}
                hitSlop={{ top: 4, bottom: 4 }}
                style={{
                  minHeight: 36,
                  justifyContent: "center",
                  paddingHorizontal: 12,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: on ? theme.colors.text : theme.colors.line,
                  backgroundColor: on ? theme.colors.panel2 : "transparent",
                }}
              >
                <Text size={13} weight={700} tone={on ? "text" : "muted"}>
                  {g.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>
    </View>
  );
}

/* ---------------------------------------------------------------- Alertes */

function Alerts() {
  const t = useTranslations("dashboard.settings.alerts");
  return (
    <Card testID="settings-alerts">
      <Text size={14.5}>{t("lead")}</Text>
      <LinkText label={t("go")} onPress={() => go(settingsHref("notifications"))} />
    </Card>
  );
}

/* ---------------------------------------------------------------- Réponses */

function Replies() {
  const t = useTranslations("dashboard.settings.replies");
  const tApp = useTranslations("app.dashboardB");
  const toast = useToast();
  const list = useLoad((signal) => listReplies(signal));
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const items = ((list.data as { items?: unknown[] } | null)?.items ?? []) as {
    id: string;
    title: string;
    body: string;
  }[];
  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await action();
      await list.reload();
    } catch {
      toast.show(tApp("actionFailed"), "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <View style={{ gap: 14 }} testID="settings-replies">
      <FaqProposals />
      <Text size={14} tone="muted">
        {t("lead")}
      </Text>
      {list.data === null ? (
        <LoadState failed={list.failed} onRetry={() => void list.reload()} blocks={2} />
      ) : items.length ? (
        <ListCard>
          {items.map((r) => (
            <ReplyRow
              key={r.id}
              reply={r}
              removing={busy === r.id}
              onRemove={() => void run(r.id, () => removeReply(r.id))}
              onChanged={() => void list.reload()}
            />
          ))}
        </ListCard>
      ) : null}
      <Card>
        <View style={{ gap: 10 }}>
          <Input
            value={title}
            onChangeText={setTitle}
            placeholder={t("titlePh")}
            accessibilityLabel={t("titlePh")}
          />
          <Input
            value={body}
            onChangeText={setBody}
            placeholder={t("bodyPh")}
            accessibilityLabel={t("bodyPh")}
            multiline
          />
          <Button
            label={t("add")}
            icon="plus"
            disabled={!title.trim() || !body.trim()}
            loading={busy === "add"}
            onPress={() =>
              void run("add", async () => {
                await addReply({ title: title.trim(), body: body.trim() });
                setTitle("");
                setBody("");
              })
            }
          />
        </View>
      </Card>
    </View>
  );
}

/** One ready reply: "Modifier" in place (the same guards as a new one), "Retirer". */
function ReplyRow({
  reply,
  removing,
  onRemove,
  onChanged,
}: {
  reply: { id: string; title: string; body: string };
  removing: boolean;
  onRemove: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations("dashboard.settings.replies");
  const te = useTranslations("dashboard.settings.replyEdit");
  const errors = useTranslations("errors.codes");
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(reply.title);
  const [body, setBody] = useState(reply.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!editing)
    return (
      <View testID="ready-reply" style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 8 }}>
        <View style={{ gap: 2 }}>
          <Text size={14.5} weight={700}>
            {reply.title}
          </Text>
          <Text size={14} tone="muted">
            {reply.body}
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            label={te("edit")}
            icon="pencil"
            variant="outline"
            size="sm"
            haptic={false}
            testID="ready-reply-edit"
            onPress={() => {
              setTitle(reply.title);
              setBody(reply.body);
              setError(null);
              setEditing(true);
            }}
          />
          <Button
            label={t("remove")}
            variant="secondary"
            size="sm"
            loading={removing}
            onPress={onRemove}
          />
        </View>
      </View>
    );
  const save = async () => {
    if (!title.trim() || !body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await updateReply(reply.id, { title: title.trim(), body: body.trim() });
      setEditing(false);
      onChanged();
    } catch (er) {
      setError(
        er instanceof ApiError && errors.has(er.code as never)
          ? errors(er.code as never)
          : te("failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <View testID="ready-reply" style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 8 }}>
      <Input
        value={title}
        onChangeText={(v) => setTitle(v.slice(0, 64))}
        accessibilityLabel={t("titlePh")}
        placeholder={t("titlePh")}
      />
      <Input
        value={body}
        onChangeText={setBody}
        accessibilityLabel={t("bodyPh")}
        placeholder={t("bodyPh")}
        multiline
      />
      {error ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button
          label={te("save")}
          size="sm"
          loading={busy}
          disabled={busy || !title.trim() || !body.trim()}
          testID="ready-reply-save"
          onPress={() => void save()}
        />
        <Button
          label={te("cancel")}
          variant="ghost"
          size="sm"
          disabled={busy}
          onPress={() => setEditing(false)}
        />
      </View>
    </View>
  );
}

/** Questions asked at least 3 times in 30 days about my products: answer once, it becomes a line of
 * my FAQ (shown on my page); or ignore it for 90 days. */
function FaqProposals() {
  const t = useTranslations("dashboard.settings");
  const tApp = useTranslations("app.dashboardB");
  const theme = useTheme();
  const toast = useToast();
  const items = useLoad((signal) => faqProposals(signal));
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  if (!items.data?.length) return null;
  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await action();
      await items.reload();
    } catch {
      toast.show(tApp("actionFailed"), "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card testID="faq-proposals" style={{ borderColor: theme.colors.lineHi }}>
      <Text caps size={10.5} tone="muted">
        {t("faq.k")}
      </Text>
      <Text size={13.5} tone="muted" style={{ marginTop: 3 }}>
        {t("faq.lead")}
      </Text>
      {items.data.map((p) => (
        <View
          key={p.key}
          style={{
            borderTopWidth: 1,
            borderTopColor: theme.colors.line2,
            marginTop: 12,
            paddingTop: 12,
            gap: 8,
          }}
        >
          <View style={{ gap: 2 }}>
            <Text size={14.5} weight={700}>
              « {p.question} »
            </Text>
            <Text size={12.5} tone="muted">
              {t("faq.asks", { n: p.asks })}
              {p.product ? ` · ${p.product.name}` : ""}
            </Text>
          </View>
          <Input
            multiline
            value={answers[p.key] ?? ""}
            onChangeText={(v) => setAnswers((a) => ({ ...a, [p.key]: v }))}
            placeholder={t("faq.answerPh")}
            accessibilityLabel={t("faq.answerPh")}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Button
              label={t("faq.add")}
              disabled={!(answers[p.key] ?? "").trim()}
              loading={busy === `a${p.key}`}
              onPress={() =>
                void run(`a${p.key}`, () => acceptFaq(p.key, (answers[p.key] ?? "").trim()))
              }
            />
            <Button
              label={t("faq.dismiss")}
              variant="secondary"
              loading={busy === `d${p.key}`}
              onPress={() => void run(`d${p.key}`, () => dismissFaq(p.key))}
            />
          </View>
        </View>
      ))}
    </Card>
  );
}
