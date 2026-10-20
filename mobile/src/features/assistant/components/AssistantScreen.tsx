import * as Clipboard from "expo-clipboard";
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Platform, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  BackButton,
  Divider,
  goBack,
  IconButton,
  Sheet,
  Skeleton,
  tick,
  Title,
  useToast,
} from "@/components/ui";
import { useResource } from "@/lib/api/hooks";
import { webOrigin } from "@/lib/config";
import { useLocale, useTranslations } from "@/lib/i18n";
import { LoadFailure } from "@/lib/load";
import { useTheme } from "@/theme";

import { assistantLanguage, assistantModule } from "../api";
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
  const toast = useToast();
  const locale = useLocale();
  const language = assistantLanguage(locale);
  const params = useLocalSearchParams<{ from?: string | string[] }>();
  const from =
    typeof params.from === "string" && params.from.startsWith("/") ? params.from : ASSISTANT_ROUTE;

  const moduleState = useAssistantModule();
  const probe = useResource(assistantModule);
  const chat = useAssistantChat({ pathname: from, language });
  const topics = useHelpTopics(language, moduleState === "on");
  const context = useActionContext();
  const [allTopics, setAllTopics] = useState(false);
  const listRef = useRef<FlatList<LogItem>>(null);
  const busy = chat.status !== "idle";

  const { restore } = chat;
  useFocusEffect(
    useCallback(() => {
      void restore();
    }, [restore]),
  );

  const items = logItems(chat, {
    available: chat.available,
    off: chat.off,
    hasTopics: topics.length > 0,
  });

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
    } catch {}
  };

  const back = () => goBack("/(tabs)/home");

  const renderItem = ({ item }: { item: LogItem }) => {
    switch (item.kind) {
      case "greeting":
        return <Greeting />;
      case "topics":
        return (
          <TopicsBlock
            topics={topics}
            busy={busy}
            onPick={pickTopic}
            onAll={() => setAllTopics(true)}
          />
        );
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
    <SafeAreaView
      edges={["top", "bottom"]}
      style={{ flex: 1, backgroundColor: theme.colors.bg }}
      testID="assistant-screen"
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.line2,
        }}
      >
        <BackButton label={tBack("back")} onPress={back} testID="assistant-back" />
        <LogoMark size={24} online={chat.available} />
        <Title
          size={20}
          style={{ flex: 1, marginStart: 4 }}
          accessibilityRole="header"
          numberOfLines={1}
        >
          {t("title")}
        </Title>
        {chat.available && topics.length > 0 ? (
          <IconButton
            icon="list"
            iconSize={20}
            tone="muted"
            label={tApp("topicsAll", { n: topics.length })}
            onPress={() => {
              tick();
              setAllTopics(true);
            }}
            testID="assistant-topics-open"
          />
        ) : null}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={0}>
        {moduleState === "unknown" && probe.status === "error" ? (
          <LoadFailure
            error={probe.error}
            onRetry={() => void assistantModule.reload().catch(() => undefined)}
          />
        ) : moduleState === "unknown" ? (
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
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingTop: 14,
              paddingBottom: 18,
              gap: 12,
            }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            onContentSizeChange={() =>
              listRef.current?.scrollToEnd({ animated: !theme.reducedMotion })
            }
            accessibilityLabel={t("log")}
            testID="assistant-log"
          />
        )}
        <Composer disabled={!chat.available} sending={chat.status === "sending"} onSend={ask} />
      </KeyboardAvoidingView>

      <Sheet
        open={allTopics}
        onClose={() => setAllTopics(false)}
        title={tApp("topicsAll", { n: topics.length })}
        testID="assistant-topics-sheet"
      >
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
