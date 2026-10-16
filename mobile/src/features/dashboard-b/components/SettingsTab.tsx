import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Card, Input, SwitchRow, Text, useToast } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { ROUTES, settingsHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  acceptFaq,
  addReply,
  dismissFaq,
  faqProposals,
  getDetails,
  getRules,
  getStoreSettings,
  listChallenges,
  listReplies,
  preparationDelays,
  removeReply,
  saveDetails,
  saveRules,
  storeReference,
  type Rules,
} from "../dashboard/api";
import { initials, nameOf, onePerPage, toggleCode } from "../logic";
import { Choice, go, LinkText, ListCard, LoadState, openWeb, StateTag, useLoad } from "./parts";

type Any = Record<string, unknown>;

/**
 * "Ma boutique › Réglages" (drawing dashboard-desktop, tab settings; website SettingsTab): the
 * shop's words (the name is locked), the preparation delay, the pages and the number; the automatic
 * rules (they apply: confirm by itself, a message at shipping, a reminder to call, a photo before
 * sending, the weekly summary); the alerts (Paramètres › Notifications); the ready replies and the
 * questions that come back.
 */
export function SettingsTab({ sub }: { sub: string | null }) {
  return (
    <View testID="settings-tab">
      {sub === "shop" ? (
        <Shop />
      ) : sub === "rules" ? (
        <RulesBox />
      ) : sub === "alerts" ? (
        <Alerts />
      ) : (
        <Replies />
      )}
    </View>
  );
}

const SHOP_FIELDS = ["description", "return_policy_text"] as const;

/* ---------------------------------------------------------------- La boutique */

function Shop() {
  const t = useTranslations("dashboard.settings.shop");
  const tApp = useTranslations("app.dashboardB");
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
          <View>
            <LinkText label={t("more")} onPress={() => openWeb(ROUTES.setup)} />
            <Text size={12} tone="faint">
              {tApp("webOnly")}
            </Text>
          </View>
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
            tone={p.status === "verified" ? "green" : "warnText"}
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
                  borderColor: on ? theme.colors.warnText : theme.colors.line,
                  backgroundColor: on ? theme.colors.warnBg : "transparent",
                }}
              >
                <Text size={13} weight={700} tone={on ? "warnText" : "muted"}>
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
            <View
              key={r.id}
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 12,
                paddingHorizontal: 14,
                paddingVertical: 12,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text size={14.5} weight={700}>
                  {r.title}
                </Text>
                <Text size={14} tone="muted">
                  {r.body}
                </Text>
              </View>
              <Button
                label={t("remove")}
                variant="secondary"
                loading={busy === r.id}
                onPress={() => void run(r.id, () => removeReply(r.id))}
              />
            </View>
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
