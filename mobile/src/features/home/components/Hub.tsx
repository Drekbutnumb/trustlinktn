import * as Clipboard from "expo-clipboard";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";

import { Icon, OutlineChip, tap, Text, type IconName } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { postHref, ROUTES, scanReportHref } from "@/lib/routes";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { DEMO_NUMBER_ANY, DEMO_STORE_RESOLVED, detect, hubKindOf, type HubKind } from "../detect";
import { getStoreBrief, search, type SearchResult } from "../web/api";
import { Flat } from "./parts";

/** A known store's one-line answer, or null (unknown store, or the endpoint not there). */
interface StoreBrief {
  name: string;
  initials: string;
  verified: boolean;
  tierLabel: string;
  fact: string;
}

type Answer =
  | { kind: "store"; link: string; brief: StoreBrief | null }
  | { kind: "number" }
  | { kind: "results"; q: string; results: SearchResult }
  | null;

const KIND_ICON: Record<HubKind, IconName> = {
  store: "storefront",
  number: "phone",
  words: "search",
};

/**
 * The hub (drawing "the hub"): one box for a store, a number, a product or a question. A known
 * store answers in place in one line, and opens Vérifier with its report; a number never answers
 * here and never travels in a link (its report is private: Vérifier asks for it); words search the
 * communities and the verified stores, never a recommendation. What the box understands is one
 * line under it (the website's whole sentence on a tap), so the public disputes come into sight.
 */
export function Hub() {
  const t = useTranslations("home.hub");
  const tiers = useTranslations("tiers");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<Answer>(null);
  const [busy, setBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const kind = query.trim() ? hubKindOf(query) : null;

  const brief = async (link: string): Promise<StoreBrief | null> => {
    const out = await getStoreBrief(link);
    if (!out.known || !out.store) return null;
    return {
      name: out.store.name,
      initials: out.store.name.slice(0, 2).toUpperCase(),
      verified: out.store.verified,
      tierLabel: tiers.has(`${out.tier}.label` as never)
        ? tiers(`${out.tier}.label` as never)
        : out.tier,
      fact: t("brief", { ...out.facts }),
    };
  };

  const run = async (text = query) => {
    const found = detect(text);
    if (!found || busy) return;
    const k = hubKindOf(text);
    tap();
    setBusy(true);
    try {
      if (k === "store") {
        setAnswer({
          kind: "store",
          link: found.value,
          brief: await brief(found.value).catch(() => null),
        });
      } else if (k === "number") {
        setAnswer({ kind: "number" });
      } else {
        setAnswer({ kind: "results", q: text.trim(), results: await search(text.trim()) });
      }
    } catch {
      setAnswer(null);
    } finally {
      setBusy(false);
    }
  };

  const fill = (value: string) => {
    setQuery(value);
    setAnswer(null);
  };

  return (
    <View accessibilityLabel={t("aria")} style={{ gap: 8 }} testID="hub">
      <View
        style={{
          padding: 6,
          borderRadius: theme.radii.xl,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.panel,
          gap: 6,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            height: 52,
            paddingStart: 12,
            paddingEnd: 5,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: theme.colors.line2,
            backgroundColor: theme.colors.input,
          }}
        >
          <Icon name={kind ? KIND_ICON[kind] : "search"} size={17} tone={kind ? "text" : "faint"} />
          <TextInput
            testID="hub-input"
            accessibilityLabel={t("label")}
            value={query}
            onChangeText={(v) => {
              setQuery(v);
              setAnswer(null);
            }}
            onSubmitEditing={() => void run()}
            placeholder={t("placeholder")}
            placeholderTextColor={theme.colors.faint}
            selectionColor={theme.colors.red}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType={kind === "words" ? "search" : "go"}
            style={{
              flex: 1,
              minWidth: 0,
              height: "100%",
              color: theme.colors.text,
              fontFamily: fontFamily("mono", 400, rtl),
              fontSize: 14.5,
              textAlign: rtl ? "right" : "left",
            }}
          />
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              const text = await Clipboard.getStringAsync().catch(() => "");
              if (text.trim()) fill(text.trim());
            }}
            // 34 px drawn inside the 52 px box, 44 px to the finger
            hitSlop={{ top: 5, bottom: 5 }}
            style={({ pressed }) => ({
              height: 34,
              paddingHorizontal: 10,
              borderRadius: theme.radii.lg,
              borderWidth: 1,
              borderColor: theme.colors.line,
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <Icon name="clipboard" size={14} strokeWidth={2.2} />
            <Text size={12.5} weight={700}>
              {t("paste")}
            </Text>
          </Pressable>
        </View>
        <Pressable
          testID="hub-submit"
          accessibilityRole="button"
          aria-disabled={!kind || busy}
          disabled={!kind || busy}
          onPress={() => void run()}
          style={({ pressed }) => ({
            height: 46,
            borderRadius: theme.radii.tile,
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "row",
            gap: 8,
            backgroundColor: kind ? theme.colors.red : theme.colors.panel2,
            borderWidth: kind ? 0 : 1,
            borderColor: theme.colors.line,
            opacity: pressed ? 0.88 : 1,
          })}
        >
          {busy ? <ActivityIndicator size="small" color={theme.colors.onRed} /> : null}
          <Text face="display" weight={700} size={15} tone={kind ? "onRed" : "muted"}>
            {kind === "words" ? t("search") : t("check")}
          </Text>
          {kind ? (
            <Text size={12} tone="onRed" style={{ opacity: 0.85 }}>
              · {t(`kind.${kind}`)}
            </Text>
          ) : null}
        </Pressable>
      </View>

      {answer?.kind === "store" ? (
        <Pressable
          testID="hub-store"
          accessibilityRole="link"
          onPress={() => router.push(scanReportHref(answer.link) as Href)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 52,
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
            backgroundColor: theme.colors.panel,
          })}
        >
          {answer.brief ? (
            <>
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: theme.radii.sm,
                  backgroundColor: theme.colors.panel2,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text face="display" weight={700} size={12}>
                  {answer.brief.initials}
                </Text>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}
                >
                  <Text weight={700} size={14}>
                    {answer.brief.name}
                  </Text>
                  {answer.brief.verified ? (
                    <View accessibilityLabel={t("verifiedOwner")}>
                      <Icon name="verify" size={14} tone="redText" strokeWidth={2.4} />
                    </View>
                  ) : null}
                  <OutlineChip label={answer.brief.tierLabel} />
                </View>
                <Text size={12.5} tone="muted" numberOfLines={2}>
                  {answer.brief.fact}
                </Text>
              </View>
            </>
          ) : (
            <Text size={13.5} tone="muted" style={{ flex: 1 }}>
              {t("storeReport")}
            </Text>
          )}
          <Text size={13} weight={700}>
            {t("fullReport")} ›
          </Text>
        </Pressable>
      ) : answer?.kind === "number" ? (
        <View
          testID="hub-number"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingStart: 12,
            paddingEnd: 4,
            paddingVertical: 6,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.line,
          }}
        >
          <Icon name="padlock" size={15} tone="muted" strokeWidth={2.2} />
          <Text size={13} tone="muted" style={{ flex: 1 }}>
            {t("numberPrivate")}
          </Text>
          <Flat
            label={`${t("openCheck")} ›`}
            strong
            onPress={() => router.push(ROUTES.check as Href)}
          />
        </View>
      ) : answer?.kind === "results" ? (
        <Results q={answer.q} results={answer.results} onClose={() => setAnswer(null)} />
      ) : null}

      {/* what the box understands: one line, the whole sentence on a tap */}
      <Pressable
        testID="hub-help"
        accessibilityRole="button"
        aria-expanded={helpOpen}
        accessibilityLabel={t("help")}
        onPress={() => setHelpOpen((o) => !o)}
        hitSlop={{ top: 10, bottom: 10 }}
        style={{ flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: 4 }}
      >
        <View style={{ height: 18, justifyContent: "center" }}>
          <Icon name="info" size={13} tone="faint" strokeWidth={2.2} />
        </View>
        <Text
          size={12}
          tone="faint"
          lineHeight={18}
          numberOfLines={helpOpen ? undefined : 1}
          style={{ flex: 1 }}
        >
          {t("help")}
        </Text>
      </Pressable>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 6,
          paddingHorizontal: 4,
        }}
      >
        <Text size={12.5} tone="faint">
          {t("try")}
        </Text>
        {(
          [
            ["store", DEMO_STORE_RESOLVED],
            ["number", DEMO_NUMBER_ANY],
            ["words", t("sampleWords")],
          ] as const
        ).map(([k, value]) => (
          <Pressable
            key={k}
            accessibilityRole="button"
            onPress={() => fill(value)}
            hitSlop={{ top: 8, bottom: 8 }}
            style={({ pressed }) => ({
              height: 30,
              paddingHorizontal: 10,
              borderRadius: theme.radii.sm,
              borderWidth: 1,
              borderColor: theme.colors.line,
              justifyContent: "center",
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <Text size={12} weight={600} tone="muted">
              {t(`sample.${k}`)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** What the words found: verified stores (to their report), communities, posts. */
function Results({
  q,
  results,
  onClose,
}: {
  q: string;
  results: SearchResult;
  onClose: () => void;
}) {
  const t = useTranslations("home.hub.results");
  const theme = useTheme();
  const count = results.posts.length + results.stores.length + results.communities.length;
  const row = {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 6,
  } as const;
  return (
    <View
      testID="hub-results"
      style={{
        padding: 14,
        gap: 6,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text caps tone="faint" size={10.5}>
            {t("k")}
          </Text>
          <Text face="display" weight={700} size={16} numberOfLines={2}>
            {t("title", { q, n: count })}
          </Text>
        </View>
        <Flat label={t("close")} onPress={onClose} />
      </View>
      {count === 0 ? (
        <Text size={13.5} tone="muted">
          {t("none")}
        </Text>
      ) : null}
      {results.stores.map((s) => (
        <Pressable
          key={`s-${s.id}`}
          accessibilityRole="link"
          onPress={() => router.push(s.href as Href)}
          style={({ pressed }) => [
            row,
            {
              borderRadius: theme.radii.md,
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            },
          ]}
        >
          <Icon name="storefront" size={15} tone="muted" strokeWidth={2.2} />
          <Text weight={700} size={14} numberOfLines={1} style={{ flexShrink: 1 }}>
            {s.name}
          </Text>
          <Text size={12.5} tone="muted">
            {t("store")}
          </Text>
        </Pressable>
      ))}
      {results.communities.map((c) => (
        <Pressable
          key={`c-${c.id}`}
          testID="hub-community"
          accessibilityRole="link"
          // the Communautés tab on that community (the website's `?feed=community&community=`)
          onPress={() =>
            router.push(`${ROUTES.communities}?community=${encodeURIComponent(c.slug)}` as Href)
          }
          style={({ pressed }) => [
            row,
            {
              borderRadius: theme.radii.md,
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            },
          ]}
        >
          <Icon name="users" size={15} tone="muted" strokeWidth={2.2} />
          <Text weight={700} size={14} numberOfLines={1} style={{ flexShrink: 1 }}>
            {c.name}
          </Text>
          <Text size={12.5} tone="muted">
            {t("community")}
          </Text>
        </Pressable>
      ))}
      {results.posts.map((p) => (
        <Pressable
          key={`p-${p.id}`}
          testID="hub-post"
          accessibilityRole="link"
          onPress={() => router.push(postHref(p.id) as Href)}
          style={({ pressed }) => ({
            minHeight: 44,
            justifyContent: "center",
            paddingHorizontal: 6,
            paddingVertical: 6,
            borderRadius: theme.radii.md,
            backgroundColor: pressed ? theme.colors.panel2 : "transparent",
          })}
        >
          <Text weight={700} size={14}>
            {p.title}
          </Text>
          <Text size={12.5} tone="muted">
            {p.community}
          </Text>
        </Pressable>
      ))}
      <Text size={12} tone="faint">
        {t("note")}
      </Text>
    </View>
  );
}
