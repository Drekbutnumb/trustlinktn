import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { Button, Card, Divider, Icon, SectionLabel, Text } from "@/components/ui";
import { ApiError, pickFiles, toUploadSource, uploadEvidence, type PickedAsset } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { listOriginals, registerOriginal, type Original } from "../../catalogue/api";
import { ORIGINAL_WAITS } from "../../catalogue/tools";
import { Spinner } from "../parts";

type Phase = "idle" | "sending" | "waiting";

/** What happened to a photo sent in this visit (kept on screen with the phone's own preview). */
interface Sent {
  id: string;
  preview: string;
  seen: number | null;
  error: string | null;
}

/**
 * "Mes photos d'origine" (Ma boutique › Produits, under the list; the website's OriginalsBlock,
 * project-context 14): the store registers the photos it took itself, from the camera or the
 * gallery. Each one is uploaded as private evidence of kind `original_photo`, processed by the
 * worker (seconds; registering is tried again while it answers `not_processed`), then registered:
 * the date is the proof of who had it first, and how many other stores already showed it is said
 * as a fact. A copy used later by another store is flagged, never blocked.
 */
export function OriginalsBlock({ round }: { round: number }) {
  const t = useTranslations("catalogue.originals");
  const tApp = useTranslations("app.dashboard");
  const errors = useTranslations("errors.codes");
  const format = useFormatter();
  const theme = useTheme();
  const [rows, setRows] = useState<Original[] | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [sent, setSent] = useState<Sent[]>([]);
  const [mine, setMine] = useState(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const c = new AbortController();
    listOriginals(c.signal).then(setRows, () => {
      if (!c.signal.aborted) setRows([]);
    });
    return () => {
      alive.current = false;
      c.abort();
    };
  }, [round, mine]);

  const wordOf = (e: unknown) =>
    e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed");

  /** Registers the photo, trying again while the worker is still on it (`not_processed`). */
  const register = async (evidenceId: string) => {
    for (let i = 0; ; i += 1) {
      try {
        return await registerOriginal(evidenceId);
      } catch (e) {
        if (!(e instanceof ApiError && e.code === "not_processed") || i >= ORIGINAL_WAITS.length)
          throw e;
        await new Promise((r) => setTimeout(r, ORIGINAL_WAITS[i]));
        if (!alive.current) throw e;
      }
    }
  };

  const add = async (asset: PickedAsset) => {
    const local = `local-${Date.now()}`;
    setPhase("sending");
    try {
      const evidence = await uploadEvidence(await toUploadSource(asset), {
        kind: "original_photo",
      });
      setPhase("waiting");
      const out = await register(evidence.id);
      setSent((s) => [
        { id: out.original.id, preview: asset.uri, seen: out.seen_on_other_stores, error: null },
        ...s,
      ]);
      setMine((n) => n + 1);
    } catch (e) {
      setSent((s) => [{ id: local, preview: asset.uri, seen: null, error: wordOf(e) }, ...s]);
    } finally {
      if (alive.current) setPhase("idle");
    }
  };

  const pick = (camera: boolean) =>
    void pickFiles({ camera }).then((assets) => {
      const first = assets[0];
      if (first) void add(first);
    });

  const fresh = new Set(sent.map((s) => s.id));
  const older = (rows ?? []).filter((r) => !fresh.has(r.id));
  return (
    <Card testID="originals">
      <View style={{ gap: 10 }}>
        <SectionLabel tone="faint" dot="warnText">
          {t("k")}
        </SectionLabel>
        <Text size={13} tone="muted">
          {t("lead")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button
            label={tApp("camera")}
            icon="image"
            variant="secondary"
            size="sm"
            disabled={phase !== "idle"}
            onPress={() => pick(true)}
            testID="original-camera"
          />
          <Button
            label={t("add")}
            icon="plus"
            variant="secondary"
            size="sm"
            disabled={phase !== "idle"}
            onPress={() => pick(false)}
            testID="original-add"
          />
        </View>
        {phase !== "idle" ? (
          <View
            style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            accessibilityLiveRegion="polite"
          >
            <Spinner />
            <Text size={12.5} tone="muted">
              {t(phase)}
            </Text>
          </View>
        ) : null}
        {sent.map((s) => (
          <View
            key={s.id}
            testID="original-sent"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              padding: 8,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: theme.colors.line2,
              backgroundColor: theme.colors.bg,
            }}
          >
            {/* the photo just chosen, from this phone (never a public link) */}
            <Image
              source={{ uri: s.preview }}
              accessibilityIgnoresInvertColors
              contentFit="cover"
              style={{
                width: 48,
                height: 48,
                borderRadius: theme.radii.sm,
                borderWidth: 1,
                borderColor: theme.colors.line,
              }}
            />
            <View style={{ flex: 1, gap: 2 }}>
              {s.error ? (
                <Text size={12.5} tone="redText" accessibilityRole="alert">
                  {s.error}
                </Text>
              ) : (
                <>
                  <Text size={13} weight={700}>
                    {t("done")}
                  </Text>
                  <Text size={12.5} weight={s.seen ? 700 : 400} tone={s.seen ? "text" : "muted"}>
                    {t("seen", { n: s.seen ?? 0 })}
                  </Text>
                </>
              )}
            </View>
          </View>
        ))}
        {rows && rows.length === 0 && sent.length === 0 ? (
          <Text size={12.5} tone="muted">
            {t("none")}
          </Text>
        ) : null}
        {older.length ? (
          <View>
            {older.map((r, i) => (
              <View key={r.id}>
                {i > 0 ? <Divider /> : null}
                <View
                  testID="original-row"
                  style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 }}
                >
                  <Icon name="picture" size={14} tone="muted" />
                  <Text size={12.5} style={{ flex: 1 }}>
                    {t("row", {
                      date: format.dateTime(new Date(r.registered_at), {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                      }),
                    })}
                  </Text>
                  {r.width && r.height ? (
                    <Text face="mono" size={11.5} tone="muted">
                      {t("size", { w: r.width, h: r.height })}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </Card>
  );
}
