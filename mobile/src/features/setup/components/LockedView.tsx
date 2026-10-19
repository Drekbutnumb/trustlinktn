import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";

import { Card, Divider, Icon, Kicker, ListRow, Text, Title } from "@/components/ui";
import { useGuideAnchor } from "@/features/guide";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { heroToneOf } from "../logic";
import type { StoreSetup } from "../web/api";
import { CANS, heroStateOf, HOW, isPageReview, isTakenPage, LOCKS } from "../web/data";
import { RefusalAppeal } from "./RefusalAppeal";
import { ShopFront } from "./ShopFront";

export interface LockedViewProps {
  store: StoreSetup;
  name: string;
  /** Opens the verification sheet (a locked tile, the footer's "Vérifier ma boutique"). */
  onVerify: () => void;
}

/**
 * Before verification (drawing start-desktop, stage 1): the hero with what to do next (three
 * versions: waiting for the owner, a moderator looking at a screenshot, a refusal), the closed shop
 * front, the locked tiles (each opens the verification sheet) and what the account can already do
 * as a buyer. The hero's buttons sit in the screen's sticky footer (`LockedFooter`); a moderator's
 * refusal also gets "Faire appel" in the hero, then the appeal's state and answer.
 */
export function LockedView({ store, name, onVerify }: LockedViewProps) {
  const t = useTheme();
  const tr = useTranslations("setup");
  const native = store.kind === "here";
  const state = heroStateOf(store.verification);
  const taken = isTakenPage(store.verification);
  const reason = taken ? undefined : store.verification.refused_reason?.trim();
  // a code that ran out is not shown: the sheet gives a new one
  const code = store.verification.state === "pending" ? store.verification.code : null;
  const onPage = isPageReview(store.verification);
  const how =
    state === "locked" ? HOW[native ? "here" : "page"] : HOW[onPage ? "reviewPage" : state];
  const tone = heroToneOf(state);
  const title =
    state === "locked"
      ? tr(native ? "hero.locked.titleHere" : "hero.locked.titlePage", { name })
      : state === "review"
        ? tr(onPage ? "hero.review.titlePage" : "hero.review.title")
        : taken
          ? tr("hero.refused.title")
          : tr("hero.refused.titleModerator");
  const locked = new Set(store.locked_actions);
  // the guide "Premiers pas" lights the hero up ("Vérifiez votre boutique d'abord")
  const anchor = useGuideAnchor("setup-verify");

  return (
    <>
      <View {...anchor}>
        <Card accent={tone} testID="setup-hero" accessibilityRole="summary">
          <View style={{ gap: 10 }}>
            <Kicker tone={tone}>{tr(`hero.${state}.kicker`)}</Kicker>
            <Title size={24} lineHeight={29}>
              {title}
            </Title>
            <Text tone="muted" size={14.5} lineHeight={22}>
              {state === "refused" && reason
                ? `${tr("hero.refused.reason", { reason })} ${tr("hero.refused.text")}`
                : onPage
                  ? tr("hero.review.textPage")
                  : tr(`hero.${state}.text`)}
            </Text>
            <View style={{ gap: 8, marginTop: 4 }}>
              {how.map((step) => (
                <View
                  key={step.key}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    padding: 12,
                    borderRadius: t.radii.strip,
                    borderWidth: 1,
                    borderColor: t.colors.line,
                    backgroundColor: t.colors.input,
                  }}
                >
                  <Text face="mono" weight={700} size={12} tone={tone} style={{ width: 16 }}>
                    {step.mark}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text weight={700} size={14}>
                      {tr(`hero.how.${step.key}.k`)}
                    </Text>
                    <Text size={12.5} tone="muted" lineHeight={17}>
                      {step.key === "copy" && code
                        ? tr("hero.how.copy.vCode", { code })
                        : tr(`hero.how.${step.key}.v`)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
            {state === "locked" ? (
              <Text size={12.5} tone="faint">
                {tr("hero.locked.foot")}
              </Text>
            ) : null}
            {/* "Faire appel" next to the footer's "Contacter un modérateur" (a moderator's refusal) */}
            {state === "refused" && store.verification.state === "refused" ? (
              <RefusalAppeal challengeId={store.verification.challenge_id} place="hero" />
            ) : null}
          </View>
        </Card>
      </View>

      <ShopFront name={name} stage={1} done={0} />

      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View
            style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: t.colors.lineHi }}
          />
          <Kicker>{tr("locks.title")}</Kicker>
          <View style={{ flex: 1, height: 1, backgroundColor: t.colors.line2 }} />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {LOCKS.filter((lock) => locked.has(lock.action)).map((lock) => (
            <Pressable
              key={lock.action}
              testID={`lock-${lock.action}`}
              accessibilityRole="button"
              accessibilityHint={tr("locks.after")}
              onPress={onVerify}
              style={({ pressed }) => ({
                flexBasis: "46%",
                flexGrow: 1,
                minHeight: 112,
                gap: 7,
                padding: 14,
                borderWidth: 1.5,
                borderStyle: "dashed",
                borderColor: pressed ? t.colors.text : t.colors.lineHi,
                borderRadius: t.radii.xl,
              })}
            >
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Icon name={lock.icon} size={18} tone="muted" strokeWidth={2.1} />
                <View style={{ flex: 1 }} />
                <Icon name="padlock" size={14} tone="warnText" strokeWidth={2.4} />
              </View>
              <Text weight={700} size={14} tone="text">
                {tr(`locks.${lock.action}.k`)}
              </Text>
              <Text size={12} tone="muted" lineHeight={16}>
                {tr(`locks.${lock.action}.v`)}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Card padded={false}>
        <View style={{ padding: 14, paddingBottom: 6, gap: 4 }}>
          <Kicker tone="green">{tr("cans.title")}</Kicker>
          <Text size={13} tone="muted">
            {tr("cans.text")}
          </Text>
        </View>
        {CANS.map((can, i) => (
          <View key={can.key}>
            {i > 0 ? <Divider inset={44} /> : null}
            <ListRow
              icon={can.icon}
              title={tr(`cans.${can.key}`)}
              onPress={() => router.push(can.href as Href)}
            />
          </View>
        ))}
      </Card>
    </>
  );
}
