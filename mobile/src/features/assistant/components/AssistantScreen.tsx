/**
 * The assistant on the phone (the website's assistant panel, api map 11.1): a chat screen of its
 * own. Greeting and disclaimer, the help topics to start from, the thread (answers with their
 * action buttons, suggestion chips, sources, who answered, the thumbs), the typing row, the failed
 * send with "Réessayer", and the composer fixed above the keyboard.
 *
 * Feature detection as on the website: the module is probed once per app run (404 = off); the
 * doors to this screen show nothing until it answered. Opened all the same with the module off
 * (a link), it says so and the field is disabled. Facts only: every answer is a suggestion.
 */
import * as Clipboard from "expo-clipboard";
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Divider, Icon, Sheet, Skeleton, Title, useToast } from "@/components/ui";
import { webOrigin } from "@/lib/config";
import { useAppLocale, useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { assistantLanguage } from "../api";
import { logItems, type LogItem } from "../chat";
import { ASSISTANT_ROUTE, type ActionLink } from "../data";
import { useActionContext, useAssistantChat, useAssistantModule, useHelpTopics } from "../hooks";
import type { HelpTopic } from "../types";
import {
  AnswerRow,
  Composer,
  ErrorRow,
  Greeting,
  LogoMark,
  PendingRow,
  tick,
  TopicRow,
  TopicsBlock,
  UnavailableRow,
  UserRow,
} from "./parts";

export function AssistantScreen() {
  const t = useTranslations("assistant");
  const tApp = useTranslations("app.assistant");
  const tBack = useTranslations("dispute.screen");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const toast = useToast();
  const locale = useLocale();
  const language = assistantLanguage(locale);
  const params = useLocalSearchParams<{ from?: string | string[] }>();
  const from = typeof params.from === "string" && params.from.startsWith("/") ? params.from : ASSISTANT_ROUTE;

  const moduleState = useAssistantModule();
  const chat = useAssistantChat({ pathname: from, language });
  const topics = useHelpTopics(language, moduleState === "on");
  const context = useActionContext();
  const [allTopics, setAllTopics] = useState(false);
  const listRef = useRef<FlatList<LogItem>>(null);
  const busy = chat.status !== "idle";

  // An earlier thread is restored when the screen shows (signed in, nothing on screen yet); again
  // once the module answered, if it had not yet. `restore` itself does nothing twice.
  const { restore } = chat;
  useFocusEffect(
    useCallback(() => {
      void restore();
    }, [restore]),
  );

  const items = logItems(chat, { available: chat.available, off: chat.off, hasTopics: topics.length > 0 });

  const ask = (text: string) => void chat.send(text);
  const pickTopic = (topic: HelpTopic) => {
    setAllTopics(false);
    ask(topic.title);
  };

  const follow = (link: ActionLink) => {
    if (link.kind === "app") router.push(link.href as Href);
    else void Linking.openURL(`${webOrigin()}${link.path}`);
  };

  const copy = async (text: string) => {
    try {
      await Clipboard.setStringAsync(text);
      tick();
      toast.show(tApp("copied"), "success");
    } catch {
      // nothing copied: no message
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/home" as Href));

  const renderItem = ({ item }: { item: LogItem }) => {
    switch (item.kind) {
      case "greeting":
        return <Greeting />;
      case "topics":
        return <TopicsBlock topics={topics} busy={busy} onPick={pickTopic} onAll={() => setAllTopics(true)} />;
      case "restoring":
        return <PendingRow text={t("restoring")} />;
      case "message":
        return item.message.role === "user" ? (
          <UserRow message={item.message} />
        ) : (
          <AnswerRow
            message={item.message}
            busy={busy}
            context={context}
            onSuggestion={ask}
            onFeedback={(helpful) => void chat.sendFeedback(item.message.id, helpful)}
            onAction={follow}
            onCopy={(text) => void copy(text)}
          />
        );
      case "pending":
        return <PendingRow text={t("thinking")} />;
      case "error":
        return <ErrorRow error={item.error} onRetry={() => void chat.retry()} />;
      case "unavailable":
        return <UnavailableRow />;
    }
  };

  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: theme.colors.bg }} testID="assistant-screen">
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 6,
          paddingVertical: 4,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.line2,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tBack("back")}
          onPress={back}
          testID="assistant-back"
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: theme.radii.md,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pressed ? theme.colors.panel2 : "transparent",
          })}
        >
          <Icon name={rtl ? "arrowRight" : "arrowLeft"} size={21} />
        </Pressable>
        <LogoMark size={24} online={chat.available} />
        <Title size={20} style={{ flex: 1, marginStart: 4 }} accessibilityRole="header" numberOfLines={1}>
          {t("title")}
        </Title>
        {chat.available && topics.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tApp("topicsAll", { n: topics.length })}
            onPress={() => {
              tick();
              setAllTopics(true);
            }}
            testID="assistant-topics-open"
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              borderRadius: theme.radii.md,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? theme.colors.panel2 : "transparent",
            })}
          >
            <Icon name="list" size={20} tone="muted" />
          </Pressable>
        ) : null}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        {moduleState === "unknown" ? (
          <View style={{ flex: 1, padding: 16, gap: 12 }} testID="assistant-loading">
            <Skeleton height={44} width="78%" radius={theme.radii.tile} />
            <Skeleton height={12} width="64%" />
            <Skeleton height={44} width="56%" radius={theme.radii.sm} />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={items}
            keyExtractor={(item) => item.key}
            renderItem={renderItem}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 18, gap: 12 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: !theme.reducedMotion })}
            accessibilityLabel={t("log")}
            testID="assistant-log"
          />
        )}
        <Composer disabled={!chat.available} sending={chat.status === "sending"} onSend={ask} />
      </KeyboardAvoidingView>

      <Sheet open={allTopics} onClose={() => setAllTopics(false)} title={tApp("topicsAll", { n: topics.length })} testID="assistant-topics-sheet">
        <View style={{ marginHorizontal: -16, marginTop: -8 }}>
          {topics.map((topic, i) => (
            <View key={topic.id}>
              {i > 0 ? <Divider inset={44} /> : null}
              <TopicRow topic={topic} busy={busy} onPress={() => pickTopic(topic)} />
            </View>
          ))}
        </View>
      </Sheet>
    </SafeAreaView>
  );
}
