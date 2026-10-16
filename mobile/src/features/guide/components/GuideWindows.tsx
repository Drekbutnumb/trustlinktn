/**
 * The guide's windows on the phone (the website's GuideWindows.tsx, as sheets): the welcome (also
 * after "Plus tard" and from the Profil hub), "Reprendre", the store verified, and "Pour aller
 * plus loin" after a chapter. One sheet each, so a closing sheet keeps its own words while it
 * slides away. The phone's back button is "Plus tard" (the end window with every chapter done:
 * "Terminer").
 */
import { View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useMe } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { GuideServer } from "../web/api";
import {
  chapterMinutes,
  chapterSteps,
  chaptersFor,
  positionOf,
  type ChapterKey,
} from "../web/data";
import { allDone, contextOf, resumePoint, type GuideView } from "../web/machine";
import { guideStore } from "../web/store";
import { GuideSheet } from "./GuideSheet";
import { GuideButton, GuideKicker, Segments, StepList } from "./parts";

const send = guideStore.dispatch;

export function GuideWindows({ server, view }: { server: GuideServer; view: GuideView }) {
  return (
    <>
      <WelcomeWindow server={server} open={view.kind === "welcome"} />
      <ResumeWindow server={server} open={view.kind === "resume"} />
      <StoreReadyWindow server={server} open={view.kind === "storeReady"} />
      <EndWindow
        server={server}
        open={view.kind === "end"}
        chapter={view.kind === "end" ? view.chapter : null}
      />
    </>
  );
}

function WelcomeWindow({ server, open }: { server: GuideServer; open: boolean }) {
  const t = useTranslations("guide.welcome");
  const { me } = useMe();
  const ctx = contextOf(server);
  const steps = chapterSteps(ctx, "essentials");
  return (
    <GuideSheet
      open={open}
      testID="guide-welcome"
      onEscape={() => send({ type: "later" })}
      kicker={t("k")}
      title={t("title", { name: me?.nickname || "none" })}
      text={t("text", { track: ctx.track })}
      footer={
        <>
          <GuideButton
            wide
            label={t("start")}
            iconEnd="chevronRight"
            testID="guide-start"
            onPress={() => send({ type: "begin", chapter: "essentials" })}
          />
          <GuideButton
            wide
            variant="secondary"
            label={t("later")}
            testID="guide-later"
            onPress={() => send({ type: "later" })}
          />
          <GuideButton
            wide
            variant="text"
            label={t("dismiss")}
            testID="guide-dismiss"
            onPress={() => send({ type: "dismiss" })}
          />
        </>
      }
    >
      <View style={{ marginTop: 22 }}>
        <StepList
          steps={steps}
          animate={open}
          label={t("essentials", { n: steps.length, min: chapterMinutes(steps.length) })}
        />
      </View>
      <Text size={12.5} tone="faint" style={{ marginTop: 12 }}>
        {t("note")}
      </Text>
    </GuideSheet>
  );
}

function ResumeWindow({ server, open }: { server: GuideServer; open: boolean }) {
  const t = useTranslations("guide");
  const ctx = contextOf(server);
  const at = resumePoint(server);
  const steps = at ? chapterSteps(ctx, at.chapter) : [];
  const { n, total } = at ? positionOf(steps, at.step) : { n: 1, total: 1 };
  const stepTitle = at ? t(`steps.${at.step}.title` as "steps.check.title") : "";
  return (
    <GuideSheet
      open={open}
      testID="guide-resume"
      onEscape={() => send({ type: "later" })}
      kicker={t("resume.k")}
      title={t("resume.title")}
      text={t("resume.text", { n, total, step: stepTitle })}
      footer={
        <>
          <GuideButton
            wide
            label={t("resume.go")}
            iconEnd="chevronRight"
            testID="guide-resume-go"
            onPress={() => send({ type: "resume" })}
          />
          <GuideButton
            wide
            variant="secondary"
            label={t("resume.restart")}
            testID="guide-restart"
            onPress={() => send({ type: "restart" })}
          />
          <GuideButton
            wide
            variant="text"
            label={t("welcome.later")}
            testID="guide-later"
            onPress={() => send({ type: "later" })}
          />
        </>
      }
    >
      <View style={{ marginTop: 20 }}>
        <Segments total={steps.length} done={n - 1} />
      </View>
    </GuideSheet>
  );
}

function StoreReadyWindow({ server, open }: { server: GuideServer; open: boolean }) {
  const t = useTranslations("guide");
  const steps = chapterSteps(contextOf(server), "essentials");
  return (
    <GuideSheet
      open={open}
      testID="guide-store-ready"
      onEscape={() => send({ type: "later" })}
      kicker={t("storeReady.k")}
      title={t("storeReady.title")}
      text={t("storeReady.text", { n: steps.length })}
      footer={
        <>
          <GuideButton
            wide
            label={t("storeReady.go")}
            iconEnd="chevronRight"
            testID="guide-start"
            onPress={() => send({ type: "begin", chapter: "essentials" })}
          />
          <GuideButton
            wide
            variant="secondary"
            label={t("welcome.later")}
            testID="guide-later"
            onPress={() => send({ type: "later" })}
          />
          <GuideButton
            wide
            variant="text"
            label={t("welcome.dismiss")}
            testID="guide-dismiss"
            onPress={() => send({ type: "dismiss" })}
          />
        </>
      }
    >
      <View style={{ marginTop: 22 }}>
        <StepList
          steps={steps}
          animate={open}
          label={t("welcome.essentials", { n: steps.length, min: chapterMinutes(steps.length) })}
        />
      </View>
    </GuideSheet>
  );
}

function EndWindow({
  server,
  open,
  chapter,
}: {
  server: GuideServer;
  open: boolean;
  chapter: ChapterKey | null;
}) {
  const t = useTranslations("guide");
  const theme = useTheme();
  const ctx = contextOf(server);
  const done = allDone(server);
  const more = chaptersFor(ctx).filter((c) => c.key !== "essentials");
  return (
    <GuideSheet
      open={open}
      testID="guide-end"
      onEscape={() => send({ type: done ? "finish" : "later" })}
      kicker={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <Icon name="check" size={13} strokeWidth={3} tone="green" />
          <GuideKicker>{t("end.k")}</GuideKicker>
        </View>
      }
      title={t("end.title")}
      text={done ? t("end.allDone") : t("end.text")}
      footer={
        <>
          <GuideButton
            wide
            label={t("end.finish")}
            testID="guide-finish"
            onPress={() => send({ type: "finish" })}
          />
          {done ? null : (
            <GuideButton
              wide
              variant="secondary"
              label={t("end.later")}
              testID="guide-later"
              onPress={() => send({ type: "later" })}
            />
          )}
        </>
      }
    >
      {more.length > 0 ? (
        <View
          style={{ marginTop: 22, gap: 10 }}
          testID={chapter ? `guide-after-${chapter}` : undefined}
        >
          <GuideKicker>{t("end.more")}</GuideKicker>
          <View
            testID="guide-chapters"
            style={{ borderTopWidth: 1, borderTopColor: theme.colors.line2 }}
          >
            {more.map((c) => {
              const count = chapterSteps(ctx, c.key).length;
              const isDone = server.chapters_done.includes(c.key);
              const name = t(`chapters.${c.key}` as "chapters.shop", { track: ctx.track });
              return (
                <View
                  key={c.key}
                  testID={`guide-chapter-${c.key}`}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    minHeight: 60,
                    paddingVertical: 10,
                    borderBottomWidth: 1,
                    borderBottomColor: theme.colors.line2,
                  }}
                >
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: theme.radii.md,
                      borderWidth: 1,
                      borderColor: theme.colors.line,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name={c.icon} size={16} tone="muted" />
                  </View>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text size={14.5} weight={600} numberOfLines={1}>
                      {name}
                    </Text>
                    <Text size={12} tone="faint">
                      {t("end.steps", { n: count, min: chapterMinutes(count) })}
                    </Text>
                  </View>
                  {isDone ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <Icon name="check" size={14} strokeWidth={2.8} tone="green" />
                      <Text size={13} weight={700} tone="green">
                        {t("end.done")}
                      </Text>
                    </View>
                  ) : (
                    <GuideButton
                      small
                      variant="secondary"
                      label={t("end.open")}
                      iconEnd="chevronRight"
                      accessibilityLabel={`${t("end.open")} · ${name}`}
                      testID={`guide-chapter-${c.key}-open`}
                      onPress={() => send({ type: "begin", chapter: c.key })}
                    />
                  )}
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
    </GuideSheet>
  );
}
