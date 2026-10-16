import { router, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";

import { Button, Card, Screen, Text, useToast } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { scanReportHref } from "@/lib/routes";

import { sharedReport } from "../web/api";
import { SHARED_COUNTS } from "../web/data";
import { useOnce } from "../web/hooks/useOnce";
import { linkFailure } from "../web/rules";
import { Block, Failure, Hint, Loading, StoreHead, TierLine, Tiles } from "./parts";

/**
 * `/check/s/<code>` (the website's SharedReportScreen): what "Partager" on a store's report copies
 * (`POST /lookup/store/share`). A neutral preview anyone can open (`GET /public/checks/{code}`): the
 * store, the state of the evidence, four counts and when they were read; never evidence, a person
 * or a claim's words. "Voir le rapport complet" (the footer) opens Vérifier on the store's link.
 */
export function SharedReportScreen({ code }: { code: string }) {
  const t = useTranslations("publicLinks.shared");
  const common = useTranslations("publicLinks.common");
  const tApp = useTranslations("app.publicLinks");
  const format = useFormatter();
  const toast = useToast();
  const report = useOnce(code, sharedReport);
  const [refreshing, setRefreshing] = useState(false);
  const { set } = report;

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      set(await sharedReport(code));
    } catch {
      toast.show(common("failed"), "error");
    } finally {
      setRefreshing(false);
    }
  }, [code, common, set, toast]);

  const data = report.status === "done" ? report.data : null;
  return (
    <Screen
      title={t("title")}
      back
      backLabel={tApp("back")}
      onRefresh={data ? () => void refresh() : undefined}
      refreshing={refreshing}
      footer={
        data ? (
          <Button
            label={common("fullReport")}
            size="lg"
            block
            iconEnd="arrowRight"
            onPress={() => router.push(scanReportHref(data.store.url) as Href)}
            testID="shared-full"
          />
        ) : undefined
      }
      testID="shared-report"
    >
      <Text size={14.5} lineHeight={22} tone="muted">
        {t("lead")}
      </Text>
      {report.status === "loading" ? (
        <Loading />
      ) : report.status === "failed" ? (
        <Failure
          failure={linkFailure(report.error)}
          error={report.error}
          gone={{ title: t("goneTitle"), text: t("goneText") }}
          onRetry={report.reload}
        />
      ) : data ? (
        <>
          <Card>
            <StoreHead
              store={data.store}
              kind={data.store.verified ? data.store.verification_kind : null}
            />
          </Card>
          <Block k={t("stateK")}>
            <TierLine tier={data.tier} />
          </Block>
          <Block k={t("countsK")}>
            <Tiles
              tiles={SHARED_COUNTS.map((key) => ({
                v: data.counts[key],
                l: t(`counts.${key}`),
                testID: `shared-count-${key}`,
              }))}
            />
            <Text face="mono" size={12} tone="muted" testID="shared-as-of">
              {t("asOf", {
                date: format.dateTime(new Date(data.as_of), {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              })}
            </Text>
          </Block>
          <View style={{ paddingTop: 4 }}>
            <Hint>{t("note")}</Hint>
          </View>
        </>
      ) : null}
    </Screen>
  );
}
