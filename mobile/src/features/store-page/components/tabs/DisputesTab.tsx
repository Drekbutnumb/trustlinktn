import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { DashedLine, Icon, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { disputeHref, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  disputeLook,
  disputeState,
  disputeStats,
  disputeStatusKey,
  hasMaskedText,
  isWithheld,
  num,
  obj,
  str,
  type Any,
} from "../../logic";
import { storeDisputes } from "../../store/api";
import { usePages, type ListPage } from "../../store/hooks";
import { KeptBy, Masked, More } from "./parts";

/**
 * "Litiges" (drawing store-desktop): the store's public disputes, each a public thread — the
 * story, the masked screenshots, the store's answer with its proofs and the outcome. Only masked
 * text shows here (names, numbers, addresses: a bar), the buyer is "Acheteur", the originals stay
 * private. The state chip describes the evidence (Non vérifié, Revue finale, Vérifié par un
 * modérateur); outcomes are facts, never won or lost. On top, three counts of the facts record,
 * kept by TrustLinkTN: the store can neither remove a dispute nor hide these.
 */
export function DisputesTab({
  page,
  owner,
  refreshKey,
}: {
  page: Any;
  owner: boolean;
  refreshKey: number;
}) {
  const t = useTranslations("store.disputes");
  const theme = useTheme();
  const kind = obj(page.verification).kind;
  const slug = str(page.slug);
  const pages = usePages<Any, ListPage<Any>>(
    (cursor, signal) => storeDisputes(slug, signal, cursor) as unknown as Promise<ListPage<Any>>,
    `${slug}:${refreshKey}`,
  );
  const rows = pages.first ? pages.items : pages.failed ? [] : null;
  const stats = disputeStats(obj(obj(page.facts).disputes));
  return (
    <View style={{ gap: 14 }} testID="store-disputes-tab">
      <View style={{ gap: 10 }}>
        {stats.map((s) => (
          <View
            key={s.key}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              padding: 14,
              borderRadius: theme.radii.lg,
              borderWidth: 1,
              borderColor: theme.colors.line,
              backgroundColor: theme.colors.panel,
            }}
          >
            <Text face="display" weight={700} size={28} lineHeight={32} style={{ minWidth: 34 }}>
              {s.n}
            </Text>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <View
                  aria-hidden
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: theme.colors[s.dot],
                  }}
                />
                <Text caps size={10.5} tone="muted" style={{ flex: 1 }}>
                  {t(`stats.${s.key}.k`)}
                </Text>
              </View>
              <Text size={12.5} tone="muted" lineHeight={18}>
                {t(`stats.${s.key}.sub`, { n: s.n })}
              </Text>
            </View>
          </View>
        ))}
      </View>
      <View
        style={{
          gap: 8,
          paddingHorizontal: 14,
          paddingVertical: 11,
          borderRadius: theme.radii.lg,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.input,
        }}
      >
        <View style={{ alignSelf: "flex-start" }}>
          <KeptBy />
        </View>
        <Text size={13} tone="muted" lineHeight={19}>
          {t(owner ? "noteOwner" : "note")}
        </Text>
        {owner ? null : (
          <Pressable
            testID="store-file-dispute"
            accessibilityRole="link"
            onPress={() => router.push(`${ROUTES.newClaim}?about=store` as Href)}
            hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
            style={{ alignSelf: "flex-start", minHeight: 32, justifyContent: "center" }}
          >
            <Text size={13.5} weight={700}>
              {t("file")} ›
            </Text>
          </Pressable>
        )}
      </View>
      {rows && !rows.length ? (
        <View
          style={{
            gap: 6,
            paddingHorizontal: 20,
            paddingVertical: 32,
            borderRadius: theme.radii.xl,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.lineHi,
          }}
        >
          <Text face="display" weight={700} size={18} align="center">
            {t("none")}
          </Text>
          <Text size={13.5} tone="muted" align="center" lineHeight={20}>
            {t(kind === "native" ? "noneNative" : "noneSub")}
          </Text>
        </View>
      ) : null}
      {rows?.length ? (
        <View style={{ gap: 14 }} testID="store-disputes">
          {rows.map((d) => (
            <DisputeCard key={str(d.case_number) || str(d.id)} d={d} />
          ))}
        </View>
      ) : null}
      <More pagination={pages.pagination} testID="store-disputes-more" />
    </View>
  );
}

function DisputeCard({ d }: { d: Any }) {
  const t = useTranslations("store.disputes");
  const format = useFormatter();
  const lookups = useLookupWords();
  const theme = useTheme();
  const state = disputeState(d.public_state);
  const look = disputeLook(state);
  const outcome = obj(d.outcome);
  const reply = d.reply ? obj(d.reply) : null;
  const type = str(d.type) ? lookups.type(str(d.type)) : null;
  const when = str(d.published_at) || str(d.filed_at);
  const id = str(d.case_number) || str(d.id);
  // a withheld text (a label word) says so; an empty one is a dash (the website's "—")
  const text = (v: unknown, lines: number, empty: string | null): ReactNode =>
    isWithheld(v) ? (
      <Text size={13} lineHeight={19} numberOfLines={lines}>
        {t("withheld")}
      </Text>
    ) : hasMaskedText(v) ? (
      <Masked text={v} size={13} lineHeight={19} lines={lines} />
    ) : empty == null ? null : (
      <Text size={13}>{empty}</Text>
    );
  const rows: { k: string; v: ReactNode }[] = [
    { k: t("rows.said"), v: text(d.story, 4, "—") },
    {
      k: t("rows.answer"),
      v: reply ? (
        <View style={{ gap: 3 }}>
          {text(reply.text, 4, null)}
          {num(reply.proofs) ? (
            <Text face="mono" size={11} tone="muted">
              {t("withProofs", { n: num(reply.proofs) })}
            </Text>
          ) : null}
        </View>
      ) : (
        <Text size={13}>{d.answered ? t("answered") : t("notYet")}</Text>
      ),
    },
    {
      k: t("rows.outcome"),
      v: (
        <Text size={13}>
          {str(outcome.code)
            ? t(`by.${str(outcome.set_by) === "both_parties" ? "both" : "other"}`, {
                outcome: lookups.outcome(str(outcome.code)) ?? str(outcome.code),
              })
            : t(`status.${disputeStatusKey(d.status)}`)}
        </Text>
      ),
    },
  ];
  return (
    <Pressable
      testID="store-dispute"
      accessibilityRole="link"
      onPress={() => router.push(disputeHref(id) as Href)}
      style={({ pressed }) => ({
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
        backgroundColor: theme.colors.panel,
      })}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <View
          testID="store-dispute-state"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            height: 28,
            paddingHorizontal: 10,
            borderRadius: theme.radii.xs,
            borderWidth: 1,
            borderStyle: look.dashed ? "dashed" : "solid",
            borderColor: theme.colors.lineHi,
          }}
        >
          <View
            aria-hidden
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: theme.colors[look.dot],
            }}
          />
          <Text size={12} weight={700}>
            {t(`states.${state}`)}
          </Text>
        </View>
        {type ? (
          <View
            style={{
              height: 28,
              justifyContent: "center",
              paddingHorizontal: 10,
              borderRadius: theme.radii.xs,
              borderWidth: 1,
              borderColor: theme.colors.line,
            }}
          >
            <Text size={12} weight={700} tone="muted" numberOfLines={1}>
              {type}
            </Text>
          </View>
        ) : null}
      </View>
      <Text face="mono" size={11.5} tone="faint">
        {str(d.case_number)}
        {when ? ` · ${format.dateTime(new Date(when), { month: "long", year: "numeric" })}` : ""}
      </Text>
      {isWithheld(d.title) || !hasMaskedText(d.title) ? (
        <Text face="display" weight={700} size={17} lineHeight={22}>
          {isWithheld(d.title) ? t("withheld") : "—"}
        </Text>
      ) : (
        <Masked text={d.title} size={17} weight={700} lineHeight={22} />
      )}
      <View style={{ gap: 10 }}>
        {rows.map((r) => (
          <View key={r.k} style={{ gap: 3 }}>
            <Text caps size={10} tone="muted">
              {r.k}
            </Text>
            {r.v}
          </View>
        ))}
      </View>
      <DashedLine />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name="eyeOff" size={12} tone="muted" />
        <Text size={12.5} tone="muted" style={{ flex: 1 }} lineHeight={18}>
          {t("foot")}
        </Text>
        <Text size={13} weight={700}>
          {t("read")} ›
        </Text>
      </View>
    </Pressable>
  );
}
