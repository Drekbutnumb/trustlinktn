/**
 * The pieces of the assistant's chat (the website's AssistantMessages / AssistantComposer /
 * LogoMark), on the phone: bubbles, the answer with its action buttons, suggestion chips,
 * sources, the engine line with the thumbs, the typing row, the failed send, the help topics
 * and the composer. Tap targets are 44 px; a long press on an answer copies it.
 */
import * as Haptics from "expo-haptics";
import { useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, TextInput, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { Icon, Text } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { ASSISTANT_MESSAGE_MAX } from "../api";
import { actionLink, engineLabelKey, TOPICS_SHOWN, type ActionContext, type ActionLink } from "../data";
import type { AssistantReply, ChatError, HelpTopic, UserMessage } from "../types";

/* ------------------------------------------------------------------ */
/* Touch feedback                                                        */
/* ------------------------------------------------------------------ */

/** A light tick for chips and thumbs (no haptics in the browser preview). */
export function tick(): void {
  if (Platform.OS !== "web") void Haptics.selectionAsync();
}

/** The send's tap. */
export function tap(): void {
  if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}

/* ------------------------------------------------------------------ */
/* The mark and the glyphs the kit has not got                          */
/* ------------------------------------------------------------------ */

/** The two-links mark (the website's `LogoMark`), with the green "online" dot of its button. */
export function LogoMark({ size = 22, online = false }: { size?: number; online?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 34 34" fill="none">
        <Rect x={2} y={9} width={18} height={16} rx={8} stroke={t.colors.red} strokeWidth={2.8} />
        <Rect x={14} y={9} width={18} height={16} rx={8} stroke={t.colors.text} strokeWidth={2.8} />
      </Svg>
      {online ? (
        <View
          style={{
            position: "absolute",
            top: -1,
            end: -3,
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: t.colors.green,
          }}
        />
      ) : null}
    </View>
  );
}

const GLYPHS = {
  thumbsUp: [
    "M7 10v12",
    "M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z",
  ],
  thumbsDown: [
    "M17 14V2",
    "M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z",
  ],
  send: [
    "M3.714 3.048a.498.498 0 0 0-.683.627l2.843 7.627a2 2 0 0 1 0 1.396l-2.842 7.627a.498.498 0 0 0 .682.627l18-8.5a.5.5 0 0 0 0-.904z",
    "M6 12h16",
  ],
  arrowUpRight: ["M7 7h10v10", "M7 17 17 7"],
} as const;

export type GlyphName = keyof typeof GLYPHS;

/** The website's lucide icons the kit's table has not got (thumbs, send, arrow up-right). */
export function Glyph({ name, size = 16, color, flip = false }: { name: GlyphName; size?: number; color: string; flip?: boolean }) {
  return (
    <View style={flip ? { transform: [{ scaleX: -1 }] } : undefined}>
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {GLYPHS[name].map((d) => (
          <Path key={d} d={d} />
        ))}
      </Svg>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Bubbles                                                               */
/* ------------------------------------------------------------------ */

type BubbleLook = "assistant" | "user" | "note" | "error";

function Bubble({
  look,
  children,
  onLongPress,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: {
  look: BubbleLook;
  children: ReactNode;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}) {
  const t = useTheme();
  const c = t.colors;
  const style = {
    assistant: { bg: c.input, border: c.line },
    user: { bg: c.panel2, border: c.lineHi },
    note: { bg: c.panel2, border: c.line },
    error: { bg: c.redBg, border: c.redLine },
  }[look];
  const box = {
    maxWidth: "88%" as const,
    alignSelf: look === "user" ? ("flex-end" as const) : ("flex-start" as const),
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 6,
    borderRadius: t.radii.tile,
    borderWidth: 1,
    borderColor: style.border,
    backgroundColor: style.bg,
    ...(look === "user" ? { borderBottomEndRadius: t.radii.xs } : { borderBottomStartRadius: t.radii.xs }),
  };
  if (onLongPress) {
    return (
      <Pressable
        testID={testID}
        onLongPress={onLongPress}
        delayLongPress={350}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        style={({ pressed }) => [box, pressed ? { borderColor: c.lineHi } : null]}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <View testID={testID} style={box} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
}

function BubbleText({ children, tone = "text" }: { children: ReactNode; tone?: "text" | "muted" }) {
  return (
    <Text size={14.5} lineHeight={21} tone={tone}>
      {children}
    </Text>
  );
}

/** The greeting and the disclaimer under it ("Suggestion seulement : … ne juge personne"). */
export function Greeting() {
  const t = useTranslations("assistant");
  return (
    <View style={{ gap: 8 }}>
      <Bubble look="assistant" accessibilityLabel={`${t("title")} : ${t("greeting")}`}>
        <BubbleText>{t("greeting")}</BubbleText>
      </Bubble>
      <Text size={11.5} tone="faint" style={{ paddingHorizontal: 4 }} testID="assistant-disclaimer">
        {t("disclaimer")}
      </Text>
    </View>
  );
}

export function UserRow({ message }: { message: UserMessage }) {
  const t = useTranslations("assistant");
  return (
    <Bubble look="user" accessibilityLabel={`${t("you")} : ${message.text}`} testID="assistant-user">
      <BubbleText>{message.text}</BubbleText>
    </Bubble>
  );
}

/** "L'assistant écrit…", "Reprise de la conversation…". */
export function PendingRow({ text }: { text: string }) {
  const t = useTheme();
  return (
    <Bubble look="assistant" testID="assistant-pending">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }} accessibilityLiveRegion="polite">
        <ActivityIndicator size="small" color={t.colors.muted} />
        <BubbleText tone="muted">{text}</BubbleText>
      </View>
    </Bubble>
  );
}

/** The failed send and "Réessayer" (a 44 px target). */
export function ErrorRow({ error, onRetry }: { error: ChatError; onRetry: () => void }) {
  const t = useTranslations("assistant");
  return (
    <Bubble look="error" testID="assistant-error">
      <Text size={14} accessibilityRole="alert">
        {t(`errors.${error.kind}`)}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          tick();
          onRetry();
        }}
        hitSlop={8}
        style={{ minHeight: 36, justifyContent: "center", alignSelf: "flex-start" }}
        testID="assistant-retry"
      >
        <Text size={14} weight={700} style={{ textDecorationLine: "underline" }}>
          {t("retry")}
        </Text>
      </Pressable>
    </Bubble>
  );
}

/** "L'assistant n'est pas disponible pour le moment." */
export function UnavailableRow() {
  const t = useTranslations("assistant");
  return (
    <Bubble look="note" testID="assistant-unavailable">
      <BubbleText tone="muted">{t("unavailable")}</BubbleText>
    </Bubble>
  );
}

/* ------------------------------------------------------------------ */
/* One answer                                                            */
/* ------------------------------------------------------------------ */

export interface AnswerRowProps {
  message: AssistantReply;
  /** A request runs: chips and thumbs ignore taps (they stay focusable, as on the website). */
  busy: boolean;
  context: ActionContext;
  onSuggestion: (text: string) => void;
  onFeedback: (helpful: boolean) => void;
  onAction: (link: ActionLink) => void;
  onCopy: (text: string) => void;
}

/**
 * The text (a long press copies it), the action buttons (backend routes translated to the app's
 * screens or the website; a route without a page, or to a module that is off, shows none), the
 * suggestion chips, the sources and the engine line with the thumbs.
 */
export function AnswerRow({ message, busy, context, onSuggestion, onFeedback, onAction, onCopy }: AnswerRowProps) {
  const t = useTranslations("assistant");
  const tApp = useTranslations("app.assistant");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const engineKey = message.engine ? engineLabelKey(message.engine) : null;
  const links = message.actions.flatMap((action) => {
    const link = actionLink(action.route, context);
    return link ? [{ ...action, link }] : [];
  });

  return (
    <View style={{ gap: 8, maxWidth: "94%", alignSelf: "flex-start" }} testID="assistant-answer">
      <Bubble
        look="assistant"
        onLongPress={() => onCopy(message.text)}
        accessibilityLabel={`${t("title")} : ${message.text}`}
        accessibilityHint={tApp("copyHint")}
      >
        <BubbleText>{message.text}</BubbleText>
      </Bubble>

      {links.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }} accessibilityLabel={t("actions")}>
          {links.map(({ id, label, link }) => (
            <Pressable
              key={id}
              accessibilityRole={link.kind === "web" ? "link" : "button"}
              accessibilityHint={link.kind === "web" ? tApp("onWebsite") : undefined}
              onPress={() => {
                tick();
                onAction(link);
              }}
              testID={`assistant-action-${id}`}
              style={({ pressed }) => ({
                minHeight: 44,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 12,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: theme.colors.lineHi,
                backgroundColor: pressed ? theme.colors.panel2 : "transparent",
              })}
            >
              <Text size={13.5} weight={600}>
                {label}
              </Text>
              <Glyph name="arrowUpRight" size={14} color={theme.colors.text} flip={rtl} />
            </Pressable>
          ))}
        </View>
      ) : null}

      {message.suggestions.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }} accessibilityLabel={t("suggestions")}>
          {message.suggestions.map((suggestion) => (
            <SuggestionChip
              key={suggestion}
              label={suggestion}
              busy={busy}
              onPress={() => onSuggestion(suggestion)}
            />
          ))}
        </View>
      ) : null}

      {message.sources.length > 0 ? (
        <Text size={12} tone="faint" testID="assistant-sources">
          {t("sources")} {message.sources.map((source) => source.title).join(" · ")}
        </Text>
      ) : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8, rowGap: 2 }}>
        <Text size={11.5} tone="faint" testID="assistant-engine">
          {t("suggestion")}
          {engineKey ? ` · ${t(engineKey)}` : ""}
        </Text>
        {message.messageId ? (
          <View style={{ marginStart: "auto", flexDirection: "row", alignItems: "center", gap: 2 }}>
            <Text size={11.5} tone="faint">
              {message.feedback.helpful === null ? t("feedback.question") : t("feedback.thanks")}
            </Text>
            <Thumb
              glyph="thumbsUp"
              label={t("feedback.helpful")}
              pressed={message.feedback.helpful === true}
              pending={message.feedback.pending}
              onPress={() => onFeedback(true)}
            />
            <Thumb
              glyph="thumbsDown"
              label={t("feedback.notHelpful")}
              pressed={message.feedback.helpful === false}
              pending={message.feedback.pending}
              onPress={() => onFeedback(false)}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** A question chip (a suggestion, a help topic): a tap sends it. */
export function SuggestionChip({ label, busy, onPress, testID }: { label: string; busy: boolean; onPress: () => void; testID?: string }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: busy }}
      onPress={() => {
        if (busy) return;
        tick();
        onPress();
      }}
      testID={testID}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: "center",
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: theme.radii.sm,
        borderWidth: 1,
        borderColor: pressed ? theme.colors.faint : theme.colors.lineHi,
        backgroundColor: theme.colors.panel2,
        opacity: busy ? 0.6 : 1,
        maxWidth: "100%",
      })}
    >
      <Text size={13} weight={600} tone={busy ? "muted" : "text"}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A thumb: 28 px as drawn, a 44 px touch zone. */
function Thumb({
  glyph,
  label,
  pressed,
  pending,
  onPress,
}: {
  glyph: "thumbsUp" | "thumbsDown";
  label: string;
  pressed: boolean;
  pending: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const color = pressed ? (glyph === "thumbsUp" ? theme.colors.green : theme.colors.redText) : theme.colors.faint;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: pressed, disabled: pending }}
      onPress={() => {
        if (pending) return;
        tick();
        onPress();
      }}
      hitSlop={8}
      testID={`assistant-${glyph}`}
      style={({ pressed: down }) => ({
        width: 30,
        height: 30,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: theme.radii.xs,
        backgroundColor: down ? theme.colors.panel2 : "transparent",
      })}
    >
      <Glyph name={glyph} size={15} color={color} />
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Help topics (the empty chat)                                          */
/* ------------------------------------------------------------------ */

/** "Aide": the questions people ask most; a tap asks it. "Toutes les questions" opens the list. */
export function TopicsBlock({
  topics,
  busy,
  onPick,
  onAll,
}: {
  topics: readonly HelpTopic[];
  busy: boolean;
  onPick: (topic: HelpTopic) => void;
  onAll: () => void;
}) {
  const tHelp = useTranslations("settings.sections.help");
  const tApp = useTranslations("app.assistant");
  const shown = topics.slice(0, TOPICS_SHOWN);
  return (
    <View style={{ gap: 8, paddingTop: 4 }} testID="assistant-topics">
      <View style={{ gap: 2, paddingHorizontal: 4 }}>
        <Text face="mono" size={11} weight={500} tone="muted" caps>
          {tHelp("title")}
        </Text>
        <Text size={13} tone="muted">
          {tHelp("sub")}
        </Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {shown.map((topic) => (
          <SuggestionChip
            key={topic.id}
            label={topic.title}
            busy={busy}
            onPress={() => onPick(topic)}
            testID={`assistant-topic-${topic.id}`}
          />
        ))}
      </View>
      {topics.length > shown.length ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            tick();
            onAll();
          }}
          style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start", paddingHorizontal: 4 }}
          testID="assistant-topics-all"
        >
          <Text size={13.5} weight={700}>
            {tApp("topicsAll", { n: topics.length })} ›
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** One topic of "Toutes les questions" (the title wraps; a tap asks it). */
export function TopicRow({ topic, busy, onPress }: { topic: HelpTopic; busy: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: busy }}
      onPress={() => {
        if (busy) return;
        tick();
        onPress();
      }}
      testID={`assistant-topic-row-${topic.id}`}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 52,
        paddingVertical: 10,
        paddingHorizontal: 16,
        backgroundColor: pressed ? theme.colors.panel2 : "transparent",
        opacity: busy ? 0.6 : 1,
      })}
    >
      <Icon name="info" size={16} tone="muted" />
      <Text weight={600} size={14.5} style={{ flex: 1 }}>
        {topic.title}
      </Text>
      <Icon name="chevronRight" size={16} tone="faint" />
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Composer                                                              */
/* ------------------------------------------------------------------ */

/**
 * One line + send, at the bottom of the screen above the keyboard: the keyboard's "send" sends,
 * the text is cleared at once and the field keeps the keyboard. Disabled while the module is off.
 */
export function Composer({
  disabled,
  sending,
  onSend,
}: {
  disabled: boolean;
  sending: boolean;
  onSend: (text: string) => void;
}) {
  const t = useTranslations("assistant");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const [text, setText] = useState("");
  const inputRef = useRef<TextInput>(null);
  const canSend = !disabled && !sending && text.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    const value = text;
    setText("");
    tap();
    onSend(value);
    inputRef.current?.focus();
  };

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line2,
        backgroundColor: theme.colors.paper,
      }}
      testID="assistant-composer"
    >
      <TextInput
        ref={inputRef}
        value={text}
        onChangeText={setText}
        placeholder={t("placeholder")}
        accessibilityLabel={t("placeholder")}
        placeholderTextColor={theme.colors.faint}
        selectionColor={theme.colors.red}
        maxLength={ASSISTANT_MESSAGE_MAX}
        editable={!disabled}
        returnKeyType="send"
        submitBehavior="submit"
        onSubmitEditing={submit}
        autoCorrect
        testID="assistant-input"
        style={{
          flex: 1,
          minWidth: 0,
          height: 46,
          paddingHorizontal: 14,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.input,
          color: theme.colors.text,
          fontFamily: fontFamily("sans", 400, rtl),
          fontSize: 15,
          textAlign: rtl ? "right" : "left",
          opacity: disabled ? 0.5 : 1,
        }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("send")}
        accessibilityState={{ disabled: !canSend, busy: sending }}
        disabled={!canSend}
        onPress={submit}
        testID="assistant-send"
        style={({ pressed }) => ({
          width: 46,
          height: 46,
          borderRadius: theme.radii.md,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: theme.colors.red,
          opacity: !canSend && !sending ? 0.45 : pressed ? 0.88 : 1,
        })}
      >
        {sending ? (
          <ActivityIndicator size="small" color={theme.colors.onRed} />
        ) : (
          <Glyph name="send" size={18} color={theme.colors.onRed} flip={rtl} />
        )}
      </Pressable>
    </View>
  );
}
